import "server-only";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { listPendingKpiPeriods } from "@/lib/kpi/pending";
import { currentFiscalYearBE, daysUntil, thTodayDate, todayISOInThailand } from "@/lib/utils";
import type { AlertAck } from "@prisma/client";
import { pendingRequestAgeDays } from "@/lib/utils/pending-request-age";
import { UNTRACEABLE_ASSET_WHERE, UNTRACEABLE_ASSET_REASON } from "@/lib/untraceable-asset";
import { ALERT_CATEGORIES, countRedTier, type AlertCategoryKey } from "@/lib/alerts/registry";
import { buildAlertKey, isSuppressed } from "@/lib/alerts/ack-key";
import { conditionHash } from "@/lib/alerts/ack-hash";
import {
  dateWindow, ispContractWhere, mobileSimWhere, networkSimWhere, softwareLicenseExpiryWhere, upsBatteryWhere,
  warrantyExpiredWhere, warrantySoonWhere,
} from "@/lib/alerts/expiry-where";
import { OPEN_TICKET_WHERE } from "@/lib/repair-status";
import { getPolicy } from "@/lib/policy/policy-server";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { accessRequestKindLabel } from "@/lib/access-request-flow";
import { getStaleOfflineDevices, getEdrMissingDevices, getRecentCriticalChanges, STALE_OFFLINE_DAYS } from "@/lib/agent-computers-query";
import { getM365OrphanLicenses, getM365VanishedAccounts } from "@/lib/m365-sync";
import { IT_SUPPORT_STREAM_ID } from "@/lib/stream-config";
import { mergeStreamSla, slaMinutesFor } from "@/lib/stream-sla";
import { getTicketConfig } from "@/lib/ticket-config";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { addBusinessMinutes, withStreamLeave } from "@/lib/business-hours";
import { buildNasAlerts } from "@/lib/nas/nas-alerts";
import { loadIpScanNewUnknownAlerts } from "@/lib/ip-scanner/alert";
import { loadSignageOfflineAlerts } from "@/lib/signage/signage-alerts-load";
import { loadMonitorAlerts } from "@/lib/monitor/alerts";
import { loadRestoreDrillAlerts } from "@/lib/backup-drill-alerts";
import { loadOnboardingAlerts } from "@/lib/onboarding/alerts";
import { buildPdpaBreachAlerts, buildPdpaRequestAlerts, PDPA_REQUEST_ALERT_DAYS } from "@/lib/pdpa-alerts";

export type AlertItem = {
  assetId?: string; name: string; sub: string; href: string; days?: number | null;
  /** PK ของแถวที่ alert ชี้ไป (ห้ามใช้ assetId/ticketNo — คนแก้ได้) ใช้ประกอบรหัส ack */
  entityId: number;
  /** ฟิลด์ที่นิยาม "ปัญหาใบนี้" — ต่อประกัน/เลื่อน ETA แล้วค่านี้เปลี่ยน ack เดิมหมดผลเอง */
  conditionParts: string;
  /** เติมโดย applyAcks() — UI ส่งสองค่านี้กลับมาตอนกดรับทราบ/พัก */
  ackKey?: string;
  condHash?: string;
};

/** รายการที่ถูกกลบอยู่ตอนนี้ — สำหรับ toggle "แสดงรายการที่พักไว้ (N)" บนกระดาน */
export type SuppressedAlert = {
  category: AlertCategoryKey; alertKey: string; name: string; sub: string; href: string;
  reason: string | null;
  /** ISO string ไม่ใช่ Date — ค่านี้ผ่าน unstable_cache ซึ่ง serialize Date ไม่คงรูป */
  snoozeUntil: string | null;
  ackedByEmail: string | null;
};
/** เครื่องไม่มีผู้ถือครอง — มี id จริงของ Asset เพื่อเรียก issueAsset() มอบหมายเจ้าของได้ทันทีจาก /today */
export type NoOwnerAlertItem = AlertItem & { id: number };
/** ของสิ้นเปลืองหมด/ใกล้หมด — มี id จริงของ StockItem + จำนวนคงเหลือ/หน่วย เพื่อรับเข้าด่วนได้ทันทีจาก /today */
export type StockAlertItem = AlertItem & { id: number; onHand: number; unit: string };
/** ใบแจ้งซ่อมรอรับเข้า — มีจำนวนวันที่ค้างมาแล้ว (คำนวณจาก createdAt จริง) เพื่อเน้นแถวที่ค้างนานผิดปกติ */
export type PendingRequestAlertItem = AlertItem & { ageDays: number };
export type PendingAccessRequestAlertItem = AlertItem & { ageDays: number };
export type Alerts = {
  warranty: AlertItem[];      // ประกันหมดใน 90 วัน
  warrantyExpired: AlertItem[]; // ประกันหมดแล้ว
  upsBattery: AlertItem[];    // UPS เปลี่ยนแบตใน 30 วัน
  sim: AlertItem[];           // SIM หมดใน 30 วัน
  software: AlertItem[];      // Software license หมดอายุใน 90 วัน
  softwareRegister: AlertItem[]; // ทะเบียนซอฟต์แวร์ ISO ใกล้หมดอายุ (ไม่ผูก license จริง)
  lowStock: StockAlertItem[];      // ของสิ้นเปลืองต่ำกว่า reorder
  outOfStock: StockAlertItem[];    // ของสิ้นเปลืองหมด (0)
  noOwner: NoOwnerAlertItem[];       // active แต่ไม่มีผู้ถือครอง (ผิดกฎ)
  overdueRepair: AlertItem[]; // ส่งซ่อมเกินกำหนดคืน
  dueTodayRepair: AlertItem[]; // ส่งซ่อมครบกำหนดคืนวันนี้ (ยังไม่เกิน)
  pendingRequests: PendingRequestAlertItem[]; // ใบแจ้งซ่อมรอรับเข้า (เฉพาะ it_support)
  waitingPartsLong: AlertItem[]; // คำร้องค้างสถานะ "รออะไหล่" นานเกิน WAITING_PARTS_LONG_DAYS วัน (กันลืม — ไม่มีเพดานหยุดนาฬิกา)
  ackOverdue: AlertItem[]; // เลย SLA ตอบรับแล้วยังไม่มีใครกดรับเรื่อง (สัญญาณว่าเจ้าของ stream ไม่อยู่/ไม่เห็น)
  reporterConfirmed: AlertItem[]; // ผู้แจ้งกดยืนยันว่าใช้งานได้แล้ว รอเจ้าหน้าที่ปิดงาน
  reporterReplied: AlertItem[]; // ผู้แจ้งพิมพ์ตอบกลับจากหน้าติดตาม รอทีมอ่าน/ตอบ
  hisPendingRequests: AlertItem[]; // คำร้องระบบ HIS รอรับเข้า (ณภัทรดูแล)
  crmPendingRequests: AlertItem[]; // คำร้องระบบ CRM รอรับเข้า (ปรเมศวร์ดูแล)
  facilityPendingRequests: AlertItem[]; // คำร้องระบบ รปภ/แม่บ้าน/ยานพาหนะ รอรับเข้า (stream facility, 2569-10-19)
  pendingAccessRequests: PendingAccessRequestAlertItem[]; // คำขอสิทธิ์ใช้งานระบบรออนุมัติ
  designPendingRequests: AlertItem[]; // งานกราฟิกรอรับงาน (สถานะ new)
  designOverdue: AlertItem[]; // งานกราฟิกรับแล้วแต่เลย committedDueDate ยังไม่ส่งมอบ
  pmOverdue: AlertItem[];     // PM เกินกำหนด
  pmDueToday: AlertItem[];    // PM ครบกำหนดวันนี้ (ยังไม่เกิน)
  ispContract: AlertItem[];   // สัญญา ISP ใกล้หมด (90 วัน)
  contractExpiring: AlertItem[]; // สัญญา/MA ใกล้หมด (60 วัน)
  componentWarranty: AlertItem[]; // ประกันชิ้นส่วนคอม (CPU/GPU/SSD…) ใกล้หมดใน 90 วัน
  overdueLoan: AlertItem[];   // ยืมอุปกรณ์ไปแล้วเลยกำหนดคืน
  agentOffline: AlertItem[];  // เครื่อง Agent Computers เงียบหายเกิน STALE_OFFLINE_DAYS วัน
  agentEdrMissing: AlertItem[]; // เครื่องที่ไม่พบ EDR
  agentCriticalChange: AlertItem[]; // การเปลี่ยนแปลงระดับ critical ใน 24 ชม.ล่าสุด
  screenOffline: AlertItem[]; // จอประชาสัมพันธ์ที่หลุดในเวลาเปิด (signage/signage-alerts.ts)
  serviceDown: AlertItem[]; // บริการที่เฝ้าดูล่มอยู่ (monitor/monitor.pure.ts)
  domainExpiring: AlertItem[]; // โดเมน/ใบรับรอง SSL ใกล้หมดอายุ (monitor/monitor.pure.ts)
  ipScanNewUnknown: AlertItem[]; // เครื่องไม่รู้จักที่เพิ่งโผล่ในวง VLAN 1 (หน้าสแกน IP)
  m365OrphanLicense: AlertItem[]; // พนักงานพ้นสภาพแต่ยังถือ M365 license (เสียค่า seat เปล่า)
  m365VanishedAccount: AlertItem[]; // บัญชี M365 ถูกลบทั้งบัญชีแล้ว แต่พนักงานยังตั้ง active ในระบบ
  kpiPending: AlertItem[];    // งวด KPI ที่ถึงกำหนดแล้วแต่ยังไม่ได้กรอก (เฉพาะข้อที่กรอกมือ)
  projectOverdue: AlertItem[]; // โครงการงบประมาณเลยกำหนด (endDate) แต่ยังไม่เสร็จ (status≠done)
  projectChangeRequestPending: AlertItem[]; // คำขอแก้ไขโครงการที่ยังรออนุมัติ
  pendingProcurementRequests: AlertItem[]; // คำขอเบิกของใหม่รอ IT ตรวจสอบ (ยังมีรายการ pending — ครอบใบที่ตรวจของชำรุดแล้วด้วย)
  pendingLoanRequests: AlertItem[]; // คำขอยืมของใหม่รออนุมัติ (status="requested")
  procurementStockArrived: AlertItem[]; // รายการ "รอของเข้า" ที่คลังมีของแล้ว — IT จ่ายต่อได้ทันที
  nasDegraded: AlertItem[];   // NAS ที่ดิสก์/RAID/วอลุ่มผิดปกติ (NasDevice.health = degraded)
  nasOffline: AlertItem[];    // NAS ที่ไม่มีข้อมูลชุดใหม่เกิน NAS_STALE_HOURS
  nasLowSpace: AlertItem[];   // วอลุ่มของ NAS ที่พื้นที่เหลือต่ำกว่าเกณฑ์
  resignedHolding: AlertItem[]; // อุปกรณ์ที่ยังผูกกับพนักงานที่ลาออกแล้ว (ไม่ได้ติ๊กคืนตอนตั้งลาออก)
  restoreDrillDue: AlertItem[]; // ครบกำหนดซ้อมกู้คืน หรือยังไม่เคยซ้อม (backup-drill-alerts.ts)
  onboardingNotReady: AlertItem[]; // พนักงานใหม่ใกล้เริ่มงานแต่ยังเตรียมไม่ครบ (onboarding/alerts.ts)
  pdpaBreachUnreported: AlertItem[]; // เหตุละเมิด PDPA ที่ยังไม่แจ้ง สคส. และไม่ได้บันทึกเหตุผลที่ไม่ต้องแจ้ง
  pdpaRequestDue: AlertItem[];  // คำขอเจ้าของข้อมูลที่ยังเปิด เหลือ ≤ 7 วันก่อนครบ 30 วัน หรือเลยแล้ว
  notInspected: number;       // ยังไม่ตรวจ PM ปีปัจจุบัน (นับ)
  urgentCount: number;        // สำหรับกระดิ่ง (≤30 วัน + ของหมด)
  suppressed: SuppressedAlert[]; // ที่ถูกรับทราบ/พักไว้ (ถูกตัดออกจาก 17 หมวดข้างบนแล้ว)
};

/**
 * ตัดรายการที่ถูกรับทราบ/พักไว้ออก แล้วเติมรหัส ack ให้รายการที่เหลือ
 *
 * ทำที่นี่ที่เดียวปลายทางของ getAlerts() ทุก surface (หน้าแรก/today/กระดาน/กระดิ่ง/digest)
 * จึงเคารพการปิดเตือนโดยอัตโนมัติ ไม่ต้องไล่ใส่ตัวกรองทีละหน้า
 */
function applyAcks<T extends Record<string, AlertItem[]>>(
  raw: T, now: Date, acks: AlertAck[], escalationDays: readonly number[],
): { visible: T; suppressed: SuppressedAlert[] } {
  // acks = ทั้งตาราง alert_acks — ตารางนี้เล็กตลอดไป (reaper ใน cron กวาดแถวที่เงื่อนไขหายแล้วทิ้งทุกวัน)
  // ดึงทั้งตารางถูกกว่าไล่ query ทีละหมวด · ผู้เรียกดึงมาพร้อม query อื่นแล้วส่งเข้ามา
  const byKey = new Map(acks.map((k) => [k.alertKey, k]));
  const suppressed: SuppressedAlert[] = [];
  const visible = {} as T;

  for (const key of Object.keys(raw) as (keyof T & AlertCategoryKey)[]) {
    const kept: AlertItem[] = [];
    for (const item of raw[key]) {
      const alertKey = buildAlertKey(key, item.entityId, item.days, escalationDays);
      const hash = conditionHash(item.conditionParts);
      const ack = byKey.get(alertKey);
      if (ack && isSuppressed(ack, hash, now)) {
        suppressed.push({
          category: key, alertKey, name: item.name, sub: item.sub, href: item.href,
          reason: ack.reason, snoozeUntil: ack.snoozeUntil?.toISOString() ?? null, ackedByEmail: ack.ackedByEmail,
        });
        continue;
      }
      kept.push({ ...item, ackKey: alertKey, condHash: hash });
    }
    visible[key] = kept as T[keyof T & AlertCategoryKey];
  }
  return { visible, suppressed };
}

/** วันคงเหลือ (นับจากเที่ยงคืนวันนี้) — ให้ตรงกับ daysUntil ที่ dashboard ใช้ */
function daysTo(d: Date): number {
  return daysUntil(d) ?? 0;
}

/**
 * เพดานจำนวนแถวต่อหมวดใน getAlerts()
 *
 * reaper (src/lib/alerts/reaper.ts) ต้องรู้ค่านี้ — หมวดไหนที่ผลลัพธ์ชนเพดานแปลว่ารายการถูกตัด
 * ถ้าไปกวาด ack ของหมวดนั้นจะลบ ack ที่ยังใช้อยู่ของรายการที่โผล่ไม่ถึง แล้ว alert จะเด้งกลับมาเอง
 */
/** เกณฑ์ "รออะไหล่นานผิดปกติ" (วันปฏิทิน) — ใช้คู่กับ waitingPartsLong เท่านั้น */
export const WAITING_PARTS_LONG_DAYS = 30;

export const ALERT_QUERY_CAP = {
  warrantyExpired: 50, noOwner: 100, pendingRequests: 50, pmOverdue: 50, pmDueToday: 50, overdueLoan: 50,
  pendingAccessRequests: 50, programmerPendingRequests: 50, designPendingRequests: 50, designOverdue: 50,
  reporterConfirmed: 50, reporterReplied: 50, ackOverdue: 50, waitingPartsLong: 50, resignedHolding: 100, pdpaBreachUnreported: 50, pdpaRequestDue: 50,
  pendingProcurementRequests: 50, pendingLoanRequests: 50, procurementStockArrived: 200,
  // programmerPendingRequests = เพดานของ query รวม HIS+CRM ที่ยังยิงครั้งเดียวแล้วค่อยแยกกองใน JS
} as const;

/** ส่วนวันที่ของลายนิ้วมือเงื่อนไข — เอาแค่ระดับวัน เพราะฟิลด์พวกนี้เป็น @db.Date */
function ymd(d: Date | null | undefined): string {
  return d ? d.toISOString().slice(0, 10) : "-";
}

export async function getAlerts(): Promise<Alerts> {
  const now = new Date();
  const currentBE = currentFiscalYearBE(now);
  const todayStart = thTodayDate(now);
  // คอลัมน์ที่เทียบเป็นวันที่ล้วน (เที่ยงคืน UTC ของวันนั้น) — ปลายช่วงของ "วันนี้" จึงนับจาก todayStart ไม่ใช่นาฬิกาของเครื่อง
  const todayEnd = new Date(todayStart.getTime() + 86400000 - 1);
  // ช่วง "ใกล้หมด" ของคอลัมน์ @db.Date ทั้งหมดเริ่มที่เที่ยงคืนวันนี้ (dateWindow) — เดิมเริ่มที่ new Date()
  // แถวที่หมด "วันนี้" จึงหลุดจากหมวดใกล้หมดตั้งแต่ 07:00 น. (ประกันไปโผล่ใน "หมดแล้ว" ก่อนหมดจริง)
  // หน้าต่างเตือนต่อหมวด + เส้นเลขแดง — /settings/policies (ค่าเริ่มต้น = ค่าที่เคยฝังที่นี่: 90/30/60)
  const policy = await getPolicy();
  const W = policy.alertWindows;
  const inComponent = dateWindow(todayStart, W.component);
  const inLicense = dateWindow(todayStart, W.license);
  const inContract = dateWindow(todayStart, W.contract);

  // query ที่ไม่ต้องรอผลของ Promise.all ใหญ่ — เริ่มพร้อมกันเลย (เดิม await ทีละตัวต่อท้าย ~8 รอบ round-trip)
  // แยกเป็นอาร์เรย์ของตัวเองเพื่อไม่ต้องแตะ destructuring แบบ positional ของก้อนใหญ่ด้านล่าง
  const waitingSince = new Date(now.getTime() - WAITING_PARTS_LONG_DAYS * 86400000);
  const extrasPromise = Promise.all([
    // คำร้องที่ค้าง "รออะไหล่" นานผิดปกติ — นับจากช่วงหยุดนาฬิกาที่ยังเปิดอยู่ ไม่ใช่ updatedAt (แก้ช่องอื่นของใบแล้ว updatedAt ขยับ)
    prisma.repairRequest.findMany({
      where: { deletedAt: null, status: "waiting_parts", pauses: { some: { endedAt: null, startedAt: { lte: waitingSince } } } },
      select: { id: true, requestNo: true, reporterName: true, pauses: { where: { endedAt: null }, select: { startedAt: true }, orderBy: { startedAt: "asc" }, take: 1 } },
      orderBy: { createdAt: "asc" }, take: ALERT_QUERY_CAP.waitingPartsLong,
    }),
    // ลาออกแล้วยังค้างคืน · ไม่รวมคนที่ลบ (soft delete คืนของให้แล้ว)
    prisma.employee.findMany({
      where: { isActive: false, deletedAt: null, OR: [{ assignedAssets: { some: {} } }, { simsHeld: { some: { deletedAt: null } } }] },
      select: {
        id: true, fullName: true, resignDate: true,
        assignedAssets: { select: { id: true, assetId: true, deviceName: true, category: { select: { nameTh: true } } }, orderBy: { assetId: "asc" } },
        simsHeld: { where: { deletedAt: null }, select: { id: true, phoneNumber: true } },
      },
      orderBy: { resignDate: "asc" }, take: ALERT_QUERY_CAP.resignedHolding,
    }),
    // NAS (ADR 0026) — มีไม่กี่เครื่อง ไม่ดึง lastPayload · กติกาอยู่ที่ nas/nas-alerts.ts ที่เดียว
    prisma.nasDevice.findMany({
      select: {
        id: true, name: true, lowSpaceThresholdGb: true, health: true, reasons: true,
        lastReportAt: true, collectedAt: true, lastCollectorError: true, createdAt: true,
        volumes: { select: { id: true, name: true, sizeGb: true, freeGb: true, isLowSpace: true }, orderBy: { id: "asc" } },
      },
      orderBy: { id: "asc" },
    }),
    // PDPA — กติกาและข้อความอยู่ที่ lib/pdpa-alerts.ts · เงื่อนไขต้องตรงกับตัวนับใน getAlertPulse (actions/alerts.ts)
    prisma.pdpaBreach.findMany({
      where: { closedAt: null, officeNotifiedAt: null, officeNotRequiredReason: null },
      select: { id: true, breachNo: true, title: true, discoveredAt: true },
      orderBy: { discoveredAt: "asc" }, take: ALERT_QUERY_CAP.pdpaBreachUnreported,
    }),
    prisma.pdpaRequest.findMany({
      where: { status: "open", dueDate: { lte: new Date(todayStart.getTime() + PDPA_REQUEST_ALERT_DAYS * 86400000) } },
      select: { id: true, requestNo: true, requestType: true, dueDate: true },
      orderBy: { dueDate: "asc" }, take: ALERT_QUERY_CAP.pdpaRequestDue,
    }),
    // งวด KPI ที่ค้างกรอก — query แยกเบา ๆ (ดู kpi/pending.ts ว่าทำไมไม่เรียก loadKpiYear ที่นี่)
    listPendingKpiPeriods(now),
    getTicketConfig(),
    loadBusinessHours(),
    // ตาราง ack ทั้งตาราง (applyAcks) — ไม่ขึ้นกับผลของ query อื่น
    prisma.alertAck.findMany(),
  ]);

  const [mainRows, extraRows] = await Promise.all([Promise.all([
    // ประกันใกล้หมด — ไม่ใส่ take: dashboard ใช้ .length เป็น "ประกันหมดใน 90 วัน" และ reaper ถือว่าหมวดที่ไม่มีเพดานคือครบ
    // ดึงเฉพาะคอลัมน์ที่ใช้ (เดิม include ดึงทั้งแถว Asset ~60 คอลัมน์)
    prisma.asset.findMany({
      where: warrantySoonWhere(todayStart, W.warranty),
      select: { id: true, assetId: true, deviceName: true, brand: true, warrantyEnd: true, category: { select: { nameTh: true } } },
      orderBy: { warrantyEnd: "asc" },
    }),
    prisma.asset.findMany({
      where: warrantyExpiredWhere(todayStart),
      select: { id: true, assetId: true, deviceName: true, brand: true, warrantyEnd: true, category: { select: { nameTh: true } } },
      orderBy: { warrantyEnd: "desc" }, take: ALERT_QUERY_CAP.warrantyExpired,
    }),
    // UPS/SIM/ISP — where มาจาก alerts/expiry-where.ts ที่เดียว ใช้ร่วมกับตัวนับของกระดิ่ง (getAlertPulse)
    // ตัดเครื่อง retired/transferred/lost ใน query เลย (เดิมกรองใน JS ฝั่งนี้ แต่ตัวนับไม่กรอง เลขแดงจึงไม่ถึง 0)
    prisma.assetUpsDetail.findMany({
      where: upsBatteryWhere(todayStart, W.ups),
      select: { assetId: true, nextBatteryChangeDate: true, asset: { select: { assetId: true, deviceName: true, brand: true } } },
    }),
    prisma.assetMobileDetail.findMany({
      where: mobileSimWhere(todayStart, W.sim),
      select: { assetId: true, simExpiry: true, asset: { select: { assetId: true, deviceName: true, brand: true } } },
    }),
    // SIM ของอุปกรณ์เครือข่าย (router 4G ฯลฯ) — ใช้ simRenewalDate (category 13)
    prisma.assetNetworkDetail.findMany({
      where: networkSimWhere(todayStart, W.sim),
      select: { assetId: true, simRenewalDate: true, asset: { select: { assetId: true, deviceName: true, brand: true } } },
    }),
    prisma.softwareLicense.findMany({
      where: softwareLicenseExpiryWhere(todayStart, W.license),
      select: { id: true, softwareName: true, publisher: true, expiryDate: true },
      orderBy: { expiryDate: "asc" },
    }),
    prisma.stockItem.findMany({ where: { isActive: true }, select: { id: true, name: true, onHand: true, reorderLevel: true, unit: true } }),
    // active แต่ตามหาตัวไม่เจอ — ไม่มีทั้งเจ้าของ แผนก และสถานที่ (Business Rule 2)
    // where อยู่ที่ src/lib/untraceable-asset.ts ที่เดียว ใช้ร่วมกับกฎ /health
    prisma.asset.findMany({
      where: UNTRACEABLE_ASSET_WHERE,
      select: { id: true, assetId: true, deviceName: true, brand: true, category: { select: { nameTh: true } } },
      orderBy: { assetId: "asc" }, take: ALERT_QUERY_CAP.noOwner,
    }),
    // ส่งซ่อมเกินกำหนดคืน — เทียบกับ "เที่ยงคืนวันนี้" ไม่ใช่ now ตรงๆ เพราะ expectedReturn เป็น @db.Date
    // (เก็บเป็นเที่ยงคืน UTC) ถ้าเทียบกับ now แถวที่ครบกำหนด "วันนี้" จะเข้าเงื่อนไข lt:now ด้วย (เที่ยงคืน < เวลาปัจจุบันเสมอ)
    // กลายเป็นนับซ้ำกับ dueTodayRepair ด้านล่าง
    prisma.repairTicket.findMany({
      where: { ...OPEN_TICKET_WHERE, expectedReturn: { lt: todayStart } },
      select: { id: true, ticketNo: true, expectedReturn: true, asset: { select: { assetId: true, deviceName: true, brand: true } } },
      orderBy: { expectedReturn: "asc" },
    }),
    // ส่งซ่อมครบกำหนดคืนวันนี้ (ยังไม่เกิน — เพื่อให้ทีมตามงานก่อนจะกลายเป็นเกินกำหนด)
    prisma.repairTicket.findMany({
      where: { ...OPEN_TICKET_WHERE, expectedReturn: { gte: todayStart, lte: todayEnd } },
      select: { id: true, ticketNo: true, expectedReturn: true, asset: { select: { assetId: true, deviceName: true, brand: true } } },
      orderBy: { expectedReturn: "asc" },
    }),
    // ใบแจ้งซ่อมรอรับเข้า (ยังไม่แปลงเป็นใบงาน)
    // "ใบแจ้งซ่อมรอรับเข้า" คือกองงานของ IT support โดยเฉพาะ — คำร้อง HIS/CRM (เฟส 2) มีคนดูแลแยก
    // ไม่ควรมาปนในกองงานที่ IT ต้องลงมือ (ตอนนี้ยังมีแค่ it_support ที่ active อยู่ กรองไว้ก่อนล่วงหน้า)
    prisma.repairRequest.findMany({
      where: { status: "new", deletedAt: null, streamId: IT_SUPPORT_STREAM_ID },
      select: { id: true, requestNo: true, reporterName: true, location: true, priority: true, createdAt: true },
      orderBy: { createdAt: "desc" }, take: ALERT_QUERY_CAP.pendingRequests,
    }),
    // PM เกินกำหนด (ยังไม่เสร็จ) — เทียบกับเที่ยงคืนวันนี้ เหตุผลเดียวกับ overdueRepair ด้านบน
    prisma.pmSchedule.findMany({
      where: { status: { not: "done" }, dueDate: { lt: todayStart }, deletedAt: null },
      select: { id: true, pmNo: true, deviceName: true, dueDate: true },
      orderBy: { dueDate: "asc" }, take: ALERT_QUERY_CAP.pmOverdue,
    }),
    // PM ครบกำหนดวันนี้ (ยังไม่เกิน)
    prisma.pmSchedule.findMany({
      where: { status: { not: "done" }, dueDate: { gte: todayStart, lte: todayEnd }, deletedAt: null },
      select: { id: true, pmNo: true, deviceName: true, dueDate: true },
      orderBy: { dueDate: "asc" }, take: ALERT_QUERY_CAP.pmDueToday,
    }),
    // สัญญา ISP (Router) ใกล้หมดใน 90 วัน
    prisma.assetNetworkDetail.findMany({
      where: ispContractWhere(todayStart, W.isp),
      select: { assetId: true, ispContractEnd: true, asset: { select: { assetId: true, deviceName: true, brand: true } } },
      orderBy: { ispContractEnd: "asc" },
    }),
    // ประกันชิ้นส่วนคอม — เดิมระบบไม่เคยมองตารางนี้เลย CPU/GPU/SSD หมดประกันจึงไม่มีใครรู้
    // เอาเฉพาะชิ้นที่ยังติดตั้งอยู่ (status active) และเครื่องแม่ยังไม่ถูก retire
    prisma.assetComponent.findMany({
      where: {
        status: "active",
        warrantyEnd: inComponent,
        asset: { status: { in: ["active", "spare"] } },
        // ชิ้นที่ส่งซ่อม/เคลมอยู่ตอนนี้ ไม่ต้องเตือนเรื่องประกัน — ของอยู่ที่ร้านแล้ว
        // เตือนไปก็ทำอะไรไม่ได้ กลายเป็น noise บังรายการที่ยังต้องจัดการจริง
        claimTickets: { none: OPEN_TICKET_WHERE },
      },
      select: { id: true, componentType: true, brand: true, model: true, warrantyEnd: true, asset: { select: { assetId: true, deviceName: true } } },
      orderBy: { warrantyEnd: "asc" },
    }),
    // สัญญา/MA ใกล้หมด (60 วัน)
    prisma.contract.findMany({
      where: { deletedAt: null, endDate: inContract },
      select: { id: true, contractNo: true, title: true, endDate: true },
      orderBy: { endDate: "asc" },
    }),
    // เพิ่ม 2569-09-08 ผ่าน /wayfinder (ticket T-C/T-H) — เดิมนับอุปกรณ์ active/spare "ทั้งหมด" เป็น
    // ตัวหาร ทั้งที่ไม่มีที่ไหนบอกว่าเครื่องไหน "ต้องตรวจ PM" จริง กรองเหลือเฉพาะ pmRequired=true แล้ว
    // (ธงต่อเครื่อง) — ผลคือ "ยังไม่ตรวจ PM ปีนี้" ที่ขึ้น /alerts + digest Discord/Telegram ทุกวันอยู่แล้ว
    // กลายเป็นตัวเตือนที่ตรงความจริง (แทนการเพิ่มหมวดแจ้งเตือนใหม่ทั้งหมวด — กลไกเดิมนี้ทำหน้าที่
    // "แค่เตือน ให้คนสร้างเอง" ตามที่ผู้ใช้เลือกไว้แล้ว แค่ตัวหารผิดมาตลอด)
    prisma.asset.count({ where: { status: { in: ["active", "spare"] }, pmRequired: true } }),
    // นับเฉพาะการตรวจของเครื่องที่อยู่ในแผน PM และยัง active/spare (กัน undercount จากเครื่องที่ตรวจแล้วภายหลัง retire)
    prisma.assetInspection.count({ where: { fiscalYear: currentBE, asset: { status: { in: ["active", "spare"] }, pmRequired: true } } }),
    // ยืมอุปกรณ์แล้วเลยกำหนดคืน — เดิมระบบไม่เคยมองตารางนี้เลย ของยืมออกไปแล้วหายเงียบได้
    // เทียบกับเที่ยงคืนวันนี้ (endDate เป็น @db.Date) เหตุผลเดียวกับ overdueRepair ด้านบน
    prisma.assetLoan.findMany({
      where: { status: "picked_up", endDate: { lt: todayStart } },
      select: {
        id: true, loanNo: true, endDate: true, borrowerName: true, borrowerSurname: true,
        asset: { select: { assetId: true, deviceName: true, brand: true } },
        department: { select: { name: true } },
      },
      orderBy: { endDate: "asc" }, take: ALERT_QUERY_CAP.overdueLoan,
    }),
    // ทะเบียนซอฟต์แวร์ ISO ที่ยังไม่ยกเลิก ไม่ผูก license จริง (ผูกแล้วนับซ้ำกับ "software" ข้างบน) และไม่ใช่ตลอดชีพ
    prisma.softwareRegisterEntry.findMany({
      where: { status: "active", softwareLicenseId: null, isPerpetual: false, expiryDate: inLicense },
      select: { id: true, registrationNo: true, name: true, expiryDate: true },
      orderBy: { expiryDate: "asc" },
    }),
    // คำขอสิทธิ์ใช้งานระบบที่ยังรออนุมัติ (สายอนุมัติค้างอยู่ที่ขั้นใดขั้นหนึ่ง)
    prisma.accessRequest.findMany({
      where: { status: "pending", deletedAt: null },
      select: { id: true, requestNo: true, kind: true, firstName: true, lastName: true, createdAt: true },
      orderBy: { createdAt: "desc" }, take: ALERT_QUERY_CAP.pendingAccessRequests,
    }),
    getStaleOfflineDevices(),
    getEdrMissingDevices(),
    getRecentCriticalChanges(),
    getM365OrphanLicenses(),
    getM365VanishedAccounts(),
    // โครงการเลยกำหนด (endDate) แต่ยังไม่เสร็จ — เทียบกับเที่ยงคืนวันนี้เหตุผลเดียวกับ overdueRepair/
    // pmOverdue ด้านบน (endDate เป็น @db.Date) status≠done ครอบทั้ง pending/in_progress/delayed
    prisma.budgetProject.findMany({
      where: { deletedAt: null, status: { not: "done" }, endDate: { lt: todayStart } },
      select: { id: true, name: true, endDate: true },
      orderBy: { endDate: "asc" },
    }),
    // คำขอแก้ไขโครงการที่ยังรออนุมัติ — โครงการที่ถูกลบไปแล้วไม่ควรมีคำขอค้างให้เตือนอีก (กันกรณีลบ
    // โครงการทิ้งระหว่างที่คำขอยังไม่ถูกตัดสิน)
    prisma.budgetProjectChangeRequest.findMany({
      where: { status: "pending", project: { deletedAt: null } },
      select: { id: true, reason: true, requestedAt: true, project: { select: { id: true, name: true } } },
      orderBy: { requestedAt: "asc" },
    }),
    // คำร้อง HIS/CRM รอรับเข้า — คนละกองจาก pendingRequests ข้างบน (นั่นกรองเฉพาะ it_support ไว้แล้ว)
    // เพิ่งเปิดใช้งานจริง 2569-09-05 ก่อนหน้านี้คำร้อง HIS/CRM ไม่ขึ้นแจ้งเตือนที่ไหนเลย
    prisma.repairRequest.findMany({
      where: { status: "new", deletedAt: null, streamId: { not: IT_SUPPORT_STREAM_ID } },
      select: { id: true, requestNo: true, reporterName: true, createdAt: true, stream: { select: { code: true, name: true } } },
      orderBy: { createdAt: "desc" }, take: ALERT_QUERY_CAP.programmerPendingRequests,
    }),
    // งานกราฟิกรอรับงาน (สถานะ new)
    prisma.designRequest.findMany({
      where: { status: "new", deletedAt: null },
      select: { id: true, requestNo: true, requesterName: true, title: true, createdAt: true },
      orderBy: { createdAt: "desc" }, take: ALERT_QUERY_CAP.designPendingRequests,
    }),
    // งานกราฟิกรับแล้วแต่เลย committedDueDate ยังไม่ส่งมอบ — เทียบกับเที่ยงคืนวันนี้เหตุผลเดียวกับ
    // overdueRepair/pmOverdue ด้านบน (committedDueDate เป็น @db.Date) ไม่หัก pause เหมือนสูตร G1 จริง
    // (KPI ต้องแม่นเป๊ะ ใช้ effectiveDueDate — อันนี้แค่เตือนคร่าวๆ ให้รู้ตัวเร็ว ไม่ใช่ตัวเลขที่ยึดถือ)
    prisma.designRequest.findMany({
      where: { deletedAt: null, status: { in: ["accepted", "in_progress", "waiting_info", "review"] }, committedDueDate: { lt: todayStart } },
      select: { id: true, requestNo: true, title: true, committedDueDate: true },
      orderBy: { committedDueDate: "asc" }, take: ALERT_QUERY_CAP.designOverdue,
    }),
    // ผู้แจ้งยืนยันเองว่าใช้งานได้แล้ว (จากหน้าติดตาม) แต่ใบยังไม่ปิด — รอเจ้าหน้าที่กดปิด
    // ⚠️ ต้องต่อท้ายอาร์เรย์นี้เป็นตัวสุดท้ายเสมอ (destructuring ด้านบนเป็น positional)
    prisma.repairRequest.findMany({
      where: { deletedAt: null, reporterConfirmedAt: { not: null }, status: { notIn: ["closed"] } },
      select: { id: true, requestNo: true, reporterName: true, reporterConfirmedAt: true, stream: { select: { code: true, name: true } } },
      orderBy: { reporterConfirmedAt: "desc" }, take: ALERT_QUERY_CAP.reporterConfirmed,
    }),
    // ผู้แจ้งพิมพ์ตอบกลับล่าสุด (คอมเมนต์ที่ authorEmail = null) บนใบที่ยังไม่ปิด
    prisma.repairComment.findMany({
      where: {
        authorEmail: null,
        request: { deletedAt: null, status: { notIn: ["closed"] } },
      },
      select: { id: true, createdAt: true, body: true, request: { select: { id: true, requestNo: true, reporterName: true, stream: { select: { code: true, name: true } } } } },
      orderBy: { createdAt: "desc" }, take: ALERT_QUERY_CAP.reporterReplied,
    }),
    // ใบที่ยังไม่มีใครกดรับเรื่องเลย (respondedAt = null) และยังไม่จบ — กรองว่า "เกิน SLA ตอบรับ"
    // ต่อในหน่วยความจำ เพราะเส้นตายคิดจากเวลาทำการ + SLA ต่อ stream (SQL ทำไม่ได้)
    // ⚠️ ต่อท้ายอาร์เรย์นี้เป็นตัวสุดท้ายเสมอ (destructuring ด้านบนเป็น positional)
    prisma.repairRequest.findMany({
      where: { deletedAt: null, respondedAt: null, status: { notIn: ["closed", "on_hold"] } },
      select: {
        id: true, requestNo: true, reporterName: true, priority: true, createdAt: true,
        stream: { select: { code: true, name: true, backupAssigneeEmail: true, slaResolveMinutes: true, slaRespondMinutes: true, slaDefaultMinutes: true } },
      },
      orderBy: { createdAt: "asc" }, take: ALERT_QUERY_CAP.ackOverdue,
    }),
    // คำขอเบิกที่ยังมีรายการรอ IT ตัดสิน (จ่าย/ไม่อนุมัติ/รอของเข้า) — เดิมนับเฉพาะ status="requested"
    // ใบที่กด "ตรวจของชำรุด" แล้วจึงหายไปจากการแจ้งเตือนทั้งที่ยังไม่มีใครตัดสิน (แก้ 2569-09-23)
    prisma.procurementRequest.findMany({
      where: { status: { in: ["requested", "verified"] }, deletedAt: null, items: { some: { status: "pending" } } },
      select: { id: true, requestNo: true, reporterName: true, createdAt: true, items: { select: { itemDescription: true }, take: 1 }, _count: { select: { items: true } } },
      orderBy: { createdAt: "desc" }, take: ALERT_QUERY_CAP.pendingProcurementRequests,
    }),
    // คำขอยืมของใหม่รออนุมัติ — เดิมมีแต่ธง "เกินกำหนดคืน" (overdueLoan) ไม่มีธง "ใบใหม่รอตัดสิน" เลย
    prisma.assetLoan.findMany({
      where: { status: "requested" },
      select: { id: true, loanNo: true, borrowerName: true, borrowerSurname: true, purpose: true, createdAt: true },
      orderBy: { createdAt: "desc" }, take: ALERT_QUERY_CAP.pendingLoanRequests,
    }),
    // รายการ "รอของเข้า" ของใบที่ยังเปิด — ต่อท้ายเสมอ (destructuring ข้างบนเป็น positional)
    prisma.procurementRequestItem.findMany({
      where: { status: "awaiting_stock", request: { deletedAt: null, status: { notIn: ["issued", "rejected", "cancelled"] } } },
      select: {
        id: true, itemDescription: true, quantity: true, issuedQty: true, stockItemId: true, createdStockItemId: true,
        request: { select: { id: true, requestNo: true, reporterName: true } },
      },
      orderBy: { id: "asc" }, take: ALERT_QUERY_CAP.procurementStockArrived,
    }),
  ]), extrasPromise]);
  const [warrantyRows, warrantyExpiredRows, upsRows, simRows, netSimRows, softwareRows, stockRows, noOwnerRows, overdueRepairRows, dueTodayRepairRows, pendingRequestRows, pmOverdueRows, pmDueTodayRows, ispRows, componentWarrantyRows, contractRows, activeCount, inspectedCount, overdueLoanRows, softwareRegisterRows, pendingAccessRequestRows, agentOfflineRows, agentEdrMissingRows, agentCriticalChangeRows, m365OrphanRows, m365VanishedRows, projectOverdueRows, projectChangeRequestPendingRows, programmerPendingRequestRows, designPendingRequestRows, designOverdueRows, reporterConfirmedRows, reporterRepliedRows, unacknowledgedRows, pendingProcurementRequestRows, pendingLoanRequestRows, awaitingStockItemRows] = mainRows;
  const [waitingPartsRows, resignedRows, nasRows, pdpaBreachRows, pdpaRequestRows, kpiPendingRows, ackCfg, ackBh, ackRows] = extraRows;
  // คงเหลือของคลังที่รายการเหล่านั้นรออยู่ — createdStockItemId ไม่มี relation ใน schema จึงดึงแยกรอบเดียว
  const awaitedStockIds = [...new Set(awaitingStockItemRows.map((i) => i.stockItemId ?? i.createdStockItemId).filter((x): x is number => x != null))];
  const awaitedStock = awaitedStockIds.length
    ? await prisma.stockItem.findMany({ where: { id: { in: awaitedStockIds }, onHand: { gt: 0 } }, select: { id: true, name: true, onHand: true, unit: true } })
    : [];
  const inStockById = new Map(awaitedStock.map((s) => [s.id, s]));

  const warranty: AlertItem[] = warrantyRows.map((a) => ({
    entityId: a.id, conditionParts: ymd(a.warrantyEnd),
    assetId: a.assetId, name: `${a.assetId} · ${a.deviceName ?? a.brand ?? a.category.nameTh}`,
    sub: `ประกันหมดใน ${daysTo(a.warrantyEnd!)} วัน`, href: `/assets/item/${a.assetId}`, days: daysTo(a.warrantyEnd!),
  }));
  const upsBattery: AlertItem[] = upsRows.map((u) => ({
    entityId: u.assetId, conditionParts: ymd(u.nextBatteryChangeDate),
    assetId: u.asset.assetId, name: `${u.asset.assetId} · ${u.asset.deviceName ?? u.asset.brand ?? "UPS"}`,
    sub: u.nextBatteryChangeDate ? `เปลี่ยนแบตใน ${daysTo(u.nextBatteryChangeDate)} วัน` : "ถึงกำหนดเปลี่ยนแบต",
    href: `/assets/item/${u.asset.assetId}`, days: u.nextBatteryChangeDate ? daysTo(u.nextBatteryChangeDate) : 0,
  }));
  const sim: AlertItem[] = [
    ...simRows.map((m) => ({
      entityId: m.assetId, conditionParts: ymd(m.simExpiry),
      assetId: m.asset.assetId, name: `${m.asset.assetId} · ${m.asset.deviceName ?? m.asset.brand ?? "มือถือ"}`,
      sub: m.simExpiry ? `SIM หมดใน ${daysTo(m.simExpiry)} วัน` : "SIM ใกล้หมด", href: `/assets/item/${m.asset.assetId}`,
      days: m.simExpiry ? daysTo(m.simExpiry) : 0,
    })),
    ...netSimRows.map((nrow) => ({
      entityId: nrow.assetId, conditionParts: ymd(nrow.simRenewalDate),
      assetId: nrow.asset.assetId, name: `${nrow.asset.assetId} · ${nrow.asset.deviceName ?? nrow.asset.brand ?? "อุปกรณ์เครือข่าย"}`,
      sub: nrow.simRenewalDate ? `SIM หมดใน ${daysTo(nrow.simRenewalDate)} วัน` : "SIM ใกล้หมด", href: `/assets/item/${nrow.asset.assetId}`,
      days: nrow.simRenewalDate ? daysTo(nrow.simRenewalDate) : 0,
    })),
  ];
  const software: AlertItem[] = softwareRows.map((s) => ({
    entityId: s.id, conditionParts: ymd(s.expiryDate),
    name: s.softwareName ?? "Software",
    sub: `${s.publisher ? s.publisher + " · " : ""}หมดอายุใน ${daysTo(s.expiryDate!)} วัน`,
    href: `/software`, days: daysTo(s.expiryDate!),
  }));
  const softwareRegister: AlertItem[] = softwareRegisterRows.map((s) => ({
    entityId: s.id, conditionParts: ymd(s.expiryDate),
    name: `${s.registrationNo} · ${s.name}`,
    sub: `หมดอายุใน ${daysTo(s.expiryDate!)} วัน`,
    href: `/software/register`, days: daysTo(s.expiryDate!),
  }));
  // เงื่อนไขของสต๊อก = จุดสั่งซื้อ — ยกระดับ reorder คือดุลพินิจใหม่ ต้องถามใหม่
  const lowStock: StockAlertItem[] = stockRows
    .filter((s) => s.reorderLevel > 0 && s.onHand > 0 && s.onHand <= s.reorderLevel)
    .map((s) => ({ entityId: s.id, conditionParts: String(s.reorderLevel), id: s.id, onHand: s.onHand, unit: s.unit, name: s.name, sub: `คงเหลือ ${s.onHand}/${s.reorderLevel} ${s.unit}`, href: `/stock/${s.id}`, days: null }));
  const outOfStock: StockAlertItem[] = stockRows
    .filter((s) => s.onHand === 0)
    .map((s) => ({ entityId: s.id, conditionParts: String(s.reorderLevel), id: s.id, onHand: s.onHand, unit: s.unit, name: s.name, sub: `หมด (0 ${s.unit})`, href: `/stock/${s.id}`, days: 0 }));

  const warrantyExpired: AlertItem[] = warrantyExpiredRows.map((a) => ({
    entityId: a.id, conditionParts: ymd(a.warrantyEnd),
    assetId: a.assetId, name: `${a.assetId} · ${a.deviceName ?? a.brand ?? a.category.nameTh}`,
    sub: `ประกันหมดแล้ว (${daysTo(a.warrantyEnd!)} วัน)`, href: `/assets/item/${a.assetId}`, days: daysTo(a.warrantyEnd!),
  }));
  const noOwner: NoOwnerAlertItem[] = noOwnerRows.map((a) => ({
    // เงื่อนไขไม่มีอะไรให้แปร มีแค่ "จริง/ไม่จริง" — ถ้าแก้แล้วรายการหายไปเอง reaper ลบ ack ทิ้งให้
    entityId: a.id, conditionParts: "1",
    id: a.id, assetId: a.assetId, name: `${a.assetId} · ${a.deviceName ?? a.brand ?? a.category.nameTh}`,
    sub: UNTRACEABLE_ASSET_REASON, href: `/assets/item/${a.assetId}`, days: null,
  }));
  const overdueRepair: AlertItem[] = overdueRepairRows.map((t) => ({
    // เลื่อน ETA = คำสัญญาใหม่ ต้องถามใหม่
    entityId: t.id, conditionParts: ymd(t.expectedReturn),
    assetId: t.asset.assetId, name: `${t.ticketNo} · ${t.asset.assetId} ${t.asset.deviceName ?? t.asset.brand ?? ""}`.trim(),
    sub: t.expectedReturn ? `เกินกำหนดคืน ${Math.abs(daysTo(t.expectedReturn))} วัน` : "เกินกำหนดคืน",
    href: `/repairs`, days: t.expectedReturn ? daysTo(t.expectedReturn) : 0,
  }));
  const dueTodayRepair: AlertItem[] = dueTodayRepairRows.map((t) => ({
    entityId: t.id, conditionParts: ymd(t.expectedReturn),
    assetId: t.asset.assetId, name: `${t.ticketNo} · ${t.asset.assetId} ${t.asset.deviceName ?? t.asset.brand ?? ""}`.trim(),
    sub: "ครบกำหนดคืนวันนี้", href: `/repairs`, days: 0,
  }));
  const pendingRequests: PendingRequestAlertItem[] = pendingRequestRows.map((r) => ({
    entityId: r.id, conditionParts: "1",
    ageDays: pendingRequestAgeDays(r.createdAt, now),
    name: `${r.requestNo} · ${r.reporterName}`, sub: `${r.location} · รอรับเข้า`, href: `/repairs/requests`, days: null,
  }));
  const pendingAccessRequests: PendingAccessRequestAlertItem[] = pendingAccessRequestRows.map((r) => ({
    entityId: r.id, conditionParts: "1",
    ageDays: pendingRequestAgeDays(r.createdAt, now),
    name: `${r.requestNo} · ${[r.firstName, r.lastName].filter(Boolean).join(" ")}`,
    sub: `${accessRequestKindLabel(r.kind)} · รออนุมัติ`,
    href: `/access-requests/${r.id}`, days: null,
  }));
  const pmOverdue: AlertItem[] = pmOverdueRows.map((p) => ({
    entityId: p.id, conditionParts: ymd(p.dueDate),
    name: `${p.pmNo} · ${p.deviceName}`, sub: `เกินกำหนด ${Math.abs(daysTo(p.dueDate))} วัน`, href: `/pm`, days: daysTo(p.dueDate),
  }));
  const pmDueToday: AlertItem[] = pmDueTodayRows.map((p) => ({
    entityId: p.id, conditionParts: ymd(p.dueDate),
    name: `${p.pmNo} · ${p.deviceName}`, sub: "ครบกำหนดวันนี้", href: `/pm`, days: 0,
  }));
  const ispContract: AlertItem[] = ispRows.map((r) => ({
    entityId: r.assetId, conditionParts: ymd(r.ispContractEnd),
    assetId: r.asset.assetId, name: `${r.asset.assetId} · ${r.asset.deviceName ?? r.asset.brand ?? "Router"}`,
    sub: r.ispContractEnd ? `สัญญา ISP หมดใน ${daysTo(r.ispContractEnd)} วัน` : "สัญญา ISP ใกล้หมด",
    href: `/assets/item/${r.asset.assetId}`, days: r.ispContractEnd ? daysTo(r.ispContractEnd) : 0,
  }));

  const COMPONENT_LABEL: Record<string, string> = {
    cpu: "CPU", ram: "RAM", storage: "Storage", gpu: "การ์ดจอ", motherboard: "เมนบอร์ด",
    psu: "Power Supply", case_chassis: "เคส", cooler: "ชุดระบายความร้อน", monitor: "จอมอนิเตอร์", other: "ชิ้นส่วน",
  };
  const componentWarranty: AlertItem[] = componentWarrantyRows.map((c) => ({
    entityId: c.id, conditionParts: ymd(c.warrantyEnd),
    assetId: c.asset.assetId,
    name: `${c.asset.assetId} · ${COMPONENT_LABEL[c.componentType] ?? c.componentType}${c.brand ? ` ${c.brand}` : ""}${c.model ? ` ${c.model}` : ""}`.trim(),
    sub: `ประกันชิ้นส่วนหมดใน ${daysTo(c.warrantyEnd!)} วัน${c.asset.deviceName ? ` · ${c.asset.deviceName}` : ""}`,
    href: `/assets/item/${c.asset.assetId}`,
    days: daysTo(c.warrantyEnd!),
  }));

  const contractExpiring: AlertItem[] = contractRows.map((c) => ({
    entityId: c.id, conditionParts: ymd(c.endDate),
    name: `${c.contractNo} · ${c.title}`, sub: `สัญญาหมดใน ${daysTo(c.endDate)} วัน`, href: `/contracts/${c.contractNo}`, days: daysTo(c.endDate),
  }));

  const overdueLoan: AlertItem[] = overdueLoanRows.map((l) => ({
    entityId: l.id, conditionParts: `${l.loanNo}|${ymd(l.endDate)}`,
    assetId: l.asset.assetId,
    name: `${l.loanNo} · ${l.asset.assetId} ${l.asset.deviceName ?? l.asset.brand ?? ""}`.trim(),
    sub: `${l.borrowerName}${l.borrowerSurname ? ` ${l.borrowerSurname}` : ""}${l.department ? ` (${l.department.name})` : ""} · เกินกำหนดคืน ${Math.abs(daysTo(l.endDate))} วัน`,
    href: `/loans/${l.loanNo}`, days: daysTo(l.endDate),
  }));

  const notInspected = Math.max(0, activeCount - inspectedCount);

  const agentOffline: AlertItem[] = agentOfflineRows.map((d) => ({
    entityId: d.id, conditionParts: d.lastHeartbeatAt ? ymd(d.lastHeartbeatAt) : "never",
    name: d.hostname,
    sub: d.lastHeartbeatAt ? `heartbeat ล่าสุด ${daysTo(d.lastHeartbeatAt) * -1} วันก่อน` : `ไม่เคยรายงานเข้ามาเกิน ${STALE_OFFLINE_DAYS} วัน`,
    href: `/agent-computers/${d.id}`, days: null,
  }));
  const agentEdrMissing: AlertItem[] = agentEdrMissingRows.map((d) => ({
    entityId: d.id, conditionParts: "1",
    name: d.hostname, sub: "ไม่พบ EDR ติดตั้งอยู่", href: `/agent-computers/${d.id}`, days: null,
  }));
  const agentCriticalChange: AlertItem[] = agentCriticalChangeRows.map((c) => ({
    entityId: c.id, conditionParts: `${c.id}`,
    name: c.hostname, sub: c.detail ?? "พบการเปลี่ยนแปลงระดับ critical", href: `/agent-computers/${c.deviceId}`, days: null,
  }));
  const m365OrphanLicense: AlertItem[] = m365OrphanRows.map((o) => ({
    entityId: o.employeeId, conditionParts: o.plan,
    name: o.fullName, sub: `ยังถือ Microsoft 365 ${o.plan} อยู่ทั้งที่พ้นสภาพแล้ว`,
    href: "/settings/m365-sync", days: null,
  }));
  const m365VanishedAccount: AlertItem[] = m365VanishedRows.map((v) => ({
    entityId: v.employeeId, conditionParts: v.m365Mail,
    name: v.fullName, sub: `บัญชี M365 (${v.m365Mail}) ถูกลบไปแล้ว แต่พนักงานยังตั้งว่าใช้งานอยู่ในระบบ`,
    href: "/settings/m365-sync", days: null,
  }));

  // คำร้องที่ค้าง "รออะไหล่" นานผิดปกติ (query อยู่ใน extrasPromise)
  // นับจากช่วงหยุดนาฬิกาที่ยังเปิดอยู่ ไม่ใช่ updatedAt (แก้ช่องอื่นของใบแล้ว updatedAt ขยับ)
  const waitingPartsLong: AlertItem[] = waitingPartsRows.map((r) => {
    const since = r.pauses[0]?.startedAt ?? now;
    const days = Math.floor((now.getTime() - since.getTime()) / 86400000);
    return {
      entityId: r.id, conditionParts: ymd(since),
      name: `${r.requestNo} · ${r.reporterName}`, sub: `รออะไหล่มา ${days} วัน — ตามของกับร้าน/ศูนย์เคลม`,
      href: `/repairs/requests/${r.id}`, days: null,
    };
  });

  // ลาออกแล้วยังค้างคืน (query อยู่ใน extrasPromise)
  // หนึ่งรายการต่อพนักงาน รวมทั้งอุปกรณ์และซิม · conditionParts = ของที่ยังค้าง → คืนบางชิ้นแล้ว ack เดิมหมดผลเอง
  const resignedHolding: AlertItem[] = resignedRows.map((emp) => {
    const days = emp.resignDate ? Math.max(0, Math.floor((now.getTime() - emp.resignDate.getTime()) / 86400000)) : null;
    const held = [
      ...emp.assignedAssets.map((a) => `${a.category?.nameTh ?? "อุปกรณ์"} ${a.deviceName ?? a.assetId}`.trim()),
      ...emp.simsHeld.map((s) => `ซิม ${s.phoneNumber}`),
    ];
    return {
      entityId: emp.id,
      conditionParts: [...emp.assignedAssets.map((a) => `a${a.id}`), ...emp.simsHeld.map((s) => `s${s.id}`)].join(","),
      name: `${emp.fullName} · ค้างคืน ${held.length} รายการ`,
      sub: `ลาออก${emp.resignDate ? ` ${ymd(emp.resignDate)}` : "แล้ว"}${days != null ? ` (${days} วัน)` : ""} — ${held.slice(0, 3).join(", ")}${held.length > 3 ? ` และอีก ${held.length - 3}` : ""}`,
      href: "/settings?tab=emp", days: null,
    };
  });

  // สแกน IP — query แยกหลัง Promise.all (ไม่แทรกกลาง destructuring ตามตำแหน่ง) · กติกาอยู่ที่ ip-scanner/match.ts
  const ipScanNewUnknown = await loadIpScanNewUnknownAlerts(now);

  // จอประชาสัมพันธ์หลุด (หมวดที่ 47) — query แยกเหมือนกัน · กติกาที่ signage/signage-alerts.ts
  const screenOffline = await loadSignageOfflineAlerts(now);

  // เฝ้าระวังบริการ (หมวดที่ 50–51) — query แยกหลัง Promise.all เหมือนกัน · กติกาที่ monitor/monitor.pure.ts
  const { serviceDown, domainExpiring } = await loadMonitorAlerts(now, { domainDays: W.domain, certDays: W.cert });

  // ซ้อมกู้คืนข้อมูล (หมวดที่ 48) — query แยกเหมือนกัน · กติกาที่ backup-drill.pure.ts (drillAlertState)
  const restoreDrillDue = await loadRestoreDrillAlerts(now);

  // รับพนักงานใหม่ (หมวดที่ 49) — query แยก · กติกาที่ onboarding/progress.pure.ts (warn)
  const onboardingNotReady = await loadOnboardingAlerts();

  // NAS (ADR 0026) — กติกาอยู่ที่ nas/nas-alerts.ts ที่เดียว
  const { nasDegraded, nasOffline, nasLowSpace }: Record<"nasDegraded" | "nasOffline" | "nasLowSpace", AlertItem[]> = buildNasAlerts(nasRows, now.getTime());

  // PDPA — กติกาและข้อความอยู่ที่ lib/pdpa-alerts.ts
  const pdpaBreachUnreported = buildPdpaBreachAlerts(pdpaBreachRows, now.getTime());
  // dueDate เป็น @db.Date (เที่ยงคืน UTC ของวันนั้น) — 10 ตัวแรกของ ISO คือวันที่ตรง ๆ
  const pdpaRequestDue = buildPdpaRequestAlerts(pdpaRequestRows.map((r) => ({ ...r, dueDate: r.dueDate.toISOString().slice(0, 10) })), todayISOInThailand(now));

  const kpiPending: AlertItem[] = kpiPendingRows.map((k) => ({
    entityId: k.metricId, conditionParts: `${k.year}-${k.month}`,
    name: k.metricName, sub: `ยังไม่ได้กรอกผลของ${k.periodLabel} ${k.year + 543}`,
    href: `/kpi/${k.metricKey}?year=${k.year}`, days: null,
  }));

  const projectOverdue: AlertItem[] = projectOverdueRows.map((p) => ({
    entityId: p.id, conditionParts: ymd(p.endDate),
    name: p.name, sub: `เกินกำหนด ${Math.abs(daysTo(p.endDate))} วัน`,
    href: `/budget/projects/${p.id}`, days: daysTo(p.endDate),
  }));
  const projectChangeRequestPending: AlertItem[] = projectChangeRequestPendingRows.map((r) => ({
    entityId: r.id, conditionParts: "1",
    name: r.project.name, sub: `รออนุมัติคำขอแก้ไข · ${r.reason.slice(0, 60)}`,
    href: "/budget/projects/change-requests", days: null,
  }));

  // แยกเป็น 2 กองตาม stream — query เดียวเหมือนเดิม (ไม่เพิ่ม round-trip) แค่แบ่งใน JS
  // href ต้องชี้บอร์ดของระบบนั้นจริง ๆ ไม่ใช่ /repairs/requests ซึ่งตอนนี้เหลือเฉพาะงาน IT แล้ว
  const toProgrammerItem = (r: (typeof programmerPendingRequestRows)[number], href: string): AlertItem => ({
    entityId: r.id, conditionParts: "1",
    name: `${r.requestNo} · ${r.reporterName}`, sub: `${r.stream.name} · รอรับเข้า`, href, days: null,
  });
  const hisPendingRequests: AlertItem[] = programmerPendingRequestRows
    .filter((r) => r.stream.code === "his").map((r) => toProgrammerItem(r, "/his"));
  const crmPendingRequests: AlertItem[] = programmerPendingRequestRows
    .filter((r) => r.stream.code === "crm").map((r) => toProgrammerItem(r, "/crm"));
  const facilityPendingRequests: AlertItem[] = programmerPendingRequestRows
    .filter((r) => r.stream.code === "facility").map((r) => toProgrammerItem(r, "/facility"));
  const designPendingRequests: AlertItem[] = designPendingRequestRows.map((d) => ({
    entityId: d.id, conditionParts: "1",
    name: `${d.requestNo} · ${d.requesterName}`, sub: d.title, href: `/design/${d.id}`, days: null,
  }));
  const designOverdue: AlertItem[] = designOverdueRows.map((d) => ({
    entityId: d.id, conditionParts: ymd(d.committedDueDate),
    name: `${d.requestNo} · ${d.title}`, sub: d.committedDueDate ? `เกินกำหนดส่ง ${Math.abs(daysTo(d.committedDueDate))} วัน` : "เกินกำหนดส่ง",
    href: `/design/${d.id}`, days: d.committedDueDate ? daysTo(d.committedDueDate) : 0,
  }));

  // เกิน SLA ตอบรับแล้วยังไม่มีใครกดรับ — เส้นตายคิดด้วย mergeStreamSla() + นาฬิกาเวลาทำการ ชุดเดียว
  // กับกระดานและ KPI P1 (ห้ามคำนวณเองซ้ำ ไม่งั้นกระดิ่งจะเตือนคนละเวลากับที่บอร์ดติดธง)
  const ackOverdue: AlertItem[] = unacknowledgedRows
    .map((r) => {
      const sla = mergeStreamSla(r.stream, ackCfg);
      const dueMs = addBusinessMinutes(r.createdAt, slaMinutesFor(sla.respondMinutes, r.priority, sla.defaultMinutes), withStreamLeave(ackBh.config, r.stream.code)).getTime();
      return { r, dueMs };
    })
    .filter((x) => now.getTime() > x.dueMs)
    .map(({ r, dueMs }) => ({
      entityId: r.id, conditionParts: ymd(new Date(dueMs)),
      name: `${r.requestNo} · ${r.reporterName}`,
      sub: `${r.stream.name} · เลยเวลาตอบรับแล้ว${r.stream.backupAssigneeEmail ? ` · ผู้รับสำรอง: ${r.stream.backupAssigneeEmail}` : ""}`,
      href: `/repairs/requests/${r.id}`, days: null,
    }));

  // สัญญาณจากผู้แจ้ง — href ชี้กระดานของ stream นั้นจริง ๆ (streamBoardHref) ไม่ใช่ /repairs/requests เปล่า
  const reporterConfirmed: AlertItem[] = reporterConfirmedRows.map((r) => ({
    entityId: r.id, conditionParts: ymd(r.reporterConfirmedAt),
    name: `${r.requestNo} · ${r.reporterName}`, sub: `${r.stream.name} · ผู้แจ้งยืนยันว่าใช้งานได้แล้ว`,
    href: `/repairs/requests/${r.id}`, days: null,
  }));
  // 1 ใบอาจมีหลายข้อความ — เอาเฉพาะข้อความล่าสุดต่อใบ (ไม่งั้นกองเดียวมีใบซ้ำหลายบรรทัด)
  const seenReplyRequestIds = new Set<number>();
  const reporterReplied: AlertItem[] = reporterRepliedRows
    .filter((c) => c.request != null && !seenReplyRequestIds.has(c.request.id) && seenReplyRequestIds.add(c.request.id) !== undefined)
    .map((c) => ({
      entityId: c.request!.id, conditionParts: String(c.id),
      name: `${c.request!.requestNo} · ${c.request!.reporterName}`,
      sub: `${c.request!.stream.name} · ${c.body.slice(0, 60)}`,
      href: `/repairs/requests/${c.request!.id}`, days: null,
    }));

  const pendingProcurementRequests: AlertItem[] = pendingProcurementRequestRows.map((r) => ({
    entityId: r.id, conditionParts: "1",
    name: `${r.requestNo} · ${r.reporterName}`,
    sub: `${r.items[0]?.itemDescription ?? "ไม่ระบุรายการ"}${r._count.items > 1 ? ` +${r._count.items - 1} รายการ` : ""} · รอตรวจสอบ`,
    href: `/procurement/${r.requestNo}`, days: null,
  }));
  const pendingLoanRequests: AlertItem[] = pendingLoanRequestRows.map((l) => ({
    entityId: l.id, conditionParts: "1",
    name: `${l.loanNo} · ${l.borrowerName}${l.borrowerSurname ? ` ${l.borrowerSurname}` : ""}`,
    sub: `${l.purpose} · รออนุมัติ`, href: `/loans/${l.loanNo}`, days: null,
  }));

  const procurementStockArrived: AlertItem[] = awaitingStockItemRows.flatMap((i) => {
    const s = inStockById.get(i.stockItemId ?? i.createdStockItemId ?? -1);
    if (!s) return [];
    const want = Math.max(0, i.quantity - i.issuedQty);
    return [{
      entityId: i.id, conditionParts: String(s.onHand > 0),
      name: `${i.request.requestNo} · ${i.request.reporterName}`,
      sub: `${i.itemDescription} ×${want} · คลังมี ${s.onHand} ${s.unit}${s.onHand < want ? " (ไม่พอทั้งหมด)" : ""}`,
      href: `/procurement/${i.request.requestNo}?issue=${i.id}`, days: null,
    }];
  });

  // ตัดรายการที่ถูกรับทราบ/พักไว้ออกก่อนนับและก่อนส่งต่อทุก surface
  const { visible, suppressed } = applyAcks({
    warranty, warrantyExpired, upsBattery, sim, software, softwareRegister, componentWarranty,
    ispContract, contractExpiring, lowStock, outOfStock, noOwner,
    overdueRepair, dueTodayRepair, pendingRequests, pendingAccessRequests, pmOverdue, pmDueToday, overdueLoan,
    agentOffline, agentEdrMissing, agentCriticalChange, ipScanNewUnknown, m365OrphanLicense, m365VanishedAccount,
    kpiPending, projectOverdue, projectChangeRequestPending,
    hisPendingRequests, crmPendingRequests, facilityPendingRequests, designPendingRequests, designOverdue,
    reporterConfirmed, reporterReplied, ackOverdue, waitingPartsLong,
    pendingProcurementRequests, pendingLoanRequests, procurementStockArrived,
    nasDegraded, nasOffline, nasLowSpace, resignedHolding, pdpaBreachUnreported, pdpaRequestDue, screenOffline, restoreDrillDue, onboardingNotReady, serviceDown, domainExpiring,
  }, now, ackRows, policy.escalationDays);

  // เลขแดงบนกระดิ่ง = "ต้องลงมือวันนี้" เท่านั้น — กฎว่าหมวดไหนนับ/ไม่นับอยู่ที่ registry ที่เดียว
  // ของเดิมนับ warrantyExpired (229 รายการ) กับ lowStock เข้ามาด้วย เลขเลยค้างหลักร้อยตลอดจนไม่ได้บอกอะไร
  const urgentCount = countRedTier(visible, policy.redTierDays);

  return { ...visible, notInspected, urgentCount, suppressed };
}

/**
 * cached — dashboard/alerts เข้าบ่อย; ยอมช้าได้ ≤2 นาที เพื่อลด ~15 query ต่อการโหลด
 * ["dashboard-alerts"] ที่ผ่านมาเป็นแค่ keyParts ไม่ใช่ tag จริง — revalidatePath("/alerts") จาก action อื่น
 * invalidate ได้แค่ตอนอ่านซ้ำที่ path "/alerts" เอง (ผ่าน implicit soft tag) หน้าอื่นที่เรียก getCachedAlerts
 * (เช่น /dashboard) ไม่โดน invalidate เลย — ใส่ tags จริงเพื่อให้ revalidateTag("dashboard-alerts") ใช้ได้ทุกหน้า
 */
// keyParts มีรายชื่อหมวดทั้งหมด: unstable_cache คืนค่าเก่าก่อนหนึ่งครั้งตอนหมดอายุ (stale-while-revalidate) — หลัง deploy
// ที่เพิ่มหมวด request แรกได้ object รุ่นเก่าที่ไม่มีฟิลด์ใหม่ แล้ว todayWorkTotal() ฯลฯ พังด้วย .length ของ undefined
// (เจอจริง 2569-10-18: dashboard ขึ้น React #441 ครั้งเดียวหลังเพิ่ม resignedHolding) · key เปลี่ยนเอง = ไม่หยิบรุ่นเก่ามาใช้
const ALERT_SHAPE_KEY = ALERT_CATEGORIES.map((c) => c.key).sort().join(",");
export const getCachedAlerts = unstable_cache(getAlerts, ["dashboard-alerts", ALERT_SHAPE_KEY], { revalidate: 120, tags: ["dashboard-alerts", PAGE_CACHE_TAGS.policy] });
