/**
 * ฉาก 3 มิติของหน้า /network/floorplan (แบบ B "ตึกโปร่งแสง" — docs/mockups/floorplan-nx-minimal-b.html)
 * ฉากเดียวทุกระดับ: แคมปัส → กล้องบินเข้าอาคาร ชั้นกางออก → เลือกชั้น ชั้นบนลอยหลบ · สีตามโหมดมืด/สว่างของแอป (setDark)
 * ใช้ฝั่งเบราว์เซอร์เท่านั้น: src/components/network/floor-stage.tsx โหลดไฟล์นี้ด้วย dynamic import แล้วเรียก mountFloorScene()
 *
 * หน้าจอเป็นผู้ถือสถานะ (อาคาร ชั้น มุมมอง เครื่องที่กำลังวาง) — ฉากแจ้งการกดผ่าน events แล้วรอ setView/setPins
 * ปุ่มและป้ายเป็น HTML ที่หน้าจอวาดไว้ใน overlay: ลูกแต่ละตัวบอกตำแหน่งด้วย data-at แล้วฉากย้ายให้ทุกเฟรม
 *   data-at="<อาคาร>|<ชั้น>|<x>|<y>|<z>" (พิกัดในแผ่นชั้น หน่วยเดียวกับ toLocal) หรือ "hub" / "isp" · data-an = จุดยึด เช่น "-50%, -100%"
 *   ปุ่มหมุดใส่ data-pid — ลากได้เมื่อ view.canMove (ฉากแจ้ง onMove ตอนปล่อย และกลืน click หลังลาก)
 *
 * เส้นจากหมุดเข้าแกนสายของอาคาร ท่อสายใต้ดินระหว่างอาคาร และจุดวิ่ง เป็นภาพประกอบ — ระบบยังไม่ได้เก็บว่าเครื่องไหนต่อสวิตช์ตัวไหน
 * สีในไฟล์นี้เป็นสีของฉาก (three.js รับ var() ไม่ได้) — สีชนิดอุปกรณ์มาจาก CAT_SWATCH ชุดเดียวกับ --rk-cat-* ของหน้าเว็บ
 */
import * as THREE from "three";
import { CAT_SWATCH, hexFor } from "@/lib/room-palette";

export type SceneCat = "ap" | "sw" | "cam" | "acc" | "tel";
export type SceneAccent = SceneCat | "ctl";
export interface SceneRoom { x: number; y: number; w: number; h: number; kind: string; accent: SceneAccent | null }
/** pos = ตำแหน่งกึ่งกลางอาคารบนพื้นแคมปัส · cut = ผังตัดมุมล่างขวา (อาคาร 115) · core = อาคารที่ท่อสายใต้ดินทุกเส้นวิ่งเข้าหา */
export interface SceneBuilding { pos: [number, number]; cut: boolean; core: boolean; floors: SceneRoom[][] }
export interface ScenePin { pid: number; b: number; f: number; x: number; y: number; cat: SceneCat }
export interface SceneView { b: number | null; f: number | null; stacked: boolean; top: boolean; spin: boolean; armed: boolean; canMove: boolean }
export interface FloorSceneEvents {
  onBuilding(b: number): void;
  onFloor(b: number, f: number): void;
  /** กดบนพื้นของชั้นที่เปิดอยู่ตอน view.armed — x, y เป็นสัดส่วน 0..1 ของแผ่นชั้น */
  onPlace(x: number, y: number): void;
  onMove(pid: number, x: number, y: number): void;
}
export interface FloorSceneHandle {
  setView(v: SceneView): void;
  setPins(pins: ScenePin[]): void;
  setDark(dark: boolean): void;
  zoomBy(factor: number): void;
  resetView(): void;
  /** เพดานของ devicePixelRatio (2 = สูง · 1.25 = สมดุล · 0.75 = ประหยัด) */
  setQuality(maxRatio: number): void;
  dispose(): void;
}
interface Els { view: HTMLElement; canvas: HTMLCanvasElement; overlay: HTMLElement }

export const PLATE_W = 26, PLATE_D = 15, WALL_H = 1.5, PIN_H = 2.4;
/** สัดส่วน 0..1 บนแผ่นชั้น → พิกัดในแผ่น (ใช้คู่กับ data-at) */
export const toLocal = (x: number, y: number): [number, number] => [x * PLATE_W - PLATE_W / 2, y * PLATE_D - PLATE_D / 2];

const GAP_CAMPUS = 2.6, GAP_OPEN = 9, GAP_STACK = 4, RISER_X = -5.8, RISER_Z = -4.6, UNDER_Y = -6;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function palette(dark: boolean) {
  const cat: Record<SceneAccent, number> = {
    ap: hexFor(CAT_SWATCH.ap, dark), sw: hexFor(CAT_SWATCH.switch, dark), cam: hexFor(CAT_SWATCH.cctv, dark),
    acc: hexFor(CAT_SWATCH.rack, dark), tel: hexFor(CAT_SWATCH.ipphone, dark), ctl: hexFor(CAT_SWATCH.control, dark),
  };
  return dark
    ? { line: 0x9aa6ba, strong: 0xf4f5f7, plate: 0x161a21, plateO: 0.78, grid: 0x262b33, dim: 0x5d6370, cat }
    : { line: 0x566070, strong: 0x0f1419, plate: 0xffffff, plateO: 0.86, grid: 0xcdd4de, dim: 0x9aa5b5, cat };
}

type Mat = THREE.Material & { opacity: number };
interface FloorG { g: THREE.Group; b: number; f: number; mats: Mat[]; plate: THREE.Mesh; a: number }

export function mountFloorScene(els: Els, buildings: SceneBuilding[], initialPins: ScenePin[], events: FloorSceneEvents, opts: { reduceMotion: boolean; dark: boolean }): FloorSceneHandle | null {
  let renderer: THREE.WebGLRenderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: els.canvas, antialias: true, alpha: true }); } catch { return null; }
  const { view: viewEl, overlay } = els, reduce = opts.reduceMotion;
  const cam = new THREE.PerspectiveCamera(34, 1, 0.5, 900), ray = new THREE.Raycaster(), v3 = new THREE.Vector3();
  let scene = new THREE.Scene(), dark = opts.dark, pins = initialPins, quality = 2, dead = false, raf = 0;
  let floors: FloorG[] = [];
  let rings: { m: THREE.Mesh; fl: FloorG; ph: number }[] = [];
  let links: { m: THREE.Mesh; a: THREE.Vector3; mid: THREE.Vector3; c: THREE.Vector3; ph: number }[] = [];
  let risers: { m: THREE.Line; fl: FloorG }[] = [];
  let under = { mats: [] as Mat[], pk: [] as { m: THREE.Mesh; path: THREE.CurvePath<THREE.Vector3>; ph: number; dir: number; sp: number }[], hub: null as THREE.Mesh | null, hubP: new THREE.Vector3(), ispP: new THREE.Vector3(), a: 1 };
  let view: SceneView = { b: null, f: null, stacked: false, top: false, spin: true, armed: false, canMove: false };
  let aimKey = "", zoom = 1, gen = 0;
  const cur = { yaw: 0.75, el: 0.5, r: 150, x: 2, y: -1, z: 0 }, goal = { ...cur };
  const level = () => (view.b === null ? "campus" : view.f === null ? "building" : "floor");
  const gapOpen = () => (view.stacked ? GAP_STACK : GAP_OPEN);
  const floorOf = (b: number, f: number) => floors.find((x) => x.b === b && x.f === f);

  function disposeScene() {
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose();
    });
  }

  function build() {
    const K = palette(dark), old = new Map(floors.map((x) => [`${x.b}-${x.f}`, x]));
    disposeScene(); gen += 1;
    scene = new THREE.Scene(); floors = []; rings = []; links = []; risers = [];
    const grid = new THREE.GridHelper(280, 56, K.grid, K.grid);
    (grid.material as Mat).transparent = true; (grid.material as Mat).opacity = 0.55; grid.position.y = -0.5; scene.add(grid);

    // โครงข่ายใต้ดิน: ท่อสายจากแกนของทุกอาคารลงใต้พื้น วิ่งเข้าแกนกลางใต้อาคารหลัก แล้วออกอินเทอร์เน็ต
    const uMats: Mat[] = [], Mu = <T extends THREE.Material>(m: T, o = 1) => { m.transparent = true; m.userData.base = o; m.opacity = o * under.a; uMats.push(m as Mat); return m; };
    const pk: typeof under.pk = [];
    const g2 = new THREE.GridHelper(280, 28, K.grid, K.grid); g2.position.y = UNDER_Y - 0.4; Mu(g2.material as THREE.Material, 0.22); scene.add(g2);
    const ci = Math.max(0, buildings.findIndex((b) => b.core)), core = buildings[ci];
    const hubP = core ? new THREE.Vector3(core.pos[0] + RISER_X, UNDER_Y, core.pos[1] + RISER_Z) : new THREE.Vector3(0, UNDER_Y, 0);
    const cable = (pts: THREE.Vector3[], n: number, sp: number) => {
      const path = new THREE.CurvePath<THREE.Vector3>();
      for (let i = 0; i < pts.length - 1; i++) if (pts[i].distanceTo(pts[i + 1]) > 0.01) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
      if (!path.curves.length) return;
      scene.add(new THREE.Mesh(new THREE.TubeGeometry(path, 96, 0.2, 6), Mu(new THREE.MeshBasicMaterial({ color: K.line }), 0.9)));
      scene.add(new THREE.Mesh(new THREE.TubeGeometry(path, 96, 0.7, 8), Mu(new THREE.MeshBasicMaterial({ color: K.cat.sw, depthWrite: false }), 0.1)));
      for (let i = 0; i < n; i++) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 10), Mu(new THREE.MeshBasicMaterial({ color: i % 2 ? K.cat.ap : K.cat.sw })));
        scene.add(m); pk.push({ m, path, ph: (i + 0.37) / n, dir: i % 2 ? -1 : 1, sp });
      }
    };
    buildings.forEach((b, bi) => {
      const top = new THREE.Vector3(b.pos[0] + RISER_X, -0.5, b.pos[1] + RISER_Z);
      if (bi === ci) cable([top, hubP], 2, 1.6);
      else cable([top, new THREE.Vector3(top.x, UNDER_Y, top.z), new THREE.Vector3(hubP.x, UNDER_Y, top.z), hubP], 4, 1);
    });
    cable([hubP, new THREE.Vector3(hubP.x, UNDER_Y, hubP.z - 46), new THREE.Vector3(hubP.x + 150, UNDER_Y, hubP.z - 46)], 8, 0.8);
    const hub = new THREE.Mesh(new THREE.OctahedronGeometry(1.7), Mu(new THREE.MeshBasicMaterial({ color: K.strong, wireframe: true })));
    hub.position.copy(hubP); scene.add(hub);
    under = { mats: uMats, pk, hub, hubP, ispP: new THREE.Vector3(hubP.x + 14, UNDER_Y, hubP.z - 46), a: under.a };

    buildings.forEach((b, bi) => b.floors.forEach((rooms, fi) => {
      const g = new THREE.Group(), mats: Mat[] = [], was = old.get(`${bi}-${fi}`), alpha = was ? was.a : 1;
      const M = <T extends THREE.Material>(m: T, o = 1) => { m.transparent = true; m.userData.base = o; m.opacity = o * alpha; mats.push(m as Mat); return m; };
      g.position.set(b.pos[0], was ? was.g.position.y : fi * GAP_CAMPUS, b.pos[1]);
      const pts: [number, number][] = b.cut ? [[0, 0], [26, 0], [26, 10.5], [23.6, 15], [0, 15]] : [[0, 0], [26, 0], [26, 15], [0, 15]];
      const plate = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x - 13, 7.5 - z)))), M(new THREE.MeshBasicMaterial({ color: K.plate, side: THREE.DoubleSide, depthWrite: false }), K.plateO));
      plate.rotation.x = -Math.PI / 2; g.add(plate);
      g.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts.map(([x, z]) => new THREE.Vector3(x - 13, 0.03, z - 7.5))), M(new THREE.LineBasicMaterial({ color: K.strong }))));
      const sn: number[] = [], sd: number[] = [], acc: Partial<Record<SceneAccent, number[]>> = {};
      const box = (arr: number[], x0: number, z0: number, x1: number, z1: number, h: number) => {
        const c: [number, number][] = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
        c.forEach(([x, z], i) => { const [nx, nz] = c[(i + 1) % 4]; arr.push(x, 0.04, z, nx, 0.04, nz); if (h) arr.push(x, h, z, nx, h, nz, x, 0.04, z, x, h, z); });
      };
      for (const r of rooms) {
        if (r.kind === "label") continue;
        const [x0, z0] = toLocal(r.x, r.y), x1 = x0 + r.w * PLATE_W, z1 = z0 + r.h * PLATE_D;
        if (r.kind === "open" || r.kind === "void") { box(sd, x0, z0, x1, z1, 0); continue; }
        if (r.accent) {
          box((acc[r.accent] ??= []), x0, z0, x1, z1, WALL_H);
          const m = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.01, x1 - x0), WALL_H, Math.max(0.01, z1 - z0)), M(new THREE.MeshBasicMaterial({ color: K.cat[r.accent], depthWrite: false }), 0.2));
          m.position.set((x0 + x1) / 2, WALL_H / 2, (z0 + z1) / 2); g.add(m); continue;
        }
        const low = r.kind === "stair" || r.kind === "lift";
        box(sn, x0, z0, x1, z1, low ? 0.5 : WALL_H);
        if (r.kind === "stair") for (let i = 1; i < 6; i++) { const z = z0 + ((z1 - z0) * i) / 6; sn.push(x0, 0.5, z, x1, 0.5, z); }
      }
      const L = (arr: number[], color: number, o: number) => { if (arr.length) g.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(arr, 3)), M(new THREE.LineBasicMaterial({ color }), o))); };
      L(sn, K.line, 0.85); L(sd, K.dim, 0.75);
      (Object.entries(acc) as [SceneAccent, number[]][]).forEach(([k, a]) => L(a, K.cat[k], 1));

      const fl: FloorG = { g, b: bi, f: fi, mats, plate, a: alpha };
      plate.userData.fl = fl;
      if (fi > 0) { const m = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(RISER_X, 0, RISER_Z), new THREE.Vector3(RISER_X, -1, RISER_Z)]), M(new THREE.LineBasicMaterial({ color: K.strong }), 0.55)); g.add(m); risers.push({ m, fl }); }
      for (const p of pins) {
        if (p.b !== bi || p.f !== fi) continue;
        const col = K.cat[p.cat], [x, z] = toLocal(p.x, p.y);
        g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, 0, z), new THREE.Vector3(x, PIN_H, z)]), M(new THREE.LineBasicMaterial({ color: col }), 0.9)));
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 12), M(new THREE.MeshBasicMaterial({ color: col }))); head.position.set(x, PIN_H, z); g.add(head);
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.68, 40), new THREE.MeshBasicMaterial({ color: col, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
        ring.rotation.x = -Math.PI / 2; ring.position.set(x, 0.09, z); g.add(ring); rings.push({ m: ring, fl, ph: p.pid * 0.37 });
        const a = new THREE.Vector3(x, 0.12, z), mid = new THREE.Vector3(x, 0.12, RISER_Z), c = new THREE.Vector3(RISER_X, 0.12, RISER_Z);
        g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, mid, c]), M(new THREE.LineBasicMaterial({ color: col }), 0.38)));
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), M(new THREE.MeshBasicMaterial({ color: col }))); g.add(dot); links.push({ m: dot, a, mid, c, ph: p.pid * 0.23 });
      }
      scene.add(g); floors.push(fl);
    }));
    size();
  }

  function size() {
    const w = viewEl.clientWidth, h = viewEl.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality));
    renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
  }

  function aim() {
    const lv = level(), k = Math.max(1, 1.35 / (viewEl.clientWidth / Math.max(1, viewEl.clientHeight)));
    if (lv === "campus") {
      // จัดให้ทุกอาคารอยู่ในกรอบ: เล็งกลางกลุ่มอาคาร ระยะตามระยะกระจาย
      let cx = 0, cz = 0, span = 40;
      if (buildings.length) {
        const xs = buildings.map((b) => b.pos[0]), zs = buildings.map((b) => b.pos[1]);
        cx = (Math.min(...xs) + Math.max(...xs)) / 2; cz = (Math.min(...zs) + Math.max(...zs)) / 2;
        span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) + PLATE_W;
      }
      Object.assign(goal, { x: cx, y: -1, z: cz, r: Math.max(70, span * 1.3) * k, el: 0.5 });
    } else {
      const b = buildings[view.b!]; if (!b) return;
      const n = b.floors.length, ge = gapOpen();
      if (lv === "building") Object.assign(goal, { x: b.pos[0], z: b.pos[1], y: ((n - 1) * ge) / 2, r: (46 + n * ge * 0.8) * k, el: 0.44 });
      else {
        Object.assign(goal, { x: b.pos[0], z: b.pos[1], y: view.f! * ge, r: (view.top ? 36 : 31) * k, el: view.top ? 1.53 : 0.8 });
        if (view.top) { const tau = Math.PI * 2; cur.yaw = ((cur.yaw % tau) + tau) % tau; if (cur.yaw > Math.PI) cur.yaw -= tau; goal.yaw = 0; }
      }
    }
    zoom = 1;
  }

  const anchors = new WeakMap<Element, { raw: string; gen: number; fl: FloorG | null; world: THREE.Vector3 | null; x: number; y: number; z: number }>();
  function placeOverlay() {
    const w = viewEl.clientWidth, h = viewEl.clientHeight;
    for (const el of Array.from(overlay.children) as HTMLElement[]) {
      const raw = el.dataset.at; if (!raw) continue;
      let a = anchors.get(el);
      if (!a || a.raw !== raw || a.gen !== gen) {
        if (raw === "hub" || raw === "isp") a = { raw, gen, fl: null, world: raw === "hub" ? under.hubP.clone().setY(UNDER_Y - 2.2) : under.ispP, x: 0, y: 0, z: 0 };
        else { const [b, f, x, y, z] = raw.split("|").map(Number); a = { raw, gen, fl: floorOf(b, f) ?? null, world: null, x, y, z }; }
        anchors.set(el, a);
      }
      let ok: boolean;
      if (a.world) { v3.copy(a.world); ok = under.a > 0.5; }
      else if (a.fl) { v3.set(a.x, a.y, a.z).applyMatrix4(a.fl.g.matrixWorld); ok = a.fl.a > 0.5; }
      else { el.style.visibility = "hidden"; continue; }
      v3.project(cam); ok = ok && v3.z < 1;
      el.style.visibility = ok ? "" : "hidden";
      if (ok) el.style.transform = `translate(${(((v3.x + 1) / 2) * w).toFixed(1)}px, ${(((1 - v3.y) / 2) * h).toFixed(1)}px) translate(${el.dataset.an ?? "-50%, -50%"})`;
    }
  }

  let drag: { x: number; y: number; yaw: number; el: number; moved: boolean } | null = null;
  let pinDrag: { pid: number; el: HTMLElement; sx: number; sy: number; moved: boolean; x: number; y: number } | null = null;
  let swallowClick = false;

  function frame(t: number) {
    const lv = level(), k = reduce ? 1 : 0.085, ge = gapOpen();
    for (const fl of floors) {
      let y = fl.f * GAP_CAMPUS, a = 1;
      if (lv !== "campus") {
        if (fl.b !== view.b) a = 0.06;
        else if (lv === "building") y = fl.f * ge;
        else { y = fl.f * ge + (fl.f > view.f! ? 30 : 0); a = fl.f === view.f ? 1 : fl.f > view.f! ? 0 : 0.12; }
      }
      fl.g.position.y += (y - fl.g.position.y) * k; fl.a += (a - fl.a) * k;
      for (const m of fl.mats) m.opacity = (m.userData.base as number) * fl.a;
      fl.g.visible = fl.a > 0.015;
    }
    for (const r of rings) { const f = reduce ? 0.35 : (t / 1800 + r.ph) % 1, s = 1 + f * 2.6; r.m.scale.set(s, s, 1); (r.m.material as Mat).opacity = (1 - f) * 0.85 * r.fl.a; }
    for (const r of risers) { const below = floorOf(r.fl.b, r.fl.f - 1); if (below) r.m.scale.y = clamp(r.fl.g.position.y - below.g.position.y, 0.01, 14); }
    for (const d of links) {
      const f = reduce ? 0.5 : (t / 2600 + d.ph) % 1, l1 = Math.abs(d.a.z - d.mid.z), l2 = Math.abs(d.mid.x - d.c.x), s = f * (l1 + l2);
      if (s < l1) d.m.position.lerpVectors(d.a, d.mid, l1 ? s / l1 : 1); else d.m.position.lerpVectors(d.mid, d.c, l2 ? (s - l1) / l2 : 1);
    }
    const ua = lv === "campus" ? 1 : lv === "building" ? 0.8 : 0.3;
    under.a += (ua - under.a) * k;
    for (const m of under.mats) m.opacity = (m.userData.base as number) * under.a;
    for (const d of under.pk) { let f = reduce ? d.ph : ((t / 5200) * d.sp + d.ph) % 1; if (d.dir < 0) f = 1 - f; d.m.position.copy(d.path.getPointAt(f)); }
    if (under.hub && !reduce) { under.hub.rotation.y = t / 1400; under.hub.rotation.x = t / 2300; }
    if (view.spin && !drag && !pinDrag && !reduce && lv !== "floor") goal.yaw += 0.0012;
    cur.yaw += (goal.yaw - cur.yaw) * k; cur.el += (goal.el - cur.el) * k; cur.x += (goal.x - cur.x) * k; cur.y += (goal.y - cur.y) * k; cur.z += (goal.z - cur.z) * k;
    cur.r += (goal.r / zoom - cur.r) * k;
    cam.position.set(cur.x + cur.r * Math.cos(cur.el) * Math.sin(cur.yaw), cur.y + cur.r * Math.sin(cur.el), cur.z + cur.r * Math.cos(cur.el) * Math.cos(cur.yaw));
    cam.lookAt(cur.x, cur.y, cur.z);
    renderer.render(scene, cam); placeOverlay();
  }
  function loop(t: number) { if (dead) return; raf = requestAnimationFrame(loop); if (viewEl.clientWidth) frame(t); }
  /** วาดทันทีหนึ่งเฟรม — แท็บที่อยู่เบื้องหลังหยุด requestAnimationFrame เวทีจะว่างจนกว่าจะกลับมาที่แท็บ */
  const flush = () => { if (!dead && viewEl.clientWidth) frame(performance.now()); };

  function cast(e: PointerEvent, objs: THREE.Object3D[]) {
    const r = viewEl.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), cam);
    return ray.intersectObjects(objs, false)[0] ?? null;
  }
  const frac = (hit: THREE.Intersection) => { const l = hit.object.parent!.worldToLocal(hit.point.clone()); return { x: clamp((l.x + PLATE_W / 2) / PLATE_W, 0, 1), y: clamp((l.z + PLATE_D / 2) / PLATE_D, 0, 1) }; };

  function onDown(e: PointerEvent) {
    const t = e.target as HTMLElement, pinEl = t.closest<HTMLElement>("[data-pid]");
    if (pinEl && view.canMove && level() === "floor") { pinDrag = { pid: Number(pinEl.dataset.pid), el: pinEl, sx: e.clientX, sy: e.clientY, moved: false, x: 0, y: 0 }; return; }
    if (t.closest("button, input, a, select")) return;
    drag = { x: e.clientX, y: e.clientY, yaw: goal.yaw, el: goal.el, moved: false };
  }
  function onMove(e: PointerEvent) {
    if (pinDrag) {
      if (Math.abs(e.clientX - pinDrag.sx) + Math.abs(e.clientY - pinDrag.sy) > 6) pinDrag.moved = true;
      // ลากบนระนาบที่ความสูงของหัวหมุด (ไม่ใช่พื้นชั้น) — หัวหมุดจึงอยู่ใต้เคอร์เซอร์พอดีทุกมุมกล้อง
      const fl = pinDrag.moved ? floorOf(view.b!, view.f!) : undefined;
      if (fl) {
        const r = viewEl.getBoundingClientRect(), hitP = new THREE.Vector3();
        ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), cam);
        if (ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -(fl.g.position.y + PIN_H)), hitP)) {
          const l = fl.g.worldToLocal(hitP), px = clamp((l.x + PLATE_W / 2) / PLATE_W, 0, 1), py = clamp((l.z + PLATE_D / 2) / PLATE_D, 0, 1), [x, z] = toLocal(px, py);
          pinDrag.x = px; pinDrag.y = py; pinDrag.el.dataset.at = `${view.b}|${view.f}|${x}|${PIN_H}|${z}`;
        }
      }
      return;
    }
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 5) drag.moved = true;
    if (drag.moved) { goal.yaw = drag.yaw - dx * 0.006; goal.el = clamp(drag.el + dy * 0.005, 0.12, 1.53); }
  }
  function onUp(e: PointerEvent) {
    if (pinDrag) { const d = pinDrag; pinDrag = null; if (d.moved) { swallowClick = true; if (d.x || d.y) events.onMove(d.pid, d.x, d.y); } return; }
    if (!drag) return;
    const d = drag; drag = null;
    if (d.moved) return;
    const hit = cast(e, floors.filter((x) => x.a > 0.5).map((x) => x.plate)); if (!hit) return;
    const fl = hit.object.userData.fl as FloorG, lv = level();
    if (lv === "campus") events.onBuilding(fl.b);
    else if (lv === "building") { if (fl.b === view.b) events.onFloor(fl.b, fl.f); else events.onBuilding(fl.b); }
    else if (view.armed && fl.b === view.b && fl.f === view.f) { const p = frac(hit); events.onPlace(p.x, p.y); }
  }
  const onWheel = (e: WheelEvent) => { e.preventDefault(); zoom = clamp(zoom * (1 - e.deltaY * 0.001), 0.5, 4); };
  const onClickCapture = (e: MouseEvent) => { if (swallowClick) { swallowClick = false; e.stopPropagation(); e.preventDefault(); } };

  viewEl.addEventListener("pointerdown", onDown);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  viewEl.addEventListener("wheel", onWheel, { passive: false });
  viewEl.addEventListener("click", onClickCapture, true);
  const ro = new ResizeObserver(() => { size(); flush(); });
  ro.observe(viewEl);

  build(); aim(); Object.assign(cur, goal, { r: goal.r });
  raf = requestAnimationFrame(loop); flush();

  return {
    setView(v) {
      const key = [v.b, v.f, v.stacked, v.top].join();
      view = v;
      if (key !== aimKey) { aimKey = key; aim(); }
      flush();
    },
    setPins(next) { pins = next; build(); flush(); },
    setDark(d) { if (d === dark) return; dark = d; build(); flush(); },
    zoomBy(factor) { zoom = clamp(zoom * factor, 0.5, 4); },
    resetView() { aim(); },
    setQuality(q) { quality = q; size(); flush(); },
    dispose() {
      dead = true; cancelAnimationFrame(raf); ro.disconnect();
      viewEl.removeEventListener("pointerdown", onDown); window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", onUp);
      viewEl.removeEventListener("wheel", onWheel); viewEl.removeEventListener("click", onClickCapture, true);
      disposeScene(); renderer.dispose();
    },
  };
}
