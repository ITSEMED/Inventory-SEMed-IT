/**
 * ผิวนอกของอาคาร 115 / 111 (รวมส่วนต่อเติม) / 123 ตามของจริง — ขนาดและความสูงจริงเป็นเมตร พิกัดบนพื้นแคมปัส (จุดกำเนิดที่กลางอาคาร 115 · +x ตะวันออก · +z ใต้)
 * บล็อกรูปทรงของแต่ละอาคารคัดมาจาก mockup ที่ผู้ใช้อนุมัติ (docs/mockups/floorplan-exterior-survey.html) ตรงตัว — ผู้ใช้แจ้ง 2569-10-13 ว่าอาคารในหน้าจริงไม่เหมือนแบบ
 * เพราะรอบแรกเขียนใหม่ในพิกัดของแผ่นชั้นที่ถูกย่อความสูง · ถ้าจะแก้หน้าตาอาคาร ให้แก้ที่ไฟล์นี้ (และ mockup ถ้ายังใช้เทียบ) ไม่ใช่ buildBuildingSkin ใน campus-env.ts
 * ที่มาของรายละเอียด: Google Street View (ส.ค. 2025) + รูปถ่ายของผู้ใช้ — ดู docs/handoff-floorplan.md หัวข้อผลสำรวจ
 * ทุกชิ้นรวมเป็น mesh เดียวต่อวัสดุต่ออาคาร · ตัวอักษรเป็นแผ่นโปร่งพื้น · กลางคืน (dark) สีหม่นลงและหน้าต่างบางบานสว่าง
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { EnvPart } from "./campus-env";
import { walkerSensor } from "./door-sensors";
import { withIndex } from "./campus-models";

type Mat = THREE.Material & { opacity: number };
export type RealCode = "115" | "111" | "123";
/** ตำแหน่งกลางอาคารที่รูปทรงในไฟล์นี้วาดไว้ — ฉากเลื่อนกลุ่มด้วย (ตำแหน่งอาคารจริง − ค่านี้) · อาคาร 111 วาดไว้ที่ 38.875 แต่ตำแหน่งจริง (B111.pos) คือ 39.875 จึงถูกเลื่อนไปทางตะวันออก 1 ม. เสมอ: พิกัด x ของ 111 ในไฟล์นี้ + 1 = พิกัดบนแคมปัส */
export const REAL_HOME: Record<RealCode, [number, number]> = { "115": [0, 0], "111": [36.375, -30], "123": [-15, 48] };

const COLORS: Record<string, number> = {
  wall: 0xeceae4, wallB: 0xf3f2ee, band: 0xb9bcc0, roof: 0x8d9196, roofW: 0xf2f3f4, concrete: 0xbdbfbf, grey: 0x8f928f, white: 0xf6f6f3, dark: 0x363b42, steel: 0x8b9197,
  net: 0x2f9e7e, sign: 0x4d5a3a, tan: 0xc9955a, pad: 0xcfcdc6, block: 0x9a9c9b, mesh: 0xaeb4ba, cream: 0xead9b5, teal: 0x58b5a4, gold: 0xd1a95f, wood: 0x7a5230, gate: 0x8a5a36, red: 0xc23a3a, shutter: 0x9aa0a6, timber: 0xcfc3ad, awning: 0x2f7f63, hedge: 0x4f8a3c, plant: 0x3c4046, blue: 0x3a7bc8, deck: 0xa9713f, greyD: 0x7c807b, greyL: 0xc3c5c1, yellow: 0xe0c468, inside: 0xf0e2c2, mosaic: 0xb7d4ae, plate: 0x565b60, alu: 0xd9dde0,
  glass: 0x41566a, lamp: 0xf3e6c4, frame: 0xf3f4f5, slat: 0xffffff, stone: 0xffffff, stamp: 0xffffff, tile: 0xffffff,
};
/** ชนิดผิวของวัสดุตามชื่อสี — โหมด Ultra ใช้เลือกลายผิว (scene/ultra.ts FINISH) · ชื่อที่ไม่อยู่ในตาราง = สีเรียบ */
const REAL_FINISH: Record<string, string> = {
  wall: "plaster", wallB: "plaster", white: "plaster", cream: "plaster", roofW: "plaster", band: "plaster",
  concrete: "concrete", pad: "concrete", block: "concrete", grey: "concrete", greyD: "concrete", greyL: "concrete", roof: "concrete",
  steel: "metal", alu: "metal", shutter: "metal", plate: "metal", frame: "metal", glass: "glass",
};
const H115 = 21.25 / 17.2;
const THAI = '"Noto Sans Thai", "Leelawadee UI", "Sarabun", "Tahoma", sans-serif';

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h; draw(cv.getContext("2d")!, w, h);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function mulberry(seed: number) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/**
 * ไฟใต้ชายคา (กลางคืนเท่านั้น) ต่ออาคาร — floor-scene ใช้นับจำนวนไฟของโหมดกลางคืนเพื่อคอมไพล์ shader ไว้ล่วงหน้าตอนเป็นกลางวัน (precompileVariant)
 * เพิ่ม/ลดดวงที่นี่ที่เดียว · ไฟจุดใหม่ที่มีเฉพาะบางโหมด ต้องติด userData.eave และนับในนี้ด้วย ไม่งั้นสลับกลางวัน/กลางคืนกลับไปค้างคอมไพล์
 */
export const EAVE_LIGHTS: Record<"111" | "115", readonly (readonly [number, number, number])[]> = {
  "111": [[30.7, 7.6, -49.5], [30.7, 7.6, -43.5], [33.2, 3.0, -39.4], [45.2, 3.1, -35.5], [45.2, 3.1, -28.5]],
  "115": [[13.0, 6.4, 3.5], [13.0, 6.4, -0.6], [13.0, 3.1, -7.0]],
};

export function buildRealExteriors(dark: boolean): Record<RealCode, EnvPart> {
  const V2 = THREE.Vector2, V3 = THREE.Vector3, rng = mulberry(115);
  const parts: Record<RealCode, EnvPart> = { "115": { group: new THREE.Group(), mats: [] }, "111": { group: new THREE.Group(), mats: [] }, "123": { group: new THREE.Group(), mats: [] } };
  const bins: Record<RealCode, Record<string, THREE.BufferGeometry[]>> = { "115": {}, "111": {}, "123": {} }, lits: Record<RealCode, THREE.BufferGeometry[]> = { "115": [], "111": [], "123": [] };
  let cur: RealCode = "115";
  /** ชิ้นส่วนที่ผู้ใช้เอาออกจากผังได้ (campus-props.pure.ts BUILTIN_PARTS): รูปทรงที่เพิ่มตอน partName ไม่ว่าง ถูกแยกเป็น mesh ของชิ้นนั้น (userData.part = "<อาคาร>:<ชื่อ>") */
  let partName = "";
  const keep = <M extends THREE.Material>(m: M): M => { m.userData.base = 1; parts[cur].mats.push(m as unknown as Mat); return m; };

  // ── ตัวช่วยรูปทรง (ชุดเดียวกับ mockup) ──
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const slabAt = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => box(x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const cyl = (rt: number, rb: number, h: number, seg: number, x: number, y: number, z: number) => new THREE.CylinderGeometry(rt, rb, h, seg).translate(x, y + h / 2, z);
  const tmpObj = new THREE.Object3D();
  function beam(a: number[], b: number[], t: number, w = t) {
    const va = new V3(a[0], a[1], a[2]), vb = new V3(b[0], b[1], b[2]), g = new THREE.BoxGeometry(w, t, va.distanceTo(vb));
    tmpObj.position.copy(va).add(vb).multiplyScalar(0.5); tmpObj.scale.set(1, 1, 1); tmpObj.rotation.set(0, 0, 0); tmpObj.lookAt(vb); tmpObj.updateMatrix();
    return g.applyMatrix4(tmpObj.matrix);
  }
  function gable(len: number, span: number, rise: number, cx: number, y0: number, cz: number, alongX: boolean) {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape([new V2(-span / 2, 0), new V2(span / 2, 0), new V2(0, rise)]), { depth: len, bevelEnabled: false }).translate(0, 0, -len / 2);
    if (alongX) g.rotateY(Math.PI / 2);
    return g.translate(cx, y0, cz);
  }
  function add(key: string, g: THREE.BufferGeometry) {
    g = withIndex(g);
    for (const n of Object.keys(g.attributes)) if (n !== "position" && n !== "normal" && n !== "uv") g.deleteAttribute(n);
    g.clearGroups();
    (bins[cur][partName ? `${partName}|${key}` : key] ??= []).push(g);
  }
  function boxUV(g: THREE.BufferGeometry, su: number, sv: number) {
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (Math.abs(n.getX(i)) > 0.5 ? p.getZ(i) : p.getX(i)) * su, p.getY(i) * sv);
    return g;
  }
  /** ป้ายตัวอักษรโปร่งพื้นบนผนังที่หันตาม yaw (0 = หัน +z) */
  function label(lines: { t: string; color: string; px: number; weight?: number }[], w: number, h: number, x: number, y: number, z: number, yaw: number, align: CanvasTextAlign = "right") {
    const tex = canvasTex(1024, Math.round((1024 * h) / w), (g, W, H) => {
      g.clearRect(0, 0, W, H); g.textBaseline = "middle"; g.textAlign = align;
      const font = (l: { px: number; weight?: number }, k: number) => `${l.weight || 600} ${l.px * k}px ${THAI}`;
      const k = Math.min(1, (H * 0.8) / lines.reduce((s, l) => s + l.px * 1.25, 0), ...lines.map((l) => { g.font = font(l, 1); return (W * 0.96) / g.measureText(l.t).width; }));
      let yy = (H - lines.reduce((s, l) => s + l.px * k * 1.25, 0)) / 2;
      for (const l of lines) { g.font = font(l, k); g.fillStyle = l.color; g.fillText(l.t, align === "right" ? W - 8 : align === "center" ? W / 2 : 8, yy + l.px * k * 0.62); yy += l.px * k * 1.25; }
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), keep(new THREE.MeshLambertMaterial({ map: tex, color: dark ? 0xb0b0b0 : 0xffffff, alphaTest: 0.4 })));
    m.position.set(x, y, z); m.rotation.y = yaw; parts[cur].group.add(m);
  }
  /** หน้าต่างมีกรอบจริง: จุดกลาง (x, y, z) หันตาม yaw กว้าง w สูง h · กลางคืนราวครึ่งหนึ่งสว่าง */
  const win = (x: number, y: number, z: number, yaw: number, w = 1.6, h = 1.5, lit?: boolean) => {
    const sx = w / 1.6, sy = h / 1.5, place = (g: THREE.BufferGeometry) => g.scale(sx, sy, 1).rotateY(yaw).translate(x, y, z);
    for (const g of [box(1.74, 0.07, 0.1, 0, 0.785, 0.03), box(1.74, 0.07, 0.1, 0, -0.785, 0.03), box(0.07, 1.5, 0.1, -0.835, 0, 0.03), box(0.07, 1.5, 0.1, 0.835, 0, 0.03), box(0.05, 1.5, 0.06, 0, 0, 0.045)]) add("frame", place(g));
    add("glass", place(new THREE.PlaneGeometry(1.6, 1.5).translate(0, 0, 0.022)));
    const on = rng() < 0.5;
    if (dark && (lit ?? on)) lits[cur].push(place(new THREE.PlaneGeometry(1.5, 1.4).translate(0, 0, 0.034)));
  };
  /** แถบหน้าต่างยาว (หลายบานติดกัน) */
  function ribbon(x: number, y: number, z: number, yaw: number, total: number, h = 1.3, n = Math.max(2, Math.round(total / 1.55))) {
    const pw = total / n, dx = Math.cos(yaw), dz = -Math.sin(yaw);
    for (let i = 0; i < n; i++) { const o = -total / 2 + pw * (i + 0.5); win(x + dx * o, y, z + dz * o, yaw, pw, h); }
  }
  /** ประตูกระจกบานเลื่อนอัตโนมัติ: จุดกลางโคนประตู (x, y0, z) · yaw หมุนให้แกน x ของประตูชี้ออกนอกผนัง (ตะวันออก 0 · เหนือ π/2 · ตะวันตก π) · เติมแผ่นดำหลังบาน — ตัวบานสร้างตอนท้ายฟังก์ชัน (autoDoors) */
  const doorSpecs: { code: RealCode; x: number; y0: number; z: number; yaw: number; w: number; h: number }[] = [];
  function door(x: number, y0: number, z: number, yaw: number, w: number, h = 2.4) {
    doorSpecs.push({ code: cur, x, y0, z, yaw, w, h });
    add("inside", box(0.05, h, w, 0.02, h / 2, 0).rotateY(yaw).translate(x, y0, z));
    add("steel", box(0.07, 0.1, w + 0.2, 0.04, h + 0.05, 0).rotateY(yaw).translate(x, y0, z));
  }
  /** ประตูบานผลัก (หันออกทาง +z ของไฟล์): บานพับที่ (x, y0, z) บานกว้าง w ไปทาง +x สูง h — เปิดออกหาคนเดิน (ดึงออก) เมื่อมีพนักงานมาถึง · วงกบวาดแยกเอง */
  const swingSpecs: { code: RealCode; x: number; y0: number; z: number; w: number; h: number }[] = [];
  function swing(x: number, y0: number, z: number, w: number, h: number) {
    swingSpecs.push({ code: cur, x, y0, z, w, h });
    add("inside", slabAt(x, x + w, y0, y0 + h, z - 0.06, z - 0.02));   // ช่องประตูด้านหลังบาน (เห็นตอนบานเปิด)
  }
  const YAW = { S: 0, N: Math.PI, E: Math.PI / 2, W: -Math.PI / 2 };

  /* ================================================================ อาคาร 115 (อาคาร ๒๐ ปี) */
  cur = "115";
  const F115 = [0, 3.6, 7.0, 10.4, 13.8], R115 = 17.2;
  const BOX = { x0: 8.6, x1: 13.6, z0: -7.9, z1: 7.9, y0: 7.6, y1: 18.3, sx0: 4.5 };   // กล่องระแนง: ด้านตะวันออกเต็มหน้า + ปีกหักมุมมาด้านใต้ถึง x = sx0
  {
    // ตัวตึกสีขาว 5 ชั้น (ส่วนหลังกล่อง)
    // ตัวตึกแบ่งเป็นท่อนตามแกน x เพื่อเว้าได้จริงสองจุด (รูปถ่ายผู้ใช้ 2569-10-14): ช่องประตูข้างด้านใต้ (NICHE) และผนังชั้น 2 ด้านเหนือที่ถอยเข้าไปเป็นระเบียง (TER)
    const NICHE = { x0: 2.0, x1: 3.6, y1: 2.9, z: 6.5 }, TER = { x0: 7.25, x1: 12.0, y0: 3.6, y1: 7.0, z: -4.95 };   // ระเบียงชั้น 2: ผู้ใช้ประเมิน ~5 × 5 ม. (2569-10-14) = กว้าง 4.75 × ลึก 4.15 ในพิกัดไฟล์ (ก่อน fit ยืด 1.0526 × 1.2025) นับจากผนังหลังถึงขอบระเบียงด้านเหนือ (z −9.1)
    add('wall', slabAt(-13, NICHE.x0, 0, R115, -7.5, 7.5)); add('wall', slabAt(NICHE.x1, TER.x0, 0, R115, -7.5, 7.5));
    add('wall', slabAt(NICHE.x0, NICHE.x1, 0, R115, -7.5, NICHE.z)); add('wall', slabAt(NICHE.x0, NICHE.x1, NICHE.y1, R115, NICHE.z, 7.5));
    add('wall', slabAt(TER.x0, BOX.x0, 0, R115, TER.z, 7.5)); add('wall', slabAt(TER.x0, BOX.x0, 0, TER.y0, -7.5, TER.z)); add('wall', slabAt(TER.x0, BOX.x0, TER.y1, R115, -7.5, TER.z));
    add('roof', slabAt(-13.15, BOX.x0, R115, R115 + 0.5, -7.65, 7.65));
    add('wall', slabAt(-12.95, BOX.x0, R115 + 0.5, R115 + 0.56, -7.45, 7.45));
    for (const y of [3.6, 7.0, 10.4, 13.8]) { add('band', slabAt(-13.04, BOX.x0, y - 0.06, y + 0.06, -7.54, 7.54)); }
    add('concrete', slabAt(-13.4, 14.4, 0, 0.18, -8.2, 8.4));                                           // ฐาน
    // กล่องระแนงสีน้ำตาล ยกลอยเหนือโถงสูงสองชั้น
    add('slat', boxUV(slabAt(BOX.x0, BOX.x1, BOX.y0, BOX.y1, BOX.z0, BOX.z1), 1 / 1.1, 0.2));
    add('slat', boxUV(slabAt(BOX.sx0, BOX.x0, BOX.y0, BOX.y1, 3.2, BOX.z1), 1 / 1.1, 0.2));
    // คิ้วทองใต้กล่อง ขอบทองบนกล่อง และเสาทองตรงรอยต่อกับตัวตึก
    add('gold', slabAt(BOX.x0 - 0.1, BOX.x1 + 0.18, BOX.y0 - 0.45, BOX.y0, BOX.z0 - 0.18, BOX.z1 + 0.18));
    add('gold', slabAt(BOX.sx0 - 0.1, BOX.x0, BOX.y0 - 0.45, BOX.y0, 3.2, BOX.z1 + 0.18));
    add('gold', slabAt(BOX.x0 - 0.05, BOX.x1 + 0.1, BOX.y1, BOX.y1 + 0.16, BOX.z0 - 0.1, BOX.z1 + 0.1));
    add('gold', slabAt(BOX.sx0 - 0.05, BOX.x0, BOX.y1, BOX.y1 + 0.16, 3.2, BOX.z1 + 0.1));
    add('gold', slabAt(BOX.sx0 - 0.55, BOX.sx0, 0, BOX.y1 + 0.16, 7.5, BOX.z1 + 0.12));                 // เสาทองด้านใต้
    add('gold', slabAt(BOX.x1 - 0.95, BOX.x1 + 0.1, 3.6, BOX.y1 + 0.16, BOX.z0 - 0.14, BOX.z0 + 0.4)); add('wall', slabAt(BOX.x0 - 0.02, BOX.x1 - 0.95, BOX.y0 - 0.45, BOX.y1 + 0.16, BOX.z0 - 0.06, BOX.z0 + 0.3));   // ด้านเหนือของส่วนหน้า: ผนังขาว (ไม่ใช่ระแนง) มีเสาทองที่มุมตะวันออกเฉียงเหนือ                 // เสาทองด้านเหนือ
    // ฝ้าลายไม้ใต้กล่อง + ดาวน์ไลท์
    add('wood', slabAt(BOX.x0, BOX.x1 + 0.05, BOX.y0 - 0.5, BOX.y0 - 0.45, BOX.z0 - 0.05, BOX.z1 + 0.05));
    add('wood', slabAt(BOX.sx0, BOX.x0, BOX.y0 - 0.5, BOX.y0 - 0.45, 3.2, BOX.z1 + 0.05));
    for (const z of [-6, -3, 0, 3, 6]) for (const x of [10, 12.2]) add('lamp', new THREE.CircleGeometry(0.13, 16).rotateX(Math.PI / 2).translate(x, BOX.y0 - 0.51, z));
    // เสากลมขาวสูงสองชั้นด้านหน้า 3 ต้น (Street View หน้ากว้าง + รูปถ่ายผู้ใช้ 2569-10-14): ต้นใต้อยู่ที่มุมตะวันออกเฉียงใต้ ต้นเหนือยืนชิดขอบใต้ของระเบียง · ถัดไปทางเหนือเป็นเสาเหลี่ยมขาวใต้ระเบียง ไม่มีเสากลมต้นที่สี่ · ใต้ปีกกล่องด้านใต้ไม่มีเสากลม (เป็นผนังทึบ)
    for (const [x, z] of [[12.9, -4.6], [12.9, 0.6], [12.9, 5.8]]) {
      add('white', cyl(0.36, 0.36, BOX.y0 - 0.68, 28, x, 0.18, z)); add('white', cyl(0.44, 0.46, 0.16, 28, x, 0.18, z));
    }
    // โถงกระจกสูงสองชั้นหลังแนวเสา: กระจกอยู่หลังเสากลมราว 1 ม. · ด้านตะวันออกยาวจากมุมใต้ (z 7.3 เกือบเสมอผนังด้านใต้ของตัวตึก) ถึงขอบระเบียง (z −4.95) มีเสาเหลี่ยมขาวถัดจากเสากลมแต่ละต้น คานขาวคาดระดับชั้น 2 · ประตูอัตโนมัติบานใหญ่อยู่ช่องซ้ายสุดเมื่อมองจากซอย (ช่องใต้) · ด้านใต้เป็นกระจกช่วงสั้นติดมุม (x SG…LOB.x)
    const LOB = { x: 11.8, zs: 7.3, zn: -4.95, top: BOX.y0 - 0.5 }, lobH = LOB.top - 0.18, SG = 9.8;
    add('glass', new THREE.PlaneGeometry(LOB.zs - LOB.zn, lobH).rotateY(Math.PI / 2).translate(LOB.x + 0.03, 0.18 + lobH / 2, (LOB.zs + LOB.zn) / 2));
    add('glass', new THREE.PlaneGeometry(LOB.x - BOX.x0, lobH).rotateY(Math.PI).translate((LOB.x + BOX.x0) / 2, 0.18 + lobH / 2, LOB.zn - 0.03));
    add('glass', new THREE.PlaneGeometry(LOB.x - SG, lobH).translate((LOB.x + SG) / 2, 0.18 + lobH / 2, LOB.zs + 0.03));
    add('white', slabAt(LOB.x, LOB.x + 0.14, 3.3, 3.62, LOB.zn, LOB.zs));                                   // คานขาวระดับชั้น 2
    for (const z of [LOB.zs - 0.2, 1.6, -3.6]) add('white', slabAt(LOB.x - 0.22, LOB.x + 0.3, 0.18, LOB.top, z - 0.28, z + 0.28));   // เสาเหลี่ยมขาวแนวกระจก
    for (const z of [5.0, 2.3, -1.0]) add('dark', slabAt(LOB.x + 0.03, LOB.x + 0.08, 0.18, LOB.top, z - 0.025, z + 0.025));   // รอยต่อแผ่นกระจก
    add('dark', slabAt(10.8 - 0.025, 10.8 + 0.025, 0.18, LOB.top, LOB.zs + 0.03, LOB.zs + 0.08));
    door(LOB.x, 0.18, 3.65, 0, 2.4, 2.6);
    // ใต้ปีกกล่องด้านใต้: ผนังทึบสีขาวสูงสองชั้น ถอยจากหน้ากล่องเล็กน้อย ยาวจากเสาทองถึงกระจกมุมตึก (Street View 2569-10-14 — เดิมเว้าลึกเข้าไปเป็นช่องโล่งมีเสากลม 2 ต้น ซึ่งไม่ตรง ผู้ใช้ทักว่า "แหว่ง")
    add('wall', slabAt(BOX.sx0, SG, 0.18, LOB.top, 3.9, LOB.zs));
    // ลานใต้ชายคามุมตะวันออกเฉียงเหนือ (ที่นั่งกินข้าวของพนักงาน): พื้นไม้ ผนังหลังมีประตูกระจกบานผลักเข้าอาคาร เสาเหลี่ยมขาวที่มุม
    // ลานนั่งกินข้าว = สี่เหลี่ยม ~5 × 5 ม. (ผู้ใช้ประเมิน 2569-10-14 · 4.75 × 4.15 ในพิกัดไฟล์) ใต้ระเบียงชั้น 2 พอดี รวมส่วนที่ยื่นไปทางซอยและเลยผนังเหนือ — ผนังหลังของลานอยู่ที่ x = DIN
    const DIN = 15.4 - 4.75;
    add('deck', slabAt(DIN, 15.3, 0.18, 0.23, -9.0, LOB.zn)); add('wall', slabAt(BOX.x0, DIN, 0.18, 3.4, -7.5, LOB.zn));
    add('dark', slabAt(DIN, DIN + 0.06, 0.18, 2.75, -7.3, -5.2)); add('glass', slabAt(DIN + 0.06, DIN + 0.09, 0.28, 2.65, -7.2, -5.3));
    for (const z of [-6.6, -5.9]) add('dark', slabAt(DIN + 0.06, DIN + 0.11, 0.28, 2.65, z - 0.025, z + 0.025));
    add('dark', slabAt(DIN + 0.06, DIN + 0.11, 2.15, 2.2, -7.2, -5.3));
    for (const z of [-6.37, -6.13]) add('steel', slabAt(DIN + 0.11, DIN + 0.16, 0.95, 1.55, z - 0.02, z + 0.02));   // มือจับประตูบานผลักคู่
    add('white', slabAt(12.0, 13.0, 0, TER.y1, -8.0, -7.1));                                                // เสาเหลี่ยมขาวมุมตะวันออกเฉียงเหนือ สูงจากพื้นทะลุระเบียงขึ้นไปรับกล่องคลุมระเบียง
    // ระเบียงชั้น 2 มุมตะวันออกเฉียงเหนือ (รูปถ่ายผู้ใช้ 2569-10-14 สองรอบ — ของเดิมเป็นแผ่นลอยยื่นไปทางซอย แล้วเป็นกล่องทึบ ซึ่งไม่ตรงทั้งคู่): ขอบระเบียงเป็นผนังคอนกรีตเทาเข้มหนามีร่องคาด ด้านในเป็นพื้นระเบียงเปิด · ใต้ระเบียงเป็นฝ้าไม้และดาวน์ไลท์ คลุมลานนั่งกินข้าวและตู้ตรวจโควิด · ยื่นเลยหน้าตึกไปทางซอย ~1.8 ม. เลยผนังเหนือ ~1.6 ม. และยาวไปทางตะวันตกตามผนังเหนือถึง x 1.5
    partName = "porch"; {
      const CY0 = 3.4, CY1 = 4.7, FL = 3.62, E = 15.4, N = -9.1, W = 1.5, S = LOB.zn, T = 0.22;
      for (const [x0, x1, z0, z1] of [[BOX.x0, E, N, LOB.zn], [W, BOX.x0, N, -7.5]] as const) { add('greyD', slabAt(x0, x1, CY0, FL, z0, z1)); add('wood', slabAt(x0 + 0.12, x1 - 0.12, CY0 - 0.04, CY0, z0 + 0.12, z1 - 0.12)); }
      add('greyD', slabAt(E - T, E, FL, CY1, N, S)); add('greyD', slabAt(W, E, FL, CY1, N, N + T)); add('greyD', slabAt(W, W + T, FL, CY1, N, -7.5)); add('greyD', slabAt(BOX.x1, E, FL, CY1, S - T, S));   // ผนังขอบระเบียง
      add('dark', slabAt(E, E + 0.02, 4.0, 4.04, N - 0.02, S)); add('dark', slabAt(W, E + 0.02, 4.0, 4.04, N - 0.02, N));   // ร่องคาดบนหน้าขอบระเบียง
      for (const [x, z] of [[11.6, -5.9], [13.9, -5.9], [11.6, -8.0], [13.9, -8.0], [10.4, -8.4], [7.4, -8.4], [4.4, -8.4]]) add('lamp', new THREE.CircleGeometry(0.11, 16).rotateX(Math.PI / 2).translate(x, CY0 - 0.045, z));
    } partName = "";
    // ผนังหลังของระเบียง (ชั้น 2 ถอยเข้าไป): ประตูกระจกบานเลื่อน 4 บานจากห้องชั้น 2 ออกมาระเบียง · ด้านตะวันออกปิดด้วยกระจกของโถง
    add('wall', slabAt(TER.x0, TER.x1 + 1.0, TER.y0, TER.y1 + 0.1, TER.z - 0.2, TER.z));
    add('dark', slabAt(7.7, 11.3, TER.y0 + 0.1, TER.y0 + 2.5, TER.z - 0.03, TER.z + 0.05).translate(0, 0, -0.2)); add('glass', slabAt(7.8, 11.2, TER.y0 + 0.18, TER.y0 + 2.42, TER.z - 0.27, TER.z - 0.24));
    for (const x of [8.65, 9.5, 10.35]) add('dark', slabAt(x - 0.03, x + 0.03, TER.y0 + 0.18, TER.y0 + 2.42, TER.z - 0.3, TER.z - 0.24));
    add('wall', slabAt(LOB.x - 0.1, TER.x1 + 1.0, TER.y0, TER.y1 + 0.1, TER.z - 0.2, TER.z + 0.1));
    // กล่องคอนกรีตเทาอ่อนคลุมระเบียง ยื่นจากผนังเหนือที่ระดับชั้น 3 ฝ้าไม้ (เสาเหลี่ยมขาวรับที่ปลายตะวันออก)
    partName = "porch2"; add('greyL', slabAt(5.4, 13.0, TER.y1, TER.y1 + 1.2, -9.0, -7.5)); add('wood', slabAt(5.5, 12.9, TER.y1 - 0.04, TER.y1, -8.9, -7.5)); partName = "";
    // พื้นกระเบื้องแดง-ดำสลับใต้ระเบียงด้านเหนือ ขอบปูนขาวยกขอบ (ตู้ตรวจโควิด 3 ใบที่ตั้งบนพื้นนี้เป็นของวางรอบแคมปัส ลบ/ย้ายได้)
    partName = "northdeck"; for (let i = 0; i < 12; i++) for (let j = 0; j < 2; j++) add((i + j) % 2 ? 'red' : 'dark', slabAt(4.8 + i * 0.6, 5.4 + i * 0.6, 0.18, 0.24, -8.7 + j * 0.6, -8.1 + j * 0.6));
    add('white', slabAt(4.7, 12.1, 0, 0.3, -8.9, -8.7)); partName = "";
    // กระบะต้นไม้สีดำหน้าตึก: ยาวจากช่องกระจกถึงเชิงทางลาด (หน้าประตูอัตโนมัติเปิดโล่ง ไม่มีกระบะ)
    partName = "planters"; add('plant', slabAt(13.9, 14.9, 0, 0.8, -4.9, 1.5)); add('hedge', slabAt(13.98, 14.82, 0.8, 1.5, -4.8, 1.4));
    for (const [z, r, h] of [[-3.6, 1.15, 2.3], [-1.0, 0.8, 1.4]]) { add('hedge', cyl(r, r * 0.55, h * 0.45, 10, 14.4, 1.3, z)); add('hedge', cyl(r * 0.35, r, h * 0.55, 10, 14.4, 1.3 + h * 0.45, z)); }   // ปาล์มและพุ่มไม้ในกระบะ partName = "";
    // ถังน้ำสแตนเลสบนขาตั้งและเครื่องปั๊มสีขาว ปลายทางเดินด้านเหนือ (มุมตะวันตกเฉียงเหนือ)
    partName = "tank"; add('steel', cyl(0.5, 0.5, 1.8, 20, -11.6, 1.5, -8.5)); add('steel', cyl(0.12, 0.5, 0.25, 20, -11.6, 3.3, -8.5));
    for (const [dx, dz] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) add('steel', cyl(0.04, 0.04, 1.5, 6, -11.6 + dx, 0, -8.5 + dz));
    add('white', slabAt(-12.1, -11.1, 0.5, 1.45, -8.95, -8.05)); partName = "";

    // ---------- ด้านใต้ (ผนังขาว หน้าต่างน้อย ไม่เรียงเป็นตาราง)
    const zs = 7.5;
    ribbon(-1.5, F115[1] + 1.7, zs, YAW.S, 5.4, 1.5);                    // ชั้น 2 แถบยาว
    win(-0.6, F115[2] + 1.7, zs, YAW.S, 2.0, 1.4); win(2.4, F115[2] + 1.9, zs, YAW.S, 1.1, 1.0);
    win(-2.6, F115[3] + 1.7, zs, YAW.S, 2.2, 1.4); win(1.0, F115[3] + 1.7, zs, YAW.S, 2.2, 1.4);
    ribbon(-0.8, F115[4] + 1.8, zs, YAW.S, 4.6, 1.2);
    ribbon(-9.2, F115[1] + 1.7, zs, YAW.S, 3.4, 1.3); ribbon(-9.2, F115[3] + 1.7, zs, YAW.S, 3.4, 1.3);
    for (const [x, f] of [[1.4, 1], [-3.9, 3], [1.6, 4]] as const) add('gold', slabAt(x - 0.07, x + 0.07, F115[f] + 0.8, F115[f] + 2.8, zs, zs + 0.5));
    add('dark', slabAt(NICHE.x1 - 0.07, NICHE.x1, 1.25, 1.5, NICHE.z + 0.35, NICHE.z + 0.47));   // เครื่องสแกนนิ้วบนผนังข้างของช่องประตู
    partName = "sidepave"; add('yellow', slabAt(1.4, 4.4, 0.18, 0.2, NICHE.z, zs + 1.6)); partName = "";   // พื้นปูนเหลืองหน้าประตูข้าง
    win(-2.2, 2.3, zs, YAW.S, 2.0, 0.6);                                 // ช่องแสงแคบชั้นล่าง
    // ประตูข้าง (สแกนนิ้ว) อยู่ในช่องเว้าลึก 1 ม. — บานผลัก (ผู้ใช้แก้ 2569-10-14 เดิมวาดเป็นกระจกทั้งช่องเหมือนบานอัตโนมัติ และตอนคนเดินผ่านบานไม่ขยับ):
    // วงกบสีเข้มวาดนิ่ง · ตัวบาน (กรอบสเตนเลสลูกฟักกระจก แผ่นกันเตะ บานพับฝั่งตะวันตก มือจับฝั่งเครื่องสแกนนิ้ว) หมุนเปิดออกเมื่อคนเดินมาถึง — swing() / ท้ายฟังก์ชัน
    { const z = NICHE.z;
      for (const [x0, x1] of [[2.2, 2.27], [3.23, 3.3]]) add('dark', slabAt(x0, x1, 0.18, 2.5, z, z + 0.09));
      add('dark', slabAt(2.2, 3.3, 2.43, 2.5, z, z + 0.09));
      swing(2.27, 0.2, z + 0.03, 0.96, 2.23); }
    add('wallB', slabAt(-12.8, 3.9, 3.45, 3.65, zs, zs + 0.5));          // ชายคาคอนกรีตเหนือชั้นล่าง
    // ระเบียงเล็กชั้น 3 มีราวเหล็กและคอมเพรสเซอร์
    add('concrete', slabAt(1.8, 3.9, F115[2] - 0.1, F115[2], zs, zs + 1.0));
    for (let i = 0; i <= 7; i++) add('steel', cyl(0.02, 0.02, 0.95, 6, 1.85 + i * 0.29, F115[2], zs + 0.96));
    add('steel', slabAt(1.8, 3.9, F115[2] + 0.93, F115[2] + 0.98, zs + 0.93, zs + 0.99));
    add('white', slabAt(2.9, 3.7, F115[2] + 0.05, F115[2] + 0.65, zs + 0.2, zs + 0.5));
    add('white', cyl(0.05, 0.05, R115 - 0.3, 8, -5.2, 0.2, zs + 0.08));  // ท่อน้ำฝน

    // ---------- ด้านเหนือ
    const zn = -7.5;
    // (รูปถ่ายผู้ใช้ 2569-10-14 มองจากนอกรั้วด้านเหนือ) จากมุมตะวันออกไปตะวันตก: ส่วนหน้ามีหน้าต่างสองบานเหนือกล่องคลุมระเบียง · ผนังขาวช่วงกลางมีแถบหน้าต่าง · ครีบทองปลายแหลมสองแผงห้อยจากยอดตึกลงมาถึงเหนือชั้น 2 · ถัดไปเป็นส่วนหลังสีเทาเข้ม หน้าต่างสูงแคบกับช่องแสงเล็ก
    const zbx = BOX.z0 - 0.06, zd = zn - 0.07, DX = 0.9;
    win(10.6, F115[2] + 2.3, zbx, YAW.N, 2.6, 1.6); win(10.8, F115[3] + 1.7, zbx, YAW.N, 2.0, 1.5); win(10.8, F115[4] + 1.7, zbx, YAW.N, 2.0, 1.5);
    ribbon(4.9, F115[1] + 1.7, zn, YAW.N, 2.6, 1.5, 4); win(1.7, F115[1] + 1.7, zn, YAW.N, 1.3, 1.5);
    ribbon(5.4, F115[2] + 1.7, zn, YAW.N, 2.8, 1.4, 4); win(5.6, F115[3] + 1.7, zn, YAW.N, 1.7, 1.4); ribbon(5.4, F115[4] + 1.7, zn, YAW.N, 2.8, 1.4, 4);
    for (const x of [3.15, 1.5]) { add('gold', slabAt(x - 0.55, x + 0.55, F115[2] + 1.6, R115 + 0.5, zn - 0.55, zn)); add('gold', new THREE.CylinderGeometry(0.01, 0.62, 0.9, 4).rotateY(Math.PI / 4).scale(1, 1, 0.62).rotateX(Math.PI).translate(x, F115[2] + 1.15, zn - 0.275)); }
    for (const f of [2, 3]) { add('concrete', slabAt(1.95, 2.7, F115[f] + 1.2, F115[f] + 1.3, zn - 0.5, zn)); add('steel', slabAt(1.95, 2.7, F115[f] + 2.2, F115[f] + 2.25, zn - 0.5, zn - 0.45)); }
    add('grey', slabAt(-13.03, DX, TER.y0 - 0.1, R115 + 0.5, zn - 0.06, zn));
    for (let f = 1; f < 5; f++) { win(-0.2, F115[f] + 1.8, zd, YAW.N, 1.2, 1.9); win(-2.6, F115[f] + 2.4, zd, YAW.N, 1.4, 0.5); if (f !== 3) win(-8.0, F115[f] + 1.8, zd, YAW.N, 2.6, 1.3); }
    label([{ t: 'SEMed', color: '#d1a95f', px: 150, weight: 700 }], 4.6, 1.15, 5.9, R115 - 0.95, zn - 0.03, YAW.N, 'center');

    // ---------- ด้านตะวันตก (หลัง): บันไดหนีไฟเหล็ก ประตูแดง ประตูม้วน หน้าต่างบานเกล็ดแคบ
    const xw = -13;
    for (let f = 1; f < 5; f++) { win(xw, F115[f] + 2.5, -3.4, YAW.W, 2.6, 0.5); win(xw, F115[f] + 2.5, -0.2, YAW.W, 1.2, 0.5); win(xw, F115[f] + 1.7, 1.7, YAW.W, 0.9, 1.5); }
    for (let f = 0; f < 5; f++) add('red', slabAt(xw - 0.06, xw, F115[f] + (f === 0 ? 0.18 : 0), F115[f] + 2.25, 2.6, 3.6));
    for (let f = 0; f < 5; f++) add('wood', slabAt(xw - 0.05, xw, F115[f] + 2.25, Math.min(F115[f] + 3.3, R115), 2.5, 3.9));   // แผงไม้เหนือประตูแดงทุกชั้น
    add('shutter', slabAt(xw - 0.08, xw, 0.18, 3.0, -2.6, 1.4)); for (let y = 0.4; y < 3; y += 0.22) add('band', slabAt(xw - 0.1, xw - 0.08, y, y + 0.04, -2.6, 1.4));
    add('wallB', slabAt(-16.6, xw, 0, 3.1, -7.3, -3.6)); add('roof', slabAt(-16.8, xw, 3.1, 3.3, -7.5, -3.4));    // อาคารชั้นเดียวหลังเล็ก
    // บันไดหนีไฟ: ช่วงบันไดสลับทิศ ชานพักทุกชั้น ราวกันตก เสา 4 ต้น
    const sx0 = -15.7, sx1 = -13.05, za = 3.9, zb = 7.4, mid = (sx0 + sx1) / 2;
    for (const [x, z] of [[sx0, za], [sx0, zb], [sx1 - 0.15, zb], [mid, za]]) add('steel', cyl(0.06, 0.06, F115[4] + 1.1, 8, x, 0, z));
    for (let f = 0; f < 4; f++) {
      const y0 = F115[f] + (f === 0 ? 0.18 : 0), y1 = F115[f + 1], ym = (y0 + y1) / 2;
      add('steel', beam([sx1 - 0.7, y0, za + 0.5], [sx1 - 0.7, ym, zb - 0.6], 0.1, 1.15));              // ช่วงล่าง (ชิดตึก)
      add('steel', slabAt(sx0, sx1, ym - 0.08, ym, zb - 0.9, zb));                                       // ชานพักกลาง
      add('steel', beam([sx0 + 0.65, ym, zb - 0.6], [sx0 + 0.65, y1, za + 0.5], 0.1, 1.15));            // ช่วงบน (ด้านนอก)
      add('steel', slabAt(sx0, sx1, y1 - 0.08, y1, 2.5, za + 0.6));                                      // ชานพักหน้าประตู
      add('steel', beam([sx0, ym + 1, zb], [sx0, y1 + 1, za], 0.05)); add('steel', beam([sx0, y0 + 1, za], [sx0, ym + 1, zb], 0.05));
      add('steel', slabAt(sx0, sx1, ym + 0.95, ym + 1, zb - 0.03, zb + 0.03)); add('steel', slabAt(sx0 - 0.03, sx0 + 0.03, y1 + 0.95, y1 + 1, 2.5, za + 0.6));
    }
    // ดาดฟ้า: ห้องเครื่องบานเกล็ด ถังน้ำ คอมเพรสเซอร์ เสาอากาศ
    add('band', slabAt(-12, -8.4, R115 + 0.5, R115 + 3.2, -1.5, 3.5)); for (let y = R115 + 0.8; y < R115 + 3.1; y += 0.28) add('dark', slabAt(-12.04, -8.36, y, y + 0.06, -1.54, 3.54));
    for (const x of [-2, 0.6]) { add('white', cyl(0.85, 0.85, 1.7, 24, x, R115 + 0.5, -4.2)); add('white', cyl(0.3, 0.86, 0.3, 24, x, R115 + 2.2, -4.2)); }
    for (let i = 0; i < 5; i++) { add('white', slabAt(-6 + i * 1.5, -5.1 + i * 1.5, R115 + 0.6, R115 + 1.25, 6.2, 6.55)); add('dark', new THREE.CircleGeometry(0.22, 16).translate(-5.55 + i * 1.5, R115 + 0.93, 6.56)); }
    add('dark', cyl(0.035, 0.05, 4.4, 8, 5.5, R115 + 0.5, 2)); for (const [h, l] of [[3, 1.4], [3.6, 1], [4.1, 0.7]]) add('dark', beam([5.5 - l / 2, R115 + 0.5 + h, 2], [5.5 + l / 2, R115 + 0.5 + h, 2], 0.04));
  }
  /* ลายบนกล่องระแนง: ใบไม้สีครีมและสีเขียว + ตัวอักษร */
  {
    const H = BOX.y1 - BOX.y0;                                         // 10.7
    const shapeGeo = (draw: (s: THREE.Shape) => void, depth = 0.09) => { const s = new THREE.Shape(); draw(s); return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 24 }); };
    // ด้านตะวันออก: u = ซ้ายไปขวาเมื่อมองจากถนน (ใต้ → เหนือ) · v = ขึ้น · จุดกำเนิดที่มุมล่างซ้ายของกล่อง
    const east = new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(BOX.x1 + 0.005, BOX.y0, BOX.z1);
    add('cream', shapeGeo((s) => { s.moveTo(0.7, 9.1); s.bezierCurveTo(2.6, 9.3, 4.6, 8.0, 6.3, 8.0); s.bezierCurveTo(8.2, 8.0, 8.8, 6.7, 8.8, 5.1); s.bezierCurveTo(8.8, 3.5, 8.9, 2.3, 9.05, 1.05); s.bezierCurveTo(8.4, 2.7, 7.6, 3.35, 6.0, 3.35); s.lineTo(3.0, 3.35); s.bezierCurveTo(1.2, 3.35, 0.7, 4.5, 0.7, 5.7); s.closePath(); }).applyMatrix4(east));
    add('teal', shapeGeo((s) => { s.moveTo(9.55, 3.05); s.bezierCurveTo(9.45, 4.2, 9.5, 5.4, 9.65, 6.4); s.bezierCurveTo(10.9, 6.3, 12.2, 6.9, 13.25, 8.05); s.bezierCurveTo(13.35, 6.8, 13.35, 5.8, 13.25, 4.9); s.bezierCurveTo(12.4, 4.3, 10.8, 4.45, 9.55, 3.05); }, 0.14).applyMatrix4(east));
    label([{ t: 'อาคาร ๒๐ ปี', color: '#ffffff', px: 150, weight: 600 }, { t: 'ศูนย์วิชาการแพทย์อาชีวเวชศาสตร์ไทย', color: '#3152c4', px: 60, weight: 700 }], 6.6, 1.75, BOX.x1 + 0.06, BOX.y0 + H - 1.25, BOX.z1 - 12.2, YAW.E);
    label([{ t: '๑๑๕', color: '#f0cc7c', px: 300, weight: 700 }], 3.0, 1.15, BOX.x1 + 0.06, BOX.y0 + 0.85, BOX.z1 - 8.4, YAW.E, 'center');
    // ด้านใต้ของกล่อง: u = ตะวันตก → ตะวันออก
    const south = new THREE.Matrix4().makeTranslation(BOX.sx0, BOX.y0, BOX.z1 + 0.005);
    const leaf = (cx: number, cy: number, len: number, wid: number, ang: number) => shapeGeo((s) => { s.moveTo(-len / 2, 0); s.quadraticCurveTo(-len * 0.1, wid, len / 2, len * 0.08); s.quadraticCurveTo(len * 0.1, -wid * 0.75, -len / 2, 0); }).rotateZ(ang).translate(cx, cy, 0).applyMatrix4(south);
    add('cream', leaf(2.3, 8.6, 3.0, 1.5, 0.25)); add('cream', leaf(2.9, 4.9, 3.4, 1.5, 1.25));
    add('cream', shapeGeo((s) => { s.moveTo(5.0, 9.9); s.bezierCurveTo(5.4, 7.0, 6.6, 4.4, 9.1, 2.4); s.lineTo(9.1, 9.6); s.bezierCurveTo(7.6, 9.2, 6.2, 9.4, 5.0, 9.9); }).applyMatrix4(south));
    add('teal', leaf(0.75, 7.6, 0.8, 0.45, 0.9)); add('teal', leaf(1.55, 6.1, 1.1, 0.55, 1.1));
  }

  /* ================================================================ อาคาร 111 (ยาวเหนือ–ใต้ ติดซอยด้านตะวันตก) + ส่วนต่อเติมด้านเหนือ */
  cur = "111";
  const M111 = { x0: 28.25, x1: 44.25, z0: -38, z1: -7, h: 7.4 };
  {
    add('wall', slabAt(M111.x0, M111.x1, 0, M111.h, M111.z0, M111.z1));
    add('band', slabAt(M111.x0 - 0.25, M111.x1 + 0.25, M111.h, M111.h + 0.9, M111.z0 - 0.25, M111.z1 + 0.25));           // แผงขอบหลังคาสีเทา
    add('roof', gable(M111.z1 - M111.z0 + 0.4, M111.x1 - M111.x0 + 0.3, 1.5, (M111.x0 + M111.x1) / 2, M111.h + 0.6, (M111.z0 + M111.z1) / 2, false));
    // ผนังหินกาบสีน้ำตาลทองสูงเลยหลังคา ปลายด้านใต้ หันเข้าซอย + เลข ๑๑๑
    add('stone', boxUV(slabAt(M111.x0 - 0.3, M111.x0, 0, 10.4, -15.6, -7.2), 0.22, 0.22));
    label([{ t: '๑๑๑', color: '#e8c56f', px: 300, weight: 700 }], 5.2, 1.8, M111.x0 - 0.33, 8.9, -11.4, YAW.W, 'center');
    // ผนังด้านซอย: หน้าต่างกระจกไม่กี่บาน คอมเพรสเซอร์เรียงบนหิ้ง
    const xw = M111.x0;
    win(xw, 5.4, -30.5, YAW.W, 2.2, 1.5); win(xw, 5.4, -26.2, YAW.W, 2.2, 1.5); win(xw, 5.6, -19.6, YAW.W, 1.6, 0.8); win(xw, 5.6, -17.6, YAW.W, 1.2, 0.8);
    add('wallB', slabAt(xw - 0.85, xw, 3.35, 3.55, -34, -16)); add('wallB', slabAt(xw - 0.1, xw, 6.7, 6.95, M111.z0, -15.6));
    for (const z of [-32.5, -27.8, -25.6, -22.4, -18.2]) { add('white', slabAt(xw - 0.72, xw - 0.32, 3.55, 4.25, z - 0.45, z + 0.45)); add('dark', new THREE.CircleGeometry(0.24, 16).rotateY(-Math.PI / 2).translate(xw - 0.73, 3.9, z)); }
    for (const z of [-29, -23.5]) add('white', cyl(0.07, 0.07, 7, 8, xw - 0.12, 0.1, z));
    // แถบหน้าต่างกรอบทองชั้นบนตรงปลายเหนือ (ติดส่วนต่อเติม) + ชายคาฝ้าไม้
    add('gold', slabAt(xw - 0.35, xw, 4.2, 4.45, -38, -32.8)); add('gold', slabAt(xw - 0.35, xw, 6.15, 6.4, -38, -32.8));
    ribbon(xw - 0.22, 5.3, -35.4, YAW.W, 5.0, 1.55, 5); add('wallB', slabAt(xw - 0.2, xw, 4.45, 6.15, -38, -32.8));
    add('wood', slabAt(xw - 1.1, xw, 6.95, 7.05, -38, -32.5));
    // ด้านอื่น: หน้าต่างชั้นบนห่าง ๆ
    for (const z of [-34, -27, -21, -15]) { win(M111.x1, 5.3, z, YAW.E, 2.0, 1.4); win(M111.x1, 1.9, z, YAW.E, 2.0, 1.4); }
    win(36, 5.3, M111.z1, YAW.S, 2.2, 1.4); win(40, 1.9, M111.z1, YAW.S, 2.2, 1.4);
    // หม้อแปลงบนเสาคู่หน้าตึก และแนวพุ่มไม้สูงตลอดแนวซอย




  }
  /* ส่วนต่อเติม: อาคารขาว 2 ชั้น หลังคาแบนสีขาวยื่นคลุมลานรับส่ง เสาเหลี่ยมขาวสูงสองชั้น ฝ้าไม้มีดาวน์ไลท์ */
  const AX = { x0: 36, x1: 44.5, z0: -53.3, z1: -38.3, h: 7.6, roofY: 8.5, cx0: 27.5 };
  {
    add('wallB', slabAt(AX.x0, AX.x1, 0, AX.h, AX.z0, AX.z1));
    add('roofW', slabAt(AX.cx0, AX.x1 + 0.4, AX.roofY, AX.roofY + 0.55, AX.z0 - 0.5, AX.z1));                       // หลังคาแบนผืนเดียว
    add('white', slabAt(AX.cx0 + 0.05, AX.x1 + 0.35, AX.roofY - 0.5, AX.roofY, AX.z0 - 0.4, AX.z1 - 0.05));
    add('wood', slabAt(AX.cx0 + 1.0, AX.x0 - 0.5, AX.roofY - 0.56, AX.roofY - 0.5, AX.z0 + 0.7, AX.z1 - 1.3));     // ฝ้าลายไม้
    for (const x of [29.2, 32.2]) for (const z of [-51.3, -46.3, -41.3]) add('lamp', new THREE.PlaneGeometry(0.3, 0.3).rotateX(Math.PI / 2).translate(x, AX.roofY - 0.57, z));
    // เสาเหลี่ยมขาวของหลังคาคลุมลาน: ต้นเหนือใกล้มุมหลังคา · ต้นใต้ยืนถัดจากป้อมยามเข้ามา หน้าผนังเหนือของ 111 (รูปถ่ายผู้ใช้ 2569-10-15)
    const COLS: [number, number][] = [[AX.cx0 + 0.52, AX.z0 + 0.1], [29.1, -39.7]];
    for (const [x, z] of COLS) add('white', slabAt(x - 0.22, x + 0.22, 0, AX.roofY - 0.5, z - 0.22, z + 0.22));
    add('wallB', slabAt(AX.x0 - 0.5, AX.x0, 0, AX.roofY - 0.5, AX.z0, AX.z0 + 0.5));                                 // ครีบผนังมุมเหนือ
    add('band', slabAt(AX.x0 - 0.06, AX.x0, 3.55, 3.75, AX.z0, AX.z1));
    // ชั้นล่าง: ประตูกระจกบานเลื่อน + กระจกห้องรอ · ชั้นบน: หน้าต่างสามชุด
    const xw = AX.x0;
    ribbon(xw, 1.55, -52.5, YAW.W, 0.8, 2.7, 1); ribbon(xw, 1.55, -49.9, YAW.W, 0.8, 2.7, 1); door(xw, 0.32, -51.2, Math.PI, 1.8);   // ประตูบานเลื่อนอัตโนมัติ (รูปผู้ใช้ 2569-10-14) + กระจกข้าง
    ribbon(xw, 1.75, -46, YAW.W, 5.6, 2.2, 3);
    ribbon(xw, 5.75, -51.3, YAW.W, 3.2, 2.0, 2); ribbon(xw, 5.75, -46.2, YAW.W, 5.4, 2.0, 3); ribbon(xw, 5.75, -41, YAW.W, 3.0, 2.0, 2);
    for (const z of [-49.25, -43]) add('band', slabAt(xw - 0.05, xw, 0, AX.h, z - 0.12, z + 0.12));                 // แนวเสาบนผนัง
    // รอยต่อกับตัวเดิม (ผนังปลายเหนือของ 111 ที่หันเข้าลาน): ชั้นบนเป็นกระจกมีครีบทองแนวตั้ง · กันสาดกล่องทองยื่น · ชั้นล่างประตูกระจกบานใหญ่
    const jz = M111.z0;
    // ผนังเหนือของ 111 (รูปถ่ายผู้ใช้ 2569-10-15 สามรูป) จากมุมตะวันตกไปตะวันออก: มุขหน้าต่างกรอบทองที่มุม (ชั้นบน) กับช่องแสงยาวกรอบทอง (ชั้นล่าง) → เสาทองกรุไม้ → ประตูกระจกบานเลื่อน 4 บานในกรอบทอง มีเลข ๑๑๑ → ประตูห้องอุบัติเหตุ-ฉุกเฉิน (บานเลื่อนกรอบขาว ป้ายแดง) ชิดส่วนต่อเติม · เหนือประตูเป็นกันสาดกล่องทอง ฝ้าไม้ ดาวน์ไลท์ · ชั้นบนเหนือกันสาดมีหน้าต่างแคบสูงกรอบทอง 4 บาน · แถบไม้สีน้ำตาลใต้ขอบหลังคา
    const gframe = (x0: number, x1: number, y0: number, y1: number, t = 0.13, out = 0.1) => { add('gold', slabAt(x0 - t, x1 + t, y1, y1 + t, jz - out, jz)); add('gold', slabAt(x0 - t, x1 + t, y0 - t, y0, jz - out, jz)); add('gold', slabAt(x0 - t, x0, y0, y1, jz - out, jz)); add('gold', slabAt(x1, x1 + t, y0, y1, jz - out, jz)); };
    for (const x of [31.3, 32.35, 33.4, 34.45]) { gframe(x - 0.32, x + 0.32, 4.4, 6.5); win(x, 5.45, jz, YAW.N, 0.64, 2.1); }
    add('gold', slabAt(M111.x0 - 0.35, 30.15, 4.2, 4.45, jz - 0.35, jz)); add('gold', slabAt(M111.x0 - 0.35, 30.15, 6.15, 6.4, jz - 0.35, jz)); add('gold', slabAt(30.0, 30.15, 4.45, 6.15, jz - 0.35, jz));
    add('wallB', slabAt(M111.x0 - 0.2, 30.0, 4.45, 6.15, jz - 0.2, jz)); win(29.15, 5.3, jz - 0.2, YAW.N, 1.5, 1.55);
    add('wood', slabAt(M111.x0 - 0.3, AX.x0, 6.5, 6.95, jz - 0.06, jz));
    add('gold', slabAt(28.55, 30.35, 2.9, 3.05, jz - 0.3, jz)); add('gold', slabAt(28.55, 30.35, 2.2, 2.32, jz - 0.3, jz)); ribbon(29.45, 2.61, jz, YAW.N, 1.6, 0.52, 2);
    for (const x of [28.55, 28.8]) add('net', cyl(0.07, 0.07, 0.5, 10, x, 0.85, jz - 0.1));                         // ถังดับเพลิงเขียว 2 ถังบนผนัง
    const CN = { x0: 30.4, x1: AX.x0, d: 2.6 };
    add('gold', slabAt(CN.x0, CN.x1, 3.45, 4.05, jz - CN.d, jz)); add('wood', slabAt(CN.x0 + 0.1, CN.x1, 3.4, 3.45, jz - CN.d + 0.1, jz));
    for (const x of [31.6, 34.4]) for (const dz of [0.8, 1.9]) add('lamp', new THREE.PlaneGeometry(0.22, 0.14).rotateX(Math.PI / 2).translate(x, 3.39, jz - dz));
    add('gold', slabAt(CN.x0, CN.x0 + 0.3, 0, 3.45, jz - 0.55, jz)); add('wood', slabAt(CN.x0 - 0.02, CN.x0, 0, 3.45, jz - 0.5, jz));   // เสาทองปลายกันสาด ด้านข้างกรุไม้
    add('gold', slabAt(30.95, 31.1, 0.32, 3.15, jz - 0.12, jz)); add('gold', slabAt(34.1, 34.25, 0.32, 3.15, jz - 0.12, jz)); add('gold', slabAt(30.95, 34.25, 2.85, 3.15, jz - 0.12, jz));
    ribbon(31.475, 1.57, jz, YAW.N, 0.75, 2.5, 1); ribbon(33.725, 1.57, jz, YAW.N, 0.75, 2.5, 1); door(32.6, 0.32, jz, Math.PI / 2, 1.5, 2.5);
    label([{ t: '๑๑๑', color: '#3a3020', px: 260, weight: 700 }], 0.9, 0.26, 32.6, 3.0, jz - 0.14, YAW.N, 'center');
    door(35.25, 0.32, jz, Math.PI / 2, 1.1, 2.3); add('red', slabAt(34.75, 35.75, 2.75, 2.95, jz - 0.05, jz));        // ห้องอุบัติเหตุ-ฉุกเฉิน
    partName = "entryplat"; {   // พื้นยกระดับกระเบื้องขาวหน้าประตู 111 และห้องฉุกเฉิน ขอบเทปเหลือง-ดำ ราวสแตนเลสด้านตะวันตก
      const px0 = CN.x0 + 0.3, px1 = AX.x0, pz0 = jz - CN.d;
      add('white', slabAt(px0, px1, 0, 0.32, pz0, jz));
      for (let i = 0, x = px0; x < 33.3 - 0.01; i++, x += 0.3) add(i % 2 ? 'dark' : 'yellow', slabAt(x, Math.min(x + 0.3, 33.3), 0.32, 0.335, pz0, pz0 + 0.14));
      for (const y of [1.2, 0.8]) add('steel', slabAt(px0 + 0.05, px0 + 0.1, y, y + 0.045, pz0 + 0.1, jz - 0.7));
      for (const z of [pz0 + 0.12, jz - 0.72]) add('steel', slabAt(px0 + 0.06, px0 + 0.09, 0.32, 1.25, z - 0.025, z + 0.025));
    } partName = "";
    add('wood', slabAt(M111.x0 - 1.1, AX.x0, 6.95, 7.05, jz - 1.1, jz));                                           // ชายคาฝ้าไม้ต่อเนื่องมาด้านเหนือ
    add('gold', slabAt(M111.x0 - 0.35, M111.x0, 4.2, 6.4, jz - 0.12, jz + 0.12)); add('gold', slabAt(M111.x0 - 0.35, M111.x0, 4.2, 6.4, -32.92, -32.68));   // กรอบทองของมุขหน้าต่างมุมตึก                                         // แผงทองตรงรอยต่อกับตัวเดิม
    // ด้านเหนือ (รูปถ่ายจากผู้ใช้ 2569-10-13): ชานบันไดเหล็กชิดตัวอาคาร ใต้หลังคาแบนที่เตี้ยกว่าหลังคาคลุมลาน เสาเหล็กเทา · บันไดขึ้นสองช่วงจากฝั่งซอยไปชานพักชั้น 2 ฝั่งกำแพง · ใต้ชานพักมีตู้ 2 ตู้
    const N = AX.z0, sz = N - 2.2;
    add('white', slabAt(AX.x0 - 0.3, AX.x1 + 0.4, 0, 0.36, N - 3.0, N)); add('roofW', slabAt(AX.x0 - 0.4, AX.x1 + 0.6, 7.0, 7.3, N - 3.5, N - 0.5)); add('white', slabAt(AX.x0 - 0.35, AX.x1 + 0.55, 6.7, 7.0, N - 3.45, N - 0.5));
    for (const x of [AX.x0 + 0.3, 40.0, 42.9, AX.x1 + 0.2]) add('steel', slabAt(x - 0.09, x + 0.09, 0.3, 6.7, N - 2.94, N - 2.76));
    for (const [xa, ya, xb, yb] of [[36.6, 0.3, 39.4, 1.95], [40.4, 1.95, 43.0, 3.6]] as const) {
      add('steel', beam([xa, ya, sz], [xb, yb, sz], 0.12, 1.1));
      for (const dz of [-0.55, 0.55]) { add('steel', beam([xa, ya + 1.0, sz + dz], [xb, yb + 1.0, sz + dz], 0.05)); for (const t of [0, 0.5, 1]) add('steel', cyl(0.03, 0.03, 1.0, 6, xa + (xb - xa) * t, ya + (yb - ya) * t, sz + dz)); }
    }
    add('steel', slabAt(39.4, 40.4, 1.87, 1.95, sz - 0.6, sz + 0.6)); add('steel', slabAt(43.0, AX.x1 + 0.4, 3.5, 3.62, N - 3.0, N));
    add('steel', slabAt(43.0, AX.x1 + 0.4, 4.57, 4.62, N - 3.0, N - 2.95)); add('steel', slabAt(AX.x1 + 0.35, AX.x1 + 0.4, 4.57, 4.62, N - 3.0, N)); for (const x of [43.0, 43.9, AX.x1 + 0.37]) add('steel', cyl(0.03, 0.03, 1.0, 6, x, 3.62, N - 2.97));
    add('dark', slabAt(43.3, 44.3, 3.62, 5.7, N - 0.05, N)); add('white', slabAt(41.2, 42.2, 0.3, 2.3, N - 1.5, N - 0.6)); add('timber', slabAt(42.5, 43.3, 0.3, 2.0, N - 1.5, N - 0.7));
    // ราวสเตนเลสหน้าทางเข้า ลานคอนกรีตพิมพ์ลาย ป้ายหิน ป้อมโค้งขาวคาดทอง
    // ชานกระเบื้องขาวหน้าผนังส่วนต่อเติม (เก้าอี้นั่งรอ ราวสแตนเลสด้านหน้า) และทางลาดผิวกรวดล้างมีราวสองข้าง ขึ้นจากลานไปพื้นยกระดับหน้าประตู 111
    const RP = { x0: 33.3, x1: 34.6, z0: -44.6, z1: jz - 2.6 };
    add('white', slabAt(RP.x1, AX.x0, 0, 0.32, -52.9, RP.z1));
    add('tan', beam([(RP.x0 + RP.x1) / 2, 0.2, RP.z0], [(RP.x0 + RP.x1) / 2, 0.3, RP.z1], 0.06, RP.x1 - RP.x0));
    for (const x of [RP.x0 + 0.04, RP.x1 - 0.04]) { for (const y of [0.85, 1.25]) add('steel', slabAt(x - 0.025, x + 0.025, y, y + 0.045, RP.z0, RP.z1)); for (const z of [RP.z0 + 0.05, (RP.z0 + RP.z1) / 2, RP.z1 - 0.05]) add('steel', cyl(0.03, 0.03, 1.05, 6, x, 0.22, z)); }
    for (const y of [0.85, 1.25]) add('steel', slabAt(RP.x1 - 0.03, RP.x1 + 0.03, y, y + 0.05, -49.2, RP.z0)); for (const z of [-49.2, -47.6, -46.1, RP.z0]) add('steel', cyl(0.03, 0.03, 1.0, 6, RP.x1, 0.3, z));   // ราวหน้าเก้าอี้นั่งรอ (หน้าประตูอัตโนมัติเปิดโล่ง)
    for (let z = -48.6; z < -44.2; z += 0.62) { add('dark', slabAt(35.25, 35.7, 0.75, 0.82, z, z + 0.46)); add('dark', slabAt(35.66, 35.72, 0.82, 1.25, z, z + 0.46)); for (const dz of [0.03, 0.43]) add('steel', slabAt(35.27, 35.3, 0.32, 0.75, z + dz - 0.015, z + dz + 0.015)); }   // เก้าอี้นั่งรอเรียงหน้ากระจก
    add('stamp', boxUV(slabAt(25.8, 29.9, 0, 0.07, AX.z0 - 0.4, AX.z1 - 0.4), 1, 1)); add('tan', slabAt(29.9, AX.x0, 0, 0.2, AX.z0 - 0.4, AX.z1 - 0.4));   // ลานพิมพ์ลายจากซอยลึกเข้ามา ~4 ม. แล้วเป็นพื้นกรวดล้างยกขอบ
    // พื้นด้านเหนือไล่ระดับ (รูปถ่ายจากผู้ใช้ 2569-10-13): ลานกรวด 0 → ลานคอนกรีตมุมตะวันตกเฉียงเหนือ (ที่จอดมอเตอร์ไซค์) +0.06 → พื้นสีน้ำตาลทองยกขอบ +0.2 ยื่นเลยชานบันไดออกมา 2.2 ม. → ชานบันไดกระเบื้องขาว +0.36
    add('tan', slabAt(29.4, AX.x1 + 0.4, 0, 0.2, AX.z0 - 5.2, AX.z0 - 0.4)); add('pad', slabAt(26.9, 29.4, 0, 0.06, AX.z0 - 5.2, AX.z0 - 0.4)); add('pad', slabAt(26.9, 36.5, 0, 0.06, AX.z0 - 9.8, AX.z0 - 5.2));
    for (const [x, z] of COLS) add('white', slabAt(x - 0.45, x + 0.45, 0, 1.0, z - 0.45, z + 0.45));   // ฐานเสาของหลังคาคลุมลาน
    // ริมซอยหน้าลานคอนกรีต: กำแพงบล็อกเตี้ย ต่อด้วยรั้วตาข่ายโครงเหล็ก (ประตูรั้วของลานกรวด)
    partName = "fence"; add('block', slabAt(26.55, 26.8, 0, 1.7, AX.z0 - 6.2, AX.z0 - 3.2)); add('block', slabAt(26.5, 26.85, 0, 1.85, AX.z0 - 3.2, AX.z0 - 2.85));
    for (let z = AX.z0 - 6.2; z > AX.z0 - 22.3; z -= 3.2) { add('steel', slabAt(26.62, 26.72, 0, 2.2, z - 0.05, z + 0.05)); add('mesh', slabAt(26.65, 26.69, 0.15, 2.1, z - 3.15, z - 0.05)); for (const y of [0.1, 2.12]) add('steel', slabAt(26.63, 26.71, y, y + 0.08, z - 3.2, z)); } partName = "";
    // ป้ายหินรูปตัว L กับบ่อน้ำพุ ริมทางเข้าลานด้านเหนือ (รูปถ่ายผู้ใช้ 2569-10-15 — ของเดิมเป็นแผ่นหินแผ่นเดียวหันเข้าซอย ไม่มีบ่อ): ปีกยาวขนานขอบลานหันทิศใต้ · ปีกสั้นหันทิศตะวันตกติดแผ่นป้ายสแตนเลส · บ่อขอบปูนขาวกรุโมเสกเขียวอยู่ในมุม มีหัวน้ำพุ 2 หัว
    partName = "sign"; {
      const fx0 = 26.1, fx1 = 29.5, fz0 = -56.3, fz1 = -53.9;
      add('stone', boxUV(slabAt(fx0, fx1, 0, 2.3, fz0, fz0 + 0.25), 0.3, 0.3)); add('stone', boxUV(slabAt(fx1 - 0.25, fx1, 0, 2.3, fz0, fz1 + 0.3), 0.3, 0.3));
      add('white', slabAt(fx1 - 0.28, fx1 + 0.03, 0, 2.36, fz1 + 0.3, fz1 + 0.42)); add('white', slabAt(fx0 - 0.03, fx1 + 0.03, 2.3, 2.36, fz0 - 0.03, fz0 + 0.28));
      add('white', slabAt(fx0, fx1 - 0.25, 0, 0.55, fz1 - 0.2, fz1)); add('white', slabAt(fx0, fx0 + 0.2, 0, 0.55, fz0 + 0.25, fz1 - 0.2));
      add('mosaic', slabAt(fx0 + 0.2, fx1 - 0.25, 0, 0.1, fz0 + 0.25, fz1 - 0.2)); add('mosaic', slabAt(fx0 + 0.2, fx1 - 0.25, 0.1, 0.62, fz0 + 0.25, fz0 + 0.28)); add('mosaic', slabAt(fx1 - 0.28, fx1 - 0.25, 0.1, 0.62, fz0 + 0.25, fz1 - 0.2));
      for (const [x, z] of [[27.0, -54.7], [28.3, -55.3]]) { add('blue', cyl(0.04, 0.04, 0.4, 8, x, 0.1, z)); add('dark', cyl(0.06, 0.05, 0.16, 8, x, 0.5, z)); }
      add('plate', slabAt(fx1 - 0.3, fx1 - 0.25, 0.8, 2.05, fz0 + 0.5, fz1 + 0.15));
      label([{ t: 'อาชีวเวชศาสตร์ไทย', color: '#58b04a', px: 120, weight: 700 }, { t: 'Thai Occupational Medicine', color: '#58b04a', px: 70, weight: 600 }, { t: 'by SEMed', color: '#e3bd6f', px: 110, weight: 700 }], 2.1, 1.05, fx1 - 0.32, 1.42, (fz0 + 0.5 + fz1 + 0.15) / 2, YAW.W, 'center');
    } partName = "";
    // ป้อมยามของ 111 (รูปถ่ายจากผู้ใช้ 2569-10-13): ตู้ยาวขนานซอย ปลายใต้โค้งมน ตั้งบนฐานปูนขาว อยู่ถัดจากเสาใต้ของหลังคาคลุมลาน หน้ามุขหน้าต่างของตัวเดิม · หน้าต่างบานเลื่อนหันเข้าซอย แถบทองแนวตั้งและคาดทองใต้หลังคาช่วงโค้ง ป้ายชื่อบริษัทบนขอบหลังคา
    // (รูปถ่ายผู้ใช้ 2569-10-15 สี่รูป — แก้ตำแหน่งและทิศจากรอบก่อน): ป้อมอยู่ **ทางเหนือของมุมตึก 111** บนลานพิมพ์ลาย ไม่ได้อยู่ข้างผนังฝั่งซอย · หน้าต่างบานเลื่อน ตู้แดง และป้ายชื่อบริษัทหัน **ทิศเหนือ** (เข้าทางเข้าลาน) · ด้านตะวันตกโค้งมนคาดทอง · ด้านตะวันออกมีประตูกรอบทองและกระจกเห็นหิ้งพระ · ระหว่างป้อมกับผนังเหนือของ 111 เป็นช่องทางเดินไปทางเดินข้างตึก มีชายคาครีมคลุม อ่างล้างมือ
    partName = "booth"; {
      const bx0 = 27.2, bx1 = 28.5, bz0 = -41.4, bz1 = -39.0, r = (bz1 - bz0) / 2, cz = (bz0 + bz1) / 2;
      add('white', slabAt(bx0, bx1 + 0.12, 0, 0.3, bz0 - 0.12, bz1 + 0.12)); add('white', cyl(r + 0.12, r + 0.12, 0.3, 28, bx0, 0, cz));
      add('white', slabAt(bx0, bx1, 0.3, 2.6, bz0, bz1)); add('white', cyl(r, r, 2.3, 28, bx0, 0.3, cz));
      add('gold', cyl(r + 0.015, r + 0.015, 0.3, 28, bx0, 2.15, cz)); add('gold', slabAt(bx0, bx1 + 0.015, 2.15, 2.45, bz1, bz1 + 0.015));
      add('white', slabAt(bx0, bx1 + 0.08, 2.6, 2.72, bz0 - 0.08, bz1 + 0.08)); add('white', cyl(r + 0.08, r + 0.08, 0.12, 28, bx0, 2.6, cz));
      for (const x of [bx0 - 0.25, bx1 - 0.08]) add('gold', slabAt(x - 0.07, x + 0.07, 0.3, 2.3, bz0 - 0.02, bz0));
      win(bx0 + 0.55, 1.65, bz0, YAW.N, 1.1, 1.15);
      label([{ t: 'บริษัท ศูนย์วิจัยทางการแพทย์อาชีวเวชศาสตร์ไทย จำกัด   เลขที่ ๑๑๑', color: '#2b3f9e', px: 90, weight: 600 }], 2.2, 0.2, bx0 + 0.2, 2.47, bz0 - 0.02, YAW.N, 'center');
      add('red', slabAt(bx1 - 0.02, bx1 + 0.12, 1.4, 1.72, bz0 - 0.06, bz0 + 0.2));
      add('sign', slabAt(bx0 - 0.75, bx0 - 0.35, 0.5, 0.75, bz0 + 0.02, bz0 + 0.08)); add('white', slabAt(bx0 - 0.75, bx0 - 0.35, 0.75, 2.0, bz0 + 0.03, bz0 + 0.08));
      add('gold', slabAt(bx1, bx1 + 0.05, 0.3, 2.35, bz0 + 0.1, bz0 + 1.0)); add('glass', slabAt(bx1 + 0.05, bx1 + 0.07, 0.4, 2.25, bz0 + 0.2, bz0 + 0.9));
      add('gold', slabAt(bx1, bx1 + 0.04, 1.15, 2.3, bz0 + 1.1, bz1 - 0.1)); add('glass', slabAt(bx1 + 0.04, bx1 + 0.06, 1.25, 2.2, bz0 + 1.2, bz1 - 0.2));
      add('cream', slabAt(bx0 - 0.4, bx1 + 0.5, 2.42, 2.6, bz1, M111.z0));                                              // ชายคาคลุมช่องทางเดินหลังป้อม
      add('white', cyl(0.06, 0.1, 0.75, 10, 27.4, 0.1, -38.3)); add('white', cyl(0.24, 0.16, 0.16, 14, 27.4, 0.85, -38.3));   // อ่างล้างมือ
    } partName = "";
  }

  /* ================================================================ อาคาร 123 — ตามรูปถ่ายผู้ใช้ 2569-10-14 (หน้าบ้านจากซอย 40 · ลานใต้กันสาด · ชานหน้าสำนักงาน · โรงจอด · ซอกทางเดินด้านเหนือ)
   ลำดับจากซอย (ตะวันตก → ตะวันออก): กำแพงปูนเสาเทา ประตูกลาง → ทางรถใต้กันสาดผ้าใบโค้งสีเขียว → สำนักงานชั้นเดียวสีเทาบนชานยก (ศูนย์วิจัยทางการแพทย์อาชีวเวชศาสตร์ไทย)
   ทางใต้ของสำนักงาน = โรงจอดโครงเหล็กดำหลังคาขาว (เก็บเก้าอี้ กล่อง) ยาวไปถึงเฉลียงลูกกรงของตัวบ้าน · ตัวบ้านสองชั้นหลังคากระเบื้องจั่วไทยอยู่หลังสำนักงาน · ศาลาหลังคากระเบื้องมุมใต้ริมกำแพง
   เขียนเป็นพิกัดแคมปัส (เมตรจริง) แล้วแปลงเป็นพิกัดไฟล์ด้วย X()/Y() เพราะ fit("123") ยืดแกน x ×19/13.5 รอบ x = −15.75 และยืดความสูง ×1.1 (กลุ่มเลื่อน x +12.25 ตาม CAMPUS_POS)
   ขนาดชิ้นที่ไม่ได้วัดกะจากรูป — ของที่ขยับได้ (รถกอล์ฟ โต๊ะหินพร้อมร่ม กองเก้าอี้ กล่องโฟม) เป็นของวางรอบแคมปัส ไม่ได้วาดที่นี่ */
  cur = "123";
  {
    const SX = 19 / 13.5, X = (c: number) => -15.75 + (c + 3.5) / SX, Y = (h: number) => h / 1.1;
    const S = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => slabAt(X(x0), X(x1), Y(y0), Y(y1), z0, z1);
    const FX = -17.4;                                                                                  // แนวกำแพงริมซอย (ด้านในกำแพง)
    // ── ตัวบ้านสองชั้นหลังสำนักงาน: ผนังขาว หลังคากระเบื้องสีน้ำตาลจั่วหันหน้าไปซอย ปลายสันมีช่อฟ้า
    {
      const hx0 = -5.5, hx1 = 2.0, top = 6.2;
      add('wallB', S(hx0, hx1, 0, top, 41.2, 51.6));
      add('tile', S(hx0 - 1.0, hx1 + 0.6, top - 0.15, top + 0.12, 40.3, 52.5));                       // ชายคากว้าง
      add('tile', gable((hx1 - hx0 + 1.6) / SX, 12.4, Y(2.7), X((hx0 + hx1) / 2), Y(top + 0.135), 46.4, true));   // ฐานจั่วสูงกว่าผิวชายคา 1.5 ซม. — ระนาบเดียวกันแล้วกระพริบ
      add('wallB', gable(0.1, 9.6, Y(2.0), X(hx0) - 0.02, Y(top + 0.135), 46.4, true));                // หน้าจั่วสีขาว
      add('wood', slabAt(X(hx0 - 1.0) - 0.04, X(hx0 - 1.0), Y(top + 0.1), Y(top + 2.9), 46.36, 46.44));  // ช่อฟ้าปลายสัน
      win(X(hx0), Y(4.3), 43.6, YAW.W, 0.9, Y(1.5)); win(X(hx0), Y(4.3), 46.4, YAW.W, 0.9, Y(1.5)); win(X(hx0), Y(4.3), 49.2, YAW.W, 0.9, Y(1.5));
      add('tile', S(hx0 - 1.2, hx0, 3.3, 3.45, 41.2, 51.6));                                         // กันสาดชั้นล่าง
      // เรือนชั้นสองด้านใต้มีระเบียงลูกกรง (เห็นทางขวาของกันสาดในรูปหน้าบ้าน)
      add('wallB', S(-4.5, 2.0, 0, 5.9, 51.8, 57.6)); add('tile', S(-5.6, 2.6, 5.85, 6.0, 52.55, 58.0));   // ผนังต่ำกว่าผิวชายคา และชายคาเริ่มต่อจากชายคาหลัก — ผิวทับระนาบเดียวกันเคยกระพริบ
      add('tile', gable(8.2 / SX, 6.6, Y(2.2), X(-1.25), Y(6.015), 54.7, true)); add('wallB', gable(0.1, 5.2, Y(1.6), X(-5.6) - 0.02, Y(6.015), 54.7, true));
      add('wood', slabAt(X(-5.6) - 0.04, X(-5.6), Y(6.0), Y(8.3), 54.66, 54.74));
      add('wallB', S(-5.8, -4.5, 3.1, 3.25, 52.2, 57.2));                                            // พื้นระเบียงชั้นสอง
      for (let z = 52.3; z <= 57.15; z += 0.32) add('wood', S(-5.75, -5.7, 3.25, 4.15, z, z + 0.05)); add('wood', S(-5.8, -5.65, 4.1, 4.2, 52.2, 57.2));
      add('dark', S(-4.52, -4.5, 3.3, 5.4, 53.6, 55.8)); add('glass', S(-4.54, -4.52, 3.4, 5.3, 53.7, 55.7));   // ประตูออกระเบียง
      // เฉลียงลูกกรงปูนขาวของตัวบ้าน (ปลายโรงจอด)
      partName = "porchrail"; for (let z = 52.2; z <= 57.4; z += 0.28) add('white', S(-6.2, -6.0, 0.1, 0.95, z, z + 0.12)); add('white', S(-6.3, -5.9, 0.95, 1.08, 52.1, 57.5)); add('white', S(-6.3, -5.9, 0, 0.12, 52.1, 57.5)); partName = "";
    }
    // ── สำนักงานชั้นเดียวหน้าบ้าน: ผนังเทา ชานยก 1 ม. ปูหิน ราวเหล็กน้ำตาล ประตูกระจกบานคู่ ป้ายบริษัท หลังคาแบนยื่นโครงดำแผ่นขาว
    partName = "office"; {
      const ox0 = -10.8, ox1 = -6.0, oz0 = 41.4, oz1 = 48.0, oh = 3.5;
      add('greyL', S(ox0, ox1, 0, oh, oz0, oz1));
      add('greyL', S(-12.5, ox0, 0, 1.0, 42.2, 47.4));                                                // ฐานชานยก
      add('tan', S(-12.5, ox0, 1.0, 1.04, 42.2, 47.4));                                              // ผิวหินบนชาน
      for (const [z0, z1] of [[43.0, 44.0], [44.05, 45.05]]) add('gate', S(-12.53, -12.5, 0.15, 0.85, z0, z1));   // แผ่นเหล็กลายกันลื่นปิดหน้าชาน
      add('dark', S(-12.53, -12.5, 0.2, 0.5, 42.5, 42.95));                                           // รูที่ผนังฐาน
      // ราวเหล็กสีน้ำตาลหน้าชาน (สองช่วง เว้นกลาง)
      for (const [z0, z1] of [[42.2, 44.4], [45.9, 47.4]]) {
        add('gate', S(-12.5, -12.42, 1.95, 2.02, z0, z1)); add('gate', S(-12.5, -12.42, 1.5, 1.55, z0, z1));
        for (let z = z0; z <= z1 + 0.01; z += (z1 - z0) / 3) add('gate', S(-12.5, -12.42, 1.04, 2.02, z - 0.03, z + 0.03));
      }
      // บันไดหินลงทางใต้ (ไปทางโรงจอด) ราวมือจับน้ำตาล
      for (let i = 0; i < 5; i++) add('tan', S(-12.3, -11.0, 0, 1.0 - i * 0.2, 47.4 + i * 0.3, 47.7 + i * 0.3));
      add('gate', beam([X(-12.3), Y(1.95), 47.45], [X(-12.3), Y(0.9), 48.9], 0.05));
      // หน้าสำนักงาน: ประตูกระจกบานคู่กรอบอะลูมิเนียม ป้ายขาว แอร์ ไฟสปอตไลต์
      add('white', S(ox0 - 0.03, ox0, 1.0, 3.0, 44.5, 46.0)); add('glass', S(ox0 - 0.05, ox0 - 0.03, 1.08, 2.92, 44.58, 45.92)); add('white', S(ox0 - 0.06, ox0 - 0.03, 1.08, 2.92, 45.23, 45.27));
      add('white', S(ox0 - 0.04, ox0, 1.9, 2.95, 42.6, 44.3));
      add('white', S(ox0 - 0.35, ox0, 2.9, 3.45, 41.6, 42.4));
      for (const z of [43.2, 46.8]) win(X(ox0), Y(2.0), z + (z > 45 ? 0.6 : -0.6), YAW.W, 0.7, Y(1.0));
      // หลังคาแบนยื่นหน้าชาน: โครงเหล็กดำ แผ่นฝ้าขาว
      add('white', S(-12.6, ox1, oh - 0.12, oh - 0.04, oz0, oz1)); for (let z = oz0; z <= oz1 + 0.01; z += 1.65) add('dark', S(-12.6, ox1, oh - 0.26, oh - 0.125, z - 0.05, z + 0.05));   // คานอยู่ใต้แผ่นทั้งหมด (ผิวบนเท่ากันเคยกระพริบ)
      add('dark', S(-12.65, -12.55, oh - 0.25, oh, oz0, oz1));
      add('steel', S(-12.0, -11.75, oh - 0.45, oh - 0.25, 44.6, 45.4));
      // หน้าต่างเหล็กดัดด้านใต้ (ใต้โรงจอด)
      for (const x of [-10.0, -8.6, -7.2]) { add('white', S(x - 0.45, x + 0.45, 1.4, 2.7, oz1, oz1 + 0.04)); add('glass', S(x - 0.38, x + 0.38, 1.47, 2.63, oz1 + 0.04, oz1 + 0.05)); for (let k = -2; k <= 2; k++) add('white', S(x + k * 0.15 - 0.015, x + k * 0.15 + 0.015, 1.47, 2.63, oz1 + 0.05, oz1 + 0.07)); }
      // ซอกทางเดินด้านเหนือ: หน้าต่างบานเลื่อน ทางเดินบล็อกปูหญ้า
      win(X(-9.0), Y(2.0), oz0, YAW.N, 1.0, Y(1.2)); add('concrete', S(ox0, ox1, 0, 0.04, oz0 - 1.1, oz0));
    } partName = "";
    // ── โรงจอดโครงเหล็กดำหลังคาแผ่นขาว ทางใต้ของสำนักงาน ยาวถึงเฉลียงของตัวบ้าน
    partName = "carport"; {
      const cx0 = -12.6, cx1 = -6.3, cz0 = 48.0, cz1 = 57.8, ch = 3.3;
      add('white', S(cx0, cx1, ch - 0.06, ch, cz0, cz1));
      for (let x = cx0; x <= cx1 + 0.01; x += (cx1 - cx0) / 4) add('dark', S(x - 0.06, x + 0.06, ch - 0.2, ch - 0.065, cz0, cz1));   // คานอยู่ใต้แผ่นทั้งหมด
      for (let z = cz0; z <= cz1 + 0.01; z += 1.4) add('dark', S(cx0, cx1, ch - 0.2, ch - 0.07, z - 0.05, z + 0.05));
      for (const z of [51.4, 54.6, 57.6]) add('dark', S(cx0 + 0.05, cx0 + 0.25, 0, ch, z - 0.1, z + 0.1));
      add('steel', S(cx0 - 0.05, cx0 + 0.05, 0, ch - 0.1, 57.5, 57.6));                              // ท่อน้ำฝน
      for (const z of [50.5, 55.0]) add('white', S(-9.6, -9.3, ch - 0.22, ch - 0.18, z - 0.15, z + 0.15));   // โคมเพดาน
    } partName = "";
    // ── กันสาดผ้าใบโค้งสีเขียวคลุมทางรถจากประตูถึงหน้าชาน (ชายระบาย) บนเสาเหล็ก 4 ต้น
    partName = "awning"; {
      const ax0 = -17.2, ax1 = -11.0, az = 46.1, r = 2.45, base = 2.15, len = X(ax1) - X(ax0);
      // โค้งเตี้ยตามรูป: ครึ่งวงรี กว้าง 2r สูงจากขอบ RISE (ยืดแกนตั้งของครึ่งทรงกระบอก) · ขอบหน้า-หลังเป็นแถบชายระบายเข้มขึ้นเล็กน้อย
      const RISE = 1.55 / 1.1, fl = RISE / r;
      add('awning', new THREE.CylinderGeometry(r, r, len, 24, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).scale(1, fl, 1).translate((X(ax0) + X(ax1)) / 2, Y(base), az));
      for (const x of [ax0, ax1]) add('awning', new THREE.CylinderGeometry(r + 0.03, r + 0.03, 0.08, 24, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).scale(1, fl, 1).translate(X(x), Y(base) - 0.12, az));
      for (const x of [ax0 + 0.1, ax1 - 0.1]) for (const z of [az - r, az + r]) add('steel', cyl(0.04, 0.04, Y(base), 6, X(x), 0, z));
      for (let x = ax0 + 1.2; x < ax1; x += 1.25) add('steel', new THREE.TorusGeometry(r - 0.02, 0.015, 4, 24, Math.PI).rotateY(Math.PI / 2).scale(1, fl, 1).translate(X(x), Y(base), az));
    } partName = "";
    // ── ศาลาหลังคากระเบื้องมุมใต้ริมกำแพง (ทางขวาสุดของรูปหน้าบ้าน)
    partName = "sala"; add('wallB', S(-16.9, -13.4, 0, 2.6, 58.4, 61.8)); add('tile', S(-17.4, -12.9, 2.55, 2.68, 57.9, 62.3)); add('tile', gable(4.4, 4.2 / SX, Y(1.6), X(-15.15), Y(2.695), 60.1, false)); add('wood', S(-16.92, -16.9, 0.1, 2.3, 59.2, 61.0)); partName = "";
    // ── กำแพงปูนริมซอย: ผนังเทาอ่อน เสาเทามีบัวหัวเสา ประตูกลาง (บานเลื่อนสแตนเลสเก็บด้านใต้) ช่องระแนงน้ำตาล พุ่มไม้หนาด้านในทางใต้ของประตู
    partName = "frontwall"; {
      const wx = X(FX - 0.3), wx1 = X(FX);
      for (const [z0, z1] of [[39.0, 43.6], [48.6, 62.5]]) add('wallB', slabAt(wx, wx1, 0, Y(2.3), z0, z1));
      for (const z of [39.0, 41.3, 43.6, 48.6, 51.4, 54.2, 57.0, 59.8, 62.5]) { add('greyL', slabAt(wx - 0.1, wx1 + 0.06, 0, Y(2.55), z - 0.25, z + 0.25)); add('band', slabAt(wx - 0.14, wx1 + 0.1, Y(2.55), Y(2.75), z - 0.3, z + 0.3)); }
      for (const z of [50.0, 52.8]) for (let i = 0; i < 6; i++) add('gate', slabAt(wx - 0.03, wx, Y(1.0), Y(2.0), z - 0.6 + i * 0.22, z - 0.48 + i * 0.22));
      // บานเลื่อนสแตนเลสเปิดค้าง (เก็บหลังกำแพงด้านใต้) กรอบสแตนเลส ไส้แผ่นน้ำตาล
      const gx = X(FX + 0.25);
      add('steel', slabAt(gx - 0.03, gx + 0.03, Y(0.05), Y(2.3), 48.7, 53.2)); add('gate', slabAt(gx - 0.02, gx + 0.02, Y(0.2), Y(2.1), 48.85, 53.05)); add('dark', slabAt(gx - 0.05, gx + 0.05, 0, Y(0.04), 43.6, 53.2));
      // พุ่มไม้ใหญ่ด้านในกำแพงทางใต้ของประตู
      for (const [z, rr] of [[50.0, 1.4], [52.2, 1.6], [54.6, 1.5], [56.8, 1.3]] as const) add('hedge', new THREE.SphereGeometry(rr, 10, 8).scale(1 / SX, 0.9 / 1.1, 1).translate(X(FX + 1.2), Y(rr * 0.9), z));
      // ช่องประตูเปิดโล่ง: ทางรถคอนกรีตจากซอยเข้าลาน
      add('concrete', slabAt(X(FX - 1.4), X(-11.0), 0, Y(0.04), 43.6, 48.6));
    } partName = "";
    add('concrete', S(-12.6, -6.3, 0, 0.03, 48.0, 57.8));                                            // พื้นโรงจอด
  }

  // ปลายใต้ของ 111 (ติดบ้านข้างเคียง): ขั้นบันไดกับทางเดินแคบเข้าประตูหลัง (ผู้ใช้แจ้ง 2569-10-12)
  cur = "111";
  // ทางเดินข้างตึกฝั่งซอย (รูปถ่ายจากผู้ใช้ 2569-10-13): ผนังตึก → ทางเดินคอนกรีต → รางระบายน้ำ → กำแพงเสาปูนขาวกรุตาข่ายเขียว (แนวพุ่มไม้อยู่นอกกำแพง ริมซอย) · เข้าได้จากหลังป้อมยาม (ปลายเหนือ) หรือประตูหลังริมซอย (ปลายใต้)
  partName = "netwall"; for (let z = -38.6; z < -8.2; z += 2.4) { const e = Math.min(z + 2.4, -8.0); add("white", slabAt(26.93, 27.13, 0, 2.05, z - 0.1, z + 0.1)); add("net", slabAt(27.0, 27.06, 0.2, 1.95, z, e)); add("white", slabAt(26.98, 27.08, 0, 0.2, z, e)); }
  add("white", slabAt(26.93, 27.13, 0, 2.05, -8.1, -7.9)); add("dark", slabAt(27.16, 27.36, 0.1, 0.112, -38.6, -7.6)); partName = "";
  // ผนังฝั่งซอยช่วงปลายเหนือ: แถบหน้าต่างบานยาวชั้นล่างในกรอบครีม และเสาผนังกรุลายไม้
  add("cream", slabAt(M111.x0 - 0.14, M111.x0, 2.05, 3.0, -37.6, -30.2)); add("glass", slabAt(M111.x0 - 0.16, M111.x0 - 0.14, 2.3, 2.78, -37.3, -30.5)); for (let z = -36.2; z > -30.6; z -= 1.15) add("frame", slabAt(M111.x0 - 0.17, M111.x0 - 0.14, 2.3, 2.78, z - 0.03, z + 0.03));
  add("wood", slabAt(M111.x0 - 0.16, M111.x0, 0, 7.0, -29.9, -29.2)); add("white", cyl(0.08, 0.08, 7.0, 8, M111.x0 - 0.24, 0, -28.9));
  // ประตูหลังริมซอย (ปลายใต้): บานไม้สีน้ำตาลเปิดอ้า เสาประตู ป้ายเวลาเปิด-ปิด · หลังประตูมีถังน้ำกับปั๊ม
  partName = "gate"; add("gate", slabAt(26.85, 27.85, 0.64, 2.55, -7.03, -6.97)); add("white", slabAt(26.98, 27.5, 1.5, 2.2, -7.05, -7.03)); for (const z of [-7.05, -5.85]) add("white", slabAt(26.75, 26.95, 0, 2.7, z - 0.1, z + 0.1));
  add("steel", cyl(0.34, 0.34, 1.7, 18, 28.75, 0.64, -6.6)); add("steel", cyl(0.14, 0.34, 0.2, 18, 28.75, 2.34, -6.6)); add("dark", slabAt(29.25, 29.8, 0.64, 1.3, -6.93, -6.45)); partName = "";   // ชิดผนังตึก — ทางใต้ของทางเดินเป็นที่ของบ้านเลขที่ 117 (ร้าน BE HAPPY)
  for (let i = 0; i < 4; i++) add("concrete", slabAt(25.25 + i * 0.4, 25.65 + i * 0.4, 0, 0.16 * (i + 1), -6.95, -5.95));
  add("concrete", slabAt(26.85, 46.25, 0, 0.64, -6.95, -5.95)); add("concrete", slabAt(26.85, 28.25, 0, 0.1, -36.3, -6.95));
  add("concrete", slabAt(44.25, 46.25, 0, 0.64, -53.3, -6.95)); partName = "wall_e"; add("band", slabAt(46.25, 46.47, 0, 2.6, -77, 14.2)); partName = "";   // กำแพงหลังหมู่บ้าน ยาวต่อถึงหลังร้าน BE HAPPY (ผู้ใช้วัด: ร้านลึก 19 ม. ชนกำแพงนี้พอดี)
  for (let i = 0; i < 13; i++) add("tan", slabAt(44.3, 45.5, 0.64, 0.64 + 0.2354 * (i + 1), -20.8 + i * 0.477, -20.8 + (i + 1) * 0.477)); add("concrete", slabAt(44.25, 45.45, 3.55, 3.7, -14.6, -7.4));   // บันไดคอนกรีตขึ้นชั้น 2 (รูปถ่ายผู้ใช้ 2569-10-13: ขั้นกรวดล้างสีครีม ไม่ใช่เหล็ก)
  add("steel", beam([45.42, 1.6, -20.8], [45.42, 4.7, -14.6], 0.05));
  partName = "landingrail"; {   // ราวเหล็กกันตกของชานพักชั้น 2 หน้าประตูกระจก (ผู้ใช้สั่ง 2569-10-14): ด้านตะวันออกตลอดแนว และปลายใต้
    const px = 45.4, y0 = 3.7;
    for (const z of [-14.5, -13.2, -11.9, -10.6, -9.3, -8.0, -7.5]) add("dark", slabAt(px - 0.04, px + 0.04, y0, y0 + 1.1, z - 0.04, z + 0.04));
    for (const y of [y0 + 1.04, y0 + 0.7, y0 + 0.36]) add("dark", slabAt(px - 0.03, px + 0.03, y, y + (y > y0 + 1 ? 0.07 : 0.04), -14.54, -7.46));
    for (const y of [y0 + 1.04, y0 + 0.7, y0 + 0.36]) add("dark", slabAt(44.25, px + 0.03, y, y + (y > y0 + 1 ? 0.07 : 0.04), -7.54, -7.46));
    for (const x of [44.7, 45.05]) add("dark", slabAt(x - 0.04, x + 0.04, y0, y0 + 1.1, -7.54, -7.46));
  } partName = "";
  add("steel", cyl(0.03, 0.03, 1.0, 6, 45.42, 3.7, -14.6)); for (const z of [-14.5, -7.5]) add("steel", cyl(0.05, 0.05, 3.0, 6, 45.35, 0.64, z));
  cur = "111"; door(44.25, 3.7, -11, 0, 5.2);
  add("dark", slabAt(30, 35.6, 0.64, 3.2, -7, -6.92)); add("glass", slabAt(30.1, 35.5, 0.74, 3.1, -6.92, -6.89)); for (const x of [31.9, 33.7]) add("dark", slabAt(x - 0.03, x + 0.03, 0.74, 3.1, -6.92, -6.87)); add("white", slabAt(29.8, 35.8, 3.3, 3.4, -7, -6.1));

  // ทางเดินด้านหลัง ส่วนต่อเติม → 111 (รูปถ่ายจากผู้ใช้ 2569-10-13 สองรูป เดินจากลานจอดส่วนต่อเติมไปทางใต้): ผนังขาวส่วนต่อเติมมีท่อน้ำฝน ท่อร้อยสาย ปลั๊กฟ้า แอร์คอมเพรสเซอร์ กระถางต้นไม้ · พื้นกรวดล้างสีส้ม รางระบายน้ำแผ่นปูนเขียวตะไคร่ริมกำแพง · เลยไปใต้ทางเดินมีหลังคาของ 111 (ฝ้าไม้ ดาวน์ไลท์ ท่อลมสแตนเลส ป้ายประกาศ ประตู) ฝั่งกำแพงเป็นสังกะสีลอน · ขนาดและตำแหน่งชิ้นเล็กกะเอง
  partName = "backwalk"; {
    const y0 = 0.64, wx = AX.x1, zN = AX.z0, zJ = M111.z0;
    add("tan", slabAt(wx, 45.7, y0, y0 + 0.03, zN, zJ)); add("dark", slabAt(45.7, 45.84, y0, y0 + 0.02, zN, zJ));
    for (let z = zN + 0.4; z < zJ - 0.5; z += 0.62) add("hedge", slabAt(45.88, 46.22, y0, y0 + 0.05, z, z + 0.55));
    add("pad", slabAt(M111.x1, 45.8, y0, y0 + 0.03, zJ, -22.5));
    for (const z of [-51.4, -44.6, -40.0]) add("white", cyl(0.07, 0.07, 6.4, 10, wx + 0.1, y0, z));
    for (const z of [-50.6, -42.8]) add("white", cyl(0.035, 0.035, 5.6, 8, wx + 0.05, y0, z));
    add("white", cyl(0.035, 0.035, 5.6, 8, wx + 0.05, y0, -41.9));
    add("blue", slabAt(wx, wx + 0.12, y0 + 1.5, y0 + 1.82, -46.35, -46.05));
    add("white", slabAt(wx, wx + 0.45, y0, y0 + 0.82, -52.9, -51.9)); add("dark", new THREE.CircleGeometry(0.28, 16).rotateY(Math.PI / 2).translate(wx + 0.46, y0 + 0.42, -52.4));
    add("concrete", cyl(0.3, 0.24, 0.55, 14, wx + 0.75, y0, -51.1)); add("hedge", cyl(0.07, 0.2, 0.5, 8, wx + 0.75, y0 + 0.55, -51.1));
    // ฝ้าและท่อลมใต้ส่วนยื่นของ 111 + ป้ายประกาศ ประตู ท่อประปาฟ้า สังกะสีลอนฝั่งกำแพง ราวกั้นแดงมีล้อ
    add("blue", slabAt(M111.x1, M111.x1 + 0.08, y0 + 0.9, y0 + 0.98, zJ + 0.5, -23)); add("blue", cyl(0.045, 0.045, 3.3, 8, 45.55, y0, -22.8));
    add("frame", slabAt(M111.x1, M111.x1 + 0.1, y0 + 1.3, y0 + 2.3, -30.6, -28.2)); add("glass", slabAt(M111.x1 + 0.1, M111.x1 + 0.12, y0 + 1.4, y0 + 2.2, -30.5, -28.3));
    add("white", slabAt(M111.x1, M111.x1 + 0.05, y0, y0 + 2.15, -26.7, -25.8)); add("hedge", cyl(0.1, 0.1, 0.55, 10, M111.x1 + 0.12, y0 + 0.45, -27.6));
    add("concrete", cyl(0.4, 0.34, 0.65, 14, 45.55, y0, -22.0)); add("hedge", cyl(0.08, 0.35, 1.6, 8, 45.55, y0 + 0.65, -22.0));
    for (let z = zJ + 0.2; z < -24.5; z += 0.26) add("steel", slabAt(46.0, 46.06, y0, y0 + 2.66, z, z + 0.07)); add("shutter", slabAt(46.06, 46.2, y0, y0 + 2.66, zJ, -24.5));
    for (const z of [-33.9, -32.1]) add("red", slabAt(45.15, 45.21, y0 + 0.12, y0 + 1.0, z, z + 0.05)); add("red", slabAt(45.15, 45.21, y0 + 0.9, y0 + 0.97, -33.9, -32.05)); add("red", slabAt(45.15, 45.21, y0 + 0.5, y0 + 0.55, -33.9, -32.05));
  } partName = "";
  partName = "backcover"; {
    const y0 = 0.64, wx = AX.x1, zN = AX.z0, zJ = M111.z0;
    for (let z = zN + 0.3; z < zJ + 0.1; z += 1.1) add("dark", slabAt(wx, 46.1, 6.6, 6.72, z - 0.04, z + 0.04));
    for (const x of [wx + 0.05, 46.05]) add("dark", slabAt(x - 0.06, x + 0.06, 6.6, 6.72, zN, zJ)); add("mesh", slabAt(wx, 46.1, 6.72, 6.74, zN, zJ)); add("dark", cyl(0.06, 0.06, 6.0, 8, 46.05, y0, zJ - 0.2));
    add("wood", slabAt(M111.x1, 46.25, 3.34, 3.4, zJ, -24)); add("wallB", slabAt(M111.x1, 46.25, 3.4, 3.7, zJ, -24)); add("cream", slabAt(46.0, 46.3, 3.4, 4.7, zJ, -24));
    for (const x of [44.9, 45.6]) for (const z of [-36.5, -31, -26]) add("lamp", new THREE.PlaneGeometry(0.34, 0.2).rotateX(Math.PI / 2).translate(x, 3.33, z));
    add("steel", beam([44.7, 3.0, zJ], [44.7, 3.0, -24], 0.36)); add("steel", beam([45.15, 3.0, zJ], [45.15, 3.0, -24], 0.36)); add("steel", slabAt(M111.x1, 44.75, 2.55, 2.75, -34, -31));
  } partName = "";
  // กลางคืน: โถงกระจกของ 115 สว่าง
  if (dark) lits["115"].push(new THREE.PlaneGeometry(11.2, 6.4).rotateY(Math.PI / 2).translate(11.8 + 0.045, 3.6, 0.75));

  // ── วัสดุและ mesh: หนึ่ง mesh ต่อวัสดุต่ออาคาร ──
  const rep = (t: THREE.CanvasTexture) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
  const TEX: Record<string, () => THREE.CanvasTexture> = {
    slat: () => rep(canvasTex(128, 64, (g, w, h) => { g.fillStyle = "#a5825e"; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 8) { g.fillStyle = "#86674a"; g.fillRect(x, 0, 2.5, h); g.fillStyle = "rgba(255,235,200,.10)"; g.fillRect(x + 3, 0, 1.5, h); } })),
    stone: () => rep(canvasTex(256, 256, (g, w, h) => { const r = mulberry(111); g.fillStyle = "#a67c4c"; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 10) for (let x = (y / 10) % 2 ? -22 : 0; x < w;) { const len = 30 + r() * 40, v = r(); g.fillStyle = v < 0.33 ? "#b78a56" : v < 0.66 ? "#9c7245" : "#ad8150"; g.fillRect(x + 1, y + 1, len - 2, 8); x += len; } })),
    stamp: () => rep(canvasTex(256, 256, (g, w, h) => { const r = mulberry(5); g.fillStyle = "#b98a62"; g.fillRect(0, 0, w, h); for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) { g.fillStyle = r() < 0.5 ? "#c2946b" : "#ae7f58"; g.beginPath(); const cx = i * 52 + (j % 2) * 26, cy = j * 52; for (let k = 0; k < 6; k++) { const a = (k * Math.PI) / 3; g.lineTo(cx + Math.cos(a) * 27, cy + Math.sin(a) * 27); } g.fill(); g.strokeStyle = "rgba(70,45,25,.5)"; g.lineWidth = 2; g.stroke(); } })),
    tile: () => rep(canvasTex(64, 64, (g, w, h) => { g.fillStyle = "#7a4a36"; g.fillRect(0, 0, w, h); g.fillStyle = "rgba(0,0,0,.22)"; for (let y = 0; y < h; y += 16) g.fillRect(0, y, w, 3); g.fillStyle = "rgba(255,255,255,.06)"; for (let x = 0; x < w; x += 16) g.fillRect(x, 0, 2, h); })),
  };
  const shade = (hex: number) => (dark ? new THREE.Color(hex).multiplyScalar(0.55) : new THREE.Color(hex));
  for (const code of Object.keys(parts) as RealCode[]) {
    cur = code;
    for (const [bin, list] of Object.entries(bins[code])) {
      const cutAt = bin.indexOf("|"), key = cutAt < 0 ? bin : bin.slice(cutAt + 1);
      const mat = keep(new THREE.MeshLambertMaterial({ color: shade(COLORS[key] ?? 0xffffff), ...(TEX[key] ? { map: TEX[key]() } : {}), ...(key === "awning" ? { side: THREE.DoubleSide } : {}), ...(key === "mesh" ? { transparent: true, opacity: 0.35, depthWrite: false } : {}), ...(key === "lamp" && dark ? { emissive: 0xffd7a1, emissiveIntensity: 1.2 } : {}) }));
      mat.userData.finish = REAL_FINISH[key];
      const m = new THREE.Mesh(mergeGeometries(list), mat); list.forEach((g) => g.dispose());
      m.castShadow = key !== "glass" && key !== "stamp" && key !== "lamp" && key !== "mesh"; m.receiveShadow = key !== "lamp"; if (cutAt > 0) m.userData.part = `${code}:${bin.slice(0, cutAt)}`; parts[code].group.add(m);
    }
    if (lits[code].length) parts[code].group.add(new THREE.Mesh(mergeGeometries(lits[code]), keep(new THREE.MeshBasicMaterial({ color: 0xf6d58a }))));
  }
  // ประตูอัตโนมัติทุกบาน (doorSpecs): สองบานเลื่อนแยกเมื่อมีพนักงานที่มองเห็นอยู่ในระยะ 3 ม. และอยู่ระดับพื้นเดียวกัน (door-sensors.ts) · ปิดเองเมื่อไม่มีใคร
  {
    const frameM = keep(new THREE.MeshLambertMaterial({ color: shade(COLORS.alu) })), glassM = keep(new THREE.MeshLambertMaterial({ color: shade(COLORS.glass) })); frameM.userData.finish = "metal"; glassM.userData.finish = "glass";
    const wp = new THREE.Vector3(), ds = doorSpecs.map((d) => {
      const dg = new THREE.Group(); dg.position.set(d.x, d.y0, d.z); dg.rotation.y = d.yaw; parts[d.code].group.add(dg);
      const lw = d.w / 2 + 0.03, leaves = [-1, 1].map((s) => {
        const lf = new THREE.Group();
        lf.add(new THREE.Mesh(new THREE.BoxGeometry(0.06, d.h, lw), frameM), new THREE.Mesh(new THREE.BoxGeometry(0.035, d.h - 0.2, lw - 0.2).translate(0.03, 0, 0), glassM));
        lf.position.set(s > 0 ? 0.14 : 0.08, d.h / 2, s * d.w / 4); dg.add(lf); return { lf, z0: s * d.w / 4, s };
      });
      return { d, leaves, g: parts[d.code].group, at: new THREE.Vector3(d.x, d.y0, d.z), open: 0 };
    });
    // บานผลัก (swingSpecs): กลุ่มหมุนที่บานพับ ตัวบานยื่นไปทาง +x · เปิดออก 80° (หมุนรอบแกนตั้งทางลบ = บานหันไปทาง +z ออกนอกอาคาร) เมื่อมีพนักงานในระยะ 2.2 ม.
    const steelM = keep(new THREE.MeshLambertMaterial({ color: shade(COLORS.steel) })), darkM = keep(new THREE.MeshLambertMaterial({ color: shade(COLORS.dark) }));
    const sw = swingSpecs.map((s) => {
      const pv = new THREE.Group(); pv.position.set(s.x, s.y0, s.z); parts[s.code].group.add(pv);
      const mk = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; pv.add(o); };
      mk(s.w, s.h, 0.05, s.w / 2, s.h / 2, 0, steelM);                                    // กรอบบาน
      mk(s.w - 0.18, 1.55, 0.012, s.w / 2, s.h - 0.9, 0.028, glassM);                     // ลูกฟักกระจก
      mk(s.w - 0.04, 0.46, 0.012, s.w / 2, 0.27, 0.028, darkM);                           // แผ่นกันเตะ
      for (const y of [0.3, 1.15, 2.0]) mk(0.04, 0.12, 0.04, 0.02, y, 0.03, darkM);        // บานพับ
      mk(0.03, 0.56, 0.03, s.w - 0.15, 0.98, 0.085, steelM);                              // มือจับแนวตั้ง
      for (const y of [0.74, 1.22]) mk(0.02, 0.03, 0.05, s.w - 0.15, y, 0.055, steelM);
      return { s, pv, g: parts[s.code].group, at: new THREE.Vector3(s.x + s.w / 2, s.y0, s.z + 0.6), open: 0 };
    });
    const nearAt = (p: THREE.Vector3, r: number) => { for (let i = 0; i < walkerSensor.n; i++) if (walkerSensor.shown[i] && Math.abs(walkerSensor.y[i] - p.y) < 1.5 && Math.hypot(walkerSensor.x[i] - p.x, walkerSensor.z[i] - p.z) < r) return true; return false; };
    // g = กลุ่มชั้นในของอาคาร (ก่อน fit ครอบ) — matrixWorld รวมการยืดขนาดของ 115 / 123 แล้ว
    for (const code of [...new Set([...ds.map((o) => o.d.code), ...sw.map((o) => o.s.code)])]) {
      const mine = ds.filter((o) => o.d.code === code), mySw = sw.filter((o) => o.s.code === code), dummy = new THREE.Object3D(); dummy.visible = false; parts[code].group.add(dummy);
      parts[code].live = [dummy];
      parts[code].update = (_ts, dt) => {
        for (const o of mySw) {
          wp.copy(o.at).applyMatrix4(o.g.matrixWorld);
          o.open += ((nearAt(wp, 2.2) ? 1 : 0) - o.open) * Math.min(1, dt * 3);
          o.pv.rotation.y = -1.4 * o.open;
        }
        for (const o of mine) {
          wp.copy(o.at).applyMatrix4(o.g.matrixWorld);
          let near = false; for (let i = 0; i < walkerSensor.n && !near; i++) near = walkerSensor.shown[i] && Math.abs(walkerSensor.y[i] - wp.y) < 1.5 && Math.hypot(walkerSensor.x[i] - wp.x, walkerSensor.z[i] - wp.z) < 3;
          o.open += ((near ? 1 : 0) - o.open) * Math.min(1, dt * 2.5);
          for (const l of o.leaves) l.lf.position.z = l.z0 + l.s * (o.d.w / 2 - 0.05) * 0.92 * o.open;
        }
      };
    }
  }
  // ไฟใต้ชายคา (กลางคืน): ไฟจริงไม่กี่ดวงส่องลงพื้นใต้หลังคาคลุมลานส่วนต่อเติม กันสาดทองของ 111 และทางเดินหลังตึก (ผู้ใช้สั่ง 2569-10-14 ให้ดวงไฟบนฝ้ามีแสงจริง) — ไม่ทำรายดวงเพราะจำนวนไฟในฉากมีผลกับทุกวัสดุ
  if (dark) for (const [x, y, z] of EAVE_LIGHTS["111"]) { const l = new THREE.PointLight(0xffd9a8, 34, 13, 2); l.position.set(x, y, z); l.userData.eave = true; parts["111"].group.add(l); }
  if (dark) for (const [x, y, z] of EAVE_LIGHTS["115"]) { const l = new THREE.PointLight(0xffd9a8, 34, 13, 2); l.position.set(x, y, z); l.userData.eave = true; parts["115"].group.add(l); }
  // ความสูงชั้นของ 115: ผู้ใช้ประเมินจากการยืนในอาคารว่าชั้นละ 4–4.5 ม. (2569-10-13) รูปทรงข้างบนวาดไว้ชั้นละ ~3.4 ม. (รวม 17.2 ม.) จึงยืดแนวตั้งให้ได้ชั้นละ ~4.25 ม. (รวม ~21 ม.)
  /** ปรับขนาดผิวนอกของอาคารให้ได้ขนาดจริง โดยคงจุด (cx, cz) ไว้กับที่ — กลุ่มนอกเป็นตัวที่ฉากเลื่อนตำแหน่ง */
  const fit = (code: RealCode, sx: number, sy: number, sz: number, cx: number, cz: number) => { const inner = parts[code].group, outer = new THREE.Group(); inner.scale.set(sx, sy, sz); inner.position.set(cx * (1 - sx), 0, cz * (1 - sz)); outer.add(inner); parts[code].group = outer; };
  // 115: ผู้ใช้วัดตัวตึกได้กว้าง 19 ม. (ด้านติดซอย) ยาว 28 ม. (รูปทรงข้างบนวาดไว้ 15.8 × 26.6) · 123: หน้าบ้าน 17 ม. ลึก 19 ม. (วาดไว้ลึก 13.5)
  fit("115", 28 / 26.6, H115, 19 / 15.8, 0.3, 0);
  fit("123", 19 / 13.5, 1.1, 1, -15.75, 48);
  return parts;
}
