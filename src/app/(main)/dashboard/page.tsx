export const dynamic = "force-dynamic";
import { unstable_cache } from "next/cache";
import { nxFontVars } from "@/styles/nx-fonts";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { NxDashboard, type NxDashboardData, type NxTone } from "@/components/dashboard/nx-dashboard";
import { getCachedAlerts } from "@/lib/alerts";
import { categoriesFor, type AlertSeverity } from "@/lib/alerts/registry";
import { isRedTier } from "@/lib/utils/alert-throttle";
import { getPolicy } from "@/lib/policy/policy-server";
import { getOperator } from "@/lib/actions/_session";
import { OPEN_TICKET_WHERE } from "@/lib/repair-status";
import { getCachedDataQuality } from "@/lib/data-quality/run";
import { getCachedKpiMonthCard } from "@/lib/kpi/dashboard-summary";
import { IT_SUPPORT_STREAM_ID } from "@/lib/stream-config";
import { CATEGORY_ROUTE } from "@/lib/category-routes";
import { MOVEMENT_TYPE_LABEL_SHORT, MOVEMENT_TYPE_BADGE_VARIANT } from "@/lib/movement-type";
import { daysUntil, employeeDisplayName, formatDate, TH_TIME_ZONE, thTodayDate } from "@/lib/utils";
import { warrantySoonWhere } from "@/lib/alerts/expiry-where";


// ตัวเลขรวม (สถานะ/หมวด/ticket) — เปลี่ยนช้า cache 120 วิ (คืนเฉพาะตัวเลข ไม่มี Date เพื่อ cache ปลอดภัย)
const getDashboardCounts = unstable_cache(async () => {
  const [statusCounts, categoryCounts, categories, reportedTotal, reportedDone, openRepairs] = await Promise.all([
    prisma.asset.groupBy({ by: ["status"], where: { status: { not: "transferred" } }, _count: { status: true } }),
    prisma.asset.groupBy({ by: ["categoryId"], where: { status: { not: "transferred" } }, _count: { categoryId: true }, orderBy: { _count: { categoryId: "desc" } } }),
    prisma.assetCategory.findMany(),
    // การ์ด "แจ้งซ่อมทั้งหมด/เสร็จแล้ว" คือของ IT support โดยเฉพาะ — กันปนกับ HIS/CRM (เฟส 2 ของแผน)
    prisma.repairRequest.count({ where: { deletedAt: null, streamId: IT_SUPPORT_STREAM_ID } }),
    // converted = "ส่งซ่อมอยู่" ยังไม่จบ — คำร้องจะเป็น closed เองเมื่อใบซ่อมคืนของ (ดู syncRequestFromTicket)
    prisma.repairRequest.count({ where: { deletedAt: null, status: "closed", streamId: IT_SUPPORT_STREAM_ID } }),
    // "กำลังซ่อม/เคลม" นับ **ใบซ่อมที่เปิดอยู่** ไม่ใช่ Asset.status === "repair" (ให้ตรงกับหน้า /repairs ที่ลิงก์ไป)
    prisma.repairTicket.count({ where: OPEN_TICKET_WHERE }),
  ]);
  const statusMap = Object.fromEntries(statusCounts.map((s) => [s.status, s._count.status]));
  const categoryMap = Object.fromEntries(categories.map((c) => [c.id, c]));
  const categoryData = categoryCounts.map((c) => ({
    name: categoryMap[c.categoryId]?.nameTh ?? "-",
    code: categoryMap[c.categoryId]?.code ?? "",
    value: c._count.categoryId,
  }));
  const total = Object.values(statusMap).reduce((a, b) => a + b, 0);
  const reportedOpen = Math.max(0, reportedTotal - reportedDone);
  return { statusMap, categoryData, total, reportedTotal, reportedDone, reportedOpen, openRepairs };
  // tag ไว้เพื่อให้ revalidateRepairs() ล้างแคชนี้ได้ทันทีที่เปิด/ปิด/ยกเลิกใบซ่อม
}, ["dashboard-counts"], { revalidate: 120, tags: ["dashboard-counts"] });

async function getDashboardData() {
  const policy = await getPolicy();
  // ตัวเลขรวม cache ได้; ส่วนที่มีวันที่ (ประกันใกล้หมด/เคลื่อนไหวล่าสุด) ดึงสดแต่เบา
  const [counts, warrantyAlerts, recentMovements] = await Promise.all([
    getDashboardCounts(),
    // หน้าต่างเวลาต้องมาจากแหล่งเดียวกับระบบเตือน (policy.alertWindows.warranty) ไม่งั้นการ์ดกับ /alerts บอกคนละช่วง
    // ดึงทั้งหมดในหน้าต่าง (จำกัด 50) เพื่อวาดจุดบนเส้นเวลาได้ครบ — รายการแสดงแค่ 4–6 แถวแรก
    // where ตัวเดียวกับ /alerts (เริ่มที่เที่ยงคืนวันนี้ — warrantyEnd เป็น @db.Date เทียบกับ new Date() แถวที่หมดวันนี้หลุด)
    prisma.asset.findMany({
      where: warrantySoonWhere(thTodayDate(), policy.alertWindows.warranty),
      select: { assetId: true, deviceName: true, brand: true, warrantyEnd: true, category: { select: { nameTh: true } } },
      orderBy: { warrantyEnd: "asc" },
      take: 50,
    }),
    prisma.assetMovement.findMany({
      where: { voidedAt: null },
      select: {
        id: true, movementType: true, toLocation: true, notes: true, createdAt: true,
        asset: { select: { assetId: true, deviceName: true, category: { select: { nameTh: true } }, assignedEmployee: { select: { fullName: true, nickname: true } } } },
        toEmployee: { select: { fullName: true } },
        toDepartment: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 6,
    }),
  ]);
  return { ...counts, warrantyAlerts, recentMovements };
}

const SEV_TONE: Record<AlertSeverity, NxTone> = { critical: "crit", warning: "warn", info: "info" };
const BADGE_TONE: Record<string, NxTone> = { active: "ok", spare: "info", repair: "warn", retired: "info", lost: "crit" };
const STATUS_ORDER = [
  ["active", "ใช้งาน"],
  ["spare", "สำรอง"],
  ["retired", "ยกเลิก"],
  ["repair", "ส่งซ่อม"],
  ["lost", "สูญหาย"],
] as const;

export default async function DashboardPage() {
  const RED_TIER_DAYS = (await getPolicy()).redTierDays;
  // สุขภาพข้อมูลและ KPI เป็นการ์ดเสริม — query พังไม่ควรทำให้ทั้งหน้าแรก 500
  const [d, alerts, op, dq, kpiMonth] = await Promise.all([
    getDashboardData(),
    getCachedAlerts(),
    getOperator(),
    getCachedDataQuality().catch(() => null),
    getCachedKpiMonthCard().catch(() => null),
  ]);

  // ── ต้องดำเนินการ (แสดงยืม/PM เฉพาะตอนมีของค้าง — การ์ดค่า 0 ถาวรกลายเป็น noise) ──
  const expiringSoon = [
    ...alerts.warranty.filter((w) => isRedTier(w.days, RED_TIER_DAYS)),
    ...alerts.upsBattery.filter((u) => isRedTier(u.days, RED_TIER_DAYS)),
    ...alerts.sim.filter((s) => isRedTier(s.days, RED_TIER_DAYS)),
    ...alerts.contractExpiring.filter((c) => isRedTier(c.days, RED_TIER_DAYS)),
    ...alerts.ispContract.filter((i) => isRedTier(i.days, RED_TIER_DAYS)),
    ...alerts.domainExpiring.filter((i) => isRedTier(i.days, RED_TIER_DAYS)),
  ];
  const pmDue = alerts.pmOverdue.length + alerts.pmDueToday.length;
  const nasIssues = alerts.nasDegraded.length + alerts.nasOffline.length + alerts.nasLowSpace.length;
  const pdpaIssues = alerts.pdpaBreachUnreported.length + alerts.pdpaRequestDue.length;
  const actions: NxDashboardData["actions"] = [
    // NAS ขึ้นก่อนทุกการ์ด และแดงเมื่อข้อมูลไม่เข้าด้วย (ผู้ใช้ตัดสิน 2569-10-16 — ข้อมูล NAS ค้าง 8 วันโดยไม่มีใครเห็น เพราะเดิมเป็นการ์ดสีส้มปนกับรายการอื่น) · บอกสาเหตุจากรายการแรก
    ...(nasIssues > 0 ? [{ href: "/network/nas", label: "NAS ต้องตรวจสอบ", count: nasIssues, sub: alerts.nasDegraded.length > 0 ? "ดิสก์หรือ RAID ผิดปกติ" : alerts.nasOffline.length > 0 ? `ข้อมูลไม่เข้า — ${alerts.nasOffline[0].sub}`.slice(0, 90) : "พื้นที่เหลือต่ำ", tone: (alerts.nasDegraded.length > 0 || alerts.nasOffline.length > 0 ? "crit" : "warn") as NxTone }] : []),
    // PDPA — เหตุละเมิดมีเส้นตาย 72 ชม. ตามกฎหมาย แดงเมื่อมีเหตุค้างแจ้ง · คำขอเจ้าของข้อมูลใกล้ครบ 30 วันเป็นสีส้ม
    ...(pdpaIssues > 0 ? [{ href: alerts.pdpaBreachUnreported.length > 0 ? "/pdpa?tab=breach" : "/pdpa?tab=dsr", label: "PDPA ต้องดำเนินการ", count: pdpaIssues, sub: alerts.pdpaBreachUnreported.length > 0 ? `เหตุละเมิดยังไม่แจ้ง สคส. ${alerts.pdpaBreachUnreported.length}` : "คำขอเจ้าของข้อมูลใกล้ครบกำหนดตอบ", tone: (alerts.pdpaBreachUnreported.length > 0 ? "crit" : "warn") as NxTone }] : []),
    // บริการล่ม (หมวดที่ 50) — ขึ้นแดงก่อนการ์ดอื่นที่เหลือ บอกชื่อบริการแรก
    ...(alerts.serviceDown.length > 0 ? [{ href: "/network/monitor", label: "บริการล่ม", count: alerts.serviceDown.length, sub: alerts.serviceDown.map((s) => s.name).join(" · ").slice(0, 90), tone: "crit" as NxTone }] : []),
    ...(alerts.screenOffline.length > 0 ? [{ href: "/signage", label: "จอประชาสัมพันธ์หลุด", count: alerts.screenOffline.length, sub: alerts.screenOffline[0].sub.slice(0, 90), tone: "warn" as NxTone }] : []),
    ...(alerts.overdueLoan.length > 0 ? [{ href: "/loans", label: "ยืมอุปกรณ์เกินกำหนดคืน", count: alerts.overdueLoan.length, tone: "crit" as NxTone }] : []),
    ...(pmDue > 0 ? [{ href: "/pm", label: "PM เกินกำหนด / ครบวันนี้", count: pmDue, sub: alerts.pmOverdue.length > 0 ? `เกินกำหนด ${alerts.pmOverdue.length}` : undefined, tone: "warn" as NxTone }] : []),
    { href: "/alerts", label: `ประกัน / แบต UPS / SIM ใกล้หมด`, count: expiringSoon.length, sub: `ภายใน ${RED_TIER_DAYS} วัน`, tone: "warn" },
    { href: "/repairs/requests", label: "คำร้องแจ้งปัญหา รอดำเนินการ", count: d.reportedOpen, sub: `ดำเนินการแล้ว ${d.reportedDone.toLocaleString()} จาก ${d.reportedTotal.toLocaleString()}`, progress: d.reportedTotal ? d.reportedDone / d.reportedTotal : undefined, tone: "info" },
    { href: "/repairs", label: "กำลังซ่อม / เคลม", count: d.openRepairs, tone: "warn" },
    { href: "/stock", label: "ของสิ้นเปลืองใกล้หมด", count: alerts.lowStock.length, sub: alerts.outOfStock.length ? `หมดแล้ว ${alerts.outOfStock.length} รายการ` : undefined, tone: alerts.outOfStock.length ? "crit" : "warn" },
  ];

  // ── แถบข้อความวิ่ง + จำนวนแจ้งเตือนตามความเร่งด่วน — หมวดชุดเดียวกับกระดาน /alerts ──
  const alertMap = alerts as unknown as Record<string, unknown[] | undefined>;
  const boardCats = categoriesFor("board").map((c) => ({ c, n: alertMap[c.key]?.length ?? 0 })).filter((x) => x.n > 0);
  const alertCounts = { critical: 0, warning: 0, info: 0 };
  boardCats.forEach(({ c, n }) => { alertCounts[c.severity] += n; });
  const ticker = boardCats.slice(0, 12).map(({ c, n }) => ({ href: c.href, label: c.title, count: n, tone: SEV_TONE[c.severity] }));
  // "ยังไม่ตรวจ PM ปีนี้" เป็นตัวเลขแยก (ไม่ใช่รายการ) แต่กระดาน /alerts นับรวมในกอง "งานค้าง" — นับให้ตรงกัน
  if (alerts.notInspected > 0) {
    alertCounts.info += alerts.notInspected;
    ticker.push({ href: "/pm", label: "ยังไม่ตรวจ PM ปีนี้", count: alerts.notInspected, tone: "info" });
  }

  const categories = d.categoryData.slice(0, 10).map((c) => ({ name: c.name, value: c.value, href: CATEGORY_ROUTE[c.code] ?? null }));
  const atLabel = (dt: Date) => dt.toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: TH_TIME_ZONE });

  const data: NxDashboardData = {
    name: op.name,
    ticker,
    actions,
    total: d.total,
    status: STATUS_ORDER.map(([key, label]) => ({ key, label, count: d.statusMap[key] ?? 0 })),
    warrantyIn90: alerts.warranty.length,
    categories,
    categoryTotal: categories.reduce((a, c) => a + c.value, 0),
    warranty: d.warrantyAlerts.map((a) => ({
      assetId: a.assetId,
      title: [a.assetId, a.brand].filter(Boolean).join(" · "),
      sub: [a.category?.nameTh, a.deviceName, a.warrantyEnd ? `หมด ${formatDate(a.warrantyEnd)}` : null].filter(Boolean).join(" · "),
      days: a.warrantyEnd ? (daysUntil(a.warrantyEnd) ?? 0) : 0,
      href: `/assets/item/${a.assetId}`,
    })),
    movements: d.recentMovements.map((m) => {
      const user = m.asset?.assignedEmployee ? employeeDisplayName(m.asset.assignedEmployee.fullName, m.asset.assignedEmployee.nickname) : null;
      const who = m.toEmployee?.fullName || m.toDepartment?.name || null;
      const context = m.movementType === "repair_out" ? (m.toLocation || m.notes || null) : (who || m.toLocation || user);
      return {
        id: m.id,
        tag: MOVEMENT_TYPE_LABEL_SHORT[m.movementType] ?? m.movementType,
        tone: BADGE_TONE[MOVEMENT_TYPE_BADGE_VARIANT[m.movementType]] ?? "info",
        title: m.asset?.deviceName || m.asset?.assetId || m.asset?.category?.nameTh || "-",
        sub: [m.asset?.category?.nameTh, context].filter(Boolean).join(" · "),
        at: m.createdAt.toISOString(),
        atLabel: atLabel(m.createdAt),
        href: m.asset ? `/assets/item/${m.asset.assetId}` : "/reports/executive",
      };
    }),
    kpi: kpiMonth
      ? {
          year: kpiMonth.summary.year,
          month: kpiMonth.summary.month,
          pass: kpiMonth.summary.pass,
          fail: kpiMonth.summary.fail,
          empty: kpiMonth.summary.empty,
          total: kpiMonth.summary.pass + kpiMonth.summary.fail + kpiMonth.summary.empty,
          problems: kpiMonth.problems.map((p) => ({ key: p.metricKey, name: p.metricName, status: p.status })),
        }
      : null,
    health: dq ? { score: dq.score, issues: dq.totalIssues } : null,
    alertCounts,
  };

  return (
    <PageShell title="แดชบอร์ด" subtitle="ภาพรวมทรัพย์สิน IT ทั้งหมด">
      <div className={nxFontVars}>
        <NxDashboard data={data} />
      </div>
    </PageShell>
  );
}
