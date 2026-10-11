/**
 * ตรรกะล้วนของหน้า /network/floorplan (แบบ B) — แหล่งเดียวของ: ลำดับชนิดอุปกรณ์ ความครอบคลุม หมุดซ้ำ
 * ชั้นที่ทะเบียนระบุ และตำแหน่งอาคารบนพื้นแคมปัส · หน้าจอ (components/network/nx-floorplan.tsx) ห้ามคิดซ้ำเอง
 */

/** หมวดที่ปักหมุดได้ เรียงตามที่แสดงในแถบความครอบคลุม (รหัสหมวดของ AssetCategory) */
export const PIN_CATEGORIES = ["11", "12", "13", "10", "06"] as const;
export type PinCategory = (typeof PIN_CATEGORIES)[number];
export const isPinCategory = (code: string): code is PinCategory => (PIN_CATEGORIES as readonly string[]).includes(code);

export interface CoverageRow { code: PinCategory; placed: number; total: number }
/** นับ "เครื่องที่มีหมุดอย่างน้อยหนึ่งจุด" ต่อหมวด — เครื่องที่ถูกปักซ้ำนับครั้งเดียว */
export function coverage(devices: { id: number; categoryCode: string }[], placedAssetIds: Iterable<number>): { rows: CoverageRow[]; placed: number; total: number } {
  const on = new Set(placedAssetIds);
  const rows = PIN_CATEGORIES.map((code) => {
    const all = devices.filter((d) => d.categoryCode === code);
    return { code, placed: all.filter((d) => on.has(d.id)).length, total: all.length };
  });
  return { rows, placed: rows.reduce((n, r) => n + r.placed, 0), total: rows.reduce((n, r) => n + r.total, 0) };
}

/** Asset.id ที่มีหมุดมากกว่าหนึ่งจุด (ระบบตั้งใจให้ 1 เครื่อง 1 จุด — เกิดซ้ำได้จากข้อมูลเก่า) */
export function duplicateAssetIds(placements: { assetId: number }[]): Set<number> {
  const n = new Map<number, number>();
  for (const p of placements) n.set(p.assetId, (n.get(p.assetId) ?? 0) + 1);
  return new Set([...n].filter(([, c]) => c > 1).map(([id]) => id));
}

/**
 * อ่าน "อาคาร 115 ชั้น 3" จากช่องที่ตั้งของทะเบียน → ลำดับอาคาร/ชั้นในรายการของหน้า
 * f = -1 เมื่อระบุอาคารแต่ไม่ระบุชั้น (หรือชั้นนั้นยังไม่มีในระบบ) · null เมื่ออ่านอาคารไม่ได้
 */
export function registryFloor(location: string | null | undefined, buildings: { code: string; floors: { floorNo: number }[] }[]): { b: number; f: number } | null {
  if (!location) return null;
  const bm = location.match(/อาคาร\s*(\d+)/);
  if (!bm) return null;
  const b = buildings.findIndex((x) => x.code === bm[1]);
  if (b < 0) return null;
  const fm = location.match(/ชั้น\s*(\d+)/);
  return { b, f: fm ? buildings[b].floors.findIndex((x) => x.floorNo === Number(fm[1])) : -1 };
}

/** ตำแหน่งกึ่งกลางอาคารบนพื้นแคมปัสของฉาก (แผ่นชั้นกว้าง 26 ลึก 15 หน่วย) */
const CAMPUS_POS: Record<string, [number, number]> = { "111": [-32, -16], "115": [8, -22], "123": [36, 10], HOSPITAL: [-8, 18] };
/** อาคารที่ไม่มีในตาราง เรียงเป็นแถวด้านหน้าแคมปัส ห่างกันพอไม่ให้แผ่นชั้นซ้อนกัน */
export function campusPositions(codes: string[]): [number, number][] {
  let extra = 0;
  return codes.map((code) => CAMPUS_POS[code] ?? [-44 + (extra++) * 34, 48]);
}
