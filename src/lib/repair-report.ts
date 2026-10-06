import type { RepairOutcome, RepairType } from "@prisma/client";

/**
 * ตรรกะของหน้า /repairs/report (รายงานงานซ่อม / บำรุงรักษา) — สรุปตัวเลขและตัวกรองที่เกิดจากการกดชิ้นส่วนสรุป
 * แยกจากหน้าจอ (components/repairs/repair-report-view.tsx) เพื่อเทสต์ได้ และให้ตัวเลขบนจอกับใน PDF มาจากที่เดียวกัน
 * (page.tsx เรียก summarizeReport() แล้วใช้ผลเดียวกันสร้างทั้ง pdfSpec และ props ของหน้าจอ)
 *
 * วันที่ทุกค่า server จัดรูปเป็นข้อความตามเวลาไทยมาแล้ว — ที่นี่ไม่แตะ Date
 */

export type ReportKind = RepairType | "visit";
/** งานจบอย่างไร: จบแล้ว (รับคืน / ใบช่างเสร็จสิ้น) · ยังดำเนินการ · ยกเลิก */
export type ReportState = "done" | "active" | "cancelled";

export type ReportRow = {
  no: string;
  href: string;
  kind: ReportKind;
  typeLabel: string;
  detail: string;
  assetId: string;
  assetLabel: string;
  category: string;
  vendor: string | null;
  startLabel: string | null;
  endLabel: string | null;
  /** ใช้เรียงเท่านั้น (วันส่งซ่อม ถ้าไม่มีใช้วันเปิดใบ) */
  sortMs: number;
  cost: number | null;
  statusLabel: string;
  state: ReportState;
  /** ใบซ่อมที่ status = returned (ใบช่างเข้าหน้างานไม่นับ — ตรงกับตัวเลข "รับคืนแล้ว" ใน PDF) */
  returned: boolean;
  outcome: RepairOutcome | null;
};

export const REPORT_KINDS: ReportKind[] = ["internal", "repair", "claim", "visit"];
export const REPORT_KIND_LABEL: Record<ReportKind, string> = { internal: "ซ่อมภายใน", repair: "ส่งซ่อมนอก", claim: "เคลม", visit: "ช่างเข้าหน้างาน" };
/** ป้ายสั้นของผลการซ่อมสำหรับแถบและตาราง (ป้ายเต็มอยู่ที่ REPAIR_OUTCOME_LABEL ใช้ใน PDF และ title) */
export const REPORT_OUTCOME_SHORT: Record<RepairOutcome, string> = { repaired: "ซ่อมสำเร็จ", replaced: "ได้ของทดแทน", unrepairable: "ซ่อมไม่ได้", returned_unfixed: "คืนสภาพเดิม" };
export const REPORT_STATE_LABEL: Record<ReportState, string> = { done: "รับคืนแล้ว", active: "ยังดำเนินการอยู่", cancelled: "ยกเลิก" };
const OUTCOME_ORDER: RepairOutcome[] = ["repaired", "replaced", "unrepairable", "returned_unfixed"];

export type ReportCategory = { name: string; n: number; cost: number; byKind: Record<ReportKind, number> };
export type ReportSummary = {
  n: number;
  claims: number;
  /** งานที่ไม่ใช่เคลม (ซ่อมภายใน + ส่งซ่อมนอก + ช่างเข้าหน้างาน) */
  repairs: number;
  returned: number;
  unrepairable: number;
  cost: number;
  costedCount: number;
  states: Record<ReportState, number>;
  /** ผลการซ่อมของใบที่รับคืนแล้ว — key "none" = ไม่ได้ระบุผล */
  outcomes: { key: RepairOutcome | "none"; label: string; count: number }[];
  /** เรียงจำนวนงานมาก→น้อย (เสมอกันคงลำดับที่พบ) */
  categories: ReportCategory[];
  topCost: { name: string; cost: number } | null;
  /** ชนิดงานที่มีอย่างน้อย 1 งาน เรียงตาม REPORT_KINDS — ใช้เป็นคอลัมน์ของตารางไขว้ */
  kinds: ReportKind[];
};

export function summarizeReport(rows: ReportRow[]): ReportSummary {
  const states: Record<ReportState, number> = { done: 0, active: 0, cancelled: 0 };
  const cats = new Map<string, ReportCategory>();
  let claims = 0, returned = 0, unrepairable = 0, cost = 0, costedCount = 0;
  const outcomeCount = new Map<RepairOutcome | "none", number>();
  for (const r of rows) {
    states[r.state]++;
    if (r.kind === "claim") claims++;
    if (r.outcome === "unrepairable") unrepairable++;
    cost += r.cost ?? 0;
    if ((r.cost ?? 0) > 0) costedCount++;
    if (r.returned) {
      returned++;
      const k = r.outcome ?? "none";
      outcomeCount.set(k, (outcomeCount.get(k) ?? 0) + 1);
    }
    const c = cats.get(r.category) ?? { name: r.category, n: 0, cost: 0, byKind: { internal: 0, repair: 0, claim: 0, visit: 0 } };
    c.n++; c.cost += r.cost ?? 0; c.byKind[r.kind]++;
    cats.set(r.category, c);
  }
  const categories = [...cats.values()].sort((a, b) => b.n - a.n);
  const top = categories.reduce<ReportCategory | null>((best, c) => (c.cost > (best?.cost ?? 0) ? c : best), null);
  return {
    n: rows.length, claims, repairs: rows.length - claims, returned, unrepairable, cost, costedCount, states,
    outcomes: [
      ...OUTCOME_ORDER.map((key) => ({ key, label: REPORT_OUTCOME_SHORT[key], count: outcomeCount.get(key) ?? 0 })),
      { key: "none" as const, label: "ไม่ได้ระบุผล", count: outcomeCount.get("none") ?? 0 },
    ],
    categories,
    topCost: top ? { name: top.name, cost: top.cost } : null,
    kinds: REPORT_KINDS.filter((k) => rows.some((r) => r.kind === k)),
  };
}

/** ตัวกรองที่เกิดจากการกดชิ้นส่วนสรุป — กดได้ทีละอย่าง กดซ้ำเพื่อเอาออก */
export type ReportFocus =
  | { by: "returned" } | { by: "costed" } | { by: "unrepairable" }
  | { by: "state"; state: ReportState }
  | { by: "outcome"; outcome: RepairOutcome | "none" }
  | { by: "category"; name: string };

export function matchesFocus(r: ReportRow, f: ReportFocus | null): boolean {
  if (!f) return true;
  switch (f.by) {
    case "returned": return r.returned;
    case "costed": return (r.cost ?? 0) > 0;
    case "unrepairable": return r.outcome === "unrepairable";
    case "state": return r.state === f.state;
    // แถบผลการซ่อมนับเฉพาะใบที่รับคืนแล้ว ตัวกรองจึงต้องใช้ฐานเดียวกัน ไม่งั้นจำนวนในรายการไม่ตรงกับแถบที่กด
    case "outcome": return r.returned && (f.outcome === "none" ? r.outcome == null : r.outcome === f.outcome);
    case "category": return r.category === f.name;
  }
}

export function focusLabel(f: ReportFocus): string {
  switch (f.by) {
    case "returned": return "รับคืนแล้ว";
    case "costed": return "มีค่าใช้จ่าย";
    case "unrepairable": return "ซ่อมไม่ได้";
    case "state": return REPORT_STATE_LABEL[f.state];
    case "outcome": return f.outcome === "none" ? "รับคืนแล้ว · ไม่ได้ระบุผล" : `รับคืนแล้ว · ${REPORT_OUTCOME_SHORT[f.outcome]}`;
    case "category": return f.name;
  }
}

export const sameFocus = (a: ReportFocus | null, b: ReportFocus | null) => JSON.stringify(a) === JSON.stringify(b);
