/**
 * แปลงสถานะของ `<DataTable>` ไป-กลับกับ query string — pure ไม่มี React/IO
 *
 * ทำไมต้องมี: กรองตารางแล้วกดเข้าไปดูรายการ พอกด Back ตัวกรองหายหมด ต้องกรองใหม่ทุกครั้ง
 * และส่งลิงก์ให้เพื่อนดู "รายการที่กรองไว้" ไม่ได้เลย
 *
 * กติกา: **ค่า default ไม่เขียนลง URL** — ลิงก์เปล่าต้องหมายถึงสถานะตั้งต้นเสมอ
 */

/** ตัวกรองรายคอลัมน์ทั้งหมดยาวเกินนี้ = ทิ้ง (กัน URL ยาวจนเบราว์เซอร์/พร็อกซีตัด) */
export const MAX_FILTER_PARAM = 1500;

export type TableUrlState = {
  search: string;
  statusFilter: string;
  sortKey: string | null;
  sortDir: "asc" | "desc";
  page: number;
  dateFrom: string;
  dateTo: string;
  colFilters: Record<string, string>;
};

/**
 * ตัวกรองรายคอลัมน์ → param เดียว `brand~Dell,dept~IT`
 * แยก param ต่อคอลัมน์จะชนกันข้ามตารางในหน้าเดียวกัน และทำให้ URL บวมเร็วมาก
 * ทั้งคีย์และค่า encode ก่อนเสมอ — ค่าที่มี `~` หรือ `,` จึงไม่ทำให้แกะผิด
 */
export function packColFilters(f: Record<string, string>): string | null {
  const parts = Object.entries(f)
    .filter(([, v]) => v.trim() !== "")
    .map(([k, v]) => `${encodeURIComponent(k)}~${encodeURIComponent(v)}`);
  if (parts.length === 0) return null;
  const joined = parts.join(",");
  return joined.length > MAX_FILTER_PARAM ? null : joined;
}

export function unpackColFilters(v: string): Record<string, string> {
  if (!v) return {};
  const out: Record<string, string> = {};
  for (const part of v.split(",")) {
    const i = part.indexOf("~");
    if (i <= 0) continue;
    try {
      const k = decodeURIComponent(part.slice(0, i));
      const val = decodeURIComponent(part.slice(i + 1));
      if (k && val) out[k] = val;
    } catch {
      // ค่าที่ decode ไม่ได้ (คนแก้ URL มั่ว) — ข้ามไป ไม่ทำให้ทั้งตารางพัง
    }
  }
  return out;
}

const key = (k: string, ns?: string) => (ns ? `${ns}.${k}` : k);

/** คืน patch สำหรับ `useUrlState().set()` — `null` แปลว่าลบ param นั้นทิ้ง */
/** ชิปสถานะที่ตารางเลือกไว้ตอนเปิดหน้า — ไม่ใช่ "all" เสมอไป (ดู defaultStatusFilter ของ DataTable)
 *  ค่านี้ถูกมองว่าเป็น "ไม่ได้กรอง" จึงไม่เขียนลง URL และเป็นค่าที่ parse กลับมาเมื่อ URL ว่าง */
export function serializeTableState(s: TableUrlState, ns?: string, defaultStatus = "all"): Record<string, string | null> {
  return {
    [key("q", ns)]: s.search.trim() || null,
    [key("s", ns)]: s.statusFilter && s.statusFilter !== defaultStatus ? s.statusFilter : null,
    [key("sort", ns)]: s.sortKey ? `${s.sortKey}:${s.sortDir}` : null,
    [key("p", ns)]: s.page > 1 ? String(s.page) : null,
    [key("df", ns)]: s.dateFrom || null,
    [key("dt", ns)]: s.dateTo || null,
    [key("f", ns)]: packColFilters(s.colFilters),
  };
}

export function parseTableState(params: URLSearchParams, ns?: string, defaultStatus = "all"): TableUrlState {
  const raw = params.get(key("sort", ns)) ?? "";
  const [sortKey, dir] = raw.split(":");
  const page = Number(params.get(key("p", ns)));
  return {
    search: params.get(key("q", ns)) ?? "",
    statusFilter: params.get(key("s", ns)) || defaultStatus,
    sortKey: sortKey || null,
    sortDir: dir === "desc" ? "desc" : "asc",
    page: Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1,
    dateFrom: params.get(key("df", ns)) ?? "",
    dateTo: params.get(key("dt", ns)) ?? "",
    colFilters: unpackColFilters(params.get(key("f", ns)) ?? ""),
  };
}

/** ใช้เทียบว่าสถานะบนจอกับใน URL ตรงกันหรือยัง (กันเขียน/อ่านวนกัน) */
export function tableStateSignature(s: TableUrlState, ns?: string, defaultStatus = "all"): string {
  const ser = serializeTableState(s, ns, defaultStatus);
  return Object.entries(ser)
    .filter(([, v]) => v !== null)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
}
