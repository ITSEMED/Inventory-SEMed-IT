/**
 * ทางเดินของคนระดับแคมปัสให้หลบของวางรอบแคมปัส (ผู้ใช้สั่ง 2569-10-14: คนเดินทะลุของ) — ตรรกะล้วน ไม่แตะ three.js
 * เส้นทางที่เขียนไว้ (จุดต่อจุด ผ่านประตูจริง) ยังเป็นโครง — ช่วงไหนที่เส้นตรงชนของ จะแทนด้วยทางอ้อมจาก A* บนตารางช่องละ 0.5 ม.
 * ในกรอบรอบช่วงนั้น แล้วตัดมุมเท่าที่มองเห็นกัน · หาทางไม่ได้ = เดินเส้นตรงเดิม
 * ของที่กันทาง = ของวางที่ไม่ใช่พื้น (isCampusGround) ขยายขอบ WALK_PAD · ยกเว้นของที่คนลอดหรือเดินผ่านได้ (WALK_THROUGH)
 * ของที่ครอบจุดต้นหรือปลายของช่วงไม่นับ (คนลงจากมอเตอร์ไซค์ในแถวจอด เดินออกจากป้อม)
 */
import { isCampusGround, parkingBayFilled, parkingBays, type CampusProp } from "./campus-props.pure";

export type Pt = [number, number];
export const WALK_CELL = 0.5, WALK_PAD = 0.2;
/** พื้นที่ที่เดินได้แต่ไม่ควรเดิน (แถบที่รถวิ่งของถนน) — ทางอ้อมจะเลี่ยงก่อน ใช้เมื่อไม่มีทางอื่นหรือต้องข้าม · ผู้ใช้แจ้ง 2569-10-14 ว่าคนเดินอ้อมรถที่จอดชิดขอบลงไปกลางถนน */
export interface CostRect { x0: number; x1: number; z0: number; z1: number }
const COSTLY = 8;
const inCost = (r: CostRect[], x: number, z: number) => r.some((c) => x >= c.x0 && x <= c.x1 && z >= c.z0 && z <= c.z1);
/** หลังคาจอดรถ (ลอดใต้ได้) · ไม้กั้นรถ · ประตูรั้วบานเล็ก (เปิดเองเมื่อคนเดินมาถึง) · ทางลาดมีราว (เดินขึ้นได้) */
const WALK_THROUGH = new Set(["canopy", "gate", "wicket", "ramp"]);
/**
 * ของที่กินที่บนพื้นน้อยกว่าขนาดของชิ้น (ชิ้นวัดที่กิ่งหรือแขนด้านบน): เสาไฟ เสาไฟฟ้า กล้องบนเสา ต้นไม้ — คนและรถลอดใต้ได้ นับเฉพาะโคนเสาหรือลำต้น [กว้าง, ลึก]
 * เดิมนับเต็มความกว้างของแขนเสาไฟฟ้า (2.4 ม.) คนจึงเดินอ้อมลงไปกลางถนน
 */
const FOOTPRINT: Record<string, [number, number]> = { pole: [0.4, 0.4], lamp: [0.4, 0.4], parklamp: [0.4, 0.4], spotlight: [0.5, 0.5], solar: [0.4, 0.4], cctv: [0.4, 0.4], flag: [0.6, 0.6], tree: [0.8, 0.8] };

/** กล่องหมุนได้: กลาง (x, z) ครึ่งกว้าง/ครึ่งลึก และ cos/sin ของมุม (มุมเดียวกับ CampusProp.rotation) */
export interface WalkBox { x: number; z: number; hw: number; hd: number; c: number; s: number }

export function walkObstacles(props: (Pick<CampusProp, "type" | "x" | "z" | "rotation" | "w" | "d"> & { id?: number; fill?: number | null })[], pad = WALK_PAD): WalkBox[] {
  return [...props.filter((p) => !isCampusGround(p.type) && !WALK_THROUGH.has(p.type)).map((p) => {
    const t = (p.rotation * Math.PI) / 180;
    const [fw, fd] = FOOTPRINT[p.type] ?? [p.w, p.d];
    return { x: p.x, z: p.z, hw: fw / 2 + pad, hd: fd / 2 + pad, c: Math.cos(t), s: Math.sin(t) };
  }), ...parkedCarBoxes(props, pad)];
}

/**
 * รถที่จอดนิ่งในลานจอด (ช่องที่ parkingBayFilled เติมรถ — ตำแหน่งเดียวกับที่ฉากวาดใน buildCampusProps) เป็นของกันทาง
 * ผู้ใช้แจ้ง 2569-10-14 ว่าคนเดินทะลุรถที่จอด · ลานเป็นพื้นราบ จึงไม่เคยถูกนับ · กล่องละช่อง กว้าง 1.9 ยาว 4.8 ม. ตามแนวลึกของลาน
 */
export function parkedCarBoxes(props: (Pick<CampusProp, "type" | "x" | "z" | "rotation" | "w" | "d"> & { id?: number; fill?: number | null })[], pad = WALK_PAD): WalkBox[] {
  const out: WalkBox[] = [];
  for (const p of props) {
    if (p.type !== "parking") continue;
    const { perRow, rows } = parkingBays(p.w, p.d), x0 = -(perRow * 2.6) / 2, t = (p.rotation * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
    for (let r = 0; r < rows; r++) for (let i = 0; i < perRow; i++) {
      if (!parkingBayFilled(p.id ?? 0, i, r, p.fill)) continue;
      const lx = x0 + i * 2.6 + 1.3, lz = (r === 0 ? -1 : 1) * (p.d / 2 - 0.2) + (r === 0 ? 1 : -1) * 2.5;
      out.push({ x: p.x + lx * c + lz * s, z: p.z - lx * s + lz * c, hw: 0.95 + pad, hd: 2.4 + pad, c, s });
    }
  }
  return out;
}

/** จุดอยู่ในกล่องไหม (แปลงเป็นพิกัดของกล่อง: ผกผันของ rotateY ที่ฉากใช้วางของ) */
export function inBox(b: WalkBox, x: number, z: number): boolean {
  const dx = x - b.x, dz = z - b.z;
  return Math.abs(dx * b.c - dz * b.s) <= b.hw && Math.abs(dx * b.s + dz * b.c) <= b.hd;
}

/** เส้นตรงชนกล่องไหม (สุ่มจุดทุก 0.2 ม.) */
export function segmentBlocked(boxes: WalkBox[], a: Pt, b: Pt): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.2));
  for (const box of boxes) for (let i = 0; i <= n; i++) { const t = i / n; if (inBox(box, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)) return true; }
  return false;
}

/** A* บนตารางรอบช่วง a→b (ขยายกรอบ margin เมตร) — คืนจุดเลี้ยวหลังตัดมุมแล้ว (ไม่รวม a รวม b) หรือ null เมื่อหาทางไม่ได้ */
export function detour(boxes: WalkBox[], a: Pt, b: Pt, margin = 22, costly: CostRect[] = []): Pt[] | null {
  const x0 = Math.min(a[0], b[0]) - margin, z0 = Math.min(a[1], b[1]) - margin;
  const W = Math.ceil((Math.abs(b[0] - a[0]) + 2 * margin) / WALK_CELL) + 1, H = Math.ceil((Math.abs(b[1] - a[1]) + 2 * margin) / WALK_CELL) + 1;
  const block = new Uint8Array(W * H);
  for (const box of boxes) {
    // ช่องที่กล่องอาจครอบ (กรอบตั้งฉากของกล่องที่หมุนแล้ว)
    const ex = Math.abs(box.hw * box.c) + Math.abs(box.hd * box.s), ez = Math.abs(box.hw * box.s) + Math.abs(box.hd * box.c);
    const i0 = Math.max(0, Math.floor((box.x - ex - x0) / WALK_CELL)), i1 = Math.min(W - 1, Math.ceil((box.x + ex - x0) / WALK_CELL));
    const j0 = Math.max(0, Math.floor((box.z - ez - z0) / WALK_CELL)), j1 = Math.min(H - 1, Math.ceil((box.z + ez - z0) / WALK_CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (inBox(box, x0 + i * WALK_CELL, z0 + j * WALK_CELL)) block[j * W + i] = 1;
  }
  const cell = (p: Pt) => [Math.round((p[0] - x0) / WALK_CELL), Math.round((p[1] - z0) / WALK_CELL)] as const;
  const [si, sj] = cell(a), [gi, gj] = cell(b), start = sj * W + si, goal = gj * W + gi;
  block[start] = 0; block[goal] = 0;
  const g = new Float32Array(W * H).fill(Infinity), from = new Int32Array(W * H).fill(-1), done = new Uint8Array(W * H);
  // คิวลำดับความสำคัญแบบ binary heap บน f = g + h (octile)
  const heap: number[] = [], f = new Float32Array(W * H);
  const hOf = (k: number) => { const dx = Math.abs((k % W) - gi), dz = Math.abs(Math.floor(k / W) - gj); return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz); };
  const push = (k: number) => { heap.push(k); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (f[heap[p]] <= f[heap[i]]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && f[heap[l]] < f[heap[m]]) m = l; if (r < heap.length && f[heap[r]] < f[heap[m]]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  g[start] = 0; f[start] = hOf(start); push(start);
  while (heap.length) {
    const k = pop(); if (done[k]) continue; done[k] = 1;
    if (k === goal) break;
    const ki = k % W, kj = Math.floor(k / W);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ni = ki + di, nj = kj + dj; if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
      const n = nj * W + ni; if (block[n] || done[n]) continue;
      // ห้ามตัดมุมของช่องที่กัน (เดินเฉียงผ่านซอกระหว่างสองช่อง)
      if (di && dj && (block[kj * W + ni] || block[nj * W + ki])) continue;
      const ng = g[k] + (di && dj ? Math.SQRT2 : 1) * (costly.length && inCost(costly, x0 + ni * WALK_CELL, z0 + nj * WALK_CELL) ? COSTLY : 1);
      if (ng < g[n]) { g[n] = ng; from[n] = k; f[n] = ng + hOf(n); push(n); }
    }
  }
  if (!done[goal]) return null;
  const cells: number[] = []; for (let k = goal; k !== -1; k = from[k]) cells.push(k); cells.reverse();
  const pts: Pt[] = cells.map((k) => [x0 + (k % W) * WALK_CELL, z0 + Math.floor(k / W) * WALK_CELL]);
  pts[0] = a; pts[pts.length - 1] = b;
  // ตัดมุม: จากจุดปัจจุบัน กระโดดไปจุดไกลสุดที่เดินตรงไปได้โดยไม่ชน
  const out: Pt[] = []; let cur = 0;
  while (cur < pts.length - 1) {
    let nxt = pts.length - 1;
    // ตัดมุมห้ามผ่านพื้นที่ที่ควรเลี่ยง (ถ้าทางตามตารางช่วงนั้นไม่ได้อยู่ในพื้นที่นั้นทั้งหมด)
    const cuts = (u: number, v: number) => { if (!costly.length) return false; let costIn = 0; for (let q = u; q <= v; q++) if (inCost(costly, pts[q][0], pts[q][1])) costIn++; if (costIn === v - u + 1) return false; const n2 = Math.max(1, Math.ceil(Math.hypot(pts[v][0] - pts[u][0], pts[v][1] - pts[u][1]) / 0.25)); for (let q = 0; q <= n2; q++) { const t2 = q / n2; if (inCost(costly, pts[u][0] + (pts[v][0] - pts[u][0]) * t2, pts[u][1] + (pts[v][1] - pts[u][1]) * t2)) return costIn === 0 || true; } return false; };
    while (nxt > cur + 1 && (segmentBlocked(boxes, pts[cur], pts[nxt]) || cuts(cur, nxt))) nxt--;
    out.push(pts[nxt]); cur = nxt;
  }
  return out;
}

/**
 * เส้นทางที่หลบของแล้ว: ช่วงที่ไม่ชนคงเดิม · ช่วงที่ชนแทนด้วยทางอ้อม
 * จุดเลี้ยวกลางทางที่ตกอยู่ในของ (ผู้ใช้วางของทับทางเดินเดิม เช่น รั้วริมซอย รถจอดบนทางเท้า) ถูกข้ามไป แล้วหาทางจากจุดก่อนหน้าไปจุดถัดไปแทน
 * ไม่นับเฉพาะของที่ครอบจุดเริ่มหรือปลายทางของทั้งเส้น (คนลงจากมอเตอร์ไซค์ในแถวจอด)
 */
/** เลื่อนจุดที่อยู่ในกล่องออกไปขอบที่ใกล้ที่สุด (แนวแกนของกล่อง) เผื่อ 0.05 ม. — ทำซ้ำได้ 3 กล่อง */
export function nudgeOut(boxes: WalkBox[], p: Pt): Pt {
  let [x, z] = p;
  for (let k = 0; k < 3; k++) {
    const b = boxes.find((o) => inBox(o, x, z)); if (!b) break;
    const dx = x - b.x, dz = z - b.z, lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c, px = b.hw - Math.abs(lx), pz = b.hd - Math.abs(lz);
    const nlx = px <= pz ? Math.sign(lx || 1) * (b.hw + 0.05) : lx, nlz = px <= pz ? lz : Math.sign(lz || 1) * (b.hd + 0.05);
    x = b.x + nlx * b.c + nlz * b.s; z = b.z - nlx * b.s + nlz * b.c;
  }
  return [x, z];
}

export function rerouteAvoiding(path: Pt[], boxes: WalkBox[], costly: CostRect[] = []): Pt[] {
  if (path.length < 2 || !boxes.length) return path;
  const first = path[0], last = path[path.length - 1];
  const bx = boxes.filter((o) => !inBox(o, first[0], first[1]) && !inBox(o, last[0], last[1]));
  // จุดเลี้ยวกลางทางที่ตกในของ: เลื่อนออกไปขอบที่ใกล้ที่สุดของของนั้น (เดิมตัดทิ้ง ทางจึงลัดเฉียงยาว — รถสปอร์ตที่จอดยื่นลงถนนทำให้คนเดินเฉียงตัดกลางถนน 24 ม.) · เลื่อนแล้วยังติดของอื่น = ตัดทิ้งเหมือนเดิม
  const pts = path.map((p, i) => (i === 0 || i === path.length - 1 ? p : nudgeOut(bx, p))).filter((p, i, a) => i === 0 || i === a.length - 1 || !bx.some((o) => inBox(o, p[0], p[1])));
  const out: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    if (!segmentBlocked(bx, a, b)) { out.push(b); continue; }
    // ช่องระหว่างของแคบกว่าระยะเผื่อ (ของวางชิดกัน) — ลองอีกรอบโดยไม่เผื่อระยะ ก่อนยอมเดินเส้นตรง
    const d = detour(bx, a, b, 22, costly) ?? detour(bx.map((o) => ({ ...o, hw: Math.max(0.05, o.hw - WALK_PAD), hd: Math.max(0.05, o.hd - WALK_PAD) })), a, b, 22, costly);
    if (d) out.push(...d); else out.push(b);
  }
  return out;
}

