import {
  ShieldAlert, ShieldOff, BatteryWarning, Signal, Boxes, PackageX, AppWindow, PackageMinus, DatabaseBackup, UserPlus,
  UserX, Wrench, Inbox, CalendarClock, Wifi, Cpu, FileText, Clock, CalendarRange, KeyRound,
  WifiOff, ShieldX, History, UserMinus, GanttChartSquare, FileClock, Palette, AlarmClock,
  ThumbsUp, MessageSquare, BellRing, ShoppingCart, CalendarPlus, PackageCheck, Hourglass,
  HardDrive, ServerCrash, Unplug, Siren, ScrollText, Radar, MonitorOff, Activity, Globe2,
} from "lucide-react";
import { isRedTier } from "@/lib/utils/alert-throttle";
import type { AlertWindowKind } from "@/lib/policy/policy.pure";

/**
 * นิยามของ alert ทุกหมวด — **แหล่งเดียว**
 *
 * เดิมข้อมูลชุดนี้กระจายอยู่ 5 ที่ที่ไม่ตรงกัน: LIST_MODULES ของกระดาน /alerts (ตอนนี้คือ nx-alerts.tsx),
 * รายการที่ /today เลือกแสดง, การ์ดบน dashboard, กลุ่มในกระดิ่ง, และ DIGEST_SECTIONS ใน notify.ts
 * เพิ่มหมวดใหม่ทีต้องไล่แก้ 5 จุด แล้วก็ลืมบางจุดทุกครั้ง
 *
 * ต่อจากนี้: เพิ่มหมวด = แก้ไฟล์นี้ไฟล์เดียว
 *
 * ⚠️ ไฟล์นี้ต้องไม่ import "server-only" — notify.ts (cron), RSC และคอมโพเนนต์ฝั่ง client
 * ใช้ร่วมกันหมด ห้ามใส่ Prisma หรือ IO ลงมา
 */

export type AlertSurface = "dashboard" | "today" | "board" | "bell" | "digest";
export type AlertSeverity = "critical" | "warning" | "info";

/**
 * countdown = นับถอยหลังสู่กำหนด (ประกัน/แบต/SIM/สัญญา) — มี `days` เสมอ และจะกลับมาเตือนเองที่เกณฑ์ถัดไป
 * state    = สถานะที่ค้างอยู่ตอนนี้ (เกินกำหนด/ของหมด/ไม่มีเจ้าของ) — ไม่มีนับถอยหลัง แก้แล้วถึงจะหาย
 *
 * ความต่างนี้จะสำคัญมากในเฟส 2 (ack/snooze): ปิดเตือน countdown ปลอดภัยเพราะมันกลับมาเอง
 * แต่ปิดเตือน state ถาวร = ซ่อนการละเมิด integrity ตลอดกาล
 */
export type AlertKind = "countdown" | "state";

/** entity ที่ alert ชี้ไป — เฟส 2 ใช้ประกอบรหัสสังเคราะห์ของ ack (`<category>:<entity>:<pk>`) */
export type AlertEntity = "asset" | "component" | "ticket" | "request" | "pm" | "stock" | "contract" | "loan" | "software" | "access_request" | "agent_device" | "employee" | "kpi" | "budget_project" | "design_request" | "procurement_request" | "nas" | "nas_volume" | "pdpa_breach" | "pdpa_request" | "ip_scan_host" | "signage" | "backup" | "monitor_service" | "monitor";

/**
 * กระดิ่งสองชั้น — เลขแดงต้องหมายถึง "ต้องลงมือวันนี้" เท่านั้น
 *
 *   always  = ค้างอยู่ตอนนี้ ต้องทำวันนี้ → เข้าเลขแดงทุกรายการ
 *   byDays  = นับถอยหลัง → เข้าเลขแดงเฉพาะที่เหลือ ≤ RED_TIER_DAYS (30 วัน) ที่ไกลกว่านั้นแสดงในกระดิ่งได้แต่ไม่บวกเลข
 *   never   = เรื้อรัง ทำวันนี้ก็ไม่จบ → ไม่เข้าเลขแดงเลย แต่ยังอยู่ในกระดาน/digest
 *
 * เหตุผลของ never: `warrantyExpired` มี 229 รายการจาก 931 เครื่อง เป็นสภาพปกติของฝูงอุปกรณ์ที่เริ่มมีอายุ
 * ไม่ใช่งานที่ทำวันนี้แล้วจบ ถ้าเอาเข้าเลขแดง เลขจะค้างสามหลักตลอดเวลาแล้วคนจะเลิกดูกระดิ่ง
 * ซึ่งคือโรคเดิม (alert fatigue) ที่แค่ย้ายที่จาก Discord มาอยู่บนเว็บ
 */
export type AlertRedRule = "always" | "byDays" | "never";

export type AlertCategoryKey =
  | "warranty" | "warrantyExpired" | "upsBattery" | "sim" | "software" | "softwareRegister" | "componentWarranty"
  | "ispContract" | "contractExpiring" | "lowStock" | "outOfStock" | "noOwner"
  | "overdueRepair" | "dueTodayRepair" | "pendingRequests" | "pmOverdue" | "pmDueToday" | "overdueLoan"
  | "pendingAccessRequests" | "agentOffline" | "agentEdrMissing" | "agentCriticalChange"
  | "ipScanNewUnknown"
  | "m365OrphanLicense"
  | "m365VanishedAccount"
  | "kpiPending"
  | "projectOverdue"
  | "projectChangeRequestPending"
  | "hisPendingRequests"
  | "crmPendingRequests"
  | "facilityPendingRequests"
  | "designPendingRequests"
  | "designOverdue"
  | "reporterConfirmed"
  | "reporterReplied"
  | "ackOverdue"
  | "waitingPartsLong"
  | "pendingProcurementRequests"
  | "pendingLoanRequests"
  | "procurementStockArrived"
  | "nasDegraded"
  | "nasOffline"
  | "nasLowSpace"
  | "resignedHolding"
  | "pdpaBreachUnreported"
  | "pdpaRequestDue"
  | "screenOffline"
  | "restoreDrillDue"
  | "onboardingNotReady"
  | "serviceDown"
  | "domainExpiring";

export type AlertCategoryMeta = {
  key: AlertCategoryKey;
  /** ชื่อบนกระดาน/หน้าเว็บ */
  title: string;
  /** ชื่อใน digest (มี emoji นำ เพราะ Discord/Telegram ไม่มีไอคอน) */
  digestLabel: string;
  icon: typeof ShieldAlert;
  severity: AlertSeverity;
  /** ข้อความตอนไม่มีรายการ — ต้องยืนยันว่า "ตรวจแล้วไม่มี" ไม่ใช่ "ไม่มีข้อมูล" */
  empty: string;
  href: string;
  surfaces: AlertSurface[];
  kind: AlertKind;
  entity: AlertEntity;
  redRule: AlertRedRule;
  /** true = หมวดนับถอยหลังไกล ๆ ที่ digest ต้อง throttle ไม่ให้ส่งซ้ำทุกวัน */
  throttleDigest?: boolean;
  /**
   * หมวดนับถอยหลังที่หน้าต่างเตือนตั้งได้ที่ /settings/policies — ชื่อหมวดไม่ฝังจำนวนวันแล้ว
   * แสดงพร้อมจำนวนวันด้วย alertTitle()/alertDigestLabel() (เดิมเขียน "(90 วัน)" ตายตัวในชื่อ)
   */
  windowKind?: AlertWindowKind;
};

/** ชื่อหมวดพร้อมหน้าต่างเตือนที่ตั้งไว้ เช่น "ประกันใกล้หมด (90 วัน)" */
export function alertTitle(cat: AlertCategoryMeta, windows: Record<AlertWindowKind, number>): string {
  return cat.windowKind ? `${cat.title} (${windows[cat.windowKind]} วัน)` : cat.title;
}
export function alertDigestLabel(cat: AlertCategoryMeta, windows: Record<AlertWindowKind, number>): string {
  return cat.windowKind ? `${cat.digestLabel} (${windows[cat.windowKind]} วัน)` : cat.digestLabel;
}

const ALL: AlertSurface[] = ["dashboard", "today", "board", "bell", "digest"];
/** เรื้อรัง/ไม่ด่วน — ไม่ขึ้นหน้าแรกและ /today เพราะจะกลบงานที่ต้องทำวันนี้ */
const QUIET: AlertSurface[] = ["board", "bell", "digest"];

/** เรียงตามความเร่งด่วน (critical → warning → info) — ลำดับนี้คือลำดับที่แสดงบนกระดาน */
export const ALERT_CATEGORIES: AlertCategoryMeta[] = [
  // ── ค้างอยู่ตอนนี้ ต้องทำวันนี้ ──
  { key: "overdueRepair", title: "ส่งซ่อมเกินกำหนดคืน", digestLabel: "🛠️ ส่งซ่อมเกินกำหนดคืน", icon: Wrench, severity: "critical", empty: "ไม่มีงานซ่อมเกินกำหนด", href: "/repairs", surfaces: ALL, kind: "state", entity: "ticket", redRule: "always" },
  { key: "outOfStock", title: "ของสิ้นเปลืองหมด (0)", digestLabel: "📦 ของสิ้นเปลืองหมด", icon: PackageX, severity: "critical", empty: "ไม่มีของที่หมด", href: "/stock", surfaces: ALL, kind: "state", entity: "stock", redRule: "always" },
  { key: "overdueLoan", title: "ยืมอุปกรณ์เกินกำหนดคืน", digestLabel: "📤 ยืมอุปกรณ์เกินกำหนดคืน", icon: CalendarRange, severity: "critical", empty: "ไม่มีของยืมค้างเกินกำหนด", href: "/loans", surfaces: ALL, kind: "state", entity: "loan", redRule: "always" },
  { key: "pmOverdue", title: "PM เกินกำหนด", digestLabel: "🗓️ PM เกินกำหนด", icon: CalendarClock, severity: "critical", empty: "ไม่มี PM เกินกำหนด", href: "/pm", surfaces: ALL, kind: "state", entity: "pm", redRule: "always" },
  { key: "dueTodayRepair", title: "ส่งซ่อมครบกำหนดคืนวันนี้", digestLabel: "⏰ ส่งซ่อมครบกำหนดคืนวันนี้", icon: Clock, severity: "warning", empty: "ไม่มีงานซ่อมครบกำหนดวันนี้", href: "/repairs", surfaces: ALL, kind: "state", entity: "ticket", redRule: "always" },
  { key: "pmDueToday", title: "PM ครบกำหนดวันนี้", digestLabel: "⏰ PM ครบกำหนดวันนี้", icon: Clock, severity: "warning", empty: "ไม่มี PM ครบกำหนดวันนี้", href: "/pm", surfaces: ALL, kind: "state", entity: "pm", redRule: "always" },
  { key: "pendingRequests", title: "ใบแจ้งซ่อมรอรับเข้า", digestLabel: "📥 ใบแจ้งซ่อมรอรับเข้า", icon: Inbox, severity: "info", empty: "ไม่มีใบแจ้งซ่อมค้าง", href: "/repairs/requests", surfaces: ALL, kind: "state", entity: "request", redRule: "always" },
  // คำร้อง HIS / CRM — แยกคนละหมวดตั้งแต่ 2569-09-05 (เดิมรวมเป็น "programmerPendingRequests" กองเดียว
  // ที่ลิงก์ไป /repairs/requests เปล่า ๆ) เพราะสองระบบนี้มีเจ้าของคนละคน: ณภัทรดู HIS, ปรเมศวร์ดู CRM
  // รวมกองกันแปลว่าแต่ละคนต้องอ่านตัวเลขที่มีงานของอีกคนปนอยู่ทุกครั้ง และกดแล้วไปไม่ถึงคิวของตัวเอง
  { key: "hisPendingRequests", title: "คำร้องระบบ HIS รอรับเข้า", digestLabel: "📥 คำร้องระบบ HIS รอรับเข้า", icon: Inbox, severity: "info", empty: "ไม่มีคำร้อง HIS ค้าง", href: "/his", surfaces: ALL, kind: "state", entity: "request", redRule: "always" },
  { key: "crmPendingRequests", title: "คำร้องระบบ CRM รอรับเข้า", digestLabel: "📥 คำร้องระบบ CRM รอรับเข้า", icon: Inbox, severity: "info", empty: "ไม่มีคำร้อง CRM ค้าง", href: "/crm", surfaces: ALL, kind: "state", entity: "request", redRule: "always" },
  { key: "facilityPendingRequests", title: "คำร้องระบบ รปภ/แม่บ้าน/ยานพาหนะ รอรับเข้า", digestLabel: "📥 คำร้องระบบ รปภ/แม่บ้าน/ยานพาหนะ รอรับเข้า", icon: Inbox, severity: "info", empty: "ไม่มีคำร้อง รปภ/แม่บ้าน/ยานพาหนะ ค้าง", href: "/facility", surfaces: ALL, kind: "state", entity: "request", redRule: "always" },
  // สัญญาณจากผู้แจ้งบนหน้าติดตามสาธารณะ (ยืนยันว่าใช้งานได้ / พิมพ์ตอบกลับ) — ทั้งคู่ "ไม่เปลี่ยนสถานะ
  // เอง" ตามที่ออกแบบไว้ (docs/adr/0011) ถ้าไม่มีหมวดนี้ สัญญาณจะจมอยู่ในใบจนกว่าจะมีคนบังเอิญเปิดเจอ
  // ใบที่ "ยังไม่มีใครกดรับเรื่อง" และเลยเส้นตาย SLA ตอบรับไปแล้ว — เป็นสัญญาณเดียวที่จับได้ว่า
  // เจ้าของ stream ไม่อยู่/ไม่เห็น โดยที่ระบบไม่ต้องรู้ว่าใครลา · ข้อความบอกชื่อผู้รับเรื่องสำรอง
  // (RequestStream.backupAssigneeEmail) ให้รู้ว่าต้องไปสะกิดใคร
  { key: "ackOverdue", title: "เกิน SLA ตอบรับ ยังไม่มีใครรับ", digestLabel: "🔔 เกิน SLA ตอบรับ ยังไม่มีใครรับ", icon: BellRing, severity: "critical", empty: "ทุกใบถูกกดรับเรื่องในเวลา", href: "/repairs/requests", surfaces: ALL, kind: "state", entity: "request", redRule: "always" },
  { key: "reporterConfirmed", title: "ผู้แจ้งยืนยันแล้ว รอปิดงาน", digestLabel: "✅ ผู้แจ้งยืนยันแล้ว รอปิดงาน", icon: ThumbsUp, severity: "info", empty: "ไม่มีใบที่ผู้แจ้งยืนยันค้างอยู่", href: "/repairs/requests", surfaces: ALL, kind: "state", entity: "request", redRule: "always" },
  // รออะไหล่ไม่มีเพดานหยุดนาฬิกาแล้ว (2569-09-30 — อะไหล่เคลมรอเป็นเดือน) หมวดนี้กันใบที่ลืมค้างไว้เงียบ ๆ
  // redRule never = กองงานสะสม ไม่ใช่เหตุด่วนวันนี้ (ส่วนใหญ่รอร้านจริง ๆ ไม่มีอะไรให้ลงมือ)
  { key: "waitingPartsLong", title: "รออะไหล่นานเกิน 30 วัน", digestLabel: "⏳ รออะไหล่นานเกิน 30 วัน", icon: Hourglass, severity: "warning", empty: "ไม่มีใบที่รออะไหล่ค้างนาน", href: "/repairs/requests", surfaces: ["today", ...QUIET], kind: "state", entity: "request", redRule: "never" },
  { key: "reporterReplied", title: "ผู้แจ้งตอบกลับ รอทีมตอบ", digestLabel: "💬 ผู้แจ้งตอบกลับ รอทีมตอบ", icon: MessageSquare, severity: "warning", empty: "ไม่มีข้อความใหม่จากผู้แจ้ง", href: "/repairs/requests", surfaces: ALL, kind: "state", entity: "request", redRule: "always" },
  // PDPA (ทะเบียน /pdpa) — เหตุละเมิดต้องแจ้ง สคส. ภายใน 72 ชม. (ม.37(4)) และคำขอเจ้าของข้อมูลต้องตอบภายใน 30 วัน (ม.30)
  // ทั้งคู่เป็นเส้นตายตามกฎหมาย จึงบวกเลขแดง · รายการมีแค่เลขที่+ชื่อเหตุ/ประเภทคำขอ ไม่มีชื่อเจ้าของข้อมูล (lib/pdpa-alerts.ts)
  { key: "pdpaBreachUnreported", title: "เหตุละเมิด PDPA ยังไม่แจ้ง สคส.", digestLabel: "🚨 เหตุละเมิด PDPA ยังไม่แจ้ง สคส. (72 ชม.)", icon: Siren, severity: "critical", empty: "ไม่มีเหตุละเมิดที่ค้างแจ้ง สคส.", href: "/pdpa?tab=breach", surfaces: ALL, kind: "state", entity: "pdpa_breach", redRule: "always" },
  // จอประชาสัมพันธ์หลุดในเวลาเปิด (หมวดที่ 47) — กติกาที่ signage/signage-alerts.ts · ต้องลงมือวันนี้ (จอเปล่าหน้าผู้ป่วย) จึงบวกเลขแดง
  { key: "screenOffline", title: "จอประชาสัมพันธ์หลุด", digestLabel: "📺 จอประชาสัมพันธ์หลุดในเวลาเปิด", icon: MonitorOff, severity: "warning", empty: "จอประชาสัมพันธ์ทุกจอทำงานปกติ", href: "/signage", surfaces: ALL, kind: "state", entity: "signage", redRule: "always" },
  // เฝ้าระวังบริการ (/network/monitor, หมวดที่ 50) — HIS/CRM/เว็บล่มติดกัน 2 รอบ (10 นาที) และผลยังสด · กติกาที่ monitor/monitor.pure.ts
  // บริการล่ม = ผู้ใช้ทั้งองค์กรทำงานไม่ได้ ต้องลงมือทันที จึงบวกเลขแดง (เครื่องตรวจไม่ส่งผลเกิน 30 นาที รายการหายเอง)
  { key: "serviceDown", title: "บริการล่ม", digestLabel: "🔴 บริการล่ม (HIS/CRM/เว็บ)", icon: Activity, severity: "critical", empty: "ทุกบริการที่เฝ้าดูทำงานปกติ", href: "/network/monitor", surfaces: ALL, kind: "state", entity: "monitor_service", redRule: "always" },
  { key: "pdpaRequestDue", title: "คำขอเจ้าของข้อมูลใกล้ครบ 30 วัน", digestLabel: "📄 คำขอเจ้าของข้อมูล (PDPA) ใกล้ครบกำหนดตอบ", icon: ScrollText, severity: "warning", empty: "ไม่มีคำขอเจ้าของข้อมูลใกล้ครบกำหนด", href: "/pdpa?tab=dsr", surfaces: ALL, kind: "state", entity: "pdpa_request", redRule: "always" },
  { key: "pendingAccessRequests", title: "คำขอสิทธิ์รออนุมัติ", digestLabel: "🔑 คำขอสิทธิ์รออนุมัติ", icon: KeyRound, severity: "info", empty: "ไม่มีคำขอสิทธิ์รออนุมัติ", href: "/access-requests", surfaces: ALL, kind: "state", entity: "access_request", redRule: "always" },
  // งานกราฟิก — คนละกองกับคำร้อง (RepairRequest) เพราะเป็นคนละตาราง (DesignRequest) เอง
  { key: "designPendingRequests", title: "งานกราฟิกรอรับงาน", digestLabel: "🎨 งานกราฟิกรอรับงาน", icon: Palette, severity: "info", empty: "ไม่มีงานกราฟิกรอรับ", href: "/design", surfaces: ALL, kind: "state", entity: "design_request", redRule: "always" },
  { key: "designOverdue", title: "งานกราฟิกเลยกำหนดส่ง", digestLabel: "⏰ งานกราฟิกเลยกำหนดส่ง", icon: AlarmClock, severity: "warning", empty: "ไม่มีงานกราฟิกเลยกำหนด", href: "/design", surfaces: ALL, kind: "state", entity: "design_request", redRule: "always" },
  // คำขอเบิกของ/ยืมของใหม่ — เดิมไม่มีการติดตามเลย (ตรวจแล้วตอน 2569-09-18: ไม่มี query ไหนนับ
  // ProcurementRequest/AssetLoan ที่ status="requested" เลยสักจุด ทั้งที่เป็น "งานใหม่รอ IT รับเรื่อง"
  // ความหมายเดียวกับ pendingRequests/pendingAccessRequests ที่มีอยู่แล้ว) ผู้ใช้ขอ 2569-09-18
  { key: "pendingProcurementRequests", title: "คำขอเบิกของรอตรวจสอบ", digestLabel: "🛒 คำขอเบิกของรอตรวจสอบ", icon: ShoppingCart, severity: "info", empty: "ไม่มีคำขอเบิกของค้าง", href: "/procurement", surfaces: ALL, kind: "state", entity: "procurement_request", redRule: "always" },
  // ของเข้าคลังแล้วแต่คำขอเบิกยังรอ ("รอของเข้า") — คิดจากสภาพปัจจุบัน (คงเหลือ > 0) จึงครอบทุกทางที่สต็อก
  // เพิ่ม (รับเข้า/คืน/ปรับยอด/สร้างรายการใหม่) ไม่ต้องพึ่งจังหวะกดรับเข้า (แก้ 2569-09-23)
  { key: "procurementStockArrived", title: "ของเข้าแล้ว รอจ่ายตามคำขอ", digestLabel: "📦 ของเข้าแล้ว รอจ่ายตามคำขอ", icon: PackageCheck, severity: "warning", empty: "ไม่มีคำขอที่ของเข้าแล้วแต่ยังไม่จ่าย", href: "/procurement", surfaces: ALL, kind: "state", entity: "procurement_request", redRule: "always" },
  { key: "pendingLoanRequests", title: "คำขอยืมของรออนุมัติ", digestLabel: "📅 คำขอยืมของรออนุมัติ", icon: CalendarPlus, severity: "info", empty: "ไม่มีคำขอยืมของค้าง", href: "/loans", surfaces: ALL, kind: "state", entity: "loan", redRule: "always" },
  // NAS (ADR 0026) — ที่เก็บข้อมูลกลางขององค์กร มีไม่กี่เครื่อง ทุกรายการคือเหตุที่ต้องลงมือ จึงเข้าเลขแดงทั้ง 3 หมวด
  // (ต่างจาก agentOffline ที่เป็นเครื่องพนักงานหลักร้อย ปิดเครื่องพักก็ขึ้น) · รายการสร้างที่ src/lib/nas/nas-alerts.ts
  { key: "nasDegraded", title: "NAS ดิสก์หรือ RAID ผิดปกติ", digestLabel: "🚨 NAS ดิสก์หรือ RAID ผิดปกติ", icon: ServerCrash, severity: "critical", empty: "NAS ทุกเครื่องสถานะปกติ", href: "/network/nas", surfaces: ALL, kind: "state", entity: "nas", redRule: "always" },
  { key: "nasOffline", title: "NAS ข้อมูลไม่เข้าเกิน 3 ชม.", digestLabel: "🔌 NAS ข้อมูลไม่เข้าเกิน 3 ชม.", icon: Unplug, severity: "warning", empty: "NAS ทุกเครื่องรายงานสถานะตามปกติ", href: "/network/nas", surfaces: ALL, kind: "state", entity: "nas", redRule: "always" },
  { key: "nasLowSpace", title: "NAS พื้นที่เหลือต่ำกว่าเกณฑ์", digestLabel: "💾 NAS พื้นที่เหลือต่ำกว่าเกณฑ์", icon: HardDrive, severity: "warning", empty: "พื้นที่ NAS ยังเหลือเกินเกณฑ์", href: "/network/nas", surfaces: ALL, kind: "state", entity: "nas_volume", redRule: "always" },

  // ── นับถอยหลัง — แดงเมื่อ ≤30 วัน ที่เหลือแสดงได้แต่ไม่บวกเลข ──
  { key: "upsBattery", title: "UPS ต้องเปลี่ยนแบต", digestLabel: "🔋 UPS เปลี่ยนแบต", windowKind: "ups", icon: BatteryWarning, severity: "critical", empty: "ยังไม่มี UPS ที่ต้องเปลี่ยนแบต", href: "/alerts", surfaces: ALL, kind: "countdown", entity: "asset", redRule: "byDays", throttleDigest: true },
  { key: "sim", title: "SIM ใกล้หมดอายุ", digestLabel: "📱 SIM ใกล้หมด", windowKind: "sim", icon: Signal, severity: "warning", empty: "ไม่มี SIM ใกล้หมด", href: "/alerts", surfaces: ALL, kind: "countdown", entity: "asset", redRule: "byDays", throttleDigest: true },
  { key: "warranty", title: "ประกันใกล้หมด", digestLabel: "🛡️ ประกันใกล้หมด", windowKind: "warranty", icon: ShieldAlert, severity: "warning", empty: "ไม่มีอุปกรณ์ประกันใกล้หมด", href: "/alerts", surfaces: ALL, kind: "countdown", entity: "asset", redRule: "byDays", throttleDigest: true },
  { key: "componentWarranty", title: "ประกันชิ้นส่วนคอมใกล้หมด", digestLabel: "🖥️ ประกันชิ้นส่วนคอมใกล้หมด", windowKind: "component", icon: Cpu, severity: "warning", empty: "ไม่มีชิ้นส่วนที่ประกันใกล้หมด", href: "/alerts", surfaces: ALL, kind: "countdown", entity: "component", redRule: "byDays", throttleDigest: true },
  { key: "ispContract", title: "สัญญา ISP ใกล้หมด", digestLabel: "🌐 สัญญา ISP ใกล้หมด", windowKind: "isp", icon: Wifi, severity: "warning", empty: "ไม่มีสัญญา ISP ใกล้หมด", href: "/network", surfaces: ALL, kind: "countdown", entity: "asset", redRule: "byDays", throttleDigest: true },
  // โดเมน + ใบรับรอง SSL ใกล้หมด (หมวดที่ 51) — ใบรับรองรอบ 90 วันที่ต่ออายุเองเตือนเฉพาะ <14 วัน · โฮสติ้ง/VPS อยู่ contractExpiring
  // entity "monitor": โดเมน = id ของโดเมน · ใบรับรอง = -id ของบริการ (buildDomainExpiryAlerts)
  { key: "domainExpiring", title: "โดเมน/SSL ใกล้หมดอายุ", digestLabel: "🌐 โดเมน/SSL ใกล้หมดอายุ", windowKind: "domain", icon: Globe2, severity: "warning", empty: "ไม่มีโดเมนหรือใบรับรองใกล้หมดอายุ", href: "/network/monitor", surfaces: ALL, kind: "countdown", entity: "monitor", redRule: "byDays", throttleDigest: true },
  { key: "contractExpiring", title: "สัญญา/MA ใกล้หมด", digestLabel: "📄 สัญญา/MA ใกล้หมด", windowKind: "contract", icon: FileText, severity: "warning", empty: "ไม่มีสัญญาใกล้หมด", href: "/contracts", surfaces: ALL, kind: "countdown", entity: "contract", redRule: "byDays", throttleDigest: true },
  { key: "software", title: "ลิขสิทธิ์ซอฟต์แวร์ใกล้หมด", digestLabel: "💿 Software หมดอายุ", windowKind: "license", icon: AppWindow, severity: "warning", empty: "ไม่มีซอฟต์แวร์ใกล้หมดอายุ", href: "/software", surfaces: ALL, kind: "countdown", entity: "software", redRule: "byDays", throttleDigest: true },
  { key: "softwareRegister", title: "ทะเบียนซอฟต์แวร์ ISO ใกล้หมดอายุ", digestLabel: "📋 ทะเบียนซอฟต์แวร์ ISO ใกล้หมด", windowKind: "license", icon: AppWindow, severity: "warning", empty: "ไม่มีรายการทะเบียนซอฟต์แวร์ใกล้หมดอายุ", href: "/software/register", surfaces: ALL, kind: "countdown", entity: "software", redRule: "byDays", throttleDigest: true },

  // ── กองงานสะสม — ต้องเห็นและทยอยแก้ แต่ไม่ใช่ "ต้องทำวันนี้" จึงไม่บวกเลขแดง ──
  // วัดจากข้อมูลจริง: noOwner 92 + warrantyExpired 229 ถ้าเอาเข้าเลขแดง เลขจะค้างหลักร้อยตลอดเวลา
  // จนคนเลิกดูกระดิ่ง = โรค alert fatigue เดิมที่แค่ย้ายที่จาก Discord มาอยู่บนเว็บ
  // งานที่ต้องทำวันนี้จริง ๆ มีแค่ 5 รายการ เลขแดงต้องบอกเลขนั้น
  { key: "noOwner", title: "ใช้งานอยู่แต่ตามหาตัวไม่เจอ", digestLabel: "⚠️ ใช้งานอยู่แต่ตามหาตัวไม่เจอ", icon: UserX, severity: "critical", empty: "ทุกเครื่องที่ใช้งานตามหาตัวได้", href: "/alerts", surfaces: ["today", ...QUIET], kind: "state", entity: "asset", redRule: "never" },
  { key: "warrantyExpired", title: "ประกันหมดแล้ว", digestLabel: "🛡️ ประกันหมดแล้ว", icon: ShieldOff, severity: "critical", empty: "ไม่มีอุปกรณ์ประกันหมด", href: "/alerts", surfaces: QUIET, kind: "state", entity: "asset", redRule: "never" },
  { key: "lowStock", title: "ของสิ้นเปลืองใกล้หมด", digestLabel: "📦 ของสิ้นเปลืองต่ำกว่าจุดสั่งซื้อ", icon: Boxes, severity: "warning", empty: "สต๊อกเพียงพอ", href: "/stock", surfaces: ["today", ...QUIET], kind: "state", entity: "stock", redRule: "never" },

  // ── Agent Computers — offline/EDR หาย เป็นกองงานสะสม (ผันผวนได้ ปิดเครื่องพักก็ขึ้น) ไม่เข้าเลขแดง
  // ส่วนการเปลี่ยนแปลงระดับ critical (เช่น EDR ถูกถอน/เพิ่ม local admin) ต้องรู้วันนั้นเลยจึงเข้าเลขแดงเหมือนงานวันนี้ ──
  { key: "agentOffline", title: "เครื่อง Agent เงียบหายนาน", digestLabel: "🖥️ Agent เงียบหายเกิน 30 วัน", icon: WifiOff, severity: "warning", empty: "ไม่มีเครื่องที่เงียบหายผิดปกติ", href: "/agent-computers/devices", surfaces: ["today", ...QUIET], kind: "state", entity: "agent_device", redRule: "never" },
  { key: "agentEdrMissing", title: "เครื่องไม่มี EDR", digestLabel: "🛡️ เครื่องไม่พบ EDR", icon: ShieldX, severity: "warning", empty: "ทุกเครื่องมี EDR", href: "/agent-computers/devices", surfaces: QUIET, kind: "state", entity: "agent_device", redRule: "never" },
  // สแกน IP (/tools/ip-scanner) — เครื่องไม่รู้จักที่เพิ่งโผล่ในวง VLAN 1 (ไม่นับมือถือสุ่ม MAC/ที่ตั้งชื่อไว้แล้ว)
  // ต้องตรวจว่าเป็นของใคร แต่หลายเครื่องคือโน้ตบุ๊ก/อุปกรณ์ของพนักงาน ไม่ใช่เหตุด่วนทุกเครื่อง จึงไม่บวกเลขแดง · รายการสร้างที่ ip-scanner/alert.ts
  { key: "ipScanNewUnknown", title: "เครื่องไม่รู้จักโผล่ใหม่ในวงแลน", digestLabel: "📡 เครื่องไม่รู้จักโผล่ใหม่ในวงแลน (7 วัน)", icon: Radar, severity: "warning", empty: "ไม่มีเครื่องแปลกหน้าใหม่ในวงแลน", href: "/tools/ip-scanner", surfaces: QUIET, kind: "state", entity: "ip_scan_host", redRule: "never" },
  { key: "agentCriticalChange", title: "เครื่องมีการเปลี่ยนแปลงสำคัญ", digestLabel: "⚠️ Agent พบการเปลี่ยนแปลงสำคัญ", icon: History, severity: "critical", empty: "ไม่มีการเปลี่ยนแปลงสำคัญ", href: "/agent-computers/changes", surfaces: ALL, kind: "state", entity: "agent_device", redRule: "always" },
  // ลาออกแล้วยังไม่ได้ของคืน — ชิ้นที่ไม่ได้ติ๊กคืนตอนตั้งลาออก (OffboardingDialog) · เรื้อรังแบบ noOwner:
  // ต้องรอคนเอาของมาคืน ทำวันนี้ไม่จบ จึงไม่บวกเลขแดง แต่อยู่ /today ให้กด "ได้รับคืนแล้ว" ที่โปรไฟล์ได้
  { key: "resignedHolding", title: "ลาออกแล้วยังค้างคืนอุปกรณ์", digestLabel: "📦 พนักงานลาออกแล้วยังค้างคืนอุปกรณ์", icon: PackageMinus, severity: "warning", empty: "ไม่มีพนักงานลาออกที่ค้างคืนอุปกรณ์", href: "/settings?tab=emp", surfaces: ["today", ...QUIET], kind: "state", entity: "employee", redRule: "never" },
  { key: "restoreDrillDue", title: "ครบกำหนดซ้อมกู้คืนข้อมูล", digestLabel: "💾 ครบกำหนดซ้อมกู้คืนข้อมูล", icon: DatabaseBackup, severity: "warning", empty: "ซ้อมกู้คืนตามรอบแล้ว ยังไม่ถึงกำหนด", href: "/settings/backup", surfaces: ["today", ...QUIET], kind: "state", entity: "backup", redRule: "never" },
  { key: "onboardingNotReady", title: "ใกล้วันเริ่มงานแต่ยังเตรียมไม่ครบ", digestLabel: "🧑‍💼 พนักงานใหม่ใกล้เริ่มงานแต่ยังเตรียมไม่ครบ", icon: UserPlus, severity: "warning", empty: "พนักงานใหม่ทุกคนเตรียมครบแล้ว", href: "/settings?tab=emp", surfaces: ["today", ...QUIET], kind: "state", entity: "employee", redRule: "never" },
  { key: "m365OrphanLicense", title: "พ้นสภาพแล้วแต่ยังมี M365 license", digestLabel: "💸 M365 license ค้างพนักงานพ้นสภาพ", icon: UserX, severity: "warning", empty: "ไม่มี license ค้างพนักงานพ้นสภาพ", href: "/settings/m365-sync", surfaces: QUIET, kind: "state", entity: "employee", redRule: "never" },
  // งวด KPI ที่ถึงกำหนดแล้วแต่ยังไม่กรอก — ไล่ทุกงวดที่ค้างตั้งแต่ต้นปี ไม่ใช่แค่งวดล่าสุด
  // (ผู้ใช้บอกว่างานหนักจนลืมกรอกสะสมได้หลายเดือน) · redRule=never เพราะเป็นงานเอกสารรายเดือน
  // ไม่ใช่เหตุที่ต้องลงมือวันนี้ — ไม่ควรไปดันเลขแดงบนกระดิ่งให้เฝือ
  { key: "kpiPending", title: "KPI ที่ยังไม่ได้กรอก", digestLabel: "📋 KPI ค้างกรอก", icon: FileText, severity: "warning", empty: "กรอก KPI ครบทุกงวดแล้ว", href: "/kpi", surfaces: ["today", ...QUIET], kind: "state", entity: "kpi", redRule: "never" },
  { key: "m365VanishedAccount", title: "บัญชี M365 ถูกลบแล้วแต่ยังตั้งว่าใช้งานอยู่", digestLabel: "🗑️ บัญชี M365 หายไป พนักงานยังตั้ง active", icon: UserMinus, severity: "critical", empty: "ไม่มีบัญชี M365 ที่หายผิดปกติ", href: "/settings/m365-sync", surfaces: QUIET, kind: "state", entity: "employee", redRule: "never" },
  // เลยกำหนด (endDate) แต่ยังไม่เสร็จ — redRule=never เหมือน kpiPending: งานระดับเดือน ไม่ใช่เหตุด่วน
  // วันนี้ (ตกลงกับผู้ใช้ 2569-09-05 ตอน audit โมดูลนี้ — เดิมไม่มีหมวดแจ้งเตือนของโครงการเลยสักหมวด
  // ไม่โผล่ digest/dashboard/today/health เลย ถ้าไม่เปิดหน้านี้เองจะไม่รู้ว่ามีอะไรค้าง)
  { key: "projectOverdue", title: "โครงการเลยกำหนดแต่ยังไม่เสร็จ", digestLabel: "📅 โครงการเลยกำหนด", icon: GanttChartSquare, severity: "warning", empty: "ไม่มีโครงการเลยกำหนด", href: "/budget/projects", surfaces: ["today", ...QUIET], kind: "state", entity: "budget_project", redRule: "never" },
  { key: "projectChangeRequestPending", title: "คำขอแก้ไขโครงการรออนุมัติ", digestLabel: "📝 คำขอแก้ไขโครงการรออนุมัติ", icon: FileClock, severity: "info", empty: "ไม่มีคำขอแก้ไขโครงการค้าง", href: "/budget/projects/change-requests", surfaces: ["today", ...QUIET], kind: "state", entity: "budget_project", redRule: "never" },
];

export const ALERT_CATEGORY_BY_KEY: Record<AlertCategoryKey, AlertCategoryMeta> =
  Object.fromEntries(ALERT_CATEGORIES.map((c) => [c.key, c])) as Record<AlertCategoryKey, AlertCategoryMeta>;

/** หมวดที่ surface นี้ต้องแสดง เรียงตามความเร่งด่วนเหมือนกันทุกที่ */
export function categoriesFor(surface: AlertSurface): AlertCategoryMeta[] {
  return ALERT_CATEGORIES.filter((c) => c.surfaces.includes(surface));
}

/** รูปร่างขั้นต่ำที่ใช้นับ — ไม่ผูกกับ Alerts ของ alerts.ts เพื่อให้เขียนเทสได้โดยไม่ต้องมี DB */
export type CountableAlerts = Partial<Record<AlertCategoryKey, { days?: number | null }[]>>;

/**
 * เลขแดงบนกระดิ่ง — "ต้องลงมือวันนี้" เท่านั้น
 *
 * ของเดิมใน alerts.ts รวม warrantyExpired (229 รายการ) และ noOwner แบบกฎเก่า (343 รายการ) เข้าไปด้วย
 * เลขจึงอยู่หลักร้อยตลอดเวลาและไม่ได้บอกอะไรเลย
 */
export function countRedTier(data: CountableAlerts, redTierDays: number): number {
  let n = 0;
  for (const c of ALERT_CATEGORIES) {
    if (c.redRule === "never") continue;
    const items = data[c.key];
    if (!items) continue;
    n += c.redRule === "always" ? items.length : items.filter((i) => isRedTier(i.days, redTierDays)).length;
  }
  return n;
}
