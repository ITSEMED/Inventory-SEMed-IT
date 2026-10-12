/**
 * ตรรกะล้วนของตัววาดผังชั้น (components/network/nx-floor-editor.tsx) — ไม่แตะ React และ three.js
 * หน่วยในไฟล์นี้เป็น "เมตร" บนแผ่นชั้นกว้าง W ลึก H (มุมบนซ้ายเป็นจุดกำเนิด) · ฐานข้อมูลเก็บเป็นสัดส่วน 0..1
 * แปลงไปกลับด้วย toLayout()/fromLayout() ที่เดียว
 */

/** ประเภทการใช้งานของห้อง (FloorRoom.usage) — ค่าว่าง = เดาจากชื่อห้อง (floor-view.pure.ts roomFloorKind) */
export const ROOM_USAGES: { v: string; l: string; tint: string }[] = [
  { v: "", l: "เดาจากชื่อห้อง", tint: "" },
  { v: "office", l: "สำนักงาน", tint: "" },
  { v: "lab", l: "ห้องแลป", tint: "#7fd6cf" },
  { v: "meeting", l: "ห้องประชุม", tint: "#d9b46a" },
  { v: "server", l: "Server / ไฟฟ้า", tint: "#8fa6cf" },
  { v: "wc", l: "ห้องน้ำ", tint: "#8cc4f0" },
  { v: "ward", l: "ห้องตรวจ / ผู้ป่วย", tint: "#a8d68e" },
  { v: "store", l: "เก็บของ", tint: "#c9bfa0" },
  { v: "pantry", l: "พักเบรก", tint: "#f0cf8a" },
];
export const USAGE_VALUES = ROOM_USAGES.map((u) => u.v).filter(Boolean);
export const usageTint = (v: string | null | undefined) => ROOM_USAGES.find((u) => u.v === (v ?? ""))?.tint ?? "";

/** ชนิดช่องเปิดบนผนัง (FloorOpening.type) — door = คนเดินผ่านได้ · see = มองทะลุได้ (กระจก) · w = ความกว้างตั้งต้น (เมตร) */
export interface OpeningDef { type: string; label: string; w: number; door: boolean; see: boolean }
export const OPENING_CATALOG: OpeningDef[] = [
  { type: "door", label: "ประตูบานเปิดเดี่ยว (บานเล็ก)", w: 0.9, door: true, see: false },
  { type: "door_double", label: "ประตูบานเปิดคู่ (บานใหญ่)", w: 1.8, door: true, see: false },
  { type: "slide", label: "ประตูกระจกบานสไลด์", w: 1.2, door: true, see: true },
  { type: "slide_double", label: "ประตูกระจกบานสไลด์คู่", w: 2.4, door: true, see: true },
  { type: "window_s", label: "หน้าต่างบานเล็ก", w: 0.8, door: false, see: true },
  { type: "window_l", label: "หน้าต่างบานใหญ่", w: 1.8, door: false, see: true },
  { type: "glass", label: "กระจกแผ่นใหญ่ (มองทะลุได้)", w: 3, door: false, see: true },
  { type: "gap", label: "ช่องเปิดโล่ง", w: 1.5, door: true, see: true },
  { type: "fire", label: "ประตูหนีไฟ", w: 1, door: true, see: false },
  { type: "cold", label: "ประตูห้องเย็น", w: 1.2, door: true, see: false },
];
export const OPENING_BY_TYPE: Record<string, OpeningDef> = Object.fromEntries(OPENING_CATALOG.map((o) => [o.type, o]));
export const OPENING_MIN_W = 0.5, OPENING_MAX_W = 8;

export type Side = "n" | "e" | "s" | "w";
export const SIDES: { v: Side; l: string }[] = [{ v: "n", l: "ผนังบน" }, { v: "s", l: "ผนังล่าง" }, { v: "w", l: "ผนังซ้าย" }, { v: "e", l: "ผนังขวา" }];
export type Corner = "nw" | "ne" | "sw" | "se";
export const CORNERS: { v: Corner; l: string }[] = [{ v: "ne", l: "มุมขวาบน" }, { v: "nw", l: "มุมซ้ายบน" }, { v: "se", l: "มุมขวาล่าง" }, { v: "sw", l: "มุมซ้ายล่าง" }];

export interface EdOpening { side: Side; pos: number; type: string; width: number }
export interface EdRoom {
  /** FloorRoom.id · ค่าติดลบ = ห้องที่ยังไม่เคยบันทึก */
  id: number; x: number; y: number; w: number; h: number;
  label: string; kind: string; accent: string; usage: string; assignable: boolean;
  /** ตัดมุม: cw/ch เป็นสัดส่วน 0..1 ของความกว้าง/ลึกห้อง */
  cut: { c: Corner; cw: number; ch: number } | null;
  openings: EdOpening[];
}
export interface EdWall { x1: number; y1: number; x2: number; y2: number }
export interface EdLayout { rooms: EdRoom[]; walls: EdWall[]; /** เส้นรอบอาคาร (เมตร) — null = สี่เหลี่ยมเต็มแผ่น */ outline: [number, number][] | null; bgOpacity: number }

export const GRID = 0.25, SNAP_EDGE = 0.3, MIN_ROOM = 0.5;
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const snapGrid = (v: number) => Math.round(v / GRID) * GRID;
export const fmtM = (v: number) => String(Math.round(v * 100) / 100);

/** ดูดค่าเข้าตาราง 0.25 ม. และเข้าขอบห้องอื่น (ระยะ 0.3 ม. ขอบห้องชนะตาราง) — guide = แนวขอบห้องที่ดูดติด (ไว้วาดเส้นนำสายตา) */
export function snapValue(v: number, axis: "x" | "y", rooms: EdRoom[], skip: number[]): { v: number; guide: number | null } {
  let best = snapGrid(v), bd = Math.abs(best - v), guide: number | null = null;
  for (const r of rooms) {
    if (skip.includes(r.id)) continue;
    for (const e of axis === "x" ? [r.x, r.x + r.w] : [r.y, r.y + r.h]) {
      const d = Math.abs(e - v);
      if (d < SNAP_EDGE && d <= bd + 0.12) { best = e; bd = d; guide = e; }
    }
  }
  return { v: best, guide };
}

export type AlignKind = "l" | "r" | "t" | "b" | "h" | "v";
/** จัดแนว/กระจายห้องที่เลือก — คืนตำแหน่งใหม่ต่อ id (ห้องที่ไม่ขยับก็คืน) */
export function alignRooms(rs: Pick<EdRoom, "id" | "x" | "y" | "w" | "h">[], k: AlignKind): Map<number, { x: number; y: number }> {
  const out = new Map(rs.map((r) => [r.id, { x: r.x, y: r.y }]));
  if (rs.length < 2) return out;
  const x0 = Math.min(...rs.map((r) => r.x)), x1 = Math.max(...rs.map((r) => r.x + r.w)), y0 = Math.min(...rs.map((r) => r.y)), y1 = Math.max(...rs.map((r) => r.y + r.h));
  for (const r of rs) {
    const p = out.get(r.id)!;
    if (k === "l") p.x = x0; else if (k === "r") p.x = x1 - r.w; else if (k === "t") p.y = y0; else if (k === "b") p.y = y1 - r.h;
  }
  if (k === "h") { const gap = (x1 - x0 - rs.reduce((n, r) => n + r.w, 0)) / (rs.length - 1); let c = x0; for (const r of [...rs].sort((a, b) => a.x - b.x)) { out.get(r.id)!.x = snapGrid(c); c += r.w + gap; } }
  if (k === "v") { const gap = (y1 - y0 - rs.reduce((n, r) => n + r.h, 0)) / (rs.length - 1); let c = y0; for (const r of [...rs].sort((a, b) => a.y - b.y)) { out.get(r.id)!.y = snapGrid(c); c += r.h + gap; } }
  return out;
}

/** จุดยอดของห้อง (สัดส่วน 0..1 ภายในกรอบห้อง ตามเข็มนาฬิกาจากมุมซ้ายบน) — ห้องที่ตัดมุมได้รูปตัวแอล 6 จุด */
export function roomPolygon(cut: EdRoom["cut"]): [number, number][] {
  if (!cut) return [[0, 0], [1, 0], [1, 1], [0, 1]];
  const a = clamp(cut.cw, 0.1, 0.9), b = clamp(cut.ch, 0.1, 0.9);
  if (cut.c === "ne") return [[0, 0], [1 - a, 0], [1 - a, b], [1, b], [1, 1], [0, 1]];
  if (cut.c === "nw") return [[a, 0], [1, 0], [1, 1], [0, 1], [0, b], [a, b]];
  if (cut.c === "se") return [[0, 0], [1, 0], [1, 1 - b], [1 - a, 1 - b], [1 - a, 1], [0, 1]];
  return [[0, 0], [1, 0], [1, 1], [a, 1], [a, 1 - b], [0, 1 - b]];
}

/** จุดกลางของช่องเปิดบนแผ่นชั้น (เมตร) + ทิศของแนวผนัง (dx,dy) */
export function openingPoint(r: Pick<EdRoom, "x" | "y" | "w" | "h">, o: Pick<EdOpening, "side" | "pos">): { x: number; y: number; dx: number; dy: number } {
  if (o.side === "n" || o.side === "s") return { x: r.x + r.w * o.pos, y: o.side === "n" ? r.y : r.y + r.h, dx: 1, dy: 0 };
  return { x: o.side === "w" ? r.x : r.x + r.w, y: r.y + r.h * o.pos, dx: 0, dy: 1 };
}

/** ผนังของห้องที่ใกล้จุด (px,py) ที่สุด + ตำแหน่งตามแนวผนัง โดยกันไม่ให้ช่องเปิดกว้าง width เลยมุมห้อง */
export function nearestWall(r: Pick<EdRoom, "x" | "y" | "w" | "h">, px: number, py: number, width: number): { side: Side; pos: number } {
  const d: [Side, number][] = [["n", Math.abs(py - r.y)], ["s", Math.abs(py - r.y - r.h)], ["w", Math.abs(px - r.x)], ["e", Math.abs(px - r.x - r.w)]];
  const side = d.reduce((a, b) => (b[1] < a[1] ? b : a))[0], len = side === "n" || side === "s" ? r.w : r.h;
  return { side, pos: clampOpeningPos(side === "n" || side === "s" ? (px - r.x) / r.w : (py - r.y) / r.h, width, len) };
}
/** ตำแหน่ง 0..1 ที่ทำให้ช่องเปิดกว้าง width อยู่ในผนังยาว len ทั้งบาน (ผนังสั้นกว่าช่องเปิด = กลางผนัง) */
export function clampOpeningPos(pos: number, width: number, len: number): number {
  const half = width / 2 / len;
  return half >= 0.5 ? 0.5 : clamp(pos, half, 1 - half);
}

/** จุดบนด้านของเส้นรอบอาคารที่ใกล้ (px,py) ที่สุด → ลำดับด้านที่ควรแทรกจุดใหม่ต่อท้าย */
export function nearestEdge(pts: [number, number][], px: number, py: number): number {
  let best = 0, bd = Infinity;
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length], vx = b[0] - a[0], vy = b[1] - a[1];
    const t = clamp(((px - a[0]) * vx + (py - a[1]) * vy) / (vx * vx + vy * vy || 1), 0, 1), d = Math.hypot(px - a[0] - vx * t, py - a[1] - vy * t);
    if (d < bd) { bd = d; best = i; }
  });
  return best;
}
export const fullOutline = (W: number, H: number): [number, number][] => [[0, 0], [W, 0], [W, H], [0, H]];

/** แถวจากฐานข้อมูล (สัดส่วน 0..1) ที่ตัววาดอ่านและเขียน — ใช้เป็นทั้ง DTO ของหน้าและ payload ของ saveFloorLayout */
export interface LayoutRoomRow {
  id: number; x: number; y: number; w: number; h: number; label: string | null; kind: string | null; accent: string | null; assignable: boolean;
  usage: string | null; cutCorner: string | null; cutW: number | null; cutH: number | null; openings: EdOpening[];
}
export interface LayoutRows { rooms: LayoutRoomRow[]; partitions: EdWall[]; outline: [number, number][] | null; bgOpacity: number }

const isCorner = (c: string | null): c is Corner => c === "nw" || c === "ne" || c === "sw" || c === "se";
export function toLayout(rows: LayoutRows, W: number, H: number): EdLayout {
  return {
    rooms: rows.rooms.map((r) => ({
      id: r.id, x: r.x * W, y: r.y * H, w: r.w * W, h: r.h * H, label: r.label ?? "", kind: r.kind ?? "room", accent: r.accent ?? "", usage: r.usage ?? "", assignable: r.assignable,
      cut: isCorner(r.cutCorner) ? { c: r.cutCorner, cw: r.cutW ?? 0.4, ch: r.cutH ?? 0.4 } : null,
      openings: r.openings.map((o) => ({ ...o })),
    })),
    walls: rows.partitions.map((p) => ({ x1: p.x1 * W, y1: p.y1 * H, x2: p.x2 * W, y2: p.y2 * H })),
    outline: rows.outline ? rows.outline.map(([x, y]) => [x * W, y * H] as [number, number]) : null,
    bgOpacity: rows.bgOpacity,
  };
}
export function fromLayout(l: EdLayout, W: number, H: number): LayoutRows {
  const full = !l.outline || (l.outline.length === 4 && l.outline.every(([x, y], i) => Math.abs(x - fullOutline(W, H)[i][0]) < 1e-6 && Math.abs(y - fullOutline(W, H)[i][1]) < 1e-6));
  return {
    rooms: l.rooms.map((r) => ({
      id: r.id, x: r.x / W, y: r.y / H, w: r.w / W, h: r.h / H, label: r.label.trim() || null, kind: r.kind || null, accent: r.accent || null, assignable: r.assignable,
      usage: r.usage || null, cutCorner: r.cut?.c ?? null, cutW: r.cut ? r.cut.cw : null, cutH: r.cut ? r.cut.ch : null, openings: r.openings.map((o) => ({ ...o })),
    })),
    partitions: l.walls.map((p) => ({ x1: p.x1 / W, y1: p.y1 / H, x2: p.x2 / W, y2: p.y2 / H })),
    outline: full ? null : l.outline!.map(([x, y]) => [x / W, y / H] as [number, number]),
    bgOpacity: l.bgOpacity,
  };
}
