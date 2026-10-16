/**
 * กติกาจราจรของรถและคนระดับแคมปัส (ผู้ใช้แจ้ง 2569-10-14: รถทะลุรถ ทะลุคน · คนข้ามถนนตัดหน้ารถ) — ตรรกะล้วน ไม่แตะ three.js
 * ฉากยังเลื่อนรถและคนตามนาฬิกาของตัวเอง (ตำแหน่ง = ฟังก์ชันของเวลา) โมดูลนี้บอกแค่ว่าเฟรมนี้ควรเดินนาฬิกาเร็วแค่ไหน:
 *   รถ: speedFactors() 0 = หยุด · 1 = ความเร็วปกติ — ชะลอเมื่อมีรถหรือคนขวางหน้า และหยุดรอหน้าทางม้าลายเมื่อมีคนกำลังจะข้าม
 *   คน: pedWaits() true = ยืนรอที่ขอบถนน — นอกทางม้าลายรอให้รถผ่านไปก่อน · ที่ทางม้าลายรอเฉพาะรถที่เบรกไม่ทันแล้ว (รถคันอื่นจอดให้)
 * พิกัดแคมปัส (เมตร) · heading (hx, hz) เป็นเวกเตอร์หนึ่งหน่วยที่หน้ารถชี้ไป
 */

export interface Vehicle { id: number; x: number; z: number; hx: number; hz: number; /** ครึ่งความกว้าง */ half: number; len: number; /** ความเร็วปกติ (ม./วินาที) */ speed: number; /** ตัวคูณความเร็วของเฟรมก่อน (รถที่จอดให้คนข้ามแล้วมีค่าใกล้ 0) */ f: number; /** ตำแหน่งข้างหน้าตามเส้นทางที่จะวิ่ง (รถที่กำลังจะเลี้ยว) d = ระยะจากตัวรถ — ไม่ใส่ = ทางตรงตามทิศที่หัน */ probe?: { x: number; z: number; d: number }[] }
export interface Walker { x: number; z: number; /** ทิศที่กำลังเดิน (หนึ่งหน่วย) — ไม่ใส่ = ยืนอยู่ */ hx?: number; hz?: number }
/** สี่เหลี่ยมแนวแกน (ทางม้าลาย หรือแถบที่รถวิ่งของถนน) */
export interface Rect { x0: number; x1: number; z0: number; z1: number }

/** ระยะจากหน้ารถถึงทางม้าลายที่น้อยกว่านี้ = เบรกไม่ทันแล้ว รถผ่านไปก่อน คนรอ · รถที่ไกลกว่านี้หยุดให้คนข้าม */
export const COMMIT = 4;
/** ระยะรอบทางม้าลายที่นับว่าคน "กำลังจะข้าม" (ยืนรอที่ขอบ) */
export const CW_ZONE = 1.5;
/** ความลึกที่ก้าวถัดไปของคนเฉียดเข้าในขอบรถที่หยุดอยู่ได้โดยยังเดินต่อ (pedWaits) */
const GRAZE = 0.25;
const PERSON_R = 0.15;   // ครึ่งความกว้างตัวคน — คนเดินริมขอบซอย (x 21.55) ห่างกลางเลน 22.75 อยู่ 1.2 ม. จึงไม่ทำให้รถหยุด

const inRect = (r: Rect, x: number, z: number, pad = 0) => x >= r.x0 - pad && x <= r.x1 + pad && z >= r.z0 - pad && z <= r.z1 + pad;
/**
 * คนที่กำลังข้ามหรือกำลังจะข้ามทางม้าลาย: อยู่บนลายแล้ว หรืออยู่ริมทางม้าลายและเดินเข้าหาตามแนวข้าม (แนวยาวของทางม้าลาย)
 * คนที่แค่เดินเลียบทางเท้าผ่านหัวทางม้าลายไม่นับ — เดิมนับด้วย รถจึงหยุดรอทุกครั้งที่มีคนเดินผ่าน
 */
export function wantsToCross(cw: Rect, w: Walker): boolean {
  if (inRect(cw, w.x, w.z)) return true;
  if (!inRect(cw, w.x, w.z, CW_ZONE) || (!w.hx && !w.hz)) return false;
  const alongX = cw.x1 - cw.x0 >= cw.z1 - cw.z0, h = alongX ? w.hx ?? 0 : w.hz ?? 0, to = alongX ? (cw.x0 + cw.x1) / 2 - w.x : (cw.z0 + cw.z1) / 2 - w.z;
  return Math.abs(h) > 0.6 && h * to > 0;
}

/**
 * ระยะจากหน้ารถ (ตามทิศที่วิ่ง) ถึงขอบใกล้ของสี่เหลี่ยม เมื่อแนววิ่งของรถ (กว้างเท่าตัวรถ) ผ่านสี่เหลี่ยมนั้น · ติดลบ = หน้ารถเข้าไปแล้ว
 * null = รถไม่ได้วิ่งเข้าหาสี่เหลี่ยมนี้ หรือท้ายรถพ้นไปแล้ว
 */
export function frontToRect(v: Vehicle, r: Rect): number | null {
  const s = rectSpan(v, r); return s && s[0];
}
/** [ระยะหน้ารถถึงขอบใกล้, ระยะหน้ารถถึงขอบไกล] ของสี่เหลี่ยมตามแนววิ่ง — null เหมือน frontToRect */
function rectSpan(v: Vehicle, r: Rect): [number, number] | null {
  const R = { x0: r.x0 - v.half, x1: r.x1 + v.half, z0: r.z0 - v.half, z1: r.z1 + v.half };
  let t0 = -Infinity, t1 = Infinity;
  for (const [p, d, lo, hi] of [[v.x, v.hx, R.x0, R.x1], [v.z, v.hz, R.z0, R.z1]] as const) {
    if (Math.abs(d) < 1e-6) { if (p < lo || p > hi) return null; continue; }
    const a = (lo - p) / d, b = (hi - p) / d;
    t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
  }
  if (t0 > t1 || t1 < -v.len / 2) return null;
  return [t0 - v.len / 2, t1 - v.len / 2];
}

/** ระยะตามทิศรถและระยะห่างด้านข้างของจุด (x, z) */
const rel = (v: Vehicle, x: number, z: number) => { const dx = x - v.x, dz = z - v.z; return { along: dx * v.hx + dz * v.hz, lat: Math.abs(dx * v.hz - dz * v.hx) }; };
const ramp = (gap: number, stop: number, zone: number) => Math.max(0, Math.min(1, (gap - stop) / zone));

/**
 * ตัวคูณความเร็วของรถทุกคัน (ลำดับเดียวกับ vehicles)
 * ① รถคันหน้า (เลนเดียวกัน หรือรถที่ตัดผ่านหน้า) — เว้นระยะ 1.2 ม. ชะลอใน 6 ม. · สวนกันคนละเลนไม่นับ
 * ② คนที่อยู่ในแนววิ่ง — หยุดห่าง 0.8 ม.
 * ③ คนที่ยืนรอหรือกำลังเดินบนทางม้าลาย — รถที่ยังไม่ถึงระยะ COMMIT หยุดก่อนทางม้าลาย
 * รถสองคันที่ขวางกันเอง (ตัดกันที่ทางแยก) ให้คันที่ id น้อยกว่าไปก่อน
 */
export function speedFactors(vehicles: Vehicle[], walkers: Walker[], crosswalks: Rect[]): number[] {
  const n = vehicles.length, blockBy: number[][] = vehicles.map(() => []), fv = new Array<number>(n).fill(1), fo = new Array<number>(n).fill(1);
  // ผลเหมือนเดิมทุกค่า — แค่ไม่สร้างวัตถุต่อคู่ (rel) และคิด "มีคนจะข้ามทางม้าลายนี้ไหม" ครั้งเดียวต่อทางม้าลาย (เดิมคิดซ้ำทุกคัน) · ชุดวัด GTX 1650 SUPER: ~6% ของ CPU ต่อเฟรม (2569-10-16)
  const cwWants = crosswalks.map((cw) => walkers.some((w) => wantsToCross(cw, w)));
  for (let i = 0; i < n; i++) {
    const v = vehicles[i];
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const o = vehicles[j], dx0 = o.x - v.x, dz0 = o.z - v.z, along = dx0 * v.hx + dz0 * v.hz;
      if (along <= 0 || along > 30) continue;
      const lat = Math.abs(dx0 * v.hz - dz0 * v.hx);
      const dot = v.hx * o.hx + v.hz * o.hz, cross = Math.abs(v.hx * o.hz - v.hz * o.hx);
      // คันที่สวนมาคนละเลน: ห่างด้านข้างเกินผลรวมครึ่งความกว้างก็ไม่ชน · คันเดียวกันทาง/ตัดผ่าน: เผื่อ 0.15 ม.
      const need = v.half + o.half + (dot < -0.5 ? -0.05 : 0.15);
      // ขอบของคันอื่นด้านข้าง (คันที่ตัดผ่านกินที่ด้านข้างเท่าครึ่งความยาว)
      const oSide = cross * o.len / 2 + Math.abs(dot) * o.half;
      if (lat > v.half + oSide + (dot < -0.5 ? -0.05 : 0.15) && lat > need) continue;
      const oExt = Math.abs(dot) * o.len / 2 + cross * o.half, gap = along - v.len / 2 - oExt;
      const f = ramp(gap, 1.2, 6);
      if (f < 1) { blockBy[i].push(j); fv[i] = Math.min(fv[i], f); }
    }
    // ทางข้างหน้าตามเส้นทาง (รถที่เลี้ยว): จุดข้างหน้าตกในตัวรถคันอื่นหรือตัวคน = ชะลอตามระยะของจุดนั้น — ทิศที่หันอยู่อย่างเดียวมองไม่เห็นรถในเลนที่จะเลี้ยวเข้าไป
    if (v.probe) for (const pr of v.probe) {
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const o = vehicles[j], r = rel(o, pr.x, pr.z);
        if (Math.abs(r.along) > o.len / 2 + 0.6 || r.lat > o.half + v.half + 0.15) continue;
        const f = ramp(pr.d, 1.5, 6); if (f < 1) { if (!blockBy[i].includes(j)) blockBy[i].push(j); fv[i] = Math.min(fv[i], f); }
      }
      for (const w of walkers) if (Math.hypot(w.x - pr.x, w.z - pr.z) < v.half + PERSON_R) fo[i] = Math.min(fo[i], ramp(pr.d, 1.5, 5));
    }
    for (const w of walkers) {
      const dxw = w.x - v.x, dzw = w.z - v.z, along = dxw * v.hx + dzw * v.hz;
      if (along <= -v.len / 2 - PERSON_R) continue;
      const lat = Math.abs(dxw * v.hz - dzw * v.hx);
      // คนที่อยู่ข้างตัวรถแล้ว (เดินอ้อมรถที่จอดยื่นลงถนนแล้วเฉียงเข้าข้างรถ) ก็หยุด — เดิมดูแค่ข้างหน้า รถจึงแล่นทับคนที่อยู่ข้างตัว
      if (along <= -v.len / 2 - PERSON_R || lat >= v.half + PERSON_R) continue;
      // คนที่เดินสวนเข้าหารถ: หยุดห่างกว่า (3 ม.) ให้คนมีที่เดินเฉียงกลับขึ้นขอบทาง — หยุดห่าง 0.8 ม. คนเดินชนหน้ารถที่จอดรอตัวเองอยู่
      const toward = (w.hx ?? 0) * v.hx + (w.hz ?? 0) * v.hz < -0.5;
      fo[i] = Math.min(fo[i], ramp(along - v.len / 2 - PERSON_R, toward ? 3 : 0.8, 5));
    }
    for (let c = 0; c < crosswalks.length; c++) {
      const cw = crosswalks[c], sp = rectSpan(v, cw);
      if (!sp) continue;
      // ห้ามจอดคาทางม้าลาย: คันหน้าที่ช้าอยู่หลังทางม้าลายเหลือที่ไม่พอทั้งคัน = รอก่อนถึงทางม้าลาย
      // (เดิมรถต่อคิวจอดทับทางม้าลาย คนข้ามไม่ได้ ขณะที่คันหน้ารอคนนั้นอยู่ — รอกันเป็นวงจนค้างทั้งถนน)
      if (sp[0] >= 0) for (let j = 0; j < n; j++) {
        const o = vehicles[j]; if (j === i || o.f > 0.5 || v.hx * o.hx + v.hz * o.hz < 0.5) continue;
        const { along, lat } = rel(v, o.x, o.z); if (along <= 0 || lat > v.half + o.half) continue;
        if (along - v.len / 2 - o.len / 2 < sp[1] + v.len + 1) fo[i] = Math.min(fo[i], ramp(sp[0], 0.5, 6));
      }
      if (!cwWants[c] || sp[0] < COMMIT) continue;
      fo[i] = Math.min(fo[i], ramp(sp[0], COMMIT + 0.5, 8));
    }
  }
  // ขวางกันเองสองคัน: คันที่ id น้อยกว่าไม่ต้องรอคันที่ id มากกว่า
  for (let i = 0; i < n; i++) if (blockBy[i].length) {
    const keep = blockBy[i].filter((j) => !(blockBy[j].includes(i) && vehicles[i].id < vehicles[j].id));
    if (keep.length < blockBy[i].length) {
      const v = vehicles[i]; let f = 1;
      for (const j of keep) {
        const o = vehicles[j], { along } = rel(v, o.x, o.z), dot = v.hx * o.hx + v.hz * o.hz, cross = Math.abs(v.hx * o.hz - v.hz * o.hx);
        if (along > 0) f = Math.min(f, ramp(along - v.len / 2 - (Math.abs(dot) * o.len / 2 + cross * o.half), 1.2, 6));
        for (const pr of v.probe ?? []) { const r = rel(o, pr.x, pr.z); if (Math.abs(r.along) <= o.len / 2 + 0.6 && r.lat <= o.half + v.half + 0.15) f = Math.min(f, ramp(pr.d, 1.5, 6)); }
      }
      fv[i] = f;
    }
  }
  return fv.map((f, i) => Math.min(f, fo[i]));
}

/**
 * คนที่กำลังจะก้าวลงถนน (ตำแหน่งยังอยู่นอกแถบที่รถวิ่ง แต่จุดข้างหน้า ahead อยู่ใน) ควรยืนรอไหม
 * อยู่บนถนนแล้ว = เดินต่อ (รถเป็นฝ่ายหยุด) · ที่ทางม้าลาย: รอเฉพาะรถที่เบรกไม่ทันแล้วและยังวิ่งอยู่ · นอกทางม้าลาย: รอจนไม่มีรถจะมาถึงภายใน ~3.5 วินาที
 */
export function pedWaits(at: Walker, ahead: Walker, vehicles: Vehicle[], bands: Rect[], crosswalks: Rect[]): boolean {
  // ก้าวถัดไปชนตัวรถ = หยุด: รถที่วิ่งอยู่ (รถเลี้ยวผ่านหน้า) ทุกคัน · รถที่หยุดอยู่เฉพาะเมื่อคนอยู่ข้างหรือท้ายรถ (เดิมไม่นับรถที่หยุด คนจึงเดินทะลุรถที่จอดรอคันหน้า)
  // ยกเว้น: คนที่อยู่หน้ารถที่หยุด (รถจอดให้คนนั้นอยู่ ถ้ารอด้วยจะรอกันทั้งคู่) และคนที่ตัวทับรถอยู่แล้ว (ต้องเดินออกไป)
  for (const v of vehicles) {
    // ระยะเผื่อเท่าครึ่งตัวคน เท่ากับที่รถใช้นับคนที่ขวางหน้า — เดิมคนเผื่อ 0.3 รถเผื่อ 0.35 คนเดินเลียบขอบซอยข้างรถบรรทุกที่จอดส่งของจึงรอรถ ขณะที่รถรอคนนั้น
    const r = rel(v, ahead.x, ahead.z); if (Math.abs(r.along) > v.len / 2 + PERSON_R || r.lat > v.half + PERSON_R) continue;
    if (v.f > 0.2) return true;
    // รถที่หยุดอยู่: ก้าวถัดไปแค่เฉียดข้างรถ (ไม่ลึกเข้าไปในตัวรถ) = เดินต่อ — รถหยุดให้คนนี้อยู่ ถ้าคนรอด้วยจะรอกันไม่จบ
    // (จำลอง 30 นาที 2569-10-15: รถออกจากลานจอดให้คนที่เดินเลียบขอบทาง คนรอรถเพราะก้าวถัดไปเฉียดข้างรถ 14 ซม. ค้างทั้งซอย)
    if (r.lat > v.half - GRAZE || Math.abs(r.along) > v.len / 2 - GRAZE) continue;
    const a = rel(v, at.x, at.z);
    if (a.along > v.len / 2 || (Math.abs(a.along) <= v.len / 2 && a.lat < v.half + PERSON_R)) continue;
    return true;
  }
  // อยู่บนถนนแล้ว หรือยังยืนอยู่บนทางม้าลาย (รถนับคนนี้ว่ากำลังข้าม จึงจอดรอ) = เดินต่อ — เดิมคนที่เพิ่งลงจากทางม้าลายแล้วเส้นทางเฉียงเข้าขอบเลน 0.3 ม. รอรถ ขณะที่รถรอคนนั้นอยู่
  if (bands.some((b) => inRect(b, at.x, at.z)) || crosswalks.some((c) => inRect(c, at.x, at.z))) return false;
  const band = bands.find((b) => inRect(b, ahead.x, ahead.z)); if (!band) return false;
  // เดินเลียบขอบถนนไม่ใช่การข้าม: ต้องเดินขวางแนวถนน (แนวยาวของแถบ)
  const across = band.x1 - band.x0 >= band.z1 - band.z0 ? ahead.z - at.z : ahead.x - at.x;
  if (Math.abs(across) < 0.5 * Math.hypot(ahead.x - at.x, ahead.z - at.z)) return false;
  const onCw = crosswalks.some((c) => inRect(c, ahead.x, ahead.z, CW_ZONE));
  // จุดที่จะข้าม: แถบกว้างตามแนวที่เดินไป (ยาวเลยตัวคนไป 6 ม. ครอบทั้งความกว้างถนน)
  const dx = ahead.x - at.x, dz = ahead.z - at.z, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l;
  const ex = at.x + ux * 9, ez = at.z + uz * 9, path: Rect = { x0: Math.min(at.x, ex) - 0.6, x1: Math.max(at.x, ex) + 0.6, z0: Math.min(at.z, ez) - 0.6, z1: Math.max(at.z, ez) + 0.6 };
  for (const v of vehicles) {
    const d = frontToRect(v, path);
    if (d === null) continue;
    // รถที่หยุดอยู่แล้ว (จอดรอคันหน้าหรือรอคนอยู่) รอเฉพาะเมื่อตัวรถขวางแนวเดิน 3 ม. ข้างหน้าจริง ทั้งที่ทางม้าลายและนอกทางม้าลาย — เดิมเทียบกับกรอบสี่เหลี่ยมของแนวเดิน
    // ซึ่งกว้างมากเมื่อเดินเฉียง ท้ายรถที่จอดรอแค่เฉียดมุมกรอบคนก็รอ รถคันนั้นรอคันหน้า คันหน้ารอคนกลุ่มนี้ จึงค้างทั้งถนน
    if (v.f < 0.2) {
      let blocks = false;
      for (let s = 0.5; s <= 3 && !blocks; s += 0.5) { const r = rel(v, at.x + ux * s, at.z + uz * s); blocks = Math.abs(r.along) <= v.len / 2 + PERSON_R && r.lat < v.half + PERSON_R; }
      if (!blocks) continue;
    }
    if (onCw) { if (d < 0 || (d < COMMIT && v.f > 0.2)) return true; continue; }
    if (d < Math.max(6, v.speed * 3.5)) return true;
  }
  return false;
}
