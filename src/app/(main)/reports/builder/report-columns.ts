/**
 * นิยามคอลัมน์/ตัวกรอง/รายงานสำเร็จรูปของ Report Builder — ฟังก์ชันบริสุทธิ์ล้วน (ไม่มี React)
 * แยกออกจาก report-builder.tsx เพื่อให้เทสต์ตรงได้โดยไม่ต้องแตะ DOM/state
 */

import { formatCurrency, formatDate } from "@/lib/utils";
import { parseRamGB } from "@/lib/report-fields";
import { ASSET_STATUS_LABEL } from "@/lib/asset-status";

export interface ReportRow {
  assetId: string; deviceName: string; brand: string; series: string; serialNo: string;
  category: string; department: string; site: string; location: string; assignedTo: string;
  status: string; purchasePrice: number | null; vendor: string; warrantyEnd: string; dateAdded: string; remark: string;
  itemType: string; ram: string; cpu: string; vga: string; osLicense: string; edr: string;
  ageYears: number | null; warrantyDays: number | null;
}

export type ColumnKey = keyof ReportRow;

export const COLUMN_DEFS: Record<ColumnKey, string> = {
  assetId: "รหัสทรัพย์สิน", deviceName: "ชื่ออุปกรณ์", brand: "ยี่ห้อ", series: "รุ่น/ซีรีส์", serialNo: "Serial No.",
  category: "ประเภท", itemType: "ชนิด (PC/Notebook)", status: "สถานะ", department: "แผนก", site: "สาขา", location: "สถานที่", assignedTo: "ผู้ครอบครอง",
  purchasePrice: "ราคาซื้อ", vendor: "ผู้ขาย", warrantyEnd: "หมดประกัน", dateAdded: "วันที่รับเข้า",
  ageYears: "อายุ (ปี)", warrantyDays: "เหลือประกัน (วัน)",
  ram: "RAM", cpu: "CPU", vga: "การ์ดจอ", osLicense: "ลิขสิทธิ์ OS", edr: "EDR", remark: "หมายเหตุ",
};

export const COLUMN_GROUPS: { title: string; keys: ColumnKey[] }[] = [
  { title: "ข้อมูลหลัก", keys: ["assetId", "deviceName", "brand", "series", "serialNo", "category", "itemType", "status"] },
  { title: "สังกัด / ที่ตั้ง", keys: ["department", "site", "location", "assignedTo"] },
  { title: "การเงิน / จัดซื้อ", keys: ["purchasePrice", "vendor"] },
  { title: "ประกัน / อายุ", keys: ["warrantyEnd", "warrantyDays", "dateAdded", "ageYears"] },
  { title: "สเปคคอมพิวเตอร์", keys: ["ram", "cpu", "vga", "osLicense", "edr"] },
  { title: "อื่นๆ", keys: ["remark"] },
];

export const DEFAULT_COLUMNS: ColumnKey[] = ["assetId", "deviceName", "category", "department", "assignedTo", "status"];
// ฟิลด์ที่เทียบแบบตัวเลข (gt/lt/eq เป็นตัวเลขจริง)
export const NUMERIC_FIELDS = new Set<ColumnKey>(["purchasePrice", "ageYears", "warrantyDays", "ram"]);
// ฟิลด์ที่ใช้จัดกลุ่มสรุปได้
export const GROUP_FIELDS: ColumnKey[] = ["category", "itemType", "status", "department", "site", "osLicense", "edr"];

export const STATUS_OPTIONS = ["active", "spare", "repair", "retired", "lost", "transferred"];
export const STATUS_LABEL: Record<string, string> = ASSET_STATUS_LABEL;

export type Operator = "eq" | "ne" | "contains" | "gt" | "lt";
export const OPERATORS: { value: Operator; label: string }[] = [
  { value: "eq", label: "เท่ากับ" }, { value: "ne", label: "ไม่เท่ากับ" }, { value: "contains", label: "มีคำว่า" },
  { value: "gt", label: "มากกว่า" }, { value: "lt", label: "น้อยกว่า" },
];

export interface FilterRow { id: number; field: ColumnKey; operator: Operator; value: string; }
export type MatchMode = "all" | "any";
export type ViewMode = "rows" | "summary";
export type Agg = "count" | "sumPrice";
export type Preset = { name: string; columns: ColumnKey[]; filters: Omit<FilterRow, "id">[]; matchMode: MatchMode; view?: ViewMode; groupBy?: ColumnKey; agg?: Agg };
export type PageOpts = { size: "A4" | "A5"; orient: "portrait" | "landscape"; fontPt: number };

/** ค่าตัวเลขของฟิลด์ (สำหรับ filter/aggregate) */
export function numOf(row: ReportRow, field: ColumnKey): number | null {
  if (field === "ram") return parseRamGB(row.ram);
  const v = row[field];
  return typeof v === "number" ? v : v == null || v === "" ? null : Number(v);
}

export function cellValue(row: ReportRow, key: ColumnKey): string {
  const raw = row[key];
  if (key === "purchasePrice") return raw == null ? "" : formatCurrency(raw as number);
  if (key === "warrantyEnd" || key === "dateAdded") return raw ? formatDate(raw as string) : "";
  if (key === "status") return STATUS_LABEL[raw as string] ?? String(raw);
  if (key === "ageYears") return raw == null ? "" : `${raw} ปี`;
  if (key === "warrantyDays") return raw == null ? "" : (raw as number) < 0 ? "หมดแล้ว" : `${raw} วัน`;
  return raw == null ? "" : String(raw);
}

export function testFilter(row: ReportRow, f: FilterRow): boolean {
  if (NUMERIC_FIELDS.has(f.field)) {
    const cell = numOf(row, f.field); const cmp = Number(f.value);
    if (Number.isNaN(cmp)) return true;
    switch (f.operator) {
      case "eq": return cell === cmp; case "ne": return cell !== cmp;
      case "gt": return cell != null && cell > cmp; case "lt": return cell != null && cell < cmp;
      case "contains": return cell != null && String(cell).includes(f.value);
    }
  }
  const cell = String(row[f.field] ?? "").toLowerCase(); const val = f.value.toLowerCase();
  switch (f.operator) {
    case "eq": return cell === val; case "ne": return cell !== val;
    case "contains": return cell.includes(val); case "gt": return cell > val; case "lt": return cell < val;
  }
  return true;
}

const UNSPECIFIED = "— ไม่ระบุ —";

/**
 * ค่ากลุ่ม (สำหรับสรุป/drill-down) แยก "raw" (ใช้เป็นเงื่อนไข eq กลับเข้า testFilter ได้พอดี)
 * ออกจาก "label" (โชว์บนจอ) — RAM ใช้ค่า GB ที่ parse แล้วเป็นทั้งกลุ่มและตัวกรอง กัน "8GB"/"8 GB"
 * ถูกนับแยกกลุ่มโดยไม่ตั้งใจ · สถานะใช้โค้ดดิบเป็นตัวกรอง แต่โชว์เป็นป้ายไทย
 */
export function groupKeyOf(row: ReportRow, field: ColumnKey): { raw: string; label: string } {
  if (field === "ram") {
    const n = numOf(row, "ram");
    return n == null ? { raw: "", label: UNSPECIFIED } : { raw: String(n), label: `${n} GB` };
  }
  const raw = String(row[field] ?? "").trim();
  if (!raw) return { raw: "", label: UNSPECIFIED };
  return { raw, label: field === "status" ? STATUS_LABEL[raw] ?? raw : raw };
}

export type GroupRow = { raw: string; label: string; count: number; sum: number };

/** จัดกลุ่ม + นับ/รวมราคา เรียงตามค่าที่เลือกแสดง (agg) มากไปน้อย */
export function computeSummary(rows: ReportRow[], groupBy: ColumnKey, agg: Agg): GroupRow[] {
  const m = new Map<string, { label: string; count: number; sum: number }>();
  for (const row of rows) {
    const { raw, label } = groupKeyOf(row, groupBy);
    const cur = m.get(raw) ?? { label, count: 0, sum: 0 };
    cur.count += 1; cur.sum += row.purchasePrice ?? 0;
    m.set(raw, cur);
  }
  const arr = [...m.entries()].map(([raw, v]) => ({ raw, label: v.label, count: v.count, sum: v.sum }));
  arr.sort((a, b) => (agg === "sumPrice" ? b.sum - a.sum : b.count - a.count));
  return arr;
}

// ── รายงานสำเร็จรูป (built-in) ──
export const BUILTINS: (Preset & { desc: string })[] = [
  { name: "นับตามประเภท", desc: "จำนวนอุปกรณ์แต่ละประเภท (network/AP/คอม/…)", columns: DEFAULT_COLUMNS, filters: [], matchMode: "all", view: "summary", groupBy: "category", agg: "count" },
  { name: "คอมแยกตาม RAM", desc: "นับเครื่องตามขนาด RAM", columns: ["assetId", "deviceName", "ram", "cpu", "assignedTo"], filters: [{ field: "ram", operator: "gt", value: "0" }], matchMode: "all", view: "summary", groupBy: "ram", agg: "count" },
  { name: "RAM ≤ 8GB (เสนออัปเกรด)", desc: "เครื่องที่ RAM ไม่เกิน 8GB", columns: ["assetId", "deviceName", "ram", "cpu", "department", "assignedTo"], filters: [{ field: "ram", operator: "lt", value: "9" }, { field: "ram", operator: "gt", value: "0" }], matchMode: "all", view: "rows" },
  { name: "อายุเกิน 6 ปี", desc: "อุปกรณ์เก่าควรทดแทน", columns: ["assetId", "deviceName", "category", "ageYears", "dateAdded", "assignedTo"], filters: [{ field: "ageYears", operator: "gt", value: "6" }], matchMode: "all", view: "rows" },
  { name: "ประกันหมดใน 90 วัน", desc: "เตรียมต่อประกัน", columns: ["assetId", "deviceName", "category", "warrantyEnd", "warrantyDays", "assignedTo"], filters: [{ field: "warrantyDays", operator: "lt", value: "90" }, { field: "warrantyDays", operator: "gt", value: "0" }], matchMode: "all", view: "rows" },
  { name: "ยังไม่ติดตั้ง EDR", desc: "ความปลอดภัย endpoint", columns: ["assetId", "deviceName", "edr", "department", "assignedTo"], filters: [{ field: "edr", operator: "eq", value: "ยังไม่ติดตั้ง" }], matchMode: "all", view: "rows" },
  { name: "มูลค่าตามแผนก", desc: "รวมราคาซื้อแยกแผนก", columns: DEFAULT_COLUMNS, filters: [], matchMode: "all", view: "summary", groupBy: "department", agg: "sumPrice" },
  { name: "อุปกรณ์สำรอง (ว่าง)", desc: "ยังไม่ได้จ่ายออก", columns: ["assetId", "deviceName", "category", "status"], filters: [{ field: "status", operator: "eq", value: "spare" }], matchMode: "all", view: "rows" },
];
