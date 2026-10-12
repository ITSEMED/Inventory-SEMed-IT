/**
 * ทางเดินของคนในฉากผังอาคาร (แบบ C) — ตรรกะล้วน ไม่แตะ three.js
 * แผ่นชั้นกว้าง 26 ลึก 15 หน่วย แบ่งเป็นตารางช่องละ 0.5 · ผนังห้องกันทาง เว้นช่องประตูที่ขอบด้านที่หันเข้าทางเดินของชั้น
 * ฉาก (floor-scene.ts) ใช้ doors วาดช่องประตูในผนัง และใช้เส้นทางจาก findPath ให้คนเดิน — สองอย่างนี้ต้องมาจากไฟล์นี้ที่เดียว ไม่งั้นคนเดินทะลุผนัง
 * พิกัดเข้า/ออกเป็นสัดส่วน 0..1 ของแผ่นชั้นทั้งหมด
 */
/** noVisit = ห้องที่คนไม่เดินเข้าไปเล่น (ห้อง Server ห้องเย็น ห้องไฟฟ้า ห้องเก็บของ ฯลฯ — หน้าจอตั้งจากชื่อห้อง) */
/** ช่องเปิดบนผนังห้อง (FloorOpening): side = ผนังของกรอบห้อง · pos = จุดกลางตามแนวผนัง 0..1 · width = เมตร · type = ชนิดในคลัง editor.pure.ts */
export interface WalkOpening { side: "n" | "e" | "s" | "w"; pos: number; width: number; type: string; /** ประตูที่ระบบวางให้ (ห้องยังไม่ได้ตั้งเอง) — ไม่มีแถวในฐานข้อมูล */ auto?: boolean }
/** openings ว่าง/ไม่มี = ห้องยังไม่ได้ตั้งเอง ใช้ประตูกลางผนังด้านที่หันเข้าทางเดิน · cut = มุมที่ตัด (ห้องตัวแอล) */
export interface WalkRoom { x: number; y: number; w: number; h: number; kind: string; noVisit?: boolean; openings?: WalkOpening[]; cut?: { c: "nw" | "ne" | "sw" | "se"; cw: number; ch: number } | null }
import { OPENING_BY_TYPE, roomPolygon } from "./editor.pure";

export type Pt = [number, number];

export const PLATE_W = 26, PLATE_D = 15, CELL = 0.5, DOOR_W = 1.3;
/**
 * ขนาดจริงของอาคาร (เมตร กว้าง × ลึก) — พิกัดทั้งหมดยังคิดบนแผ่นชั้น 26 × 15 หน่วย แล้วฉากยืดกลุ่มของชั้นตามสัดส่วนนี้ (floor-scene.ts)
 * สิ่งที่วัดเป็นเมตรจริง (ความกว้างประตู/หน้าต่าง) จึงต้องหารด้วยสัดส่วนของแกนที่มันวางอยู่ก่อนใช้บนแผ่นชั้น
 */
export type PlateSize = [w: number, d: number];
export const plateScale = (size?: PlateSize | null): [sx: number, sz: number] => [(size?.[0] || PLATE_W) / PLATE_W, (size?.[1] || PLATE_D) / PLATE_D];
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

/** ช่องเปิดที่ใช้จริงของแต่ละห้อง (ลำดับตรงกับ rooms): ที่ผู้ใช้ตั้งไว้ หรือประตูกลางขอบบน/ล่างด้านที่หันเข้าทางเดินเมื่อยังไม่ได้ตั้ง */
export function roomOpenings(rooms: WalkRoom[]): WalkOpening[][] {
  const cy = corridorY(rooms);
  return rooms.map((r) => (!hasWalls(r.kind) ? [] : r.openings?.length ? r.openings : [{ side: r.y + r.h / 2 < cy ? "s" : "n", pos: 0.5, width: DOOR_W, type: "door", auto: true }]));
}
const passable = (type: string) => OPENING_BY_TYPE[type]?.door ?? false;
const openingAt = (r: WalkRoom, o: WalkOpening): Pt => (o.side === "n" || o.side === "s" ? [r.x + r.w * o.pos, o.side === "n" ? r.y : r.y + r.h] : [o.side === "w" ? r.x : r.x + r.w, r.y + r.h * o.pos]);

/** ประตูบานแรกของแต่ละห้อง (จุดกลางช่อง สัดส่วน 0..1) — null เมื่อห้องไม่มีผนังหรือไม่มีช่องที่คนเดินผ่านได้ */
export function roomDoors(rooms: WalkRoom[]): (Pt | null)[] {
  return roomOpenings(rooms).map((ops, i) => { const d = ops.find((o) => passable(o.type)); return d ? openingAt(rooms[i], d) : null; });
}
/** จุดยืนหน้าประตูบานแรกของห้องลำดับ i ห่างออกมานอกห้อง dist หน่วยของแผ่นชั้น — null เมื่อห้องไม่มีประตู */
export function doorFront(rooms: WalkRoom[], i: number, dist: number): Pt | null {
  const r = rooms[i], d = r ? roomOpenings(rooms)[i].find((o) => passable(o.type)) : undefined;
  if (!d) return null;
  const [x, y] = openingAt(r, d);
  return d.side === "n" ? [x, y - dist / PLATE_D] : d.side === "s" ? [x, y + dist / PLATE_D] : d.side === "w" ? [x - dist / PLATE_W, y] : [x + dist / PLATE_W, y];
}

/** ช่วงที่ถูกเจาะในแนวผนัง (หน่วยของแผ่นชั้น) · pass = คนเดินผ่านได้ */
/** i = ลำดับของช่องเปิดในรายการที่ส่งให้ roomWallRuns */
export interface WallGap { from: number; to: number; type: string; pass: boolean; i: number }
/** แนวผนังหนึ่งด้านของห้อง: horiz = ขนานแกน x ที่ y = at (ไม่งั้นขนานแกน y ที่ x = at) · out = ทิศออกนอกห้องตามแกนตั้งฉาก */
/** side = ผนังของกรอบห้องที่แนวนี้อยู่ (null = ผนังด้านในของมุมที่ตัด วางช่องเปิดไม่ได้) */
export interface WallRun { horiz: boolean; at: number; from: number; to: number; out: 1 | -1; side: "n" | "e" | "s" | "w" | null; gaps: WallGap[] }
/** แนวผนังทุกด้านของห้อง (รวมด้านในของมุมที่ตัด) พร้อมช่องเปิดที่ตกอยู่บนด้านนั้น — ฉากใช้วาดผนัง และ buildWalkGrid ใช้กันทางเดิน ต้องตรงกันเสมอ */
export function roomWallRuns(r: WalkRoom, ops: WalkOpening[], size?: PlateSize | null): WallRun[] {
  const [sx, sz] = plateScale(size);
  const x0 = r.x * PLATE_W, y0 = r.y * PLATE_D, w = r.w * PLATE_W, h = r.h * PLATE_D, eq = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  const pts = roomPolygon(r.cut ?? null).map(([px, py]) => [x0 + px * w, y0 + py * h]);
  return pts.map((a, i) => {
    const b = pts[(i + 1) % pts.length], horiz = eq(a[1], b[1]), at = horiz ? a[1] : a[0], from = Math.min(horiz ? a[0] : a[1], horiz ? b[0] : b[1]), to = Math.max(horiz ? a[0] : a[1], horiz ? b[0] : b[1]);
    // จุดยอดเรียงตามเข็มนาฬิกา (แกน y ชี้ลง) ด้านนอกจึงอยู่ทางซ้ายมือของทิศเดิน
    const out: 1 | -1 = horiz ? (b[0] > a[0] ? -1 : 1) : b[1] > a[1] ? 1 : -1;
    const side: WallRun["side"] = horiz ? (eq(at, y0) ? "n" : eq(at, y0 + h) ? "s" : null) : eq(at, x0) ? "w" : eq(at, x0 + w) ? "e" : null;
    const gaps: WallGap[] = [];
    if (side) for (const o of ops.map((x, k) => ({ o: x, k, c: horiz ? x0 + x.pos * w : y0 + x.pos * h })).filter((x) => x.o.side === side).sort((p, q) => p.c - q.c)) {
      const half = o.o.width / (horiz ? sx : sz) / 2, gf = Math.max(from, o.c - half, gaps.length ? gaps[gaps.length - 1].to : from), gt = Math.min(to, o.c + half);
      if (o.c > from && o.c < to && gt - gf > 0.2) gaps.push({ from: gf, to: gt, type: o.o.type, pass: passable(o.o.type), i: o.k });
    }
    return { horiz, at, from, to, out, side, gaps };
  });
}
/**
 * ผนังที่ใกล้จุด (px, py — หน่วยของแผ่นชั้น) ที่สุดสำหรับวางช่องเปิดกว้าง width: คืนลำดับห้อง ด้านของห้อง และจุดกลางช่องตามแนวผนัง (ปัดลงตาราง 0.25 และไม่เลยปลายผนัง)
 * ข้ามผนังด้านในของมุมที่ตัดและผนังที่สั้นกว่าช่อง · null = ไม่มีผนังในระยะ maxDist
 */
export function nearestWallRun(runs: WallRun[][], px: number, py: number, width: number, maxDist = 3, size?: PlateSize | null): { room: number; run: WallRun; along: number } | null {
  const [sx, sz] = plateScale(size), real = width;
  let best: { room: number; run: WallRun; along: number } | null = null, bd = maxDist;
  runs.forEach((list, room) => list.forEach((run) => {
    const width = real / (run.horiz ? sx : sz);
    if (!run.side || run.to - run.from < width + 0.1) return;
    const a = run.horiz ? px : py, perp = Math.abs((run.horiz ? py : px) - run.at), d = Math.hypot(perp, Math.max(0, run.from - a, a - run.to));
    if (d < bd) { bd = d; best = { room, run, along: Math.max(run.from + width / 2, Math.min(run.to - width / 2, Math.round(a / 0.25) * 0.25)) }; }
  }));
  return best;
}
/** สี่เหลี่ยมที่ปูเต็มพื้นห้อง (สัดส่วน 0..1) — ห้องที่ตัดมุมได้สองแผ่น */
export function roomRects(r: WalkRoom): WalkSolid[] {
  const c = r.cut;
  if (!c) return [{ x: r.x, y: r.y, w: r.w, h: r.h }];
  const a = Math.max(0.1, Math.min(0.9, c.cw)) * r.w, b = Math.max(0.1, Math.min(0.9, c.ch)) * r.h, top = c.c === "nw" || c.c === "ne", left = c.c === "nw" || c.c === "sw";
  return [
    { x: left ? r.x + a : r.x, y: top ? r.y : r.y + r.h - b, w: r.w - a, h: b },
    { x: r.x, y: top ? r.y + b : r.y, w: r.w, h: r.h - b },
  ];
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
export function buildWalkGrid(rooms: WalkRoom[], extra: Pt[] = [], solids: WalkSolid[] = [], partitions: { x1: number; y1: number; x2: number; y2: number }[] = [], size?: PlateSize | null): WalkGrid {
  const blocked = new Uint8Array(COLS * ROWS), opens = roomOpenings(rooms), half = CELL * 0.55;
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
    for (const run of roomWallRuns(room, opens[i], size)) {
      const inGap = (v: number) => run.gaps.some((g) => g.pass && v >= g.from - CELL * 0.25 && v <= g.to + CELL * 0.25);
      if (run.horiz) block(run.from - half, run.at - half, run.to + half, run.at + half, (cx) => inGap(cx));
      else block(run.at - half, run.from, run.at + half, run.to, (_cx, cy) => inGap(cy));
    }
  });
  // ผนังกั้นอิสระ: ทึบตลอดแนว
  for (const p of partitions) block(Math.min(p.x1, p.x2) * PLATE_W - half, Math.min(p.y1, p.y2) * PLATE_D - half, Math.max(p.x1, p.x2) * PLATE_W + half, Math.max(p.y1, p.y2) * PLATE_D + half);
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
