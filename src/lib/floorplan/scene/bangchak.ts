import * as THREE from "three";

/**
 * ปั๊มบางจาก สาขาเลียบคลองรังสิต (ผู้ใช้สั่ง 2569-10-16 แทนปั๊มสำเร็จรูปสีส้ม) — ปั้นด้วยโค้ดจากภาพดาวเทียมและรูปถ่ายของ Google Maps
 * พิกัดในชิ้น (ก่อนหมุน/ย้ายตามของวาง) หน่วยเมตร: x = หน้ากว้าง −21…21 (−x = ฝั่งซอยรังสิต-นครนายก 40 · +x = ฝั่งซอยคุ้มเกล้าเจริญสุข 2 = ทางรถเข้าในฉาก)
 * z = ความลึก −125…125 (−z = หน้าปั๊มติดถนนรังสิต-นครนายก 44 ริมคลอง)
 * ผัง (ดาวเทียม): หลังคาหัวจ่ายฝั่ง +x ใกล้หน้าปั๊ม · อาคารร้านแถวยาวหลังคาโซลาร์ฝั่ง −x ยาว ~140 ม. · ร้านกาแฟกลางลานฝั่ง +x · เต็นท์ร้านอาหาร · ลานจอดโล่งช่วงหลัง · อาคารท้ายแปลง
 * โทนสี: เขียวมะนาวของบางจาก + ขาว (ขอบหลังคาเขียว ใต้หลังคาขาว เสาขาวแถบเขียว ตู้จ่ายครอบเขียว)
 * ตำแหน่งของแข็ง (คนและรถเลี่ยง) อยู่ที่ campus-walk.pure.ts SOLIDS.bangchak · ช่องเติมและพนักงานอยู่ที่ BANGCHAK_BAYS — แก้ผังต้องแก้สามที่ให้ตรงกัน
 */
export const BANGCHAK = {
  canopy: { x0: 3.5, x1: 15.5, z0: -120, z1: -92, top: 5.6 },
  /** เกาะหัวจ่าย: แถว x × ตำแหน่ง z (เกาะยาว 5.4 ม. ตู้จ่ายสองตู้ต่อเกาะ = 12 หัวจ่าย) */
  islandX: [6.6, 12.4], islandZ: [-114, -106, -98],
  pylon: { x: 19.2, z: -112 },
  /** อาคารร้านแถวยาวฝั่ง −x (หน้าร้านหัน +x ที่ x −5.5) แบ่งร้านตามแนว z */
  row: { x0: -18.5, x1: -5.5 },
  shops: [
    { z0: -122, z1: -96, title: "ร้านขายของชำ", sub: "ของใช้ · เครื่องดื่ม · 24 ชม.", kind: "mart" },
    { z0: -96, z1: -84, title: "ห้องน้ำ", sub: "ชาย · หญิง · ผู้พิการ", kind: "wc" },
    { z0: -84, z1: -58, title: "ร้านอาหาร", sub: "ไก่ทอด · อาหารตามสั่ง", kind: "food" },
    { z0: -58, z1: -40, title: "ร้านซักผ้า", sub: "หยอดเหรียญ · อบผ้า 24 ชม.", kind: "laundry" },
    { z0: -40, z1: 18, title: "ศูนย์อาหาร", sub: "ก๋วยเตี๋ยวเรือ · ข้าวมันไก่ · บะหมี่เกี๊ยว", kind: "food" },
  ],
  cafe: { x0: 6, x1: 20, z0: -50, z1: -38 },
  tents: { x0: -3, x1: 12, z0: -30, z1: -12 },
  lot: { z0: 24, z1: 86 },
  back: { x0: -19, x1: 3, z0: 88, z1: 105 },
} as const;

/** ช่องเติม (รถจอดขนานแกน z หัวไปทาง −z) + เก้าอี้พนักงานบนเกาะ + ทางเดินพนักงาน (ข้างเก้าอี้ → ข้างรถ) · รถเข้าทาง z inZ จากฝั่ง +x ออกทาง z outZ */
export const BANGCHAK_BAYS = {
  gateX: 21.5, inZ: -86, outZ: -123, shirt: 0x4f9e35,
  bays: [
    { x: 4.0, z: -114, seat: [6.6, -111.6], walk: [[5.7, -111.6], [5.5, -113.8]] },
    { x: 9.5, z: -106, seat: [6.6, -103.6], walk: [[7.45, -103.6], [7.75, -105.8]] },
    { x: 15.0, z: -98, seat: [12.4, -95.6], walk: [[13.25, -95.6], [13.6, -97.8]] },
  ] as { x: number; z: number; seat: [number, number]; walk: [number, number][] }[],
};

type Box = (w: number, h: number, d: number, x: number, y0: number, z: number, color: number, flat?: boolean) => void;
type Cyl = (r: number, h: number, x: number, y0: number, z: number, color: number, rTop?: number) => void;
export interface BangchakKit { box: Box; cyl: Cyl; geo: (color: number, g: THREE.BufferGeometry) => void; lightAt: (x: number, y: number, z: number, r: number) => void; plane: (map: THREE.Texture, w: number, h: number, x: number, y: number, z: number, rotY: number) => void; dark: boolean; glass: number }

const tex = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => {
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h; const c = cv.getContext("2d"); if (c) draw(c);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
};
const FONT = (px: number, wt = 700) => `${wt} ${px}px "Noto Sans Thai", "Geist", system-ui, sans-serif`;
/** ป้ายร้าน: พื้นเขียวบางจาก ตัวอักษรขาว สองบรรทัด */
const shopSign = (title: string, sub: string) => tex(1024, 192, (c) => {
  c.fillStyle = "#6fb93a"; c.fillRect(0, 0, 1024, 192); c.fillStyle = "#ffffff"; c.fillRect(0, 176, 1024, 16);
  c.textBaseline = "middle"; c.fillStyle = "#ffffff"; c.font = FONT(86); c.fillText(title, 36, 70); c.font = FONT(44, 500); c.fillText(sub, 38, 140);
});
/** ป้ายเสาสูง: หัวป้ายเขียว โลโก้ตัวอักษร · ป้ายราคาพื้นเข้ม */
const pylonHead = () => tex(512, 640, (c) => {
  c.fillStyle = "#6fb93a"; c.fillRect(0, 0, 512, 640); c.fillStyle = "#ffffff";
  c.beginPath(); c.arc(256, 220, 150, 0, Math.PI * 2); c.fill(); c.fillStyle = "#6fb93a"; c.beginPath(); c.ellipse(256, 220, 95, 130, 0.5, 0, Math.PI * 2); c.fill();
  c.fillStyle = "#ffffff"; c.textAlign = "center"; c.textBaseline = "middle"; c.font = FONT(110); c.fillText("บางจาก", 256, 470); c.font = FONT(56, 500); c.fillText("BANGCHAK", 256, 570);
});
const priceBoard = () => tex(512, 768, (c) => {
  c.fillStyle = "#16201a"; c.fillRect(0, 0, 512, 768);
  const rows: [string, string, string][] = [["ไฮดีเซล", "31.94", "#2f6fd6"], ["ไฮพรีเมียม 97", "45.84", "#d64040"], ["แก๊สโซฮอล์ 95", "38.15", "#e08a1f"], ["แก๊สโซฮอล์ 91", "37.78", "#3aa04a"], ["E20", "35.84", "#2aa59a"]];
  c.textBaseline = "middle";
  rows.forEach(([name, price, col], i) => {
    const y = 76 + i * 148; c.fillStyle = col; c.fillRect(20, y - 56, 472, 112);
    c.fillStyle = "#ffffff"; c.font = FONT(44); c.textAlign = "left"; c.fillText(name, 40, y - 18); c.font = FONT(64); c.textAlign = "right"; c.fillStyle = "#fff6a8"; c.fillText(price, 476, y + 22);
  });
});

/** ปั้นปั๊มทั้งแปลง (ผ่านตัวช่วยของ buildCampusProps — พิกัดในชิ้น) */
export function buildBangchak(k: BangchakKit) {
  const { box, cyl, lightAt, plane, dark } = k, B = BANGCHAK;
  const C = {
    green: dark ? 0x4d7f2a : 0x79c043, deep: dark ? 0x2a4a1c : 0x3f8a2b, white: dark ? 0x8f9290 : 0xf3f4f1, under: dark ? 0x9a9d9a : 0xfbfbf8,
    concrete: dark ? 0x45484a : 0xb9bcb8, asphalt: dark ? 0x2c2f32 : 0x7a7e82, mark: dark ? 0x9a9c98 : 0xf2f2ee, solar: dark ? 0x141c2c : 0x24365a,
    frame: dark ? 0x55595c : 0xb5b9bc, red: dark ? 0x7a2622 : 0xd8382f, tent: dark ? 0xa3a6a2 : 0xf7f7f3, wood: dark ? 0x4a3a2c : 0x9a7652, dark: 0x1c1f24,
  };
  // พื้น: คอนกรีตทั้งแปลง · ทางรถใต้หลังคาและทางเข้าออกเป็นแอสฟัลต์ · เส้นช่องจอด
  box(42, 0.05, 250, 0, -0.04, 0, C.concrete, true);
  box(20, 0.02, 44, 10, 0.01, -102, C.asphalt, true);
  for (let z = B.lot.z0; z < B.lot.z1; z += 2.6) for (const x of [-9, 1, 11]) box(5, 0.012, 0.12, x, 0.03, z, C.mark, true);
  for (let z = -36; z < 16; z += 2.6) box(5, 0.012, 0.12, 0, 0.03, z, C.mark, true);
  // ── หลังคาหัวจ่าย: ขอบเขียวสูง 0.9 ม. เส้นเขียวเข้มใต้ขอบ ใต้หลังคาขาว ──
  const cp = B.canopy, cx = (cp.x0 + cp.x1) / 2, cz = (cp.z0 + cp.z1) / 2, cw = cp.x1 - cp.x0, cd = cp.z1 - cp.z0;
  box(cw, 0.3, cd, cx, cp.top, cz, C.under);
  box(cw + 0.2, 0.1, cd + 0.2, cx, cp.top + 0.85, cz, C.white);
  for (const s of [-1, 1]) { box(cw + 0.5, 0.95, 0.2, cx, cp.top - 0.05, cz + s * (cd / 2 + 0.15), C.green); box(0.2, 0.95, cd + 0.5, cx + s * (cw / 2 + 0.15), cp.top - 0.05, cz, C.green); }
  for (const s of [-1, 1]) { box(cw + 0.5, 0.08, 0.22, cx, cp.top - 0.12, cz + s * (cd / 2 + 0.16), C.deep); box(0.22, 0.08, cd + 0.5, cx + s * (cw / 2 + 0.16), cp.top - 0.12, cz, C.deep); }
  // มุมมนของขอบหลังคา (ทรงกระบอกเขียวที่สี่มุม)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(0.32, 0.95, cx + sx * (cw / 2 + 0.05), cp.top - 0.05, cz + sz * (cd / 2 + 0.05), C.green);
  // ── เกาะหัวจ่าย 6 เกาะ: ขอบขาวคาดเขียว ตู้จ่ายครอบเขียว เสาขาวแถบเขียวกลางเกาะ เสากันชนแดง ──
  for (const ix of B.islandX) for (const iz of B.islandZ) {
    box(1.2, 0.16, 5.4, ix, 0, iz, C.white); box(1.24, 0.05, 5.44, ix, 0.16, iz, C.green);
    for (const dz of [-1.3, 1.3]) {
      box(0.78, 1.7, 0.48, ix, 0.21, iz + dz, C.white); box(0.84, 0.32, 0.54, ix, 1.91, iz + dz, C.green);
      for (const sx of [-1, 1]) box(0.02, 0.32, 0.36, ix + sx * 0.4, 1.3, iz + dz, C.dark);   // จอตัวเลขสองฝั่ง
      for (const sx of [-1, 1]) box(0.06, 0.5, 0.06, ix + sx * 0.42, 0.75, iz + dz - 0.12, C.dark); // หัวจ่ายแขวน
    }
    box(0.55, cp.top - 0.21, 0.55, ix, 0.21, iz, C.white); box(0.57, 2.4, 0.1, ix, 1.4, iz - 0.28, C.green); box(0.57, 2.4, 0.1, ix, 1.4, iz + 0.28, C.green);
    for (const dz of [-2.95, 2.95]) cyl(0.09, 0.95, ix, 0, iz + dz, C.red);
    lightAt(ix, cp.top - 0.2, iz, 7);
  }
  // ── ป้ายเสาสูง (หันหน้าป้ายไปทาง ±x) ──
  const py = B.pylon;
  box(0.7, 12.2, 2.3, py.x, 0, py.z, C.white); box(0.74, 3.0, 2.34, py.x, 9.2, py.z, C.green);
  const head = pylonHead(), price = priceBoard();
  for (const s of [-1, 1]) { plane(head, 2.1, 2.7, py.x + s * 0.39, 10.7, py.z, (s * Math.PI) / 2); plane(price, 1.9, 2.85, py.x + s * 0.37, 6.8, py.z, (s * Math.PI) / 2); }
  lightAt(py.x, 0.5, py.z, 6);
  // ── อาคารร้านแถวยาว: ผนังขาว หน้ากระจก ขอบป้ายเขียว กันสาดทางเดิน หลังคาแผงโซลาร์ ──
  const r = B.row, rx = (r.x0 + r.x1) / 2, rw = r.x1 - r.x0, H = 4.4;
  for (const s of B.shops) {
    const L = s.z1 - s.z0, zc = (s.z0 + s.z1) / 2;
    box(rw, H, L - 0.2, rx, 0, zc, C.white);
    box(0.1, 2.7, L - 1.6, r.x1 + 0.02, 0.25, zc, k.glass);
    for (let z = s.z0 + 0.6; z <= s.z1 - 0.5; z += 3.2) box(0.14, 2.9, 0.12, r.x1 + 0.08, 0.15, z, C.frame);
    box(0.5, 1.0, L, r.x1 + 0.25, H - 1.05, zc, C.green);
    plane(shopSign(s.title, s.sub), Math.min(L - 1, 14), 0.9, r.x1 + 0.52, H - 0.55, zc, Math.PI / 2);
    // กันสาดทางเดินหน้าร้าน + เสา
    box(2.6, 0.14, L, r.x1 + 1.3, 3.0, zc, C.white); for (let z = s.z0 + 1; z < s.z1; z += 6) cyl(0.08, 3.0, r.x1 + 2.45, 0, z, C.frame);
    box(rw + 0.3, 0.25, L, rx, H, zc, C.white);
    for (let z = s.z0 + 1.2; z < s.z1 - 0.8; z += 2.1) for (const x of [rx - 3.3, rx + 3.3]) box(5.6, 0.08, 1.7, x, H + 0.45, z, C.solar);
    for (let z = s.z0 + 4; z < s.z1; z += 10) lightAt(r.x1 + 1.3, 2.9, z, 7);
    // ของข้างในที่เห็นผ่านกระจก
    if (s.kind === "laundry") for (let z = s.z0 + 1.5; z < s.z1 - 1; z += 1.1) { box(0.75, 0.9, 0.75, r.x1 - 0.9, 0, z, C.white); cyl(0.24, 0.04, r.x1 - 0.5, 0.45, z, C.dark); box(0.75, 0.9, 0.75, r.x1 - 0.9, 0.9, z, C.white); }
    if (s.kind === "mart") for (let z = s.z0 + 2; z < s.z1 - 2; z += 3) box(4.5, 1.6, 0.6, r.x1 - 4, 0, z, C.green);
    if (s.kind === "wc") for (const [z, col] of [[s.z0 + 3, 0x2f6fd6], [s.z1 - 3, 0xd64e7a]] as const) box(0.06, 0.6, 0.6, r.x1 + 0.12, 2.0, z, col);
    if (s.kind === "food") for (let z = s.z0 + 2.5; z < s.z1 - 2; z += 4) { box(0.9, 0.75, 1.8, r.x1 + 1.3, 0, z, C.white); for (const dx of [-0.75, 0.75]) cyl(0.18, 0.45, r.x1 + 1.3 + dx, 0, z, C.green); }
  }
  // ── ร้านกาแฟกลางลาน (หน้ากระจกหันทาง −z ไปทางหัวจ่าย) ──
  const cf = B.cafe, fx = (cf.x0 + cf.x1) / 2, fz = (cf.z0 + cf.z1) / 2, fw = cf.x1 - cf.x0, fd = cf.z1 - cf.z0;
  box(fw, 4, fd, fx, 0, fz, C.white); box(fw - 1.6, 2.6, 0.1, fx, 0.25, cf.z0 - 0.02, k.glass); box(fw, 0.9, 0.45, fx, 3.0, cf.z0 - 0.22, C.green);
  plane(shopSign("กาแฟ · เบเกอรี่", "เปิด 06:00–22:00"), fw - 2, 0.82, fx, 3.45, cf.z0 - 0.47, Math.PI);
  box(fw + 0.3, 0.25, fd + 0.3, fx, 4, fz, C.white);
  for (let z = cf.z0 + 1.2; z < cf.z1 - 0.8; z += 2.1) box(fw - 2, 0.08, 1.7, fx, 4.45, z, C.solar);
  lightAt(fx, 3, cf.z0 - 1.5, 8);
  // ── เต็นท์ผ้าใบร้านอาหาร (ทรงจั่วปลายแหลม) + โต๊ะ ──
  const t = B.tents, tw = (t.x1 - t.x0) / 3;
  for (let i = 0; i < 3; i++) for (const tz of [t.z0 + 4.5, t.z1 - 4.5]) {
    const x = t.x0 + tw * (i + 0.5);
    k.geo(C.tent, new THREE.ConeGeometry(tw * 0.72, 1.8, 4).rotateY(Math.PI / 4).translate(x, 4.1, tz));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(0.07, 3.2, x + sx * tw * 0.45, 0, tz + sz * tw * 0.45, C.frame);
    box(1.6, 0.75, 0.9, x, 0, tz, C.wood); for (const sz of [-0.7, 0.7]) box(1.4, 0.45, 0.35, x, 0, tz + sz, C.wood);
    lightAt(x, 3.0, tz, 6);
  }
  // ── อาคารท้ายแปลง (โกดัง/สำนักงาน) ──
  const bk = B.back, bx = (bk.x0 + bk.x1) / 2, bz = (bk.z0 + bk.z1) / 2;
  box(bk.x1 - bk.x0, 5, bk.z1 - bk.z0, bx, 0, bz, C.white); box(bk.x1 - bk.x0 + 0.2, 0.9, 0.3, bx, 4.1, bk.z0 - 0.15, C.green);
  box(bk.x1 - bk.x0 + 0.4, 0.3, bk.z1 - bk.z0 + 0.4, bx, 5, bz, C.white);
  // ไฟส่องลาน
  for (let z = -70; z <= 90; z += 32) { cyl(0.12, 7, 14, 0, z, C.frame, 0.09); box(1.4, 0.12, 0.35, 13.5, 7, z, dark ? 0xfff3c4 : C.white); lightAt(13.4, 6.9, z, 12); }
}
