import "server-only";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { thTodayDate } from "@/lib/utils";
import { getPolicy } from "@/lib/policy/policy-server";
import { OPEN_TICKET_WHERE } from "@/lib/repair-status";
import { IT_SUPPORT_STREAM_ID } from "@/lib/stream-config";
import { NAS_LATE_HOURS, NAS_STALE_HOURS } from "@/lib/nas/report-util";
import { loadSignageOfflineAlerts } from "@/lib/signage/signage-alerts-load";
import { countServiceDown } from "@/lib/monitor/alerts";
import { PDPA_REQUEST_ALERT_DAYS } from "@/lib/pdpa-alerts";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { mobileSimWhere, networkSimWhere, upsBatteryWhere, warrantySoonWhere } from "@/lib/alerts/expiry-where";

/**
 * ตัวนับของกระดิ่งที่ "ไม่ขึ้นกับผู้ใช้" — แยกออกจาก getAlertPulse (actions/alerts.ts) มาแคชร่วมกันทุกคน
 *
 * getAlertPulse ถูก poll ทุก 60 วิ ต่อแท็บ ต่อผู้ใช้ เดิมยิง ~38 query ทุกครั้ง ทั้งที่ ~25 ตัวให้ค่าเดียวกันทุกคน
 * ตอนนี้ตัวนับกลุ่มนี้ยิงไม่เกินครั้งละ 30 วิ ทั้งระบบ · ส่วนที่ผูกผู้ใช้ (clearedAt, หมวดป๊อปอัป, รายการล่าสุด)
 * ยังนับสดใน getAlertPulse เหมือนเดิม (ห้ามย้ายเข้ามาในนี้ — แคชนี้ใช้ร่วมทุกคน)
 *
 * แท็ก: จุดเขียนข้อมูลที่ล้างกระดาน /alerts หรือกระดานคำร้องอยู่แล้วจะล้างตัวนับนี้ด้วย (ไม่ต้องรอ 30 วิ)
 * ค่าที่คืนเป็นตัวเลขล้วน (unstable_cache เก็บด้วย JSON)
 *
 * ⚠️ เงื่อนไขทุกตัวต้องตรงกับหมวดเดียวกันใน getAlerts() (lib/alerts.ts) — ไม่งั้นกดล้างในกระดิ่งแล้วเลขไม่ถึง 0
 *    หมวดนับถอยหลัง (ประกัน/UPS/SIM) ใช้ where จาก alerts/expiry-where.ts ตัวเดียวกับรายการ
 */
export type SharedPulseCounts = {
  newRequests: number; overdueRepairs: number; dueTodayRepairs: number; pmOverdue: number; pmDueToday: number;
  outOfStock: number; overdueLoan: number; warrantySoon: number; upsSoon: number; simSoon: number;
  pendingAccessRequests: number; hisPending: number; crmPending: number; facilityPending: number;
  designPendingRequests: number; designOverdue: number; procurementPending: number; loanPending: number;
  nasDegraded: number; nasOffline: number; nasLowSpace: number; pdpaBreachOpen: number; pdpaRequestDue: number;
  screenOffline: number; serviceDown: number;
};

async function loadSharedPulseCounts(): Promise<SharedPulseCounts> {
  const now = new Date();
  // expectedReturn/dueDate/warrantyEnd ฯลฯ เป็น @db.Date (เที่ยงคืน UTC) — เทียบกับเที่ยงคืนวันนี้ ไม่ใช่ now ตรง ๆ
  // เทียบกับ now ตรง ๆ จะนับใบที่ครบกำหนด "วันนี้" เป็นเกินกำหนดไปด้วยทั้งวัน (ดู src/lib/alerts.ts)
  const todayStart = thTodayDate(now);
  const todayEnd = new Date(todayStart.getTime() + 86400000 - 1);
  // เลขแดง = เหลือไม่เกิน redTierDays แต่ต้องไม่ยาวกว่าหน้าต่างเตือนของหมวดนั้น (ไม่งั้นกระดิ่งนับของที่ศูนย์แจ้งเตือนยังไม่แสดง)
  const { alertWindows: W, redTierDays } = await getPolicy();
  const red = (k: keyof typeof W) => Math.min(redTierDays, W[k]);
  const nasStaleBefore = new Date(now.getTime() - NAS_STALE_HOURS * 3_600_000), nasLateBefore = new Date(now.getTime() - NAS_LATE_HOURS * 3_600_000);
  const openTicket = OPEN_TICKET_WHERE;

  const [
    newRequests, overdueRepairs, dueTodayRepairs, pmOverdue, pmDueToday, outOfStock, overdueLoan,
    warrantySoon, upsSoon, mobileSimSoon, netSimSoon, pendingAccessRequests, hisPending, crmPending, facilityPending,
    designPendingRequests, designOverdue, procurementPending, loanPending, nasDegraded, nasOffline, nasLowSpace,
    pdpaBreachOpen, pdpaRequestDue, screenOffline, serviceDown,
  ] = await Promise.all([
    // เฉพาะ IT support — จุดแดงบน sidebar/หน้า /today ต้องไม่ปนกองงาน HIS/CRM
    prisma.repairRequest.count({ where: { status: "new", deletedAt: null, streamId: IT_SUPPORT_STREAM_ID } }),
    prisma.repairTicket.count({ where: { ...openTicket, expectedReturn: { lt: todayStart } } }),
    prisma.repairTicket.count({ where: { ...openTicket, expectedReturn: { gte: todayStart, lte: todayEnd } } }),
    prisma.pmSchedule.count({ where: { status: { not: "done" }, dueDate: { lt: todayStart }, deletedAt: null } }),
    prisma.pmSchedule.count({ where: { status: { not: "done" }, dueDate: { gte: todayStart, lte: todayEnd }, deletedAt: null } }),
    prisma.stockItem.count({ where: { isActive: true, onHand: { lte: 0 } } }),
    prisma.assetLoan.count({ where: { status: "picked_up", endDate: { lt: todayStart } } }),
    // นับถอยหลังที่เข้าเกณฑ์แดง (≤ redTierDays) — where ตัวเดียวกับรายการ เปลี่ยนแค่ความยาวหน้าต่าง
    prisma.asset.count({ where: warrantySoonWhere(todayStart, red("warranty")) }),
    prisma.assetUpsDetail.count({ where: upsBatteryWhere(todayStart, red("ups")) }),
    // หมวด "sim" ในรายการรวม SIM มือถือ/แท็บเล็ต + SIM ของอุปกรณ์เครือข่าย — เดิมตัวนับนับแค่มือถือ
    prisma.assetMobileDetail.count({ where: mobileSimWhere(todayStart, red("sim")) }),
    prisma.assetNetworkDetail.count({ where: networkSimWhere(todayStart, red("sim")) }),
    prisma.accessRequest.count({ where: { status: "pending", deletedAt: null } }),
    prisma.repairRequest.count({ where: { status: "new", deletedAt: null, streamId: { not: IT_SUPPORT_STREAM_ID }, stream: { code: "his" } } }),
    prisma.repairRequest.count({ where: { status: "new", deletedAt: null, streamId: { not: IT_SUPPORT_STREAM_ID }, stream: { code: "crm" } } }),
    // คำร้องระบบ รปภ/แม่บ้าน/ยานพาหนะ (stream facility, 2569-10-19)
    prisma.repairRequest.count({ where: { status: "new", deletedAt: null, stream: { code: "facility" } } }),
    prisma.designRequest.count({ where: { status: "new", deletedAt: null } }),
    prisma.designRequest.count({ where: { deletedAt: null, status: { in: ["accepted", "in_progress", "waiting_info", "review"] }, committedDueDate: { lt: todayStart } } }),
    // ต้องตรงกับ pendingProcurementRequests ใน lib/alerts.ts — มีรายการรอตัดสิน ไม่ใช่แค่ status="requested"
    prisma.procurementRequest.count({ where: { status: { in: ["requested", "verified"] }, deletedAt: null, items: { some: { status: "pending" } } } }),
    prisma.assetLoan.count({ where: { status: "requested" } }),
    // NAS 3 หมวด — เงื่อนไขต้องตรงกับ buildNasAlerts() ใน lib/nas/nas-alerts.ts
    prisma.nasDevice.count({ where: { health: "degraded" } }),
    prisma.nasDevice.count({ where: { OR: [{ collectedAt: { lt: nasLateBefore } }, { collectedAt: null, createdAt: { lt: nasStaleBefore } }] } }),
    prisma.nasVolume.count({ where: { isLowSpace: true } }),
    // PDPA 2 หมวด — เงื่อนไขตรงกับ lib/alerts.ts
    prisma.pdpaBreach.count({ where: { closedAt: null, officeNotifiedAt: null, officeNotRequiredReason: null } }),
    prisma.pdpaRequest.count({ where: { status: "open", dueDate: { lte: new Date(todayStart.getTime() + PDPA_REQUEST_ALERT_DAYS * 86400000) } } }),
    // จอประชาสัมพันธ์หลุด (หมวดที่ 47) — ใช้ตัวโหลดเดียวกับ getAlerts() · ต่อท้ายสุดเสมอ (destructuring ตามตำแหน่ง)
    loadSignageOfflineAlerts(now).then((r) => r.length),
    // บริการล่ม (หมวดที่ 50) — เงื่อนไขเดียวกับ buildServiceDownAlerts · ต่อท้ายสุด
    countServiceDown(now),
  ]);

  return {
    newRequests, overdueRepairs, dueTodayRepairs, pmOverdue, pmDueToday, outOfStock, overdueLoan,
    warrantySoon, upsSoon, simSoon: mobileSimSoon + netSimSoon, pendingAccessRequests, hisPending, crmPending, facilityPending,
    designPendingRequests, designOverdue, procurementPending, loanPending, nasDegraded, nasOffline, nasLowSpace,
    pdpaBreachOpen, pdpaRequestDue, screenOffline, serviceDown,
  };
}

export const getSharedPulseCounts = unstable_cache(loadSharedPulseCounts, ["alert-pulse-shared-counts"], {
  revalidate: 30,
  tags: [
    "dashboard-alerts", "dashboard-counts",
    PAGE_CACHE_TAGS.serviceRequests, PAGE_CACHE_TAGS.design, PAGE_CACHE_TAGS.accessRequests,
    PAGE_CACHE_TAGS.procurement, PAGE_CACHE_TAGS.stock, PAGE_CACHE_TAGS.assets, PAGE_CACHE_TAGS.policy,
  ],
});
