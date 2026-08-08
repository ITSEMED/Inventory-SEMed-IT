export const dynamic = "force-dynamic";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { StatsGrid } from "@/components/dashboard/stats-grid";
import { StatusChart, CategoryChart } from "@/components/dashboard/lazy-charts";
import { WarrantyAlert } from "@/components/dashboard/warranty-alert";
import { RecentMovements } from "@/components/dashboard/recent-movements";
import { getCachedAlerts } from "@/lib/alerts";
import { isRedTier, RED_TIER_DAYS, WARRANTY_WINDOW_DAYS } from "@/lib/utils/alert-throttle";
import { getOperator } from "@/lib/actions/_session";
import { WelcomeBar } from "@/components/dashboard/welcome-bar";
import { Card } from "@/components/ui/card";
import Link from "next/link";
import { Inbox, Wrench, ClipboardCheck, Boxes, HeartPulse, CalendarRange, CalendarClock, ShieldAlert } from "lucide-react";
import { OPEN_TICKET_WHERE } from "@/lib/repair-status";
import { getCachedDataQuality } from "@/lib/data-quality/run";
import { scoreBand } from "@/lib/data-quality/score";

// ตัวเลขรวม (สถานะ/หมวด/ticket) — เปลี่ยนช้า cache 120 วิ (คืนเฉพาะตัวเลข ไม่มี Date เพื่อ cache ปลอดภัย)
const getDashboardCounts = unstable_cache(async () => {
  const [statusCounts, categoryCounts, categories, reportedTotal, reportedDone, openRepairs] = await Promise.all([
    prisma.asset.groupBy({ by: ["status"], _count: { status: true } }),
    prisma.asset.groupBy({ by: ["categoryId"], _count: { categoryId: true }, orderBy: { _count: { categoryId: "desc" } } }),
    prisma.assetCategory.findMany(),
    prisma.repairRequest.count({ where: { deletedAt: null } }),
    // converted = "ส่งซ่อมอยู่" ยังไม่จบ — คำร้องจะเป็น closed เองเมื่อใบซ่อมคืนของ (ดู syncRequestFromTicket)
    prisma.repairRequest.count({ where: { deletedAt: null, status: "closed" } }),
    // การ์ด "กำลังซ่อม/เคลม" ต้องนับ **ใบซ่อมที่เปิดอยู่** ไม่ใช่ Asset.status === "repair"
    // เดิมนับสถานะเครื่อง ซึ่งไม่ตรงกับหน้า /repairs ที่การ์ดลิงก์ไป — ผู้ใช้กดการ์ดที่ขึ้น 0
    // แล้วเข้าไปเจอ 1 รายการ (ซ่อมเฉพาะอะไหล่จงใจไม่แตะสถานะเครื่อง + สถานะเครื่องหลุดจากใบได้)
    prisma.repairTicket.count({ where: OPEN_TICKET_WHERE }),
  ]);
  const statusMap = Object.fromEntries(statusCounts.map((s) => [s.status, s._count.status]));
  const categoryMap = Object.fromEntries(categories.map((c) => [c.id, c]));
  const categoryData = categoryCounts.map((c) => ({
    name: categoryMap[c.categoryId]?.nameTh ?? "-",
    nameEn: categoryMap[c.categoryId]?.nameEn ?? "-",
    code: categoryMap[c.categoryId]?.code ?? "",
    value: c._count.categoryId,
  }));
  const total = Object.values(statusMap).reduce((a, b) => a + b, 0);
  const reportedOpen = Math.max(0, reportedTotal - reportedDone);
  return { statusMap, categoryData, total, reportedTotal, reportedDone, reportedOpen, openRepairs };
  // tag ไว้เพื่อให้ revalidateRepairs() ล้างแคชนี้ได้ทันทีที่เปิด/ปิด/ยกเลิกใบซ่อม —
  // ไม่งั้นเลข "กำลังซ่อม/เคลม" ค้างได้ถึง 120 วิ ทั้งที่ผู้ใช้เพิ่งกดปิดงานไป
}, ["dashboard-counts"], { revalidate: 120, tags: ["dashboard-counts"] });

async function getDashboardData() {
  // ตัวเลขรวม cache ได้; ส่วนที่มีวันที่ (ประกันใกล้หมด/เคลื่อนไหวล่าสุด) ดึงสดแต่เบา (take 5/6)
  const [counts, warrantyAlerts, recentMovements] = await Promise.all([
    getDashboardCounts(),
    // การ์ดนี้ต้องการรายละเอียด (หมวด/ยี่ห้อ/ผู้ขาย) ที่ AlertItem ไม่มี จึง query แยกโดยตั้งใจ
    // แต่ **หน้าต่างเวลาต้องมาจากแหล่งเดียวกับระบบเตือน** ไม่งั้นการ์ดกับ /alerts จะบอกคนละช่วง
    prisma.asset.findMany({
      where: {
        warrantyEnd: { gte: new Date(), lte: new Date(Date.now() + WARRANTY_WINDOW_DAYS * 86400000) },
        status: { in: ["active", "spare"] },
      },
      include: { category: true, vendor: true },
      orderBy: { warrantyEnd: "asc" },
      take: 5,
    }),
    prisma.assetMovement.findMany({
      where: { voidedAt: null },
      include: {
        asset: { include: { category: true, networkDetails: { select: { ipAddress: true } }, assignedEmployee: { select: { fullName: true } } } },
        toEmployee: true,
        toDepartment: true,
      },
      orderBy: { createdAt: "desc" },
      take: 6,
    }),
  ]);
  return { ...counts, warrantyAlerts, recentMovements };
}

const ACTION_STYLE = "surface surface-interactive flex items-center justify-between rounded-[22px] p-4";

export default async function DashboardPage() {
  const [{ statusMap, categoryData, warrantyAlerts, recentMovements, total, reportedTotal, reportedDone, reportedOpen, openRepairs }, alerts, op, dq] =
    await Promise.all([getDashboardData(), getCachedAlerts(), getOperator(), getCachedDataQuality()]);
  const dqBand = scoreBand(dq.score);
  const dqChip =
    dqBand === "good" ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
    : dqBand === "warn" ? "border-amber-500/30 bg-amber-500/10 text-amber-400"
    : "border-red-500/30 bg-red-500/10 text-red-400";

  // การ์ด "ต้องดำเนินการ" ที่โผล่เฉพาะตอนมีของค้างจริง — การ์ดค่า 0 ถาวรจะกลายเป็น noise
  // เดิมหน้าแรกมีแค่ยืมเกินกำหนด ทั้งที่ PM เกินกำหนด แบต UPS และ SIM ใกล้หมด
  // ก็เป็น business rule เหมือนกัน แต่ไม่มีทางไปถึงสายตาใครเลยถ้าไม่เปิด /alerts เอง
  const expiringSoon = [
    ...alerts.warranty.filter((w) => isRedTier(w.days)),
    ...alerts.upsBattery.filter((u) => isRedTier(u.days)),
    ...alerts.sim.filter((s) => isRedTier(s.days)),
    ...alerts.contractExpiring.filter((c) => isRedTier(c.days)),
    ...alerts.ispContract.filter((i) => isRedTier(i.days)),
  ];
  const pmDue = alerts.pmOverdue.length + alerts.pmDueToday.length;

  const actions = [
    ...(alerts.overdueLoan.length > 0
      ? [{ href: "/loans", icon: CalendarRange, label: "ยืมอุปกรณ์เกินกำหนดคืน", count: alerts.overdueLoan.length, sub: undefined as string | undefined, chip: "border-red-500/30 bg-red-500/10 text-red-400" }]
      : []),
    ...(pmDue > 0
      ? [{ href: "/pm", icon: CalendarClock, label: "PM เกินกำหนด / ครบวันนี้", count: pmDue, sub: alerts.pmOverdue.length > 0 ? `เกินกำหนด ${alerts.pmOverdue.length}` : undefined as string | undefined, chip: "border-amber-500/30 bg-amber-500/10 text-amber-400" }]
      : []),
    ...(expiringSoon.length > 0
      ? [{ href: "/alerts", icon: ShieldAlert, label: `ประกัน / แบต UPS / SIM ใกล้หมด (≤${RED_TIER_DAYS} วัน)`, count: expiringSoon.length, sub: undefined as string | undefined, chip: "border-sky-500/30 bg-sky-500/10 text-sky-400" }]
      : []),
    { href: "/repairs/requests", icon: Inbox, label: "คำร้องแจ้งปัญหา (รอดำเนินการ)", count: reportedOpen, sub: undefined as string | undefined, chip: "border-amber-500/30 bg-amber-500/10 text-amber-400" },
    { href: "/repairs/requests", icon: ClipboardCheck, label: "ดำเนินการแล้ว", count: reportedDone, sub: `เหลือ ${reportedOpen.toLocaleString()} · ทั้งหมด ${reportedTotal.toLocaleString()}`, chip: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400" },
    { href: "/repairs", icon: Wrench, label: "กำลังซ่อม/เคลม", count: openRepairs, sub: undefined as string | undefined, chip: "border-red-500/30 bg-red-500/10 text-red-400" },
    { href: "/stock", icon: Boxes, label: "ของสิ้นเปลืองใกล้หมด", count: alerts.lowStock.length, sub: undefined as string | undefined, chip: "border-violet-500/30 bg-violet-500/10 text-violet-400" },
  ];

  return (
    <PageShell
      title="Dashboard"
      subtitle="ภาพรวมทรัพย์สิน IT ทั้งหมด"
      // ระยะห่างเดิมของหน้านี้ต่างจากมาตรฐาน (space-y-4) — คงไว้ก่อนเพื่อไม่ให้หน้าตาเปลี่ยนพร้อมการกวาด
      className="space-y-7 p-4 md:p-6"
    >
        <WelcomeBar name={op.name} />

        <Link href="/health" className={ACTION_STYLE}>
          <div className="flex items-center gap-3">
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${dqChip}`}>
              <HeartPulse className="h-[18px] w-[18px]" />
            </span>
            <span className="text-xs font-medium text-foreground">สุขภาพข้อมูล</span>
          </div>
          <div className="flex flex-col items-end">
            <span className="font-manrope text-2xl font-bold tabular-nums text-foreground">{dq.score}%</span>
            <span className="mt-0.5 text-2xs tabular-nums text-muted-foreground">{dq.totalIssues.toLocaleString()} รายการต้องตรวจ</span>
          </div>
        </Link>

        {/* ต้องดำเนินการ */}
        <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">ต้องดำเนินการ</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {/* key ต้องมี label ด้วย — มีสองการ์ดที่ href เดียวกัน (/repairs/requests: รอดำเนินการ + ดำเนินการแล้ว)
              ใช้ href อย่างเดียวทำให้ key ซ้ำ React reconcile ผิดตัวได้ */}
          {actions.map((a) => (
            <Link key={`${a.href}|${a.label}`} href={a.href} className={ACTION_STYLE}>
              <div className="flex items-center gap-3">
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${a.chip}`}>
                  <a.icon className="h-[18px] w-[18px]" />
                </span>
                <span className="text-xs font-medium text-foreground">{a.label}</span>
              </div>
              <div className="flex flex-col items-end">
                <span className="font-manrope text-2xl font-bold tabular-nums text-foreground">{a.count.toLocaleString()}</span>
                {a.sub && <span className="mt-0.5 text-2xs tabular-nums text-muted-foreground">{a.sub}</span>}
              </div>
            </Link>
          ))}
        </div>
        </section>

        <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">ภาพรวมทรัพย์สิน</h2>
        <StatsGrid statusMap={statusMap} total={total} warrantyCount={alerts.warranty.length} />
        </section>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <StatusChart statusMap={statusMap} />
          <CategoryChart data={categoryData} />
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <WarrantyAlert assets={warrantyAlerts} />
          <RecentMovements movements={recentMovements} />
        </div>
    </PageShell>
  );
}
