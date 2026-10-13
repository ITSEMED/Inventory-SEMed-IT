/**
 * ฉากตู้ Rack 3 มิติของหน้า /network/racks/[rackId] — ตู้ 19 นิ้ว + อุปกรณ์ตามรุ่น + สาย + ปุ่ม HTML ที่วางทับตำแหน่งที่ฉายจากฉาก
 * ใช้ฝั่งเบราว์เซอร์เท่านั้น: src/components/network/rack-3d.tsx โหลดไฟล์นี้ด้วย dynamic import แล้วเรียก mountRackScene()
 * หน้าจอเป็นผู้ถือสถานะ (เครื่องที่ซูม พอร์ตที่เลือก ช่องดิสก์ที่เปิด) — ฉากแจ้งการกดผ่าน events แล้วรอคำสั่ง setView/setPort/setBay
 *
 * สายในฉาก: พอร์ตที่บันทึกว่า "ใช้งานอยู่" มีหัวสายเสียบ · สองพอร์ตในตู้เดียวกันที่บันทึกเครื่องปลายทางชี้หากัน = สายตรงระหว่างสองพอร์ต
 * · สวิตช์ที่มีแผงพักสายอยู่ใต้ติดกัน = สายแพตช์ลงพอร์ตเลขเดียวกันของแผง (ระบบยังไม่เก็บว่าพอร์ตไหนลงช่องไหนของแผง จึงถือว่าเลขตรงกัน)
 * · WAN ของเราเตอร์ที่มีแผงใยแก้วอยู่เหนือติดกัน = สายใยแก้วสีเหลืองขึ้นช่อง 1 ของแผง (ถือว่าเป็นช่อง 1 เช่นกัน)
 * · นอกนั้นสายวิ่งออกข้างตู้ด้านซ้าย (ผ่านที่จัดสายถ้ามีอยู่ใต้ติดกัน) — ไฟ Act กะพริบเป็นภาพประกอบ ระบบไม่ได้อ่านทราฟฟิกจริง
 * พอร์ตที่ติดธง sample = สายตัวอย่างของเครื่องที่ยังไม่ได้บันทึกพอร์ต (device-model.pure.ts → addSampleCables) วาดเหมือนสายจริง แต่ป้ายของปุ่มบอกว่าเป็นตัวอย่าง
 */
import * as THREE from "three";
import { MODEL_HEIGHT_U } from "../device-model.pure";
import { FIBER_PANEL_Y, PATCH_PANEL_Y, TOWER_SIZE, buildDevice, faceHeight, fiberPanelX, patchPanelX, type Bay, type LedRole, type SceneDevice, type ScenePortState } from "./devices";
import { RJH, RJW, SFH, SFW, createKit, type Led } from "./kit";

export type { SceneDevice, ScenePortState, SceneDisk, PortState } from "./devices";
export interface RackSceneInput { totalU: number; devices: SceneDevice[] }
export interface RackSceneEvents { onDevice(key: number): void; onPort(key: number, portNumber: number): void; onBay(key: number, slot: number): void }
export interface RackSceneHandle {
  /** ซูมเข้าเครื่อง (Asset.id) หรือ null = ทั้งตู้ */
  setView(key: number | null): void;
  setPort(portNumber: number | null): void;
  setBay(slot: number | null): void;
  dispose(): void;
}
interface Els { stage: HTMLElement; canvas: HTMLCanvasElement; overlay: HTMLElement }
/** x, z = ตำแหน่งกึ่งกลางหน้าเครื่องในตู้ (อุปกรณ์ในตู้ = 0, 0 · อุปกรณ์ข้างตู้ตั้งพื้นทางขวา) · W, H = ขนาดหน้าเครื่อง */
interface Dev extends SceneDevice { x: number; z: number; W: number; y: number; H: number; G: THREE.Group; bays: Bay[]; caps: THREE.Object3D[]; btn: HTMLButtonElement; portBtns: Map<number, HTMLButtonElement>; bayBtns: Map<number, HTMLButtonElement> }

const U = 44.45, FOV = 18, TOWER_X = 420, TOWER_PITCH = 250;
const ST_LABEL = { up: "ใช้งานอยู่", down: "ว่าง", bad: "เสีย/มีปัญหา" } as const;

export function mountRackScene(els: Els, input: RackSceneInput, events: RackSceneEvents, opts: { reduceMotion: boolean }): RackSceneHandle | null {
  let renderer: THREE.WebGLRenderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: els.canvas, antialias: true, alpha: true }); } catch { return null; }
  const reduce = opts.reduceMotion, { stage, overlay } = els;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; /* เงาคำนวณใหม่เฉพาะตอนของในฉากขยับ ไม่ใช่ทุกเฟรมที่ไฟกะพริบ */

  const RACK_U = Math.max(1, input.totalU), RH = RACK_U * U, FLOOR_Y = -RH / 2 - 30;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 10, 30000);
  const k = createKit(renderer);

  /* แสง: ภาพสะท้อนจากแผงไฟจำลอง (PMREM) + ไฟหลักทอดเงา + ไฟเสริม */
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.BoxGeometry(1400, 1400, 1400), new THREE.MeshBasicMaterial({ color: k.lin(0x1a1c20), side: THREE.BackSide })));
  const panel = (w: number, h: number, x: number, y: number, z: number, c: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: k.lin(c), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); envScene.add(m); };
  panel(700, 260, 0, 620, 260, 0xffffff); panel(320, 600, -640, 80, 300, 0x9fb4d4); panel(260, 420, 650, 0, 320, 0x565d68); panel(800, 400, 0, -160, 680, 0x30343a);
  const pmrem = new THREE.PMREMGenerator(renderer), envTex = pmrem.fromScene(envScene, 0.03).texture;
  scene.environment = envTex; 
  scene.add(new THREE.AmbientLight(0xffffff, 0.16 * Math.PI));
  { const fill = new THREE.DirectionalLight(k.lin(0xa9c4ff), 0.32 * Math.PI); fill.position.set(520, 120, 520); scene.add(fill); const rim = new THREE.DirectionalLight(0xffffff, 0.22 * Math.PI); rim.position.set(0, RH / 2 + 400, -80); scene.add(rim); }
  const key = new THREE.DirectionalLight(k.lin(0xfff4e6), 0.95 * Math.PI);
  key.position.set(-190, RH / 2 + 320, 640); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -420, right: 1100, top: RH / 2 + 120, bottom: -RH / 2 - 120, near: 50, far: 2400 + RH }); key.shadow.bias = -0.0008; key.shadow.radius = 6;
  scene.add(key);

  const rack = new THREE.Group(); scene.add(rack);
  k.flat(4000, 4, 2600, k.tex(0x08090a, 0.1, 0.85, k.speckB, 0.04), 0, FLOOR_Y - 2, -400, rack);

  /* ───── ตัวตู้: เสา 19 นิ้วมีรูสี่เหลี่ยม 3 รูต่อ U เลข U บนเสาซ้าย ฝาบนมีช่องระบาย ผนังหลังมืด ───── */
  const steel = k.tex(0x17191c, 0.6, 0.6, k.speckB, 0.1), dark = k.std(0x070809, 0.1, 0.95);
  for (const sx of [-1, 1]) {
    const s = k.rectShape(22, RH + 8);
    for (let u = 0; u < RACK_U; u++) for (const o of [6.35, 22.2, 38.1]) s.holes.push(k.rectPath(0, -RH / 2 + u * U + o, 9.4, 9.4));
    k.extrude(s, 3, steel, rack, -4.5).position.x = sx * 241; k.box(22, RH + 8, 2, dark, sx * 241, 0, -12, rack);
  }
  k.box(600, RH + 60, 2, dark, 0, 0, -420, rack);
  k.box(24, RH + 60, 420, steel, -288, 0, -210, rack); k.box(24, RH + 60, 420, steel, 288, 0, -210, rack);
  k.box(600, 26, 440, steel, 0, RH / 2 + 17, -200, rack); k.box(600, 26, 440, steel, 0, -RH / 2 - 17, -200, rack);
  { const m = k.print(rack, 600, 26, (g) => { g.fillStyle = "#040405"; for (let i = 0; i < 60; i++) { g.save(); g.translate(-230 + i * 7.8, 0); g.transform(1, 0, -0.5, 1, 0, 0); g.fillRect(-1.5, -9.5, 3, 19); g.restore(); } }, 20.2); m.position.y = RH / 2 + 17; }
  { const m = k.print(rack, 22, RH, (g, T) => { for (let u = 1; u <= RACK_U; u++) T(String(u), -8, -RH / 2 + (u - 0.5) * U, 4.2, "#9aa1a9", "center", "600"); }, -1.4, false); m.position.x = -241; }

  /* ───── อุปกรณ์ ───── */
  const yOfU = (u: number, h: number) => (u - 1 + h / 2 - RACK_U / 2) * U;
  const devs: Dev[] = [], statusLeds: Array<[Led, LedRole, number]> = [];
  let towers = 0;
  for (const d of input.devices) {
    const tower = d.beside ? TOWER_SIZE[d.model === "ups-tower" ? "ups-tower" : "tower"] : null;
    const h = MODEL_HEIGHT_U[d.model] ?? d.heightU, G = new THREE.Group(); rack.add(G);
    if (tower) G.position.set(TOWER_X + towers++ * TOWER_PITCH, FLOOR_Y + tower.H / 2, 80); else G.position.y = yOfU(d.startU, h);
    const own: SceneDevice = { ...d, heightU: h, ports: d.ports.map((p) => ({ ...p })) }; /* สำเนา — ฉากผูกไฟ LED ไว้กับพอร์ต ห้ามเขียนทับข้อมูลของหน้าจอ */
    const built = buildDevice(k, G, own);
    statusLeds.push(...built.leds);
    devs.push({ ...own, x: G.position.x, z: G.position.z, W: tower?.W ?? 482, y: G.position.y, H: tower?.H ?? faceHeight(h), G, bays: built.bays, caps: built.caps ?? [], btn: document.createElement("button"), portBtns: new Map(), bayBtns: new Map() });
  }
  const byKey = new Map(devs.map((d) => [d.key, d]));

  /* ───── หัวสายและสาย ───── */
  const cableMat = k.std(0x053a1e, 0, 0.6), bootMat = k.std(0x07482a, 0, 0.5), dacMat = k.std(0x0b0c0d, 0.15, 0.5), clear = k.std(0xeaf0f6, 0, 0.15, { transparent: true, opacity: 0.82 }), sfpBody = k.std(0xc9ced4, 0.9, 0.3), sfpTab = k.std(0x15171a, 0.2, 0.5), sfpTabTen = k.std(0x1d5fd0, 0.2, 0.5), fiberMat = k.std(0xe0b21c, 0, 0.5), scMat = k.std(0x1f9d57, 0, 0.45);
  const rjPlug = (G: THREE.Group, x: number, y: number, flip: boolean) => { k.box(10.6, 5.9, 12, clear, x, y + (flip ? 0.9 : -0.9), -2.4, G); k.box(9.4, 7.2, 9, bootMat, x, y + (flip ? 0.6 : -0.6), 7.6, G); };
  const plug = (G: THREE.Group, p: ScenePortState) => {
    if (p.type === "rj") rjPlug(G, p.x, p.y, p.flip);
    else { k.box(SFW - 2, SFH - 2, 14, sfpBody, p.x, p.y, -4.5, G); k.box(SFW - 3, 2.2, 3, p.ten ? sfpTabTen : sfpTab, p.x, p.y + 2.6, 3.6, G); k.box(8.5, 5.5, 8, dacMat, p.x, p.y - 0.4, 6.5, G); }
  };
  const tube = (pts: number[][], r: number, mat: THREE.Material) => { const t = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((a) => new THREE.Vector3(a[0], a[1], a[2])), false, "catmullrom", 0.45), 48, r, 10, false), mat); t.castShadow = true; rack.add(t); };
  {
    const below = (d: Dev, model: Dev["model"]) => devs.find((o) => o.model === model && o.startU + o.heightU === d.startU);
    const done = new Set<ScenePortState>();
    /* สายตรงระหว่างสองพอร์ตในตู้เดียวกันที่ชี้หากัน */
    for (const a of devs) for (const pa of a.ports) {
      if (pa.st === "down" || done.has(pa) || pa.peer == null) continue;
      const b = byKey.get(pa.peer); if (!b || b === a) continue;
      const pb = b.ports.find((q) => q.st !== "down" && !done.has(q) && q.peer === a.key); if (!pb) continue;
      done.add(pa); done.add(pb); plug(a.G, pa); plug(b.G, pb);
      const [hi, ph, lo, pl] = a.y >= b.y ? [a, pa, b, pb] : [b, pb, a, pa], ya = hi.y + ph.y, yb = lo.y + pl.y, mx = (ph.x + pl.x) / 2;
      const fiber = pa.type === "sfp" || pb.type === "sfp";
      tube([[ph.x, ya, 10.5], [ph.x, ya - 3, 22], [(ph.x * 2 + pl.x) / 3, ya - (ya - yb) * 0.3, 27], [mx, (ya + yb) / 2, 21], [(ph.x + pl.x * 2) / 3, yb + (ya - yb) * 0.3, 27], [pl.x, yb + 3, 22], [pl.x, yb, 10.5]], fiber ? 2.1 : 2.6, fiber ? dacMat : cableMat);
    }
    for (const d of devs) {
      const pp = d.model === "ruijie-nbs-24gt4" || d.model === "switch" ? below(d, "patch-panel") : undefined, cm = below(d, "cable-manager");
      const fp = d.model === "router" ? devs.find((o) => o.model === "fiber-panel" && o.startU === d.startU + d.heightU) : undefined;
      for (const p of d.ports) {
        if (p.st === "down" || done.has(p)) continue;
        const y0 = d.y + p.y, lane = ((p.n * 7) % 5) - 2;
        if (fp && p.n === 1) { /* สายใยแก้ว: WAN ของเราเตอร์ → ช่อง 1 ของแผงใยแก้วที่อยู่เหนือติดกัน (หัว SC/APC เขียว สายเหลือง ทิ้งโค้งหย่อนตามรัศมีดัดของใยแก้ว) */
          const px = fiberPanelX(1), py = fp.y + FIBER_PANEL_Y;
          k.box(SFW - 2, SFH - 2, 14, sfpBody, p.x, p.y, -4.5, d.G); k.box(SFW - 3, 2.2, 3, sfpTabTen, p.x, p.y + 2.6, 3.6, d.G); k.box(6, 5, 9, scMat, p.x, p.y - 0.4, 7, d.G);
          k.box(6.8, 9.8, 22, scMat, px, FIBER_PANEL_Y, 14, fp.G); k.box(3.4, 3.4, 9, fiberMat, px, FIBER_PANEL_Y, 29, fp.G);
          if (fp.caps[0]) fp.caps[0].visible = false;
          tube([[p.x, y0, 11], [p.x, y0 - 1, 24], [p.x - 26, y0 - 9, 38], [(p.x + px) / 2 - 12, y0 - 4, 44], [px + 34, (y0 + py) / 2 - 6, 46], [px + 6, py - 6, 44], [px, py, 33]], 1.15, fiberMat);
          continue;
        }
        plug(d.G, p);
        if (pp &&p.type === "rj" && p.n <= 24) { /* สายแพตช์สั้น: พอร์ตสวิตช์ n → พอร์ต n ของแผงพักสายใต้สวิตช์ */
          const px = patchPanelX(p.n), py = pp.y + PATCH_PANEL_Y;
          rjPlug(pp.G, px, PATCH_PANEL_Y, true);
          tube([[p.x, y0, 12], [p.x, y0 - 2, 23 + lane], [(p.x + px) / 2, (y0 + py) / 2 + 2, 30 + lane + (p.flip ? 0 : 6)], [px, py + 5, 23 + lane], [px, py, 12]], 2.6, cableMat);
        } else if (cm) { /* ลงที่จัดสายแล้ววิ่งผ่านห่วงออกข้างตู้ */
          const cy = cm.y + ((p.n % 3) - 1) * 6;
          tube([[p.x, y0, 12], [p.x, y0 - 2, 22], [p.x - 3, cm.y + 15, 26], [p.x - 18, cy, 19], [Math.min(p.x - 40, -150), cy, 17], [-205, cy, 16], [-262, cy, 2]], p.type === "sfp" ? 2.1 : 2.6, p.type === "sfp" ? dacMat : cableMat);
        } else { /* ไม่มีที่จัดสาย: เดินชิดขอบล่างของเครื่องตัวเองแล้วออกข้างตู้ */
          const ey = d.y - d.H / 2 + 2 + (lane + 2) * 0.9;
          tube([[p.x, y0, 12], [p.x, y0 - 2, 22 + lane], [p.x - 8, ey + 3, 26 + lane], [p.x - 26, ey, 21 + lane], [Math.min(p.x - 60, -190), ey, 18], [-236, ey, 14], [-264, ey, 2]], p.type === "sfp" ? 2.1 : 2.6, p.type === "sfp" ? dacMat : cableMat);
        }
      }
    }
  }

  /* กรอบเน้นพอร์ตที่เลือก */
  const hl = new THREE.Group(); hl.visible = false;
  { const m = new THREE.MeshBasicMaterial({ color: k.lin(0x5aa0ff) }); for (const [w, h, x, y] of [[16.4, 0.7, 0, 7.4], [16.4, 0.7, 0, -7.4], [0.7, 15.5, 8.2, 0], [0.7, 15.5, -8.2, 0]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.5), m); b.position.set(x, y, 2.6); hl.add(b); } }

  /* ───── ปุ่ม HTML (กดได้ด้วยเมาส์ นิ้ว และคีย์บอร์ด) ───── */
  const uRange = (d: Dev) => d.beside ? "ข้างตู้" : `U${d.startU}${d.heightU > 1 ? `–U${d.startU + d.heightU - 1}` : ""}`;
  const mkBtn = (label: string, pressed: boolean | null, onClick: () => void) => {
    const b = document.createElement("button"); b.type = "button"; b.setAttribute("aria-label", label); b.title = label; if (pressed !== null) b.setAttribute("aria-pressed", String(pressed));
    b.addEventListener("click", onClick); overlay.appendChild(b); return b;
  };
  for (const d of devs) {
    d.btn = mkBtn(`เปิด ${d.assetId} ${d.name} ตำแหน่ง ${uRange(d)}`, null, () => events.onDevice(d.key));
    for (const p of d.ports) d.portBtns.set(p.n, mkBtn(`${d.name} พอร์ต ${p.name} — ${p.sample ? "สายตัวอย่าง ยังไม่ได้บันทึกพอร์ตนี้" : ST_LABEL[p.st]}`, false, () => events.onPort(d.key, p.n)));
    for (const b of d.bays) d.bayBtns.set(b.slot, mkBtn(`ช่องดิสก์ ${b.slot} — ${b.hasDisk ? "มีดิสก์ กดเพื่อดึงถาดออกมาดู" : "ว่าง"}`, false, () => events.onBay(d.key, b.slot)));
  }

  /* ───── กล้องและมุมมอง ───── */
  let view: Dev | null = null, port: ScenePortState | null = null, bay: Bay | null = null, dirty = true, tx = 0, ty = 0, rx = 0, ry = 0, last = 0, raf = 0, dead = false, visible = true, lastW = 0, lastH = 0;
  const cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), toPos: new THREE.Vector3(), toLook: new THREE.Vector3() };
  const fit = (target: THREE.Vector3, w: number, h: number, pitch: number) => {
    const a = stage.clientWidth / Math.max(1, stage.clientHeight), t = Math.tan((FOV * Math.PI) / 360), dist = Math.max(h / 2 / t, w / 2 / (t * a));
    cam.toLook.copy(target); cam.toPos.set(target.x, target.y + dist * Math.sin(pitch), target.z + dist * Math.cos(pitch));
  };
  const refit = (jump: boolean) => {
    const right = towers ? TOWER_X + (towers - 1) * TOWER_PITCH + 145 : 350;
    if (!view) fit(new THREE.Vector3((right - 350) / 2, 2, 0), right + 350, RH + 104, 0.1);
    else if (view.beside) fit(new THREE.Vector3(view.x, view.y + 2, view.z), view.W + 130, view.H + 30, 0.05);
    else if (bay) fit(new THREE.Vector3(bay.x * 0.35, view.y + 6, 80), 520, view.H + 150, 0.52);
    else fit(new THREE.Vector3(0, view.y + 4, 0), 500, view.H + 96, 0.13);
    if (jump || reduce) { cam.pos.copy(cam.toPos); cam.look.copy(cam.toLook); }
    dirty = true;
  };
  const v = new THREE.Vector3();
  const project = (x: number, y: number, z: number): [number, number] => { v.set(x, y, z).applyMatrix4(rack.matrixWorld).project(camera); return [(v.x * 0.5 + 0.5) * stage.clientWidth, (-v.y * 0.5 + 0.5) * stage.clientHeight]; };
  const place = (b: HTMLButtonElement, x: number, y: number, w: number, h: number) => { b.hidden = false; b.style.left = `${x - w / 2}px`; b.style.top = `${y - h / 2}px`; b.style.width = `${w}px`; b.style.height = `${h}px`; };
  const layout = () => {
    rack.updateMatrixWorld();
    for (const d of devs) {
      if (!view) { const [x0, y0] = project(d.x - d.W / 2, d.y + d.H / 2, d.z), [x1, y1] = project(d.x + d.W / 2, d.y - d.H / 2, d.z); /* เตี้ยกว่า 44px เล็กน้อย = ขยายพื้นที่กดให้ถึง · เตี้ยกว่านั้น (ตู้สูง/จอแคบ) = พื้นที่กดเท่าตัวเครื่อง เพราะขยายแล้วจะทับเครื่องข้างเคียง — ชี้และกดในภาพได้ทุกเครื่อง (ผู้ใช้ขอ 2569-10-13) รายการข้างภาพเป็นทางกดขนาดเต็ม · เล็กกว่า 10px ซ่อน */ const h = y1 - y0; if (h < 10) d.btn.hidden = true; else place(d.btn, (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, h >= 36 ? Math.max(44, h) : h); } else d.btn.hidden = true;
      const on = view === d;
      for (const p of d.ports) {
        const b = d.portBtns.get(p.n); if (!b) continue;
        if (!on || bay) { b.hidden = true; continue; }
        const [cx, cy] = project(p.x, d.y + p.y, 0), [ex] = project(p.x + 1, d.y + p.y, 0), s = ex - cx, w = Math.max(44, (p.type === "rj" ? RJW : SFW) * s + 4), h = Math.max(44, (p.type === "rj" ? RJH : SFH) * s + 4);
        /* สองแถวชิดกัน: ดันปุ่มแถวบนขึ้นและแถวล่างลง ไม่ให้ปุ่มขนาด 44px ซ้อนกัน */
        const twin = d.ports.find((q) => q !== p && Math.abs(q.x - p.x) < 1), gap = twin ? Math.abs(twin.y - p.y) * s : h, shift = twin && gap < h ? ((h - gap) / 2) * (p.y > twin.y ? -1 : 1) : 0;
        place(b, cx, cy + shift, w, h);
      }
      for (const y of d.bays) {
        const b = d.bayBtns.get(y.slot); if (!b) continue;
        if (!on) { b.hidden = true; continue; }
        const [x0, y0] = project(y.x - y.w / 2, d.y + y.y + y.h / 2, y.z), [x1, y1] = project(y.x + y.w / 2, d.y + y.y - y.h / 2, y.z);
        place(b, (x0 + x1) / 2, (y0 + y1) / 2, Math.max(44, x1 - x0), Math.max(44, y1 - y0));
      }
    }
  };

  const resize = () => {
    const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return;
    lastW = w; lastH = h;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); refit(true);
    if (document.hidden) draw(performance.now(), true);
  };
  const ro = new ResizeObserver(resize); ro.observe(stage);
  const io = new IntersectionObserver((e) => { visible = e[0]?.isIntersecting ?? true; dirty = true; }); io.observe(stage);
  const onMove = (e: PointerEvent) => { if (reduce || e.pointerType !== "mouse") return; const r = stage.getBoundingClientRect(), amt = view ? 0.035 : 0.09; tx = ((e.clientX - r.left) / r.width - 0.5) * amt; ty = ((e.clientY - r.top) / r.height - 0.5) * amt * 0.5; };
  const onLeave = () => { tx = 0; ty = 0; };
  stage.addEventListener("pointermove", onMove); stage.addEventListener("pointerleave", onLeave);

  /* still = วาดภาพนิ่งทันที (กล้องและถาดกระโดดไปปลายทาง) — ใช้เมื่อแท็บอยู่เบื้องหลัง ซึ่งเบราว์เซอร์หยุด requestAnimationFrame ไว้ ภาพจึงไม่ค้างอยู่ที่มุมมองเก่า */
  const draw = (t: number, still: boolean) => {
    const snap = reduce || still;
    let sliding = false;
    for (const d of devs) for (const y of d.bays) { const to = y === bay ? 168 : 0; if (Math.abs(to - y.z) > 0.3) { y.z = snap ? to : y.z + (to - y.z) * 0.14; sliding = true; } else y.z = to; y.tray.position.z = y.z; }
    if (still) { cam.pos.copy(cam.toPos); cam.look.copy(cam.toLook); dirty = true; }
    const flying = cam.pos.distanceToSquared(cam.toPos) > 0.5 || cam.look.distanceToSquared(cam.toLook) > 0.5, moving = sliding || flying || Math.abs(tx - ry) > 0.0005 || Math.abs(ty - rx) > 0.0005;
    if (reduce && !dirty && !sliding) return;
    if (!still && !moving && !dirty && t - last < 45) return;
    last = t;
    cam.pos.lerp(cam.toPos, 0.14); cam.look.lerp(cam.toLook, 0.14); camera.position.copy(cam.pos); camera.lookAt(cam.look); camera.updateMatrixWorld(); /* layout() ฉายตำแหน่งปุ่มด้วยเมทริกซ์ของกล้อง — ต้องเป็นของเฟรมนี้ ไม่งั้นตอนกล้องกระโดด (ลดการเคลื่อนไหว/แท็บเบื้องหลัง) ปุ่มค้างที่มุมมองเก่า */
    ry += (tx - ry) * 0.12; rx += (ty - rx) * 0.12; rack.rotation.set(rx, ry, 0);
    const s = t / 1000, on = !reduce;
    for (const [l, role, n] of statusLeds) l.set(role === "off" ? 0 : role === "on" ? 1 : role === "alarm" ? (!on || s % 1.2 < 0.66 ? 1 : 0.1) : role === "hb" ? (!on || !(s % 2.4 > 1.7 && s % 0.34 > 0.17) ? 1 : 0.15) : !on || Math.sin(s * (5 + (n % 5)) + n) > 0.2 ? 1 : 0.1);
    for (const d of devs) for (const p of d.ports) {
      if (p.st === "down") { p.link?.set(0); p.act?.set(0); continue; }
      if (p.st === "bad") { p.link?.set(0); p.act?.set(!on || s % 1.6 < 0.9 ? 1 : 0.08); continue; }
      p.link?.set(1); p.act?.set(!on || Math.sin(s * (6 + (p.n % 5) * 2) + p.n) + Math.sin(s * 2.3 + p.n * 2) > 0.2 ? 1 : 0.06);
    }
    if (moving || dirty) layout();
    renderer.shadowMap.needsUpdate = moving || dirty;
    renderer.render(scene, camera); dirty = false;
  };
  const frame = (t: number) => {
    if (dead) return;
    raf = requestAnimationFrame(frame);
    if (!document.hidden && visible) draw(t, false);
  };
  const flush = () => {
    if (!document.hidden) return;
    if (stage.clientWidth !== lastW || stage.clientHeight !== lastH) resize(); else draw(performance.now(), true);
  };
  resize(); raf = requestAnimationFrame(frame);

  const mark = (m: Map<number, HTMLButtonElement> | undefined, n: number | null) => m?.forEach((b, key) => b.setAttribute("aria-pressed", String(key === n)));
  return {
    setView(keyOrNull) {
      const next = keyOrNull == null ? null : byKey.get(keyOrNull) ?? null;
      if (next === view) return;
      view = next; port = null; bay = null; hl.visible = false; hl.removeFromParent();
      for (const d of devs) { mark(d.portBtns, null); mark(d.bayBtns, null); }
      refit(false); flush();
    },
    setPort(n) {
      port = view && n != null ? view.ports.find((p) => p.n === n) ?? null : null;
      if (view) mark(view.portBtns, port?.n ?? null);
      hl.removeFromParent(); hl.visible = !!port;
      if (view && port) { view.G.add(hl); hl.position.set(port.x, port.y, 0); hl.scale.set(port.type === "sfp" ? 1.05 : 1, port.type === "sfp" ? 0.85 : 1, 1); }
      dirty = true; flush();
    },
    setBay(slot) {
      bay = view && slot != null ? view.bays.find((b) => b.slot === slot) ?? null : null;
      if (view) mark(view.bayBtns, bay?.slot ?? null);
      refit(false); flush();
    },
    dispose() {
      dead = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
      stage.removeEventListener("pointermove", onMove); stage.removeEventListener("pointerleave", onLeave);
      overlay.replaceChildren();
      const seen = new Set<THREE.Material>();
      scene.traverse((o) => {
        const m = o as THREE.Mesh; m.geometry?.dispose?.();
        for (const mat of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) {
          if (seen.has(mat)) continue; seen.add(mat);
          for (const val of Object.values(mat)) if (val instanceof THREE.Texture) val.dispose();
          mat.dispose();
        }
      });
      envTex.dispose(); pmrem.dispose(); renderer.dispose(); renderer.forceContextLoss();
    },
  };
}
