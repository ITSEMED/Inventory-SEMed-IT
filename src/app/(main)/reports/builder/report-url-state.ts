/**
 * สถานะเฉพาะของ Report Builder (คอลัมน์ที่เลือก+ลำดับ, เงื่อนไขขั้นสูง, มุมมอง, กลุ่ม, PDF)
 * ไปกลับกับ query string — pure ไม่มี React ตามแบบ src/lib/utils/table-url-state.ts
 * (ตารางรายการเองใช้ <DataTable urlState tableId="report-builder"> อยู่แล้ว ไม่ต้องทำซ้ำที่นี่)
 *
 * กติกาเดียวกับ table-url-state: ค่า default ไม่เขียนลง URL — ลิงก์เปล่า = สถานะตั้งต้นเสมอ
 */

import { REPORT_FONT_PT_MAX, REPORT_FONT_PT_MIN } from "@/lib/export/report-font";
import {
  COLUMN_DEFS, DEFAULT_COLUMNS, OPERATORS,
  type ColumnKey, type FilterRow, type MatchMode, type ViewMode, type Agg, type PageOpts,
} from "./report-columns";

export type BuilderUrlState = {
  columns: ColumnKey[];
  filters: Omit<FilterRow, "id">[];
  matchMode: MatchMode;
  view: ViewMode;
  groupBy: ColumnKey;
  agg: Agg;
  page: PageOpts;
};

/** fontPt = ขนาดตัวอักษรเนื้อหาในตารางจริง ๆ (pt) ไม่ใช่ตัวคูณ — ดู BASE_FONT_PT ใน report-document.tsx */
export const FONT_PT_MIN = REPORT_FONT_PT_MIN;
export const FONT_PT_MAX = REPORT_FONT_PT_MAX;
export const DEFAULT_PAGE_OPTS: PageOpts = { size: "A4", orient: "landscape", fontPt: 11 };
export const DEFAULT_GROUP_BY: ColumnKey = "category";

export const DEFAULT_BUILDER_STATE: BuilderUrlState = {
  columns: DEFAULT_COLUMNS,
  filters: [],
  matchMode: "all",
  view: "rows",
  groupBy: DEFAULT_GROUP_BY,
  agg: "count",
  page: DEFAULT_PAGE_OPTS,
};

const COLUMN_KEYS = new Set(Object.keys(COLUMN_DEFS));
const OPERATOR_VALUES = new Set(OPERATORS.map((o) => o.value));

function isColumnKey(v: string): v is ColumnKey {
  return COLUMN_KEYS.has(v);
}

function packFilters(filters: Omit<FilterRow, "id">[]): string | null {
  if (filters.length === 0) return null;
  return filters.map((f) => `${f.field}:${f.operator}:${encodeURIComponent(f.value)}`).join("|");
}

function unpackFilters(raw: string): Omit<FilterRow, "id">[] {
  if (!raw) return [];
  const out: Omit<FilterRow, "id">[] = [];
  for (const part of raw.split("|")) {
    const [field, operator, value] = part.split(":");
    if (!field || !isColumnKey(field)) continue;
    if (!operator || !OPERATOR_VALUES.has(operator as FilterRow["operator"])) continue;
    try {
      out.push({ field, operator: operator as FilterRow["operator"], value: decodeURIComponent(value ?? "") });
    } catch {
      // ค่าที่ decode ไม่ได้ (แก้ URL มั่ว) — ข้ามแถวนี้ ไม่ทำให้ทั้งหน้าพัง
    }
  }
  return out;
}

function packPage(p: PageOpts): string | null {
  if (p.size === DEFAULT_PAGE_OPTS.size && p.orient === DEFAULT_PAGE_OPTS.orient && p.fontPt === DEFAULT_PAGE_OPTS.fontPt) return null;
  return `${p.size}:${p.orient}:${p.fontPt}`;
}

function unpackPage(raw: string): PageOpts {
  const [size, orient, fontPtRaw] = raw.split(":");
  const fontPt = Number(fontPtRaw);
  return {
    size: size === "A5" ? "A5" : "A4",
    orient: orient === "portrait" ? "portrait" : "landscape",
    fontPt: Number.isFinite(fontPt) ? Math.min(FONT_PT_MAX, Math.max(FONT_PT_MIN, Math.round(fontPt))) : DEFAULT_PAGE_OPTS.fontPt,
  };
}

export function serializeBuilderState(s: BuilderUrlState): Record<string, string | null> {
  const colsJoined = s.columns.join(",");
  return {
    cols: colsJoined !== DEFAULT_COLUMNS.join(",") ? colsJoined : null,
    adv: packFilters(s.filters),
    am: s.filters.length > 1 && s.matchMode !== "all" ? s.matchMode : null,
    view: s.view !== "rows" ? s.view : null,
    gb: s.view === "summary" && s.groupBy !== DEFAULT_GROUP_BY ? s.groupBy : null,
    agg: s.view === "summary" && s.agg !== "count" ? s.agg : null,
    pg: packPage(s.page),
  };
}

export function parseBuilderState(params: URLSearchParams): BuilderUrlState {
  const colsRaw = params.get("cols");
  const columns = colsRaw ? colsRaw.split(",").filter(isColumnKey) : DEFAULT_COLUMNS;
  const gbRaw = params.get("gb");
  const aggRaw = params.get("agg");
  const pgRaw = params.get("pg");
  return {
    columns: columns.length > 0 ? columns : DEFAULT_COLUMNS,
    filters: unpackFilters(params.get("adv") ?? ""),
    matchMode: params.get("am") === "any" ? "any" : "all",
    view: params.get("view") === "summary" ? "summary" : "rows",
    groupBy: gbRaw && isColumnKey(gbRaw) ? gbRaw : DEFAULT_GROUP_BY,
    agg: aggRaw === "sumPrice" ? "sumPrice" : "count",
    page: pgRaw ? unpackPage(pgRaw) : DEFAULT_PAGE_OPTS,
  };
}

/** เทียบว่าสถานะบนจอกับใน URL ตรงกันหรือยัง (กันเขียน/อ่านวนกัน) — ใช้แพทเทิร์นเดียวกับ tableStateSignature */
export function builderStateSignature(s: BuilderUrlState): string {
  const ser = serializeBuilderState(s);
  return Object.entries(ser)
    .filter(([, v]) => v !== null)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
}
