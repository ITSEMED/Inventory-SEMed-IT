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
import { AlertMarquee } from "@/components/dashboard/alert-marquee";
import { HealthScoreBadge } from "@/components/dashboard/health-score-badge";
import { AnimatedNumber } from "@/components/ui/animated-number";
import Link from "next/link";
import { Inbox, Wrench, Boxes, CalendarRange, CalendarClock, ShieldAlert } from "lucide-react";
import { OPEN_TICKET_WHERE } from "@/lib/repair-status";
import { getCachedDataQuality } from "@/lib/data-quality/run";
import { scoreBand } from "@/lib/data-quality/score";
import { STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { getCachedKpiMonthSummary } from "@/lib/kpi/dashboard-summary";
import { Target } from "lucide-react";
import { IT_SUPPORT_STREAM_ID } from "@/lib/stream-config";

// ตัวเลขรวม (สถานะ/หมวด/ticket) — เปลี่ยนช้า cache 120 วิ (คืนเฉพาะตัวเลข ไม่มี Date เพื่อ cache ปลอดภัย)
const getDashboardCounts = unstable_cache(async () => {
  const [statusCounts, categoryCounts, categories, reportedTotal, reportedDone, openRepairs] = await Promise.all([
    prisma.asset.groupBy({ by: ["status"], _count: { status: true } }),
    prisma.asset.groupBy({ by: ["categoryId"], _count: { categoryId: true }, orderBy: { _count: { categoryId: "desc" } } }),
    prisma.assetCategory.findMany(),
    // การ์ด "แจ้งซ่อมทั้งหมด/เสร็จแล้ว" คือของ IT support โดยเฉพาะ — กันปนกับ HIS/CRM (เฟส 2 ของแผน)
    prisma.repairRequest.count({ where: { deletedAt: null, streamId: IT_SUPPORT_STREAM_ID } }),
    // converted = "ส่งซ่อมอยู่" ยังไม่จบ — คำร้องจะเป็น closed เองเมื่อใบซ่อมคืนของ (ดู syncRequestFromTicket)
    prisma.repairRequest.count({ where: { deletedAt: null, status: "closed", streamId: IT_SUPPORT_STREAM_ID } }),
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
        asset: { include: { category: true, networkDetails: { select: { ipAddress: true } }, assignedEmployee: { select: { fullName: true, nickname: true } } } },
        toEmployee: true,
        toDepartment: true,
      },
      orderBy: { createdAt: "desc" },
      take: 6,
    }),
  ]);
  return { ...counts, warrantyAlerts, recentMovements };
}

const ACTION_STYLE = "surface surface-interactive group relative flex items-center justify-between p-4";

/** โทนของการ์ด "ต้องดำเนินการ" — อิง STAT_TILE_ACCENTS แหล่งเดียวกับการ์ดสถิติทั้งระบบ
 *  (เดิมมีตารางสีแยกที่นี่ ทำให้ชิปกับแสงเหลือบเพี้ยนจากการ์ดหน้าอื่นได้ทีละนิด) */
type ActionTone = "red" | "amber" | "sky" | "emerald" | "violet";

/** แสงเหลือบตอน hover — ใส่ทุกการ์ดบนหน้านี้ให้ตอบสนองเหมือนกันหมด */
function HoverGlow({ tone }: { tone: ActionTone }) {
  return (
    <div
      className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-500 group-hover:opacity-100"
      style={{ background: `radial-gradient(ellipse at top left, ${STAT_TILE_ACCENTS[tone].glow} 0%, transparent 65%)`, borderRadius: "inherit" }}
      aria-hidden="true"
    />
  );
}

export default async function DashboardPage() {
  // getCachedDataQuality กัน .catch(null) แยกจากอีก 3 ตัว — เดิมถ้า query สุขภาพข้อมูลพัง ทั้งหน้า 500
  // ทั้งที่มันเป็นแค่การ์ดเสริม ไม่ควรทำให้ "ต้องดำเนินการ"/สถิติ/กราฟที่เหลือใช้งานไม่ได้ไปด้วย
  const [{ statusMap, categoryData, warrantyAlerts, recentMovements, total, reportedTotal, reportedDone, reportedOpen, openRepairs }, alerts, op, dq, kpiMonth] =
    await Promise.all([
      getDashboardData(),
      getCachedAlerts(),
      getOperator(),
      getCachedDataQuality().catch(() => null),
      // การ์ด KPI เป็นแค่ตัวเลขสรุปเสริม — พังไม่ควรทำให้ทั้งหน้าแรก 500 เหมือน dq ด้านบน
      getCachedKpiMonthSummary().catch(() => null),
    ]);
  const dqBand = dq ? scoreBand(dq.score) : null;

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

  const actions: { href: string; icon: typeof Inbox; label: string; count: number; sub?: string; tone: ActionTone }[] = [
    ...(alerts.overdueLoan.length > 0
      ? [{ href: "/loans", icon: CalendarRange, label: "ยืมอุปกรณ์เกินกำหนดคืน", count: alerts.overdueLoan.length, tone: "red" as ActionTone }]
      : []),
    ...(pmDue > 0
      ? [{ href: "/pm", icon: CalendarClock, label: "PM เกินกำหนด / ครบวันนี้", count: pmDue, sub: alerts.pmOverdue.length > 0 ? `เกินกำหนด ${alerts.pmOverdue.length}` : undefined, tone: "amber" as ActionTone }]
      : []),
    ...(expiringSoon.length > 0
      ? [{ href: "/alerts", icon: ShieldAlert, label: `ประกัน / แบต UPS / SIM ใกล้หมด (≤${RED_TIER_DAYS} วัน)`, count: expiringSoon.length, tone: "sky" as ActionTone }]
      : []),
    ...(kpiMonth && (kpiMonth.empty > 0 || kpiMonth.fail > 0)
      ? [{
          href: "/kpi",
          icon: Target,
          label: kpiMonth.empty > 0 ? "KPI เดือนนี้ยังไม่ได้กรอก" : "KPI เดือนนี้ยังไม่ถึงเป้า",
          count: kpiMonth.empty > 0 ? kpiMonth.empty : kpiMonth.fail,
          sub: `ผ่าน ${kpiMonth.pass} · ไม่ผ่าน ${kpiMonth.fail}${kpiMonth.empty > 0 ? ` · ยังไม่กรอก ${kpiMonth.empty}` : ""}`,
          tone: (kpiMonth.fail > 0 ? "red" : "amber") as ActionTone,
        }]
      : []),
    // "ดำเนินการแล้ว" ไม่ใช่การ์ดแยกในกลุ่มนี้แล้ว (เดิมปนอยู่ในกลุ่ม "ต้องดำเนินการ" ทั้งที่ความหมายตรงข้าม
    // — สถานะดี ไม่ใช่เรื่องด่วน) ยุบเป็นบรรทัด sub บนการ์ด "รอดำเนินการ" แทน เลขเดิมยังอยู่ครบ
    { href: "/repairs/requests", icon: Inbox, label: "คำร้องแจ้งปัญหา (รอดำเนินการ)", count: reportedOpen, sub: `ดำเนินการแล้ว ${reportedDone.toLocaleString()} · ทั้งหมด ${reportedTotal.toLocaleString()}`, tone: "amber" },
    { href: "/repairs", icon: Wrench, label: "กำลังซ่อม/เคลม", count: openRepairs, tone: "red" },
    { href: "/stock", icon: Boxes, label: "ของสิ้นเปลืองใกล้หมด", count: alerts.lowStock.length, tone: "violet" },
  ];

  // แถบเลื่อนบนสุด — ซ้ำเนื้อหากับ "ต้องดำเนินการ" ด้านล่างโดยตั้งใจ (สแกนเห็นทันทีตอนเปิดหน้า)
  // เอาทุกหมวดที่มีของค้างจริง — ไม่มีโทนเขียวใน `actions` แล้ว (ย้าย "ดำเนินการแล้ว" ไปเป็น sub text)
  const marqueeItems = actions
    .filter((a) => a.count > 0)
    .map((a) => ({ href: a.href, label: a.label, count: a.count }));

  return (
    <PageShell
      title="Dashboard"
      subtitle="ภาพรวมทรัพย์สิน IT ทั้งหมด"
      // ระยะห่างเดิมของหน้านี้ต่างจากมาตรฐาน (space-y-4) — คงไว้ก่อนเพื่อไม่ให้หน้าตาเปลี่ยนพร้อมการกวาด
      className="space-y-7 p-4 md:p-6"
    >
        {/* แถบสถานะบนสุด — เดิม marquee กับสุขภาพข้อมูลเป็นการ์ดเต็มความกว้างคนละแถว รวมกับ welcome bar
            และการ์ด "ต้องดำเนินการ" อีกสูงสุด 4 ใบ กลายเป็น 4 โซนที่ "ดูสำคัญเท่ากันหมด" เหนือ fold
            (critique 2569-08-19: ไม่มีจุดโฟกัสเดียวตอนเข้าหน้าแรก) ทั้ง marquee และสุขภาพข้อมูลเป็น
            "ข้อมูลสรุปให้ดูผ่าน ๆ" เหมือนกัน — รวมเป็นแถบเดียวให้เหลือ 1 โซน ก่อนเข้าสู่ "ต้องดำเนินการ"
            ที่เป็นจุดโฟกัสหลักจริง ๆ ของหน้า */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch">
          <div className="min-w-0 flex-1">
            <AlertMarquee items={marqueeItems} />
          </div>
          {dq && dqBand ? (
            <Link
              href="/health"
              className="surface surface-interactive group relative flex shrink-0 items-center gap-3 px-4 py-3 sm:w-64"
            >
              {/* แสงเหลือบสีตามเกณฑ์คะแนน (ดี=เขียว / เตือน=เหลือง / แย่=แดง) ใช้ scoreBand เป็นตัวตัดสินเหมือนวงแหวน */}
              <HoverGlow tone={dqBand === "good" ? "emerald" : dqBand === "warn" ? "amber" : "red"} />
              <div className="relative z-10 flex min-w-0 flex-1 items-center gap-3">
                <HealthScoreBadge score={dq.score} band={dqBand} />
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-foreground">สุขภาพข้อมูล</p>
                  <p className="text-2xs tabular-nums text-muted-foreground"><AnimatedNumber value={dq.totalIssues} /> รายการต้องตรวจ</p>
                </div>
              </div>
              <span className="relative z-10 shrink-0 font-manrope text-xl font-bold tabular-nums text-foreground"><AnimatedNumber value={dq.score} />%</span>
            </Link>
          ) : (
            // query สุขภาพข้อมูลพัง — โชว์ลิงก์เปล่าๆ แทนที่จะซ่อนหายไปเงียบๆ ยังกดไปเช็คที่ /health เองได้
            <Link href="/health" className="surface flex shrink-0 items-center px-4 py-3 text-xs font-medium text-muted-foreground sm:w-64">
              สุขภาพข้อมูล — ตรวจสอบไม่สำเร็จ ลองดูที่หน้ารายละเอียด
            </Link>
          )}
        </div>

        <WelcomeBar name={op.name} />

        {/* ต้องดำเนินการ */}
        <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">ต้องดำเนินการ</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {/* key รวม label ด้วยเผื่อ href ซ้ำกันในอนาคต — ใช้ href อย่างเดียวเสี่ยง key ซ้ำ React reconcile ผิดตัว */}
          {actions.map((a) => {
            // โทนแดง = ของค้าง/เกินกำหนดจริงตามที่กำหนดไว้ตอนสร้าง action นี้แล้ว — ไม่ได้คิดเงื่อนไขใหม่
            const isUrgent = a.tone === "red" && a.count > 0;
            return (
              <Link key={`${a.href}|${a.label}`} href={a.href} className={ACTION_STYLE}>
                {isUrgent && <span className="beam-ring" aria-hidden="true" />}
                <HoverGlow tone={a.tone} />
                <div className="relative z-10 flex items-center gap-3">
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${STAT_TILE_ACCENTS[a.tone].chip}`}>
                    <a.icon className="h-[18px] w-[18px]" />
                  </span>
                  <span className="text-xs font-medium text-foreground">{a.label}</span>
                </div>
                <div className="relative z-10 flex flex-col items-end">
                  <span className="kpi-value font-manrope tabular-nums text-foreground"><AnimatedNumber value={a.count} /></span>
                  {a.sub && <span className="mt-0.5 text-2xs tabular-nums text-muted-foreground">{a.sub}</span>}
                </div>
              </Link>
            );
          })}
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
