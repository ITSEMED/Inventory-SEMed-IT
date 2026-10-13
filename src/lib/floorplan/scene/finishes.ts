/**
 * ลายของวัสดุพื้นห้อง (../finishes.pure.ts FLOOR_FINISHES) วาดด้วย canvas — ใช้ฝั่งเบราว์เซอร์เท่านั้น (floor-scene.ts)
 * หนึ่งรูป = หนึ่งรอบของลาย (FLOOR_FINISH_TILE หน่วย) ฉากปรับ uv ของแผ่นพื้นตามขนาดห้องให้ลายซ้ำเอง · เก็บรูปไว้ใช้ซ้ำทุกชั้น
 */
import * as THREE from "three";

const cache = new Map<string, THREE.CanvasTexture>();
function rnd(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const DRAW: Record<string, (g: CanvasRenderingContext2D, s: number) => void> = {
  // กระเบื้องขาวลายหินอ่อน: สี่แผ่นต่อรอบ มีเส้นลายเทาจาง ๆ และร่องยาแนว
  marble(g, s) {
    const r = rnd(7); g.fillStyle = "#f1f1ee"; g.fillRect(0, 0, s, s);
    g.strokeStyle = "rgba(120,128,136,.5)"; g.lineWidth = 1.8;
    for (let i = 0; i < 9; i++) { g.beginPath(); let x = r() * s, y = r() * s; g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (r() - 0.3) * s * 0.3; y += (r() - 0.5) * s * 0.3; g.lineTo(x, y); } g.stroke(); }
    g.strokeStyle = "#b9bbb7"; g.lineWidth = 2.5; for (const v of [0, s / 2]) { g.beginPath(); g.moveTo(v + 1, 0); g.lineTo(v + 1, s); g.moveTo(0, v + 1); g.lineTo(s, v + 1); g.stroke(); }
  },
  // ไม้ลามิเนต: แผ่นยาวเรียงสลับรอยต่อ
  laminate(g, s) {
    const r = rnd(3), rows = 6, h = s / rows, tones = ["#c9a06a", "#bf9560", "#b98b55", "#c8a472", "#b58853"];
    for (let i = 0; i < rows; i++) { const off = (i % 2) * s * 0.5; for (const x0 of [off - s, off, off + s * 0.0]) { g.fillStyle = tones[Math.floor(r() * tones.length)]; g.fillRect(x0, i * h, s, h); } g.fillStyle = tones[Math.floor(r() * tones.length)]; g.fillRect(off, i * h, s - off, h); g.fillStyle = "rgba(60,40,20,.28)"; g.fillRect(0, i * h, s, 1.2); g.fillRect(off, i * h, 1.2, h); }
    g.strokeStyle = "rgba(90,60,30,.12)"; for (let i = 0; i < 40; i++) { const y = r() * s; g.beginPath(); g.moveTo(r() * s, y); g.lineTo(r() * s, y + (r() - 0.5) * 3); g.stroke(); }
  },
  tile(g, s) { g.fillStyle = "#bcc1c7"; g.fillRect(0, 0, s, s); g.fillStyle = "rgba(255,255,255,.12)"; g.fillRect(4, 4, s / 2 - 8, s / 2 - 8); g.fillRect(s / 2 + 4, s / 2 + 4, s / 2 - 8, s / 2 - 8); g.strokeStyle = "#8f959c"; g.lineWidth = 2.5; for (const v of [0, s / 2]) { g.beginPath(); g.moveTo(v + 1, 0); g.lineTo(v + 1, s); g.moveTo(0, v + 1); g.lineTo(s, v + 1); g.stroke(); } },
  carpet(g, s) { const r = rnd(11); g.fillStyle = "#6f7f95"; g.fillRect(0, 0, s, s); for (let i = 0; i < 2600; i++) { g.fillStyle = r() < 0.5 ? "rgba(255,255,255,.07)" : "rgba(0,0,0,.09)"; g.fillRect(r() * s, r() * s, 1.6, 1.6); } },
  concrete(g, s) { const r = rnd(19); g.fillStyle = "#b6b6b1"; g.fillRect(0, 0, s, s); for (let i = 0; i < 700; i++) { g.fillStyle = r() < 0.5 ? "rgba(255,255,255,.06)" : "rgba(0,0,0,.05)"; const d = 2 + r() * 9; g.fillRect(r() * s, r() * s, d, d * 0.6); } },
};

/** รูปลายของวัสดุพื้น (วนซ้ำได้) · null = ไม่รู้จักวัสดุนี้ */
export function floorFinishTexture(key: string): THREE.CanvasTexture | null {
  const draw = DRAW[key]; if (!draw) return null;
  let t = cache.get(key);
  if (!t) {
    const cv = document.createElement("canvas"); cv.width = cv.height = 256; draw(cv.getContext("2d")!, 256);
    t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; cache.set(key, t);
  }
  return t;
}
