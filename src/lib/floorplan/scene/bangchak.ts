import * as THREE from "three";

/**
 * ปั๊มบางจาก สาขาเลียบคลองรังสิต (ผู้ใช้สั่ง 2569-10-16 แทนปั๊มสำเร็จรูปสีส้ม) — ปั้นด้วยโค้ดจากภาพดาวเทียมและรูปถ่ายของ Google Maps
 * พิกัดในชิ้น (ก่อนหมุน/ย้ายตามของวาง) หน่วยเมตร: x = หน้ากว้าง −21…21 (−x = ฝั่งซอยรังสิต-นครนายก 40 · +x = ฝั่งซอยคุ้มเกล้าเจริญสุข 2 = ทางรถเข้าในฉาก)
 * z = ความลึก −125…125 (−z = หน้าปั๊มติดถนนรังสิต-นครนายก 44 ริมคลอง — ทางเข้าออกอยู่ด้านนี้ วางให้ด้าน −z หันเข้าซอย)
 * หน้าปั๊ม (รูป Street View ผู้ใช้ 2569-10-16): มองจากถนน ทางเข้าซ้าย (+x) ทางออกขวา (−x) เกาะกลางขอบแดงขาวมีไม้พุ่มและป้ายร้านกลม ป้ายสัญลักษณ์สูง ~14 ม. ตั้งกลางเกาะ · ป้ายราคาน้ำมัน LED สูง ~4 ม. ข้างทางออก
 * ผัง (ดาวเทียม): หลังคาหัวจ่ายฝั่ง +x ใกล้หน้าปั๊ม · อาคารร้านแถวยาวหลังคาโซลาร์ฝั่ง −x ยาว ~140 ม. · ร้านกาแฟกลางลานฝั่ง +x · เต็นท์ร้านอาหาร · ลานจอดโล่งช่วงหลัง · อาคารท้ายแปลง
 * โทนสี: เขียวมะนาวของบางจาก + ขาว (ขอบหลังคาเขียว ใต้หลังคาขาว เสาขาวแถบเขียว ตู้จ่ายครอบเขียว)
 * ตำแหน่งของแข็ง (คนและรถเลี่ยง) อยู่ที่ campus-walk.pure.ts SOLIDS.bangchak · ช่องเติมและพนักงานอยู่ที่ BANGCHAK_BAYS — แก้ผังต้องแก้สามที่ให้ตรงกัน
 */
export const BANGCHAK = {
  // หลังคาหัวจ่ายเริ่มลึกจากหน้าปั๊ม 9 ม. — รถจากทางเข้าต้องมีที่เลี้ยวไปช่องฝั่งซ้ายสุดก่อนถึงเกาะ (จำลอง: เดิม 5 ม. รถเฉี่ยวเกาะกลาง)
  // ยาว 30 × กว้าง 10 ม. (ผู้ใช้วัดจากแผนที่ 2569-10-16)
  canopy: { x0: 4.5, x1: 14.5, z0: -117, z1: -87, top: 5.6 },
  /** เกาะหัวจ่าย 3 เกาะเรียงตามแนวยาวหลังคา (กลางหลังคา x 9.5) เกาะละ 2 ตู้ สายเติมสองฝั่ง = 6 ตู้ เติมพร้อมกันได้ 12 คัน (ผู้ใช้ยืนยันจากรูป 2569-10-16) · เสาขาวกลางเกาะ */
  islandX: [9.5], islandZ: [-110, -102, -94],
  /** เกาะกลางหน้าปั๊มระหว่างทางเข้า (x 4.5…13) กับทางออก (x −3…0.5) · ป้ายสัญลักษณ์กลางเกาะ · ป้ายราคาข้างทางออก · ศาลพระภูมิหน้าอาคาร */
  median: { x0: 0.5, x1: 4.5, z0: -125, z1: -118.5 }, pylon: { x: 2.5, z: -122 }, price: { x: -4.2, z: -124.2 }, shrine: { x: -9.5, z: -124 },
  /** อาคารร้านแถวยาวฝั่ง −x (หน้าร้านหัน +x ที่ x −5.5) แบ่งร้านตามแนว z */
  row: { x0: -18.5, x1: -5.5 },
  shops: [
    { z0: -122, z1: -96, title: "Lemon Farm", sub: "ร้านขายของชำ · ออร์แกนิก", kind: "mart", bg: "#2f7a3a" },
    { z0: -96, z1: -84, title: "ห้องน้ำ", sub: "ชาย · หญิง · ผู้พิการ", kind: "wc", bg: "#6fb93a" },
    { z0: -84, z1: -58, title: "KFC", sub: "ไก่ทอด · ร้านอาหาร", kind: "food", bg: "#c8102e" },
    { z0: -58, z1: -40, title: "ร้านซักผ้า", sub: "หยอดเหรียญ · อบผ้า 24 ชม.", kind: "laundry", bg: "#2f86c9" },
    { z0: -40, z1: 18, title: "เจ๊แดงสามย่าน", sub: "ร้านอาหาร · ก๋วยเตี๋ยวเรือ · บะหมี่เกี๊ยว", kind: "food", bg: "#d33a2c" },
  ],
  /**
   * อาคารขาวสองชั้นติดกำแพงฝั่งซอยคุ้มเกล้าฯ ระหว่างประตูข้างสองช่อง (Street View ผู้ใช้ 2569-10-16): ผนังขาวเรียบ แอร์เรียงตามผนังฝั่งซอย บันไดเหล็กดำปลายเหนือ
   * ปลายใต้ผนังแผ่นฉลุลายเรขาคณิต + หลังคาผ้าใบโค้งหน้าอาคาร · ด้านในลาน (−x) ชั้นล่างเป็นร้าน Inthanin
   */
  annex: { x0: 9, x1: 19.4, z0: -62, z1: 19, h: 7.6 },
  /** กำแพงคอนกรีตแผ่นสำเร็จตลอดแนวฝั่งซอยคุ้มเกล้าฯ (x wallX) · ประตูข้างสองช่อง (กลางช่อง z · กว้าง gateW) — ช่องที่ 2 ห่างหน้าปั๊ม ~57 ม. · ช่องแรกลึกเข้าไปอีก ~96 ม. (พิกัดจริงจากผู้ใช้) */
  wallX: 20.85, gates: [-68, 28], gateW: 7,
  tents: { x0: -3, x1: 7.5, z0: -30, z1: -12 },
  lot: { z0: 24, z1: 86 },
  back: { x0: -19, x1: 3, z0: 88, z1: 105 },
} as const;

/**
 * ช่องเติม (รถจอดขนานแกน z หัวไปทาง +z) + เก้าอี้พนักงานบนเกาะ + ทางเดินพนักงาน (ข้างเก้าอี้ → ข้างรถ)
 * รถเข้าทางเข้าหน้าปั๊ม (x 8.5) → ช่องเติม → ขับต่อไปทาง +z ถึง z −82 → เลี้ยวมาทางออก (x −0.8 ระหว่างหลังคาหัวจ่ายกับเสากันสาดหน้าร้าน) → ออกหน้าปั๊ม
 */
export const BANGCHAK_BAYS = {
  gateIn: [8.5, -128] as [number, number], gateOut: [-0.8, -128] as [number, number], shirt: 0x4f9e35,
  // ช่องฝั่ง +x ของเกาะ: เข้า-ออกทางแนว x 16.8 (ระหว่างหลังคากับกำแพง) — ไม่ผ่านช่องที่มีรถจอดเติมอยู่ในแถวเดียวกัน
  inPts: (b: { x: number; z: number }): [number, number][] => (b.x > 9.5 ? [[8.5, -122.5], [16.8, -118], [16.8, b.z - 6], [b.x, b.z]] : [[8.5, -122.5], [b.x, -115], [b.x, b.z]]),
  outPts: (b: { x: number; z: number }): [number, number][] => (b.x > 9.5 ? [[16.8, b.z + 6], [16.8, -82], [-0.8, -82]] : [[b.x, -82], [-0.8, -82]]),
  bays: [
    { x: 6.2, z: -102, seat: [9.5, -99.4], walk: [[8.8, -99.4], [7.35, -101]] },
    { x: 12.8, z: -110, seat: [9.5, -112.6], walk: [[10.2, -112.6], [11.65, -110.6]] },
    { x: 12.8, z: -94, seat: [9.5, -91.4], walk: [[10.2, -91.4], [11.65, -93.4]] },
  ] as { x: number; z: number; seat: [number, number]; walk: [number, number][] }[],
};

type Box = (w: number, h: number, d: number, x: number, y0: number, z: number, color: number, flat?: boolean) => void;
type Cyl = (r: number, h: number, x: number, y0: number, z: number, color: number, rTop?: number) => void;
type Plane = (map: THREE.Texture, w: number, h: number, x: number, y: number, z: number, rotY: number) => void;
/** plane = แผ่นลายผิวรับแสง · glow = แผ่นเรืองแสงเอง (ไม่รับแสง — จอ LED ป้ายราคา) */
export interface BangchakKit { box: Box; cyl: Cyl; geo: (color: number, g: THREE.BufferGeometry) => void; lightAt: (x: number, y: number, z: number, r: number) => void; plane: Plane; glow: Plane; dark: boolean; glass: number }

const tex = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => {
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h; const c = cv.getContext("2d"); if (c) draw(c);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
};
const FONT = (px: number, wt = 700) => `${wt} ${px}px "Noto Sans Thai", "Geist", system-ui, sans-serif`;
/** ป้ายร้าน: พื้นสีของร้าน (ค่าเริ่มเขียวบางจาก) ตัวอักษรขาว สองบรรทัด */
const shopSign = (title: string, sub: string, bg = "#6fb93a") => tex(1024, 192, (c) => {
  c.fillStyle = bg; c.fillRect(0, 0, 1024, 192); c.fillStyle = "#ffffff"; c.fillRect(0, 176, 1024, 16);
  c.textBaseline = "middle"; c.fillStyle = "#ffffff"; c.font = FONT(86); c.fillText(title, 36, 70); c.font = FONT(44, 500); c.fillText(sub, 38, 140);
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

/** ปั้นปั๊มทั้งแปลง (ผ่านตัวช่วยของ buildCampusProps — พิกัดในชิ้น) */
export function buildBangchak(k: BangchakKit) {
  const { box, cyl, lightAt, plane, glow, dark } = k, B = BANGCHAK;
  const C = {
    green: dark ? 0x4d7f2a : 0x79c043, deep: dark ? 0x2a4a1c : 0x3f8a2b, white: dark ? 0x8f9290 : 0xf3f4f1, under: dark ? 0x9a9d9a : 0xfbfbf8,
    concrete: dark ? 0x45484a : 0xb9bcb8, asphalt: dark ? 0x2c2f32 : 0x7a7e82, mark: dark ? 0x9a9c98 : 0xf2f2ee, solar: dark ? 0x141c2c : 0x24365a,
    frame: dark ? 0x55595c : 0xb5b9bc, red: dark ? 0x7a2622 : 0xd8382f, paver: dark ? 0x3e4143 : 0x8f9396, bush: dark ? 0x22401f : 0x4f8f3a, gold: dark ? 0x7a6230 : 0xd6ab4a, panel: dark ? 0x6c6e70 : 0xd3d4d2, tent: dark ? 0xa3a6a2 : 0xf7f7f3, wood: dark ? 0x4a3a2c : 0x9a7652, dark: 0x1c1f24,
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
    // ตู้จ่ายสองตู้ต่อเกาะ (หัวท้ายเสา) สายเติมสองฝั่ง: จอและหัวจ่ายทั้งสองด้าน · ป้ายชนิดน้ำมันเหนือตู้
    for (const dz of [-1.7, 1.7]) {
      box(0.9, 1.8, 1.1, ix, 0.21, iz + dz, C.white); box(0.96, 0.34, 1.16, ix, 2.01, iz + dz, C.green);
      for (const sx of [-1, 1]) { box(0.02, 0.36, 0.5, ix + sx * 0.46, 1.4, iz + dz, C.dark); for (const hz of [-0.3, 0, 0.3]) box(0.07, 0.5, 0.07, ix + sx * 0.49, 0.75, iz + dz + hz, C.dark); }
      box(0.1, 0.55, 1.5, ix, 2.9, iz + dz, C.green);
    }
    // เสาหลังคากลางเกาะ: ขาวบานออกด้านบน แถบเขียวด้านใน (ตามรูป)
    box(0.6, cp.top - 1.6, 0.6, ix, 0.21, iz, C.white); k.geo(C.white, new THREE.CylinderGeometry(0.9, 0.34, 1.4, 4).rotateY(Math.PI / 4).translate(ix, cp.top - 0.7, iz));
    box(0.62, 2.6, 0.1, ix, 1.2, iz - 0.31, C.green); box(0.62, 2.6, 0.1, ix, 1.2, iz + 0.31, C.green);
    for (const dz of [-2.95, 2.95]) cyl(0.09, 0.95, ix, 0, iz + dz, C.red);
    lightAt(ix, cp.top - 0.2, iz, 7);
  }
  // ── หน้าปั๊ม: เกาะกลางขอบแดงขาว (ไม้พุ่ม ป้ายร้านกลมบนเสา) ระหว่างทางเข้า (+x) กับทางออก (−x) · ขอบทางแดงขาวสองข้าง ──
  const md = B.median, mx = (md.x0 + md.x1) / 2, mz = (md.z0 + md.z1) / 2, mw = md.x1 - md.x0, mdd = md.z1 - md.z0;
  box(mw, 0.16, mdd, mx, 0, mz, C.paver);
  for (let i = 0; i * 1.2 < 2 * (mw + mdd); i++) {
    const t = i * 1.2, col = i % 2 ? C.white : C.red;
    if (t < mw) box(1.2, 0.2, 0.22, md.x0 + t + 0.6, 0, md.z0, col); else if (t < mw + mdd) box(0.22, 0.2, 1.2, md.x1, 0, md.z0 + (t - mw) + 0.6, col);
    else if (t < 2 * mw + mdd) box(1.2, 0.2, 0.22, md.x1 - (t - mw - mdd) - 0.6, 0, md.z1, col); else box(0.22, 0.2, 1.2, md.x0, 0, md.z1 - (t - 2 * mw - mdd) - 0.6, col);
  }
  for (const [x, z, r] of [[1.2, -123.8, 0.7], [3.8, -123.6, 0.8], [1.4, -119.6, 0.6], [3.6, -119.8, 0.75]] as const) k.geo(C.bush, new THREE.SphereGeometry(r, 10, 8).translate(x, 0.16 + r * 0.8, z));
  for (let i = 0; i < 7; i++) { const x = md.x0 + 0.4 + i * 0.52, z = md.z0 + 0.5 + (i % 2) * 0.35; cyl(0.03, 1.1, x, 0.16, z, C.frame); cyl(0.22, 0.04, x, 1.3, z, i % 3 ? C.white : C.red); }
  // ขอบทางเข้า/ออกฝั่งนอก (ขอบแดงขาวตามแนวถนน)
  for (const [x0, x1] of [[13, 21], [-21, -3]] as const) for (let x = x0; x < x1; x += 1.2) box(1.2, 0.2, 0.3, x + 0.6, 0, -124.8, Math.round((x - x0) / 1.2) % 2 ? C.white : C.red);
  // ── ป้ายสัญลักษณ์สูง ~14 ม.: โครงเหล็กเขียวสองขา + ค้ำเฉียง · ขาซ้ายสูงตลอดถึงยอด · หัวป้ายโลโก้ + ป้ายร้านในปั๊ม (หันหน้าป้ายทาง ±z) ──
  const py = B.pylon, legY = 7.4;
  box(0.45, 14.6, 0.45, py.x - 1.75, 0.16, py.z, C.green); box(0.4, legY, 0.4, py.x + 1.55, 0.16, py.z, C.green);
  for (const y of [2.2, 4.6]) { box(3.1, 0.22, 0.25, py.x - 0.1, y, py.z, C.green); k.geo(C.green, new THREE.BoxGeometry(3.6, 0.18, 0.2).rotateZ(-0.62).translate(py.x - 0.1, y + 1.2, py.z)); }
  box(3.5, 6.9, 0.5, py.x, legY + 0.16, py.z, C.white);
  const logo = logoTex();
  const tenants: [THREE.Texture, number, number, number][] = [
    [tenantTex("Inthanin", "#3a3a3c"), 0, 10.0, 3.3], [tenantTex("KFC", "#c8102e"), -0.85, 8.95, 1.6], [tenantTex("Lemon Farm", "#1f6b3a", "#ffffff", "Organic"), 0.85, 8.95, 1.6],
    [tenantTex("De Fleur", "#e7a1b8", "#ffffff", "CLINIC"), -0.85, 7.95, 1.6], [tenantTex("เจ๊แดง", "#d33a2c"), 0.85, 7.95, 1.6],
  ];
  for (const s of [-1, 1]) {
    const rot = s < 0 ? Math.PI : 0, zf = py.z + s * 0.26;
    plane(logo, 3.3, 3.3, py.x, legY + 5.25, zf, rot);
    for (const [t, dx, y, w] of tenants) plane(t, w, 0.95, py.x + (s < 0 ? -dx : dx), y + 0.16, zf, rot);
  }
  lightAt(py.x, 1, py.z - 1, 6);
  // ── ป้ายราคาน้ำมัน LED สูง ~4 ม. ข้างทางออก: ตัวขาว ขอบเขียวโค้งด้านหนึ่ง แผ่นชื่อน้ำมัน + จอ LED ──
  const pr = B.price;
  box(1.9, 4.1, 0.45, pr.x, 0, pr.z, C.white); box(0.18, 4.25, 0.5, pr.x + 1.0, 0, pr.z, C.green); cyl(0.25, 0.5, pr.x + 0.95, 3.95, pr.z, C.green);
  const labels = priceLabels(), led = priceLed();
  for (const s of [-1, 1]) { const rot = s < 0 ? Math.PI : 0, zf = pr.z + s * 0.235; plane(labels, 0.85, 3.0, pr.x + (s < 0 ? 0.42 : -0.42), 2.05, zf, rot); glow(led, 0.85, 3.0, pr.x + (s < 0 ? -0.42 : 0.42), 2.05, zf, rot); }
  // ── ศาลพระภูมิหน้าอาคาร (ทองบนแท่นขาว) ──
  const sh = B.shrine;
  box(1.4, 1.0, 1.4, sh.x, 0, sh.z, C.white); cyl(0.12, 0.9, sh.x, 1.0, sh.z, C.white); box(1.0, 0.9, 1.0, sh.x, 1.9, sh.z, C.gold);
  k.geo(C.gold, new THREE.ConeGeometry(0.75, 1.1, 4).rotateY(Math.PI / 4).translate(sh.x, 3.35, sh.z)); cyl(0.04, 0.5, sh.x, 3.9, sh.z, C.gold, 0.01);
  // ── อาคารร้านแถวยาว: ผนังขาว หน้ากระจก ขอบป้ายเขียว กันสาดทางเดิน หลังคาแผงโซลาร์ ──
  const r = B.row, rx = (r.x0 + r.x1) / 2, rw = r.x1 - r.x0, H = 4.4;
  for (const s of B.shops) {
    const L = s.z1 - s.z0, zc = (s.z0 + s.z1) / 2;
    box(rw, H, L - 0.2, rx, 0, zc, C.white);
    box(0.1, 2.7, L - 1.6, r.x1 + 0.02, 0.25, zc, k.glass);
    for (let z = s.z0 + 0.6; z <= s.z1 - 0.5; z += 3.2) box(0.14, 2.9, 0.12, r.x1 + 0.08, 0.15, z, C.frame);
    box(0.5, 1.0, L, r.x1 + 0.25, H - 1.05, zc, C.green);
    plane(shopSign(s.title, s.sub, s.bg), Math.min(L - 1, 14), 0.9, r.x1 + 0.52, H - 0.55, zc, Math.PI / 2);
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
  // ── อาคารขาวสองชั้นติดกำแพง (ระหว่างประตูข้าง) ──
  const ax = B.annex, axc = (ax.x0 + ax.x1) / 2, azc = (ax.z0 + ax.z1) / 2, aw = ax.x1 - ax.x0, ad = ax.z1 - ax.z0;
  box(aw, ax.h, ad, axc, 0, azc, C.white); box(aw + 0.3, 0.35, ad + 0.3, axc, ax.h, azc, C.white);
  for (let z = ax.z0 + 1; z < ax.z1; z += 1.6) box(0.05, 0.9, 0.05, axc, ax.h + 0.35, z, C.dark);   // ราวกันตกบนหลังคา
  box(aw, 0.05, ad, axc, ax.h + 1.2, azc, C.frame);
  // ฝั่งซอย: แอร์เรียงเป็นกลุ่ม · ท่อน้ำทิ้งแนวตั้ง · ช่องระบายเล็ก
  for (let z = ax.z0 + 4; z < ax.z1 - 3; z += 7) for (const [dz, y] of [[0, 3.6], [1.2, 3.6], [0.6, 4.6]] as const) box(0.35, 0.6, 0.9, ax.x1 + 0.2, y, z + dz, C.white);
  for (let z = ax.z0 + 2; z < ax.z1; z += 9) box(0.12, ax.h, 0.12, ax.x1 + 0.08, 0, z, C.frame);
  // บันไดหนีไฟเหล็กดำปลายเหนือ
  box(1.3, ax.h + 0.8, 2.6, ax.x1 - 0.65, 0, ax.z0 + 1.3, C.dark); box(1.4, 0.1, 2.7, ax.x1 - 0.65, ax.h + 0.8, ax.z0 + 1.3, C.dark);
  // ปลายใต้: ผนังแผ่นฉลุ (ลายผิว) + หลังคาผ้าใบโค้งสามลอน
  plane(screenTex(), aw - 1, ax.h - 2.2, axc, ax.h / 2 + 1.1, ax.z1 + 0.06, 0);
  for (let i = 0; i < 3; i++) {
    const x = ax.x0 + 1.8 + i * 3.4;
    k.geo(C.tent, new THREE.CylinderGeometry(1.8, 1.8, 7, 16, 1, true, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2).scale(1, 0.45, 1).translate(x, 4.3, ax.z1 + 3.6));
    for (const dz of [0.6, 6.6]) cyl(0.07, 4.2, x - 1.7, 0, ax.z1 + dz, C.dark);
  }
  // ฝั่งลาน: ชั้นล่างร้าน Inthanin หน้ากระจก ป้ายดำ · หน้าต่างชั้นบน
  const inZ0 = ax.z0 + 8, inZ1 = ax.z0 + 26;
  box(0.1, 2.7, inZ1 - inZ0, ax.x0 - 0.02, 0.25, (inZ0 + inZ1) / 2, k.glass); box(0.5, 0.9, inZ1 - inZ0 + 1, ax.x0 - 0.25, 3.1, (inZ0 + inZ1) / 2, C.dark);
  plane(shopSign("Inthanin", "กาแฟ · เบเกอรี่ · เปิด 06:00–22:00", "#3a3a3c"), inZ1 - inZ0 - 1, 0.82, ax.x0 - 0.52, 3.55, (inZ0 + inZ1) / 2, -Math.PI / 2);
  for (let z = ax.z0 + 3; z < ax.z1 - 2; z += 4) box(0.08, 1.3, 2.2, ax.x0 - 0.02, 4.7, z, k.glass);
  lightAt(ax.x0 - 2, 3, (inZ0 + inZ1) / 2, 8);
  // ── กำแพงคอนกรีตแผ่นสำเร็จฝั่งซอย (เสาทุก 3 ม.) เว้นช่องประตูข้าง · ทางลาดคอนกรีตลงซอยที่ช่องประตู ──
  const wx = B.wallX, gh = B.gateW / 2, H2 = 2.3;
  const runs: [number, number][] = []; let z0 = -124;
  for (const g of B.gates) { runs.push([z0, g - gh]); z0 = g + gh; } runs.push([z0, 124.5]);
  for (const [a, b2] of runs) { box(0.12, H2, b2 - a, wx, 0, (a + b2) / 2, C.panel); for (let z = a; z <= b2 + 0.01; z += 3) box(0.22, H2 + 0.1, 0.22, wx, 0, Math.min(z, b2), C.panel); }
  for (const g of B.gates) box(1.6, 0.06, B.gateW + 2, wx + 0.6, -0.03, g, C.concrete, true);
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
