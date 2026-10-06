import type { RepairType } from "@prisma/client";
import { REPAIR_TYPE_LABEL_SHORT } from "@/lib/repair-type";
import { REPAIR_STATUS_LABEL, isOpenRepairStatus } from "@/lib/repair-status";

/**
 * ตรรกะของหน้า /repairs/history (ประวัติซ่อม / เคลม) — กรอง นับจำนวนต่อตัวกรอง และจัดกลุ่ม
 * แยกจากหน้าจอ (components/repairs/repair-history-view.tsx) เพื่อเทสต์ได้โดยไม่ต้องเรนเดอร์
 *
 * วันที่ทุกค่าถูกแปลงเป็นปฏิทินไทยฝั่ง server มาแล้ว (`day`, `ym` จาก thaiDayParts) —
 * ที่นี่เทียบเป็นข้อความ/ตัวเลขอย่างเดียว ไม่สร้าง Date ใหม่ (Vercel เป็น UTC)
 */

export type RepairHistoryKind = RepairType | "visit";

export type RepairHistoryRow = {
  key: string;
  no: string;
  href: string;
  /** เวลาที่เปิดใบ (ms) — ใช้เรียงและคิด "90 วันล่าสุด" */
  dateMs: number;
  /** วันที่เปิดใบตามปฏิทินไทย "YYYY-MM-DD" */
  day: string;
  /** ปี×12+เดือน(0-11) ตามปฏิทินไทย */
  ym: number;
  assetId: string;
  assetLabel: string;
  assignedUser: string | null;
  /** ชนิดงาน — RepairType (ภายใน/ส่งซ่อมนอก/เคลม) หรือ "visit" (ช่างเข้าหน้างาน) */
  kind: RepairHistoryKind;
  detail: string | null;
  vendorName: string | null;
  cost: number | null;
  /** RepairStatus ของใบซ่อม หรือ MaintenanceStatus ของใบช่างเข้าหน้างาน */
  status: string;
  outcomeLabel: string | null;
  isComponent: boolean;
  createdByName: string | null;
};

export const REPAIR_HISTORY_KINDS: RepairHistoryKind[] = ["internal", "repair", "claim", "visit"];
export const REPAIR_HISTORY_KIND_LABEL: Record<RepairHistoryKind, string> = { ...REPAIR_TYPE_LABEL_SHORT, visit: "ช่างเข้าหน้างาน" };
// แถวผสม RepairStatus กับ MaintenanceStatus ในคอลัมน์เดียว — ยึดป้ายกลาง แล้วเติม "completed" ของใบช่างเข้าหน้างาน
const STATUS_LABEL: Record<string, string> = { ...REPAIR_STATUS_LABEL, completed: "เสร็จสิ้น" };
export const repairHistoryStatusLabel = (status: string) => STATUS_LABEL[status] ?? status;
export const isOpenHistoryRow = (r: RepairHistoryRow) => isOpenRepairStatus(r.status);

export type HistoryRange = "all" | "month" | "prev" | "90" | "custom";
export type HistoryFilter = {
  q: string;
  range: HistoryRange;
  /** กดแท่งเดือนในการ์ด — มีค่าแล้วใช้แทน range */
  month: number | null;
  from: string;
  to: string;
  status: "active" | "done" | null;
  kind: RepairHistoryKind | null;
  /** ชื่อร้าน · "" = ไม่ระบุร้าน · null = ไม่กรอง */
  vendor: string | null;
  assetId: string | null;
};
export const EMPTY_HISTORY_FILTER: HistoryFilter = { q: "", range: "all", month: null, from: "", to: "", status: null, kind: null, vendor: null, assetId: null };

export type HistoryFacet = "date" | "status" | "kind" | "vendor" | "asset" | "q";
type Now = { ym: number; ms: number };

const TESTS: Record<HistoryFacet, (r: RepairHistoryRow, f: HistoryFilter, now: Now) => boolean> = {
  date: (r, f, now) => {
    if (f.month != null) return r.ym === f.month;
    if (f.range === "month") return r.ym === now.ym;
    if (f.range === "prev") return r.ym === now.ym - 1;
    if (f.range === "90") return now.ms - r.dateMs <= 90 * 86_400_000;
    if (f.range === "custom") return (!f.from || r.day >= f.from) && (!f.to || r.day <= f.to);
    return true;
  },
  status: (r, f) => f.status == null || (f.status === "active") === isOpenHistoryRow(r),
  kind: (r, f) => f.kind == null || r.kind === f.kind,
  vendor: (r, f) => f.vendor == null || (r.vendorName ?? "") === f.vendor,
  asset: (r, f) => f.assetId == null || r.assetId === f.assetId,
  q: (r, f) => {
    const term = f.q.trim().toLowerCase();
    if (!term) return true;
    return [r.no, r.assetId, r.assetLabel, r.assignedUser, r.detail, r.vendorName, r.createdByName, REPAIR_HISTORY_KIND_LABEL[r.kind]]
      .filter(Boolean).join(" ").toLowerCase().includes(term);
  },
};
const FACETS = Object.keys(TESTS) as HistoryFacet[];

/**
 * แถวที่ผ่านตัวกรองทั้งหมด — ส่ง `skip` เพื่อข้ามตัวกรองหมวดหนึ่ง
 * (จำนวนที่โชว์ข้างตัวเลือกของหมวดไหน ต้องนับโดยไม่ใช้ตัวกรองของหมวดนั้นเอง ไม่งั้นตัวเลือกอื่นจะเป็น 0 เสมอ)
 */
export function filterHistory(rows: RepairHistoryRow[], f: HistoryFilter, now: Now, skip?: HistoryFacet): RepairHistoryRow[] {
  return rows.filter((r) => FACETS.every((k) => k === skip || TESTS[k](r, f, now)));
}

export const sumCost = (rows: RepairHistoryRow[]) => rows.reduce((s, r) => s + (r.cost ?? 0), 0);

export type HistoryGroupBy = "month" | "asset" | "vendor";
export type HistoryGroupOrder = "recent" | "cost" | "count";
export type HistoryGroup = { key: string; rows: RepairHistoryRow[]; cost: number; lastMs: number; openCount: number };

/** จัดกลุ่มรายการ — แถวในกลุ่มเรียงใหม่ไปเก่าเสมอ · กลุ่มเรียงตาม `order` (เสมอกันให้กลุ่มที่มีงานล่าสุดขึ้นก่อน) */
export function groupHistory(rows: RepairHistoryRow[], by: HistoryGroupBy, order: HistoryGroupOrder): HistoryGroup[] {
  const map = new Map<string, RepairHistoryRow[]>();
  for (const r of rows) {
    const key = by === "month" ? String(r.ym) : by === "asset" ? r.assetId : r.vendorName ?? "";
    const list = map.get(key);
    if (list) list.push(r);
    else map.set(key, [r]);
  }
  const groups = [...map.entries()].map(([key, list]): HistoryGroup => ({
    key,
    rows: [...list].sort((a, b) => b.dateMs - a.dateMs || (a.no < b.no ? 1 : -1)),
    cost: sumCost(list),
    lastMs: Math.max(...list.map((r) => r.dateMs)),
    openCount: list.filter(isOpenHistoryRow).length,
  }));
  return groups.sort((a, b) =>
    (order === "cost" ? b.cost - a.cost : order === "count" ? b.rows.length - a.rows.length : 0) || b.lastMs - a.lastMs || (a.key < b.key ? -1 : 1));
}

/** ตัวเลือกร้านของรางตัวกรอง — เรียงตามจำนวนงาน "ไม่ระบุร้าน" ("") อยู่ท้ายเสมอ */
export function vendorFacet(rows: RepairHistoryRow[], limit = 6): { key: string; count: number }[] {
  const n = new Map<string, number>();
  for (const r of rows) n.set(r.vendorName ?? "", (n.get(r.vendorName ?? "") ?? 0) + 1);
  return [...n.entries()].map(([key, count]) => ({ key, count }))
    .sort((a, b) => Number(a.key === "") - Number(b.key === "") || b.count - a.count || (a.key < b.key ? -1 : 1))
    .slice(0, limit);
}

/** เครื่องที่มีงานตั้งแต่ 2 ครั้ง — `keep` คือเครื่องที่กำลังถูกเลือกอยู่ (ต้องยังอยู่ในรายการแม้เหลืองานเดียว เพื่อให้กดออกได้) */
export function repeatAssetFacet(rows: RepairHistoryRow[], keep: string | null, limit = 5): { assetId: string; label: string; count: number }[] {
  const n = new Map<string, { assetId: string; label: string; count: number }>();
  for (const r of rows) {
    const cur = n.get(r.assetId);
    if (cur) cur.count++;
    else n.set(r.assetId, { assetId: r.assetId, label: r.assetLabel, count: 1 });
  }
  return [...n.values()].filter((x) => x.count > 1 || x.assetId === keep)
    .sort((a, b) => b.count - a.count || (a.assetId < b.assetId ? -1 : 1))
    .slice(0, limit);
}
