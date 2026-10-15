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
  // ยาว 30 ม. ขนานถนน (x) × กว้าง 10 ม. (ผู้ใช้วัดจากแผนที่ + รูป 2569-10-16)
  canopy: { x0: -12, x1: 18, z0: -116, z1: -106, top: 5.6 },
  /** เกาะหัวจ่าย 3 เกาะ (เลข 1–3 บนเสา) วางแนวขวาง = ยาวขนานถนน (x) เรียงกันใต้หลังคา เกาะละ 2 ตู้ สายเติมสองฝั่ง (ด้าน ±z) = 6 ตู้ · รถจอดเติมขนานถนน (ผู้ใช้แจ้ง 2569-10-16 ว่าเดิมวางผิดทาง) */
  islandX: [13, 3, -7], islandZ: [-111],
  /** เกาะกลางหน้าปั๊มระหว่างทางเข้า (x 4.5…13) กับทางออก (x −3…0.5) · ป้ายสัญลักษณ์กลางเกาะ · ป้ายราคาข้างทางออก · ศาลพระภูมิหน้าอาคาร */
  // ตาม Street View หน้าปั๊ม (ผู้ใช้ 2569-10-16): ทางเข้า x 6…13 · เกาะกลางกระบะต้นไม้ x −1…6 · ทางออก x −8…−1 · เสาป้ายสัญลักษณ์ฝั่งทางเข้าของเกาะ · ป้ายราคาข้างทางออก ถัดไปศาลพระภูมิ
  median: { x0: -1, x1: 6, z0: -125, z1: -119.3 }, pylon: { x: 4.6, z: -121.2 }, price: { x: -9.6, z: -123.4 }, shrine: { x: -13.2, z: -123.6 },
  /** อาคารร้านแถวยาวฝั่ง −x (หน้าร้านหัน +x ที่ x −5.5) เริ่มหลังลานหัวจ่าย แบ่งร้านตามแนว z · หน้าร้านทุกร้านมีช่องจอดรถยนต์ (และมอเตอร์ไซค์ช่วงหัวท้าย) ขอบกั้นล้อส้มขาว */
  row: { x0: -18.5, x1: -5.5 },
  shops: [
    { z0: -98, z1: -80, title: "Lemon Farm", sub: "ร้านขายของชำ · ออร์แกนิก", kind: "mart", bg: "#2f7a3a" },
    { z0: -80, z1: -58, title: "KFC", sub: "ไก่ทอด · ร้านอาหาร", kind: "kfc", bg: "#c8102e" },
    { z0: -58, z1: -50, title: "ห้องน้ำ", sub: "ชาย · หญิง · ผู้พิการ", kind: "wc", bg: "#6fb93a" },
    { z0: -50, z1: -32, title: "ติ่มซำ ศาลาแดง", sub: "อาหาร และเครื่องดื่ม", kind: "food", bg: "#d6242c" },
    { z0: -32, z1: -8, title: "ข้าวแกงครัวสยาม", sub: "อาหารไทย · ข้าวแกง", kind: "food", bg: "#3a3a3c" },
    { z0: -8, z1: 18, title: "เจ๊แดงสามย่าน", sub: "ร้านอาหาร · ก๋วยเตี๋ยวเรือ · บะหมี่เกี๊ยว", kind: "food", bg: "#d33a2c" },
  ],
  /**
   * อาคารขาวสองชั้นติดกำแพงฝั่งซอยคุ้มเกล้าฯ ระหว่างประตูข้างสองช่อง (Street View ผู้ใช้ 2569-10-16): ผนังขาวเรียบ แอร์เรียงตามผนังฝั่งซอย บันไดเหล็กดำปลายเหนือ
   * ปลายใต้ผนังแผ่นฉลุลายเรขาคณิต + หลังคาผ้าใบโค้งหน้าอาคาร · ด้านในลาน (−x) ชั้นล่างเป็นร้าน Inthanin
   */
  annex: { x0: 9, x1: 19.4, z0: -62, z1: 19, h: 7.6 },
  /** หลังคาผ้าใบขาวโค้ง (membrane) พาดคร่อมจากหลังคาอาคารแถวยาวไปอาคารขาว กันแดดลานกลาง (รูปผู้ใช้ 2569-10-16 — ไม่ใช่เต็นท์บนพื้น) */
  sails: { z0: -40, z1: 8, n: 4 },
  /** กำแพงคอนกรีตแผ่นสำเร็จตลอดแนวฝั่งซอยคุ้มเกล้าฯ (x wallX) · ประตูข้างสองช่อง (กลางช่อง z · กว้าง gateW) — ช่องที่ 2 ห่างหน้าปั๊ม ~57 ม. · ช่องแรกลึกเข้าไปอีก ~96 ม. (พิกัดจริงจากผู้ใช้) */
  wallX: 20.85, gates: [-68, 28], gateW: 7,
  lot: { z0: 24, z1: 86 },
  back: { x0: -19, x1: 3, z0: 88, z1: 105 },
} as const;

/**
 * ช่องเติม (รถจอดขนานแกน z หัวไปทาง +z) + เก้าอี้พนักงานบนเกาะ + ทางเดินพนักงาน (ข้างเก้าอี้ → ข้างรถ)
 * รถเข้าทางเข้าหน้าปั๊ม (x 8.5) → ช่องเติม → ขับต่อไปทาง +z ถึง z −82 → เลี้ยวมาทางออก (x −0.8 ระหว่างหลังคาหัวจ่ายกับเสากันสาดหน้าร้าน) → ออกหน้าปั๊ม
 */
export const BANGCHAK_BAYS = {
  gateIn: [9.5, -128] as [number, number], gateOut: [-4.5, -128] as [number, number], shirt: 0xf4f4f0,
  // รถจอดขนานถนน หัวไปทาง −x · เกาะ 13 เข้าจากฝั่งตะวันออก (x 17.6) · เกาะ 3 แถวหน้าเข้าทางช่องระหว่างเกาะ 13 กับ 3 (x 8)
  // ออก: แถวหลังวิ่งต่อไปทาง −x อ้อมปลายเกาะ 3 → ทางวิ่งหน้าลาน z −116.8 → ทางออก · แถวหน้าออกทางช่องระหว่างเกาะ — ไม่มีคันไหนวิ่งผ่านช่องที่อีกคันจอดอยู่
  inPts: (b: { x: number; z: number }): [number, number][] => (b.x > 9 ? [[9.5, -122], [17.6, -121], [17.6, b.z], [b.x, b.z]] : [[9.5, -122], [8.2, -116.6], [6.8, b.z], [b.x, b.z]]),
  outPts: (b: { x: number; z: number }): [number, number][] => (b.z > -111 ? [[-14.5, b.z], [-14.5, -116.8], [-4.5, -116.8]] : b.x > 9 ? [[8.4, b.z], [6.8, -116.4], [-4.5, -116.4]] : [[-1.4, b.z], [-4.5, -116.8]]),
  bays: [
    { x: 13, z: -108.4, seat: [15.95, -111], walk: [[15.95, -110.2], [13.6, -109.95]] },
    { x: 13, z: -113.6, seat: [10.05, -111], walk: [[10.05, -111.8], [12.4, -112.05]] },
    { x: 3, z: -113.6, seat: [5.95, -111], walk: [[5.95, -111.8], [3.6, -112.05]] },
  ] as { x: number; z: number; seat: [number, number]; walk: [number, number][] }[],
};

type Box = (w: number, h: number, d: number, x: number, y0: number, z: number, color: number, flat?: boolean) => void;
type Cyl = (r: number, h: number, x: number, y0: number, z: number, color: number, rTop?: number) => void;
type Plane = (map: THREE.Texture, w: number, h: number, x: number, y: number, z: number, rotY: number) => void;
/** plane = แผ่นลายผิวรับแสง · glow = แผ่นเรืองแสงเอง (ไม่รับแสง — จอ LED ป้ายราคา) */
/** car/moto = รถจอดนิ่งหน้าร้าน (ตัวปั้นของฉาก — หน้ารถหัน +x ของชิ้นก่อนหมุน rotY) · line = เส้นขอบผ้าใบ */
export interface BangchakKit { box: Box; cyl: Cyl; geo: (color: number, g: THREE.BufferGeometry) => void; line: (color: number, g: THREE.BufferGeometry) => void; car: (x: number, z: number, rotY: number, tone: number) => void; moto: (x: number, z: number, tone: number) => void; lightAt: (x: number, y: number, z: number, r: number) => void; plane: Plane; glow: Plane; dark: boolean; glass: number }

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
/** ป้ายชนิดน้ำมันบนแขนเสาหัวจ่าย (เลขช่องจ่ายหัวท้าย · แผ่นชื่อน้ำมันสี) */
const fuelTag = (i: number) => tex(512, 100, (c) => {
  c.fillStyle = "#ffffff"; c.fillRect(0, 0, 512, 100); c.fillStyle = "#1c1f24"; c.font = FONT(64); c.textBaseline = "middle"; c.textAlign = "center"; c.fillText(String(i * 2 + 1), 34, 52); c.fillText(String(i * 2 + 2), 478, 52);
  const set = i === 1 ? [["#1f4e9a", "ไฮดีเซล"], ["#5b2a6e", "พรีเมียม"], ["#1f4e9a", "ไฮดีเซล"]] : [["#2a7fd0", "95S"], ["#1f9a6e", "91S"], ["#e4572e", "E20S"], ["#b08a3a", "97"]];
  const w = 400 / set.length; set.forEach(([bg, t], k) => { c.fillStyle = bg; c.fillRect(70 + k * w, 12, w - 6, 76); c.fillStyle = "#ffffff"; c.font = FONT(30); c.fillText(t, 70 + k * w + (w - 6) / 2, 52); });
});
const islandNo = (n: number) => tex(64, 80, (c) => { c.fillStyle = "#ffffff"; c.fillRect(0, 0, 64, 80); c.fillStyle = "#3a9b3c"; c.font = FONT(64); c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(String(n), 32, 44); });
/** ลายใบไม้เขียวบนตู้พนักงาน */
const leafTex = () => tex(128, 160, (c) => { c.fillStyle = "#ffffff"; c.fillRect(0, 0, 128, 160); c.fillStyle = "#79c043"; c.beginPath(); c.ellipse(70, 64, 40, 52, 0.4, 0, Math.PI * 2); c.fill(); c.beginPath(); c.arc(40, 130, 18, 0, Math.PI * 2); c.fill(); });
/** หน้าป้าย KFC (วงกลมแดง หน้าผู้พันแบบเรียบ) */
const kfcTex = () => tex(256, 256, (c) => {
  c.fillStyle = "#c8a77a"; c.fillRect(0, 0, 256, 256); c.fillStyle = "#c8102e"; c.beginPath(); c.arc(128, 120, 96, 0, Math.PI * 2); c.fill(); c.fillStyle = "#ffffff"; c.beginPath(); c.arc(128, 112, 70, 0, Math.PI * 2); c.fill();
  c.fillStyle = "#1c1f24"; c.fillRect(92, 96, 72, 10); c.fillStyle = "#c8102e"; c.font = FONT(44); c.textAlign = "center"; c.fillText("KFC", 128, 236);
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

/** ปั้นปั๊มทั้งแปลง (ผ่านตัวช่วยของ buildCampusProps — พิกัดในชิ้น) */
export function buildBangchak(k: BangchakKit) {
  const { box, cyl, lightAt, plane, glow, dark } = k, B = BANGCHAK;
  const C = {
    green: dark ? 0x4d7f2a : 0x79c043, deep: dark ? 0x2a4a1c : 0x3f8a2b, white: dark ? 0x8f9290 : 0xf3f4f1, under: dark ? 0x9a9d9a : 0xfbfbf8,
    concrete: dark ? 0x45484a : 0xb9bcb8, asphalt: dark ? 0x2c2f32 : 0x7a7e82, mark: dark ? 0x9a9c98 : 0xf2f2ee, solar: dark ? 0x141c2c : 0x24365a,
    frame: dark ? 0x55595c : 0xb5b9bc, red: dark ? 0x7a2622 : 0xd8382f, orange: dark ? 0x7a4318 : 0xf08a2c, paver: dark ? 0x3e4143 : 0x8f9396, bush: dark ? 0x22401f : 0x4f8f3a, gold: dark ? 0x7a6230 : 0xd6ab4a, soil: dark ? 0x2a2420 : 0x6b5a48, panel: dark ? 0x6c6e70 : 0xd3d4d2, tent: dark ? 0xa3a6a2 : 0xf7f7f3, wood: dark ? 0x4a3a2c : 0x9a7652, dark: 0x1c1f24,
  };
  // พื้น: คอนกรีตทั้งแปลง · ทางรถใต้หลังคาและทางเข้าออกเป็นแอสฟัลต์ · เส้นช่องจอด
  box(42, 0.05, 250, 0, -0.04, 0, C.concrete, true);
  box(36, 0.02, 14, 3, 0.01, -111, C.asphalt, true);
  // เส้นกรอบช่องเติมสองฝั่งเกาะ
  for (const ix of B.islandX) for (const sz of [-1, 1]) { box(5.4, 0.012, 0.1, ix, 0.03, B.islandZ[0] + sz * 4.6, C.mark, true); for (const dx of [-2.7, 2.7]) box(0.1, 0.012, 4, ix + dx, 0.03, B.islandZ[0] + sz * 2.6, C.mark, true); }
  for (let z = B.lot.z0; z < B.lot.z1; z += 2.6) for (const x of [-9, 1, 11]) box(5, 0.012, 0.12, x, 0.03, z, C.mark, true);
  // ── หลังคาหัวจ่าย: ขอบเขียวสูง 0.9 ม. เส้นเขียวเข้มใต้ขอบ ใต้หลังคาขาว ──
  const cp = B.canopy, cx = (cp.x0 + cp.x1) / 2, cz = (cp.z0 + cp.z1) / 2, cw = cp.x1 - cp.x0, cd = cp.z1 - cp.z0;
  box(cw, 0.3, cd, cx, cp.top, cz, C.under);
  box(cw + 0.2, 0.1, cd + 0.2, cx, cp.top + 0.85, cz, C.white);
  for (const s of [-1, 1]) { box(cw + 0.5, 0.95, 0.2, cx, cp.top - 0.05, cz + s * (cd / 2 + 0.15), C.green); box(0.2, 0.95, cd + 0.5, cx + s * (cw / 2 + 0.15), cp.top - 0.05, cz, C.green); }
  for (const s of [-1, 1]) { box(cw + 0.5, 0.08, 0.22, cx, cp.top - 0.12, cz + s * (cd / 2 + 0.16), C.deep); box(0.22, 0.08, cd + 0.5, cx + s * (cw / 2 + 0.16), cp.top - 0.12, cz, C.deep); }
  // มุมมนของขอบหลังคา (ทรงกระบอกเขียวที่สี่มุม)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(0.32, 0.95, cx + sx * (cw / 2 + 0.05), cp.top - 0.05, cz + sz * (cd / 2 + 0.05), C.green);
  // ── เกาะหัวจ่าย 6 เกาะ: ขอบขาวคาดเขียว ตู้จ่ายครอบเขียว เสาขาวแถบเขียวกลางเกาะ เสากันชนแดง ──
  B.islandX.forEach((ix, ni) => { const iz = B.islandZ[0];
    box(5.4, 0.16, 1.2, ix, 0, iz, C.white); box(5.44, 0.05, 1.24, ix, 0.16, iz, C.green);
    // ตู้จ่ายสองตู้ต่อเกาะ (หัวท้ายเสา) สายเติมสองฝั่ง: จอและหัวจ่ายทั้งสองด้าน · ป้ายชนิดน้ำมันเหนือตู้
    for (const dx of [-1.7, 1.7]) {
      box(1.1, 1.8, 0.9, ix + dx, 0.21, iz, C.white); box(1.16, 0.34, 0.96, ix + dx, 2.01, iz, C.green);
      for (const sz of [-1, 1]) { box(0.5, 0.36, 0.02, ix + dx, 1.4, iz + sz * 0.46, C.dark); for (const hx of [-0.3, 0, 0.3]) box(0.07, 0.5, 0.07, ix + dx + hx, 0.75, iz + sz * 0.49, C.dark); }
    }
    // ป้ายชนิดน้ำมันบนแขนเสา (กรอบเขียว เลขช่องจ่าย) หันหน้าทั้งสองฝั่ง
    box(3.2, 0.7, 0.12, ix, 3.0, iz, C.green); for (const sz of [-1, 1]) plane(fuelTag(ni), 3.0, 0.58, ix, 3.35, iz + sz * 0.07, sz < 0 ? Math.PI : 0);
    // เสาหลังคากลางเกาะ: ขาวบานออกด้านบน แถบเขียวด้านหนึ่ง เลขเกาะ (ตามรูป)
    box(0.6, cp.top - 1.6, 0.6, ix, 0.21, iz, C.white); k.geo(C.white, new THREE.CylinderGeometry(0.95, 0.34, 1.4, 4).rotateY(Math.PI / 4).translate(ix, cp.top - 0.7, iz));
    box(0.1, 2.6, 0.62, ix + 0.31, 1.2, iz, C.green);
    for (const sz of [-1, 1]) plane(islandNo(3 - ni), 0.5, 0.6, ix, 4.4, iz + sz * 0.31, sz < 0 ? Math.PI : 0);
    // เสากันชนแดงขาวรูปตัว U ที่ปลายเกาะ · ถังขยะ
    for (const dx of [-2.95, 2.95]) { for (const dz of [-0.35, 0.35]) cyl(0.06, 0.85, ix + dx, 0, iz + dz, C.red); box(0.12, 0.12, 0.82, ix + dx, 0.82, iz, C.red); box(0.13, 0.2, 0.75, ix + dx, 0.45, iz, C.white); }
    box(0.4, 0.6, 0.4, ix - 2.45, 0.21, iz + 0.25, C.white);
    lightAt(ix, cp.top - 0.2, iz, 7);
  });
  // ตู้พนักงานเก็บเงิน (ขาวขอบเขียว ลายใบไม้) ที่ปลายตะวันตกของเกาะ 1
  { const kx = -11.2, kz = -111; box(2.2, 2.3, 1.5, kx, 0.05, kz, C.white); box(2.3, 0.15, 1.6, kx, 2.35, kz, C.green); box(0.06, 0.9, 1.2, kx + 1.12, 1.15, kz, k.glass); box(2.0, 0.06, 0.9, kx, 1.0, kz - 0.78, C.white);
    for (const sz of [-1, 1]) plane(leafTex(), 0.9, 1.0, kx - 0.4, 1.2, kz + sz * 0.77, sz < 0 ? Math.PI : 0); }
  // ── หน้าปั๊ม: เกาะกลางขอบแดงขาว (ไม้พุ่ม ป้ายร้านกลมบนเสา) ระหว่างทางเข้า (+x) กับทางออก (−x) · ขอบทางแดงขาวสองข้าง ──
  const md = B.median, mx = (md.x0 + md.x1) / 2, mz = (md.z0 + md.z1) / 2, mw = md.x1 - md.x0, mdd = md.z1 - md.z0;
  box(mw, 0.16, mdd, mx, 0, mz, C.paver);
  for (let i = 0; i * 1.2 < 2 * (mw + mdd); i++) {
    const t = i * 1.2, col = i % 2 ? C.white : C.red;
    if (t < mw) box(1.2, 0.2, 0.22, md.x0 + t + 0.6, 0, md.z0, col); else if (t < mw + mdd) box(0.22, 0.2, 1.2, md.x1, 0, md.z0 + (t - mw) + 0.6, col);
    else if (t < 2 * mw + mdd) box(1.2, 0.2, 0.22, md.x1 - (t - mw - mdd) - 0.6, 0, md.z1, col); else box(0.22, 0.2, 1.2, md.x0, 0, md.z1 - (t - 2 * mw - mdd) - 0.6, col);
  }
  // กระบะต้นไม้ยกขอบคอนกรีตครึ่งหลังของเกาะ · ไม้พุ่ม · แถวป้ายร้านกลมบนเสาขาว (บางอันมีโลโก้ร้าน) หน้ากระบะ
  box(mw - 0.6, 0.55, 3.2, mx, 0.16, md.z1 - 1.9, C.panel); box(mw - 0.8, 0.05, 3.0, mx, 0.71, md.z1 - 1.9, C.soil);
  for (const [x, z, r] of [[-0.2, -120.4, 0.75], [1.2, -119.6, 0.9], [3.2, -120.1, 0.7], [5.4, -119.5, 0.85], [2.2, -121.2, 0.5]] as const) k.geo(C.bush, new THREE.SphereGeometry(r, 10, 8).translate(x, 0.71 + r * 0.75, z));
  for (let i = 0; i < 12; i++) { const x = md.x0 + 0.5 + i * ((mw - 1) / 11), z = md.z1 - 3.3 + (i % 2) * 0.35, h = 1.1 + (i % 3) * 0.25; cyl(0.03, h, x, 0.71, z, C.white); k.geo(i % 4 === 1 ? C.red : C.white, new THREE.CylinderGeometry(0.24, 0.24, 0.05, 16).rotateX(Math.PI / 2).translate(x, 0.71 + h + 0.2, z)); }
  // ป้ายลูกศรเขียว "เข้า" (ปากทางเข้า ฝั่งนอก) และ "ออก" (ปากทางออก ฝั่งนอก) บนฐานเหลี่ยม
  for (const [x, t] of [[13.6, arrowTex("<", "เข้า")], [-8.6, arrowTex(">", "ออก")]] as const) { box(0.9, 0.12, 0.9, x, 0, -124.2, C.green); box(0.1, 1.5, 0.75, x, 0.12, -124.2, C.green); for (const s of [-1, 1]) plane(t, 0.7, 1.4, x + s * 0.06, 0.85, -124.2, (s * Math.PI) / 2); }
  // ขอบทางเข้า/ออกฝั่งนอก (ขอบแดงขาวตามแนวถนน)
  for (const [x0, x1] of [[13, 21], [-21, -8]] as const) for (let x = x0; x < x1; x += 1.2) box(1.2, 0.2, 0.3, x + 0.6, 0, -124.8, Math.round((x - x0) / 1.2) % 2 ? C.white : C.red);
  // ── ป้ายสัญลักษณ์สูง ~14 ม.: โครงเหล็กเขียวสองขา + ค้ำเฉียง · ขาซ้ายสูงตลอดถึงยอด · หัวป้ายโลโก้ + ป้ายร้านในปั๊ม (หันหน้าป้ายทาง ±z) ──
  const py = B.pylon, legY = 7.4;
  // หน้าป้ายหันทาง ±x (ตั้งฉากกับถนน — รถที่วิ่งบนถนน 44 ทั้งสองทิศเห็น) · ขาหน้าติดถนนสูงตลอดถึงยอด
  box(0.45, 14.6, 0.45, py.x, 0.16, py.z - 1.75, C.green); box(0.4, legY, 0.4, py.x, 0.16, py.z + 1.55, C.green);
  for (const y of [2.2, 4.6]) { box(0.25, 0.22, 3.1, py.x, y, py.z - 0.1, C.green); k.geo(C.green, new THREE.BoxGeometry(0.2, 0.18, 3.6).rotateX(0.62).translate(py.x, y + 1.2, py.z - 0.1)); }
  box(0.5, 6.9, 3.5, py.x, legY + 0.16, py.z, C.white);
  const logo = logoTex();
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
  // ── ป้ายราคาน้ำมัน LED สูง ~4 ม. ข้างทางออก: ตัวขาว ขอบเขียวโค้งด้านหนึ่ง แผ่นชื่อน้ำมัน + จอ LED ──
  const pr = B.price;
  box(0.45, 4.1, 1.9, pr.x, 0, pr.z, C.white); box(0.5, 4.25, 0.18, pr.x, 0, pr.z - 1.0, C.green); cyl(0.25, 0.5, pr.x, 3.95, pr.z - 0.95, C.green);
  const labels = priceLabels(), led = priceLed();
  for (const s of [-1, 1]) { const rot = (s * Math.PI) / 2, xf = pr.x + s * 0.235; plane(labels, 0.85, 3.0, xf, 2.05, pr.z + (s > 0 ? -0.42 : 0.42), rot); glow(led, 0.85, 3.0, xf, 2.05, pr.z + (s > 0 ? 0.42 : -0.42), rot); }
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
    if (s.kind === "mart") for (let z = s.z0 + 2; z < s.z1 - 2; z += 3) box(4.5, 1.6, 0.6, r.x1 - 4, 0, z, C.green);
    if (s.kind === "wc") for (const [z, col] of [[s.z0 + 3, 0x2f6fd6], [s.z1 - 3, 0xd64e7a]] as const) box(0.06, 0.6, 0.6, r.x1 + 0.12, 2.0, z, col);
    if (s.kind === "food") for (let z = s.z0 + 2.5; z < s.z1 - 2; z += 6) { box(0.9, 0.75, 0.9, r.x1 - 1.5, 0, z, C.white); for (const dz of [-0.65, 0.65]) cyl(0.18, 0.45, r.x1 - 1.5, 0, z + dz, C.wood); }
    // KFC: ป้ายสามเหลี่ยมคว่ำกรอบแดงตรงหน้าร้าน (ตามรูป) + แถบแดงตลอดหน้าร้าน
    if (s.kind === "kfc") { box(0.6, 0.7, L, r.x1 + 0.3, H - 0.4, zc, C.red); k.geo(C.wood, new THREE.CylinderGeometry(2.3, 0.05, 4.6, 3).rotateY(Math.PI / 2).scale(0.25, 1, 1).translate(r.x1 + 2.7, 2.3, zc)); box(0.7, 0.45, 4.8, r.x1 + 2.7, 4.6, zc, C.red); plane(kfcTex(), 1.9, 1.9, r.x1 + 3.0, 3.3, zc, Math.PI / 2); }
    // ช่องจอดหน้าร้าน (ตั้งฉากกับแนวร้าน ลึก 5 ม.) เส้นขาว + ขอบกั้นล้อส้มขาว · รถจอดบางช่อง · ปลายร้านเป็นช่องมอเตอร์ไซค์
    const px = r.x1 + 2.6;
    for (let z = s.z0 + 0.2, i = 0; z + 2.5 <= s.z1; z += 2.5, i++) {
      box(5, 0.012, 0.12, px + 2.5, 0.03, z, C.mark, true);
      const moto = (s.kind === "wc" || s.kind === "mart") && i % 3 === 2, cz2 = z + 1.25, seed = (Math.round(z * 7) * 2654435761) >>> 0;
      if (moto) { for (const dz of [-0.6, 0, 0.6]) if ((seed >> (dz * 10 + 6)) & 1) k.moto(px + 1.2, cz2 + dz, (seed >> 3) % 4); continue; }
      box(0.25, 0.14, 1.6, px + 0.6, 0, cz2, C.orange); for (const dz of [-0.55, 0, 0.55]) box(0.26, 0.15, 0.2, px + 0.6, 0, cz2 + dz, C.white);
      if (seed % 5 < 3) k.car(px + 2.6, cz2, Math.PI / 2, seed % 7);
    }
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
  // ชั้นบนฝั่งลาน: แผ่นฉลุลายสามเหลี่ยมคลุมตลอดแนว (ตามรูป) · ปลายเหนือเป็นห้องกระจกสูงสองชั้น (คาเฟ่)
  for (let z = ax.z0 + 5; z < ax.z1 - 1; z += 10) plane(screenTex(), Math.min(10, ax.z1 - 1 - z), ax.h - 3.6, ax.x0 - 0.05, 3.6 + (ax.h - 3.6) / 2, z + Math.min(10, ax.z1 - 1 - z) / 2, -Math.PI / 2);
  box(0.1, ax.h - 0.6, 4.4, ax.x0 - 0.03, 0.3, ax.z0 + 2.4, k.glass); for (let z = ax.z0 + 0.3; z <= ax.z0 + 4.6; z += 1.1) box(0.14, ax.h - 0.6, 0.08, ax.x0 - 0.07, 0.3, z, C.dark);
  // ร้านอื่นชั้นล่าง (ร้านซักผ้า · ร้านตัดผม ADDICT · โยเกิร์ต)
  for (const [z0, z1, title, sub, bg] of [[ax.z0 + 28, ax.z0 + 40, "ร้านซักผ้า", "หยอดเหรียญ · อบผ้า 24 ชม.", "#2f86c9"], [ax.z0 + 40, ax.z0 + 50, "ADDICT", "Barber", "#222326"], [ax.z0 + 50, ax.z0 + 60, "Yoguruto", "โยเกิร์ต · ไอศกรีม", "#f2a23a"]] as const) {
    box(0.1, 2.7, z1 - z0 - 0.8, ax.x0 - 0.02, 0.25, (z0 + z1) / 2, k.glass); plane(shopSign(title, sub, bg), z1 - z0 - 1, 0.7, ax.x0 - 0.06, 3.2, (z0 + z1) / 2, -Math.PI / 2);
  }
  for (let z = ax.z0 + 28; z < ax.z1 - 2; z += 2.5) box(5, 0.012, 0.12, ax.x0 - 2.5, 0.03, z, C.mark, true);
  lightAt(ax.x0 - 2, 3, (inZ0 + inZ1) / 2, 8);
  // ── กำแพงคอนกรีตแผ่นสำเร็จฝั่งซอย (เสาทุก 3 ม.) เว้นช่องประตูข้าง · ทางลาดคอนกรีตลงซอยที่ช่องประตู ──
  const wx = B.wallX, gh = B.gateW / 2, H2 = 2.3;
  const runs: [number, number][] = []; let z0 = -124;
  for (const g of B.gates) { runs.push([z0, g - gh]); z0 = g + gh; } runs.push([z0, 124.5]);
  for (const [a, b2] of runs) { box(0.12, H2, b2 - a, wx, 0, (a + b2) / 2, C.panel); for (let z = a; z <= b2 + 0.01; z += 3) box(0.22, H2 + 0.1, 0.22, wx, 0, Math.min(z, b2), C.panel); }
  for (const g of B.gates) box(1.6, 0.06, B.gateW + 2, wx + 0.6, -0.03, g, C.concrete, true);
  // ── หลังคาผ้าใบขาวโค้งพาดคร่อมลานกลาง: จากหลังคาอาคารแถวยาว (x −5.5, สูง 4.6) ถึงหลังคาอาคารขาว (x 9, สูง 7.8) โก่งขึ้นกลางผืน ขอบหน้าหลังแอ่นลง · เสาดำปลายผืน ──
  const sl = B.sails, sw = (sl.z1 - sl.z0) / sl.n, xa = r.x1, xb = ax.x0;
  for (let i = 0; i < sl.n; i++) {
    const zc = sl.z0 + sw * (i + 0.5), g = new THREE.PlaneGeometry(1, 1, 18, 8).rotateX(-Math.PI / 2), pos = g.attributes.position as THREE.BufferAttribute;
    for (let j = 0; j < pos.count; j++) {
      const u = pos.getX(j) + 0.5, v = pos.getZ(j) * 2;
      pos.setXYZ(j, xa + (xb - xa) * u, 4.7 + (ax.h + 0.3 - 4.7) * u + Math.sin(Math.PI * u) * 1.6 - v * v * 0.9, zc + v * sw * 0.47);
    }
    g.computeVertexNormals(); k.geo(C.tent, g);
    for (const v of [-1, 1]) { const g2 = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 19 }, (_, j) => { const u = j / 18; return new THREE.Vector3(xa + (xb - xa) * u, 4.7 + (ax.h + 0.3 - 4.7) * u + Math.sin(Math.PI * u) * 1.6 - 0.9 + 0.02, zc + v * sw * 0.47); })); k.line(C.dark, g2); }
    cyl(0.09, 6.4, xa + 0.6, 0, zc - sw * 0.47, C.dark); cyl(0.09, 6.4, xa + 0.6, 0, zc + sw * 0.47, C.dark);
  }
  // ── อาคารท้ายแปลง (โกดัง/สำนักงาน) ──
  const bk = B.back, bx = (bk.x0 + bk.x1) / 2, bz = (bk.z0 + bk.z1) / 2;
  box(bk.x1 - bk.x0, 5, bk.z1 - bk.z0, bx, 0, bz, C.white); box(bk.x1 - bk.x0 + 0.2, 0.9, 0.3, bx, 4.1, bk.z0 - 0.15, C.green);
  box(bk.x1 - bk.x0 + 0.4, 0.3, bk.z1 - bk.z0 + 0.4, bx, 5, bz, C.white);
  // ไฟส่องลาน
  for (let z = -70; z <= 90; z += 32) { cyl(0.12, 7, 14, 0, z, C.frame, 0.09); box(1.4, 0.12, 0.35, 13.5, 7, z, dark ? 0xfff3c4 : C.white); lightAt(13.4, 6.9, z, 12); }
}
