/**
 * ตรรกะการแสดงผลของหน้าพิมพ์สติ๊กเกอร์ QR ของ PM (/pm/labels) — ไม่แตะ Prisma/React · เทสต์ที่ pm-labels-view.pure.test.ts
 *
 * งานของหน้านี้คือพิมพ์สติ๊กเกอร์เป็นชุดแล้วเดินไปติดที่เครื่อง (ติดครั้งเดียวตลอดอายุเครื่อง) จึงตอบ 3 เรื่อง:
 * ยังเหลือเครื่องไหนที่ไม่มีสติ๊กเกอร์ อยู่กลุ่มไหน (groupLabelRows) · รอบนี้จะพิมพ์กี่ดวง ใช้ม้วนกี่แถว (rollOf) ·
 * ติ๊กทั้งกลุ่มแล้วได้เครื่องไหน (groupTargets — เฉพาะเครื่องที่ยังไม่เคยพิมพ์ ถ้ากลุ่มนั้นยังมี)
 * หน้าจอ (components/pm/pm-labels-nx.tsx) ห้ามนับ/จัดกลุ่มเอง ให้เรียกจากที่นี่
 *
 * "เคยพิมพ์แล้ว" = เครื่องมี pmPublicToken (รหัสของ QR ออกตอนกดพิมพ์หรือเปิดหน้าตัวอย่างครั้งแรก)
 * ระบบไม่ได้เก็บว่าพิมพ์จริงหรือติดแล้วหรือยัง
 */

export type LabelRow = {
  id: number;
  assetId: string;
  /** ชื่อเครื่อง — ว่างได้ (อุปกรณ์ติดผนังหลายตัวไม่มีชื่อ มีแต่ที่ตั้ง) */
  name: string;
  location: string;
  category: string;
  department: string;
  /** pmPublicToken ที่มีอยู่แล้ว — null = ยังไม่เคยพิมพ์ */
  token: string | null;
};

export type LabelGroupBy = "dept" | "cat" | "loc";
export const LABEL_GROUP_BY: { key: LabelGroupBy; label: string }[] = [
  { key: "dept", label: "แผนก" },
  { key: "cat", label: "หมวด" },
  { key: "loc", label: "ที่ตั้ง" },
];

export function groupKeyOf(r: Pick<LabelRow, "department" | "category" | "location">, by: LabelGroupBy): string {
  if (by === "dept") return r.department.trim() || "ไม่ระบุแผนก";
  if (by === "cat") return r.category;
  return r.location.trim() || "ไม่ระบุที่ตั้ง";
}

export type LabelFilter = "todo" | "done" | "all";
export const LABEL_FILTERS: { key: LabelFilter; label: string }[] = [
  { key: "todo", label: "ยังไม่เคยพิมพ์" },
  { key: "done", label: "เคยพิมพ์แล้ว" },
  { key: "all", label: "ทั้งหมด" },
];
export const matchLabelFilter = (r: Pick<LabelRow, "token">, f: LabelFilter) => (f === "all" ? true : f === "done" ? r.token != null : r.token == null);

export function matchLabelSearch(r: LabelRow, query: string): boolean {
  const q = query.trim().toLowerCase();
  return !q || `${r.assetId} ${r.name} ${r.location} ${r.department} ${r.category}`.toLowerCase().includes(q);
}

export type LabelGroup = {
  key: string;
  /** แถวของกลุ่มที่ผ่านตัวกรอง/คำค้น เรียงตามรหัสอุปกรณ์ */
  rows: LabelRow[];
  /** ทั้งกลุ่ม ไม่ขึ้นกับตัวกรอง — ใช้กับ "ยังไม่พิมพ์ n จาก m" */
  total: number;
  done: number;
};

/** จัดกลุ่มแถวที่ผ่านตัวกรอง · กลุ่มที่มีแถวมากขึ้นก่อน เสมอกันเรียงตามชื่อ · `all` ใช้นับยอดทั้งกลุ่ม */
export function groupLabelRows(all: LabelRow[], shown: LabelRow[], by: LabelGroupBy): LabelGroup[] {
  const totals = new Map<string, { total: number; done: number }>();
  for (const r of all) {
    const k = groupKeyOf(r, by);
    const t = totals.get(k) ?? { total: 0, done: 0 };
    t.total++;
    if (r.token != null) t.done++;
    totals.set(k, t);
  }
  const map = new Map<string, LabelRow[]>();
  for (const r of shown) {
    const k = groupKeyOf(r, by);
    const list = map.get(k);
    if (list) list.push(r);
    else map.set(k, [r]);
  }
  return [...map.entries()]
    .map(([key, rows]) => ({ key, rows, total: totals.get(key)?.total ?? rows.length, done: totals.get(key)?.done ?? 0 }))
    .sort((a, b) => b.rows.length - a.rows.length || a.key.localeCompare(b.key, "th"));
}

/** เครื่องที่การติ๊กหัวกลุ่มจะเลือก: เฉพาะที่ยังไม่เคยพิมพ์ ถ้ากลุ่ม (ตามที่กรองอยู่) ยังมี ไม่งั้นทั้งกลุ่ม (กรณีพิมพ์ซ้ำ) */
export function groupTargets(rows: LabelRow[]): { targets: LabelRow[]; onlyTodo: boolean } {
  const todo = rows.filter((r) => r.token == null);
  return todo.length ? { targets: todo, onlyTodo: true } : { targets: rows, onlyTodo: false };
}

export type CheckState = "true" | "false" | "mixed";
export function groupCheckState(targets: LabelRow[], selected: ReadonlySet<number>): { state: CheckState; picked: number } {
  const picked = targets.filter((r) => selected.has(r.id)).length;
  return { state: picked === 0 ? "false" : picked === targets.length ? "true" : "mixed", picked };
}

/**
 * บรรทัดใต้รหัสอุปกรณ์บนดวงสติ๊กเกอร์: ชื่อเครื่อง → ไม่มีชื่อใช้ที่ตั้ง → ไม่มีที่ตั้งใช้หมวด
 * (เดิมเครื่องที่ไม่มีชื่อพิมพ์รหัสซ้ำสองบรรทัด — ผู้ใช้สั่งแก้ 2569-10-07) ใช้ทั้งภาพตัวอย่างบนจอและ PDF
 */
export function labelSecondLine(r: Pick<LabelRow, "name" | "location" | "category">): string {
  return r.name.trim() || r.location.trim() || r.category;
}

/** ม้วนจริง 80×30 มม. แบ่ง 2 ดวงต่อแถว (pm-label-pdf.tsx) — จำนวนคี่ = แถวสุดท้ายเหลือว่าง 1 ช่อง */
export function rollOf(count: number): { rows: number; blank: number } {
  return { rows: Math.ceil(count / 2), blank: count % 2 };
}

/** สัดส่วนของชุดที่เลือก แยกตามกลุ่มที่กำลังดู มาก→น้อย */
export function selectionMix(rows: LabelRow[], by: LabelGroupBy): { key: string; n: number }[] {
  const m = new Map<string, number>();
  for (const r of rows) m.set(groupKeyOf(r, by), (m.get(groupKeyOf(r, by)) ?? 0) + 1);
  return [...m.entries()].map(([key, n]) => ({ key, n })).sort((a, b) => b.n - a.n || a.key.localeCompare(b.key, "th"));
}
