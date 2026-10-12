/**
 * ท่าทางของคนในฉากผังอาคาร (แบบ C) — ตรรกะล้วน ไม่แตะ three.js
 * วงจรของคนหนึ่งคน: นั่งที่โต๊ะ → ลุก → เดินไปตามเส้นทาง → ยืนที่ปลายทาง → เดินกลับ → นั่ง (stepAt)
 * แล้วแปลงเป็นมุมของข้อต่อ (poseAt) ให้ scene/people.ts วางชิ้นส่วนของตัวคน · จังหวะก้าวผูกกับระยะที่เดิน เท้าจึงไม่ไถลพื้น
 * มุมทั้งหมดเป็นเรเดียน ค่าบวก = เหวี่ยงไปข้างหน้า · งอเข่า/ศอกเป็นค่าบวกเสมอ
 */
export const WALK_SPEED = 1.7, STRIDE = 1.15, SIT_BLEND = 0.8;
/** สัดส่วนตัวคน (หน่วยเดียวกับแผ่นชั้น) — ความสูงรวม ~1.4 เทียบผนังสูง 1.5 */
export const THIGH = 0.28, SHIN = 0.27, SOLE = 0.05, TORSO = 0.46, UPPER_ARM = 0.22, FOREARM = 0.21;
export const HIP_STAND = THIGH + SHIN + SOLE;
/** ความสูงสะโพกตอนนั่ง = ผิวเบาะเก้าอี้ (CHAIR_SEAT_H ใน floor-scene.ts) + ครึ่งความหนาต้นขา */
export const HIP_SEAT = 0.45;

export interface Cycle { /** ระยะสะสมตามเส้นทาง เริ่มที่ 0 */ len: number[]; sit: number; stay: number }
export interface Step {
  /** ระยะจากจุดเริ่มเส้นทาง */ s: number;
  /** 1 = เดินออก · -1 = เดินกลับ · 0 = อยู่กับที่ */ dir: -1 | 0 | 1;
  /** 0 = ยืน … 1 = นั่งลงเต็มที่ */ seated: number;
  /** อยู่ที่ปลายทาง (ยืนพัก) */ away: boolean;
}
export interface Pose {
  hipY: number;
  thigh: [number, number]; knee: [number, number];
  arm: [number, number]; elbow: [number, number];
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (v: number) => v * v * (3 - 2 * v);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export function stepAt(t: number, c: Cycle): Step {
  const tot = c.len[c.len.length - 1] ?? 0;
  if (!(tot > 0)) return { s: 0, dir: 0, seated: 1, away: false };
  const walk = tot / WALK_SPEED, cyc = c.sit + walk + c.stay + walk;
  let u = ((t % cyc) + cyc) % cyc;
  // ช่วงนั่ง: เพิ่งกลับมาถึง (ค่อย ๆ นั่งลง) … ก่อนออกเดิน (ค่อย ๆ ลุก)
  if (u < c.sit) return { s: 0, dir: 0, seated: ease(clamp(Math.min(u, c.sit - u) / SIT_BLEND, 0, 1)), away: false };
  if ((u -= c.sit) < walk) return { s: (u / walk) * tot, dir: 1, seated: 0, away: false };
  if ((u -= walk) < c.stay) return { s: tot, dir: 0, seated: 0, away: true };
  return { s: (1 - (u - c.stay) / walk) * tot, dir: -1, seated: 0, away: false };
}

/** t = เวลาของฉาก (วินาที) ใช้กับการขยับเล็กน้อยตอนนั่งพิมพ์และยืนพัก · tot = ความยาวเส้นทาง */
export function poseAt(st: Step, tot: number, t: number): Pose {
  // แรงเหวี่ยงค่อย ๆ ขึ้นตอนออกเดินและค่อย ๆ ลงก่อนหยุด
  const amp = st.dir ? ease(clamp(Math.min(st.s, tot - st.s) / 0.45, 0, 1)) : 0;
  const th = st.dir * st.s * ((Math.PI * 2) / STRIDE), sw = Math.sin(th) * amp, e = st.seated;
  const type = Math.sin(t * 11) * 0.05, breathe = Math.sin(t * 1.6) * 0.03;
  const leg = (side: 1 | -1): [number, number] => [mix(side * 0.55 * sw, Math.PI / 2, e), mix(0.95 * Math.max(0, side * Math.cos(th)) * amp, Math.PI / 2, e)];
  const arm = (side: 1 | -1): [number, number] => [mix(-side * 0.5 * sw + (st.dir ? 0 : breathe), 0.32, e), mix(0.18 + 0.3 * amp, 1.43 + side * type, e)];
  const [tl, kl] = leg(1), [tr, kr] = leg(-1), [al, el] = arm(1);
  let [ar, er] = arm(-1);
  // ยืนพักที่ปลายทาง: ยกมือขวาทำท่าคุยเป็นช่วง ๆ
  if (st.away && Math.sin(t * 0.9) > 0) { ar = 0.75 + 0.3 * Math.sin(t * 3.4); er = 1.25; }
  return { hipY: mix(HIP_STAND - 0.02 * amp * (1 - Math.abs(Math.cos(th))), HIP_SEAT, e), thigh: [tl, tr], knee: [kl, kr], arm: [al, ar], elbow: [el, er] };
}
