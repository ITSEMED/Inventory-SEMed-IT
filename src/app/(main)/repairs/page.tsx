import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { RepairSubnav } from "@/components/layout/module-subnavs";
import { OpenRepairDialog } from "@/components/repairs/open-repair-dialog";
import { RepairActiveTable, type RepairActiveRow } from "@/components/repairs/repair-active-table";
import { RepairsDashboard, type RepairStats, type RepairLists } from "@/components/repairs/repairs-dashboard";
import type { StatItem } from "@/components/dashboard/stat-detail-dialog";
import { formatDate, formatCurrency } from "@/lib/utils";
import { Wrench, FileBarChart, MonitorCheck, CalendarDays, Cpu } from "lucide-react";
import { getRepairApprovalThreshold, needsRepairApproval } from "@/lib/repair-approval";
import { REPAIR_STATUS_LABEL, isOpenRepairStatus } from "@/lib/repair-status";
import { getNameMap } from "@/lib/user-names.server";
import { resolveName } from "@/lib/user-names";

export const dynamic = "force-dynamic";

/** ชื่อไทยของหมวดชิ้นส่วน — ใช้ทำป้ายกำกับใบซ่อมที่ผูกกับชิ้นส่วน */
const COMPONENT_TH: Record<string, string> = {
  cpu: "CPU", ram: "RAM", storage: "Storage", gpu: "การ์ดจอ", motherboard: "เมนบอร์ด",
  psu: "Power Supply", case_chassis: "เคส", cooler: "ชุดระบายความร้อน", monitor: "จอมอนิเตอร์", other: "ชิ้นส่วน",
};

export default async function RepairsPage() {
  // tickets กับ visitCosts คนละตาราง ไม่ขึ้นต่อกัน — ยิงคู่ขนาน
  const [tickets, visitCosts] = await Promise.all([
    prisma.repairTicket.findMany({
      where: { deletedAt: null },
      include: {
        asset: {
          select: {
            id: true, assetId: true, deviceName: true, brand: true, serialNo: true,
            category: { select: { code: true, nameTh: true } },
            assignedEmployee: { select: { fullName: true } },
            networkDetails: { select: { ipAddress: true } },
          },
        },
        // ใบที่ผูกกับชิ้นส่วน — เอาไปโชว์ป้ายกำกับให้รู้ว่าซ่อมเฉพาะชิ้น ไม่ใช่ทั้งเครื่อง
        assetComponent: { select: { componentType: true, brand: true, model: true, serialNo: true } },
      },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    }),
    // "ค่าซ่อมสะสม" ต้องนับใบซ่อม + ช่างเข้าหน้างานด้วย (ให้ตรงกับนิยามเดียวกันที่ /reports ใช้ —
    // เดิมหน้านี้นับแค่ใบซ่อม ทำให้ตัวเลขหัวข้อเดียวกันไม่ตรงกับหน้า /reports)
    prisma.maintenanceVisit.aggregate({
      where: { deletedAt: null, status: { not: "cancelled" } },
      _sum: { totalCost: true },
    }),
  ]);

  const active = tickets.filter((t) => isOpenRepairStatus(t.status));
  // งานยกเลิกไม่นับค่าใช้จ่าย และไม่โชว์ในประวัติ
  const notCancelled = tickets.filter((t) => t.status !== "cancelled");
  const totalCost = notCancelled.reduce((s, t) => s + (t.cost ? Number(t.cost) : 0), 0)
    + (visitCosts._sum.totalCost != null ? Number(visitCosts._sum.totalCost) : 0);
  const [categories, employees, vendors, threshold, nameMap, departments] = await Promise.all([
    prisma.assetCategory.findMany({ select: { code: true, nameTh: true }, orderBy: { code: "asc" } }),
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
  ]);
  const vendorNames = vendors.map((v) => v.name);
  // รายชื่อสำหรับ dropdown "ผู้รับคืน" = พนักงาน + ชื่อที่เคยกรอกไว้
  const receiverNames = Array.from(
    new Set([
      ...employees.map((e) => e.fullName),
      ...tickets.map((t) => t.receivedBy).filter((v): v is string => !!v),
      ...tickets.map((t) => t.technicianName).filter((v): v is string => !!v),
    ])
  ).sort();

  // ── สรุปแดชบอร์ดงานซ่อม ──
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const durations = tickets
    .filter((t) => t.status === "returned" && t.sentDate && t.returnedDate)
    .map((t) => (new Date(t.returnedDate!).getTime() - new Date(t.sentDate!).getTime()) / 86400000)
    .filter((d) => d >= 0);
  const catMap = new Map<string, number>();
  for (const t of active) { const n = t.asset.category.nameTh; catMap.set(n, (catMap.get(n) ?? 0) + 1); }
  const repairStats: RepairStats = {
    active: active.length,
    claimsActive: active.filter((t) => t.type === "claim").length,
    returnedThisMonth: tickets.filter((t) => t.status === "returned" && t.returnedDate && new Date(t.returnedDate) >= monthStart).length,
    totalCost,
    overdue: active.filter((t) => t.expectedReturn && new Date(t.expectedReturn) < now).length,
    avgDays: durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null,
    byCategory: Array.from(catMap.entries()).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 6),
  };

  // รายการเบื้องหลังตัวเลขแต่ละ block (คลิกการ์ด → popup)
  const toItem = (t: (typeof tickets)[number]): StatItem => ({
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
    returned: tickets.filter((t) => t.status === "returned" && t.returnedDate && new Date(t.returnedDate) >= monthStart)
      .map((t) => ({ ...toItem(t), meta: t.returnedDate ? formatDate(t.returnedDate) : null })),
    costed: notCancelled.filter((t) => t.cost && Number(t.cost) > 0)
      .sort((a, b) => Number(b.cost) - Number(a.cost))
      .map((t) => ({ ...toItem(t), meta: formatCurrency(Number(t.cost)) })),
  };

  const activeRows: RepairActiveRow[] = active.map((t): RepairActiveRow => ({
    id: t.id, ticketNo: t.ticketNo,
    assetId: t.asset.assetId, assetDbId: t.asset.id, assetLabel: t.asset.deviceName ?? t.asset.brand ?? t.asset.category.nameTh,
    categoryCode: t.asset.category.code,
    type: t.type, vendorName: t.vendorName, symptom: t.symptom,
    sentDate: t.sentDate, expectedReturn: t.expectedReturn,
    cost: t.cost != null ? Number(t.cost) : null, status: t.status,
    isComponentTicket: t.assetComponentId != null,
    needsApproval: needsRepairApproval(t.cost != null ? Number(t.cost) : null, threshold) && !t.approvedAt,
    componentLabel: t.assetComponent
      ? [COMPONENT_TH[t.assetComponent.componentType] ?? t.assetComponent.componentType, t.assetComponent.brand, t.assetComponent.model].filter(Boolean).join(" ")
      : null,
    createdByEmail: t.createdByEmail,
    createdByName: resolveName(nameMap, t.createdByEmail),
  }));

  return (
    <PageShell subnav={<RepairSubnav />} title="งานซ่อม / เคลม" subtitle={`กำลังซ่อม ${active.length} รายการ · ค่าซ่อมสะสม ${formatCurrency(totalCost)}`}
      // ระยะห่างเดิมของหน้านี้ต่างจากมาตรฐาน (space-y-4) — คงไว้ก่อนเพื่อไม่ให้หน้าตาเปลี่ยนพร้อมการกวาด
      className="space-y-6 p-4 sm:p-6">
      {/* Hero banner — เทคโนโลยี/ล้ำ */}
      <div className="relative overflow-hidden rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/[0.12] via-card to-card p-4 sm:p-5">
        <div className="pointer-events-none absolute inset-0 grid-bg opacity-40" />
        <div className="pointer-events-none absolute -right-16 -top-16 h-52 w-52 rounded-full bg-primary/15 blur-3xl animate-float-orb" />
        <div className="pointer-events-none absolute top-0 left-0 h-px w-1/2 bg-gradient-to-r from-transparent via-primary to-transparent animate-beam-x" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary">
              <Wrench className="h-6 w-6" />
            </div>
            <div>
              <h1 className="font-manrope text-lg font-bold tracking-tight text-foreground">ศูนย์งานซ่อม / เคลม</h1>
              <p className="text-xs text-muted-foreground">ติดตามสถานะการซ่อม · เก็บใบเสร็จ/หลักฐานครบสำหรับ Audit</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/repairs/device-report" className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card/70 px-3.5 py-2 text-xs font-medium text-muted-foreground backdrop-blur transition-colors hover:text-foreground">
              <MonitorCheck className="h-3.5 w-3.5" /> รายงานรายเครื่อง
            </Link>
            <Link href="/repairs/report" className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card/70 px-3.5 py-2 text-xs font-medium text-muted-foreground backdrop-blur transition-colors hover:text-foreground">
              <FileBarChart className="h-3.5 w-3.5" /> รายงาน PDF
            </Link>
            <Link href="/repairs/component-report" className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card/70 px-3.5 py-2 text-xs font-medium text-muted-foreground backdrop-blur transition-colors hover:text-foreground">
              <Cpu className="h-3.5 w-3.5" /> รายงานอัพเกรด/เปลี่ยนชิ้นส่วน
            </Link>
            <Link href="/repairs/calendar" className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card/70 px-3.5 py-2 text-xs font-medium text-muted-foreground backdrop-blur transition-colors hover:text-foreground">
              <CalendarDays className="h-3.5 w-3.5" /> ปฏิทินนัดซ่อม
            </Link>
            <OpenRepairDialog categories={categories} vendorNames={vendorNames} vendors={vendors} departments={departments} />
          </div>
        </div>
      </div>
      <RepairsDashboard stats={repairStats} lists={repairLists} />
      <div>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="flex items-center gap-2 font-manrope text-sm font-semibold"><Wrench className="h-4 w-4 text-warm" /> กำลังซ่อม / รอส่ง ({active.length})</h2>
          <Link href="/repairs/history" className="text-xs text-primary hover:underline">ดูประวัติซ่อม/เคลมทั้งหมด →</Link>
        </div>
        <RepairActiveTable rows={activeRows} receiverNames={receiverNames} departments={departments} />
        <p className="mt-2 text-xs text-muted-foreground">ประวัติงานที่รับคืน/ยกเลิกแล้ว ดูได้ที่เมนู “ประวัติซ่อม / เคลม”</p>
      </div>
    </PageShell>
  );
}
