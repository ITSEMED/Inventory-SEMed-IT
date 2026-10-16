/**
 * ปั๊มบางจากแยกเป็นชิ้นวาง (ผู้ใช้สั่ง 2569-10-16 รอบ 10 — docs/handoff-bangchak.md): ชิ้นปั๊ม (ชนิด bangchak) เหลือลานโล่ง หลังคาหัวจ่าย ป้าย ลานจอด · ร้านละชิ้น · หลังคาผ้าใบ 1 ชิ้น · ห้องร้านว่าง 2 แบบ
 * ตรรกะล้วน ไม่แตะ three.js — ใช้ร่วมกันโดยคลังของวาง (campus-props.pure.ts) ของแข็ง (campus-walk.pure.ts) ตัวปั้น (scene/bangchak.ts) และคนในร้าน (scene/campus-env.ts)
 *
 * พิกัดของชิ้นร้าน = พิกัดในปั๊มเดิม (BANGCHAK) เลื่อนให้กึ่งกลางของช่วงร้านอยู่ที่จุดกำเนิด — ตัวปั้นยังเขียนด้วยพิกัดในปั๊ม แล้วเลื่อนทั้งชิ้นด้วย (−cx, −cz)
 * วางชิ้นร้านที่ x ปั๊ม + cx · z ปั๊ม + cz หมุนเท่าปั๊ม = ตำแหน่งเดิม · หมุน 0: ร้านแถวชั้นเดียว (side −1) หน้าร้านหัน +x · ร้านอาคารขาว (side 1) หน้าร้านหัน −x
 * ห้องร้านว่าง (empty) ใช้กรอบแนว x เดียวกับร้านจริงฝั่งเดียวกัน (ตัวร้าน ทางเดิน ช่องจอดตรงแนวเดียวกัน — วางชิดร้านข้างเคียงแล้วต่อเนียน) ปรับได้เฉพาะหน้ากว้าง (d ตามแกน z รอบจุดกำเนิดของชิ้น)
 */

/** ผังปั๊ม (พิกัดในชิ้นปั๊ม x −20…20 · z −125…125 · −z = หน้าปั๊มติดถนน 44) — รายละเอียดของแต่ละค่าอยู่ที่ตัวปั้น scene/bangchak.ts */
export const BANGCHAK = {
  canopy: { x0: 6, x1: 16, z0: -118, z1: -88, top: 5.6, r: 3.2 },
  /** เกาะหัวจ่าย: กลาง x · ตำแหน่ง z ของเสา 1-2-3 (1 ใกล้ถนน) · ยาว 6.4 ตาม x */
  island: { x: 11, zs: [-112, -103, -94], len: 6.4 },
  /** ตู้พนักงานเก็บเงิน (ขาวขอบเขียว ลายใบไม้) ที่ปลายตะวันตกของเกาะ 2 */
  kiosk: { x: 7.7, z: -103 },
  median: { x0: -1, x1: 6, z0: -125, z1: -119.3 }, pylon: { x: 4.6, z: -121.2 }, price: { x: -9.6, z: -123.4 }, shrine: { x: -13.2, z: -123.6 },
  /** ร้านแถวยาวฝั่ง −x: ตัวอาคาร x0…x1 · ทางเดินกระเบื้องถึง walk · ช่องจอดลึก 5 ม. ถึง stall */
  row: { x0: -20, x1: -9, walk: -6.4, stall: -1.4, h: 4.6 },
  // ลำดับจากหน้าปั๊มไปหลัง (ผู้ใช้ให้ 2569-10-16 พร้อมรูปหน้าร้าน): Lemon Farm · KFC · เงินติดล้อ (4 ม.) · เจ๊แดง (8 ม.) · Gateaux House (3 ม.) · ห้องน้ำหญิง (ซ้ายเมื่อหันหน้าเข้าร้าน = +z) ชาย (−z) ด้านหน้าเป็นอ่างล้างมือกระจกส่อง
  // · ห้องน้ำคนพิการ 2 ม. · ทางเดิน 1 ม. ไปโถปัสสาวะด้านหลัง · Inthanin (ศาลา B.inthanin) · ข้าวแกงครัวสยาม · EV Station (ห้องท้ายแถว — เดิมติ่มซำ แล้วเงินติดล้อ)
  shops: [
    { z0: -98, z1: -80, title: "Lemon Farm", sub: "Organic & Sustainable", kind: "lemon", bg: "#b5776b" },
    { z0: -80, z1: -58, title: "KFC", sub: "", kind: "kfc", bg: "#9e1b2a" },
    { z0: -58, z1: -54, title: "เงินติดล้อ", sub: "", kind: "loan", bg: "#1f5fbf" },
    { z0: -54, z1: -46, title: "เจ๊แดง สามย่าน", sub: "", kind: "jaedang", bg: "#ffffff" },
    // Gateaux House (ผู้ใช้แจ้ง 2569-10-16 พร้อมรูป — เดิมเป็นช่องว่าง 2 ม.) หน้ากว้าง 3 ม. ต่อจากเจ๊แดง ถัดไปเป็นห้องน้ำ · ห้องถัดไปทั้งแถวเลื่อนไป +z 1 ม.
    { z0: -46, z1: -43, title: "Gateaux House", sub: "", kind: "gateaux", bg: "#ffffff" },
    // ช่องว่างระหว่างผนัง 2 ม. ทั้งสองข้างห้องน้ำ (ผู้ใช้แจ้ง 2569-10-16 รอบ 9) — เปิดโล่งไม่มีหลังคา · อยู่ในชิ้นห้องน้ำ (ทางเดินไปโถปัสสาวะด้านหลัง)
    { z0: -43, z1: -41, title: "", sub: "", kind: "gap", bg: "#ffffff" },
    { z0: -41, z1: -29, title: "ห้องน้ำ", sub: "", kind: "wc", bg: "#ffffff" },
    { z0: -29, z1: -27, title: "", sub: "", kind: "gap", bg: "#ffffff" },
    { z0: -13, z1: 9, title: "ข้าวแกงครัวสยาม", sub: "อาหารไทย", kind: "siam", bg: "#ffffff" },
    // ห้องท้ายแถว (เดิมติ่มซำ → เงินติดล้อ) ผู้ใช้แจ้ง 2569-10-16 รอบ 9: ตอนนี้เป็นลานจอดชาร์จรถไฟฟ้า EV Station 4 คัน — ไม่มีอาคาร
    { z0: 9, z1: 24, title: "EV STATION", sub: "", kind: "ev", bg: "#ffffff" },
  ],
  /** ลานข้าง Lemon Farm (ระหว่างหน้าปั๊มกับหัวแถวร้าน) ตีเส้นจอดสองแถวหันหลังชนกันมีทางวิ่งกลาง (ผู้ใช้สั่ง 2569-10-16) */
  sideLot: { z0: -114, z1: -99.5 },
  /** ศาลา Inthanin ท้ายแถวฝั่ง −x */
  inthanin: { x0: -20, x1: -9.5, z0: -27, z1: -13 },
  /** อาคารขาวสองชั้นฝั่ง +x: ตัวอาคาร x0…x1 · ทางเดินถึง walk · ช่องจอดถึง stall · ร้านชั้นล่าง (หัวอาคาร z0…z0+12 คาเฟ่กระจก) */
  annex: { x0: 13, x1: 19.4, z0: -62, z1: 19, h: 7.6, walk: 10.4, stall: 5.4 },
  annexShops: [
    { z0: -50, z1: -38, title: "ร้านซักผ้า", sub: "หยอดเหรียญ · อบผ้า 24 ชม.", bg: "#2f86c9" },
    { z0: -38, z1: -26, title: "ADDICT", sub: "Barber", bg: "#222326" },
    { z0: -26, z1: -16, title: "Yoguruto", sub: "โยเกิร์ต · ไอศกรีม", bg: "#f2a23a" },
    { z0: -16, z1: 4, title: "Coin Laundry", sub: "ซักอบ 24 ชม.", bg: "#3a7fc4" },
    { z0: 4, z1: 19, title: "ร้านค้า", sub: "ให้เช่า", bg: "#9aa0a6" },
  ],
  /** หลังคาผ้าใบตึงแบบบิด (hypar) พาดจากหลังคาแถวร้าน −x ไปหลังคาอาคารขาว +x — ไม่มีเสาบนพื้น */
  sails: { z0: -46, z1: 9, n: 4 },
  lot: { z0: 40, z1: 86, rows: [-13, 0, 13] },
} as const;

/**
 * ชิ้นร้าน: ชนิด · ช่วงในพิกัดปั๊ม (x0…x1 · z0…z1) · side −1 = แถวชั้นเดียว / 1 = อาคารขาว / 0 = หลังคาผ้าใบ · stalls = มีช่องจอดหน้าร้าน (ตั้งจำนวนรถได้)
 * solids = ของแข็งที่คน/รถเลี่ยง [กลาง x, กลาง z, กว้าง, ลึก] ในพิกัดปั๊ม (เดิมอยู่ใน SOLIDS.bangchak) — ทางเดินและช่องจอดเดินผ่านได้
 */
export interface BangchakPiece { type: string; label: string; x0: number; x1: number; z0: number; z1: number; side: -1 | 0 | 1; stalls: boolean; h: number; solids: [number, number, number, number][]; empty?: boolean }
const RW = BANGCHAK.row, AN = BANGCHAK.annex;
const rowPiece = (type: string, label: string, z0: number, z1: number, h = 6.3, stalls = true, solids: [number, number, number, number][] = [[(RW.x0 + RW.x1) / 2, (z0 + z1) / 2, RW.x1 - RW.x0, z1 - z0]]): BangchakPiece =>
  ({ type, label, x0: RW.x0, x1: RW.stall, z0, z1, side: -1, stalls, h, solids });
const annexPiece = (type: string, label: string, z0: number, z1: number, stalls = true): BangchakPiece =>
  ({ type, label, x0: AN.stall, x1: AN.x1, z0, z1, side: 1, stalls, h: AN.h + 0.8, solids: [[(AN.x0 + AN.x1) / 2, (z0 + z1) / 2, AN.x1 - AN.x0, z1 - z0]] });
export const BANGCHAK_PIECES: BangchakPiece[] = [
  rowPiece("bc-lemon", "Lemon Farm", -98, -80),
  rowPiece("bc-kfc", "KFC", -80, -58),
  rowPiece("bc-loan", "เงินติดล้อ", -58, -54, 9.7),
  rowPiece("bc-jaedang", "เจ๊แดง สามย่าน", -54, -46),
  rowPiece("bc-gateaux", "Gateaux House", -46, -43),
  rowPiece("bc-wc", "ห้องน้ำ (รวมช่องทางเดิน 2 ม. สองข้าง)", -43, -27, 4.7, false, [[-14.5, -35, 11, 12]]),
  rowPiece("bc-inthanin", "Inthanin (ศาลา)", -27, -13, 7.2, true, [[-14.75, -20, 10.5, 14]]),
  rowPiece("bc-siam", "ข้าวแกงครัวสยาม", -13, 9, 8.6),
  rowPiece("bc-ev", "ลานชาร์จรถไฟฟ้า EV Station", 9, 24, 4.9, true, [[-17.4, 16.5, 0.4, 14]]),
  annexPiece("bc-amazon", "Cafe Amazon (หัวอาคารขาว)", -62, -50, false),
  annexPiece("bc-laundry", "ร้านซักผ้า", -50, -38),
  annexPiece("bc-barber", "ADDICT Barber", -38, -26),
  annexPiece("bc-yoguruto", "Yoguruto", -26, -16),
  annexPiece("bc-coin", "Coin Laundry", -16, 4),
  annexPiece("bc-rent", "ร้านค้าให้เช่า (อาคารขาว)", 4, 19),
  { type: "bc-sails", label: "หลังคาผ้าใบตึงลานกลาง", x0: RW.x1 - 0.6, x1: AN.x0 + 0.6, z0: BANGCHAK.sails.z0, z1: BANGCHAK.sails.z1, side: 0, stalls: false, h: 11.3, solids: [] },
  // ห้องร้านว่าง (ผู้ใช้สั่ง 2569-10-16 Q22 — ไว้วางเติมช่อง): ช่วง x เดียวกับร้านจริง · z = หน้ากว้างเริ่มต้น (แถวชั้นเดียว 6 ม. · อาคารขาว 10 ม.) ปรับได้ในการ์ดของชิ้น
  { ...rowPiece("bc-shop-empty", "ห้องร้านว่าง (แถวชั้นเดียว)", -3, 3, 5.2, true, [[(RW.x0 + RW.x1) / 2, 0, RW.x1 - RW.x0, 1]]), empty: true },
  { ...annexPiece("bc-annex-empty", "ห้องร้านว่าง (อาคารขาวสองชั้น)", -5, 5), empty: true },
];
export const BANGCHAK_PIECE: Record<string, BangchakPiece> = Object.fromEntries(BANGCHAK_PIECES.map((p) => [p.type, p]));
/** กึ่งกลางของชิ้นในพิกัดปั๊ม ปัดลงตาราง 0.5 ม. (ตำแหน่งของวางปัดทีละ 0.5 ม. — กึ่งกลางจริงของแถวร้าน x −10.7 วางกลับที่เดิมไม่ได้) · ห้องร้านว่าง: z กึ่งกลางที่ 0 เสมอ (หน้ากว้างตามที่ตั้ง) */
export const pieceCenter = (p: BangchakPiece): [number, number] => [Math.round(p.x0 + p.x1) / 2, p.empty ? 0 : Math.round(p.z0 + p.z1) / 2];
/** ขนาดกรอบของชิ้น (กว้างตาม x × ลึกตาม z) รอบกึ่งกลางที่ปัดแล้ว — ครอบช่วงร้านทั้งหมด */
export function pieceSize(p: BangchakPiece): [number, number] {
  const [cx, cz] = pieceCenter(p), r = (v: number) => Math.round(v * 100) / 100;
  return [r(2 * Math.max(cx - p.x0, p.x1 - cx)), r(2 * Math.max(cz - p.z0, p.z1 - cz))];
}
/**
 * ของแข็งของชิ้นในพิกัดของชิ้น [กลาง x, กลาง z, กว้าง, ลึก] — ห้องว่าง: ตัวร้านยาวเท่าหน้ากว้างที่ผู้ใช้ตั้ง (d)
 * null = ไม่ใช่ชิ้นของปั๊ม
 */
export function bangchakSolids(type: string, _w: number, d: number): [number, number, number, number][] | null {
  const p = BANGCHAK_PIECE[type]; if (!p) return null;
  const [cx, cz] = pieceCenter(p);
  return p.solids.map(([x, z, sw, sd]) => [x - cx, z - cz, sw, p.empty ? d : sd]);
}
/** ของแข็งที่เหลือในชิ้นปั๊ม: เกาะหัวจ่าย 3 เกาะ · ตู้พนักงาน · เกาะกลางหน้าปั๊ม · ป้ายราคา · ศาลพระภูมิ (ร้านแยกเป็นชิ้นของมันเอง · กำแพงฝั่งซอยเอาออกแล้ว — ผู้ใช้วางกำแพงทึบเอง) */
export const BANGCHAK_PUMP_SOLIDS: [number, number, number, number][] = [
  ...BANGCHAK.island.zs.map((z): [number, number, number, number] => [BANGCHAK.island.x, z, 7.2, 1.4]), [7.7, -103, 1.8, 1.6], [2.5, -122.15, 7, 5.7], [-9.6, -123.4, 0.5, 2.2], [-13.2, -123.6, 1.4, 1.4],
];
/** ชิ้นร้าน (ไม่รวมห้องว่างและผ้าใบ) ที่จุด (x, z) ในพิกัดปั๊มอยู่ — ใช้แบ่งคน ประตู และพนักงานในร้านให้ชิ้นของตัวเอง */
export function pieceAt(x: number, z: number): BangchakPiece | null {
  return BANGCHAK_PIECES.find((p) => !p.empty && p.side !== 0 && x >= p.x0 - 0.01 && x <= p.x1 + 0.01 && z >= p.z0 - 0.01 && z < p.z1 - 0.01) ?? null;
}
