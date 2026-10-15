/**
 * ตัวคนในฉากผังอาคาร (แบบ C) — ลำตัว แขนสองท่อน ขาสองท่อน มือ เท้า หัว ผม ประกอบจากทรงกระบอกและทรงกลม ไม่มีไฟล์โมเดล
 * ทุกคนในชั้นเดียวกันวาดด้วย InstancedMesh สองตัว (ทรงกระบอก 9 ชิ้นต่อคน · ทรงกลม 6 ชิ้นต่อคน) สีต่อชิ้นใช้ instanceColor
 * — ห้ามเปลี่ยนเป็น Mesh ต่อชิ้นหรือโมเดลมีโครงกระดูก (ดูตัวเลขความเร็วที่หัวไฟล์ floor-scene.ts)
 * มุมข้อต่อและวงจร นั่ง/เดิน/ยืนพัก มาจาก person-pose.pure.ts ไฟล์นี้ทำแค่วางชิ้นส่วนและหันตัวตามทิศที่เดิน
 * ตัวคนหันหน้าไปทาง +z ของตัวเอง · yaw = มุมรอบแกนตั้ง (หน้าชี้ไปทาง sin(yaw), cos(yaw))
 */
import * as THREE from "three";
import type { Pt } from "../floor-walk.pure";
import { FOREARM, poseAt, SHIN, stepAt, THIGH, TORSO, UPPER_ARM, WALK_SPEED, type Cycle, type Step } from "../person-pose.pure";

export interface PersonSpec extends Cycle {
  /** เส้นทางในพิกัดของแผ่นชั้น — จุดแรกคือที่ยืนข้างเก้าอี้ */ path: Pt[];
  /** ที่นั่งบนเก้าอี้ และทิศที่หันตอนนั่ง (หันเข้าโต๊ะ) */ seat: Pt; seatYaw: number;
  /** เลื่อนเวลาเริ่มของวงจร ให้แต่ละคนไม่ลุกพร้อมกัน */ ph: number;
  /** เลขคงที่ของคนนี้ ใช้เลือกสีเสื้อ กางเกง ผิว ผม และแขนเสื้อ */ look: number;
  /** ไม่วาดตอนนั่งอยู่ที่จุดเริ่ม (คนที่มาจากชั้นอื่น จุดเริ่มคือหน้าลิฟต์) · ไม่วาดตอนอยู่ที่ปลายทาง (คนที่ขึ้นลิฟต์ไปชั้นอื่น) */ hideSeated?: boolean; hideAway?: boolean;
  /** เส้นทางอื่นของคนนี้ (เริ่มจุดเดียวกับ path) — แต่ละรอบสลับไปทีละเส้นทาง: รอบนี้ไปกินน้ำ รอบหน้าไปห้องอื่น */ alts?: { path: Pt[]; len: number[]; /** ไม่วาดตอนอยู่ที่ปลายทางของเส้นทางนี้ (เดินไปขึ้นลิฟต์) */ hide?: boolean; /** จุดที่หันหน้าเข้าหาที่ปลายทางของเส้นทางนี้ */ faceAt?: Pt }[];
  /** ลูกค้าเดินไล่จุดตรวจ: เดินทีละช่วงต่อกัน หยุดที่ปลายช่วงตาม stay แล้วไปช่วงถัดไป ไม่ย้อนกลับ · ช่วงรอ (sit) ก่อนเริ่มรอบใหม่ไม่วาด */ tour?: { path: Pt[]; len: number[]; stay: number }[];
  /** จุดที่หันหน้าเข้าหาตอนยืนอยู่ที่ปลายทาง (คู่สนทนา) — ไม่ใส่ = เหลียวซ้ายขวา */ faceAt?: Pt;
  /** เจ้าหน้าที่ประจำจุด: ยังไม่ลุกจากที่นั่งตราบที่มีลูกค้า (คนที่มี tour) อยู่ในระยะ r จากจุด at — นาฬิกาของคนนี้หยุดเดินระหว่างนั้น */ holdNear?: { at: Pt; r: number };
  /** ความสูงพื้นที่จุดแต่ละจุดของ path (เมตร · ใช้กับทางเดินที่มีบันได) — ไม่ใส่ = เดินบนพื้นระดับ 0 */ ys?: number[];
  /** สีเสื้อที่กำหนดเอง (ไม่ใส่ = เลือกจากชุดสีตาม look) */ shirt?: number;
  /** เสื้อมีเส้นขาวแนวตั้งหน้า-หลัง (ชุดพนักงานร้านขายของชำ — คู่กับ shirt สีเขียวอ่อน) */ stripes?: boolean;
  /** ของในมือ: mop = ไม้ถูพื้น (ส่ายไปมาตอนเดิน) · box = ลังสินค้า (ถือตอนเดิน วางข้างตัวตอนยืนที่ปลายทาง) */ carry?: "mop" | "box";
}
export interface CrowdColors { shirt: number[]; pants: number[]; skin: number[]; hair: number[]; shoe: number }
export interface Crowd { meshes: THREE.InstancedMesh[]; /** ตำแหน่งล่าสุดของแต่ละคน (x, z เรียงต่อกัน) */ pos: Float32Array; /** ความสูงพื้นที่ยืน (เมตร) และ 1 = กำลังวาดอยู่ (ไม่ได้ซ่อน) ของแต่ละคน */ alt: Float32Array; shown: Uint8Array; /** ทิศที่กำลังเดิน (x, z หนึ่งหน่วย เรียงต่อกัน · 0, 0 = ไม่ได้เดิน) */ head: Float32Array; /** จุดข้างหน้าตามเส้นทางจริง 0.9 ม. (x, z เรียงต่อกัน · ตรงหัวเลี้ยวจะเลี้ยวตามเส้นทาง ไม่พุ่งตรงตามทิศที่หัน) — มีค่าเฉพาะตอนเดิน */ ahead: Float32Array; /** วินาทีที่นาฬิกาของแต่ละคนถูกรั้งไว้ — เพิ่มค่าจากข้างนอกได้ (คนยืนรอข้ามถนน) คนนั้นจะหยุดอยู่กับที่ */ hold: Float32Array; /** ts = เวลาของฉาก (วินาที) · still = ลดการเคลื่อนไหว (ทุกคนนั่งอยู่กับที่) */ update(ts: number, dt: number, still: boolean): void }

/** EXTRA = ช่องชิ้นเสริมต่อคน: เส้นเสื้อ 10 · ของในมือ 2 */
const EXTRA = 12;
const CYL = 9, BALL = 7, FOLDER = 0xe8c56a, HIP_X = 0.085, SHOULDER_X = 0.215, HEAD_R = 0.165;

/** scale = ขยายตัวคนทั้งตัว (คนเดินระหว่างอาคารที่ระดับแคมปัสขยายให้เห็นจากระยะไกล) */
/** inv = ตัวแปลงกลับของการยืดกลุ่มชั้น (อาคารที่ขนาดจริงไม่ใช่ 26 × 15) — ใส่แล้วตัวคนไม่ถูกยืดตามแผ่นชั้น */
export function buildCrowd(specs: PersonSpec[], mat: THREE.Material, colors: CrowdColors, scale = 1, inv?: THREE.Matrix4): Crowd {
  const n = specs.length;
  const cyl = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 10), mat, n * CYL);
  const ball = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 14, 10), mat, n * BALL);
  for (const m of [cyl, ball]) { m.castShadow = true; m.frustumCulled = false; m.userData.hide = "people"; }
  const col = new THREE.Color(), pick = (list: number[], k: number) => list[((k % list.length) + list.length) % list.length];
  const yaw = specs.map((p) => p.seatYaw);
  specs.forEach((p, i) => {
    const shirt = p.shirt ?? pick(colors.shirt, p.look), pants = pick(colors.pants, p.look >> 1), skin = pick(colors.skin, p.look >> 2), hair = pick(colors.hair, p.look >> 3);
    const sleeve = p.look % 3 === 0 ? skin : shirt;
    // ลำดับชิ้น: ลำตัว · ต้นแขน ซ/ข · ปลายแขน ซ/ข · ต้นขา ซ/ข · หน้าแข้ง ซ/ข | หัว · ผม · มือ ซ/ข · เท้า ซ/ข
    [shirt, shirt, shirt, sleeve, sleeve, pants, pants, pants, pants].forEach((c, k) => cyl.setColorAt(i * CYL + k, col.setHex(c)));
    // ชิ้นที่ 7 ของทรงกลม = แฟ้มในมือซ้าย (เฉพาะบางคน และเฉพาะตอนเดิน)
    [skin, hair, skin, skin, colors.shoe, colors.shoe, FOLDER].forEach((c, k) => ball.setColorAt(i * BALL + k, col.setHex(c)));
  });

  const root = new THREE.Matrix4(), rot = new THREE.Matrix4(), a = new THREE.Matrix4(), b = new THREE.Matrix4();
  /** ท่อนที่ห้อยจากจุดหมุน (px, py, pz) เหวี่ยงไปข้างหน้า ang — คืนปลายท่อนผ่าน end */
  const end = { y: 0, z: 0 };
  const limb = (idx: number, px: number, py: number, pz: number, ang: number, len: number, w: number) => {
    a.makeRotationX(-ang).setPosition(px, py, pz); b.makeScale(w, len, w).setPosition(0, -len / 2, 0);
    cyl.setMatrixAt(idx, a.multiply(b).premultiply(root));
    end.y = py - Math.cos(ang) * len; end.z = pz + Math.sin(ang) * len;
  };
  const blob = (idx: number, px: number, py: number, pz: number, sx: number, sy: number, sz: number) => {
    ball.setMatrixAt(idx, a.makeScale(sx, sy, sz).setPosition(px, py, pz).premultiply(root));
  };

  // ชิ้นเสริมของพนักงานร้าน (เส้นขาวบนเสื้อ ไม้ถูพื้น ลังสินค้า): InstancedMesh ตัวที่สาม สร้างเฉพาะเมื่อมีคนใช้ · คนละ EXTRA ช่อง
  const extraOf = new Int32Array(n).fill(-1); let nx = 0; specs.forEach((p, i) => { if (p.stripes || p.carry) extraOf[i] = nx++; });
  const extra = nx ? new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, nx * EXTRA) : null;
  if (extra) {
    extra.castShadow = true; extra.frustumCulled = false; extra.userData.hide = "people";
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    specs.forEach((p, i) => { const e = extraOf[i]; if (e < 0) return; for (let k = 0; k < EXTRA; k++) { extra.setMatrixAt(e * EXTRA + k, zero); extra.setColorAt(e * EXTRA + k, col.setHex(k < 10 ? 0xffffff : k === 10 ? (p.carry === "box" ? 0xc79a5b : 0x9aa0a6) : 0xe8e4d8)); } });
  }
  const pos = new Float32Array(n * 2), alt = new Float32Array(n), hold = new Float32Array(n), shown = new Uint8Array(n), head = new Float32Array(n * 2), ahead = new Float32Array(n * 2);
  const tourists = specs.map((p, i) => (p.tour?.length ? i : -1)).filter((i) => i >= 0);
  let posed = false;
  function update(ts: number, dt: number, still: boolean) {
    if (still && posed) return;
    posed = true;
    const turn = 1 - Math.exp(-dt * 9);
    specs.forEach((p, i) => {
      // เลือกเส้นทางของรอบนี้: ปกติ = path เดียวไป-กลับ · alts = สลับเส้นทางทีละรอบ · tour = เดินต่อกันทีละช่วง
      let path = p.path, len = p.len, st: Step = { s: 0, dir: 0, seated: 1, away: false }, waiting = false, hideAway = p.hideAway, faceAt = p.faceAt;
      // เวลาของคนนี้ = เวลาของฉาก หักช่วงที่ถูกรั้งไว้ที่ที่นั่ง (holdNear)
      const tp = ts + p.ph - hold[i];
      const span = (l: number[]) => (l[l.length - 1] ?? 0) / WALK_SPEED;
      if (still) { /* นั่งอยู่กับที่ */ }
      else if (p.tour?.length) {
        const total = p.sit + p.tour.reduce((n, l) => n + span(l.len) + l.stay, 0);
        let u = (((ts + p.ph) % total) + total) % total;
        path = p.tour[0].path; len = p.tour[0].len; st = { s: 0, dir: 0, seated: 0, away: false };
        if (u < p.sit) waiting = true;
        else { u -= p.sit; for (let li = 0; li < p.tour.length; li++) { const l = p.tour[li], w = span(l.len); if (u < w + l.stay || li === p.tour.length - 1) { path = l.path; len = l.len; st = u < w ? { s: u * WALK_SPEED, dir: 1, seated: 0, away: false } : { s: l.len[l.len.length - 1], dir: 0, seated: 0, away: true }; break; } u -= w + l.stay; } }
      } else if (p.alts?.length) {
        const routes = [{ path: p.path, len: p.len }, ...p.alts], cyc = routes.map((r) => p.sit + 2 * span(r.len) + p.stay), total = cyc.reduce((a, b) => a + b, 0);
        let u = ((tp % total) + total) % total, ri = 0; while (ri < routes.length - 1 && u >= cyc[ri]) { u -= cyc[ri]; ri++; }
        path = routes[ri].path; len = routes[ri].len; st = stepAt(u, { len, sit: p.sit, stay: p.stay });
        if (ri > 0) { hideAway = p.alts[ri - 1].hide; faceAt = p.alts[ri - 1].faceAt; }
      } else st = stepAt(tp, p);
      if (p.holdNear && !still && st.seated === 1 && !st.dir && !st.away) {
        const h = p.holdNear;
        for (const j of tourists) if (shown[j] && Math.hypot(pos[j * 2] - h.at[0], pos[j * 2 + 1] - h.at[1]) < h.r) { hold[i] += dt; break; }
      }
      const tot = len[len.length - 1] ?? 0, pose = poseAt(st, tot, ts + p.ph);
      let x: number, z: number, y = 0, want = yaw[i];
      if (st.seated > 0 || path.length < 2 || (!st.dir && !st.away)) {
        // ลุก/นั่ง: เลื่อนระหว่างที่ยืนข้างเก้าอี้กับเบาะ (ลูกค้าที่รออยู่ยืนที่จุดเริ่ม)
        const sx = p.tour ? path[0][0] : p.seat[0], sz = p.tour ? path[0][1] : p.seat[1];
        head[i * 2] = 0; head[i * 2 + 1] = 0;
        x = path[0][0] + (sx - path[0][0]) * st.seated; z = path[0][1] + (sz - path[0][1]) * st.seated; want = p.seatYaw; y = p.ys && path === p.path ? p.ys[0] : 0;
      } else {
        let k = 1; while (k < len.length - 1 && len[k] < st.s) k++;
        const p0 = path[k - 1], p1 = path[k], seg = len[k] - len[k - 1] || 1, q = Math.max(0, Math.min(1, (st.s - len[k - 1]) / seg));
        x = p0[0] + (p1[0] - p0[0]) * q; z = p0[1] + (p1[1] - p0[1]) * q;
        if (p.ys && path === p.path) y = p.ys[k - 1] + (p.ys[k] - p.ys[k - 1]) * q;
        if (st.dir) want = Math.atan2((p1[0] - p0[0]) * st.dir, (p1[1] - p0[1]) * st.dir);
        const hl = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1; head[i * 2] = st.dir ? ((p1[0] - p0[0]) * st.dir) / hl : 0; head[i * 2 + 1] = st.dir ? ((p1[1] - p0[1]) * st.dir) / hl : 0;
        if (st.dir) {
          const s2 = Math.max(0, Math.min(tot, st.s + st.dir * 0.9)); let k2 = 1; while (k2 < len.length - 1 && len[k2] < s2) k2++;
          const a0 = path[k2 - 1], a1 = path[k2], q2 = Math.max(0, Math.min(1, (s2 - len[k2 - 1]) / (len[k2] - len[k2 - 1] || 1)));
          ahead[i * 2] = a0[0] + (a1[0] - a0[0]) * q2; ahead[i * 2 + 1] = a0[1] + (a1[1] - a0[1]) * q2;
        }
      }
      pos[i * 2] = x; pos[i * 2 + 1] = z; alt[i] = y;
      if (st.away && faceAt) want = Math.atan2(faceAt[0] - x, faceAt[1] - z);
      const diff = Math.atan2(Math.sin(want - yaw[i]), Math.cos(want - yaw[i]));
      yaw[i] = still ? want : yaw[i] + diff * turn;
      // ยืนพักที่ปลายทาง: เหลียวซ้ายขวาช้า ๆ
      root.makeTranslation(x, y, z); if (inv) root.multiply(inv);
      root.multiply(rot.makeRotationY(yaw[i] + (st.away && !faceAt ? Math.sin((ts + p.ph) * 0.7) * 0.5 : 0)));
      const hidden = waiting || (p.hideSeated && (st.seated > 0.02 || (!st.dir && !st.away))) || (!!hideAway && st.away), sc = hidden ? 0 : scale;
      shown[i] = hidden ? 0 : 1;
      if (sc !== 1) root.multiply(rot.makeScale(sc, sc, sc));
      const c = i * CYL, s = i * BALL, hip = pose.hipY, sh = hip + TORSO - 0.05;
      a.makeScale(0.36, TORSO, 0.21).setPosition(0, hip + TORSO / 2 - 0.02, 0); cyl.setMatrixAt(c, a.premultiply(root));
      for (const side of [0, 1] as const) {
        const sx = side ? -1 : 1;
        limb(c + 1 + side, sx * SHOULDER_X, sh, 0, pose.arm[side], UPPER_ARM, 0.095);
        limb(c + 3 + side, sx * SHOULDER_X, end.y, end.z, pose.arm[side] + pose.elbow[side], FOREARM, 0.082);
        blob(s + 2 + side, sx * SHOULDER_X, end.y, end.z, 0.1, 0.1, 0.1);
        if (side === 0) { const carry = p.look % 3 === 1 && st.dir !== 0 ? 1 : 0; blob(s + 6, sx * SHOULDER_X + 0.05, end.y + 0.06, end.z + 0.02, 0.05 * carry, 0.3 * carry, 0.24 * carry); }
        limb(c + 5 + side, sx * HIP_X, hip, 0, pose.thigh[side], THIGH, 0.14);
        limb(c + 7 + side, sx * HIP_X, end.y, end.z, pose.thigh[side] - pose.knee[side], SHIN, 0.115);
        blob(s + 4 + side, sx * HIP_X, end.y - 0.01, end.z + 0.045, 0.12, 0.085, 0.22);
      }
      const hy = hip + TORSO + 0.03 + HEAD_R;
      blob(s, 0, hy, 0, HEAD_R * 2, HEAD_R * 2, HEAD_R * 2);
      // ผม: ทรงกลมที่ใหญ่กว่าหัวเล็กน้อย เลื่อนขึ้นและไปข้างหลัง — เหลือหน้าไว้ด้านหน้า จึงเห็นว่าหันไปทางไหน
      const long = (p.look >> 2) % 2 === 1;
      blob(s + 1, 0, hy + (long ? 0.02 : 0.045), long ? -0.05 : -0.035, HEAD_R * 2.12, HEAD_R * (long ? 2.3 : 2.02), HEAD_R * 2.12);
      const e = extraOf[i];
      if (extra && e >= 0) {
        const put = (k: number, sx: number, sy: number, sz: number, px: number, py: number, pz: number, rx = 0) => extra.setMatrixAt(e * EXTRA + k, a.makeRotationX(rx).setPosition(px, py, pz).multiply(b.makeScale(sx, sy, sz)).premultiply(root));
        // เส้นขาว 5 เส้นหน้า 5 เส้นหลัง แนบผิวลำตัว (ลำตัวเป็นทรงรีครึ่งกว้าง 0.18 ครึ่งลึก 0.105)
        if (p.stripes) for (let k = 0; k < 5; k++) { const x = -0.13 + k * 0.065, zf = 0.105 * Math.sqrt(Math.max(0, 1 - (x / 0.18) ** 2)) + 0.004; for (const sd of [0, 1]) put(k + sd * 5, 0.014, TORSO * 0.9, 0.008, x, hip + TORSO / 2 - 0.02, sd ? -zf : zf); }
        if (p.carry === "mop") {
          // ไม้ถูพื้นถือเฉียงไปข้างหน้า หัวไม้ส่ายซ้ายขวาตอนเดิน (ยืนนิ่ง = ส่ายช้า)
          const wig = Math.sin((ts + p.ph) * (st.dir ? 4 : 1.5)) * 0.18;
          put(10, 0.03, 1.35, 0.03, 0.1 + wig * 0.5, 0.62, 0.42, 0.5); put(11, 0.42, 0.05, 0.14, 0.1 + wig, 0.03, 0.74);
        } else if (p.carry === "box") {
          if (st.away) put(10, 0.42, 0.3, 0.32, 0.38, 0.15, 0.25); else put(10, 0.42, 0.3, 0.32, 0, hip + 0.22, 0.3);
        }
      }
    });
    cyl.instanceMatrix.needsUpdate = true; ball.instanceMatrix.needsUpdate = true; if (extra) extra.instanceMatrix.needsUpdate = true;
  }
  update(0, 0.016, true); posed = false;
  return { meshes: extra ? [cyl, ball, extra] : [cyl, ball], pos, alt, shown, head, ahead, hold, update };
}
