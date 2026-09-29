import Link from "next/link";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { RepairSubnav } from "@/components/layout/module-subnavs";
import { OpenRepairDialog } from "@/components/repairs/open-repair-dialog";
import { RepairActiveTable, type RepairActiveRow } from "@/components/repairs/repair-active-table";
import { RepairsDashboard, type RepairStats, type RepairLists } from "@/components/repairs/repairs-dashboard";
import type { StatItem } from "@/components/dashboard/stat-detail-dialog";
import { formatDate, formatCurrency } from "@/lib/utils";
import { Wrench } from "lucide-react";
import { RepairReportsMenu } from "@/components/repairs/repair-reports-menu";
import { REPAIR_REPORT_LINKS } from "@/lib/repair-report-links";
import { getRepairApprovalThreshold, needsRepairApproval } from "@/lib/repair-approval";
import { REPAIR_STATUS_LABEL, OPEN_TICKET_WHERE } from "@/lib/repair-status";
import { getNameMap } from "@/lib/user-names.server";
import { resolveName } from "@/lib/user-names";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { COMPONENT_TYPE_LABEL } from "@/lib/asset-component-spec";
import { getOperator } from "@/lib/actions/_session";

export const dynamic = "force-dynamic";

const COMPONENT_TH = COMPONENT_TYPE_LABEL;

// เดิมหน้านี้ดึงใบซ่อมที่ไม่ลบ "ทั้งหมดตั้งแต่เริ่มระบบ" มาเป็น findMany ก้อนเดียว (ไม่มี take เลย) แล้ว
// filter/reduce เอาทุกอย่าง (active/totalCost/avgDays/costed list) ใน JS — โตไม่มีเพดานตามอายุระบบ
// ทั้งที่มีแค่ "กำลังซ่อม" (active, เล็กเป็นธรรมชาติ) กับ "คืนเดือนนี้" ที่ต้องเห็นทุกแถวจริง ๆ
// ส่วนยอดรวม/ค่าเฉลี่ยควรคำนวณที่ DB ไม่ใช่ดึงมาบวกเองใน JS — select เฉพาะคอลัมน์ที่ใช้จริงด้วย
// (เดิม include asset.serialNo/assignedEmployee/networkDetails + assetComponent.serialNo มาเปล่าๆ
// ไม่มีจุดไหนในไฟล์นี้อ่านค่าพวกนี้เลย)
const TICKET_SELECT = {
  id: true, ticketNo: true, status: true, type: true, claimOutcome: true, vendorName: true, symptom: true,
  sentDate: true, expectedReturn: true, returnedDate: true, cost: true, estimatedCost: true, assetComponentId: true,
  createdByEmail: true, approvedAt: true,
  asset: { select: { id: true, assetId: true, deviceName: true, brand: true, category: { select: { code: true, nameTh: true } } } },
  assetComponent: { select: { componentType: true, brand: true, model: true, serialNo: true, status: true } },
} as const;

// ครอบ query+aggregate หนักทั้งหมดของหน้านี้ด้วย unstable_cache — ไม่มีการกรองตามผู้ใช้ (ทุกคนเห็นชุด
// เดียวกัน) revalidate สั้น (60 วิ) + updateTag(PAGE_CACHE_TAGS.repairsDashboard) ที่จุดเขียนใบซ่อมหลัก
// ใน actions/repairs.ts กันตัวเลข "กำลังซ่อม/ค่าซ่อมสะสม" ค้างนานเกินไปหลังเปิด/ปิดใบซ่อม
const getCachedRepairsPageData = unstable_cache(
  async () => {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const [active, returnedThisMonthTickets, costedTickets, totalCostAgg, visitCosts, avgDaysRows] = await Promise.all([
    prisma.repairTicket.findMany({ where: OPEN_TICKET_WHERE, select: TICKET_SELECT, orderBy: { createdAt: "desc" } }),
    prisma.repairTicket.findMany({
      where: { deletedAt: null, status: "returned", returnedDate: { gte: monthStart } },
      select: TICKET_SELECT, orderBy: { returnedDate: "desc" },
    }),
    // Top ค่าซ่อมแพงสุด — เดิมไม่จำกัดเลย (sort ทุกใบที่มีค่าใช้จ่ายทั้งระบบใน JS) จำกัดเท่าที่ popup ใช้จริง
    prisma.repairTicket.findMany({
      where: { deletedAt: null, status: { not: "cancelled" }, cost: { gt: 0 } },
      select: TICKET_SELECT, orderBy: { cost: "desc" }, take: 50,
    }),
    // "ค่าซ่อมสะสม" ต้องนับใบซ่อม + ช่างเข้าหน้างานด้วย (ให้ตรงกับนิยามเดียวกันที่ /reports ใช้)
    prisma.repairTicket.aggregate({ where: { deletedAt: null, status: { not: "cancelled" } }, _sum: { cost: true } }),
    prisma.maintenanceVisit.aggregate({ where: { deletedAt: null, status: { not: "cancelled" } }, _sum: { totalCost: true } }),
    // sent_date/returned_date เป็น type DATE — "date - date" ใน Postgres คืนจำนวนวันตรงๆ อยู่แล้ว
    prisma.$queryRaw<{ avgDays: number | null }[]>`
      SELECT AVG(returned_date - sent_date) AS "avgDays"
      FROM repair_tickets
      WHERE status::text = 'returned' AND deleted_at IS NULL AND sent_date IS NOT NULL AND returned_date IS NOT NULL
        AND returned_date >= sent_date
    `,
  ]);
  const totalCost = (totalCostAgg._sum.cost != null ? Number(totalCostAgg._sum.cost) : 0)
    + (visitCosts._sum.totalCost != null ? Number(visitCosts._sum.totalCost) : 0);
  const avgDaysRaw = avgDaysRows[0]?.avgDays;
  const avgDays = avgDaysRaw != null ? Math.round(Number(avgDaysRaw)) : null;

  const [categories, employees, vendors, threshold, nameMap, departments, namesTickets] = await Promise.all([
    // id ด้วย: OpenRepairDialog ใช้กรอง AssetPicker.categoryId (กรองด้วย id ไม่ใช่ code)
    prisma.assetCategory.findMany({ select: { id: true, code: true, nameTh: true }, orderBy: { code: "asc" } }),
    prisma.employee.findMany({
      where: { isActive: true, department: { OR: [{ code: { startsWith: "10" } }, { code: { startsWith: "50" } }] } },
      select: { fullName: true },
      orderBy: { fullName: "asc" },
    }),
    // ต้องมี id ด้วย: โหมด on-site ใน OpenRepairDialog ใช้ resolve vendorId ให้ใบงานผูกกับ Vendor จริง
    prisma.vendor.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    getRepairApprovalThreshold(),
    getNameMap(active.map((t) => t.createdByEmail)),
    // ให้เลือก "แผนก" เฉยๆ ตอนรับคืนจากซ่อมได้ — ของกลางที่ไม่สังกัดใครสักคน (เช่น ปริ้นเตอร์ใช้ร่วมกัน)
    prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    // ชื่อ "ผู้รับคืน"/"ช่างซ่อม" ที่เคยกรอกไว้ — ต้องอิงประวัติทั้งหมด (dropdown แนะนำ) แต่ select
    // แค่ 2 คอลัมน์สั้นๆ เบากว่าดึงทั้งแถวพร้อม relation มาก
    prisma.repairTicket.findMany({ where: { deletedAt: null }, select: { receivedBy: true, technicianName: true } }),
  ]);
  const vendorNames = vendors.map((v) => v.name);
  // รายชื่อสำหรับ dropdown "ผู้รับคืน" = พนักงาน + ชื่อที่เคยกรอกไว้
  const receiverNames = Array.from(
    new Set([
      ...employees.map((e) => e.fullName),
      ...namesTickets.map((t) => t.receivedBy).filter((v): v is string => !!v),
      ...namesTickets.map((t) => t.technicianName).filter((v): v is string => !!v),
    ])
  ).sort();

  // ── สรุปแดชบอร์ดงานซ่อม ──
  const catMap = new Map<string, number>();
  for (const t of active) { const n = t.asset.category.nameTh; catMap.set(n, (catMap.get(n) ?? 0) + 1); }
  const repairStats: RepairStats = {
    active: active.length,
    claimsActive: active.filter((t) => t.type === "claim").length,
    returnedThisMonth: returnedThisMonthTickets.length,
    totalCost,
    overdue: active.filter((t) => t.expectedReturn && new Date(t.expectedReturn) < now).length,
    avgDays,
    byCategory: Array.from(catMap.entries()).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 6),
  };

  // รายการเบื้องหลังตัวเลขแต่ละ block (คลิกการ์ด → popup)
  const toItem = (t: (typeof active)[number]): StatItem => ({
    id: t.id,
    href: `/assets/item/${t.asset.assetId}`,
    primary: `${t.ticketNo} · ${t.asset.deviceName ?? t.asset.brand ?? t.asset.category.nameTh}`,
    secondary: [t.vendorName, t.symptom].filter(Boolean).join(" · ") || t.asset.assetId,
    badge: REPAIR_STATUS_LABEL[t.status],
    meta: t.sentDate ? formatDate(t.sentDate) : null,
  });
  const repairLists: RepairLists = {
    active: active.map(toItem),
    claims: active.filter((t) => t.type === "claim").map(toItem),
    overdue: active.filter((t) => t.expectedReturn && new Date(t.expectedReturn) < now).map(toItem),
    returned: returnedThisMonthTickets.map((t) => ({ ...toItem(t), meta: t.returnedDate ? formatDate(t.returnedDate) : null })),
    costed: costedTickets.map((t) => ({ ...toItem(t), meta: formatCurrency(Number(t.cost)) })),
  };

  const activeRows: RepairActiveRow[] = active.map((t): RepairActiveRow => ({
    id: t.id, ticketNo: t.ticketNo,
    assetId: t.asset.assetId, assetDbId: t.asset.id, assetLabel: t.asset.deviceName ?? t.asset.brand ?? t.asset.category.nameTh,
    categoryCode: t.asset.category.code,
    type: t.type, claimOutcome: t.claimOutcome, vendorName: t.vendorName, symptom: t.symptom,
    sentDate: t.sentDate, expectedReturn: t.expectedReturn,
    estimatedCost: t.estimatedCost != null ? Number(t.estimatedCost) : null, status: t.status,
    isComponentTicket: t.assetComponentId != null,
    // active = ใบที่ยังเปิดอยู่ทั้งหมด (OPEN_TICKET_WHERE) เช็ควงเงินจากค่าประมาณการ ไม่ใช่ค่าจริง (ยังไม่รู้)
    needsApproval: needsRepairApproval(t.estimatedCost != null ? Number(t.estimatedCost) : null, threshold) && !t.approvedAt,
    componentLabel: t.assetComponent
      ? [COMPONENT_TH[t.assetComponent.componentType] ?? t.assetComponent.componentType, t.assetComponent.brand, t.assetComponent.model].filter(Boolean).join(" ")
      : null,
    // ReturnComponentDialog ต้องรู้ประเภท (storage = ต้องถามวิธีล้างข้อมูล) และชิ้นถูกถอดไปก่อนแล้วไหม
    componentType: t.assetComponent?.componentType ?? null,
    componentSerialNo: t.assetComponent?.serialNo ?? null,
    componentAlreadyOut: t.assetComponent != null && t.assetComponent.status !== "active",
    createdByEmail: t.createdByEmail,
    createdByName: resolveName(nameMap, t.createdByEmail),
  }));

    return { repairStats, repairLists, activeRows, categories, vendorNames, vendors, departments, receiverNames, totalCost, activeCount: active.length };
  },
  ["repairs-dashboard-data"],
  { revalidate: 60, tags: [PAGE_CACHE_TAGS.repairsDashboard] }
);

export default async function RepairsPage() {
  // operator ผูกกับผู้ใช้ — ดึงนอก cache เสมอ (prefill "ผู้ตรวจสอบยืนยัน" ตอนรับคืนชิ้นส่วน)
  const [cached, operator] = await Promise.all([getCachedRepairsPageData(), getOperator()]);
  const { repairStats, repairLists, categories, vendorNames, vendors, departments, receiverNames, totalCost, activeCount } = cached;
  // unstable_cache เก็บผลลัพธ์ผ่าน JSON.stringify/parse — cache hit จะได้ Date กลับมาเป็น string ธรรมดา
  // (ไม่ใช่ Date object) ต้อง revive ก่อนส่งเข้า RepairActiveTable/groupVendorHoldings ที่เรียก .getTime()
  // ตรงๆ ไม่งั้นพังทั้งหน้าเฉพาะตอน cache hit (เจอบั๊กคลาสเดียวกับ /reports/mttr, /agent-computers)
  const activeRows: RepairActiveRow[] = cached.activeRows.map((r) => ({
    ...r,
    sentDate: r.sentDate ? new Date(r.sentDate) : null,
    expectedReturn: r.expectedReturn ? new Date(r.expectedReturn) : null,
  }));

  return (
    <PageShell subnav={<RepairSubnav />} title="งานซ่อม / เคลม" subtitle={`กำลังซ่อม ${activeCount} รายการ · ค่าซ่อมสะสม ${formatCurrency(totalCost)}`}
      // ระยะห่างเดิมของหน้านี้ต่างจากมาตรฐาน (space-y-4) — คงไว้ก่อนเพื่อไม่ให้หน้าตาเปลี่ยนพร้อมการกวาด
      className="space-y-6 p-4 sm:p-6">
      {/* Hero banner — เทคโนโลยี/ล้ำ */}
      <div className="relative overflow-hidden rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/[0.12] via-card to-card p-4 sm:p-5">
        <div className="pointer-events-none absolute inset-0 grid-bg opacity-40" />
        <div className="pointer-events-none absolute -right-16 -top-16 h-52 w-52 rounded-full bg-primary/15 blur-3xl animate-float-orb" />
        <div className="pointer-events-none absolute top-0 left-0 h-px w-1/2 bg-gradient-to-r from-transparent via-primary to-transparent animate-beam-x" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          {/* หัวเรื่องซ้ำกับชื่อหน้าบนแถบบนสุดอยู่แล้ว — มือถือซ่อนไว้ให้ปุ่มกับใบซ่อมขึ้นจอแรก */}
          <div className="hidden items-center gap-3 sm:flex">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary">
              <Wrench className="h-6 w-6" />
            </div>
            <div>
              <h1 className="font-manrope text-lg font-bold tracking-tight text-foreground">ศูนย์งานซ่อม / เคลม</h1>
              <p className="text-xs text-muted-foreground">ติดตามสถานะการซ่อม · เก็บใบเสร็จ/หลักฐานครบสำหรับ Audit</p>
            </div>
          </div>
          {/* ลิงก์รายงานหัวหน้า — สูง 44px บนมือถือตาม DESIGN.md §6 (เดิม 41px) sm: ขึ้นไปเท่าเดิม */}
          {/* มือถือ: ปุ่มรายงาน 4 ปุ่มรวมเป็นเมนู "รายงาน ▾" (RepairReportsMenu) เหลือปุ่มเปิดใบงานซ่อมเด่นอยู่คู่กัน
              จอ sm ขึ้นไปเป็นปุ่มเรียงเหมือนเดิม — รายชื่อลิงก์มาจาก REPAIR_REPORT_LINKS ที่เดียว */}
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            {REPAIR_REPORT_LINKS.map(({ href, label, icon: Icon }) => (
              <Link key={href} href={href} className="hidden min-h-11 touch-manipulation items-center gap-1.5 rounded-xl border border-border bg-card/70 px-3.5 py-2 text-xs font-medium text-muted-foreground backdrop-blur transition-colors hover:text-foreground sm:inline-flex sm:min-h-0">
                <Icon className="h-3.5 w-3.5" /> {label}
              </Link>
            ))}
            <RepairReportsMenu className="sm:hidden" />
            <OpenRepairDialog categories={categories} vendorNames={vendorNames} vendors={vendors} departments={departments} />
          </div>
        </div>
      </div>
      {/* มือถือเรียง: การ์ดตัวเลข → ใบซ่อมที่กำลังทำ → กราฟเวลา/ประเภท (order-* + RepairsDashboard เป็น contents)
          จอ sm ขึ้นไปลำดับเดิม: แดชบอร์ดทั้งก้อน → ตาราง */}
      <div className="flex flex-col gap-4 sm:block sm:space-y-6">
      <RepairsDashboard stats={repairStats} lists={repairLists} />
      <div className="max-sm:order-2">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="flex items-center gap-2 font-manrope text-sm font-semibold"><Wrench className="h-4 w-4 text-warm" /> กำลังซ่อม / รอส่ง ({activeCount})</h2>
          <Link href="/repairs/history" className="text-xs text-primary hover:underline">ดูประวัติซ่อม/เคลมทั้งหมด →</Link>
        </div>
        <RepairActiveTable rows={activeRows} receiverNames={receiverNames} departments={departments} operatorEmail={operator.email} />
        <p className="mt-2 text-xs text-muted-foreground">ประวัติงานที่รับคืน/ยกเลิกแล้ว ดูได้ที่เมนู “ประวัติซ่อม / เคลม”</p>
      </div>
      </div>
    </PageShell>
  );
}
