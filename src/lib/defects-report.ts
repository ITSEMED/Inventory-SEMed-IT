/**
 * ตรรกะของหน้า /defects (อุปกรณ์ชำรุด / สูญหาย) — สรุปตัวเลข กรอง ค้นหา จัดกลุ่ม แบ่งหน้า
 * หน้าจอ (components/defects/defects-view.tsx) และ PDF (app/(main)/defects/page.tsx) เรียกชุดเดียวกัน ห้ามนับซ้ำเองในหน้าจอ
 * ไฟล์นี้ไม่แตะ Date เลย — วันที่ทุกค่า server จัดรูปตามเวลาไทยมาแล้ว (Vercel เป็น UTC)
 */

export type DefectKind = "retire" | "lost";

export type DefectRow = {
  id: number;
  assetId: string;
  assetLabel: string;
  category: string;
  kind: DefectKind;
  /** yyyy-mm-dd ของวันที่ชำรุด/สูญหาย — ใช้จัดกลุ่มตามวันและเป็นค่าเริ่มต้นของฟอร์มแก้ไข */
  dayKey: string;
  /** "1 ก.ย. 2569" — หัวกลุ่มตามวัน */
  dayLabel: string;
  /** "1 ก.ย. 69" — คอลัมน์วันที่ */
  dateLabel: string;
  /** ปี ค.ศ. × 12 + เดือน (0–11) */
  monthIndex: number;
  department: string | null;
  employee: string | null;
  location: string | null;
  notes: string | null;
  recordedBy: string | null;
  recordedLabel: string;
};

export const DEFECT_KINDS: DefectKind[] = ["retire", "lost"];
export const DEFECT_KIND_LABEL: Record<DefectKind, string> = { retire: "ชำรุด", lost: "สูญหาย" };

const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
export const defectMonthShort = (index: number) => TH_MONTHS[index % 12];
export const defectMonthYear = (index: number) => Math.floor(index / 12) + 543;
export const defectMonthLabel = (index: number) => `${defectMonthShort(index)} ${defectMonthYear(index)}`;

export type DefectSummary = {
  n: number;
  kinds: Record<DefectKind, number>;
  /** เรียงมาก→น้อย (เท่ากันเรียงตามชื่อ) ตัวแรกคือ "ประเภทที่พบมากสุด" */
  categories: { name: string; n: number }[];
};

export function summarizeDefects(rows: DefectRow[]): DefectSummary {
  const kinds: Record<DefectKind, number> = { retire: 0, lost: 0 };
  const cats = new Map<string, number>();
  for (const r of rows) {
    kinds[r.kind]++;
    cats.set(r.category, (cats.get(r.category) ?? 0) + 1);
  }
  const categories = Array.from(cats.entries())
    .map(([name, n]) => ({ name, n }))
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, "th"));
  return { n: rows.length, kinds, categories };
}

export type DefectMonth = { index: number; retire: number; lost: number };

/**
 * จำนวนรายเดือน เรียงเก่า→ใหม่ — ช่วงไม่เกิน 12 เดือนคืนทุกเดือนในช่วง (เดือนที่ไม่มีรายการเป็น 0)
 * ช่วงยาวกว่านั้นคืนเฉพาะเดือนที่มีรายการ (กราฟ 12 แท่งคือเท่าที่อ่านออกบนจอ)
 */
export function defectMonths(rows: DefectRow[], fromIndex: number, toIndex: number): DefectMonth[] {
  const map = new Map<number, DefectMonth>();
  for (const r of rows) {
    const m = map.get(r.monthIndex) ?? { index: r.monthIndex, retire: 0, lost: 0 };
    m[r.kind]++;
    map.set(r.monthIndex, m);
  }
  if (toIndex - fromIndex + 1 > 12) return Array.from(map.values()).sort((a, b) => a.index - b.index);
  const out: DefectMonth[] = [];
  for (let i = fromIndex; i <= toIndex; i++) out.push(map.get(i) ?? { index: i, retire: 0, lost: 0 });
  return out;
}

export type DefectFocus =
  | { by: "kind"; kind: DefectKind }
  | { by: "category"; name: string }
  | { by: "month"; index: number };

export function matchesDefectFocus(r: DefectRow, f: DefectFocus | null): boolean {
  if (!f) return true;
  if (f.by === "kind") return r.kind === f.kind;
  if (f.by === "category") return r.category === f.name;
  return r.monthIndex === f.index;
}

export function defectFocusLabel(f: DefectFocus): string {
  if (f.by === "kind") return DEFECT_KIND_LABEL[f.kind];
  if (f.by === "category") return f.name;
  return defectMonthLabel(f.index);
}

export const sameDefectFocus = (a: DefectFocus | null, b: DefectFocus | null) => JSON.stringify(a) === JSON.stringify(b);

/** ค้นหาแบบไม่สนตัวพิมพ์: รหัส ชื่อ/ยี่ห้อ ประเภท แผนกเดิม ผู้ใช้เดิม ที่ตั้งเดิม สาเหตุ */
export function matchesDefectQuery(r: DefectRow, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [r.assetId, r.assetLabel, r.category, r.department, r.employee, r.location, r.notes].some((v) => v?.toLowerCase().includes(q));
}

export type DefectGroupBy = "date" | "category" | "department";
export const NO_DEPARTMENT = "ไม่ระบุแผนก";

const groupKey = (r: DefectRow, by: DefectGroupBy) => (by === "date" ? r.dayKey : by === "category" ? r.category : (r.department ?? NO_DEPARTMENT));
const groupLabel = (r: DefectRow, by: DefectGroupBy) => (by === "date" ? r.dayLabel : groupKey(r, by));

export type DefectGroup = { key: string; label: string; total: number; rows: DefectRow[] };

/**
 * เรียงรายการสำหรับมุมมองที่เลือก — ตามวัน: ใหม่→เก่า · ตามประเภท/แผนก: กลุ่มที่มีมากขึ้นก่อน ในกลุ่มเรียงใหม่→เก่า
 * ต้องเรียงทั้งชุดก่อนแบ่งหน้า กลุ่มเดียวกันจึงอยู่ติดกันแม้ข้ามหน้า
 */
export function orderDefects(rows: DefectRow[], by: DefectGroupBy): DefectRow[] {
  const byDate = (a: DefectRow, b: DefectRow) => b.dayKey.localeCompare(a.dayKey) || b.id - a.id;
  if (by === "date") return [...rows].sort(byDate);
  const size = new Map<string, number>();
  for (const r of rows) size.set(groupKey(r, by), (size.get(groupKey(r, by)) ?? 0) + 1);
  return [...rows].sort((a, b) => {
    const ka = groupKey(a, by), kb = groupKey(b, by);
    if (ka !== kb) return (size.get(kb) ?? 0) - (size.get(ka) ?? 0) || ka.localeCompare(kb, "th");
    return byDate(a, b);
  });
}

/**
 * จัดแถวของหน้าปัจจุบันเป็นกลุ่ม (แถวที่ติดกันและคีย์เดียวกัน) — `total` คือจำนวนของกลุ่มนั้นในรายการทั้งหมดที่กรองแล้ว
 * ไม่ใช่เฉพาะที่เห็นในหน้านี้ หัวกลุ่มจึงบอกยอดจริงแม้กลุ่มถูกตัดข้ามหน้า
 */
export function groupDefects(pageRows: DefectRow[], allRows: DefectRow[], by: DefectGroupBy): DefectGroup[] {
  const totals = new Map<string, number>();
  for (const r of allRows) totals.set(groupKey(r, by), (totals.get(groupKey(r, by)) ?? 0) + 1);
  const groups: DefectGroup[] = [];
  for (const r of pageRows) {
    const key = groupKey(r, by);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.rows.push(r);
    else groups.push({ key, label: groupLabel(r, by), total: totals.get(key) ?? 0, rows: [r] });
  }
  return groups;
}

export const DEFECT_PAGE_SIZES = [25, 50, 100] as const;

export type DefectPage = { page: number; pages: number; from: number; to: number; rows: DefectRow[] };

/** แบ่งหน้า — เลขหน้าที่เกินช่วง (เช่นหลังกรองแล้วรายการลดลง) ถูกดึงกลับมาอยู่ในช่วงเสมอ */
export function paginateDefects(rows: DefectRow[], page: number, size: number): DefectPage {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  const start = (current - 1) * size;
  const slice = rows.slice(start, start + size);
  return { page: current, pages, from: slice.length ? start + 1 : 0, to: start + slice.length, rows: slice };
}
