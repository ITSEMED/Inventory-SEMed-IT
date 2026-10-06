import { daysBetween } from "@/lib/repair-device-report";

/**
 * ตรรกะของหน้า /repairs/component-report (อัพเกรด / เปลี่ยนชิ้นส่วน และแบตเตอรี่ UPS)
 * รายงานทั้งสาม (อัพเกรดจริง · Agent เพิ่มอัตโนมัติ · แบตเตอรี่ UPS) ถูกแปลงเป็น PartRow รูปเดียวกันที่ page.tsx
 * แล้วสรุป/กรอง/จัดกลุ่มด้วยฟังก์ชันชุดนี้ — หน้าจอกับ PDF จึงใช้ตัวเลขชุดเดียวกัน
 *
 * วันที่: server ส่ง "วันตามปฏิทินไทย" เป็นข้อความ YYYY-MM-DD มาแล้ว ที่นี่ไม่สร้าง Date ตามเขตเวลาของเครื่องที่รัน
 */

export type PartStatus = "active" | "removed" | "replaced" | "ticket" | "cycle";

export type PartRow = {
  id: number;
  assetId: string;
  device: string;
  /** กลุ่มของแถบสัดส่วน: ประเภทชิ้นส่วน (cpu/ram/…) หรือยี่ห้อแบตเตอรี่ */
  groupKey: string;
  groupLabel: string;
  /** ป้ายสั้นหน้ารายการ: ประเภทชิ้นส่วน หรือ "N ก้อน" ของแบตเตอรี่ */
  tag: string;
  name: string;
  serialNo: string | null;
  vendor: string | null;
  /** ผู้ดำเนินการ (เฉพาะแบตเตอรี่ UPS) */
  performer: string | null;
  /** ชิ้นส่วน: วันติดตั้ง / วันถอด · แบตเตอรี่: วันเปลี่ยน / ครบกำหนดถัดไป */
  startDay: string;
  startLabel: string;
  endDay: string | null;
  endLabel: string | null;
  price: number | null;
  status: PartStatus;
  statusLabel: string;
  tickets: { no: string; kind: "claim" | "repair" }[];
  /** ชิ้นที่มาแทนชิ้นนี้ (เฉพาะชิ้นส่วนที่ถูกแทนที่) — มาจาก AssetComponent.replacedBy */
  replacedBy: { name: string; dateLabel: string } | null;
  sortMs: number;
};

export type PartGroup = { key: string; label: string; n: number; cost: number };
export type PartDevice = { assetId: string; device: string; n: number; cost: number; lastMs: number };
export type PartSummary = {
  n: number;
  total: number;
  pricedCount: number;
  /** เรียงจำนวนมาก→น้อย (เสมอกันคงลำดับที่พบ) */
  groups: PartGroup[];
  /** เรียงจำนวนมาก→น้อย เสมอกันดูมูลค่า */
  devices: PartDevice[];
};

export function summarizeParts(rows: PartRow[]): PartSummary {
  const groups = new Map<string, PartGroup>();
  const devices = new Map<string, PartDevice>();
  let total = 0, pricedCount = 0;
  for (const r of rows) {
    const price = r.price ?? 0;
    total += price;
    if (price > 0) pricedCount++;
    const g = groups.get(r.groupKey) ?? { key: r.groupKey, label: r.groupLabel, n: 0, cost: 0 };
    g.n++; g.cost += price;
    groups.set(r.groupKey, g);
    const d = devices.get(r.assetId) ?? { assetId: r.assetId, device: r.device, n: 0, cost: 0, lastMs: 0 };
    d.n++; d.cost += price; d.lastMs = Math.max(d.lastMs, r.sortMs);
    devices.set(r.assetId, d);
  }
  return {
    n: rows.length, total, pricedCount,
    groups: [...groups.values()].sort((a, b) => b.n - a.n),
    devices: [...devices.values()].sort((a, b) => b.n - a.n || b.cost - a.cost || (a.assetId < b.assetId ? -1 : 1)),
  };
}

/** ตัวกรองจากการกดชิ้นส่วนสรุป — กดได้ทีละอย่าง กดซ้ำเพื่อเอาออก */
export type PartFocus = { by: "group"; key: string } | { by: "asset"; assetId: string } | { by: "priced" };

export function matchesPartFocus(r: PartRow, f: PartFocus | null): boolean {
  if (!f) return true;
  if (f.by === "group") return r.groupKey === f.key;
  if (f.by === "asset") return r.assetId === f.assetId;
  return (r.price ?? 0) > 0;
}
export const samePartFocus = (a: PartFocus | null, b: PartFocus | null) => JSON.stringify(a) === JSON.stringify(b);

/** รายการต่อเครื่อง (มุมมอง "แยกตามเครื่อง") — เครื่องที่มีรายการล่าสุดขึ้นก่อน ในเครื่องเรียงใหม่→เก่า */
export function groupPartsByDevice(rows: PartRow[]): { assetId: string; device: string; rows: PartRow[]; cost: number }[] {
  const map = new Map<string, PartRow[]>();
  for (const r of rows) {
    const list = map.get(r.assetId);
    if (list) list.push(r);
    else map.set(r.assetId, [r]);
  }
  return [...map.entries()]
    .map(([assetId, list]) => {
      const sorted = [...list].sort((a, b) => b.sortMs - a.sortMs || a.id - b.id);
      return { assetId, device: sorted[0].device, rows: sorted, cost: list.reduce((s, r) => s + (r.price ?? 0), 0) };
    })
    .sort((a, b) => b.rows[0].sortMs - a.rows[0].sortMs || (a.assetId < b.assetId ? -1 : 1));
}

/**
 * อายุแบตเตอรี่ที่เหลือ — สัดส่วนของรอบ (วันเปลี่ยน → ครบกำหนดถัดไป) ที่ยังไม่ถูกใช้ ณ `today`
 * คืน null เมื่อไม่มีวันครบกำหนด หรือวันครบกำหนดไม่ได้อยู่หลังวันเปลี่ยน (ข้อมูลไม่พอจะวาดแท่ง)
 */
export function batteryLife(startDay: string, endDay: string | null, today: string): { leftDays: number; fraction: number } | null {
  if (!endDay) return null;
  const cycle = daysBetween(startDay, endDay);
  if (cycle <= 0) return null;
  const leftDays = Math.max(0, daysBetween(today, endDay));
  return { leftDays, fraction: Math.min(1, leftDays / cycle) };
}

/** สีของแท่งอายุแบตเตอรี่: เหลือ ≤10% = วิกฤต · ≤25% = เตือน · มากกว่านั้น = ปกติ */
export function batteryTone(fraction: number): "crit" | "warn" | "ok" {
  return fraction <= 0.1 ? "crit" : fraction <= 0.25 ? "warn" : "ok";
}
