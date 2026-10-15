import * as THREE from "three";

/**
 * ปั๊มบางจาก สาขาเลียบคลองรังสิต (ผู้ใช้สั่ง 2569-10-16) — ปั้นด้วยโค้ดจากภาพดาวเทียม รูปถ่าย และ Street View ที่ผู้ใช้ส่ง (สำเนาในเครื่อง docs/floorplan-ref/bangchak/ ไม่เข้า git)
 * พิกัดในชิ้น (ก่อนหมุน/ย้ายตามของวาง) หน่วยเมตร: x = หน้ากว้าง −21…21 · z = ความลึก −125…125 · −z = หน้าปั๊มติดถนน 44 (ทางเข้า +x ซ้ายเมื่อมองจากถนน · ทางออก −x)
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
  shops: [
    { z0: -98, z1: -80, title: "Lemon Farm", sub: "Organic & Healthy", kind: "lemon", bg: "#2f7a3a" },
    { z0: -80, z1: -58, title: "KFC", sub: "", kind: "kfc", bg: "#c8102e" },
    { z0: -58, z1: -50, title: "ห้องน้ำ", sub: "ชาย · หญิง · ผู้พิการ", kind: "wc", bg: "#6fb93a" },
    { z0: -50, z1: -32, title: "ติ่มซำ ศาลาแดง", sub: "อาหาร และเครื่องดื่ม", kind: "dimsum", bg: "#d6242c" },
    { z0: -32, z1: -8, title: "ข้าวแกงครัวสยาม", sub: "อาหารไทย", kind: "siam", bg: "#ffffff" },
    { z0: -8, z1: 18, title: "เจ๊แดงสามย่าน", sub: "ก๋วยเตี๋ยวเรือ · บะหมี่เกี๊ยว", kind: "food", bg: "#d33a2c" },
  ],
  /** ลานข้าง Lemon Farm (ระหว่างหน้าปั๊มกับหัวแถวร้าน) ตีเส้นจอดสองแถวหันหลังชนกันมีทางวิ่งกลาง (ผู้ใช้สั่ง 2569-10-16) */
  sideLot: { z0: -114, z1: -99.5 },
  /** ศาลา Inthanin ท้ายแถวฝั่ง −x */
  inthanin: { x0: -19, x1: -9.5, z0: 21, z1: 35 },
  /** อาคารขาวสองชั้นฝั่ง +x: ตัวอาคาร x0…x1 · ทางเดินถึง walk · ช่องจอดถึง stall · ร้านชั้นล่าง (หัวอาคาร z0…z0+12 คาเฟ่กระจก) */
  annex: { x0: 13, x1: 20, z0: -62, z1: 19, h: 7.6, walk: 10.4, stall: 5.4 },
  annexShops: [
    { z0: -50, z1: -38, title: "ร้านซักผ้า", sub: "หยอดเหรียญ · อบผ้า 24 ชม.", bg: "#2f86c9" },
    { z0: -38, z1: -26, title: "ADDICT", sub: "Barber", bg: "#222326" },
    { z0: -26, z1: -16, title: "Yoguruto", sub: "โยเกิร์ต · ไอศกรีม", bg: "#f2a23a" },
    { z0: -16, z1: 4, title: "Coin Laundry", sub: "ซักอบ 24 ชม.", bg: "#3a7fc4" },
    { z0: 4, z1: 19, title: "ร้านค้า", sub: "ให้เช่า", bg: "#9aa0a6" },
  ],
  /** หลังคาผ้าใบตึงแบบบิด (hypar) พาดจากเสาดำฝั่ง −x ไปหลังคาอาคารขาว */
  sails: { z0: -46, z1: 10, n: 4, mastX: -1.6 },
  wallX: 20.85, gates: [-68, 28], gateW: 7,
  lot: { z0: 40, z1: 86, rows: [-13, 0, 13] },
  back: { x0: -19, x1: 3, z0: 88, z1: 105 },
} as const;

/**
 * ช่องเติม 6 ช่อง (3 เกาะ × 2 ฝั่ง) รถจอดขนานเกาะ หัวไปทาง −x · เก้าอี้พนักงานบนปลายเกาะ · ทางเดินพนักงาน (ข้างเก้าอี้ → ข้างตู้ฝั่งรถ)
 * เข้า: ทางเข้า → ทางรถฝั่งตะวันออก x 18.8 → เลี้ยวเข้าช่อง · ออก: วิ่งต่อไปทาง −x ถึง x 5 → ลงใต้ → ทางวิ่งหน้าลาน z −116.4 → ทางออก
 */
const IZ = BANGCHAK.island.zs;
export const BANGCHAK_BAYS = {
  gateIn: [9.5, -128] as [number, number], gateOut: [-4.5, -128] as [number, number], shirt: 0xf4f4f0,
  bays: IZ.flatMap((iz) => [-1, 1].map((s) => ({
    x: 11, z: iz + s * 2.6,
    seat: (s < 0 ? [13.9, iz - 0.3] : [8.1, iz + 0.3]) as [number, number],
    walk: (s < 0 ? [[13.9, iz - 0.85], [12.9, iz - 1.15]] : [[8.1, iz + 0.85], [9.1, iz + 1.15]]) as [number, number][],
  }))),
  inPts: (b: { x: number; z: number }): [number, number][] => [[9.5, -122], [18.8, -121], [18.8, b.z], [b.x, b.z]],
  outPts: (b: { x: number; z: number }): [number, number][] => [[5, b.z], [5, -116.4], [-4.5, -116.4]],
};

type Box = (w: number, h: number, d: number, x: number, y0: number, z: number, color: number, flat?: boolean) => void;
type Cyl = (r: number, h: number, x: number, y0: number, z: number, color: number, rTop?: number) => void;
type Plane = (map: THREE.Texture, w: number, h: number, x: number, y: number, z: number, rotY: number) => void;
/** plane = แผ่นลายผิวรับแสง · glow = แผ่นเรืองแสงเอง (ไม่รับแสง — จอ LED ป้ายราคา) */
/** car/moto = รถจอดนิ่งหน้าร้าน (ตัวปั้นของฉาก — หน้ารถหัน +x ของชิ้นก่อนหมุน rotY) · line = เส้นขอบผ้าใบ */
export interface BangchakKit { box: Box; cyl: Cyl; geo: (color: number, g: THREE.BufferGeometry) => void; line: (color: number, g: THREE.BufferGeometry) => void; car: (x: number, z: number, rotY: number, tone: number) => void; moto: (x: number, z: number, rotY: number, tone: number) => void; /** ช่องจอด (แถว r ลำดับ i) มีรถไหม — ตาม CampusProp.fill */ filled: (r: number, i: number) => boolean; lightAt: (x: number, y: number, z: number, r: number) => void; plane: Plane; glow: Plane; dark: boolean; glass: number;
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
/** โลโก้ติ่มซำ: วงกลมแดง เข่งติ่มซำ */
const dimsumLogoTex = () => tex(256, 256, (c) => {
  c.fillStyle = "#d6242c"; c.beginPath(); c.arc(128, 128, 126, 0, Math.PI * 2); c.fill(); c.strokeStyle = "#ffffff"; c.lineWidth = 10;
  for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(128, 128, 40 + i * 24, Math.PI * 0.15, Math.PI * 0.85); c.stroke(); }
  c.fillStyle = "#ffffff"; c.textAlign = "center"; c.font = FONT(40); c.fillText("ติ่มซำ", 128, 96);
});
/** โลโก้ Cafe Amazon: วงกลมเขียวเข้ม นกสีขาวเรียบ */
const amazonLogoTex = () => tex(256, 256, (c) => {
  c.fillStyle = "#1b5a3a"; c.beginPath(); c.arc(128, 128, 126, 0, Math.PI * 2); c.fill(); c.fillStyle = "#ffffff";
  c.beginPath(); c.moveTo(70, 140); c.quadraticCurveTo(128, 60, 190, 100); c.quadraticCurveTo(140, 110, 120, 160); c.closePath(); c.fill();
  c.font = FONT(30, 600); c.textAlign = "center"; c.fillText("café amazon", 128, 210);
});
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
    kfcRed: dark ? 0x6a1a1c : 0xc8102e, pump: dark ? 0x909391 : 0xf6f7f4, brick: dark ? 0x4a3a32 : 0x9d7a66, dimsum: dark ? 0x6e1a1e : 0xd6242c,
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
  // ── พื้น: คอนกรีตทั้งแปลง (แผ่นคอนกรีตมีรอยต่อ) · ใต้หลังคาหัวจ่ายแอสฟัลต์ ──
  box(42, 0.05, 250, 0, -0.04, 0, C.concrete, true);
  for (let z = -120; z < 125; z += 6) box(42, 0.01, 0.05, 0, 0.012, z, C.frame, true);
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
  const I = B.island, hl = I.len / 2, fuel = fuelTagTex(), nums = [islandNo(1), islandNo(2), islandNo(3)], dispTex = dispenserLedTex();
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
    for (const dx of [-1.9, 1.9]) {
      const x = I.x + dx;
      box(1.15, 0.12, 0.7, x, 0.18, iz, C.frame); box(1.05, 2.25, 0.55, x, 0.3, iz, C.pump); box(1.1, 0.08, 0.6, x, 2.55, iz, C.green);
      for (const sz of [-1, 1]) {
        const fz = iz + sz * 0.28;
        box(0.62, 0.42, 0.03, x, 1.85, fz, C.black); box(0.62, 0.22, 0.03, x, 1.5, fz, C.black); box(0.8, 0.05, 0.035, x, 1.2, fz, C.green);
        k.glow(dispTex, 0.56, 0.36, x, 2.06, fz + sz * 0.02, sz < 0 ? Math.PI : 0);   // จอแสดงบาท/ลิตร (LED เรืองแสง)
        plane(logo, 0.3, 0.3, x - 0.32, 2.42, fz + sz * 0.02, sz < 0 ? Math.PI : 0);
        for (let b = 0; b < 4; b++) box(0.11, 0.08, 0.02, x - 0.21 + b * 0.14, 1.5, fz + sz * 0.025, [0x2a7fd0, 0x1f9a6e, 0xe4572e, 0xb08a3a][b]);   // ปุ่มเลือกน้ำมันสี
        for (const [hi, hx] of ([[0, -0.3], [1, 0], [2, 0.3]] as const)) {
          box(0.08, 0.26, 0.09, x + hx, 0.95, fz + sz * 0.04, [0x2a7fd0, 0x2a9a4a, 0xe8b830][hi]);
          geo(C.black, new THREE.TorusGeometry(0.22, 0.018, 5, 12, Math.PI).rotateZ(Math.PI).translate(x + hx, 0.9, fz + sz * 0.1));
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
  for (const [x0, x1] of [[13, 21], [-21, -8]] as const) for (let x = x0; x < x1; x += 1.2) box(1.2, 0.2, 0.3, x + 0.6, 0, -124.8, Math.round((x - x0) / 1.2) % 2 ? C.white : C.red);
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
  let row = 0;
  const stalls = (xIn: number, xOut: number, z0: number, z1: number, moto = false) => {
    const dir = Math.sign(xOut - xIn), r = row++;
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

  // ── ลานข้าง Lemon Farm: เส้นจอดสองแถว (หัวรถชนกำแพงด้านหน้าร้าน และหันเข้าหากัน) ทางวิ่งกลาง ──
  { const sl = B.sideLot; stalls(-20, -15.2, sl.z0, sl.z1); stalls(-5.4, -10.2, sl.z0, sl.z1); }

  // ── ร้านแถวยาวฝั่ง −x: ชั้นเดียว ผนังหลังทึบ หน้าร้านกระจกกรอบดำ เสาดำเหลี่ยมริมทางเดิน กันสาดขาวขอบดำ ทางเดินกระเบื้อง ป้ายบนหลังคา ──
  const R = B.row, rH = R.h;
  for (const s of B.shops) {
    const L = s.z1 - s.z0, zc = (s.z0 + s.z1) / 2;
    const face = s.kind === "kfc" ? C.wood : s.kind === "lemon" ? C.wood : s.kind === "dimsum" ? C.dimsum : C.white;
    room(R.x0, R.x1 - 0.1, s.z0, s.z1, rH - 0.3, s.kind === "kfc" ? C.kfcRed : s.kind === "dimsum" ? C.dimsum : C.white, s.kind === "lemon" || s.kind === "kfc" ? C.wood : C.tile);
    // ผนังเหนือหน้ากระจก (สีร้าน) · หน้ากระจกใสกรอบดำ (บานสูง 3 ม.) แบ่งช่องทุก 1.8 ม.
    box(0.25, rH - 3.3, L - 0.1, R.x1 - 0.12, 3.15, zc, face);
    k.pane(L - 1.2, 3.0, R.x1 + 0.02, 0.1, zc, Math.PI / 2);
    for (let z = s.z0 + 0.6; z <= s.z1 - 0.5; z += 1.8) box(0.1, 3.05, 0.08, R.x1 + 0.06, 0.1, z, C.black);
    box(0.1, 0.1, L - 1.2, R.x1 + 0.06, 3.1, zc, C.black);
    // ของข้างใน (เห็นผ่านกระจก)
    if (s.kind === "lemon") lemonShop(R.x0 + 0.25, R.x1, s.z0, s.z1);
    if (s.kind === "kfc") dining(R.x0 + 0.25, R.x1, s.z0, s.z1, rH - 0.3, C.kfcRed, C.white, C.kfcRed, menuTex("KFC", "#c8102e"));
    if (s.kind === "dimsum") dining(R.x0 + 0.25, R.x1, s.z0, s.z1, rH - 0.3, C.dimsum, C.woodDark, C.dimsum, menuTex("ติ่มซำ", "#d6242c"));
    if (s.kind === "siam") dining(R.x0 + 0.25, R.x1, s.z0, s.z1, rH - 0.3, C.woodDark, C.wood, C.black, menuTex("ข้าวแกง", "#3a3a3c"));
    if (s.kind === "food") dining(R.x0 + 0.25, R.x1, s.z0, s.z1, rH - 0.3, C.red, C.white, C.red, menuTex("ก๋วยเตี๋ยว", "#d33a2c"));
    if (s.kind === "wc") { restroom(R.x0 + 0.25, R.x1, s.z0, s.z1); for (const [z, col] of [[s.z0 + 2, 0x2f6fd6], [s.z1 - 2, 0xd64e7a]] as const) box(0.06, 0.6, 0.6, R.x1 + 0.1, 2.2, z, col); }
    // โลโก้ร้านบนผนังหน้าร้าน
    if (s.kind === "kfc") plane(kfcTex(), 1.6, 1.6, R.x1 + 0.12, 3.95, zc - 5, Math.PI / 2);
    if (s.kind === "lemon") plane(lemonLogoTex(), 1.4, 1.4, R.x1 + 0.08, 3.85, s.z1 - 2, Math.PI / 2);
    if (s.kind === "dimsum") plane(dimsumLogoTex(), 1.2, 1.2, R.x1 + 0.08, 3.85, s.z0 + 1.5, Math.PI / 2);
    // ป้ายชื่อร้านเหนือหน้ากระจก
    plane(shopSign(s.title, s.sub, s.bg, s.kind === "siam" ? "#1e2124" : "#ffffff"), Math.min(L - 1.2, 12), 0.75, R.x1 + 0.08, 3.6, zc, Math.PI / 2);
    // กันสาดขาวคลุมทางเดิน ขอบดำบาง · เสาดำเหลี่ยมริมทางเดินทุก 6 ม.
    box(R.walk - R.x1 + 0.5, 0.22, L, (R.x1 + R.walk) / 2 + 0.25, rH - 0.25, zc, C.soffit); box(0.08, 0.3, L, R.walk + 0.5, rH - 0.3, zc, C.black);
    for (let z = s.z0 + 1.5; z < s.z1; z += 6) box(0.28, rH - 0.25, 0.28, R.walk + 0.25, 0, z, C.black);
    box(R.walk - R.x1, 0.14, L, (R.x1 + R.walk) / 2, 0, zc, C.tile);
    for (let z = s.z0 + 3; z < s.z1; z += 7) lightAt((R.x1 + R.walk) / 2, rH - 0.4, z, 6);
    // หลังคา: ขอบดำ ป้ายบนหลังคาบางร้าน
    box(R.x1 - R.x0 + 0.2, 0.3, L, (R.x0 + R.x1) / 2, rH, zc, C.white); box(0.06, 0.32, L, R.x1 + 0.1, rH, zc, C.black);
    if (s.kind === "siam") { for (const dz of [-3, 3]) box(0.15, 1.4, 0.15, R.x1 - 1.5, rH + 0.3, zc + dz, C.black); box(0.2, 2.2, 10, R.x1 - 1.5, rH + 1.7, zc, C.white); plane(shopSign("ข้าวแกงครัวสยาม", "", "#ffffff", "#1e2124"), 9.6, 2.0, R.x1 - 1.38, rH + 2.8, zc, Math.PI / 2); }
    if (s.kind === "lemon") { box(0.2, 1.1, 8, R.x1 - 0.6, rH + 0.3, zc, C.woodDark); plane(shopSign("Lemon Farm", "", "#3a2a1c", "#cfe36a"), 7.6, 1.0, R.x1 - 0.48, rH + 0.85, zc, Math.PI / 2); }
    // KFC: แถบแดงตลอดหน้าร้าน + ตัวอักษร KFC บนหลังคา + ป้ายสามเหลี่ยมคว่ำลายไม้ขอบแดงริมทางเดิน
    if (s.kind === "kfc") {
      box(0.3, 0.9, L, R.x1 + 0.1, rH - 0.95, zc, C.kfcRed); box(0.2, 1.0, 6, R.x1 - 0.4, rH + 0.3, zc - 6, C.kfcRed);
      plane(kfcWordTex(), 5.6, 0.95, R.x1 - 0.28, rH + 0.8, zc - 6, Math.PI / 2);
      const tri = new THREE.Shape(); tri.moveTo(-2.4, 5.6); tri.lineTo(2.4, 5.6); tri.lineTo(0, 0.25); tri.closePath();
      const tx = R.walk + 0.9, tz = zc + 3;
      geo(C.wood, new THREE.ExtrudeGeometry(tri, { depth: 0.5, bevelEnabled: false }).rotateY(Math.PI / 2).translate(tx - 0.25, 0, tz));
      geo(C.black, new THREE.ExtrudeGeometry(tri, { depth: 0.56, bevelEnabled: false }).scale(1.06, 1.02, 1).rotateY(Math.PI / 2).translate(tx - 0.28, -0.1, tz));
      box(0.9, 0.5, 5.4, tx, 5.6, tz, C.kfcRed); box(0.95, 0.12, 5.5, tx, 6.1, tz, C.white);
      for (const sx of [-1, 1]) plane(kfcTex(), 1.6, 1.6, tx + sx * 0.3, 4.3, tz, (sx * Math.PI) / 2);
    }
    stalls(R.walk, R.stall, s.z0, s.z1, s.kind === "wc");
  }
  // ── ศาลา Inthanin ท้ายแถว: กล่องขาว หน้ากระจกสูง หลังคาโค้งขอบดำยื่นยาว เสาตัว V สีดำ ป้ายกลมแดง ──
  { const t = B.inthanin, tx = (t.x0 + t.x1) / 2, tz = (t.z0 + t.z1) / 2, tw = t.x1 - t.x0, td = t.z1 - t.z0, sign = inthaninTex();
    room(t.x0, t.x1 - 0.1, t.z0, t.z1, 5, C.brick, C.woodDark); box(tw, 0.3, td, tx, 5, tz, C.white); box(tw, 1, 0.2, tx, 4, t.z0 + 0.1, C.white);
    k.pane(td - 2, 4, t.x1 + 0.02, 0.15, tz, Math.PI / 2); k.pane(tw - 1.5, 3.8, tx, 0.15, t.z0 - 0.02, Math.PI);
    dining(t.x0 + 0.25, t.x1, t.z0, t.z1, 5, C.woodDark, C.wood, C.woodDark, menuTex("Inthanin", "#3a3a3c"));
    for (let z = t.z0 + 1; z < t.z1; z += 2) box(0.08, 4, 0.06, t.x1 + 0.05, 0.15, z, C.black);
    geo(C.soffit, slab(t.x0 - 1, t.z0 - 2.5, t.x1 + 3.5, t.z1 + 1, 1.6, 0.3, 5.2)); geo(C.black, slab(t.x0 - 1.05, t.z0 - 2.55, t.x1 + 3.55, t.z1 + 1.05, 1.6, 0.12, 5.5, 0.15));
    for (const z of [t.z0 + 2, t.z0 + 7, t.z1 - 2]) for (const sg of [-1, 1]) geo(C.black, new THREE.BoxGeometry(0.22, 5.6, 0.22).rotateX(sg * 0.33).translate(t.x1 + 2.6, 2.7, z + sg * 0.9));
    plane(sign, 1.6, 1.6, t.x1 + 0.06, 6.4, tz, Math.PI / 2); cyl(0.85, 0.12, t.x1 + 0.03, 5.6, tz, C.black);
    for (let z = t.z0 + 1.5; z < t.z1 - 1; z += 3) table(t.x1 + 1.6, z, C.wood, C.black);
    lightAt(t.x1 + 1.5, 4.8, tz, 8);
    stalls(t.x1 + 3.5, t.x1 + 8.5, t.z0 - 2, t.z1);
  }

  // ── อาคารขาวสองชั้นฝั่ง +x: ผนังขาว ชั้นบนแผ่นฉลุลายสามเหลี่ยม ชั้นล่างหน้ากระจกกรอบดำ เสาขาว · หัวอาคาร (ทางหน้าปั๊ม) คาเฟ่กระจกสองชั้นหลังคาโค้ง ──
  const A = B.annex, ac = (A.x0 + A.x1) / 2, ad = A.z1 - A.z0, scr = screenTex();
  box(A.x1 - A.x0, A.h - 3.9, ad - 12, ac, 3.9, (A.z0 + 12 + A.z1) / 2, C.white); box(A.x1 - A.x0 + 0.3, 0.35, ad - 12, ac, A.h, (A.z0 + 12 + A.z1) / 2, C.white);
  for (let z = A.z0 + 12.5; z < A.z1 - 1; z += 9) plane(scr, Math.min(9, A.z1 - 0.5 - z), A.h - 3.8, A.x0 - 0.06, 3.8 + (A.h - 3.8) / 2, z + Math.min(9, A.z1 - 0.5 - z) / 2, -Math.PI / 2);
  // ฝั่งซอย: แอร์ ท่อ บันไดหนีไฟ
  for (let z = A.z0 + 16; z < A.z1 - 3; z += 7) for (const [dz, y] of [[0, 3.6], [1.2, 3.6], [0.6, 4.6]] as const) box(0.35, 0.6, 0.9, A.x1 + 0.2, y, z + dz, C.white);
  box(1.3, A.h + 0.8, 2.6, A.x1 - 0.65, 0, A.z1 - 1.5, C.black);
  // ร้านชั้นล่าง
  for (const s of B.annexShops) {
    const L = s.z1 - s.z0, zc = (s.z0 + s.z1) / 2;
    room(A.x1, A.x0 + 0.1, s.z0, s.z1, 3.9, C.white, C.tile); k.pane(L - 0.8, 2.9, A.x0 - 0.02, 0.15, zc, -Math.PI / 2);
    if (s.title === "ADDICT") barber(A.x1 - 0.25, A.x0, s.z0, s.z1); else if (/ซักผ้า|Laundry/.test(s.title)) laundry(A.x1 - 0.25, A.x0, s.z0, s.z1);
    else if (s.title === "Yoguruto") dining(A.x1 - 0.25, A.x0, s.z0, s.z1, 3.9, 0xf2a23a, C.white, 0xf2a23a, menuTex("Yoguruto", "#f2a23a")); for (let z = s.z0 + 0.4; z <= s.z1; z += 1.8) box(0.1, 2.95, 0.08, A.x0 - 0.06, 0.15, z, C.black);
    plane(shopSign(s.title, s.sub, s.bg), Math.min(L - 1, 9), 0.65, A.x0 - 0.08, 3.4, zc, -Math.PI / 2);
    box(A.x0 - A.walk + 0.4, 0.2, L, (A.x0 + A.walk) / 2 - 0.2, 3.85, zc, C.soffit);
    for (let z = s.z0 + 1; z < s.z1; z += 5) box(0.3, 3.85, 0.3, A.walk - 0.1, 0, z, C.white);
    box(A.x0 - A.walk, 0.14, L, (A.x0 + A.walk) / 2, 0, zc, C.tile);
    stalls(A.walk, A.stall, s.z0, s.z1);
  }
  // หัวอาคาร: คาเฟ่กระจกสองชั้น ผนังข้างขาวลายฉลุ หลังคาโค้งขอบดำยื่น
  { const z0 = A.z0, z1 = A.z0 + 12, zc = (z0 + z1) / 2;
    for (const z of [z0 + 0.6, z1 - 0.6]) box(A.x1 - A.x0, A.h + 0.4, 1.2, ac, 0, z, C.white);
    k.pane(z1 - z0 - 2.4, A.h - 0.4, A.x0 + 0.2, 0.3, zc, -Math.PI / 2); box(A.x1 - A.x0, 0.06, z1 - z0 - 1.2, ac, 0.01, zc, C.woodDark, true);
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
  const S = B.sails, sw = (S.z1 - S.z0) / S.n, xa = S.mastX, xb = A.x0 - 0.2;
  for (let i = 0; i < S.n; i++) {
    const za = S.z0 + i * sw + 0.4, zb = za + sw - 0.8, hiA = i % 2 ? 7.2 : 10.2, loA = i % 2 ? 10.2 : 7.2, hiB = i % 2 ? 9.6 : 7.4, loB = i % 2 ? 7.4 : 9.6;
    const corner = (u: number, v: number) => { const ya = hiA + (loA - hiA) * v, yb = hiB + (loB - hiB) * v; return new THREE.Vector3(xa + (xb - xa) * u, ya + (yb - ya) * u - Math.sin(Math.PI * u) * Math.sin(Math.PI * v) * 0.6, za + (zb - za) * v); };
    const g = new THREE.PlaneGeometry(1, 1, 16, 10), pos = g.attributes.position as THREE.BufferAttribute;
    for (let j = 0; j < pos.count; j++) { const p = corner(pos.getX(j) + 0.5, pos.getY(j) + 0.5); pos.setXYZ(j, p.x, p.y, p.z); }
    g.computeVertexNormals(); geo(C.membrane, g);
    const edge = (f: (t: number) => THREE.Vector3) => k.line(C.black, new THREE.BufferGeometry().setFromPoints(Array.from({ length: 17 }, (_, j) => f(j / 16))));
    edge((t) => corner(t, 0)); edge((t) => corner(t, 1)); edge((t) => corner(0, t)); edge((t) => corner(1, t)); edge((t) => corner(t, 0.33)); edge((t) => corner(t, 0.66));
    cyl(0.11, hiA + 0.3, xa, 0, za, C.black, 0.08); cyl(0.11, loA + 0.3, xa, 0, zb, C.black, 0.08);
  }
  // ── กำแพงคอนกรีตแผ่นสำเร็จฝั่งซอย เว้นประตูข้าง ──
  const wx = B.wallX, gh = B.gateW / 2, H2 = 2.3, runs: [number, number][] = []; let z0 = -124;
  for (const g of B.gates) { runs.push([z0, g - gh]); z0 = g + gh; } runs.push([z0, 124.5]);
  for (const [a, b2] of runs) { box(0.12, H2, b2 - a, wx, 0, (a + b2) / 2, C.panel); for (let z = a; z <= b2 + 0.01; z += 3) box(0.22, H2 + 0.1, 0.22, wx, 0, Math.min(z, b2), C.panel); }
  for (const g of B.gates) box(1.6, 0.06, B.gateW + 2, wx + 0.6, -0.03, g, C.concrete, true);
  // ── ลานจอดหลังแปลง (3 แถวตั้งฉาก) + อาคารท้ายแปลง ──
  for (const rx of B.lot.rows) for (const dir of [-1, 1]) stalls(rx, rx + dir * 5, B.lot.z0, B.lot.z1);
  const bk = B.back, bx = (bk.x0 + bk.x1) / 2, bz = (bk.z0 + bk.z1) / 2;
  box(bk.x1 - bk.x0, 5, bk.z1 - bk.z0, bx, 0, bz, C.white); box(bk.x1 - bk.x0 + 0.2, 0.9, 0.3, bx, 4.1, bk.z0 - 0.15, C.green); box(bk.x1 - bk.x0 + 0.4, 0.3, bk.z1 - bk.z0 + 0.4, bx, 5, bz, C.white);
  // ── เสาไฟลานกลาง: เสาขาวสูง 9 ม. โคมคู่ ──
  for (let z = -80; z <= 80; z += 26) { cyl(0.13, 9, 2, 0, z, C.white, 0.09); for (const dx of [-0.5, 0.5]) box(0.7, 0.14, 0.32, 2 + dx, 9, z, dark ? 0xfff3c4 : C.white); lightAt(2, 8.9, z, 14); }
}
