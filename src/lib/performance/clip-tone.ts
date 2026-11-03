/**
 * สีประจำตัวจากคลิปโปรไฟล์ (/performance) — ผู้ใช้เลือก 2569-11-03 (mockup docs/mockups/performance-clip-color.src.html)
 * กรอบ ตัวหนังสือเน้น แถบทักษะ ปุ่ม ใช้ --a ของคนนั้น · พื้นแผงข้อมูลคงดำ (ไม่ได้ย้อมตามคลิป)
 *
 * รับพิกเซล RGBA หลายเฟรม (ย่อแล้ว) → นับเป็น 24 ช่องตามเฉดสี ถ่วงด้วยความสด
 * ข้ามพิกเซลเทา/ดำ/ขาว และลดน้ำหนักสีผิวคน → เฉดที่เด่นที่สุด → ปรับให้อ่านออกบนพื้นดำของหน้า (contrast ≥ 6:1)
 * คืน null เมื่อภาพแทบไม่มีสี (ขาวดำ/มืดทั้งภาพ) — ผู้เรียกใช้สีสำรองตามลำดับในทีมแทน
 * ใช้ทั้งฝั่ง browser (ตอนอัปโหลด) และสคริปต์คำนวณย้อนหลัง (sharp) — ไฟล์นี้ต้องไม่ import อะไรที่ผูกกับฝั่งใดฝั่งหนึ่ง
 */

/** พื้นหลังของหน้า /performance (--nx-bg ใน nx-performance.css) */
const PAGE_BG = "#060709";
const MIN_CONTRAST = 6;

export const CLIP_ACCENT_RE = /^#[0-9a-f]{6}$/;

/** สีที่ให้เลือกเองในแท็บ "คลิป" — ทุกสีผ่าน contrast ≥ 6:1 บนพื้นดำ (เทสต์บังคับ) · server รับเฉพาะสีในชุดนี้ */
export const ACCENT_PRESETS = ["#ff5470", "#ff7a2f", "#ffb627", "#ffe066", "#6ee7b7", "#4ade80", "#4fd0ff", "#a78bfa", "#f472b6"];

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn;
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return "#" + [f(0), f(8), f(4)].map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("");
}

function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

export function contrastRatio(a: string, b: string): number {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** frames = ข้อมูล RGBA (เช่น ImageData.data) ของแต่ละเฟรม — ขนาดเท่าไรก็ได้ แนะนำย่อเหลือ ~48×48 */
export function dominantTone(frames: ArrayLike<number>[]): string | null {
  const bins = Array.from({ length: 24 }, () => ({ w: 0, x: 0, y: 0, s: 0 }));
  let total = 0;
  let seen = 0;
  for (const d of frames) {
    for (let i = 0; i + 3 < d.length; i += 4) {
      if (d[i + 3] < 128) continue;
      seen++;
      const [h, s, l] = rgbToHsl(d[i], d[i + 1], d[i + 2]);
      // เทาอมฟ้าของตัวคน/พื้นหลังมีความสด ~0.13 · เขียวหม่นที่ยังนับเป็น "โทน" ~0.19 — เกณฑ์ 0.16 แบ่งสองกลุ่มนี้
      if (s < 0.16 || l < 0.06 || l > 0.94) continue;
      const skin = h >= 15 && h <= 40 && s < 0.6 ? 0.35 : 1;
      const w = s * (1 - Math.abs(l - 0.5)) * skin;
      const bin = bins[Math.floor(h / 15) % 24];
      const rad = (h * Math.PI) / 180;
      bin.w += w; bin.x += Math.cos(rad) * w; bin.y += Math.sin(rad) * w; bin.s += s * w;
      total += w;
    }
  }
  if (!seen || total < seen * 0.01) return null;

  // ช่องที่ชนะ = น้ำหนักตัวเอง + ครึ่งหนึ่งของช่องข้าง ๆ (กันเฉดที่คร่อมรอยต่อช่องถูกแบ่งแพ้)
  let best = 0, bestScore = -1;
  for (let i = 0; i < 24; i++) {
    const sc = bins[i].w + 0.5 * (bins[(i + 23) % 24].w + bins[(i + 1) % 24].w);
    if (sc > bestScore) { bestScore = sc; best = i; }
  }
  const grp = [(best + 23) % 24, best, (best + 1) % 24].map((i) => bins[i]);
  const W = grp.reduce((a, b) => a + b.w, 0);
  const h = ((Math.atan2(grp.reduce((a, b) => a + b.y, 0), grp.reduce((a, b) => a + b.x, 0)) * 180) / Math.PI + 360) % 360;
  // ความสดขั้นต่ำ 0.85 ให้ใกล้ 6 สีสำรองเดิม (สดจัดทั้งชุด) — ต่ำกว่านี้แดงเข้มกลายเป็นชมพูหม่นเมื่อดันความสว่างขึ้น
  const s = Math.max(0.85, Math.min(1, grp.reduce((a, b) => a + b.s, 0) / W));
  let l = 0.56;
  let hex = hslToHex(h, s, l);
  while (contrastRatio(hex, PAGE_BG) < MIN_CONTRAST && l < 0.82) { l += 0.02; hex = hslToHex(h, s, l); }
  return hex;
}
