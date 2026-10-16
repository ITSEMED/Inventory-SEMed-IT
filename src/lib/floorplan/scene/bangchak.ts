import * as THREE from "three";

/**
 * ปั๊มบางจาก สาขาเลียบคลองรังสิต (ผู้ใช้สั่ง 2569-10-16) — ปั้นด้วยโค้ดจากภาพดาวเทียม รูปถ่าย และ Street View ที่ผู้ใช้ส่ง (สำเนาในเครื่อง docs/floorplan-ref/bangchak/ ไม่เข้า git)
 * พิกัดในชิ้น (ก่อนหมุน/ย้ายตามของวาง) หน่วยเมตร: x = หน้ากว้าง −20…20 (ผู้ใช้สั่งลดจาก 42 เป็น 40 ม. 2569-10-16 ให้พอดีระหว่างสองซอย) · z = ความลึก −125…125 · −z = หน้าปั๊มติดถนน 44 (ทางเข้า +x ซ้ายเมื่อมองจากถนน · ทางออก −x)
 * ผัง (รอบ 4 — ผู้ใช้แจ้งว่ารอบก่อนผิดหลายจุด):
 *   หลังคาหัวจ่ายยาวตามแนวลึก 30 ม. × กว้าง 10 ม. มุมมนมาก ขอบเขียวหนา เส้นส้มล่าง ใต้หลังคาขาว แผ่นสแตนเลสวงรีใต้หลังคา
 *   เสา 1-2-3 เรียงลึกกลางหลังคา · เกาะหัวจ่ายวางขวาง (ยาวตาม x) ใต้เสาแต่ละต้น เกาะละ 2 ตู้ สายสองฝั่ง · รถจอดเติมขนานเกาะ (หัวไปทาง −x)
 *   ร้านแถวยาวชั้นเดียวฝั่ง −x (เสาดำ ทางเดินกระเบื้อง กันสาดขาว) · อาคารขาวสองชั้นผนังฉลุฝั่ง +x (หัวอาคารเป็นคาเฟ่กระจกสองชั้น หลังคาโค้ง) · ลานกลางมีหลังคาผ้าใบตึงแบบบิด · ศาลา Inthanin เสาตัว V ท้ายแถว
 *   หน้าร้านทุกร้านเป็นช่องจอดตั้งฉาก (รถหันหัวเข้าร้าน) ขอบกั้นล้อส้มขาว · จำนวนรถที่จอดปรับได้ (CampusProp.fill เหมือนลานจอด)
 * ของแข็ง (คน/รถเลี่ยง) อยู่ที่ campus-walk.pure.ts SOLIDS.bangchak · ช่องเติม/เส้นทางรถ/พนักงาน BANGCHAK_BAYS — แก้ผังต้องแก้สามที่ให้ตรงกัน
 */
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
  // · ห้องน้ำคนพิการ 2 ม. · ทางเดิน 1 ม. ไปโถปัสสาวะด้านหลัง · Inthanin (ศาลา B.inthanin) · ข้าวแกงครัวสยาม · เงินติดล้อ (ห้องท้ายแถว — เดิมติ่มซำ)
  shops: [
    { z0: -98, z1: -80, title: "Lemon Farm", sub: "Organic & Sustainable", kind: "lemon", bg: "#b5776b" },
    { z0: -80, z1: -58, title: "KFC", sub: "", kind: "kfc", bg: "#9e1b2a" },
    { z0: -58, z1: -54, title: "เงินติดล้อ", sub: "", kind: "loan", bg: "#1f5fbf" },
    { z0: -54, z1: -46, title: "เจ๊แดง สามย่าน", sub: "", kind: "jaedang", bg: "#ffffff" },
    // Gateaux House (ผู้ใช้แจ้ง 2569-10-16 พร้อมรูป — เดิมเป็นช่องว่าง 2 ม.) หน้ากว้าง 3 ม. ต่อจากเจ๊แดง ถัดไปเป็นห้องน้ำ · ห้องถัดไปทั้งแถวเลื่อนไป +z 1 ม.
    { z0: -46, z1: -43, title: "Gateaux House", sub: "", kind: "gateaux", bg: "#ffffff" },
    // ช่องว่างระหว่างผนัง 2 ม. ทั้งสองข้างห้องน้ำ (ผู้ใช้แจ้ง 2569-10-16 รอบ 9) — เปิดโล่งไม่มีหลังคา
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
  wallX: 19.85, gates: [-68, 28], gateW: 7,
  lot: { z0: 40, z1: 86, rows: [-13, 0, 13] },
} as const;

/**
 * ช่องเติม 6 ช่อง (3 เกาะ × 2 ฝั่ง) รถจอดขนานเกาะ หัวไปทาง −x · เก้าอี้พนักงานบนปลายเกาะ · ทางเดินพนักงาน (ข้างเก้าอี้ → ข้างตู้ฝั่งรถ)
 * เข้า: ทางเข้า → ทางรถฝั่งตะวันออก x 17.8 (ห่างกำแพง 19.85 พอให้มุมรถตอนเลี้ยวไม่กวาดกำแพง) → เลี้ยวเข้าช่อง · ออก: วิ่งต่อไปทาง −x ถึง x 5 → ลงใต้ → ทางวิ่งหน้าลาน z −116.4 → ทางออก
 */
const IZ = BANGCHAK.island.zs;
export const BANGCHAK_BAYS = {
  gateIn: [9.5, -128] as [number, number], gateOut: [-4.5, -128] as [number, number], shirt: 0xf4f4f0,
  bays: IZ.flatMap((iz) => [-1, 1].map((s) => ({
    x: 11, z: iz + s * 2.6,
    seat: (s < 0 ? [13.9, iz - 0.3] : [8.1, iz + 0.3]) as [number, number],
    walk: (s < 0 ? [[13.9, iz - 0.85], [12.9, iz - 1.15]] : [[8.1, iz + 0.85], [9.1, iz + 1.15]]) as [number, number][],
  }))),
  inPts: (b: { x: number; z: number }): [number, number][] => [[9.5, -122], [17.8, -121], [17.8, b.z], [b.x, b.z]],
  outPts: (b: { x: number; z: number }): [number, number][] => [[5, b.z], [5, -116.4], [-4.5, -116.4]],
};

/** เลขแถวช่องจอด (ส่งให้ filled) — คงที่ต่อร้าน ไม่ขึ้นกับลำดับการปั้น · shop(i) = ร้านแถวยาวลำดับ i ใน BANGCHAK.shops · annex(i) = ร้านอาคารขาวลำดับ i */
export const BANGCHAK_ROW = { side: 0, shop: (i: number) => 2 + i, inthanin: 19, annex: (i: number) => 20 + i, lot: 30 };

type P2 = [number, number];
/**
 * ประตูกระจกบานเลื่อนอัตโนมัติของร้านในปั๊ม (ผู้ใช้เลือก 2569-10-16 — ทุกร้านแบบ FamilyMart · เดิมลูกค้าเดินทะลุกระจก) ร้านละ 1 ประตู
 * x = ระนาบกระจกหน้าร้าน · z = กลางประตู · w = กว้างทั้งคู่บาน · face = ทิศที่หน้าร้านหัน (+1 = +x แถวร้าน −x · −1 = −x อาคารขาว)
 * ตัวปั้นเว้นช่องกระจกตรงประตู (paneDoor) · campus-env วาดบานที่เลื่อนได้และเปิดเมื่อลูกค้าเดินใกล้ · ทางเดินลูกค้า (BANGCHAK_PEOPLE) ผ่านกลางประตู
 */
export interface BangchakDoor { kind: string; x: number; z: number; w: number; face: 1 | -1; frame: "black" | "oak" | "red" }
export const BANGCHAK_DOORS: BangchakDoor[] = [
  { kind: "lemon", x: -8.98, z: -89.2, w: 2, face: 1, frame: "black" },
  { kind: "kfc", x: -8.98, z: -68.7, w: 2, face: 1, frame: "black" },
  { kind: "loan", x: -8.98, z: -56, w: 1.6, face: 1, frame: "black" },
  { kind: "jaedang", x: -8.98, z: -51.2, w: 1.6, face: 1, frame: "red" },
  { kind: "gateaux", x: -8.98, z: -45.4, w: 1.0, face: 1, frame: "oak" },
  { kind: "inthanin", x: -9.48, z: -21, w: 2, face: 1, frame: "black" },
  { kind: "siam", x: -8.98, z: -1.7, w: 2, face: 1, frame: "black" },
  { kind: "laundry", x: 12.98, z: -45.5, w: 1.8, face: -1, frame: "black" },
  { kind: "barber", x: 12.98, z: -33.2, w: 1.6, face: -1, frame: "black" },
  { kind: "yoguruto", x: 12.98, z: -21.3, w: 1.8, face: -1, frame: "black" },
  { kind: "coin", x: 12.98, z: -5.5, w: 1.8, face: -1, frame: "black" },
  { kind: "amazon", x: 13.2, z: -54.6, w: 2, face: -1, frame: "black" },
];
const doorOf = (kind: string) => BANGCHAK_DOORS.find((d) => d.kind === kind)!;
/** ชื่อร้านในอาคารขาว → ชนิดประตู */
const ANNEX_DOOR: Record<string, string> = { "ร้านซักผ้า": "laundry", ADDICT: "barber", Yoguruto: "yoguruto", "Coin Laundry": "coin" };
/**
 * คนในร้านของปั๊ม (ผู้ใช้สั่ง 2569-10-16 "ลูกค้าเดินเข้าร้าน") — campus-env ทำเป็นคนเดิน พิกัดในชิ้น ต้องตรงกับผังข้างในร้านของ buildBangchak (โต๊ะ ชั้นวาง เคาน์เตอร์ ทางเดินระหว่างโต๊ะ)
 * visit = ลูกค้า: ลงจากรถที่จอดในแถว row ช่วง z0…z1 (ช่องที่มีรถใกล้ประตูที่สุด — ไม่มีรถ = โผล่ที่ขอบทางเดิน) → ขอบทางเดิน (side −1 ร้านแถวยาว / +1 อาคารขาว) → door (นอกกระจก) → route → หยุดหันหน้าเข้า face แล้วเดินกลับไปขึ้นรถ
 *   hide = เข้าห้องส้วม (หายที่ปลายทาง) · seat = ลูกค้านั่งโต๊ะในร้านอยู่ก่อน (ไม่มาจากรถ) ลุกเดินตาม route แล้วกลับมานั่ง
 * staff = พนักงาน: route[0] = ชิดผนังหลัง (ซ่อนช่วงพัก) → ยืนหลังเคาน์เตอร์หันหน้าเข้า face นาน stay วินาที
 */
export interface BangchakVisit { row: number; side: -1 | 1; z0: number; z1: number; door: P2; route: P2[]; face: P2; stay: number; hide?: boolean; seat?: P2; seatYaw?: number }
export interface BangchakStaff { route: P2[]; face: P2; shirt: number; stay: number }
/** ขอบทางเดินฝั่งช่องจอด (ด้านในแนวเสา) และตำแหน่ง x ของรถที่จอด — ร้านแถวยาว (side −1) / อาคารขาว (+1) */
export const BANGCHAK_CURB = { [-1]: { edge: -6.8, car: -3.75, walk: [-9, -6.4] }, [1]: { edge: 11, car: 7.75, walk: [10.4, 13] } } as Record<-1 | 1, { edge: number; car: number; walk: [number, number] }>;
export const BANGCHAK_PEOPLE = (() => {
  const S = BANGCHAK.shops, at = (kind: string) => S.findIndex((s) => s.kind === kind), A = BANGCHAK.annexShops, R = BANGCHAK_ROW;
  const row = (i: number) => ({ row: R.shop(i), side: -1 as const, z0: S[i].z0, z1: S[i].z1 }), ann = (i: number) => ({ row: R.annex(i), side: 1 as const, z0: A[i].z0, z1: A[i].z1 });
  // ทุกคนเดินผ่านกลางประตูบานเลื่อนของร้าน (BANGCHAK_DOORS): นอกประตู 0.5 ม. → ในประตู 0.6 ม. → ทางเดินในร้าน
  const via = (kind: string, inner: P2[]): Pick<BangchakVisit, "door" | "route"> => { const d = doorOf(kind); return { door: [d.x + 0.5 * d.face, d.z], route: [[d.x - 0.6 * d.face, d.z], ...inner] }; };
  const counter = (kind: string, z: number): Pick<BangchakVisit, "door" | "route" | "face"> => ({ ...via(kind, [[-17.5, z]]), face: [-18.45, z] });
  const lemon = at("lemon"), kfc = at("kfc"), jd = at("jaedang"), gx = at("gateaux"), siam = at("siam"), wc = S[at("wc")];
  const wcMid = (wc.z0 + 2 + wc.z1) / 2;
  const visits: BangchakVisit[] = [
    { ...row(lemon), ...via("lemon", [[-11, -88.35], [-16, -88.35]]), face: [-16, -87.2], stay: 24 },                               // เลือกของหน้าชั้นวาง
    { ...row(lemon), ...via("lemon", [[-11.9, -89.2], [-11.9, -95.8], [-10.6, -95.8]]), face: [-10.6, -96.7], stay: 14 },          // จ่ายเงิน
    { ...row(kfc), ...counter("kfc", -68.7), stay: 16 },
    { ...row(kfc), door: [-9.6, -68.7], route: [[-14.25, -68.7], [-17.5, -68.7]], face: [-18.45, -68.7], seat: [-14.25, -68.2], seatYaw: 0, stay: 10 },   // นั่งโต๊ะอยู่ ลุกไปสั่งเพิ่ม (ไม่ผ่านประตู)
    { ...row(jd), ...via("jaedang", [[-11, -51.5], [-17.5, -51.5]]), face: [-18.45, -51.5], stay: 15 },                            // ประตูอยู่ระหว่างเก้าอี้แดงหน้าร้าน
    { ...row(gx), ...via("gateaux", [[-16.6, -45.4], [-18.1, -45.2]]), face: [-18.9, -45.2], stay: 14 },
    { ...row(siam), ...counter("siam", -1.7), stay: 18 },
    { row: R.inthanin, side: -1, z0: BANGCHAK.inthanin.z0, z1: BANGCHAK.inthanin.z1, ...via("inthanin", [[-10.6, -20.1], [-17.5, -20.1]]), face: [-18.45, -20.1], stay: 16 },
    // ห้องน้ำ (ไม่มีประตูกระจก): เดินตามทางเดินจากรถหน้าเจ๊แดง / Gateaux ไปทางเข้าห้องส้วม (ระหว่างอ่างล้างมือฝั่งชายกับหญิง) แล้วหายเข้าไป
    { ...row(jd), door: [-7.5, wcMid - 1], route: [[-10.4, wcMid], [-11.4, wcMid]], face: [-12, wcMid], stay: 30, hide: true },
    { ...row(gx), door: [-7.5, wcMid - 1], route: [[-10.4, wcMid + 0.3], [-11.4, wcMid + 0.3]], face: [-12, wcMid + 0.3], stay: 40, hide: true },
    { ...ann(0), ...via("laundry", [[17.6, -45.5]]), face: [18.55, -45.5], stay: 26 },                                             // ร้านซักผ้า: ยืนหน้าเครื่อง
    { ...ann(1), ...via("barber", [[17.2, -32.1]]), face: [18.5, -32.1], stay: 30 },                                               // ร้านตัดผม
    { ...ann(2), ...via("yoguruto", [[17.1, -21.3]]), face: [17.85, -21.3], stay: 14 },                                            // Yoguruto
    { ...ann(3), ...via("coin", [[17.6, -5.5]]), face: [18.55, -5.5], stay: 28 },                                                  // Coin Laundry
    { ...ann(0), ...via("amazon", [[17.6, -55.4]]), face: [18.4, -55.4], stay: 15 },                                               // Cafe Amazon (หัวอาคาร)
  ];
  const staff: BangchakStaff[] = [
    { route: [[-19.45, -71.5], [-19.35, -69]], face: [-18.45, -69], shirt: 0xc8102e, stay: 80 },
    { route: [[-19.45, -53.2], [-19.35, -51]], face: [-18.45, -51], shirt: 0xd33a2c, stay: 70 },
    { route: [[-19.6, -43.9], [-19.55, -45]], face: [-18.9, -45], shirt: 0x1e2124, stay: 90 },
    { route: [[-19.45, -4.5], [-19.35, -2]], face: [-18.45, -2], shirt: 0x3a3a3c, stay: 75 },
    { route: [[-19.45, -22.5], [-19.35, -20]], face: [-18.45, -20], shirt: 0x1e2124, stay: 85 },
    { route: [[-12.2, -97.35], [-10.6, -97.35]], face: [-10.6, -96.7], shirt: 0x6fb93a, stay: 95 },
    { route: [[18.8, -23.5], [18.75, -21]], face: [17.85, -21], shirt: 0xf2a23a, stay: 70 },
    { route: [[19.05, -58.5], [19.05, -56]], face: [18.4, -56], shirt: 0x1b5a3a, stay: 90 },
    { route: [[17.0, -35.5], [17.3, -32.7]], face: [18.05, -32.1], shirt: 0x222326, stay: 60 },
  ];
  return { visits, staff };
})();

type Box = (w: number, h: number, d: number, x: number, y0: number, z: number, color: number, flat?: boolean) => void;
type Cyl = (r: number, h: number, x: number, y0: number, z: number, color: number, rTop?: number) => void;
type Plane = (map: THREE.Texture, w: number, h: number, x: number, y: number, z: number, rotY: number) => void;
/** plane = แผ่นลายผิวรับแสง · glow = แผ่นเรืองแสงเอง (ไม่รับแสง — จอ LED ป้ายราคา) */
/** car/moto = รถจอดนิ่งหน้าร้าน (ตัวปั้นของฉาก — หน้ารถหัน +x ของชิ้นก่อนหมุน rotY) · line = เส้นขอบผ้าใบ */
export interface BangchakKit { box: Box; cyl: Cyl; geo: (color: number, g: THREE.BufferGeometry) => void; line: (color: number, g: THREE.BufferGeometry) => void; car: (x: number, z: number, rotY: number, tone: number, y?: number) => void; moto: (x: number, z: number, rotY: number, tone: number) => void; /** ช่องจอด (แถว r ลำดับ i) มีรถไหม — ตาม CampusProp.fill */ filled: (r: number, i: number) => boolean; lightAt: (x: number, y: number, z: number, r: number) => void; plane: Plane; glow: Plane; dark: boolean; glass: number;
  /** กระจกใสหน้าร้าน (โปร่งแสง มองเห็นของข้างใน) กว้าง w ตามแนว z ของชิ้นเมื่อ rotY = ±π/2 */ pane: (w: number, h: number, x: number, y0: number, z: number, rotY: number) => void;
  /** แผงไฟสว่างเอง (โคมเพดาน จอเมนู ตู้แช่) — ไม่รับแสง กลางคืนเรืองแสง */ lit: (w: number, h: number, d: number, x: number, y0: number, z: number, color: number) => void }

const tex = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => {
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h; const c = cv.getContext("2d"); if (c) draw(c);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
};
const FONT = (px: number, wt = 700) => `${wt} ${px}px "Noto Sans Thai", "Geist", system-ui, sans-serif`;
/** ป้ายร้าน: พื้นสีของร้าน (ค่าเริ่มเขียวบางจาก) ตัวอักษรขาว สองบรรทัด */
const shopSign = (title: string, sub: string, bg = "#6fb93a", fg = "#ffffff") => tex(1024, 192, (c) => {
  c.fillStyle = bg; c.fillRect(0, 0, 1024, 192); c.fillStyle = "#ffffff"; c.fillRect(0, 176, 1024, 16);
  c.textBaseline = "middle"; c.fillStyle = fg; c.font = FONT(86); c.fillText(title, 36, sub ? 70 : 92); if (sub) { c.font = FONT(44, 500); c.fillText(sub, 38, 140); }
});
/** โลโก้บางจาก: พื้นขาว กรอบส้มมุมมน วงเขียวเปิดมุมขวาบนต่อด้วยส่วนโค้งส้ม ตัวอักษร bangchak เขียว */
const logoTex = () => tex(512, 512, (c) => {
  const rr = (x: number, y: number, w: number, h: number, r: number) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
  c.fillStyle = "#e9782d"; rr(0, 0, 512, 512, 60); c.fill(); c.fillStyle = "#ffffff"; rr(22, 22, 468, 468, 44); c.fill();
  c.lineCap = "round"; c.lineWidth = 46; c.strokeStyle = "#3a9b3c"; c.beginPath(); c.arc(256, 210, 110, -0.25 * Math.PI, 1.62 * Math.PI); c.stroke();
  c.strokeStyle = "#e9782d"; c.beginPath(); c.arc(256, 210, 110, 1.62 * Math.PI, 1.9 * Math.PI); c.stroke();
  c.fillStyle = "#3a9b3c"; c.textAlign = "center"; c.textBaseline = "middle"; c.font = FONT(84, 600); c.fillText("bangchak", 256, 410);
});
/** ป้ายร้านบนเสาสัญลักษณ์ (พื้นสีของแต่ละร้าน ตัวอักษรขาว) */
const tenantTex = (title: string, bg: string, fg = "#ffffff", sub = "") => tex(512, 192, (c) => {
  c.fillStyle = bg; c.fillRect(0, 0, 512, 192); c.fillStyle = fg; c.textAlign = "center"; c.textBaseline = "middle";
  c.font = FONT(sub ? 70 : 84); c.fillText(title, 256, sub ? 78 : 98); if (sub) { c.font = FONT(36, 500); c.fillText(sub, 256, 146); }
});
/** ป้ายชนิดน้ำมันบนแขนเสาหัวจ่าย (เลขช่องจ่ายหัวท้าย · แผ่นชื่อน้ำมันสี) */
const fuelTag1 = (i: number) => tex(512, 100, (c) => {
  c.fillStyle = "#ffffff"; c.fillRect(0, 0, 512, 100); c.fillStyle = "#1c1f24"; c.font = FONT(64); c.textBaseline = "middle"; c.textAlign = "center"; c.fillText(String(i * 2 + 1), 34, 52); c.fillText(String(i * 2 + 2), 478, 52);
  const set = i === 1 ? [["#1f4e9a", "ไฮดีเซล"], ["#5b2a6e", "พรีเมียม"], ["#1f4e9a", "ไฮดีเซล"]] : [["#2a7fd0", "95S"], ["#1f9a6e", "91S"], ["#e4572e", "E20S"], ["#b08a3a", "97"]];
  const w = 400 / set.length; set.forEach(([bg, t], k) => { c.fillStyle = bg; c.fillRect(70 + k * w, 12, w - 6, 76); c.fillStyle = "#ffffff"; c.font = FONT(30); c.fillText(t, 70 + k * w + (w - 6) / 2, 52); });
});
const islandNo = (n: number) => tex(64, 80, (c) => { c.fillStyle = "#ffffff"; c.fillRect(0, 0, 64, 80); c.fillStyle = "#3a9b3c"; c.font = FONT(64); c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(String(n), 32, 44); });
/** ลายใบไม้เขียวบนตู้พนักงาน */
const leafTex = () => tex(128, 160, (c) => { c.fillStyle = "#ffffff"; c.fillRect(0, 0, 128, 160); c.fillStyle = "#79c043"; c.beginPath(); c.ellipse(70, 64, 40, 52, 0.4, 0, Math.PI * 2); c.fill(); c.beginPath(); c.arc(40, 130, 18, 0, Math.PI * 2); c.fill(); });
/** หน้าป้าย KFC (วงกลมแดง หน้าผู้พันแบบเรียบ) */
const kfcTex = () => tex(256, 256, (c) => {
  c.fillStyle = "#c8102e"; c.beginPath(); c.arc(128, 128, 126, 0, Math.PI * 2); c.fill(); c.fillStyle = "#ffffff"; c.beginPath(); c.arc(128, 116, 92, 0, Math.PI * 2); c.fill();
  // ผู้พัน: ผมขาว แว่นดำ เครา โบว์ดำ ผ้ากันเปื้อนแดง (แบบเรียบ)
  c.fillStyle = "#f2d2b0"; c.beginPath(); c.ellipse(128, 104, 42, 50, 0, 0, Math.PI * 2); c.fill();
  c.fillStyle = "#ffffff"; c.beginPath(); c.ellipse(128, 148, 30, 24, 0, 0, Math.PI); c.fill(); c.strokeStyle = "#1c1f24"; c.lineWidth = 5;
  for (const x of [108, 148]) { c.beginPath(); c.arc(x, 98, 13, 0, Math.PI * 2); c.stroke(); } c.beginPath(); c.moveTo(121, 98); c.lineTo(135, 98); c.stroke();
  c.fillStyle = "#1c1f24"; c.beginPath(); c.moveTo(108, 182); c.lineTo(128, 174); c.lineTo(148, 182); c.lineTo(148, 166); c.lineTo(128, 174); c.lineTo(108, 166); c.fill();
  c.fillStyle = "#c8102e"; c.fillRect(84, 186, 88, 22); c.fillStyle = "#ffffff"; c.font = FONT(34); c.textAlign = "center"; c.fillText("KFC", 128, 244);
});
/** ป้ายลูกศรเขียวปากทาง (สัญลักษณ์ลูกศร + คำว่า เข้า/ออก) */
const arrowTex = (arrow: string, word: string) => tex(140, 280, (c) => { c.fillStyle = "#8cc63f"; c.fillRect(0, 0, 140, 280); c.fillStyle = "#ffffff"; c.textAlign = "center"; c.textBaseline = "middle"; c.font = FONT(110); c.fillText(arrow, 70, 100); c.font = FONT(46); c.fillText(word, 70, 220); });
/** ผนังแผ่นฉลุลายเรขาคณิต (สามเหลี่ยมเทาอ่อนสลับบนพื้นขาว) */
const screenTex = () => tex(512, 256, (c) => {
  c.fillStyle = "#f2f2f0"; c.fillRect(0, 0, 512, 256); let sd = 7; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < 256; y += 32) for (let x = 0; x < 512; x += 32) { c.fillStyle = r() > 0.5 ? "#c9cbcd" : "#dcdedf"; c.beginPath(); const f = r() > 0.5; c.moveTo(x, y); c.lineTo(x + 32, f ? y : y + 32); c.lineTo(f ? x : x + 32, y + 32); c.closePath(); c.fill(); }
});
/** ราคาน้ำมันตามป้ายจริง (รูปผู้ใช้ 2569-10-16) — แผ่นชื่อน้ำมันพื้นสีตามชนิด · ตัวเลข LED ในแผ่นแยก (วัสดุเรืองแสงเอง) */
export const BANGCHAK_PRICES: [name: string, sub: string, bg: string, price: string][] = [
  ["ไฮพรีเมียม", "ดีเซล S", "#5b2a6e", "46.19"], ["ไฮดีเซล S", "", "#1f4e9a", "31.99"], ["ไฮดีเซล S", "", "#1f4e9a", "00.00"], ["ไฮพรีเมียม 97", "แก๊สโซฮอล์ 95", "#b08a3a", "49.89"],
  ["E20 S", "แก๊สโซฮอล์", "#e4572e", "30.79"], ["91 S", "แก๊สโซฮอล์", "#1f9a6e", "32.63"], ["95 S", "แก๊สโซฮอล์", "#2a7fd0", "33.00"],
];
const priceLabels = () => tex(256, 896, (c) => {
  c.fillStyle = "#f4f5f2"; c.fillRect(0, 0, 256, 896); c.textAlign = "center"; c.textBaseline = "middle";
  c.fillStyle = "#3b4a3e"; c.font = FONT(22, 500); c.fillText("เก็บภาษีมูลค่าเพิ่ม", 128, 34); c.fillText("จากมิเตอร์หัวจ่าย", 128, 62);
  BANGCHAK_PRICES.forEach(([n, sub, bg], i) => { const y = 96 + i * 112; c.fillStyle = bg; c.fillRect(10, y, 236, 100); c.fillStyle = "#ffffff"; c.font = FONT(sub ? 40 : 46); c.fillText(n, 128, y + (sub ? 40 : 50)); if (sub) { c.font = FONT(24, 500); c.fillText(sub, 128, y + 78); } });
});
/** ตัวเลข LED: ตัวเลขแดงบนพื้นดำ แบบเจ็ดส่วน (วาดเป็นแท่งต่อตัว — ไม่พึ่งฟอนต์) */
const priceLed = () => tex(256, 896, (c) => {
  c.fillStyle = "#0b0b0d"; c.fillRect(0, 0, 256, 896);
  const SEG: Record<string, string> = { "0": "abcdef", "1": "bc", "2": "abged", "3": "abgcd", "4": "fgbc", "5": "afgcd", "6": "afgedc", "7": "abc", "8": "abcdefg", "9": "abcfgd" };
  const digit = (ch: string, x: number, y: number, w: number, h: number) => {
    const t = w * 0.2, on = SEG[ch] ?? "", seg: Record<string, [number, number, number, number]> = { a: [x + t, y, w - 2 * t, t], d: [x + t, y + h - t, w - 2 * t, t], g: [x + t, y + h / 2 - t / 2, w - 2 * t, t], f: [x, y + t, t, h / 2 - t], b: [x + w - t, y + t, t, h / 2 - t], e: [x, y + h / 2, t, h / 2 - t], c: [x + w - t, y + h / 2, t, h / 2 - t] };
    for (const k of "abcdefg") { c.fillStyle = on.includes(k) ? "#ff3b2f" : "#2a0d0c"; const [sx, sy, sw, sh] = seg[k]; c.fillRect(sx, sy, sw, sh); }
  };
  c.shadowColor = "#ff2a1a"; c.shadowBlur = 6;
  BANGCHAK_PRICES.forEach(([, , , price], i) => {
    const y = 106 + i * 112, digits = price.replace(".", ""); let x = 18;
    digits.split("").forEach((ch, j) => { digit(ch, x, y, 46, 80); x += 54; if (j === 1) { c.fillStyle = "#ff3b2f"; c.fillRect(x - 6, y + 70, 8, 10); x += 6; } });
  });
});

/** จอตู้จ่าย: บาท / ลิตร / ราคาต่อลิตร ตัวเลข LED */
const dispenserLedTex = () => tex(256, 160, (c) => {
  c.fillStyle = "#0b0d10"; c.fillRect(0, 0, 256, 160); c.textAlign = "right"; c.textBaseline = "middle";
  for (const [y, v, lab] of [[30, "1,000.00", "บาท"], [80, "31.31", "ลิตร"], [130, "31.94", "บาท/ลิตร"]] as const) { c.fillStyle = "#ff4a2a"; c.font = '700 40px "Geist Mono", monospace'; c.fillText(v, 196, y); c.fillStyle = "#9aa0a6"; c.font = FONT(18, 500); c.textAlign = "left"; c.fillText(lab, 202, y); c.textAlign = "right"; }
});
/** จอเมนูหลังเคาน์เตอร์ (เรืองแสง): แถบหัวสีร้าน + ภาพอาหารเป็นช่องสี + ราคา */
const menuTex = (title: string, bg: string) => tex(512, 128, (c) => {
  c.fillStyle = "#16181b"; c.fillRect(0, 0, 512, 128); c.fillStyle = bg; c.fillRect(0, 0, 512, 34); c.fillStyle = "#ffffff"; c.font = FONT(24); c.textBaseline = "middle"; c.fillText(title, 12, 18);
  const food = ["#d9a05b", "#c0392b", "#f1c40f", "#e67e22", "#8e5a3a", "#27ae60"];
  for (let i = 0; i < 6; i++) { const x = 8 + i * 84; c.fillStyle = food[i]; c.beginPath(); c.arc(x + 38, 72, 24, 0, Math.PI * 2); c.fill(); c.fillStyle = "#ffffff"; c.font = FONT(16, 500); c.fillText(`${59 + i * 20}.-`, x + 20, 112); }
});
/** โลโก้ Lemon Farm: ต้นอ่อนเขียวสองใบบนพื้นครีม ตัวอักษร lemon farm */
const lemonLogoTex = () => tex(256, 256, (c) => {
  c.fillStyle = "#f6f1e4"; c.beginPath(); c.arc(128, 128, 126, 0, Math.PI * 2); c.fill(); c.fillStyle = "#8cc63f";
  c.beginPath(); c.ellipse(100, 92, 34, 16, -0.6, 0, Math.PI * 2); c.fill(); c.beginPath(); c.ellipse(156, 86, 38, 18, 0.5, 0, Math.PI * 2); c.fill(); c.fillRect(124, 92, 8, 60);
  c.fillStyle = "#4a3a2a"; c.textAlign = "center"; c.font = FONT(40, 600); c.fillText("lemon", 128, 186); c.fillText("farm", 128, 226);
});
/** โลโก้ Cafe Amazon: วงกลมเขียวเข้ม นกสีขาวเรียบ */
const amazonLogoTex = () => tex(256, 256, (c) => {
  c.fillStyle = "#1b5a3a"; c.beginPath(); c.arc(128, 128, 126, 0, Math.PI * 2); c.fill(); c.fillStyle = "#ffffff";
  c.beginPath(); c.moveTo(70, 140); c.quadraticCurveTo(128, 60, 190, 100); c.quadraticCurveTo(140, 110, 120, 160); c.closePath(); c.fill();
  c.font = FONT(30, 600); c.textAlign = "center"; c.fillText("café amazon", 128, 210);
});
/** หัวตู้จ่าย "Gasohol S · EVO" พื้นเขียวเข้ม */
const evoHeaderTex = () => tex(256, 80, (c) => { c.fillStyle = "#24402a"; c.fillRect(0, 0, 256, 80); c.fillStyle = "#ffffff"; c.font = FONT(16, 500); c.textBaseline = "middle"; c.fillText("Gasohol S", 10, 40); c.fillStyle = "#8cc63f"; c.font = 'italic 800 52px "Geist", sans-serif'; c.fillText("EVO", 110, 44); });
/** ตัวอักษร LED ขาว Lemon Farm บนผนังชมพูอิฐ */
const lemonLedTex = () => tex(1024, 220, (c) => {
  c.fillStyle = "#b5776b"; c.fillRect(0, 0, 1024, 220); c.fillStyle = "#f6fbff"; c.shadowColor = "#ffffff"; c.shadowBlur = 10; c.textAlign = "center"; c.textBaseline = "middle";
  c.font = 'italic 700 118px "Noto Sans Thai", "Geist", cursive'; c.fillText("Lemon Farm", 512, 92); c.font = FONT(44, 600); c.fillText("Organic & Sustainable", 512, 180);
});
/** หน้าร้าน KFC: แผ่นแดงเข้ม แถบ III ตัวอักษร KFC ขาว ป้ายถังผู้พัน */
const kfcFacadeTex = () => tex(1024, 240, (c) => {
  c.fillStyle = "#9e1b2a"; c.fillRect(0, 0, 1024, 240); c.strokeStyle = "#7d1420"; c.lineWidth = 3; for (let x = 0; x < 1024; x += 128) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 240); c.stroke(); }
  c.fillStyle = "#ffffff"; c.shadowColor = "#ffffff"; c.shadowBlur = 8; for (let i = 0; i < 3; i++) c.fillRect(70 + i * 34, 30, 20, 120);
  c.font = '800 130px "Geist", sans-serif'; c.textBaseline = "middle"; c.fillText("KFC", 560, 110); c.shadowBlur = 0;
  c.fillStyle = "#ffffff"; c.fillRect(250, 40, 150, 170); c.fillStyle = "#c8102e"; c.fillRect(262, 40, 22, 170); c.fillRect(366, 40, 22, 170);
  c.fillStyle = "#1c1f24"; c.beginPath(); c.arc(325, 105, 32, 0, Math.PI * 2); c.stroke(); c.lineWidth = 4; for (const x of [312, 338]) { c.beginPath(); c.arc(x, 100, 9, 0, Math.PI * 2); c.stroke(); } c.beginPath(); c.moveTo(310, 160); c.lineTo(325, 152); c.lineTo(340, 160); c.lineTo(340, 146); c.lineTo(325, 152); c.lineTo(310, 146); c.fill();
});
/** ป้ายเงินติดล้อบนขอบหลังคา: พื้นน้ำเงิน โลโก้ S แดง-น้ำเงินในวงกลมขาว */
const ngernLogo = (c: CanvasRenderingContext2D, x: number, y: number, r: number) => { c.fillStyle = "#ffffff"; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); c.lineWidth = r * 0.28; c.strokeStyle = "#e1252b"; c.beginPath(); c.arc(x, y - r * 0.25, r * 0.4, Math.PI * 0.9, Math.PI * 2.1); c.stroke(); c.strokeStyle = "#1f5fbf"; c.beginPath(); c.arc(x, y + r * 0.25, r * 0.4, -Math.PI * 0.1, Math.PI * 1.1); c.stroke(); };
const ngernSignTex = () => tex(1024, 240, (c) => { c.fillStyle = "#1f5fbf"; c.fillRect(0, 0, 1024, 240); ngernLogo(c, 170, 120, 80); c.fillStyle = "#ffffff"; c.font = FONT(110); c.textBaseline = "middle"; c.fillText("เงินติดล้อ", 290, 126); });
/** ป้ายใหญ่บนหลังคา: สินเชื่อเงินด่วน */
const ngernBoardTex = () => tex(512, 420, (c) => {
  c.fillStyle = "#1f5fbf"; c.fillRect(0, 0, 512, 420); c.fillStyle = "#e1252b"; c.fillRect(0, 0, 512, 170); c.fillStyle = "#ffffff"; c.textAlign = "center"; c.font = FONT(74); c.fillText("สินเชื่อ", 256, 72); c.fillText("เงินด่วน", 256, 152);
  c.font = FONT(34, 600); c.textAlign = "left"; ["รถทุกประเภท", "ประกันผ่อนสด", "พ.ร.บ."].forEach((t, i) => c.fillText("✓ " + t, 90, 220 + i * 44)); c.fillStyle = "#e8d23a"; c.fillRect(90, 350, 330, 50); c.fillStyle = "#1c1f24"; c.textAlign = "center"; c.fillText("ไม่ง้อคนค้ำ", 256, 386);
});
const ngernFlagTex = () => tex(96, 384, (c) => { c.fillStyle = "#1f5fbf"; c.fillRect(0, 0, 96, 384); ngernLogo(c, 48, 50, 34); c.save(); c.translate(48, 230); c.rotate(Math.PI / 2); c.fillStyle = "#ffffff"; c.font = FONT(40); c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("เงินติดล้อ", 0, 0); c.restore(); });
/** ป้ายเจ๊แดง: พื้นขาว รูปหน้าเจ๊แดงในวงกลมชมพู ชื่อร้านสีแดง สโลแกนน้ำเงิน */
const jaedangSignTex = () => tex(1024, 240, (c) => {
  c.fillStyle = "#ffffff"; c.fillRect(0, 0, 1024, 240); c.fillStyle = "#f2a7a0"; c.beginPath(); c.arc(140, 120, 100, 0, Math.PI * 2); c.fill();
  // ผมทรงบ็อบสีแดงคลุมศีรษะลงข้างแก้ม · หน้า ตา คิ้ว ปากยิ้ม (ลายเส้นแดงบนพื้นชมพูแบบโลโก้จริง)
  c.fillStyle = "#e04a3c"; c.beginPath(); c.ellipse(140, 104, 64, 70, 0, 0, Math.PI * 2); c.fill();
  c.fillStyle = "#fde3d6"; c.beginPath(); c.ellipse(140, 126, 44, 52, 0, 0, Math.PI * 2); c.fill(); c.fillStyle = "#e04a3c"; c.beginPath(); c.ellipse(128, 78, 46, 22, -0.25, 0, Math.PI * 2); c.fill();
  c.strokeStyle = "#c0392b"; c.lineWidth = 4; for (const x of [124, 158]) { c.beginPath(); c.arc(x, 118, 5, 0, Math.PI * 2); c.stroke(); c.beginPath(); c.moveTo(x - 10, 104); c.lineTo(x + 10, 102); c.stroke(); }
  c.beginPath(); c.arc(141, 146, 15, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke(); c.fillStyle = "#fde3d6"; c.fillRect(124, 172, 34, 30);
  c.fillStyle = "#e1252b"; c.font = FONT(120); c.textBaseline = "middle"; c.fillText("เจ๊แดง", 290, 104); c.font = FONT(44, 600); c.fillStyle = "#1f5fbf"; c.fillText("สามย่าน", 670, 60); c.fillText("ตำนานความอร่อยแห่งสามย่าน", 290, 198);
});
/** ป้าย COCKPIT ตัวอักษรน้ำเงินเข้มบนพื้นเหลือง + โทร 1369 */
const cockpitTex = () => tex(1024, 180, (c) => {
  c.fillStyle = "#f3c51c"; c.fillRect(0, 0, 1024, 180); c.fillStyle = "#1d2a44"; c.font = '800 130px "Geist", sans-serif'; c.textBaseline = "middle"; c.fillText("COCKPIT", 20, 96);
  c.fillStyle = "#d8262b"; c.beginPath(); c.arc(700, 96, 40, 0, Math.PI * 2); c.fill(); c.fillStyle = "#ffffff"; c.font = FONT(44); c.textAlign = "center"; c.fillText("☎", 700, 98); c.fillStyle = "#1d2a44"; c.textAlign = "left"; c.font = '800 96px "Geist", sans-serif'; c.fillText("1369", 760, 100);
});
/** ไอคอนบริการกรอบแดง (ยาง ช่วงล่าง แบตเตอรี่ เบรก ถ่ายน้ำมัน) */
const cockpitIconsTex = () => tex(800, 100, (c) => {
  c.fillStyle = "#f3c51c"; c.fillRect(0, 0, 800, 100);
  ["ยาง", "ช่วงล่าง", "แบต", "เบรก", "น้ำมันเครื่อง"].forEach((t, i) => { const x = 10 + i * 158; c.fillStyle = "#d8262b"; c.fillRect(x, 8, 148, 84); c.fillStyle = "#ffffff"; c.fillRect(x + 6, 14, 136, 50); c.fillStyle = "#d8262b"; c.beginPath(); c.arc(x + 74, 39, 18, 0, Math.PI * 2); c.fill(); c.fillStyle = "#ffffff"; c.font = FONT(22); c.textAlign = "center"; c.fillText(t, x + 74, 82); });
});
const cockpitVertTex = () => tex(80, 400, (c) => { c.clearRect(0, 0, 80, 400); c.fillStyle = "#1e2124"; c.fillRect(0, 0, 80, 400); c.save(); c.translate(40, 200); c.rotate(Math.PI / 2); c.fillStyle = "#f3c51c"; c.font = '800 64px "Geist", sans-serif'; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("COCKPIT", 0, 0); c.restore(); });
/** ป้ายผ้าโปรโมชันยางแดง */
const tireBannerTex = () => tex(600, 90, (c) => { c.fillStyle = "#d8262b"; c.fillRect(0, 0, 600, 90); c.fillStyle = "#ffffff"; c.font = '800 40px "Geist", sans-serif'; c.textBaseline = "middle"; c.fillText("BRIDGESTONE", 20, 32); c.font = FONT(30); c.fillText("ลดสูงสุด 4,000 บาท", 20, 70); });
/** ป้ายชนิดน้ำมันของเกาะ 1–3 */
const fuelTagTex = () => [0, 1, 2].map(fuelTag1);
/** ตัวอักษร KFC สีแดงบนพื้นโปร่ง (บนหลังคา) */
const kfcWordTex = () => tex(512, 96, (c) => { c.clearRect(0, 0, 512, 96); c.fillStyle = "#e4002b"; c.font = FONT(84); c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("KFC", 256, 52); });
/** ป้ายกลม Inthanin (พื้นดำ ดอกไม้แดง ตัวอักษรขาว) */
const inthaninTex = () => tex(256, 256, (c) => {
  c.fillStyle = "#1e2124"; c.beginPath(); c.arc(128, 128, 126, 0, Math.PI * 2); c.fill(); c.fillStyle = "#e01e2b";
  for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; c.beginPath(); c.ellipse(128 + Math.cos(a) * 34, 100 + Math.sin(a) * 34, 26, 14, a, 0, Math.PI * 2); c.fill(); }
  c.fillStyle = "#ffffff"; c.font = FONT(44, 600); c.textAlign = "center"; c.fillText("Inthanin", 128, 196);
});

/** โลโก้กลม Gateaux House: วงชมพูเข้ม ขอบขาว ขนมปังสีครีมกลางวง ตัวอักษร GATEAUX / HOUSE โค้งตามวง (รูปผู้ใช้ 2569-10-16) */
const gateauxLogo = (c: CanvasRenderingContext2D, x: number, y: number, r: number) => {
  c.fillStyle = "#ffffff"; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); c.fillStyle = "#e0345f"; c.beginPath(); c.arc(x, y, r * 0.92, 0, Math.PI * 2); c.fill();
  c.fillStyle = "#fbe9df"; for (const [dx, dy, rr] of [[-0.28, 0.06, 0.2], [0, -0.02, 0.24], [0.28, 0.06, 0.2], [-0.12, 0.2, 0.16], [0.14, 0.2, 0.16]] as const) { c.beginPath(); c.ellipse(x + dx * r, y + dy * r, rr * r, rr * r * 0.62, 0, 0, Math.PI * 2); c.fill(); }
  c.fillStyle = "#ffffff"; c.font = FONT(Math.round(r * 0.24), 800); c.textAlign = "center"; c.textBaseline = "middle";
  const arc = (t: string, a0: number, a1: number, rr: number, flip: boolean) => [...t].forEach((ch, i) => { const a = a0 + ((a1 - a0) * (i + 0.5)) / t.length; c.save(); c.translate(x + Math.cos(a) * rr, y + Math.sin(a) * rr); c.rotate(a + (flip ? -Math.PI / 2 : Math.PI / 2)); c.fillText(ch, 0, 0); c.restore(); });
  arc("GATEAUX", -Math.PI * 0.86, -Math.PI * 0.14, r * 0.68, false); arc("HOUSE", Math.PI * 0.78, Math.PI * 0.22, r * 0.68, true);
  c.textAlign = "left";
};
/** ป้ายหน้าร้าน Gateaux House: พื้นขาว โลโก้กลม + ตัวเขียน "Gateaux House" สีแดงชมพู + "กาโตว์เฮ้าส์" ตัวเล็ก */
const gateauxSignTex = () => tex(1024, 220, (c) => {
  c.fillStyle = "#f7f7f5"; c.fillRect(0, 0, 1024, 220); gateauxLogo(c, 112, 110, 98);
  c.fillStyle = "#d8264b"; c.shadowColor = "rgba(120,0,20,0.35)"; c.shadowOffsetX = 3; c.shadowOffsetY = 4; c.font = 'italic 700 112px "Brush Script MT", "Segoe Script", cursive'; c.textBaseline = "middle"; c.fillText("Gateaux House", 232, 124);
  c.shadowColor = "transparent"; c.font = FONT(30, 600); c.fillText("กาโตว์เฮ้าส์", 820, 42);
});
const gateauxBadgeTex = () => tex(256, 256, (c) => { c.clearRect(0, 0, 256, 256); c.fillStyle = "#f4f4f2"; c.fillRect(0, 0, 256, 256); gateauxLogo(c, 128, 128, 120); });
/** ผนังแดงลายต้นไม้ (มุมนั่งทานในร้าน) — กิ่งก้านแดงเข้มบนพื้นแดง */
const treeWallTex = () => tex(512, 256, (c) => {
  c.fillStyle = "#d23a48"; c.fillRect(0, 0, 512, 256); c.strokeStyle = "#b02a38"; c.fillStyle = "#b02a38"; c.lineCap = "round";
  let sd = 11; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const branch = (x: number, y: number, a: number, len: number, w: number) => { if (len < 6) { c.beginPath(); c.arc(x, y, 3 + r() * 3, 0, Math.PI * 2); c.fill(); return; } const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len; c.lineWidth = w; c.beginPath(); c.moveTo(x, y); c.lineTo(x2, y2); c.stroke(); branch(x2, y2, a - 0.45 - r() * 0.2, len * 0.7, w * 0.68); branch(x2, y2, a + 0.4 + r() * 0.2, len * 0.68, w * 0.68); };
  for (const x of [120, 380]) branch(x, 256, -Math.PI / 2, 70, 9);
});
/** ป้ายตั้งพื้นหน้าร้าน (เมนูขนม) */
const gateauxStandTex = () => tex(128, 192, (c) => { c.fillStyle = "#ffffff"; c.fillRect(0, 0, 128, 192); gateauxLogo(c, 64, 40, 30); c.fillStyle = "#d8264b"; c.font = FONT(18); c.textAlign = "center"; c.fillText("ขนมปังอบใหม่", 64, 96); c.fillStyle = "#555"; c.font = FONT(14, 500); ["ครัวซองต์ 35.-", "ชิฟฟอน 65.-", "เค้กชิ้น 75.-"].forEach((t, i) => c.fillText(t, 64, 126 + i * 22)); });

/** สี่เหลี่ยมมุมมนบนพื้น (x, z) เป็น Shape ของ three — ExtrudeGeometry ที่หมุน −90° รอบ x: แกน y ของ Shape = −z ของโลก */
function roundRect(p: THREE.Shape | THREE.Path, x0: number, z0: number, x1: number, z1: number, r: number) {
  p.moveTo(x0 + r, -z0); p.lineTo(x1 - r, -z0); p.quadraticCurveTo(x1, -z0, x1, -z0 - r); p.lineTo(x1, -z1 + r); p.quadraticCurveTo(x1, -z1, x1 - r, -z1);
  p.lineTo(x0 + r, -z1); p.quadraticCurveTo(x0, -z1, x0, -z1 + r); p.lineTo(x0, -z0 - r); p.quadraticCurveTo(x0, -z0, x0 + r, -z0);
}
/** แผ่นมุมมนหนา h ที่ระดับ y0 (มีรู = วงแหวน) */
function slab(x0: number, z0: number, x1: number, z1: number, r: number, h: number, y0: number, hole?: number) {
  const s = new THREE.Shape(); roundRect(s, x0, z0, x1, z1, r);
  if (hole) { const p = new THREE.Path(); roundRect(p, x0 + hole, z0 + hole, x1 - hole, z1 - hole, Math.max(0.2, r - hole)); s.holes.push(p); }
  return new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 10 }).rotateX(-Math.PI / 2).translate(0, y0, 0);
}

/** สีของปั๊ม [กลางวัน, กลางคืน] — ใช้ทั้งตัวปั้นและตาราง BANGCHAK_FINISH (โหมด Ultra เลือกลายผิว/ความมันจากสี เหมือนผิวอาคาร 115) */
const palette = (dark: boolean) => ({
    green: dark ? 0x4d7f2a : 0x7cc242, deep: dark ? 0x2a4a1c : 0x3f8a2b, orange: dark ? 0x7a4318 : 0xee7d2b, white: dark ? 0x8f9290 : 0xf3f4f1, under: dark ? 0x9a9d9a : 0xfbfbf8,
    concrete: dark ? 0x45484a : 0xbfc2be, asphalt: dark ? 0x2c2f32 : 0x8a8e92, mark: dark ? 0x9a9c98 : 0xf2f2ee, steel: dark ? 0x7f8488 : 0xd9dde0, frame: dark ? 0x55595c : 0xb5b9bc,
    black: 0x1e2124, red: dark ? 0x7a2622 : 0xd8382f, tile: dark ? 0x5c5a56 : 0xc9c3b8, soffit: dark ? 0x8a8c8a : 0xf6f6f2, paver: dark ? 0x3e4143 : 0x8f9396, bush: dark ? 0x22401f : 0x4f8f3a,
    gold: dark ? 0x7a6230 : 0xd6ab4a, soil: dark ? 0x2a2420 : 0x6b5a48, panel: dark ? 0x6c6e70 : 0xd3d4d2, membrane: dark ? 0xb4b6b3 : 0xfafaf7, wood: dark ? 0x5a4330 : 0xb98757, woodDark: dark ? 0x3e2e22 : 0x8a6240,
    kfcRed: dark ? 0x6a1a1c : 0xc8102e, pump: dark ? 0x909391 : 0xf6f7f4, kfcDeep: dark ? 0x4a1016 : 0x9e1b2a, lemonWall: dark ? 0x5a3a34 : 0xb5776b, brick: dark ? 0x4a3a32 : 0x9d7a66, dimsum: dark ? 0x6e1a1e : 0xd6242c,
    // Gateaux House: ไม้อ่อนสีครีม (กรอบหน้าร้าน แท่นวางขนม) · พื้นไม้โอ๊กอ่อน · ผนังแดงลายต้นไม้ · ขนมปังอบสีทอง
    oak: dark ? 0x6a5a44 : 0xe3c89a, oakFloor: dark ? 0x5e4c38 : 0xd8b583, gtxRed: dark ? 0x5e1820 : 0xd23a48, bread: dark ? 0x6e4a26 : 0xd29a52, crust: dark ? 0x5a3618 : 0xb0702e,
});
/** ชนิดผิวของสีในปั๊ม (campus-env FINISH_BY_COLOR → ultra.ts FINISH): พื้นคอนกรีตเปียกสะท้อนได้ · แอสฟัลต์ใต้หลังคา · ทางเดินกระเบื้อง · ผนังปูนฉาบ · ตู้จ่าย/เสาเหล็กมันวาว */
export const BANGCHAK_FINISH: [finish: string, keys: (keyof ReturnType<typeof palette>)[]][] = [
  ["concrete", ["concrete", "panel"]], ["asphalt", ["asphalt"]], ["paving", ["tile", "paver"]], ["plaster", ["white", "soffit", "under"]], ["metal", ["steel", "frame", "green", "black", "kfcRed", "pump"]],
];
export const bangchakColors = palette;

/** ปั้นปั๊มทั้งแปลง (ผ่านตัวช่วยของ buildCampusProps — พิกัดในชิ้น) */
export function buildBangchak(k: BangchakKit) {
  const { box, cyl, lightAt, plane, glow, dark } = k, B = BANGCHAK, C = palette(dark);
  const geo = (color: number, g: THREE.BufferGeometry) => k.geo(color, g);
  /** กระจกหน้าร้านที่เว้นช่องประตูบานเลื่อนของร้านนี้ (BANGCHAK_DOORS — บานที่เลื่อนได้วาดใน campus-env) · กว้าง w ตามแนว z กลางที่ zc */
  const paneDoor = (kind: string, w: number, h: number, x: number, y0: number, zc: number, rotY: number) => {
    const d = BANGCHAK_DOORS.find((q) => q.kind === kind), a = zc - w / 2, b = zc + w / 2;
    if (!d || d.z - d.w / 2 < a || d.z + d.w / 2 > b) { k.pane(w, h, x, y0, zc, rotY); return; }
    for (const [p, q] of [[a, d.z - d.w / 2], [d.z + d.w / 2, b]]) if (q - p > 0.05) k.pane(q - p, h, x, y0, (p + q) / 2, rotY);
  };
  // ── พื้น: คอนกรีตทั้งแปลง (แผ่นคอนกรีตมีรอยต่อ) · ใต้หลังคาหัวจ่ายแอสฟัลต์ ──
  box(40, 0.05, 250, 0, -0.04, 0, C.concrete, true);
  for (let z = -120; z < 125; z += 6) box(40, 0.01, 0.05, 0, 0.012, z, C.frame, true);
  const cp = B.canopy, cx = (cp.x0 + cp.x1) / 2;
  box(cp.x1 - cp.x0 + 6, 0.02, cp.z1 - cp.z0 + 4, cx, 0.01, (cp.z0 + cp.z1) / 2, C.asphalt, true);

  // ── หลังคาหัวจ่าย: แผ่นใต้หลังคาขาว + ขอบเขียวหนา 1.2 ม. (วงแหวนมุมมน) + เส้นส้มล่าง + ขอบบนขาว ──
  geo(C.soffit, slab(cp.x0 + 0.15, cp.z0 + 0.15, cp.x1 - 0.15, cp.z1 - 0.15, cp.r - 0.15, 0.12, cp.top));
  geo(C.green, slab(cp.x0, cp.z0, cp.x1, cp.z1, cp.r, 1.2, cp.top, 0.22));
  geo(C.orange, slab(cp.x0 - 0.03, cp.z0 - 0.03, cp.x1 + 0.03, cp.z1 + 0.03, cp.r + 0.03, 0.13, cp.top - 0.02, 0.26));
  geo(C.white, slab(cp.x0 + 0.2, cp.z0 + 0.2, cp.x1 - 0.2, cp.z1 - 0.2, cp.r - 0.2, 0.08, cp.top + 1.1));
  // โลโก้บางจากบนขอบหลังคาสองด้าน (หน้าและหลัง) + แผ่นสแตนเลสวงรีและโคมดาวน์ไลท์ใต้หลังคา
  const logo = logoTex();
  plane(logo, 1.1, 1.1, cp.x1 - 1.6, cp.top + 0.6, cp.z0 - 0.02, Math.PI); plane(logo, 1.1, 1.1, cp.x0 + 1.6, cp.top + 0.6, cp.z1 + 0.02, 0);
  for (const iz of B.island.zs) {
    geo(C.steel, new THREE.CircleGeometry(1, 28).scale(2.4, 1.3, 1).rotateX(Math.PI / 2).translate(cx - 2.2, cp.top - 0.01, iz + 1.6));
    for (const [dx, dz] of [[2.5, -3], [2.5, 3], [-3.5, -3.2]] as const) box(0.7, 0.03, 0.3, cx + dx, cp.top - 0.03, iz + dz, C.frame);
    lightAt(cx, cp.top - 0.2, iz, 8);
  }

  // ── เกาะหัวจ่าย 3 เกาะ (วางขวาง ยาวตาม x) ใต้เสา 1-2-3 ──
  const I = B.island, hl = I.len / 2, fuel = fuelTagTex(), nums = [islandNo(1), islandNo(2), islandNo(3)], dispTex = dispenserLedTex(), evoTex = evoHeaderTex();
  I.zs.forEach((iz, n) => {
    // ฐานเกาะ: ขอบขาวสูง 0.18 คาดเขียว ปลายโค้ง
    geo(C.white, slab(I.x - hl, iz - 0.7, I.x + hl, iz + 0.7, 0.68, 0.18, 0)); geo(C.green, slab(I.x - hl + 0.05, iz - 0.65, I.x + hl - 0.05, iz + 0.65, 0.6, 0.03, 0.18));
    // เสาหลังคา: ขาว บานเข้าหาหลังคา (กว้างตาม z) แถบเขียวบิดด้านหนึ่ง เลขเกาะสองหน้า
    box(0.75, cp.top - 2.0, 0.75, I.x, 0.21, iz, C.white);
    geo(C.white, new THREE.CylinderGeometry(1, 0.53, 1.8, 4).rotateY(Math.PI / 4).scale(0.75, 1, 1.9).translate(I.x, cp.top - 0.9, iz));
    box(0.08, cp.top - 0.6, 0.3, I.x + 0.4, 0.21, iz - 0.12, C.green);
    for (const sz of [-1, 1]) plane(nums[n], 0.36, 0.5, I.x, cp.top - 1.2, iz + sz * 0.39 + sz * 0.3, sz < 0 ? Math.PI : 0);
    // ป้ายชนิดน้ำมันบนแขนเสา (เลขช่องจ่ายหัวท้าย) หันหน้าสองฝั่ง
    box(4.6, 0.75, 0.16, I.x, 3.15, iz, C.green); for (const sz of [-1, 1]) plane(fuel[n], 4.4, 0.6, I.x, 3.52, iz + sz * 0.09, sz < 0 ? Math.PI : 0);
    // ตู้จ่าย 2 ตู้ (สายสองฝั่ง): ฐานเทา ตัวขาวสูง 2.3 ม. หน้าจอดำสองชั้น หัวจ่าย 3 หัวต่อฝั่ง สายห้อยเป็นวง ครอบบนเขียว
    // ตู้จ่าย 2 ตู้ แบบ EVO (รูป 2569-10-16): โครงขาวเปิดกลาง เสาข้างสองต้น หัวป้าย "EVO" สีเขียวเข้มบนสุด · กลางตู้จอ LED และปุ่มเลือกน้ำมัน
    // ล่างเป็นช่องเสียบหัวจ่ายสีตามน้ำมัน (ส้ม E20 · เขียว 91 · ฟ้า 95 · กรมท่า ดีเซล) สายดำห้อยจากคานบนลงหัวจ่าย · สองฝั่งเติมได้
    for (const dx of [-1.9, 1.9]) {
      const x = I.x + dx;
      box(1.25, 0.12, 0.72, x, 0.18, iz, C.frame);
      for (const ex of [-0.58, 0.58]) box(0.12, 2.45, 0.6, x + ex, 0.3, iz, C.pump);
      box(1.3, 0.12, 0.62, x, 2.75, iz, C.pump); box(1.3, 0.42, 0.66, x, 2.87, iz, C.deep); for (const sz of [-1, 1]) plane(evoTex, 1.2, 0.38, x, 3.08, iz + sz * 0.335, sz < 0 ? Math.PI : 0);
      box(1.05, 0.75, 0.42, x, 1.15, iz, C.pump); box(1.05, 0.85, 0.42, x, 0.3, iz, C.pump);
      for (const sz of [-1, 1]) {
        const fz = iz + sz * 0.215, ry = sz < 0 ? Math.PI : 0;
        k.glow(dispTex, 0.5, 0.3, x + 0.12, 1.62, fz + sz * 0.005, ry); box(0.95, 0.12, 0.02, x, 1.34, fz, C.white);
        for (let b = 0; b < 4; b++) box(0.2, 0.1, 0.02, x - 0.32 + b * 0.21, 1.86, fz + sz * 0.005, [0xe4572e, 0x1f9a6e, 0x2a7fd0, 0x1f3f7a][b]);
        for (let b = 0; b < 4; b++) {
          const hx = x - 0.36 + b * 0.24, col = [0xe4572e, 0x1f9a6e, 0x2a7fd0, 0x1f3f7a][b];
          box(0.18, 0.42, 0.04, hx, 0.55, fz + sz * 0.01, col); box(0.07, 0.22, 0.12, hx, 0.62, fz + sz * 0.07, col);
          cyl(0.016, 1.9, hx + 0.04, 0.82, fz + sz * 0.16, C.black); geo(C.black, new THREE.TorusGeometry(0.16, 0.016, 5, 10, Math.PI).rotateZ(Math.PI).translate(hx + 0.04, 0.5, fz + sz * 0.16));
        }
      }
    }
    // ถังเขียวทรงโคมบนเสา (ถังน้ำเช็ดกระจก) และเสากันชนแดงขาวรูปตัว U ที่ปลายเกาะ · ถังขยะขาว
    for (const sx of [-1, 1]) {
      const ex = I.x + sx * (hl - 0.35);
      cyl(0.04, 0.95, ex, 0.18, iz + 0.25, C.frame); geo(C.green, new THREE.CylinderGeometry(0.28, 0.28, 0.55, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).translate(ex, 1.18, iz + 0.25));
      for (const dz of [-0.35, 0.35]) cyl(0.055, 0.82, I.x + sx * (hl + 0.3), 0, iz + dz, C.red);
      geo(C.red, new THREE.TorusGeometry(0.35, 0.055, 6, 12, Math.PI).rotateY(Math.PI / 2).translate(I.x + sx * (hl + 0.3), 0.82, iz)); box(0.12, 0.18, 0.7, I.x + sx * (hl + 0.3), 0.42, iz, C.white);
      cyl(0.2, 0.55, ex, 0.18, iz - 0.3, C.white);
    }
    // ชั้นวางน้ำมันเครื่องขาวข้างเสา
    box(0.5, 1.0, 0.4, I.x + 0.75, 0.18, iz + 0.35, C.white);
  });
  // ตู้พนักงานเก็บเงิน: ขาว ขอบเขียวมุมโค้ง หน้าต่างกระจกบานยาว เคาน์เตอร์ ลายใบไม้เขียวข้างตู้
  { const kx = B.kiosk.x, kz = B.kiosk.z, leaf = leafTex();
    box(1.8, 0.12, 1.6, kx, 0.18, kz, C.frame); box(1.7, 2.3, 1.5, kx, 0.3, kz, C.white); geo(C.green, slab(kx - 0.92, kz - 0.82, kx + 0.92, kz + 0.82, 0.3, 0.14, 2.6));
    for (const sz of [-1, 1]) { box(1.3, 0.8, 0.03, kx, 1.25, kz + sz * 0.76, k.glass); box(1.5, 0.05, 0.25, kx, 1.15, kz + sz * 0.88, C.white); }
    for (const sx of [-1, 1]) plane(leaf, 1.0, 1.2, kx + sx * 0.86, 1.3, kz, (sx * Math.PI) / 2); }
  // เส้นช่องเติมสองฝั่งเกาะ (กรอบมุมโค้ง)
  for (const iz of I.zs) for (const sz of [-1, 1]) { box(6, 0.012, 0.1, I.x, 0.03, iz + sz * 3.9, C.mark, true); for (const dx of [-3, 3]) box(0.1, 0.012, 3.2, I.x + dx, 0.03, iz + sz * 2.3, C.mark, true); }

  // ── หน้าปั๊ม: เกาะกลาง (กระบะต้นไม้ ป้ายร้านกลม) ระหว่างทางเข้า (+x) กับทางออก (−x) · ขอบทางแดงขาว ──
  const md = B.median, mx = (md.x0 + md.x1) / 2, mw = md.x1 - md.x0, mdd = md.z1 - md.z0;
  box(mw, 0.16, mdd, mx, 0, (md.z0 + md.z1) / 2, C.paver);
  for (let i = 0; i * 1.2 < 2 * (mw + mdd); i++) {
    const t = i * 1.2, col = i % 2 ? C.white : C.red;
    if (t < mw) box(1.2, 0.2, 0.22, md.x0 + t + 0.6, 0, md.z0, col); else if (t < mw + mdd) box(0.22, 0.2, 1.2, md.x1, 0, md.z0 + (t - mw) + 0.6, col);
    else if (t < 2 * mw + mdd) box(1.2, 0.2, 0.22, md.x1 - (t - mw - mdd) - 0.6, 0, md.z1, col); else box(0.22, 0.2, 1.2, md.x0, 0, md.z1 - (t - 2 * mw - mdd) - 0.6, col);
  }
  box(mw - 0.6, 0.55, 3.2, mx, 0.16, md.z1 - 1.9, C.panel); box(mw - 0.8, 0.05, 3.0, mx, 0.71, md.z1 - 1.9, C.soil);
  for (const [x, z, r] of [[-0.2, -120.4, 0.75], [1.2, -119.8, 0.9], [3.2, -120.2, 0.7], [5.4, -119.8, 0.75], [2.2, -121.2, 0.5]] as const) geo(C.bush, new THREE.SphereGeometry(r, 10, 8).translate(x, 0.71 + r * 0.75, z));
  for (let i = 0; i < 12; i++) { const x = md.x0 + 0.5 + i * ((mw - 1) / 11), z = md.z1 - 3.3 + (i % 2) * 0.35, h = 1.1 + (i % 3) * 0.25; cyl(0.03, h, x, 0.71, z, C.white); geo(i % 4 === 1 ? C.red : C.white, new THREE.CylinderGeometry(0.24, 0.24, 0.05, 16).rotateX(Math.PI / 2).translate(x, 0.71 + h + 0.2, z)); }
  for (const [x, t] of [[13.6, arrowTex("<", "เข้า")], [-8.6, arrowTex(">", "ออก")]] as const) { box(0.9, 0.12, 0.9, x, 0, -124.2, C.green); box(0.1, 1.5, 0.75, x, 0.12, -124.2, C.green); for (const s of [-1, 1]) plane(t, 0.7, 1.4, x + s * 0.06, 0.85, -124.2, (s * Math.PI) / 2); }
  for (const [x0, x1] of [[13, 20], [-20, -8]] as const) for (let x = x0; x < x1; x += 1.2) box(1.2, 0.2, 0.3, x + 0.6, 0, -124.8, Math.round((x - x0) / 1.2) % 2 ? C.white : C.red);
  // ── ป้ายสัญลักษณ์สูง ~14 ม. หันหน้า ±x: โครงเหล็กเขียว + ค้ำเฉียง · หัวโลโก้ + ป้ายร้าน ──
  const py = B.pylon, legY = 7.4;
  box(0.45, 14.6, 0.45, py.x, 0.16, py.z - 1.75, C.green); box(0.4, legY, 0.4, py.x, 0.16, py.z + 1.55, C.green);
  for (const y of [2.2, 4.6]) { box(0.25, 0.22, 3.1, py.x, y, py.z - 0.1, C.green); geo(C.green, new THREE.BoxGeometry(0.2, 0.18, 3.6).rotateX(0.62).translate(py.x, y + 1.2, py.z - 0.1)); }
  box(0.5, 6.9, 3.5, py.x, legY + 0.16, py.z, C.white);
  const tenants: [THREE.Texture, number, number, number][] = [
    [tenantTex("Inthanin", "#3a3a3c"), 0, 10.0, 3.3], [tenantTex("KFC", "#c8102e"), -0.85, 8.95, 1.6], [tenantTex("Lemon Farm", "#1f6b3a", "#ffffff", "Organic"), 0.85, 8.95, 1.6],
    [tenantTex("De Fleur", "#e7a1b8", "#ffffff", "CLINIC"), -0.85, 7.95, 1.6], [tenantTex("เจ๊แดง", "#d33a2c"), 0.85, 7.95, 1.6],
  ];
  for (const s of [-1, 1]) {
    const rot = (s * Math.PI) / 2, xf = py.x + s * 0.26;
    plane(logo, 3.3, 3.3, xf, legY + 5.25, py.z, rot);
    for (const [t, dx, y, w] of tenants) plane(t, w, 0.95, xf, y + 0.16, py.z + (s > 0 ? -dx : dx), rot);
  }
  lightAt(py.x - 1, 1, py.z, 6);
  // ── ป้ายราคาน้ำมัน LED ~4 ม. ข้างทางออก (หันหน้า ±x) ──
  const pr = B.price, labels = priceLabels(), led = priceLed();
  box(0.45, 4.1, 1.9, pr.x, 0, pr.z, C.white); box(0.5, 4.25, 0.18, pr.x, 0, pr.z - 1.0, C.green); cyl(0.25, 0.5, pr.x, 3.95, pr.z - 0.95, C.green);
  for (const s of [-1, 1]) { const rot = (s * Math.PI) / 2, xf = pr.x + s * 0.235; plane(labels, 0.85, 3.0, xf, 2.05, pr.z + (s > 0 ? -0.42 : 0.42), rot); glow(led, 0.85, 3.0, xf, 2.05, pr.z + (s > 0 ? 0.42 : -0.42), rot); }
  // ── ศาลพระภูมิ ──
  const sh = B.shrine;
  box(1.4, 1.0, 1.4, sh.x, 0, sh.z, C.white); cyl(0.12, 0.9, sh.x, 1.0, sh.z, C.white); box(1.0, 0.9, 1.0, sh.x, 1.9, sh.z, C.gold);
  geo(C.gold, new THREE.ConeGeometry(0.75, 1.1, 4).rotateY(Math.PI / 4).translate(sh.x, 3.35, sh.z)); cyl(0.04, 0.5, sh.x, 3.9, sh.z, C.gold, 0.01);

  // ── ช่องจอดหน้าร้าน (ตั้งฉากกับแนวร้าน ลึก 5 ม. กว้าง 2.5) · ขอบกั้นล้อส้มขาว · รถตาม fill (หันหัวเข้าร้าน) · มอเตอร์ไซค์ช่วงห้องน้ำ ──
  // r = เลขแถวคงที่ (BANGCHAK_ROW) — campus-env ใช้หาว่าช่องไหนมีรถจอดให้ลูกค้าลงเดินเข้าร้าน
  const stalls = (r: number, xIn: number, xOut: number, z0: number, z1: number, moto = false) => {
    const dir = Math.sign(xOut - xIn);
    for (let z = z0 + 0.2, i = 0; z + 2.5 <= z1 + 0.01; z += 2.5, i++) {
      box(Math.abs(xOut - xIn), 0.012, 0.12, (xIn + xOut) / 2, 0.03, z, C.mark, true);
      const cz = z + 1.25;
      if (moto) { for (const dz of [-0.75, 0, 0.75]) if (k.filled(r, i * 3 + Math.round(dz / 0.75) + 1)) k.moto(xIn + dir * 1.2, cz + dz, dir > 0 ? Math.PI : 0, i); continue; }
      const wx = xIn + dir * 0.75; box(0.25, 0.14, 1.6, wx, 0, cz, C.orange); for (const dz of [-0.55, 0, 0.55]) box(0.26, 0.15, 0.2, wx, 0, cz + dz, C.white);
      if (k.filled(r, i)) k.car(xIn + dir * 2.65, cz, dir > 0 ? Math.PI : 0, (r * 7 + i * 3) % 11);
    }
    box(0.12, 0.012, 0.12, (xIn + xOut) / 2, 0.03, z1, C.mark, true);
  };

  // ── ข้างในร้าน (มองผ่านกระจกใสเห็น): ห้องโล่ง พื้น ผนังหลัง ผนังกั้น ฝ้า โคมเพดานสว่างเอง · ของตามชนิดร้าน ──
  const room = (xb: number, xf: number, z0: number, z1: number, h: number, wall: number, floor: number) => {
    const xc = (xb + xf) / 2, d = Math.abs(xf - xb), zc = (z0 + z1) / 2, sd = Math.sign(xf - xb);
    box(d, 0.05, z1 - z0, xc, 0.01, zc, floor, true); box(0.25, h, z1 - z0, xb + sd * 0.12, 0, zc, wall);
    for (const z of [z0 + 0.1, z1 - 0.1]) box(d, h, 0.2, xc, 0, z, C.white);
    box(d, 0.2, z1 - z0, xc, h - 0.2, zc, C.soffit);
    for (let z = z0 + 1.8; z < z1 - 1; z += 3) for (const f of [0.3, 0.7]) k.lit(1.1, 0.03, 0.55, xb + (xf - xb) * f, h - 0.24, z, 0xfff4dc);
  };
  /** โต๊ะทานข้าวสี่เหลี่ยม + เก้าอี้สี่ตัว */
  const table = (x: number, z: number, top: number, seat: number) => {
    box(0.8, 0.04, 0.8, x, 0.72, z, top); cyl(0.04, 0.72, x, 0, z, C.black);
    for (const [dx, dz] of [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]] as const) { box(0.4, 0.05, 0.4, x + dx, 0.44, z + dz, seat); for (const lx of [-0.16, 0.16]) box(0.03, 0.44, 0.03, x + dx + lx, 0, z + dz, C.black); box(dx ? 0.05 : 0.4, 0.42, dx ? 0.4 : 0.05, x + dx * 1.33, 0.47, z + dz * 1.33, seat); }
  };
  /** ร้านอาหาร: เคาน์เตอร์สีร้านชิดผนังหลัง จอเมนูเรืองแสงเหนือเคาน์เตอร์ ตู้แช่ โต๊ะเต็มร้าน */
  const dining = (xb: number, xf: number, z0: number, z1: number, h: number, brand: number, top: number, seat: number, menu: THREE.Texture) => {
    const sd = Math.sign(xf - xb), cz = (z0 + z1) / 2, cl = Math.min(z1 - z0 - 2, 7);
    box(0.9, 1.05, cl, xb + sd * 1.3, 0, cz, brand); box(1.0, 0.05, cl + 0.1, xb + sd * 1.3, 1.05, cz, C.steel);
    k.glow(menu, Math.min(cl, 5), 1.0, xb + sd * 0.27, h - 1.3, cz, sd > 0 ? Math.PI / 2 : -Math.PI / 2);
    k.lit(0.6, 1.9, 0.7, xb + sd * 0.55, 0, cz + cl / 2 + 0.8, 0xdff4ff); box(0.66, 0.08, 0.76, xb + sd * 0.55, 1.9, cz + cl / 2 + 0.8, C.black);
    for (let x = xb + sd * 3.4; sd * (xf - x) > 1.1; x += sd * 2.1) for (let z = z0 + 1.4; z < z1 - 1; z += 2.2) table(x, z, top, seat);
  };
  const lemonShop = (xb: number, xf: number, z0: number, z1: number) => {
    const sd = Math.sign(xf - xb), produce = [0x6fb93a, 0xe8b830, 0xd8382f, 0xf08a2c, 0x8bc34a, 0xffffff];
    for (let z = z0 + 1.6; z < z1 - 1; z += 2.3) {
      const x = xb + sd * 4.2; box(5, 1.75, 0.55, x, 0, z, C.woodDark);
      for (const y of [0.45, 0.9, 1.35]) { box(4.9, 0.04, 0.6, x, y, z, C.wood); for (let j = 0; j < 9; j++) box(0.42, 0.28, 0.42, x - 2.2 + j * 0.55, y + 0.04, z, produce[(((j + Math.round(y * 3) + Math.round(z)) % produce.length) + produce.length) % produce.length]); }
    }
    k.lit(0.7, 1.9, 4, xb + sd * 0.55, 0, (z0 + z1) / 2, 0xdff4ff);
    box(1.6, 1.0, 0.7, xf - sd * 1.6, 0, z0 + 1.3, C.wood); box(0.4, 0.3, 0.3, xf - sd * 1.6, 1.0, z0 + 1.3, C.black);
  };
  const laundry = (xb: number, xf: number, z0: number, z1: number) => {
    const sd = Math.sign(xf - xb);
    for (let z = z0 + 0.8; z < z1 - 0.6; z += 0.85) for (const y of [0, 0.95]) { box(0.75, 0.9, 0.78, xb + sd * 0.6, y, z, C.white); geo(C.black, new THREE.CylinderGeometry(0.25, 0.25, 0.04, 16).rotateZ(Math.PI / 2).translate(xb + sd * 0.99, y + 0.45, z)); }
    for (let z = z0 + 1.5; z < z1 - 1; z += 2) box(1.8, 0.45, 0.45, xb + sd * 3.5, 0, z, 0x3a7fc4);
  };
  const barber = (xb: number, xf: number, z0: number, z1: number) => {
    const sd = Math.sign(xf - xb);
    for (let z = z0 + 1.5; z < z1 - 1; z += 2.2) { box(0.05, 1.2, 1.4, xb + sd * 0.26, 1.0, z, 0xdff0f5); box(0.6, 0.55, 0.6, xb + sd * 1.1, 0, z, C.black); box(0.6, 0.7, 0.1, xb + sd * 1.4, 0.55, z, C.black); }
    for (const z of [z0 + 0.6]) { cyl(0.12, 1.3, xf - sd * 0.3, 0.6, z, C.white); for (let y = 0; y < 4; y++) cyl(0.125, 0.12, xf - sd * 0.3, 0.75 + y * 0.3, z, y % 2 ? 0x2f6fd6 : C.red); }
  };
  const restroom = (xb: number, xf: number, z0: number, z1: number) => {
    const sd = Math.sign(xf - xb);
    for (let z = z0 + 0.9; z < z1 - 0.6; z += 1.2) { box(1.4, 2.1, 0.05, xb + sd * 1.2, 0, z - 0.6, C.panel); box(0.4, 0.4, 0.6, xb + sd * 0.45, 0, z, C.white); }
    box(0.6, 0.85, z1 - z0 - 1.5, xf - sd * 1.5, 0, (z0 + z1) / 2, C.white); box(0.05, 1.0, z1 - z0 - 1.5, xf - sd * 1.85, 1.2, (z0 + z1) / 2, 0xdff0f5);
  };

  /**
   * ห้องน้ำ (รูป 2569-10-16): อาคารปูนขาว-เทาหลังคาแบนขอบดำ · ด้านหน้าติดทางเดินเป็นเคาน์เตอร์หินดำอ่างล้างมือเรียงยาว กระจกส่องแผ่นใหญ่ ใต้หลังคาเพอร์โกล่าเหล็กดำระแนง
   * ฝั่ง +z (ซ้ายเมื่อหันหน้าเข้า) หญิง · ฝั่ง −z ชาย · ห้องน้ำคนพิการ 2 ม. ปลาย −z สุด (ฝั่ง Inthanin) · บานเกล็ดดำแนวตั้ง · ป้ายห้องน้ำส้ม/ฟ้า
   */
  const restroomBlock = (z0: number, z1: number) => {
    const xb = R.x0, xf = R.x1, zc = (z0 + z1) / 2, L = z1 - z0, dis = z0 + 2, mid = (dis + z1) / 2;
    box(xf - xb - 2.2, rH - 0.3, L - 0.1, (xb + xf - 2.2) / 2, 0, zc, C.white);                       // ห้องส้วมด้านหลัง (ทึบ)
    box(0.2, rH - 0.3, mid - dis, xf - 2.2, 0, (dis + mid) / 2, C.panel); box(0.2, rH - 0.3, z1 - mid, xf - 2.2, 0, (mid + z1) / 2, C.panel);
    box(2.2, 0.05, L, xf - 1.1, 0.01, zc, C.tile, true);
    // เคาน์เตอร์หินดำ อ่างล้างมือ ก๊อก กระจก (ชาย/หญิงคนละชุด)
    for (const [a, b] of [[dis + 0.4, mid - 0.6], [mid + 0.6, z1 - 0.4]] as const) {
      box(0.65, 0.12, b - a, xf - 2.0, 0.85, (a + b) / 2, C.black); for (let z = a + 0.3; z < b; z += 0.9) box(0.04, 0.85, 0.04, xf - 1.95, 0, z, C.black);
      for (let z = a + 0.6; z < b - 0.3; z += 1.2) { cyl(0.18, 0.08, xf - 2.0, 0.92, z, C.white); cyl(0.02, 0.25, xf - 2.25, 0.97, z, C.steel); }
      for (let z = a + 0.4; z < b - 0.4; z += 1.6) box(0.04, 1.0, 1.3, xf - 2.12, 1.25, z + 0.65, 0xdfeff3);
    }
    // ป้าย: หญิง (ส้ม) ชาย (ฟ้า) · ทางเข้าห้องส้วมระหว่างสองชุด
    box(0.06, 0.55, 0.4, xf - 2.08, 2.6, mid + 0.35, 0xee7d2b); box(0.06, 0.55, 0.4, xf - 2.08, 2.6, mid - 0.35, 0x2f6fd6);
    box(0.1, 2.3, 1.0, xf - 2.12, 0, mid, C.black);
    // ห้องน้ำคนพิการ 2 ม. ปลาย −z: ประตูบานเลื่อน ป้ายฟ้า · ราวจับ
    box(xf - xb, rH - 0.3, 2, (xb + xf) / 2, 0, z0 + 1, C.white); box(0.06, 2.2, 1.2, xf + 0.02, 0, z0 + 1, C.panel); box(0.06, 0.5, 0.5, xf + 0.05, 2.5, z0 + 1, 0x2f6fd6);
    for (const z of [z0 + 0.2, z0 + 1.8]) box(0.6, 0.04, 0.04, xf + 0.4, 0.9, z, C.steel);
    // บานเกล็ดดำแนวตั้งช่วงบนผนัง · หลังคาแบนขอบดำ · เพอร์โกล่าเหล็กดำระแนงคลุมเคาน์เตอร์ เสาดำ
    for (let z = dis + 0.3; z < z1 - 0.2; z += 0.35) box(0.06, 1.2, 0.08, xf - 2.15, 2.9, z, C.black);
    box(xf - xb + 0.3, 0.35, L + 0.3, (xb + xf) / 2, rH - 0.3, zc, 0x3a3e44);
    box(2.6, 0.12, L - 2.2, xf + 0.1, rH - 0.9, (dis + z1) / 2, C.black); for (let z = dis + 0.2; z < z1; z += 0.5) box(2.6, 0.06, 0.08, xf + 0.1, rH - 0.95, z, C.steel);
    for (const z of [dis + 0.5, mid, z1 - 0.5]) box(0.16, rH - 0.9, 0.16, xf + 1.3, 0, z, C.black);
    for (const z of [dis + 2, z1 - 2]) k.lit(0.6, 0.03, 0.3, xf - 1.6, rH - 1.0, z, 0xfff4dc);
    // ทางเดิน 1 ม. ไปโถปัสสาวะด้านหลัง (ช่อง gap ถัดไป) — โถปัสสาวะติดผนังหลัง
    for (let i = 0; i < 3; i++) box(0.35, 0.6, 0.3, xb + 0.4, 0.5, z0 - 0.5 + 0 * i, C.white);
  };

  /**
   * Gateaux House (รูปผู้ใช้ 2569-10-16 หน้าร้าน + ภายใน): หน้าร้านกรอบไม้อ่อนสีครีม กระจกใสเต็มหน้า ระแนงขาวแนวตั้งด้านบน ป้ายโลโก้กลมชมพู + ตัวเขียนแดง
   * ข้างใน: ผนังขาว พื้นไม้อ่อน · ด้านหลังเคาน์เตอร์ขาวท็อปไม้ เครื่องคิดเงิน ตู้เค้กกระจก ชั้นขนมปังถุง โลโก้บนผนัง · แท่นไม้วางขนมปังต่างระดับ (ฝั่ง +z) ใต้กรอบหกเหลี่ยมไม้ · ราวไฟแทร็กดำ
   * · ใกล้หน้าร้าน มุมนั่งทาน: ผนังแดงลายต้นไม้ ม้านั่งขาวยาวชิดผนัง โต๊ะขาว เก้าอี้ขาวขาไม้ โคมห้อยขาว · ทางเดินลูกค้าฝั่ง −z (BANGCHAK_PEOPLE ใช้แนวนี้)
   */
  const gateauxShop = (z0: number, z1: number) => {
    const xb = R.x0, xf = R.x1, L = z1 - z0, zc = (z0 + z1) / 2, h = rH - 0.3;
    room(xb, xf - 0.1, z0, z1, h, C.white, C.oakFloor);
    // หน้าร้าน: ผนังขาวเหนือกระจก ระแนงขาวแนวตั้งยื่นออก · กระจกเต็มหน้า กรอบไม้ (เสาข้าง เสาประตู คานล่าง คานกลาง คานบน) · มือจับประตูยาว · ป้าย
    box(0.25, rH - 3.3, L - 0.1, xf - 0.12, 3.15, zc, C.white);
    for (let z = z0 + 0.08; z < z1; z += 0.14) box(0.12, rH - 3.25, 0.05, xf + 0.1, 3.2, z, C.white);
    paneDoor("gateaux", L - 0.3, 3.0, xf + 0.02, 0.1, zc, Math.PI / 2);
    for (const z of [z0 + 0.06, z0 + 1.15, z1 - 0.06]) box(0.14, 3.1, 0.12, xf + 0.05, 0.05, z, C.oak);
    for (const y of [0.05, 2.3, 3.05]) box(0.14, 0.1, L, xf + 0.05, y, zc, C.oak);
    box(0.04, 0.9, 0.04, xf + 0.16, 0.85, z0 + 1.0, C.steel);
    plane(gateauxSignTex(), L - 0.2, 0.62, xf + 0.19, 3.8, zc, Math.PI / 2);
    // เคาน์เตอร์ (ฝั่ง −z) + เครื่องคิดเงิน · ตู้เค้ก (ฝั่ง +z) ชั้นเหล็ก เค้กกลมสามสี ไฟในตู้ หน้ากระจก
    const cx = xb + 1.1, kz = z1 - 0.75;
    box(0.7, 0.95, 1.7, cx, 0, z0 + 1.05, C.white); box(0.78, 0.05, 1.78, cx, 0.95, z0 + 1.05, C.oak);
    box(0.3, 0.2, 0.26, cx - 0.12, 1.0, z0 + 0.75, C.black); box(0.04, 0.26, 0.34, cx + 0.04, 1.22, z0 + 0.75, C.black);
    box(0.75, 0.75, 0.9, cx, 0, kz, C.white); box(0.74, 0.05, 0.9, cx, 1.62, kz, C.white);
    for (const y of [1.05, 1.35]) box(0.68, 0.02, 0.84, cx, y, kz, C.steel);
    for (const [k2, y] of [0.77, 1.07, 1.37].entries()) for (let j = 0; j < 3; j++) cyl(0.1, 0.12, cx + 0.12, y, kz - 0.28 + j * 0.28, [0xf4c6d0, 0xfaf3e6, 0x6b3a26][(j + k2) % 3]);
    k.lit(0.7, 0.03, 0.86, cx, 1.58, kz, 0xf4fbff); k.pane(0.86, 0.85, cx + 0.38, 0.75, kz, Math.PI / 2);
    // ผนังหลัง: ชั้นไม้ขนมปังถุง + โลโก้กลม
    for (const y of [1.3, 1.75]) { box(0.3, 0.03, L - 1.2, xb + 0.42, y, zc - 0.3, C.oak); for (let z = z0 + 0.6; z < z1 - 1.2; z += 0.3) box(0.2, 0.22, 0.18, xb + 0.42, y + 0.03, z, C.bread); }
    plane(gateauxBadgeTex(), 0.9, 0.9, xb + 0.27, 2.75, zc, Math.PI / 2);
    // แท่นไม้วางขนมปังต่างระดับ [ห่างผนังหลัง, ห่างผนัง +z, สูง] · ขนมปังก้อนทองสลับเปลือกเข้ม
    for (const [dx, dz, ph] of [[2.7, 0.55, 0.95], [3.4, 0.55, 0.8], [4.1, 0.55, 0.95], [3.05, 1.2, 0.7], [3.75, 1.2, 0.85]] as const) {
      const x = xb + dx, z = z1 - dz; box(0.6, ph, 0.6, x, 0, z, C.oak); box(0.62, 0.03, 0.62, x, ph, z, C.oak);
      for (let j = 0; j < 4; j++) geo(j % 2 ? C.bread : C.crust, new THREE.SphereGeometry(0.09, 8, 6).scale(1.3, 0.6, 1).translate(x - 0.14 + (j % 2) * 0.28, ph + 0.08, z - 0.14 + Math.floor(j / 2) * 0.28));
      box(0.12, 0.06, 0.01, x, ph - 0.12, z - 0.31, C.white);
    }
    // กรอบหกเหลี่ยมไม้ห้อยเหนือแท่นขนม (สองระดับ) · ราวไฟแทร็กดำกลางห้อง สปอตไลท์ 5 ดวง
    const hex = (x: number, z: number, r: number, y: number) => { for (let i = 0; i < 6; i++) { const a = ((i + 0.5) * Math.PI) / 3; geo(C.oak, new THREE.BoxGeometry(r, 0.05, 0.04).rotateY(-(a + Math.PI / 2)).translate(x + Math.cos(a) * r * 0.866, y, z + Math.sin(a) * r * 0.866)); } };
    hex(xb + 3.1, z1 - 0.8, 0.55, h - 0.55); hex(xb + 4.0, z1 - 1.05, 0.45, h - 0.85); hex(xb + 2.4, z1 - 1.15, 0.4, h - 0.75);
    box(5.4, 0.04, 0.05, xb + 3.6, h - 0.28, zc - 0.4, C.black); for (let i = 0; i < 5; i++) { const x = xb + 1.6 + i * 1.05; cyl(0.015, 0.1, x, h - 0.38, zc - 0.4, C.black); cyl(0.05, 0.16, x, h - 0.54, zc - 0.4, C.black); }
    // มุมนั่งทาน: ผนังแดงลายต้นไม้ (ด้านใน ผนัง +z) ม้านั่งขาวพนักพิง โต๊ะขาวสองตัว เก้าอี้ขาวขาไม้ โคมห้อยทรงกรวยขาว
    plane(treeWallTex(), 4.2, h - 0.25, xf - 2.65, (h - 0.25) / 2 + 0.05, z1 - 0.215, Math.PI);
    box(3.8, 0.45, 0.5, xf - 2.65, 0, z1 - 0.47, C.white); box(3.8, 0.5, 0.1, xf - 2.65, 0.45, z1 - 0.27, C.white);
    for (const x of [xf - 3.7, xf - 1.75]) {
      box(0.7, 0.04, 0.6, x, 0.74, z1 - 1.05, C.white); cyl(0.03, 0.74, x, 0, z1 - 1.05, C.oak);
      box(0.42, 0.04, 0.42, x, 0.45, z1 - 1.72, C.white); box(0.42, 0.4, 0.04, x, 0.49, z1 - 1.92, C.white); for (const [lx, lz] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]] as const) cyl(0.015, 0.45, x + lx, 0, z1 - 1.72 + lz, C.oak);
      cyl(0.006, h - 2.15, x, 2.15, z1 - 1.05, C.black); geo(C.white, new THREE.ConeGeometry(0.2, 0.26, 16).translate(x, 2.02, z1 - 1.05)); k.lit(0.2, 0.02, 0.2, x, 1.88, z1 - 1.05, 0xfff1d6);
    }
    // ป้ายตั้งพื้นหน้าร้าน (A-frame) บนทางเดิน
    { const x = xf + 0.95, z = z0 + 0.45, st = gateauxStandTex(); for (const s of [-1, 1]) { box(0.04, 0.95, 0.55, x + s * 0.06, 0.14, z, C.oak); plane(st, 0.46, 0.7, x + s * 0.085, 0.72, z, (s * Math.PI) / 2); } }
  };

  /**
   * ลานชาร์จรถไฟฟ้า EV Station 4 คัน (ผู้ใช้แจ้ง 2569-10-16 รอบ 9 — แทนห้องเงินติดล้อท้ายแถว): ไม่มีอาคาร · ช่องจอดพื้นเขียวตั้งฉากกับแนวร้าน รถหันหัวเข้าตู้ชาร์จ (−x)
   * ตู้ชาร์จขาวหัวเขียวจอเรืองแสงที่หัวช่อง · หลังคาเหล็กยื่นจากเสาแถวหลัง (ไม่มีเสาฝั่งทางรถ) แผงโซลาร์บนหลังคา ป้าย EV STATION · ตู้ไฟฟ้าหลังลาน · รถจอดตาม fill
   */
  const evStation = (r: number, z0: number, z1: number) => {
    const green = dark ? 0x1d5a36 : 0x2e9e5b, ev = tex(1024, 200, (c) => { c.fillStyle = "#1f8a4c"; c.fillRect(0, 0, 1024, 200); c.fillStyle = "#ffffff"; c.textBaseline = "middle"; c.font = '800 112px "Geist", sans-serif'; c.fillText("EV STATION", 210, 104);
      c.beginPath(); c.arc(105, 100, 74, 0, Math.PI * 2); c.fill(); c.fillStyle = "#1f8a4c"; c.beginPath(); c.moveTo(118, 40); c.lineTo(78, 108); c.lineTo(104, 108); c.lineTo(92, 160); c.lineTo(134, 88); c.lineTo(108, 88); c.closePath(); c.fill(); });
    const screen = tex(64, 96, (c) => { c.fillStyle = "#0b1a12"; c.fillRect(0, 0, 64, 96); c.fillStyle = "#5cf08f"; c.fillRect(10, 16, 44, 8); c.fillRect(10, 32, 30, 8); c.fillStyle = "#ffffff"; c.font = FONT(14); c.fillText("kWh", 10, 70); });
    const L = z1 - z0, zc = (z0 + z1) / 2, bw = (L - 1) / 4, xh = -16, xf = -10.4;
    box(R.walk - R.x0, 0.03, L, (R.x0 + R.walk) / 2, 0.005, zc, C.concrete, true);
    for (let i = 0; i < 4; i++) {
      const a = z0 + 0.5 + i * bw, cz = a + bw / 2;
      box(xf - xh, 0.012, bw - 0.2, (xh + xf) / 2, 0.02, cz, green, true); box(xf - xh, 0.014, 0.12, (xh + xf) / 2, 0.025, a, C.mark, true);
      box(0.25, 0.14, 1.6, xh + 0.7, 0, cz, C.mark);
      // ตู้ชาร์จ: ตัวขาว หัวเขียว จอ สายชาร์จดำม้วนข้างตู้
      box(0.5, 1.7, 0.35, xh - 0.45, 0, cz + 0.9, C.white); box(0.52, 0.22, 0.37, xh - 0.45, 1.7, cz + 0.9, green); k.glow(screen, 0.22, 0.33, xh - 0.19, 1.3, cz + 0.9, Math.PI / 2);
      geo(C.black, new THREE.TorusGeometry(0.2, 0.025, 6, 14).rotateY(Math.PI / 2).translate(xh - 0.18, 0.75, cz + 0.9));
      if (k.filled(r, i)) k.car(xh + 3.0, cz - 0.2, Math.PI, (r * 5 + i * 7) % 11);
    }
    box(0.12, 0.012, 0.12, (xh + xf) / 2, 0.025, z1 - 0.5, C.mark, true);
    // หลังคาเหล็กยื่น: เสาแถวหลัง x −17.4 · คานยื่นถึงหน้าช่องจอด · แผงโซลาร์ · ขอบเขียว · ไฟใต้หลังคา
    for (let i = 0; i <= 4; i++) box(0.25, 4.3, 0.25, -17.4, 0, z0 + 0.5 + i * bw, C.frame);
    box(9.3, 0.22, L - 0.6, -13.0, 4.3, zc, C.white); box(9.4, 0.3, 0.1, -13.0, 4.3, z0 + 0.25, green); box(9.4, 0.3, 0.1, -13.0, 4.3, z1 - 0.25, green); box(0.1, 0.3, L - 0.5, -8.3, 4.3, zc, green);
    for (let i = 0; i < 4; i++) geo(0x1d2c4a, new THREE.BoxGeometry(8.6, 0.05, bw - 0.3).rotateZ(-0.08).translate(-13.0, 4.75, z0 + 0.5 + (i + 0.5) * bw));
    for (let i = 0; i < 4; i++) k.lit(1.4, 0.03, 0.25, -12.6, 4.27, z0 + 0.5 + (i + 0.5) * bw, 0xf4fbff);
    plane(ev, 4.6, 0.9, -8.2, 3.9, zc, Math.PI / 2);
    // ตู้ไฟฟ้า/หม้อแปลงหลังลาน รั้วตะแกรงเตี้ย
    box(1.4, 1.8, 0.9, -19.1, 0, z0 + 2.2, 0x9aa0a6); box(1.4, 1.4, 0.9, -19.1, 0, z0 + 4, 0x9aa0a6); box(0.05, 1.2, 5, -18.2, 0, z0 + 3, C.frame);
    lightAt(-12.6, 4.0, zc, 9);
  };

  // ── ลานข้าง Lemon Farm: เส้นจอดสองแถว (หัวรถชนกำแพงด้านหน้าร้าน และหันเข้าหากัน) ทางวิ่งกลาง ──
  { const sl = B.sideLot; stalls(BANGCHAK_ROW.side, -20, -15.2, sl.z0, sl.z1); stalls(BANGCHAK_ROW.side + 1, -5.4, -10.2, sl.z0, sl.z1); }

  // ── ร้านแถวยาวฝั่ง −x: ชั้นเดียว ลึกชนกำแพงหลัง หน้ากระจกกรอบดำ เสาดำเหลี่ยมริมทางเดิน กันสาดขาว ทางเดินกระเบื้อง ──
  const R = B.row, rH = R.h, walkway = (z0: number, z1: number) => {
    const L = z1 - z0, zc = (z0 + z1) / 2;
    box(R.walk - R.x1 + 0.5, 0.22, L, (R.x1 + R.walk) / 2 + 0.25, rH - 0.25, zc, C.soffit); box(0.08, 0.3, L, R.walk + 0.5, rH - 0.3, zc, C.black);
    for (let z = z0 + 1.5; z < z1; z += 6) box(0.28, rH - 0.25, 0.28, R.walk + 0.25, 0, z, C.black);
    box(R.walk - R.x1, 0.14, L, (R.x1 + R.walk) / 2, 0, zc, C.tile);
    for (let z = z0 + 3; z < z1; z += 7) lightAt((R.x1 + R.walk) / 2, rH - 0.4, z, 6);
  };
  const front = (s: { z0: number; z1: number; kind: string }, mullion: number, frame: number) => {
    const L = s.z1 - s.z0, zc = (s.z0 + s.z1) / 2;
    paneDoor(s.kind, L - 0.8, 3.0, R.x1 + 0.02, 0.1, zc, Math.PI / 2);
    for (let z = s.z0 + 0.4; z <= s.z1 - 0.3; z += mullion) box(0.1, 3.05, 0.09, R.x1 + 0.06, 0.1, z, frame);
    box(0.1, 0.1, L - 0.8, R.x1 + 0.06, 3.1, zc, frame);
  };
  B.shops.forEach((s, si) => {
    const L = s.z1 - s.z0, zc = (s.z0 + s.z1) / 2;
    if (s.kind === "ev") { evStation(BANGCHAK_ROW.shop(si), s.z0, s.z1); return; }
    walkway(s.z0, s.z1);
    // ช่องระหว่างผนัง: เปิดโล่ง (ไม่มีหลังคา) พื้นกระเบื้อง กำแพงท้ายแปลง · ร้านอื่นหลังคาแบนขอบดำ
    if (s.kind === "gap") { box(0.25, rH - 1.2, L, R.x0 + 0.12, 0, zc, C.white); box(R.x1 - R.x0, 0.05, L, (R.x0 + R.x1) / 2, 0.01, zc, C.tile, true); return; }
    box(R.x1 - R.x0 + 0.2, 0.3, L, (R.x0 + R.x1) / 2, rH, zc, C.white); box(0.06, 0.32, L, R.x1 + 0.1, rH, zc, C.black);
    if (s.kind === "wc") { restroomBlock(s.z0, s.z1); return; }
    if (s.kind === "gateaux") { gateauxShop(s.z0, s.z1); stalls(BANGCHAK_ROW.shop(si), R.walk, R.stall, s.z0, s.z1); return; }
    const wall = s.kind === "kfc" ? C.kfcDeep : s.kind === "lemon" ? C.lemonWall : C.white;
    room(R.x0, R.x1 - 0.1, s.z0, s.z1, rH - 0.3, s.kind === "kfc" ? C.kfcDeep : C.white, s.kind === "lemon" || s.kind === "kfc" ? C.wood : C.tile);
    // ผนังหน้าร้านเหนือกระจก (สีร้าน)
    box(0.25, rH - 3.3, L - 0.1, R.x1 - 0.12, 3.15, zc, wall);
    if (s.kind === "lemon") {
      // ผนังชมพูอิฐ ตัวอักษร LED ขาว "Lemon Farm" + "Organic & Sustainable" เหนือประตู (รูป 2569-10-16) · ประตูกระจกกรอบดำ
      front(s, 2.2, C.black); for (const dz of [-L / 2 + 0.3, L / 2 - 0.3]) box(0.3, 3.2, 0.5, R.x1 + 0.05, 0, zc + dz, C.lemonWall);
      k.glow(lemonLedTex(), 6, 1.3, R.x1 + 0.08, 3.9, zc + 2, Math.PI / 2);
      lemonShop(R.x0 + 0.25, R.x1, s.z0, s.z1);
    } else if (s.kind === "kfc") {
      // แผ่นผนังแดงเข้มแบ่งช่อง ตัวอักษร KFC ขาวไฟ LED · แถบ III · ป้ายถังผู้พัน · ประตูกระจกกรอบดำ · ด้านซ้ายกระจกบานยาว
      front(s, 2.4, C.black); for (let z = s.z0 + 2; z < s.z1; z += 2) box(0.04, rH - 0.4, 0.03, R.x1 + 0.02, 0.1, z, C.kfcRed);
      box(0.15, 3.2, 4.4, R.x1 + 0.04, 0, s.z0 + 3.2, C.kfcDeep);
      k.glow(kfcFacadeTex(), 7, 1.6, R.x1 + 0.08, 3.85, s.z0 + 5, Math.PI / 2);
      dining(R.x0 + 0.25, R.x1, s.z0, s.z1, rH - 0.3, C.wood, C.white, C.kfcRed, menuTex("KFC", "#c8102e"));
      // ป้ายสามเหลี่ยมคว่ำลายไม้ขอบแดงริมทางเดิน (ภาพเรนเดอร์ของปั๊ม)
      const tri = new THREE.Shape(); tri.moveTo(-2.4, 5.6); tri.lineTo(2.4, 5.6); tri.lineTo(0, 0.25); tri.closePath();
      const tx = R.walk + 0.9, tz = zc + 4;
      geo(C.wood, new THREE.ExtrudeGeometry(tri, { depth: 0.5, bevelEnabled: false }).rotateY(Math.PI / 2).translate(tx - 0.25, 0, tz));
      geo(C.black, new THREE.ExtrudeGeometry(tri, { depth: 0.56, bevelEnabled: false }).scale(1.06, 1.02, 1).rotateY(Math.PI / 2).translate(tx - 0.28, -0.1, tz));
      box(0.9, 0.5, 5.4, tx, 5.6, tz, C.kfcRed); box(0.95, 0.12, 5.5, tx, 6.1, tz, C.white);
      for (const sx of [-1, 1]) plane(kfcTex(), 1.6, 1.6, tx + sx * 0.3, 4.3, tz, (sx * Math.PI) / 2);
    } else if (s.kind === "loan") {
      // เงินติดล้อ: ร้านแคบ 4 ม. ป้ายน้ำเงินบนขอบหลังคา + ป้ายใหญ่ "สินเชื่อเงินด่วน" ตั้งบนหลังคา · ธงญี่ปุ่นน้ำเงินหน้าร้าน
      front(s, 1.9, C.black); box(0.3, 1.0, L, R.x1 + 0.12, rH - 1.05, zc, 0x1f5fbf);
      plane(ngernSignTex(), Math.min(L - 0.2, 4), 0.95, R.x1 + 0.3, rH - 0.55, zc, Math.PI / 2);
      for (const dz of [-1.4, 1.4]) box(0.15, 1.6, 0.15, R.x1 - 1.2, rH + 0.3, zc + dz, C.black);
      { const bw = Math.min(L, 4.4); box(0.2, 3.4, bw, R.x1 - 1.2, rH + 1.6, zc, 0x1f5fbf); plane(ngernBoardTex(), bw - 0.2, 3.3, R.x1 - 1.08, rH + 3.3, zc, Math.PI / 2); }
      if (L > 6) for (let z = s.z0 + 2.5; z < s.z1 - 2; z += 3.5) { box(1.4, 0.75, 0.6, R.x1 - 3, 0, z, C.white); for (const dz of [-0.6, 0.6]) box(0.45, 0.45, 0.45, R.x1 - 2.2, 0, z + dz, 0x1f5fbf); }
      for (const dz of [-1.5, 1.5]) { cyl(0.03, 2.6, R.x1 + 1.1, 0, zc + dz, C.frame); plane(ngernFlagTex(), 0.5, 2.0, R.x1 + 1.1, 1.5, zc + dz + 0.27, Math.PI / 2); }
      box(1.4, 0.75, 0.6, R.x1 - 1.5, 0, zc, C.white); for (const dz of [-0.6, 0.6]) box(0.45, 0.45, 0.45, R.x1 - 0.8, 0, zc + dz, 0x1f5fbf);
    } else if (s.kind === "jaedang") {
      // เจ๊แดง: ป้ายขาวกรอบแดงรูปหน้าเจ๊แดงในวงกลม · กรอบประตูหน้าต่างแดง · เก้าอี้ทรงสูงแดงหน้าร้าน · แผงไม้ระแนงข้างร้าน
      front(s, 1.6, C.red); box(0.3, 1.1, L, R.x1 + 0.12, rH - 1.15, zc, C.red);
      plane(jaedangSignTex(), L - 0.3, 1.0, R.x1 + 0.3, rH - 0.62, zc, Math.PI / 2);
      for (let i = 0; i < 4; i++) { const z = s.z0 + 2.2 + i * 1.2; box(0.42, 0.04, 0.42, R.x1 + 0.6, 0.62, z, C.red); for (const [dx, dz2] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]] as const) box(0.04, 0.62, 0.04, R.x1 + 0.6 + dx, 0, z + dz2, C.red); }
      for (let z = s.z1 - 0.9; z < s.z1 - 0.1; z += 0.12) box(0.05, 3.1, 0.06, R.x1 + 0.1, 0, z, C.wood);
      dining(R.x0 + 0.25, R.x1, s.z0, s.z1, rH - 0.3, C.red, C.white, C.red, menuTex("เจ๊แดง สามย่าน", "#d33a2c"));
    } else {
      front(s, 1.8, C.black);
      if (s.kind === "siam") { dining(R.x0 + 0.25, R.x1, s.z0, s.z1, rH - 0.3, C.woodDark, C.wood, C.black, menuTex("ข้าวแกง", "#3a3a3c")); for (const dz of [-3, 3]) box(0.15, 1.4, 0.15, R.x1 - 1.5, rH + 0.3, zc + dz, C.black); box(0.2, 2.2, 10, R.x1 - 1.5, rH + 1.7, zc, C.white); plane(shopSign("ข้าวแกงครัวสยาม", "", "#ffffff", "#1e2124"), 9.6, 2.0, R.x1 - 1.38, rH + 2.8, zc, Math.PI / 2); }
      plane(shopSign(s.title, s.sub, s.bg, s.kind === "siam" ? "#1e2124" : "#ffffff"), Math.min(L - 1.2, 12), 0.75, R.x1 + 0.08, 3.6, zc, Math.PI / 2);
    }
    stalls(BANGCHAK_ROW.shop(si), R.walk, R.stall, s.z0, s.z1);
  });
  // ── ศาลา Inthanin ท้ายแถว: กล่องขาว หน้ากระจกสูง หลังคาโค้งขอบดำยื่นยาว เสาตัว V สีดำ ป้ายกลมแดง ──
  { const t = B.inthanin, tx = (t.x0 + t.x1) / 2, tz = (t.z0 + t.z1) / 2, tw = t.x1 - t.x0, td = t.z1 - t.z0, sign = inthaninTex();
    room(t.x0, t.x1 - 0.1, t.z0, t.z1, 5, C.brick, C.woodDark); box(tw, 0.3, td, tx, 5, tz, C.white); box(tw, 1, 0.2, tx, 4, t.z0 + 0.1, C.white);
    paneDoor("inthanin", td - 2, 4, t.x1 + 0.02, 0.15, tz, Math.PI / 2);
    dining(t.x0 + 0.25, t.x1, t.z0, t.z1, 5, C.woodDark, C.wood, C.woodDark, menuTex("Inthanin", "#3a3a3c"));
    for (let z = t.z0 + 1; z < t.z1; z += 2) box(0.08, 4, 0.06, t.x1 + 0.05, 0.15, z, C.black);
    geo(C.soffit, slab(t.x0, t.z0 - 0.4, t.x1 + 3.5, t.z1 + 0.4, 1.6, 0.3, 5.2)); geo(C.black, slab(t.x0 - 0.05, t.z0 - 0.45, t.x1 + 3.55, t.z1 + 0.45, 1.6, 0.12, 5.5, 0.15));
    for (const z of [t.z0 + 2, t.z0 + 7, t.z1 - 2]) for (const sg of [-1, 1]) geo(C.black, new THREE.BoxGeometry(0.22, 5.6, 0.22).rotateX(sg * 0.33).translate(t.x1 + 2.6, 2.7, z + sg * 0.9));
    plane(sign, 1.6, 1.6, t.x1 + 0.06, 6.4, tz, Math.PI / 2); cyl(0.85, 0.12, t.x1 + 0.03, 5.6, tz, C.black);
    for (let z = t.z0 + 1.5; z < t.z1 - 1; z += 3) table(t.x1 + 1.6, z, C.wood, C.black);
    lightAt(t.x1 + 1.5, 4.8, tz, 8);
    stalls(BANGCHAK_ROW.inthanin, R.walk, R.stall, t.z0, t.z1);
  }

  // ── อาคารขาวสองชั้นฝั่ง +x: ผนังขาว ชั้นบนแผ่นฉลุลายสามเหลี่ยม ชั้นล่างหน้ากระจกกรอบดำ เสาขาว · หัวอาคาร (ทางหน้าปั๊ม) คาเฟ่กระจกสองชั้นหลังคาโค้ง ──
  const A = B.annex, ac = (A.x0 + A.x1) / 2, ad = A.z1 - A.z0, scr = screenTex();
  box(A.x1 - A.x0, A.h - 3.9, ad - 12, ac, 3.9, (A.z0 + 12 + A.z1) / 2, C.white); box(A.x1 - A.x0 + 0.3, 0.35, ad - 12, ac, A.h, (A.z0 + 12 + A.z1) / 2, C.white);
  for (let z = A.z0 + 12.5; z < A.z1 - 1; z += 9) plane(scr, Math.min(9, A.z1 - 0.5 - z), A.h - 3.8, A.x0 - 0.06, 3.8 + (A.h - 3.8) / 2, z + Math.min(9, A.z1 - 0.5 - z) / 2, -Math.PI / 2);
  // ฝั่งซอย: แอร์ ท่อ บันไดหนีไฟ
  for (let z = A.z0 + 16; z < A.z1 - 3; z += 7) for (const [dz, y] of [[0, 3.6], [1.2, 3.6], [0.6, 4.6]] as const) box(0.35, 0.6, 0.9, A.x1 + 0.2, y, z + dz, C.white);
  box(1.3, A.h + 0.8, 2.6, A.x1 - 0.65, 0, A.z1 - 1.5, C.black);
  // ร้านชั้นล่าง
  B.annexShops.forEach((s, si) => {
    const L = s.z1 - s.z0, zc = (s.z0 + s.z1) / 2;
    room(A.x1, A.x0 + 0.1, s.z0, s.z1, 3.9, C.white, C.tile); paneDoor(ANNEX_DOOR[s.title] ?? "", L - 0.8, 2.9, A.x0 - 0.02, 0.15, zc, -Math.PI / 2);
    if (s.title === "ADDICT") barber(A.x1 - 0.25, A.x0, s.z0, s.z1); else if (/ซักผ้า|Laundry/.test(s.title)) laundry(A.x1 - 0.25, A.x0, s.z0, s.z1);
    else if (s.title === "Yoguruto") dining(A.x1 - 0.25, A.x0, s.z0, s.z1, 3.9, 0xf2a23a, C.white, 0xf2a23a, menuTex("Yoguruto", "#f2a23a")); for (let z = s.z0 + 0.4; z <= s.z1; z += 1.8) box(0.1, 2.95, 0.08, A.x0 - 0.06, 0.15, z, C.black);
    plane(shopSign(s.title, s.sub, s.bg), Math.min(L - 1, 9), 0.65, A.x0 - 0.08, 3.4, zc, -Math.PI / 2);
    box(A.x0 - A.walk + 0.4, 0.2, L, (A.x0 + A.walk) / 2 - 0.2, 3.85, zc, C.soffit);
    for (let z = s.z0 + 1; z < s.z1; z += 5) box(0.3, 3.85, 0.3, A.walk - 0.1, 0, z, C.white);
    box(A.x0 - A.walk, 0.14, L, (A.x0 + A.walk) / 2, 0, zc, C.tile);
    stalls(BANGCHAK_ROW.annex(si), A.walk, A.stall, s.z0, s.z1);
  });
  // หัวอาคาร: คาเฟ่กระจกสองชั้น ผนังข้างขาวลายฉลุ หลังคาโค้งขอบดำยื่น
  { const z0 = A.z0, z1 = A.z0 + 12, zc = (z0 + z1) / 2;
    for (const z of [z0 + 0.6, z1 - 0.6]) box(A.x1 - A.x0, A.h + 0.4, 1.2, ac, 0, z, C.white);
    paneDoor("amazon", z1 - z0 - 2.4, A.h - 0.4, A.x0 + 0.2, 0.3, zc, -Math.PI / 2); box(A.x1 - A.x0, 0.06, z1 - z0 - 1.2, ac, 0.01, zc, C.woodDark, true);
    box(1, 1.05, 4, A.x1 - 1, 0, zc, 0x1b5a3a); k.glow(menuTex("Cafe Amazon", "#1b5a3a"), 3.5, 1.0, A.x1 - 0.2, 2.6, zc, -Math.PI / 2); plane(amazonLogoTex(), 1.3, 1.3, A.x0 + 0.1, 5.8, zc, -Math.PI / 2);
    for (let z = z0 + 2; z < z1 - 1; z += 3) { k.lit(1, 0.03, 0.5, ac, 3.55, z, 0xfff4dc); k.lit(1, 0.03, 0.5, ac, A.h - 0.25, z, 0xfff4dc); }
    for (let z = z0 + 1.2; z <= z1 - 1.2; z += 1.6) box(0.1, A.h - 0.4, 0.1, A.x0 + 0.15, 0.3, z, C.black);
    box(A.x1 - A.x0 - 1.4, 0.15, z1 - z0 - 2.6, ac + 0.3, 3.6, zc, C.white); for (let i = 0; i < 6; i++) box(1, 0.2, 0.4, A.x0 + 1.8 + i * 0.5, 0.3 + i * 0.55, zc + 2, C.white);
    for (let i = 0; i < 3; i++) { table(A.x0 + 2.4, z0 + 2.8 + i * 2.5, C.wood, C.black); box(0.8, 0.04, 0.8, A.x0 + 2.4, 4.47, z0 + 2.8 + i * 2.5, C.wood); }
    geo(C.soffit, slab(A.x0 - 1.4, z0 - 1.4, A.x1 + 0.3, z1 + 0.3, 2.2, 0.3, A.h + 0.4)); geo(C.black, slab(A.x0 - 1.45, z0 - 1.45, A.x1 + 0.35, z1 + 0.35, 2.2, 0.14, A.h + 0.7, 0.15));
    plane(shopSign("Cafe Amazon", "กาแฟ · เครื่องดื่ม", "#1b5a3a"), 6, 0.7, A.x0 - 0.05, 3.3, z1 + 1.6, -Math.PI / 2);
    lightAt(A.x0 - 1, 3, zc, 9);
  }
  // ── หลังคาผ้าใบตึงแบบบิด (hypar): มุมสูงสลับมุมต่ำ เส้นขอบและตะเข็บดำ · เสาดำสูงฝั่ง −x ยึดมุม ──
  // พาดจากหลังคาแถวร้าน −x ไปหลังคาอาคารขาว +x (ผู้ใช้แจ้ง 2569-10-16 รอบ 9: ไม่มีเสากลางทางรถ — เดิมมีเสาดำที่ x −1.6) · มุมผ้ายึดเสาสั้นบนหลังคาทั้งสองฝั่ง
  const S = B.sails, sw = (S.z1 - S.z0) / S.n, xa = R.x1 - 0.6, xb = A.x0 + 0.6, roofA = rH + 0.3, roofB = A.h + 0.35;
  for (let i = 0; i < S.n; i++) {
    const za = S.z0 + i * sw + 0.4, zb = za + sw - 0.8, hiA = i % 2 ? 6.6 : 8.4, loA = i % 2 ? 8.4 : 6.6, hiB = i % 2 ? 11.0 : 9.2, loB = i % 2 ? 9.2 : 11.0;
    const corner = (u: number, v: number) => { const ya = hiA + (loA - hiA) * v, yb = hiB + (loB - hiB) * v; return new THREE.Vector3(xa + (xb - xa) * u, ya + (yb - ya) * u - Math.sin(Math.PI * u) * Math.sin(Math.PI * v) * 0.9, za + (zb - za) * v); };
    const g = new THREE.PlaneGeometry(1, 1, 16, 10), pos = g.attributes.position as THREE.BufferAttribute;
    for (let j = 0; j < pos.count; j++) { const p = corner(pos.getX(j) + 0.5, pos.getY(j) + 0.5); pos.setXYZ(j, p.x, p.y, p.z); }
    g.computeVertexNormals(); geo(C.membrane, g);
    const edge = (f: (t: number) => THREE.Vector3) => k.line(C.black, new THREE.BufferGeometry().setFromPoints(Array.from({ length: 17 }, (_, j) => f(j / 16))));
    edge((t) => corner(t, 0)); edge((t) => corner(t, 1)); edge((t) => corner(0, t)); edge((t) => corner(1, t)); edge((t) => corner(t, 0.33)); edge((t) => corner(t, 0.66));
    for (const [y, z] of [[hiA, za], [loA, zb]] as const) cyl(0.09, y + 0.25 - roofA, xa, roofA, z, C.black, 0.07);
    for (const [y, z] of [[hiB, za], [loB, zb]] as const) cyl(0.09, y + 0.25 - roofB, xb, roofB, z, C.black, 0.07);
  }
  // ── กำแพงคอนกรีตแผ่นสำเร็จฝั่งซอย เว้นประตูข้าง ──
  const wx = B.wallX, gh = B.gateW / 2, H2 = 2.3, runs: [number, number][] = []; let z0 = -124;
  for (const g of B.gates) { runs.push([z0, g - gh]); z0 = g + gh; } runs.push([z0, 124.5]);
  for (const [a, b2] of runs) { box(0.12, H2, b2 - a, wx, 0, (a + b2) / 2, C.panel); for (let z = a; z <= b2 + 0.01; z += 3) box(0.22, H2 + 0.1, 0.22, wx, 0, Math.min(z, b2), C.panel); }
  for (const g of B.gates) box(1.6, 0.06, B.gateW + 2, wx + 0.6, -0.03, g, C.concrete, true);
  // ── ลานจอดหลังแปลง (3 แถวตั้งฉาก) + อาคารท้ายแปลง ──
  B.lot.rows.forEach((rx, ri) => { for (const dir of [-1, 1]) stalls(BANGCHAK_ROW.lot + ri * 2 + (dir > 0 ? 1 : 0), rx, rx + dir * 5, B.lot.z0, B.lot.z1); });
  // Cockpit ท้ายแปลงแยกเป็นของวางชนิด cockpit แล้ว (buildCockpit — ผู้ใช้ขอ 2569-10-16 รอบ 9 ให้ขยับได้เอง)
  // ── รายละเอียดให้สมจริง (ผู้ใช้สั่ง 2569-10-16 "ทำต่อ" ข้อ 5): ขอบกันตกหลังคา คอยล์ร้อนแอร์ ถังน้ำ ท่อน้ำฝน มือจับประตู ถังขยะ กระถางต้นไม้ ถังดับเพลิงที่เกาะหัวจ่าย ──
  { const ac = (x: number, y: number, z: number, rot: boolean) => { box(rot ? 0.32 : 0.85, 0.62, rot ? 0.85 : 0.32, x, y, z, C.white); geo(C.frame, new THREE.CylinderGeometry(0.22, 0.22, 0.02, 14).rotateZ(rot ? Math.PI / 2 : 0).rotateX(rot ? 0 : Math.PI / 2).translate(x + (rot ? 0.17 : 0), y + 0.31, z + (rot ? 0 : 0.17))); };
    // แถวร้าน −x: ขอบกันตกเทาเข้มรอบหลังคา · แอร์ 1 ตัวต่อ 4 ม. ชิดขอบหลัง · ถังน้ำสแตนเลสบนขาตั้งทุก 20 ม. · ท่อน้ำฝนดำข้างเสาทางเดิน
    // ทำทีละร้าน (ห้องน้ำมีหลังคาของตัวเอง ศาลา Inthanin อยู่นอกรายการ — ไม่มีของบนหลังคาทับ) · ถังน้ำบนหลังคาร้านที่ยาว ≥ 12 ม.
    const top = rH + 0.3;
    for (const s of B.shops) {
      if (s.kind === "gap" || s.kind === "ev") continue;
      const L = s.z1 - s.z0, zc = (s.z0 + s.z1) / 2;
      for (let z = s.z0 + 1.5; z < s.z1; z += 6) cyl(0.05, rH - 0.25, R.walk + 0.48, 0, z + 0.2, C.black);
      if (s.kind === "wc") continue;
      box(0.15, 0.45, L, R.x0 + 0.08, top, zc, 0x3a3e44); box(0.15, 0.45, L, R.x1 + 0.05, top, zc, 0x3a3e44);
      for (let z = s.z0 + 1.2; z < s.z1 - 0.6; z += 4) { ac(R.x0 + 1.2, top, z, false); box(0.05, 0.05, 1.4, R.x0 + 1.6, top + 0.05, z + 0.7, C.white); }
      if (L >= 12) { const z = s.z0 + L * 0.6; for (const [dx, dz] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]] as const) box(0.08, 1.2, 0.08, R.x0 + 4 + dx, top, z + dz, C.frame); geo(C.steel, new THREE.CylinderGeometry(0.6, 0.6, 1.5, 18).translate(R.x0 + 4, top + 1.95, z)); geo(C.steel, new THREE.SphereGeometry(0.6, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(R.x0 + 4, top + 2.7, z)); }
      // มือจับประตูสแตนเลสคู่ · กระถางต้นไม้สองข้างประตู (ร้านที่กว้างพอและไม่มีเก้าอี้หน้าร้าน)
      if (s.kind === "gateaux") continue;
      // มือจับอยู่ในบานประตูเลื่อนแล้ว (campus-env BANGCHAK_DOORS)
      if (L > 5 && s.kind !== "jaedang") for (const dz of [-1.6, 1.6]) { cyl(0.28, 0.55, R.x1 + 0.55, 0.14, zc + dz, 0x2f3134, 0.22); geo(C.bush, new THREE.SphereGeometry(0.42, 10, 8).scale(1, 1.5, 1).translate(R.x1 + 0.55, 1.15, zc + dz)); }
    }
    // ถังขยะแยกประเภทสองใบชิดแนวเสาทางเดิน
    for (let z = B.shops[0].z0 + 12; z < B.shops[B.shops.length - 1].z0; z += 24) for (const [dz, col] of [[0, 0x2a7fd0], [0.55, 0xe8b830]] as const) { box(0.45, 0.85, 0.45, R.walk - 0.35, 0.14, z + dz, col); box(0.47, 0.05, 0.47, R.walk - 0.35, 0.99, z + dz, C.black); }
    // อาคารขาว +x: ขอบกันตกบนหลังคา คอยล์ร้อนแอร์บนหลังคา ไฟผนังหัวเสาทางเดิน
    const A2 = B.annex; box(A2.x1 - A2.x0 + 0.3, 0.6, 0.15, (A2.x0 + A2.x1) / 2, A2.h + 0.35, A2.z1 + 0.1, C.white);
    for (let z = A2.z0 + 15; z < A2.z1 - 2; z += 5) ac(A2.x0 + 3.2, A2.h + 0.35, z, true);
    for (let z = A2.z0 + 14.5; z < A2.z1; z += 5) { box(0.3, 0.12, 0.3, A2.walk + 0.5, 3.73, z, C.black); k.lit(0.24, 0.02, 0.24, A2.walk + 0.5, 3.71, z, 0xfff1d6); }
    // เกาะหัวจ่าย: ถังดับเพลิงแดงบนขาตั้ง และถังทรายปลายเกาะ
    for (const iz of B.island.zs) { cyl(0.09, 0.55, B.island.x - 1.0, 0.18, iz - 0.45, 0xd8262b); cyl(0.04, 0.12, B.island.x - 1.0, 0.73, iz - 0.45, C.black); box(0.4, 0.4, 0.4, B.island.x + 1.0, 0.18, iz - 0.45, 0xd8262b); }
  }
  // ── เสาไฟลานกลาง: เสาขาวสูง 9 ม. โคมคู่ ──
  // ใต้ผ้าใบไม่มีเสาไฟ (เสา 9 ม. ทะลุผ้าใบ และผู้ใช้ไม่ต้องการเสากลางทางรถ) — ไฟแขวนจากโครงผ้าใบแทน
  for (let z = -80; z <= 80; z += 26) { if (z > B.sails.z0 - 1 && z < B.sails.z1 + 1) { lightAt(2, 7, z, 14); continue; } cyl(0.13, 9, 2, 0, z, C.white, 0.09); for (const dx of [-0.5, 0.5]) box(0.7, 0.14, 0.32, 2 + dx, 9, z, dark ? 0xfff3c4 : C.white); lightAt(2, 8.9, z, 14); }
}

/** ร้าน Cockpit กว้าง 22 × ลึก 14 ม. — พิกัดในชิ้นกึ่งกลาง (0, 0) หน้าร้านหัน −z · เดิมอยู่ท้ายแปลงปั๊ม (x −19…3 z 91…105 ของปั๊ม) — วางที่ x ปั๊ม − 8 · z ปั๊ม + 98 หมุน 0 = ตำแหน่งเดิม */
const COCKPIT = { x0: -11, x1: 11, z0: -7, z1: 7 } as const;
export function buildCockpit(k: BangchakKit) {
  const { box, cyl, lightAt, plane, dark } = k, C = palette(dark);
  const geo = (color: number, g: THREE.BufferGeometry) => k.geo(color, g);
  // ── Cockpit: ผนังข้าง/หลังขาว · หน้าบนสังกะสีลอนเหลือง ตัวอักษร COCKPIT น้ำเงินเข้ม + โทร 1369 · แถบแดงลอนใต้ป้าย · ป้ายบริการไอคอนแดง · ไฟสปอตไลท์แขนยื่น
  //    ซ้ายเป็นห้องรับรองกระจกกรอบดำ · ขวาช่องรถเข้า 3 ช่อง เสาแดง (มองเข้าไปเห็นข้างใน): ลิฟต์ยกรถสองเสา 3 ตัว (ตัวกลางยกรถขึ้น) · เครื่องถอดยาง เครื่องถ่วงล้อ
  //    ถังรองน้ำมันเครื่อง · ตู้เครื่องมือแดง · ชั้นวางยาง · ชั้นโชว์ล้อแม็ก · สายลมม้วนบนผนัง · พื้นอีพ็อกซีเทาเส้นเหลือง
  const bk = COCKPIT, bx = (bk.x0 + bk.x1) / 2, bz = (bk.z0 + bk.z1) / 2, bw = bk.x1 - bk.x0, bd = bk.z1 - bk.z0, H3 = 5.2, ck = { yel: 0xf3c51c, red: 0xd8262b, navy: 0x1d2a44 };
  box(bw, 0.06, bd, bx, 0.01, bz, 0x8d9196, true);                                              // พื้นอีพ็อกซีเทา
  box(bw, H3, 0.25, bx, 0, bk.z1 - 0.12, C.white); for (const x of [bk.x0 + 0.12, bk.x1 - 0.12]) box(0.25, H3, bd, x, 0, bz, C.white);
  box(bw + 0.3, 0.3, bd + 0.3, bx, H3, bz, C.white);
  // ห้องรับรองอยู่ฝั่ง +x = ซ้ายเมื่อมองจากลาน (รูปผู้ใช้) · ช่องซ่อมฝั่ง −x
  const office = bk.x1 - 6.5;
  box(0.2, H3, bd - 0.5, office, 0, bz + 0.25, C.white);                                         // ผนังกั้นห้องรับรอง
  // หน้าร้านบน: ลอนเหลือง (แถบแนวตั้งถี่) + แถบแดงลอน + ป้าย
  box(bw + 0.6, 2.4, 0.4, bx, H3 - 0.4, bk.z0 - 0.2, ck.yel); for (let x = bk.x0 - 0.2; x <= bk.x1 + 0.2; x += 0.25) box(0.06, 2.4, 0.05, x, H3 - 0.4, bk.z0 - 0.42, 0xe0b414);
  box(bw + 0.6, 1.0, 0.5, bx, H3 - 1.4, bk.z0 - 0.25, ck.red); for (let x = bk.x0 - 0.2; x <= bk.x1 + 0.2; x += 0.3) box(0.06, 1.0, 0.05, x, H3 - 1.4, bk.z0 - 0.52, 0xb51d22);
  plane(cockpitTex(), 11, 1.9, bk.x1 - 7, H3 + 0.85, bk.z0 - 0.45, Math.PI);
  plane(cockpitIconsTex(), 8, 1.0, bk.x0 + 5, H3 + 0.85, bk.z0 - 0.45, Math.PI);
  for (let x = bk.x0 + 1; x < bk.x1; x += 2.6) { box(0.06, 0.06, 1.3, x, H3 + 2.2, bk.z0 - 0.9, C.black); box(0.3, 0.12, 0.25, x, H3 + 2.15, bk.z0 - 1.55, C.black); lightAt(x, H3 + 2, bk.z0 - 2, 6); }
  // ห้องรับรอง: กระจกกรอบดำ ตัวอักษร COCKPIT แนวตั้งเหลือง โซฟา เคาน์เตอร์ ชั้นน้ำมันเครื่อง
  k.pane(bk.x1 - office - 0.5, 3.4, (office + bk.x1) / 2, 0.1, bk.z0 + 0.05, Math.PI); for (let x = office + 0.3; x <= bk.x1; x += 1.6) box(0.1, 3.5, 0.1, x, 0.1, bk.z0 + 0.05, C.black);
  box(bk.x1 - office, H3 - 3.6, 0.2, (office + bk.x1) / 2, 3.6, bk.z0 + 0.1, C.white); k.glow(cockpitVertTex(), 0.5, 2.4, bk.x1 - 3.8, 1.8, bk.z0 + 0.1, Math.PI);
  box(2.2, 0.45, 0.8, bk.x1 - 2, 0, bk.z0 + 4, C.black); box(2.2, 0.5, 0.2, bk.x1 - 2, 0.45, bk.z0 + 4.4, C.black);
  box(2.5, 1.05, 0.7, bk.x1 - 3.5, 0, bk.z1 - 2.5, ck.yel); box(0.4, 0.3, 0.3, bk.x1 - 3.5, 1.05, bk.z1 - 2.5, C.black);
  for (const y of [0.4, 1.0, 1.6]) { box(4, 0.04, 0.5, bk.x1 - 3, y, bk.z1 - 0.5, C.frame); for (let i = 0; i < 12; i++) box(0.18, 0.28, 0.14, bk.x1 - 4.7 + i * 0.32, y + 0.04, bk.z1 - 0.5, [0xe8b830, 0x1f5fbf, 0xd8262b, 0x2a9a4a][i % 4]); }
  k.lit(2, 0.03, 0.5, bk.x1 - 3, H3 - 0.4, bk.z0 + 3, 0xfff4dc); k.lit(2, 0.03, 0.5, bk.x1 - 3, H3 - 0.4, bk.z1 - 4, 0xfff4dc);
  // ช่องรถเข้า 3 ช่อง: เสาแดงสี่เหลี่ยม คานแดง ประตูม้วนเก็บบน
  const bay = (office - bk.x0) / 3;
  for (let i = 0; i <= 3; i++) box(0.5, H3 - 1.9, 0.5, bk.x0 + i * bay + (i === 0 ? 0.25 : i === 3 ? -0.25 : 0), 0, bk.z0 + 0.1, ck.red);
  box(office - bk.x0, 0.4, 0.4, (bk.x0 + office) / 2, H3 - 1.9, bk.z0 + 0.1, ck.red);
  for (let i = 0; i < 3; i++) {
    const cx = bk.x0 + (i + 0.5) * bay, zc2 = bz + 0.5;
    box(bay - 0.8, 0.5, 0.3, cx, H3 - 1.5, bk.z0 + 0.4, C.frame);                                // ม้วนประตูเหล็ก
    for (const dx of [-bay / 2 + 0.7, bay / 2 - 0.7]) box(0.08, 0.012, bd - 2, cx + dx, 0.03, zc2, 0xe8c21a, true);   // เส้นเหลืองช่องซ่อม
    // ลิฟต์ยกสองเสา: เสาน้ำเงิน แขนยก · ตัวกลางยกรถขึ้น 1.7 ม.
    for (const sx of [-1, 1]) { box(0.45, 3.6, 0.45, cx + sx * 1.75, 0, zc2, 0x2f5fa8); box(0.5, 0.15, 0.6, cx + sx * 1.75, 3.6, zc2, ck.red); }
    box(3.95, 0.12, 0.2, cx, 3.75, zc2, 0x2f5fa8);
    const up = i === 1 ? 1.7 : 0.15;
    for (const sx of [-1, 1]) for (const dz of [-1, 1]) box(0.12, 0.1, 1.3, cx + sx * 1.1, up, zc2 + dz * 0.7, ck.red);
    if (i === 1) k.car(cx, zc2, Math.PI / 2, 4, up + 0.12); else if (i === 0) k.car(cx, zc2 + 0.3, Math.PI / 2, 9);
    // ถังรองน้ำมันเครื่อง (ใต้รถที่ยก) / ช่องถ่ายน้ำมัน
    if (i === 1) { cyl(0.32, 1.0, cx, 0, zc2 + 0.5, 0xd8b21a); cyl(0.36, 0.06, cx, 1.0, zc2 + 0.5, C.black); cyl(0.03, 0.6, cx, 1.06, zc2 + 0.5, C.black); }
    if (i === 2) { box(1.6, 0.03, 3.6, cx, 0.02, zc2, C.black, true); box(1.0, 1.1, 0.7, cx + 1.2, 0, zc2 - 3, 0x3a3e44); }
  }
  // เครื่องมือ: ตู้เครื่องมือแดงหลายลิ้นชัก · เครื่องถอดยาง · เครื่องถ่วงล้อ · ปั๊มลม · สายลมม้วนบนผนัง
  for (let i = 0; i < 4; i++) { const x = bk.x0 + 1 + i * 1.1; box(1.0, 1.0, 0.55, x, 0, bk.z1 - 0.6, ck.red); for (let d = 0; d < 5; d++) box(0.9, 0.02, 0.02, x, 0.15 + d * 0.18, bk.z1 - 0.88, C.steel); }
  { const tx = office - 1.4, tz = bk.z1 - 3.5; box(0.9, 0.9, 0.9, tx, 0, tz, ck.red); cyl(0.4, 0.08, tx, 0.95, tz, C.steel); box(0.12, 1.3, 0.12, tx + 0.35, 0.9, tz, C.black); geo(C.black, new THREE.TorusGeometry(0.33, 0.12, 8, 18).rotateX(Math.PI / 2).translate(tx, 1.1, tz)); }
  { const tx = office - 1.4, tz = bk.z1 - 6; box(0.8, 1.0, 0.6, tx, 0, tz, 0x2f5fa8); box(0.5, 0.35, 0.05, tx, 1.25, tz - 0.3, C.black); cyl(0.05, 0.5, tx - 0.5, 0.75, tz, C.steel); }
  cyl(0.35, 1.2, bk.x0 + 0.8, 0, bz - 2, ck.red); for (const z of [bz - 4, bz + 1]) geo(ck.yel, new THREE.TorusGeometry(0.3, 0.03, 6, 16).translate(bk.x0 + 0.2, 2.6, z));
  // ชั้นวางยาง (ยางดำเรียงแนวตั้ง) · ชั้นโชว์ล้อแม็กบนผนังหลัง
  for (const y of [0.1, 1.0, 1.9]) { box(5, 0.05, 0.75, bk.x0 + 7.5, y, bk.z1 - 0.5, C.frame); for (let i = 0; i < 9; i++) geo(C.black, new THREE.TorusGeometry(0.3, 0.12, 8, 16).rotateY(Math.PI / 2).translate(bk.x0 + 5.3 + i * 0.55, y + 0.43, bk.z1 - 0.5)); }
  for (let i = 0; i < 6; i++) { const wx2 = bk.x0 + 11.5 + (i % 3) * 0.75, wy = 1.5 + Math.floor(i / 3) * 0.8; geo(C.black, new THREE.TorusGeometry(0.3, 0.1, 8, 16).translate(wx2, wy, bk.z1 - 0.32)); geo(C.steel, new THREE.CircleGeometry(0.26, 12).rotateY(Math.PI).translate(wx2, wy, bk.z1 - 0.34)); }
  for (let x = bk.x0 + 2; x < office - 1; x += 3) k.lit(1.6, 0.03, 0.3, x, H3 - 0.35, bz, 0xf4fbff);
  plane(tireBannerTex(), 5, 0.9, office - 3, H3 - 2.25, bk.z0 - 0.08, Math.PI);
}
