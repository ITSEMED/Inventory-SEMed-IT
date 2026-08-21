/**
 * แปลง + ตรวจแถวจากไฟล์ Excel ก่อนนำเข้าเป็นกิจกรรมของโครงการ — pure ไม่มี Prisma/IO
 *
 * หลักการ: **ไม่นำเข้าเงียบ ๆ** ทุกแถวต้องผ่านตรงนี้ก่อน แล้วเอาผลไปโชว์เป็นตารางพรีวิวให้คนกดยืนยัน
 * แถวที่มีปัญหาจะติด `error` ไว้กับตัวมันเอง (ไม่ทิ้งทั้งไฟล์) เพื่อให้แก้เฉพาะแถวที่ผิดแล้วนำเข้าใหม่ได้
 *
 * ⚠️ วันที่จาก Excel มาได้ 3 แบบไม่เหมือนกันเลย: Date object, ตัวเลข serial ของ Excel, หรือสตริง
 * ต้องรองรับทั้งสามแบบ ไม่งั้นไฟล์ที่คนกรอกวันที่คนละสไตล์จะพังคนละที
 */

export type RawRow = Record<string, unknown>;

export type ParsedRow = {
  rowNo: number;
  projectName: string;
  projectId: number | null;
  name: string;
  detail: string | null;
  picEmail: string | null;
  startDate: string | null;
  targetDate: string | null;
  error: string | null;
};

/** ชื่อหัวคอลัมน์ที่ยอมรับ — คนกรอกไฟล์เองมักเขียนไม่เหมือนกันเป๊ะ */
const ALIASES: Record<keyof Omit<ParsedRow, "rowNo" | "projectId" | "error">, string[]> = {
  projectName: ["โครงการ", "ชื่อโครงการ", "project", "project name"],
  name: ["กิจกรรม", "ชื่อกิจกรรม", "activity", "activities", "task"],
  detail: ["รายละเอียด", "detail", "description", "หมายเหตุ"],
  picEmail: ["ผู้รับผิดชอบ", "pic", "p.i.c", "อีเมล", "email"],
  startDate: ["วันเริ่ม", "เริ่ม", "start", "start date"],
  targetDate: ["วันเป้าหมาย", "เป้าหมาย", "สิ้นสุด", "target", "target date", "end date"],
};

function pick(row: RawRow, field: keyof typeof ALIASES): unknown {
  const wanted = ALIASES[field];
  for (const key of Object.keys(row)) {
    const norm = key.trim().toLowerCase();
    if (wanted.some((a) => a.toLowerCase() === norm)) return row[key];
  }
  return undefined;
}

function str(v: unknown): string {
  if (v == null) return "";
  return String(v).trim();
}

/**
 * Excel เก็บวันที่เป็นจำนวนวันนับจาก 1899-12-30 (ระบบ 1900 พร้อมบั๊กปีอธิกสุรทินของ Lotus ที่ Excel
 * สืบทอดมา — จึงเป็น 12-30 ไม่ใช่ 12-31) แปลงด้วย UTC ล้วนเพื่อไม่ให้เพี้ยนตามโซนเวลาเครื่องผู้ใช้
 */
function fromExcelSerial(n: number): string | null {
  if (!Number.isFinite(n) || n <= 0) return null;
  const ms = Math.round(n) * 86400000 + Date.UTC(1899, 11, 30);
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

const ISO = /^(\d{4})-(\d{1,2})-(\d{1,2})/;
const DMY = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/;

/** คืน `YYYY-MM-DD` หรือ null ถ้าตีความไม่ได้ — รองรับ Date / serial / ISO / d-m-Y (รวม พ.ศ.) */
export function normalizeExcelDate(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return null;
    return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  }
  if (typeof v === "number") return fromExcelSerial(v);

  const s = String(v).trim();
  const iso = ISO.exec(s);
  if (iso) return `${beToCeYear(Number(iso[1]))}-${pad(Number(iso[2]))}-${pad(Number(iso[3]))}`;
  const dmy = DMY.exec(s);
  if (dmy) return `${beToCeYear(Number(dmy[3]))}-${pad(Number(dmy[2]))}-${pad(Number(dmy[1]))}`;
  return null;
}

/** ปีที่ ≥ 2400 ถือว่าเป็น พ.ศ. — คนกรอกไฟล์ไทยพิมพ์ 2569 กันเป็นปกติ (กฎเดียวกับ parseDateInput ใน utils.ts) */
function beToCeYear(y: number): number {
  return y >= 2400 ? y - 543 : y;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** ความยาวสูงสุดตาม schema (budget_project_activities) — ต้องตรงกับ @db.VarChar ใน prisma/schema.prisma */
export const MAX_ACTIVITY_NAME = 200;
export const MAX_PIC_EMAIL = 120;

export function parseImportRows(
  raw: RawRow[],
  knownProjects: { id: number; name: string }[],
  /** กิจกรรมที่มีอยู่แล้วในระบบ — ใช้กันนำเข้าซ้ำเมื่ออัปโหลดไฟล์เดิมรอบสอง */
  existing: { projectId: number; name: string }[] = [],
): ParsedRow[] {
  const byName = new Map(knownProjects.map((p) => [p.name.trim().toLowerCase(), p.id]));
  const existingKeys = new Set(existing.map((e) => `${e.projectId}::${e.name.trim().toLowerCase()}`));
  // กันซ้ำ "ภายในไฟล์เดียวกัน" ด้วย — ไฟล์ที่คนก็อปแถวมาวางเองก็มีสิทธิ์มีชื่อซ้ำ
  const seenInFile = new Set<string>();

  return raw.map((r, i) => {
    const projectName = str(pick(r, "projectName"));
    const name = str(pick(r, "name"));
    const picEmail = str(pick(r, "picEmail"));
    const startDate = normalizeExcelDate(pick(r, "startDate"));
    const targetDate = normalizeExcelDate(pick(r, "targetDate"));
    const projectId = byName.get(projectName.toLowerCase()) ?? null;
    const key = projectId != null ? `${projectId}::${name.toLowerCase()}` : null;

    let error: string | null = null;
    if (!projectName) error = "ไม่ได้ระบุชื่อโครงการ";
    else if (projectId == null) error = `ไม่พบโครงการ “${projectName}” ในปีงบนี้ — สร้างโครงการก่อนแล้วนำเข้าใหม่`;
    else if (!name) error = "ไม่ได้ระบุชื่อกิจกรรม";
    // ตรวจความยาวก่อนถึง DB — ไม่งั้น createMany ทั้งชุดจะ throw แล้วไม่มีแถวไหนเข้าเลยสักแถว
    // ซึ่งขัดกับสัญญาของหน้านี้เองที่บอกว่า "ข้ามแถวที่มีปัญหา ไม่ล้มทั้งไฟล์"
    else if (name.length > MAX_ACTIVITY_NAME) error = `ชื่อกิจกรรมยาวเกิน ${MAX_ACTIVITY_NAME} ตัวอักษร (${name.length})`;
    else if (picEmail.length > MAX_PIC_EMAIL) error = `อีเมลผู้รับผิดชอบยาวเกิน ${MAX_PIC_EMAIL} ตัวอักษร`;
    else if (!startDate) error = "วันเริ่มไม่ถูกต้อง";
    else if (!targetDate) error = "วันเป้าหมายไม่ถูกต้อง";
    else if (targetDate < startDate) error = "วันเป้าหมายมาก่อนวันเริ่ม";
    else if (key && existingKeys.has(key)) error = `มีกิจกรรมชื่อนี้ในโครงการอยู่แล้ว — ข้ามเพื่อกันนำเข้าซ้ำ`;
    else if (key && seenInFile.has(key)) error = "ชื่อกิจกรรมซ้ำกับแถวก่อนหน้าในไฟล์เดียวกัน";

    if (!error && key) seenInFile.add(key);

    return {
      rowNo: i + 2, // +2 เพราะแถว 1 คือหัวตาราง และคนนับแถวใน Excel เริ่มที่ 1
      projectName, projectId, name,
      detail: str(pick(r, "detail")) || null,
      picEmail: picEmail || null,
      startDate, targetDate, error,
    };
  });
}

export function importSummary(rows: ParsedRow[]): { total: number; ok: number; failed: number } {
  const failed = rows.filter((r) => r.error).length;
  return { total: rows.length, ok: rows.length - failed, failed };
}
