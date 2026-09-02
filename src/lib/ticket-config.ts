import { getAppSettings } from "@/lib/actions/app-settings";
import { PRIORITY_META, STATUS_META } from "@/app/(main)/repairs/requests/shared";

/**
 * ค่าตั้งค่าระบบ Ticket ที่แอดมินแก้ได้เอง (หน้า /settings/ticket-system)
 * เก็บใน AppSetting (key-value) — ไม่มี column เฉพาะ จึงไม่ต้อง migrate
 * ค่าเริ่มต้น = ค่าที่เคย hardcode ไว้เดิม เพื่อให้พฤติกรรมไม่เปลี่ยนจนกว่าจะแก้
 */

export type PriorityKey = "low" | "medium" | "high";
/** on_hold เลิกใช้แล้ว ไม่อยู่ในนี้ — ป้ายเก่าที่ค้างใน AppSetting ปล่อยไว้ ไม่มีใครอ่าน */
export type StatusKey = "new" | "reviewing" | "waiting_parts" | "converted" | "closed";

export type TicketConfig = {
  /** SLA "แก้ไขเสร็จ" (เดิม) */
  slaHours: Record<PriorityKey, number>;
  slaDefault: number;
  /** SLA "ตอบรับ" — เส้นตายที่สอง แยกจาก slaHours (แก้ไขเสร็จ) */
  slaResponseHours: Record<PriorityKey, number>;
  maxFiles: number;
  retentionDays: number;
  discordEnabled: boolean;
  priorityLabels: Record<PriorityKey, string>;
  statusLabels: Record<StatusKey, string>;
  /** วงเงิน (บาท) — ใบซ่อมที่ค่าใช้จ่ายเกินนี้ต้องอนุมัติก่อนปิดงานได้ (ดู [[repair-system-overhaul-plan]]) */
  repairApprovalThreshold: number;
};

// ป้ายเริ่มต้นดึงจากแหล่งเดียว (shared.ts) กันค่าซ้ำ/หลุดสอดคล้อง
const DEFAULT_PRIORITY_LABELS: Record<PriorityKey, string> = {
  low: PRIORITY_META.low.short,
  medium: PRIORITY_META.medium.short,
  high: PRIORITY_META.high.short,
};
const DEFAULT_STATUS_LABELS: Record<StatusKey, string> = {
  new: STATUS_META.new.label,
  reviewing: STATUS_META.reviewing.label,
  waiting_parts: STATUS_META.waiting_parts.label,
  converted: STATUS_META.converted.label,
  closed: STATUS_META.closed.label,
};

export const TICKET_DEFAULTS: TicketConfig = {
  slaHours: { high: 4, medium: 24, low: 72 },
  slaDefault: 24,
  slaResponseHours: { high: 1, medium: 4, low: 8 },
  maxFiles: 3,
  retentionDays: 90,
  discordEnabled: true,
  priorityLabels: DEFAULT_PRIORITY_LABELS,
  statusLabels: DEFAULT_STATUS_LABELS,
  repairApprovalThreshold: 5000,
};

/** ค่าตายตัวของช่อง "ความเร่งด่วน" — export ไว้ให้ route.ts (validation) และ ticket-fields.ts
 *  (ล็อก options) import จากที่เดียวกัน กันไม่ให้มีค่าซ้ำสองแหล่งเหมือนที่เคยเป็นสาเหตุบั๊กจริง
 *  (TicketField.options ถูกแก้เป็นข้อความไทยตรงๆ ผ่านหน้า /settings/ticket-form จนไม่ตรงกับที่
 *  API เช็ค → ผู้แจ้งเลือกความเร่งด่วนแล้วแต่โดนเด้ง "กรุณาเลือกความเร่งด่วน" อยู่ดี) */
export const PRIORITY_KEYS: PriorityKey[] = ["low", "medium", "high"];
const STATUS_KEYS: StatusKey[] = ["new", "reviewing", "waiting_parts", "converted", "closed"];

/**
 * บาง TicketField (ตอนนี้มีแค่ priority) ผูก "ค่า" ไว้ตายตัวกับ enum ฝั่ง server (VALID_PRIORITIES ใน
 * api/report-issue/route.ts) — ต่างจากฟิลด์ทั่วไปที่ options เป็นข้อความอิสระ (เช่น problemTypes)
 * ถ้าแอดมินแก้ "ตัวเลือก" ของฟิลด์นี้เป็นข้อความอื่น ค่าที่ผู้แจ้งเลือกจะไม่ตรง enum และฟอร์มจะส่งไม่ผ่าน
 * แบบเงียบๆ (error message เดิมทำให้เข้าใจผิดว่ายังไม่ได้เลือก) จึงล็อก options ของฟิลด์กลุ่มนี้ไว้ที่นี่
 * เสมอ ไม่สนใจค่าที่ส่งมาจากฟอร์มแก้ไข — ป้ายที่โชว์ผู้ใช้จริงแก้ได้ที่ /settings/ticket-system
 * (priorityLabels) แยกต่างหาก ไม่เกี่ยวกับ options ตรงนี้เลย
 */
export function lockedTicketFieldOptions(mapsTo: string | null): string[] | null {
  if (mapsTo === "priority") return [...PRIORITY_KEYS];
  return null; // null = ไม่ล็อก ใช้ options ที่แอดมินกรอกตามปกติ
}

/** รายชื่อ key ทั้งหมดใน AppSetting ที่หน้านี้ใช้ */
export const TICKET_CONFIG_KEYS: string[] = [
  "ticket_sla_high", "ticket_sla_medium", "ticket_sla_low", "ticket_sla_default",
  "ticket_sla_response_high", "ticket_sla_response_medium", "ticket_sla_response_low",
  "ticket_max_files", "ticket_retention_days", "ticket_discord_enabled",
  "repair_approval_threshold",
  ...PRIORITY_KEYS.map((k) => `ticket_prio_label_${k}`),
  ...STATUS_KEYS.map((k) => `ticket_status_label_${k}`),
];

/** parse int พร้อม clamp + fallback ไปค่าเริ่มต้นถ้าค่าเสีย */
function intOr(val: string | null | undefined, def: number, min: number, max: number): number {
  const n = val == null ? NaN : parseInt(val, 10);
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, n));
}

/** แปลง key-value (จาก DB/ฟอร์ม) → config พร้อมใช้ — pure ใช้ได้ทั้ง client/server */
export function parseTicketConfig(map: Record<string, string | null>): TicketConfig {
  const label = (raw: string | null | undefined, def: string) => (raw && raw.trim() ? raw.trim() : def);
  return {
    slaHours: {
      high: intOr(map.ticket_sla_high, TICKET_DEFAULTS.slaHours.high, 1, 24 * 30),
      medium: intOr(map.ticket_sla_medium, TICKET_DEFAULTS.slaHours.medium, 1, 24 * 30),
      low: intOr(map.ticket_sla_low, TICKET_DEFAULTS.slaHours.low, 1, 24 * 30),
    },
    slaDefault: intOr(map.ticket_sla_default, TICKET_DEFAULTS.slaDefault, 1, 24 * 30),
    slaResponseHours: {
      high: intOr(map.ticket_sla_response_high, TICKET_DEFAULTS.slaResponseHours.high, 1, 24 * 30),
      medium: intOr(map.ticket_sla_response_medium, TICKET_DEFAULTS.slaResponseHours.medium, 1, 24 * 30),
      low: intOr(map.ticket_sla_response_low, TICKET_DEFAULTS.slaResponseHours.low, 1, 24 * 30),
    },
    maxFiles: intOr(map.ticket_max_files, TICKET_DEFAULTS.maxFiles, 1, 10),
    retentionDays: intOr(map.ticket_retention_days, TICKET_DEFAULTS.retentionDays, 7, 3650),
    discordEnabled: map.ticket_discord_enabled == null ? TICKET_DEFAULTS.discordEnabled : map.ticket_discord_enabled === "1",
    repairApprovalThreshold: intOr(map.repair_approval_threshold, TICKET_DEFAULTS.repairApprovalThreshold, 0, 10_000_000),
    priorityLabels: {
      low: label(map.ticket_prio_label_low, DEFAULT_PRIORITY_LABELS.low),
      medium: label(map.ticket_prio_label_medium, DEFAULT_PRIORITY_LABELS.medium),
      high: label(map.ticket_prio_label_high, DEFAULT_PRIORITY_LABELS.high),
    },
    statusLabels: {
      new: label(map.ticket_status_label_new, DEFAULT_STATUS_LABELS.new),
      reviewing: label(map.ticket_status_label_reviewing, DEFAULT_STATUS_LABELS.reviewing),
      waiting_parts: label(map.ticket_status_label_waiting_parts, DEFAULT_STATUS_LABELS.waiting_parts),
      converted: label(map.ticket_status_label_converted, DEFAULT_STATUS_LABELS.converted),
      closed: label(map.ticket_status_label_closed, DEFAULT_STATUS_LABELS.closed),
    },
  };
}

/** อ่าน config จาก DB (server only) */
export async function getTicketConfig(): Promise<TicketConfig> {
  const map = await getAppSettings(TICKET_CONFIG_KEYS);
  return parseTicketConfig(map);
}
