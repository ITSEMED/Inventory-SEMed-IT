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

/**
 * ตำแหน่งกึ่งกลางอาคารบนพื้นแคมปัสของฉาก (แผ่นชั้นกว้าง 26 ลึก 15 หน่วย) — หน่วยเป็นเมตรโดยประมาณ +x ตะวันออก +z ใต้ จุดกำเนิดที่อาคาร 115
 * คิดจากพิกัดจริงที่ผู้ใช้ให้ (2569-10-12): 111 = 13.981370, 100.640032 · 115 = 13.981168, 100.639696 · 123 = 13.980742, 100.639553
 * ถนนและสิ่งรอบข้างใน scene/campus-env.ts วางตามตารางนี้ ต้องแก้คู่กัน · HOSPITAL (ผังที่ผูกสาขาโดยตรง) วางบนที่ว่างด้านใต้ของ 115
 */
/**
 * อาคาร 111 = ตัวอาคารเดิม + ส่วนต่อเติมด้านเหนือ (อาคารเดียวกัน ชั้นบนเดินถึงกัน — ผู้ใช้ตัดสิน 2569-10-12) แผ่นชั้นเดียวครอบทั้งสองส่วน ยาวตามแนวเหนือ-ใต้
 * หน่วยเมตร: main = ตัวเดิม (ยาว × กว้าง กลางอยู่ที่ x = 36) · annex = ส่วนต่อเติม (ลึกเหนือ-ใต้ × กว้างตะวันออก-ตะวันตก กลางอยู่ที่ x = 37.6 จากพิกัด 13.981580, 100.640044)
 * ขนาดส่วนต่อเติมกะจากภาพดาวเทียม · Site.buildingW/H ของอาคาร 111 ต้องเท่ากับ B111.size · ผิวนอกใน scene/campus-env.ts ใช้สัดส่วนชุดนี้
 */
const MAIN_111 = { len: 30, wide: 15.5, x: 36, south: -7 }, ANNEX_111 = { len: 17, wide: 24, x: 37.6 };
export const B111 = (() => {
  const size: [number, number] = [MAIN_111.len + ANNEX_111.len, ANNEX_111.wide], west = ANNEX_111.x - ANNEX_111.wide / 2;
  return {
    size, pos: [ANNEX_111.x, MAIN_111.south - size[0] / 2] as [number, number],
    /** สัดส่วน 0..1 ของแผ่นชั้น: ตัวเดิมยาวถึง split (แกน x ของแผ่น = ใต้ → เหนือ) และกว้างจาก y0 ถึง y1 (แกน y ของแผ่น = ตะวันตก → ตะวันออก) · ส่วนต่อเติมเต็มความกว้าง */
    split: MAIN_111.len / size[0], y0: (MAIN_111.x - MAIN_111.wide / 2 - west) / size[1], y1: (MAIN_111.x + MAIN_111.wide / 2 - west) / size[1],
  };
})();
/** เส้นรอบอาคาร 111 (สัดส่วน 0..1) — ตัวเดิมกับส่วนต่อเติมเป็นสองก้อนติดกัน */
export const outline111 = (): [number, number][] => { const { split: s, y0, y1 } = B111; return [[0, y0], [s, y0], [s, 0], [1, 0], [1, 1], [s, 1], [s, y1], [0, y1]]; };
/** ข้อมูลอาคาร 111 ในฐานข้อมูลรวมส่วนต่อเติมแล้วหรือยัง (ขนาดอาคารตรงกับ B111.size) — ยังไม่รวม = ฉากใช้ตำแหน่งและผิวนอกแบบเดิมของตัวอาคารเดิม */
export const is111Merged = (size?: readonly [number, number] | null) => !!size && size[0] === B111.size[0] && size[1] === B111.size[1];
const CAMPUS_POS: Record<string, [number, number]> = { "111": [MAIN_111.x, MAIN_111.south - MAIN_111.len / 2], "115": [0, 0], "123": [-15, 48], HOSPITAL: [-7, 26] };
/** มุมหมุนของแผ่นชั้น (เรเดียน): อาคาร 111 ตัวจริงยาวตามแนวเหนือ-ใต้ */
const CAMPUS_ROT: Record<string, number> = { "111": Math.PI / 2 };
/** อาคารที่ไม่มีในตาราง เรียงเป็นแถวด้านใต้ของแคมปัส ห่างกันพอไม่ให้แผ่นชั้นซ้อนกัน · sizes = ขนาดอาคารตามลำดับเดียวกับ codes (ใช้ดูว่าอาคาร 111 รวมส่วนต่อเติมแล้วหรือยัง) */
export function campusPositions(codes: string[], sizes?: (readonly [number, number] | null | undefined)[]): [number, number][] {
  let extra = 0;
  return codes.map((code, i) => (code === "111" && is111Merged(sizes?.[i]) ? B111.pos : CAMPUS_POS[code] ?? [-44 + (extra++) * 34, 84]));
}
/** ห้องที่คนในฉากไม่เดินเข้าไป (ดูจากชื่อห้อง) */
export const roomNoVisit = (label: string) => /server|เซิร์ฟ|ไฟฟ้า|เย็น|เก็บ|ฉุกเฉิน|ผู้ป่วย|control|nvr|คลัง|สโตร์/i.test(label);
/** ชนิดพื้นของห้องจากชื่อห้อง — ฉากใช้เลือกสีพื้น (null = พื้นปกติ) */
export function roomFloorKind(label: string): "lab" | "meeting" | "server" | "wc" | "ward" | "store" | "pantry" | null {
  const t = label.toLowerCase();
  if (/น้ำชาย|น้ำหญิง|ห้องน้ำ|สุขา|wc|toilet/.test(t)) return "wc";
  if (/server|เซิร์ฟ|control|nvr|network|ไฟฟ้า/.test(t)) return "server";
  if (/แลป|lab|ตัวอย่าง|เครื่องมือ|ปฏิบัติการ/.test(t)) return "lab";
  if (/ประชุม|อบรม|สัมมนา|meeting/.test(t)) return "meeting";
  if (/ผู้ป่วย|ฉุกเฉิน|ตรวจ|พบแพทย์|พยาบาล|พักฟื้น|จ่ายยา|เวชระเบียน/.test(t)) return "ward";
  if (/เก็บ|คลัง|สโตร์|เย็น/.test(t)) return "store";
  if (/พักเบรก|pantry|ครัว|กาแฟ|พักเวร|พักผ่อน/.test(t)) return "pantry";
  return null;
}
/** ประเภทการใช้งานที่ผู้ใช้ตั้ง (FloorRoom.usage) มาก่อน · ยังไม่ตั้ง = เดาจากชื่อห้อง */
export function roomFloorKindOf(label: string, usage: string | null | undefined): ReturnType<typeof roomFloorKind> {
  if (!usage) return roomFloorKind(label);
  return usage === "lab" || usage === "meeting" || usage === "server" || usage === "wc" || usage === "ward" || usage === "store" || usage === "pantry" ? usage : null;
}
/** ห้อง Server และห้องเก็บของคนไม่เดินเข้า · ห้องตรวจ/ผู้ป่วยยังดูจากชื่อ (ห้องตรวจเข้าได้ ห้องผู้ป่วยไม่เข้า) · ประเภทอื่นที่ตั้งแล้วเข้าได้ */
export function roomNoVisitOf(label: string, usage: string | null | undefined): boolean {
  if (!usage || usage === "ward") return roomNoVisit(label);
  return usage === "server" || usage === "store";
}
export const campusRotation = (code: string) => CAMPUS_ROT[code] ?? 0;
/** อาคารที่มีผิวนอกของตัวเองในฉาก (scene/campus-env.ts) — "111" = สองก้อนรวมส่วนต่อเติม · "111s" = ตัวอาคารเดิมก้อนเดียว (ข้อมูลยังไม่รวม) */
export const campusSkin = (code: string, size?: readonly [number, number] | null) => (code === "111" ? (is111Merged(size) ? "111" : "111s") : code === "115" || code === "123" ? code : null);
/** ป้ายชื่อถนนและลานจอดรถที่ระดับแคมปัส — พิกัดจากจุดกำเนิดของแคมปัส (x, ความสูง, z) */
export const CAMPUS_LABELS: { text: string; at: [number, number, number] }[] = [
  { text: "ซอยคุ้มเกล้าเจริญสุข 2", at: [18.5, 0.4, 56] }, { text: "ซอยรังสิต-นครนายก 40", at: [-33.5, 0.4, -40] }, { text: "ลานจอดรถ", at: [31.5, 1.6, 40] },
];
