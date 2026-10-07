import type { RepairOutcome, RepairType } from "@prisma/client";

/**
 * ตรรกะของหน้า /repairs/device-report (รายงานประวัติซ่อมรายเครื่อง) — สรุปตัวเลขของเครื่อง ระยะห่างระหว่างครั้ง และตัวกรองของเส้นเวลา
 * แยกจากหน้าจอ (components/repairs/repair-device-report-view.tsx) เพื่อเทสต์ได้ และให้ตัวเลขบนจอกับใน PDF มาจากที่เดียวกัน
 *
 * วันที่: server ส่ง "วันตามปฏิทินไทย" มาเป็นข้อความ YYYY-MM-DD (thaiDayParts) — ที่นี่คิดจำนวนวันจากข้อความนั้นด้วย Date.UTC
 * เท่านั้น ไม่พึ่งเขตเวลาของเครื่องที่รัน (Vercel เป็น UTC)
 */

export type DeviceTicket = {
  /** ลำดับครั้งที่ซ่อมของเครื่องนี้ เริ่มที่ 1 (เรียงตามวันเปิดใบ) */
  seq: number;
  no: string;
  href: string;
  /** "visit" = ใบช่างเข้าหน้างาน (MaintenanceVisit ชนิดซ่อมเสีย) — นับเป็นครั้งซ่อมของเครื่องเหมือนใบซ่อม */
  type: RepairType | "visit";
  typeLabel: string;
  symptom: string | null;
  resolution: string | null;
  vendor: string | null;
  cost: number | null;
  status: string;
  statusLabel: string;
  returned: boolean;
  outcome: RepairOutcome | null;
  /** วันส่งซ่อม (ถ้าไม่มีใช้วันเปิดใบ) ตามปฏิทินไทย "YYYY-MM-DD" + ข้อความสำหรับแสดง */
  startDay: string;
  startLabel: string;
  endDay: string | null;
  endLabel: string | null;
};

export type DeviceListItem = {
  id: number;
  assetId: string;
  label: string;
  category: string;
  user: string | null;
  serialNo: string | null;
  repairs: number;
  cost: number;
};

const dayIndex = (day: string) => Math.floor(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) / 86_400_000);
/** จำนวนวันจาก a ถึง b (b ก่อน a = ค่าติดลบ) */
export const daysBetween = (a: string, b: string) => dayIndex(b) - dayIndex(a);

/** ระยะเวลาแบบอ่านง่าย: "วันเดียวกัน" · "12 วัน" · "3 เดือน 23 วัน" · "1.5 ปี" */
export function spanLabel(days: number): string {
  if (days <= 0) return "วันเดียวกัน";
  if (days < 31) return `${days} วัน`;
  if (days < 365) {
    const rest = days % 30;
    return `${Math.floor(days / 30)} เดือน${rest >= 5 ? ` ${rest} วัน` : ""}`;
  }
  return `${(days / 365).toFixed(1).replace(/\.0$/, "")} ปี`;
}

/**
 * จำนวนวันที่ใช้ซ่อม (ส่งซ่อม → รับคืน) — คืน null เมื่อยังไม่รับคืน หรือวันรับคืนอยู่ก่อนวันส่งซ่อม
 * (ข้อมูลจริงมีใบที่คีย์ย้อนหลังแล้ววันที่กลับด้าน ห้ามเอาไปแสดงเป็น "ใช้เวลา" เพราะจะได้ค่าที่ไม่จริง)
 */
export function repairDays(t: Pick<DeviceTicket, "startDay" | "endDay">): number | null {
  if (!t.endDay) return null;
  const d = daysBetween(t.startDay, t.endDay);
  return d < 0 ? null : d;
}

export type DeviceSummary = {
  n: number;
  returned: number;
  open: number;
  claims: number;
  cost: number;
  costedCount: number;
  first: DeviceTicket | null;
  last: DeviceTicket | null;
  /** ระยะห่างเฉลี่ยระหว่างครั้ง (วัน) — null เมื่อมีครั้งเดียว */
  avgGapDays: number | null;
};

/** `tickets` ต้องเรียงจากครั้งแรกไปล่าสุด (seq 1 → n) */
export function summarizeDevice(tickets: DeviceTicket[]): DeviceSummary {
  const n = tickets.length;
  const returned = tickets.filter((t) => t.returned).length;
  const costed = tickets.filter((t) => (t.cost ?? 0) > 0);
  // "ซ่อมครั้งแรก/ล่าสุด" ดูจากวันส่งซ่อมจริง ไม่ใช่ลำดับเปิดใบ (ใบที่คีย์ย้อนหลังเปิดทีหลังแต่ส่งซ่อมก่อน)
  const byStart = [...tickets].sort((a, b) => daysBetween(b.startDay, a.startDay) || a.seq - b.seq);
  const first = byStart[0] ?? null, last = byStart[n - 1] ?? null;
  return {
    n, returned, open: n - returned,
    claims: tickets.filter((t) => t.type === "claim").length,
    cost: tickets.reduce((s, t) => s + (t.cost ?? 0), 0),
    costedCount: costed.length,
    first, last,
    avgGapDays: n > 1 && first && last ? Math.round(daysBetween(first.startDay, last.startDay) / (n - 1)) : null,
  };
}

/** ตัวกรองของเส้นเวลา — มาจากการกดแถวสรุปในแฟ้มเครื่อง กดได้ทีละอย่าง */
export type DeviceFocus = "returned" | "open" | "claim" | "costed";
export const DEVICE_FOCUS_LABEL: Record<DeviceFocus, string> = { returned: "ซ่อมจบแล้ว", open: "ยังไม่จบ", claim: "เคลมประกัน", costed: "มีค่าใช้จ่าย" };

export function matchesDeviceFocus(t: DeviceTicket, f: DeviceFocus | null): boolean {
  if (!f) return true;
  if (f === "returned") return t.returned;
  if (f === "open") return !t.returned;
  if (f === "claim") return t.type === "claim";
  return (t.cost ?? 0) > 0;
}

/** จัดอันดับเครื่องในหน้าเลือกเครื่อง: ซ่อมบ่อยสุดก่อน เสมอกันดูค่าซ่อม แล้วรหัสอุปกรณ์ + กรองด้วยคำค้น */
export function rankDevices(devices: DeviceListItem[], query: string): DeviceListItem[] {
  const term = query.trim().toLowerCase();
  return devices
    .filter((d) => !term || [d.assetId, d.label, d.category, d.user, d.serialNo].filter(Boolean).join(" ").toLowerCase().includes(term))
    .sort((a, b) => b.repairs - a.repairs || b.cost - a.cost || (a.assetId < b.assetId ? -1 : 1));
}
