/**
 * ทางเดินของคนในฉากผังอาคาร (แบบ C) — ตรรกะล้วน ไม่แตะ three.js
 * แผ่นชั้นกว้าง 26 ลึก 15 หน่วย แบ่งเป็นตารางช่องละ 0.5 · ผนังห้องกันทาง เว้นช่องประตูที่ขอบด้านที่หันเข้าทางเดินของชั้น
 * ฉาก (floor-scene.ts) ใช้ doors วาดช่องประตูในผนัง และใช้เส้นทางจาก findPath ให้คนเดิน — สองอย่างนี้ต้องมาจากไฟล์นี้ที่เดียว ไม่งั้นคนเดินทะลุผนัง
 * พิกัดเข้า/ออกเป็นสัดส่วน 0..1 ของแผ่นชั้นทั้งหมด
 */
/** noVisit = ห้องที่คนไม่เดินเข้าไปเล่น (ห้อง Server ห้องเย็น ห้องไฟฟ้า ห้องเก็บของ ฯลฯ — หน้าจอตั้งจากชื่อห้อง) */
export interface WalkRoom { x: number; y: number; w: number; h: number; kind: string; noVisit?: boolean }
export type Pt = [number, number];

export const PLATE_W = 26, PLATE_D = 15, CELL = 0.5, DOOR_W = 1.3;
const COLS = Math.round(PLATE_W / CELL), ROWS = Math.round(PLATE_D / CELL);
/** ห้องที่มีผนัง (คนต้องเข้าทางประตู) · บันไดเป็นก้อนทึบ · พื้นที่เปิด/โถง/ป้ายข้อความไม่มีผนัง */
export const hasWalls = (kind: string) => kind === "room" || kind === "lift";

/** ระดับ y ของทางเดินหลักของชั้น = แนวที่ห้องมีผนังทับน้อยที่สุด (ใกล้กลางชั้นชนะเมื่อเท่ากัน) */
export function corridorY(rooms: WalkRoom[]): number {
  let best = 0.5, min = Infinity;
  for (let y = 0.2; y <= 0.801; y += 0.04) {
    const cover = rooms.reduce((n, r) => n + ((hasWalls(r.kind) || r.kind === "stair") && r.y < y && y < r.y + r.h ? r.w : 0), 0) + Math.abs(y - 0.5) * 0.05;
    if (cover < min) { min = cover; best = y; }
  }
  return best;
}

/** ประตูของแต่ละห้อง (ลำดับตรงกับ rooms) — กลางขอบบนหรือขอบล่าง ด้านที่หันเข้าทางเดิน · null = ห้องไม่มีผนัง */
export function roomDoors(rooms: WalkRoom[]): (Pt | null)[] {
  const cy = corridorY(rooms);
  return rooms.map((r) => (hasWalls(r.kind) ? [r.x + r.w / 2, r.y + r.h / 2 < cy ? r.y + r.h : r.y] : null));
}

export interface WalkGrid { cols: number; rows: number; blocked: Uint8Array }
const cellOf = (p: Pt): [number, number] => [Math.max(0, Math.min(COLS - 1, Math.floor(p[0] * COLS))), Math.max(0, Math.min(ROWS - 1, Math.floor(p[1] * ROWS)))];
const centre = (c: number, r: number): Pt => [(c + 0.5) / COLS, (r + 0.5) / ROWS];

/** สี่เหลี่ยมบนแผ่นชั้น (สัดส่วน 0..1 มุมบนซ้าย + ขนาด) */
export interface WalkSolid { x: number; y: number; w: number; h: number }

/**
 * ตารางช่องที่เดินได้ของชั้น: ช่องที่แนวผนังพาดผ่านถูกปิด ยกเว้นช่วงประตู · extra = จุดที่มีของตั้งอยู่ (โต๊ะ) ปิดช่องนั้นด้วย
 * solids = พื้นที่ของของวาง (props.pure.ts propFootprint) ปิดทุกช่องที่จุดกลางอยู่ข้างใน — คนจึงเดินอ้อม
 */
export function buildWalkGrid(rooms: WalkRoom[], extra: Pt[] = [], solids: WalkSolid[] = []): WalkGrid {
  const blocked = new Uint8Array(COLS * ROWS), doors = roomDoors(rooms), half = CELL * 0.55;
  const block = (x0: number, y0: number, x1: number, y1: number, skip?: (cx: number, cy: number) => boolean) => {
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const cx = (c + 0.5) * CELL, cy = (r + 0.5) * CELL;
      if (cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1 && !skip?.(cx, cy)) blocked[r * COLS + c] = 1;
    }
  };
  rooms.forEach((room, i) => {
    const x0 = room.x * PLATE_W, y0 = room.y * PLATE_D, x1 = x0 + room.w * PLATE_W, y1 = y0 + room.h * PLATE_D;
    if (room.kind === "stair") { block(x0, y0, x1, y1); return; }
    if (!hasWalls(room.kind)) return;
    const d = doors[i]!, dx = d[0] * PLATE_W, dy = d[1] * PLATE_D;
    const inDoor = (edgeY: number) => (cx: number) => Math.abs(dy - edgeY) < 0.01 && Math.abs(cx - dx) <= DOOR_W / 2 + CELL * 0.25;
    block(x0 - half, y0 - half, x1 + half, y0 + half, inDoor(y0)); block(x0 - half, y1 - half, x1 + half, y1 + half, inDoor(y1));
    block(x0 - half, y0, x0 + half, y1); block(x1 - half, y0, x1 + half, y1);
  });
  for (const p of extra) { const [c, r] = cellOf(p); blocked[r * COLS + c] = 1; }
  for (const s of solids) block(s.x * PLATE_W, s.y * PLATE_D, (s.x + s.w) * PLATE_W, (s.y + s.h) * PLATE_D);
  return { cols: COLS, rows: ROWS, blocked };
}

/** ช่องว่างที่ใกล้จุดที่ขอที่สุด (ค้นเป็นวงออกไปไม่เกิน 4 ช่อง) — ใช้หาที่ยืนข้างโต๊ะ */
function nearestFree(g: WalkGrid, p: Pt): [number, number] | null {
  const [c0, r0] = cellOf(p);
  for (let d = 0; d <= 4; d++) for (let r = r0 - d; r <= r0 + d; r++) for (let c = c0 - d; c <= c0 + d; c++) {
    if (c < 0 || r < 0 || c >= g.cols || r >= g.rows || Math.max(Math.abs(c - c0), Math.abs(r - r0)) !== d) continue;
    if (!g.blocked[r * g.cols + c]) return [c, r];
  }
  return null;
}

/** เส้นทางสั้นสุดบนตาราง (เดิน 4 ทิศ) จาก from ไป to — คืนเส้นหักมุมที่ตัดจุดบนเส้นตรงเดียวกันออกแล้ว · null = ไปไม่ถึง */
export function findPath(g: WalkGrid, from: Pt, to: Pt): Pt[] | null {
  const a = nearestFree(g, from), b = nearestFree(g, to);
  if (!a || !b) return null;
  const start = a[1] * g.cols + a[0], goal = b[1] * g.cols + b[0], prev = new Int32Array(g.cols * g.rows).fill(-1), queue = [start];
  prev[start] = start;
  for (let qi = 0; qi < queue.length && prev[goal] === -1; qi++) {
    const cur = queue[qi], c = cur % g.cols, r = (cur - c) / g.cols;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nc = c + dc, nr = r + dr, n = nr * g.cols + nc;
      if (nc < 0 || nr < 0 || nc >= g.cols || nr >= g.rows || g.blocked[n] || prev[n] !== -1) continue;
      prev[n] = cur; queue.push(n);
    }
  }
  if (prev[goal] === -1) return null;
  const cells: number[] = [];
  for (let cur = goal; ; cur = prev[cur]) { cells.push(cur); if (cur === start) break; }
  cells.reverse();
  const pts: Pt[] = [];
  cells.forEach((cell, i) => {
    const c = cell % g.cols, r = (cell - c) / g.cols;
    if (i > 0 && i < cells.length - 1) { const p = cells[i - 1], n = cells[i + 1]; if (n - cell === cell - p) return; }
    pts.push(centre(c, r));
  });
  return pts;
}

/** ลำดับของห้องที่จุดนี้อยู่ข้างใน (-1 = อยู่นอกห้องที่มีผนัง) */
export const roomAt = (rooms: WalkRoom[], p: Pt) => rooms.findIndex((r) => hasWalls(r.kind) && p[0] > r.x && p[0] < r.x + r.w && p[1] > r.y && p[1] < r.y + r.h);

/** ที่นั่งของโต๊ะ: ด้านเก้าอี้ ห่างจากกลางโต๊ะ 0.72 หน่วย ตามมุมที่โต๊ะหัน (0 = เก้าอี้อยู่ด้านล่างของผัง) */
export function deskSeat(x: number, y: number, rotation: number): Pt {
  const a = (rotation * Math.PI) / 180;
  return [x - (Math.sin(a) * 0.72) / PLATE_W, y + (Math.cos(a) * 0.72) / PLATE_D];
}

/**
 * เส้นทางเดินไป-กลับของคนที่โต๊ะนี้: จากที่นั่ง → ออกประตูห้องตัวเอง → เข้าห้องปลายทาง (เลือกจาก seed ให้คงที่ทุกครั้งที่เปิดหน้า)
 * spots = จุดที่คนแวะได้นอกจากกลางห้อง (หน้าเครื่องถ่ายเอกสาร ตู้กดน้ำ ฯลฯ — props.pure.ts propVisitSpot) · ห้องที่ noVisit ไม่ถูกเลือก
 * null = หาเส้นทางไม่ได้ (คนนั่งอยู่กับที่)
 */
export function deskWalk(rooms: WalkRoom[], grid: WalkGrid, seat: Pt, seed: number, spots: Pt[] = []): Pt[] | null {
  const own = roomAt(rooms, seat);
  const centres: Pt[] = rooms.map((r, i) => ({ r, i })).filter(({ r, i }) => i !== own && !r.noVisit && (hasWalls(r.kind) ? r.kind !== "lift" : r.kind === "open") && r.w * PLATE_W > 2 && r.h * PLATE_D > 2).map(({ r }) => [r.x + r.w / 2, r.y + r.h / 2]);
  const targets = [...spots, ...centres];
  if (!targets.length) return null;
  for (let k = 0; k < targets.length; k++) {
    const path = findPath(grid, seat, targets[(seed + k) % targets.length]);
    if (path && path.length > 1) return path;
  }
  return null;
}
