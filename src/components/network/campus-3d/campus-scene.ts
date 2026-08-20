import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { TYPES, type SceneBuilding, type SceneDevice, type DeviceType, type DeviceStatus } from "./scene-data";

export type SceneView = "campus" | "building" | "floor";
export type SceneSnapshot = {
  view: SceneView;
  buildingId: string | null;
  floorId: number | null;
  deviceId: string | null;
  search: string;
  types: Record<string, boolean>;
  statuses: Record<string, boolean>;
  showPaths: boolean;
  showLabels: boolean;
};
export type HoverPayload = { title: string; lines: string[] } | null;

export type QualityTier = "high" | "balanced" | "low";
export type QualitySetting = QualityTier | "auto";

type Opts = {
  reduced: boolean;
  quality?: QualitySetting;
  onState: (s: SceneSnapshot) => void;
  onHover: (p: HoverPayload, clientX: number, clientY: number) => void;
  onQuality?: (t: QualityTier) => void;
};

const CFG = { thick: 1.7, gap: 3.1 };

/** เดาระดับคุณภาพเริ่มต้นจากสเปกเครื่อง (เครื่องแรง+จอไม่ retina → high, ไม่งั้น balanced) */
function detectTier(): QualityTier {
  const dpr = (typeof devicePixelRatio !== "undefined" ? devicePixelRatio : 1) || 1;
  const cores = (typeof navigator !== "undefined" ? navigator.hardwareConcurrency : 4) || 4;
  return cores >= 8 && dpr <= 1.5 ? "high" : "balanced";
}

/** three.js digital-twin campus — port จากไฟล์ต้นฉบับ, ป้อนข้อมูลจริง, ดูอย่างเดียว */
export class CampusScene {
  private cont: HTMLElement;
  private buildings: SceneBuilding[];
  private opts: Opts;

  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private renderer!: THREE.WebGLRenderer;
  private controls!: OrbitControls;
  private raycaster = new THREE.Raycaster();
  private mouse = new THREE.Vector2();
  private clock = new THREE.Clock();
  private grid!: THREE.GridHelper;

  private buildings3d: Record<string, { def: SceneBuilding; group: THREE.Group; slabs: Slab[]; explode: number; extras: { o: THREE.Mesh | THREE.LineSegments; glass: boolean }[] }> = {};
  private markerLayers: THREE.Group[] = [];
  private markerMeshes: THREE.Sprite[] = [];
  private pathLines: THREE.Line[] = [];
  private roomLabels: THREE.Sprite[] = [];
  private floorLabelTex: THREE.Texture[] = [];
  private hoverBuilding: string | null = null;
  private transition: { fp: THREE.Vector3; tp: THREE.Vector3; ft: THREE.Vector3; tt: THREE.Vector3; t: number } | null = null;
  private _hoverDev: string | null = null;
  private _raf = 0;
  private composer?: EffectComposer;
  private bloom?: UnrealBloomPass;
  private envRT?: THREE.WebGLRenderTarget;
  private reflector?: Reflector;
  private flatGround?: THREE.Mesh;
  private d1?: THREE.DirectionalLight;
  private quality: QualityTier = "balanced";
  private labelScale = 1;  // ขนาดตัวอักษรชื่อห้อง (ผู้ใช้ปรับได้)
  private autoQuality = true;
  private _lastT = 0;
  private _frameEMA = 16;
  private _slowMs = 0;
  private _onResize = () => {};
  private _onVis = () => {};
  private _iconTex: Partial<Record<DeviceType, THREE.CanvasTexture>> = {};
  private _ringTex: THREE.CanvasTexture | null = null;
  private _packetTex: THREE.CanvasTexture | null = null;
  private _persistTex: THREE.Texture[] = [];
  private buildingLabels: THREE.Sprite[] = [];
  private cableLines: THREE.Line[] = [];
  private packets: { s: THREE.Sprite; curve: THREE.QuadraticBezierCurve3; speed: number; off: number }[] = [];
  // ── galaxy nebula backdrop + ดาวระยิบระยับ ──
  private bgTex?: THREE.CanvasTexture;
  private skyGroup?: THREE.Group;          // หมุนทั้งพื้นหลัง (ดาว + เมฆ) → ลอยช้าๆ
  private starPts?: THREE.Points;
  private starMat?: THREE.ShaderMaterial;
  private nebulaSprites: THREE.Sprite[] = [];
  private nebulaTex: THREE.CanvasTexture[] = [];

  state: SceneSnapshot;

  constructor(container: HTMLElement, buildings: SceneBuilding[], opts: Opts) {
    this.cont = container;
    this.buildings = buildings;
    this.opts = opts;
    const t: Record<string, boolean> = {}; Object.keys(TYPES).forEach((k) => (t[k] = true));
    this.state = { view: "campus", buildingId: null, floorId: null, deviceId: null, search: "", types: t, statuses: { online: true, warning: true, offline: true }, showPaths: false, showLabels: true };
    const setting = opts.quality ?? "auto";
    this.autoQuality = setting === "auto";
    this.quality = setting === "auto" ? detectTier() : setting;
    this.init();
  }

  private setState(p: Partial<SceneSnapshot>) { this.state = { ...this.state, ...p }; this.opts.onState(this.state); }

  private getBuilding(id: string) { return this.buildings.find((b) => b.id === id); }
  floorDevices(bid: string, fid: number): SceneDevice[] { const b = this.getBuilding(bid); return b ? b.devices.filter((d) => d.floor === fid) : []; }

  private init() {
    const cont = this.cont;
    const W = cont.clientWidth || 800, H = cont.clientHeight || 600;
    const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0x060a08, 0.0032);
    const cam = new THREE.PerspectiveCamera(45, W / H, 0.5, 2000); cam.position.set(-58, 46, 66);
    const rend = new THREE.WebGLRenderer({ antialias: true, alpha: true }); rend.setSize(W, H); rend.setPixelRatio(Math.min(devicePixelRatio, 2)); rend.setClearColor(0x000000, 0);
    // ── premium output: sRGB + ACES filmic tone mapping + soft shadows ──
    rend.outputColorSpace = THREE.SRGBColorSpace;
    rend.toneMapping = THREE.ACESFilmicToneMapping;
    rend.toneMappingExposure = 1.15;
    rend.shadowMap.enabled = true;
    rend.shadowMap.type = THREE.PCFSoftShadowMap;
    rend.shadowMap.autoUpdate = false; // เงา static — คำนวณเมื่อจำเป็นเท่านั้น (setQuality/ตอนสร้าง)
    cont.appendChild(rend.domElement);
    const ctr = new OrbitControls(cam, rend.domElement); ctr.enableDamping = true; ctr.dampingFactor = 0.07; ctr.maxPolarAngle = Math.PI / 2 - 0.04; ctr.minDistance = 14; ctr.maxDistance = 180; ctr.target.set(0, 6, 0);
    scene.add(new THREE.AmbientLight(0x1d3a2e, 1.0));
    scene.add(new THREE.HemisphereLight(0x2f8f6a, 0x050a07, 0.7));
    const d1 = new THREE.DirectionalLight(0xeafff4, 1.5); d1.position.set(40, 90, 30);
    d1.castShadow = true; d1.shadow.mapSize.set(2048, 2048);
    const sc = d1.shadow.camera as THREE.OrthographicCamera; sc.left = -90; sc.right = 90; sc.top = 90; sc.bottom = -90; sc.near = 1; sc.far = 320;
    d1.shadow.bias = -0.0004; d1.shadow.normalBias = 0.6; scene.add(d1); this.d1 = d1;
    const p1 = new THREE.PointLight(0x10b981, 2.2, 160); p1.position.set(-30, 20, 20); scene.add(p1);
    const p2 = new THREE.PointLight(0x0e9e73, 1.4, 140); p2.position.set(30, 10, -20); scene.add(p2);
    const grid = new THREE.GridHelper(300, 120, 0x14603f, 0x0c2a1e); grid.position.y = -0.05; scene.add(grid); this.grid = grid;
    // ── พื้นเรียบ (ถาวร) + พื้นสะท้อน (เปิดเฉพาะ high) + ตัวรับเงานุ่ม ──
    const gp = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.MeshBasicMaterial({ color: 0x081a13, transparent: true, opacity: 0.85, depthWrite: false })); gp.rotation.x = -Math.PI / 2; gp.position.y = -0.17; scene.add(gp); this.flatGround = gp;
    try {
      const refl = new Reflector(new THREE.PlaneGeometry(300, 300), {
        color: 0x07160f, textureWidth: 512, textureHeight: 512, clipBias: 0.003,
      });
      refl.rotation.x = -Math.PI / 2; refl.position.y = -0.16; scene.add(refl); this.reflector = refl;
    } catch { /* Reflector ไม่รองรับ → ใช้พื้นเรียบอย่างเดียว */ }
    const shadowCatcher = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ opacity: 0.34 })); shadowCatcher.rotation.x = -Math.PI / 2; shadowCatcher.position.y = -0.08; shadowCatcher.receiveShadow = true; scene.add(shadowCatcher);

    this.scene = scene; this.camera = cam; this.renderer = rend; this.controls = ctr;

    // ── environment reflections (PMREM) + bloom composer ──
    try {
      const pmrem = new THREE.PMREMGenerator(rend);
      this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = this.envRT.texture;
      pmrem.dispose();
    } catch { /* env ไม่รองรับ → ข้าม */ }
    try {
      const composer = new EffectComposer(rend);
      composer.addPass(new RenderPass(scene, cam));
      const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.55, 0.55, 0.78);
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
      this.composer = composer; this.bloom = bloom;
    } catch { /* postprocessing ไม่รองรับ → ใช้ renderer ปกติ */ }

    this.buildGalaxy();
    this.buildBuildings();
    this.buildCampusExtras();
    this.setQuality(this.quality, true); // ปรับตามระดับที่เลือก + คำนวณเงาครั้งแรก

    rend.domElement.addEventListener("mousemove", this.onMove);
    rend.domElement.addEventListener("click", this.onClick);
    this._onResize = () => { const w = cont.clientWidth, h = cont.clientHeight; if (!w || !h) return; cam.aspect = w / h; cam.updateProjectionMatrix(); rend.setSize(w, h); this.composer?.setSize(w, h); this.bloom?.setSize(w, h); rend.shadowMap.needsUpdate = true; };
    window.addEventListener("resize", this._onResize);
    // หยุดเรนเดอร์เมื่อสลับแท็บ (ประหยัด + กันกระตุกตอนกลับมา)
    this._onVis = () => {
      if (document.hidden) { cancelAnimationFrame(this._raf); this._raf = 0; }
      else if (!this._raf) { this._lastT = this.clock.getElapsedTime(); this.animate(); }
    };
    document.addEventListener("visibilitychange", this._onVis);
    this._lastT = this.clock.getElapsedTime();
    this.animate();
  }

  /** ปรับระดับคุณภาพแบบ toggle ถูกๆ (ไม่ teardown) */
  setQuality(tier: QualityTier, silent = false) {
    this.quality = tier;
    const rend = this.renderer;
    const dprCap = tier === "high" ? 2 : tier === "balanced" ? 1.5 : 1;
    rend.setPixelRatio(Math.min(typeof devicePixelRatio !== "undefined" ? devicePixelRatio : 1, dprCap));
    const w = this.cont.clientWidth || 800, h = this.cont.clientHeight || 600;
    rend.setSize(w, h); this.composer?.setSize(w, h); this.bloom?.setSize(w, h);
    // เงา
    rend.shadowMap.enabled = tier !== "low";
    if (this.d1) {
      const size = tier === "high" ? 2048 : 1024;
      if (this.d1.shadow.mapSize.width !== size) {
        this.d1.shadow.mapSize.set(size, size);
        this.d1.shadow.map?.dispose();
        this.d1.shadow.map = null as unknown as THREE.WebGLRenderTarget;
      }
    }
    rend.shadowMap.needsUpdate = true;
    // พื้นสะท้อน — เปิดเฉพาะ high (culled = ไม่เรนเดอร์กระจก)
    if (this.reflector) this.reflector.visible = tier === "high";
    // bloom
    if (this.bloom) { this.bloom.enabled = tier !== "low"; this.bloom.strength = tier === "high" ? 0.55 : 0.4; }
    if (!silent) this.opts.onQuality?.(tier);
  }

  /** ตั้งค่าที่ผู้ใช้เลือก: auto (เปิด auto-degrade) หรือระดับตายตัว */
  applySetting(setting: QualitySetting) {
    this.autoQuality = setting === "auto";
    this._slowMs = 0; this._frameEMA = 16;
    this.setQuality(setting === "auto" ? detectTier() : setting);
  }

  /** พื้นหลัง galaxy nebula (ไล่เฉด) + เมฆแก๊ส + ดาวระยิบระยับลอยไปมา */
  private buildGalaxy() {
    // ── พื้นหลัง: ไล่เฉด galaxy (ม่วงเข้มบน → น้ำเงิน → ดำอวกาศล่าง) ──
    const BG = 1024, bc = document.createElement("canvas"); bc.width = bc.height = BG; const bx = bc.getContext("2d")!;
    const lg = bx.createLinearGradient(0, 0, 0, BG);
    lg.addColorStop(0, "#04120c"); lg.addColorStop(0.34, "#06301f"); lg.addColorStop(0.62, "#041a12"); lg.addColorStop(1, "#030806");
    bx.fillStyle = lg; bx.fillRect(0, 0, BG, BG);
    // แต้มแก๊สนุ่มๆ ลงบนพื้นหลังให้ดูมีมิติ (ตำแหน่งคงที่ — ไม่ใช้ Math.random)
    const blobs: [number, number, number, string][] = [
      [0.24, 0.30, 0.42, "rgba(16,185,129,0.22)"], [0.74, 0.22, 0.36, "rgba(52,211,153,0.20)"],
      [0.60, 0.66, 0.44, "rgba(13,148,136,0.16)"], [0.34, 0.78, 0.34, "rgba(110,231,183,0.12)"],
    ];
    for (const [px, py, pr, col] of blobs) {
      const g = bx.createRadialGradient(px * BG, py * BG, 0, px * BG, py * BG, pr * BG);
      g.addColorStop(0, col); g.addColorStop(1, "rgba(0,0,0,0)"); bx.fillStyle = g; bx.fillRect(0, 0, BG, BG);
    }
    const bg = new THREE.CanvasTexture(bc); bg.colorSpace = THREE.SRGBColorSpace; bg.mapping = THREE.EquirectangularReflectionMapping;
    this.scene.background = bg; this.bgTex = bg;

    // กลุ่มพื้นหลัง — หมุนช้าๆ ให้ดาว/เมฆลอยไปมา
    const sky = new THREE.Group(); this.scene.add(sky); this.skyGroup = sky;

    // ── เมฆ nebula (sprite radial-gradient, additive) วางไกลด้านหลัง ──
    const cloudCols = ["16,185,129", "52,211,153", "13,148,136", "110,231,183", "5,150,105"];
    const cloudDef: [number, number, number, number, number][] = [
      // x, y, z, scale, colorIndex
      [-260, 90, -420, 340, 0], [300, 140, -360, 300, 1], [-120, -40, -460, 380, 2],
      [340, -60, -300, 260, 3], [80, 200, -440, 320, 4], [-360, 30, -260, 240, 1],
    ];
    for (const [x, y, z, sc, ci] of cloudDef) {
      const CS = 256, cc = document.createElement("canvas"); cc.width = cc.height = CS; const cx = cc.getContext("2d")!;
      const g = cx.createRadialGradient(CS / 2, CS / 2, 0, CS / 2, CS / 2, CS / 2);
      g.addColorStop(0, `rgba(${cloudCols[ci]},0.5)`); g.addColorStop(0.4, `rgba(${cloudCols[ci]},0.18)`); g.addColorStop(1, `rgba(${cloudCols[ci]},0)`);
      cx.fillStyle = g; cx.fillRect(0, 0, CS, CS);
      const tex = new THREE.CanvasTexture(cc); this.nebulaTex.push(tex);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, opacity: 0.28, fog: false }));
      sp.position.set(x, y, z); sp.scale.set(sc, sc, 1); sp.renderOrder = -5; sky.add(sp); this.nebulaSprites.push(sp);
    }

    // ── ดาวระยิบระยับ (Points + twinkle shader) ──
    const N = this.quality === "high" ? 2500 : this.quality === "balanced" ? 1500 : 700;
    const pos = new Float32Array(N * 3), aScale = new Float32Array(N), aPhase = new Float32Array(N), col = new Float32Array(N * 3);
    const starTints = [[1, 1, 1], [0.7, 0.82, 1], [0.85, 0.7, 1], [0.6, 0.9, 1]];
    // กระจายบนเปลือกทรงกลม (รัศมี 400–900) แบบ deterministic (ไม่ใช้ Math.random)
    for (let i = 0; i < N; i++) {
      const a = i * 2.399963229728653;              // golden angle
      const yv = 1 - (i / (N - 1)) * 2;             // -1..1
      const rxz = Math.sqrt(Math.max(0, 1 - yv * yv));
      const r = 400 + ((i * 137.0) % 500);
      pos[i * 3] = Math.cos(a) * rxz * r; pos[i * 3 + 1] = yv * r * 0.7 + 60; pos[i * 3 + 2] = Math.sin(a) * rxz * r;
      aScale[i] = 1.2 + ((i * 53) % 100) / 40;      // 1.2..3.7
      aPhase[i] = (i * 0.61803398875) % (Math.PI * 2);
      const tint = starTints[i % starTints.length]; col[i * 3] = tint[0]; col[i * 3 + 1] = tint[1]; col[i * 3 + 2] = tint[2];
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aScale", new THREE.BufferAttribute(aScale, 1));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(aPhase, 1));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uPixelRatio: { value: Math.min(typeof devicePixelRatio !== "undefined" ? devicePixelRatio : 1, 2) }, uTwinkle: { value: this.opts.reduced ? 0.25 : 1 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      vertexShader: `
        attribute float aScale; attribute float aPhase; attribute vec3 color; varying vec3 vColor; varying float vTw;
        uniform float uTime; uniform float uPixelRatio; uniform float uTwinkle;
        void main() {
          vColor = color;
          float tw = 0.55 + 0.45 * sin(uTime * 1.8 + aPhase);
          vTw = mix(1.0, tw, uTwinkle);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aScale * uPixelRatio * (2.2 + 1.6 * vTw) * (300.0 / -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying vec3 vColor; varying float vTw;
        void main() {
          vec2 d = gl_PointCoord - vec2(0.5);
          float r = length(d);
          float a = smoothstep(0.5, 0.0, r);
          a *= a;
          gl_FragColor = vec4(vColor, a * vTw);
        }`,
    });
    const pts = new THREE.Points(geo, mat); pts.renderOrder = -4; pts.frustumCulled = false; sky.add(pts);
    this.starPts = pts; this.starMat = mat;
  }

  private buildBuildings() {
    const { thick } = CFG;
    // ผิวด้าน (matte) ลดการสะท้อน/แสงวาบ เพื่อให้เห็นเส้นกรอบ/เส้นห้อง/หมุดชัดขึ้น
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x0b241b, metalness: 0.0, roughness: 0.55, transmission: 0.3, transparent: true, opacity: 0.5, ior: 1.3, clearcoat: 0, envMapIntensity: 0.25, side: THREE.DoubleSide });
    const edgeMat = () => new THREE.LineBasicMaterial({ color: 0x2f8f6a, transparent: true, opacity: 0.5 });
    const facMat = () => new THREE.LineBasicMaterial({ color: 0x136e4e, transparent: true, opacity: 0.22 });
    this.buildings.forEach((def) => {
      const group = new THREE.Group(); group.position.set(...def.pos); group.userData = { buildingId: def.id };
      const slabs: Slab[] = []; const extras: { o: THREE.Mesh | THREE.LineSegments; glass: boolean }[] = [];
      for (let f = 0; f < def.floors; f++) {
        const sg = new THREE.Group(); sg.userData = { buildingId: def.id, floorId: f }; sg.position.y = f * thick;
        const boxes: THREE.Mesh[] = [], edges: THREE.Object3D[] = [];
        def.foot.forEach((part) => {
          const geo = new THREE.BoxGeometry(part.w, thick * 0.92, part.d);
          const m = new THREE.Mesh(geo, glass.clone()); m.position.set(part.x, thick * 0.5, part.z); m.castShadow = true; m.receiveShadow = true; m.userData = { buildingId: def.id, floorId: f, pick: true }; sg.add(m); boxes.push(m);
          const eg = new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat()); eg.position.copy(m.position); sg.add(eg); edges.push(eg);
          const fac = this.facadeLines(part, thick * 0.92); (fac.material as THREE.Material).dispose?.(); fac.material = facMat(); fac.position.copy(m.position); sg.add(fac); edges.push(fac);
        });
        group.add(sg); slabs.push({ group: sg, boxes, edges, floorId: f });
      }
      const top = slabs[slabs.length - 1]; const rp = def.foot[0];
      const roof = this.makeRoof(rp, thick, glass); roof.meshes.forEach((o) => { top.group.add(o); top.boxes.push(o); }); roof.lines.forEach((o) => { top.group.add(o); top.edges.push(o); });
      const ent = this.makeEntrance(rp, thick, glass); ent.meshes.forEach((o) => { slabs[0].group.add(o); slabs[0].boxes.push(o); }); ent.lines.forEach((o) => { slabs[0].group.add(o); slabs[0].edges.push(o); });
      def.foot.forEach((part) => {
        const geo = new THREE.BoxGeometry(part.w + 2.2, 1.4, part.d + 2.2); const m = new THREE.Mesh(geo, glass.clone()); m.material.opacity = 0.35; m.position.set(part.x, -0.7, part.z); group.add(m); extras.push({ o: m, glass: true });
        const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0x136e4e, transparent: true, opacity: 0.4 })); e.position.copy(m.position); group.add(e); extras.push({ o: e, glass: false });
      });
      this.scene.add(group);
      this.buildings3d[def.id] = { def, group, slabs, explode: 0, extras };
    });
  }

  private facadeLines(part: { w: number; d: number }, h: number) {
    const pts: number[] = []; const w = part.w, d = part.d, y0 = -h / 2, y1 = h / 2;
    const nx = Math.max(2, Math.round(w / 2.6)); for (let i = 1; i < nx; i++) { const xx = -w / 2 + i * (w / nx); pts.push(xx, y0, d / 2, xx, y1, d / 2, xx, y0, -d / 2, xx, y1, -d / 2); }
    const nz = Math.max(2, Math.round(d / 2.6)); for (let i = 1; i < nz; i++) { const zz = -d / 2 + i * (d / nz); pts.push(w / 2, y0, zz, w / 2, y1, zz, -w / 2, y0, zz, -w / 2, y1, zz); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    return new THREE.LineSegments(g, new THREE.LineBasicMaterial());
  }
  private makeRoof(part: { x: number; z: number; w: number; d: number }, thick: number, glass: THREE.MeshPhysicalMaterial) {
    const meshes: THREE.Mesh[] = [], lines: THREE.Object3D[] = []; const y = thick * 0.92;
    const add = (w: number, hh: number, d: number, x: number, z: number) => { const geo = new THREE.BoxGeometry(w, hh, d); const m = new THREE.Mesh(geo, glass.clone()); m.position.set(x, y + hh / 2, z); meshes.push(m); const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0x2f8f6a, transparent: true, opacity: 0.5 })); e.position.copy(m.position); lines.push(e); };
    add(part.w * 0.26, 1.2, part.d * 0.42, part.x - part.w * 0.18, part.z); add(part.w * 0.16, 0.7, part.d * 0.28, part.x + part.w * 0.22, part.z + part.d * 0.12);
    const rg = new THREE.EdgesGeometry(new THREE.BoxGeometry(part.w * 0.94, 0.55, part.d * 0.94)); const rail = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0x136e4e, transparent: true, opacity: 0.35 })); rail.position.set(part.x, y + 0.27, part.z); lines.push(rail);
    const ap = [new THREE.Vector3(part.x + part.w * 0.32, y, part.z - part.d * 0.2), new THREE.Vector3(part.x + part.w * 0.32, y + 3.6, part.z - part.d * 0.2)]; lines.push(new THREE.Line(new THREE.BufferGeometry().setFromPoints(ap), new THREE.LineBasicMaterial({ color: 0x8fbfae, transparent: true, opacity: 0.7 })));
    return { meshes, lines };
  }
  private makeEntrance(part: { x: number; z: number; w: number; d: number }, thick: number, glass: THREE.MeshPhysicalMaterial) {
    const meshes: THREE.Mesh[] = [], lines: THREE.Object3D[] = []; const geo = new THREE.BoxGeometry(part.w * 0.3, 0.4, 3.6); const m = new THREE.Mesh(geo, glass.clone()); m.position.set(part.x, 1.3, part.z + part.d / 2 + 1.6); meshes.push(m);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0x8fbfae, transparent: true, opacity: 0.6 })); e.position.copy(m.position); lines.push(e);
    [-part.w * 0.13, part.w * 0.13].forEach((px) => { const pg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(part.x + px, 0, part.z + part.d / 2 + 3.0), new THREE.Vector3(part.x + px, 1.3, part.z + part.d / 2 + 3.0)]); lines.push(new THREE.Line(pg, new THREE.LineBasicMaterial({ color: 0x2f8f6a, transparent: true, opacity: 0.5 }))); });
    return { meshes, lines };
  }

  private _hexA(hex: string, a: number) { const n = parseInt(hex.slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; }
  private makeIconTexture(type: DeviceType) {
    if (this._iconTex[type]) return this._iconTex[type]!;
    const S = 160, c = document.createElement("canvas"); c.width = c.height = S; const x = c.getContext("2d")!; const col = TYPES[type].color; const cx = S / 2;
    const gr = x.createRadialGradient(cx, cx, 12, cx, cx, cx); gr.addColorStop(0, this._hexA(col, 0.5)); gr.addColorStop(0.55, this._hexA(col, 0.14)); gr.addColorStop(1, this._hexA(col, 0)); x.fillStyle = gr; x.fillRect(0, 0, S, S);
    x.beginPath(); x.arc(cx, cx, 50, 0, 7); x.fillStyle = "rgba(4,20,14,0.92)"; x.fill();
    x.lineWidth = 6; x.strokeStyle = col; x.beginPath(); x.arc(cx, cx, 50, 0, 7); x.stroke();
    x.globalAlpha = 0.45; x.lineWidth = 2; x.beginPath(); x.arc(cx, cx, 41, 0, 7); x.stroke(); x.globalAlpha = 1;
    x.save(); x.translate(cx, cx); x.scale(0.86, 0.86); x.strokeStyle = col; x.fillStyle = col; x.lineCap = "round"; x.lineJoin = "round"; this.drawGlyph(x, type); x.restore();
    const t = new THREE.CanvasTexture(c); t.anisotropy = 4; this._iconTex[type] = t; return t;
  }
  private makeRingTexture() { const S = 128, c = document.createElement("canvas"); c.width = c.height = S; const x = c.getContext("2d")!; const g = x.createRadialGradient(S / 2, S / 2, 18, S / 2, S / 2, 60); g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.72, "rgba(255,255,255,0)"); g.addColorStop(0.87, "rgba(255,255,255,0.95)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, S, S); return new THREE.CanvasTexture(c); }

  private makeDotTexture() { const S = 64, c = document.createElement("canvas"); c.width = c.height = S; const x = c.getContext("2d")!; const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2); g.addColorStop(0, "rgba(220,255,240,1)"); g.addColorStop(0.35, "rgba(47,143,106,0.95)"); g.addColorStop(1, "rgba(47,143,106,0)"); x.fillStyle = g; x.fillRect(0, 0, S, S); return new THREE.CanvasTexture(c); }

  /** ป้ายชื่อตึกลอยเหนือหลังคา + สายเคเบิลเชื่อมตึก + แพ็กเก็ตแสงวิ่ง (โชว์หน้ารวม) */
  private buildCampusExtras() {
    const { thick } = CFG;
    // ป้ายชื่อตึก
    Object.values(this.buildings3d).forEach(({ def, group }) => {
      const lbl = this.makeTextSprite(`อาคาร ${def.code}`, { sub: def.name.replace(/^อาคาร\s*\S+\s*·?\s*/, "") || undefined, scale: 1.15, persist: true, color: "#a7f3d0" });
      lbl.position.set(0, def.floors * thick + 6, 0); lbl.renderOrder = 30; group.add(lbl); this.buildingLabels.push(lbl);
    });
    // สายเคเบิลเชื่อมทุกคู่ตึก + แพ็กเก็ตแสง
    this._packetTex = this.makeDotTexture();
    const tops = Object.values(this.buildings3d).map((b) => new THREE.Vector3(b.def.pos[0], 6, b.def.pos[2]));
    for (let i = 0; i < tops.length; i++) {
      for (let j = i + 1; j < tops.length; j++) {
        const a = tops[i], c = tops[j];
        const mid = a.clone().add(c).multiplyScalar(0.5); mid.y += 12 + a.distanceTo(c) * 0.12;
        const curve = new THREE.QuadraticBezierCurve3(a, mid, c);
        const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(44)), new THREE.LineBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.25 }));
        line.renderOrder = 2; this.scene.add(line); this.cableLines.push(line);
        for (let k = 0; k < 2; k++) {
          const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this._packetTex, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending })); sp.scale.set(1.6, 1.6, 1); sp.renderOrder = 12; this.scene.add(sp);
          this.packets.push({ s: sp, curve, speed: 0.16 + k * 0.05, off: k * 0.5 });
        }
      }
    }
  }

  private roundRectPath(x: CanvasRenderingContext2D, rx: number, ry: number, w: number, h: number, r: number) {
    x.beginPath(); x.moveTo(rx + r, ry); x.arcTo(rx + w, ry, rx + w, ry + h, r); x.arcTo(rx + w, ry + h, rx, ry + h, r); x.arcTo(rx, ry + h, rx, ry, r); x.arcTo(rx, ry, rx + w, ry, r); x.closePath();
  }
  /**
   * ฟอนต์สำหรับ canvas — อ่านค่าจริงจาก CSS variable ที่ next/font ประกาศไว้
   * canvas ใช้ var() ตรง ๆ ไม่ได้ ต้อง resolve เป็นชื่อฟอนต์จริงก่อน
   * เดิมฮาร์ดโค้ด `'Chakra Petch'` ซึ่งขึ้นกับว่าเครื่องผู้ใช้บังเอิญมีฟอนต์นั้นติดตั้งไหม
   * (ถ้าไม่มีก็ตกไป sans-serif ของ OS = คนละฟอนต์กับทั้งเว็บ)
   */
  private cssFont(varName: string, fallback: string): string {
    if (typeof document === "undefined") return fallback;
    const v = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
    return v ? `${v}, ${fallback}` : fallback;
  }

  /** ป้ายข้อความลอย (canvas texture → sprite) — ตั้งตรงเสมอ, พื้นโปร่ง */
  private makeTextSprite(text: string, opts: { color?: string; sub?: string; scale?: number; box?: boolean; persist?: boolean } = {}) {
    const color = opts.color ?? "#e6fff5"; const box = opts.box !== false; const dpr = 2; const fs = 34, subFs = 23, pad = box ? 13 : 6;
    const canvas = document.createElement("canvas"); const ctx = canvas.getContext("2d")!;
    const dispFont = this.cssFont("--font-chakra", "sans-serif");
    const monoFont = this.cssFont("--font-plex-mono", "monospace");
    ctx.font = `700 ${fs}px ${dispFont}`; const w1 = ctx.measureText(text).width;
    ctx.font = `500 ${subFs}px ${monoFont}`; const w2 = opts.sub ? ctx.measureText(opts.sub).width : 0;
    const cw = Math.ceil(Math.max(w1, w2) + pad * 2 + (box ? 0 : 8)), ch = Math.ceil((opts.sub ? fs + subFs + 8 : fs) + pad * 2);
    canvas.width = cw * dpr; canvas.height = ch * dpr; ctx.scale(dpr, dpr);
    if (box) {
      ctx.fillStyle = "rgba(6,18,13,0.74)"; this.roundRectPath(ctx, 0.5, 0.5, cw - 1, ch - 1, 6); ctx.fill();
      ctx.strokeStyle = "rgba(47,143,106,0.45)"; ctx.lineWidth = 1; ctx.stroke();
    }
    ctx.textAlign = "center"; ctx.textBaseline = "top"; ctx.lineJoin = "round";
    const drawLine = (t: string, y: number, fill: string, font: string) => {
      ctx.font = font;
      if (!box) { ctx.lineWidth = 2.5; ctx.strokeStyle = "rgba(3,12,8,0.7)"; ctx.strokeText(t, cw / 2, y); } // halo บางลง อ่านคมขึ้น
      ctx.fillStyle = fill; ctx.fillText(t, cw / 2, y);
    };
    drawLine(text, pad, color, `700 ${fs}px ${dispFont}`);
    if (opts.sub) drawLine(opts.sub, pad + fs + 6, "#6ee7b7", `500 ${subFs}px ${monoFont}`);
    const tex = new THREE.CanvasTexture(canvas); tex.anisotropy = 4; (opts.persist ? this._persistTex : this.floorLabelTex).push(tex);
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false })); spr.renderOrder = 20;
    const worldH = 1.35 * (opts.scale ?? 1); const bw = worldH * (cw / ch);
    // room labels (box:false) ปรับขนาดตามที่ผู้ใช้เลือก · building labels (box) คงเดิม
    const sc = box ? 1 : this.labelScale;
    spr.userData.baseW = bw; spr.userData.baseH = worldH;
    spr.scale.set(bw * sc, worldH * sc, 1);
    return spr;
  }
  private drawGlyph(x: CanvasRenderingContext2D, type: DeviceType) {
    if (type === "ap") { x.lineWidth = 7; for (const r of [13, 24, 35]) { x.beginPath(); x.arc(0, 16, r, Math.PI * 1.18, Math.PI * 1.82); x.stroke(); } x.beginPath(); x.arc(0, 16, 4, 0, 7); x.fill(); }
    else if (type === "switch") { x.lineWidth = 5; x.strokeRect(-34, -16, 68, 32); for (let i = 0; i < 4; i++) x.fillRect(-28 + i * 16, 4, 11, 9); }
    else if (type === "router") { x.lineWidth = 5; x.strokeRect(-34, -2, 68, 22); x.beginPath(); x.moveTo(-14, -2); x.lineTo(-24, -26); x.moveTo(14, -2); x.lineTo(24, -26); x.stroke(); x.beginPath(); x.arc(-24, -28, 4, 0, 7); x.arc(24, -28, 4, 0, 7); x.fill(); }
    else if (type === "firewall") { x.lineWidth = 4; x.strokeRect(-32, -26, 64, 52); x.beginPath(); x.moveTo(-32, -9); x.lineTo(32, -9); x.moveTo(-32, 9); x.lineTo(32, 9); x.moveTo(0, -26); x.lineTo(0, -9); x.moveTo(-16, -9); x.lineTo(-16, 9); x.moveTo(16, -9); x.lineTo(16, 9); x.moveTo(0, 9); x.lineTo(0, 26); x.stroke(); }
    else if (type === "server") { x.lineWidth = 4; for (let i = 0; i < 3; i++) { const y = -28 + i * 20; x.strokeRect(-30, y, 60, 15); x.beginPath(); x.arc(19, y + 7, 3, 0, 7); x.fill(); } }
    else if (type === "cctv") { x.lineWidth = 5; x.save(); x.rotate(-0.32); x.strokeRect(-28, -11, 46, 22); x.beginPath(); x.arc(-15, 0, 7, 0, 7); x.stroke(); x.restore(); x.beginPath(); x.moveTo(0, 12); x.lineTo(0, 28); x.moveTo(-12, 28); x.lineTo(12, 28); x.stroke(); }
    else if (type === "nvr") { x.lineWidth = 4; x.strokeRect(-32, -16, 64, 32); x.beginPath(); x.arc(-11, 0, 6, 0, 7); x.arc(11, 0, 6, 0, 7); x.stroke(); x.beginPath(); x.arc(-11, 0, 1.6, 0, 7); x.arc(11, 0, 1.6, 0, 7); x.fill(); }
    else if (type === "rack") { x.lineWidth = 4; x.strokeRect(-20, -32, 40, 64); for (let i = 1; i < 5; i++) { x.beginPath(); x.moveTo(-20, -32 + i * 12.8); x.lineTo(20, -32 + i * 12.8); x.stroke(); } }
    else if (type === "ipphone") { x.lineWidth = 5; x.strokeRect(-26, 4, 52, 24); x.beginPath(); x.moveTo(-22, -6); x.quadraticCurveTo(0, -32, 22, -6); x.stroke(); x.beginPath(); x.arc(-22, -6, 4, 0, 7); x.arc(22, -6, 4, 0, 7); x.fill(); for (let i = 0; i < 3; i++) x.fillRect(-16 + i * 11, 12, 7, 7); }
  }

  private clearMarkers() {
    this.markerLayers.forEach((layer) => {
      layer.traverse((o) => {
        (o as THREE.Mesh).geometry?.dispose?.();
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(m)) m.forEach((x) => x.dispose()); else m?.dispose?.();
      });
      if (layer.parent) layer.parent.remove(layer);
    });
    this.floorLabelTex.forEach((t) => t.dispose()); this.floorLabelTex = [];
    this.markerLayers = []; this.markerMeshes = []; this.pathLines = []; this.roomLabels = [];
  }

  /** สร้างหมุด+ผังห้องของ "ทุกชั้น" ปักไว้บน slab แต่ละชั้น (โชว์ในหน้ารวมอาคาร) */
  private buildAllFloors(bid: string) {
    this.clearMarkers();
    const b = this.buildings3d[bid]; if (!b) return;
    const main = b.def.foot[0]; const { thick } = CFG;
    if (!this._ringTex) this._ringTex = this.makeRingTexture();
    const toXZ = (nx: number, nz: number) => ({ x: main.x + (nx - 0.5) * main.w * 0.86, z: main.z + (nz - 0.5) * main.d * 0.78 });

    b.slabs.forEach((slab) => {
      const fid = slab.floorId;
      const layer = new THREE.Group(); slab.group.add(layer); this.markerLayers.push(layer);

      // อุปกรณ์
      this.floorDevices(bid, fid).forEach((d) => {
        const p = toXZ(d.nx, d.nz); const y = thick + 2.2;
        const col = new THREE.Color(TYPES[d.type].color);
        const scol = new THREE.Color(d.status === "online" ? 0x34d399 : d.status === "warning" ? 0xfbbf24 : 0xf43f5e);
        const g = new THREE.Group(); g.position.set(p.x, 0, p.z);
        g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, thick * 0.5, 0), new THREE.Vector3(0, y, 0)]), new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.4 })));
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.7, 32), new THREE.MeshBasicMaterial({ color: scol, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthTest: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = thick * 0.5 + 0.04; ring.renderOrder = 8; g.add(ring);
        const pulses: { s: THREE.Sprite; m: THREE.SpriteMaterial; phase: number }[] = [];
        for (let i = 0; i < 2; i++) { const pm = new THREE.SpriteMaterial({ map: this._ringTex!, color: col, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }); const ps = new THREE.Sprite(pm); ps.position.set(0, y, 0); ps.renderOrder = 9; g.add(ps); pulses.push({ s: ps, m: pm, phase: i * 0.5 }); }
        const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.makeIconTexture(d.type), transparent: true, depthTest: false, depthWrite: false })); spr.scale.set(1.9, 1.9, 1); spr.position.set(0, y, 0); spr.renderOrder = 11; spr.userData = { device: d }; g.add(spr);
        const label = this.makeTextSprite(d.name, { sub: d.ip || undefined, scale: 0.5 }); label.position.set(0, y + 1.5, 0); g.add(label);
        g.userData = { device: d, ring, spr, base: 1, sw: 1.9, sh: 1.9, pulses, label, floorId: fid }; layer.add(g);
        this.markerMeshes.push(spr);
      });

      // ผังห้อง (เส้น) + ชื่อห้อง (ข้อความล้วน ไม่มีกรอบ)
      const rooms = b.def.floorRooms[fid] ?? []; const outline = b.def.outline ?? []; const oy = thick * 1.0;
      if (outline.length) {
        const pts = outline.map(([nx, nz]) => { const p = toXZ(nx, nz); return new THREE.Vector3(p.x, oy, p.z); }); pts.push(pts[0].clone());
        layer.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x2f8f6a, transparent: true, opacity: 0.55 })));
      }
      rooms.forEach((r) => {
        if (r.kind === "label") return;
        const corners = ([[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h], [r.x, r.y]] as [number, number][]).map(([nx, nz]) => { const p = toXZ(nx, nz); return new THREE.Vector3(p.x, oy, p.z); });
        const col = r.accent ? new THREE.Color(r.accent) : new THREE.Color(0x2f8f6a);
        layer.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(corners), new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: r.accent ? 0.9 : 0.72 })));
        const c = toXZ(r.x + r.w / 2, r.y + r.h / 2);
        const rl = this.makeTextSprite(r.label, { color: r.accent ?? "#8fbfae", scale: 0.5, box: false }); rl.position.set(c.x, oy + 0.25, c.z); rl.renderOrder = 18; rl.userData = { floorId: fid };
        layer.add(rl); this.roomLabels.push(rl);
      });
    });
  }

  private matches(d: SceneDevice) { const s = this.state; if (!s.types[d.type]) return false; if (!s.statuses[d.status]) return false; const q = s.search.trim().toLowerCase(); if (q && !(d.name.toLowerCase().includes(q) || d.ip.toLowerCase().includes(q) || d.model.toLowerCase().includes(q) || d.assetIdStr.toLowerCase().includes(q))) return false; return true; }

  // ── camera drill ──
  private flyTo(pos: THREE.Vector3, target: THREE.Vector3) { this.transition = { fp: this.camera.position.clone(), tp: pos.clone(), ft: this.controls.target.clone(), tt: target.clone(), t: 0 }; this.controls.enabled = false; }
  private buildingFrame(bid: string) { const b = this.buildings3d[bid]; const { thick, gap } = CFG; const h = (b.def.floors - 1) * (thick + gap); const c = new THREE.Vector3(b.def.pos[0], h * 0.5 + 4, b.def.pos[2]); return { pos: new THREE.Vector3(c.x - 42, h * 0.5 + 26, c.z + 46), target: c }; }
  private floorFrame(bid: string, fid: number) { const b = this.buildings3d[bid]; const { thick, gap } = CFG; const main = b.def.foot[0]; const y = fid * (thick + gap) + thick + 2; const c = new THREE.Vector3(b.def.pos[0] + main.x, y, b.def.pos[2] + main.z); return { pos: new THREE.Vector3(c.x + 6, y + 28, c.z + 18), target: c }; }

  enterBuilding(bid: string) { this.setState({ view: "building", buildingId: bid, floorId: null, deviceId: null }); this.buildAllFloors(bid); const f = this.buildingFrame(bid); this.flyTo(f.pos, f.target); }
  enterFloor(bid: string, fid: number) { this.setState({ view: "floor", buildingId: bid, floorId: fid, deviceId: null }); if (!this.markerLayers.length) this.buildAllFloors(bid); const f = this.floorFrame(bid, fid); this.flyTo(f.pos, f.target); }
  backToCampus() { this.setState({ view: "campus", buildingId: null, floorId: null, deviceId: null }); this.clearMarkers(); this.flyTo(new THREE.Vector3(-58, 46, 66), new THREE.Vector3(0, 6, 0)); }
  backToBuilding() { const bid = this.state.buildingId; if (!bid) return; this.setState({ view: "building", floorId: null, deviceId: null }); const f = this.buildingFrame(bid); this.flyTo(f.pos, f.target); }
  selectDevice(id: string | null) { this.setState({ deviceId: id }); }
  setSearch(v: string) { this.setState({ search: v }); }
  toggleType(k: string) { this.setState({ types: { ...this.state.types, [k]: !this.state.types[k] } }); }
  toggleStatus(k: string) { this.setState({ statuses: { ...this.state.statuses, [k]: !this.state.statuses[k] } }); }
  toggleShowPaths() { this.setState({ showPaths: !this.state.showPaths }); }
  toggleLabels() { this.setState({ showLabels: !this.state.showLabels }); }
  /** ปรับขนาดชื่อห้อง (live — ไม่ rebuild) */
  setLabelScale(v: number) {
    this.labelScale = v;
    for (const s of this.roomLabels) {
      const bw = (s.userData.baseW as number) ?? s.scale.x;
      const bh = (s.userData.baseH as number) ?? s.scale.y;
      s.scale.set(bw * v, bh * v, 1);
    }
  }
  getLabelScale() { return this.labelScale; }

  // ── raycast interaction ──
  private ndc(e: MouseEvent) { const r = this.renderer.domElement.getBoundingClientRect(); this.mouse.x = ((e.clientX - r.left) / r.width) * 2 - 1; this.mouse.y = -((e.clientY - r.top) / r.height) * 2 + 1; }
  private onMove = (e: MouseEvent) => {
    if (!this.renderer) return; this.ndc(e); this.raycaster.setFromCamera(this.mouse, this.camera);
    if (this.state.view === "floor") {
      const hit = this.raycaster.intersectObjects(this.markerMeshes, false).find((i) => visibleChain(i.object));
      if (hit) { const d = (hit.object.userData as { device: SceneDevice }).device; this._hoverDev = d.id; this.opts.onHover({ title: d.name, lines: [`${TYPES[d.type].label} · ${d.status.toUpperCase()}`, d.ip || d.assetIdStr, [d.brand, d.model].filter(Boolean).join(" ")] }, e.clientX, e.clientY); }
      else { this._hoverDev = null; this.opts.onHover(null, e.clientX, e.clientY); }
      return;
    }
    const picks = this.raycaster.intersectObjects(Object.values(this.buildings3d).map((b) => b.group), true);
    let bid: string | null = null; for (const p of picks) { let o: THREE.Object3D | null = p.object; while (o) { const bd = (o.userData as { buildingId?: string }).buildingId; if (bd) { bid = bd; break; } o = o.parent; } if (bid) break; }
    if (this.state.view === "building" && bid && bid !== this.state.buildingId) bid = null;
    this.hoverBuilding = bid;
    if (bid) { const b = this.buildings3d[bid]; const devs = b.def.devices; const on = devs.filter((d) => d.status === "online").length; this.opts.onHover({ title: b.def.name, lines: [`${b.def.floors} FLOORS · ${devs.length} DEVICES`, `ONLINE ${on} / ${devs.length}`] }, e.clientX, e.clientY); this.renderer.domElement.style.cursor = "pointer"; }
    else { this.opts.onHover(null, e.clientX, e.clientY); this.renderer.domElement.style.cursor = "default"; }
  };
  private onClick = () => {
    if (!this.renderer) return; this.raycaster.setFromCamera(this.mouse, this.camera); const v = this.state.view;
    if (v === "campus") { const bid = this.pickBuilding(); if (bid) this.enterBuilding(bid); }
    else if (v === "building") { const hit = this.pickSlab(); if (hit && hit.buildingId === this.state.buildingId && hit.floorId != null) this.enterFloor(hit.buildingId, hit.floorId); }
    else if (v === "floor") {
      // เปลี่ยนชั้นให้ใช้ปุ่มเลขชั้น (rail) เท่านั้น — ที่นี่แค่เลือก/ยกเลิกเลือกอุปกรณ์
      const hit = this.raycaster.intersectObjects(this.markerMeshes, false).find((i) => visibleChain(i.object));
      if (hit) { this.selectDevice((hit.object.userData as { device: SceneDevice }).device.id); return; }
      this.selectDevice(null);
    }
  };
  private pickBuilding(): string | null { const picks = this.raycaster.intersectObjects(Object.values(this.buildings3d).map((b) => b.group), true); for (const p of picks) { let o: THREE.Object3D | null = p.object; while (o) { const bd = (o.userData as { buildingId?: string }).buildingId; if (bd) return bd; o = o.parent; } } return null; }
  private pickSlab(): { buildingId: string; floorId: number } | null { const b = this.buildings3d[this.state.buildingId!]; if (!b) return null; const meshes: THREE.Mesh[] = []; b.slabs.forEach((s) => s.boxes.forEach((m) => { if ((m.userData as { pick?: boolean }).pick) meshes.push(m); })); const picks = this.raycaster.intersectObjects(meshes, false); if (picks[0]) return picks[0].object.userData as { buildingId: string; floorId: number }; return null; }

  private animate = () => {
    this._raf = requestAnimationFrame(this.animate);
    const t = this.clock.getElapsedTime(); const { thick, gap } = CFG;
    // auto-degrade: วัดเวลาเฟรม ถ้าช้าต่อเนื่อง (โหมด auto) ลดคุณภาพลงเอง
    const ms = (t - this._lastT) * 1000; this._lastT = t;
    if (this.autoQuality && this.quality !== "low" && ms > 0 && ms < 500) {
      this._frameEMA = this._frameEMA * 0.9 + ms * 0.1;
      if (this._frameEMA > 30) { this._slowMs += ms; if (this._slowMs > 2000) { this.setQuality(this.quality === "high" ? "balanced" : "low"); this._slowMs = 0; } }
      else this._slowMs = Math.max(0, this._slowMs - ms);
    }
    const v = this.state.view, selB = this.state.buildingId, selF = this.state.floorId; const idle = !this.opts.reduced;
    // ── galaxy: ทวิงเกิลดาว + ลอยพื้นหลังช้าๆ ──
    if (this.starMat) this.starMat.uniforms.uTime.value = t;
    if (this.skyGroup) { const spd = idle ? 1 : 0.25; this.skyGroup.rotation.y = t * 0.008 * spd; this.skyGroup.rotation.x = Math.sin(t * 0.02) * 0.02 * spd; }
    Object.values(this.buildings3d).forEach((b, bi) => {
      const isSel = b.def.id === selB; const tExp = v !== "campus" && isSel ? 1 : 0; b.explode += (tExp - b.explode) * 0.1;
      const bob = v === "campus" && idle ? Math.sin(t * 0.8 + bi) * 0.4 : 0; b.group.position.y = bob;
      b.slabs.forEach((s, i) => {
        s.group.position.y = i * (thick + b.explode * gap);
        // มุมมองรายชั้น: อาคารที่เลือกโชว์เฉพาะชั้นที่เลือก (กันชั้นบนบัง + กันคลิกโดนชั้นอื่น)
        s.group.visible = v === "floor" && isSel ? s.floorId === selF : true;
        let gO: number, eO: number;
        if (v === "campus") { gO = 0.5; eO = this.hoverBuilding === b.def.id ? 1 : 0.5; if (this.hoverBuilding === b.def.id) gO = 0.68; }
        else if (v === "building") { if (isSel) { gO = 0.5; eO = this.hoverBuilding === b.def.id ? 1 : 0.85; } else { gO = 0.05; eO = 0.06; } }
        else { if (!isSel) { gO = 0.03; eO = 0.04; } else if (s.floorId === selF) { gO = 0.55; eO = 1; } else { gO = 0.09; eO = 0.12; } }
        s.boxes.forEach((m) => { const mat = m.material as THREE.Material & { opacity: number }; mat.opacity += (gO - mat.opacity) * 0.15; });
        s.edges.forEach((m) => { const mat = (m as THREE.Line).material as THREE.Material & { opacity: number }; mat.opacity += (eO - mat.opacity) * 0.15; });
      });
      let envG: number, envE: number;
      if (v === "campus") { const hov = this.hoverBuilding === b.def.id; envG = hov ? 0.5 : 0.4; envE = hov ? 0.6 : 0.45; }
      else if (v === "building") { if (isSel) { envG = 0.4; envE = 0.7; } else { envG = 0.04; envE = 0.05; } }
      else { if (isSel) { envG = 0.13; envE = 0.18; } else { envG = 0.03; envE = 0.04; } }
      b.extras.forEach((x) => { const mat = (x.o as THREE.Mesh).material as THREE.Material & { opacity: number }; mat.opacity += ((x.glass ? envG : envE) - mat.opacity) * 0.15; });
    });
    this.markerMeshes.forEach((spr) => {
      const g = spr.parent as THREE.Object3D & { userData: MarkerUD }; if (!g) return; const d = g.userData.device; g.visible = this.matches(d);
      const onSelFloor = v === "floor" && g.userData.floorId === selF;
      const sel = d.id === this.state.deviceId || d.id === this._hoverDev; const target = sel ? 1.35 : 1; g.userData.base += (target - g.userData.base) * 0.2;
      const sc = g.userData.base; spr.scale.set(g.userData.sw * sc, g.userData.sh * sc, 1); g.userData.ring.scale.setScalar(sc);
      (g.userData.ring.material as THREE.Material & { opacity: number }).opacity = sel ? 0.95 : 0.6;
      // pulse เฉพาะชั้นที่เลือกในมุมมองรายชั้น (กันรก/เบาในหน้ารวม)
      const speed = idle && onSelFloor ? (sel ? 1.0 : 0.5) : 0;
      g.userData.pulses.forEach((p) => { const ph = ((t * speed) + p.phase) % 1; const size = (1.0 + ph * 3.6) * sc; p.s.scale.set(size, size, 1); p.m.opacity = idle && onSelFloor ? (1 - ph) * (sel ? 0.6 : 0.38) : 0; });
      // ป้ายชื่ออุปกรณ์: เฉพาะ floor view ของชั้นที่เลือก (หน้ารวมโชว์ไอคอนล้วน)
      if (g.userData.label) g.userData.label.visible = g.visible && onSelFloor && (this.state.showLabels || sel);
    });
    // ชื่อห้อง: เฉพาะ floor view ของชั้นที่เลือก + toggle
    this.roomLabels.forEach((s) => (s.visible = v === "floor" && (s.userData as { floorId?: number }).floorId === selF && this.state.showLabels));
    this.pathLines.forEach((ln) => { ln.visible = this.state.showPaths; });
    // สายเคเบิล + แพ็กเก็ตแสง + ป้ายตึก (เด่นหน้ารวม จางลงตอนเจาะ)
    const camVis = v === "campus" ? 1 : v === "building" ? 0.28 : 0;
    this.cableLines.forEach((l) => { const m = l.material as THREE.Material & { opacity: number }; m.opacity += (0.25 * camVis - m.opacity) * 0.1; });
    this.packets.forEach((p) => { const tt = idle ? (t * p.speed + p.off) % 1 : p.off; p.s.position.copy(p.curve.getPointAt(tt)); const m = p.s.material as THREE.SpriteMaterial; m.opacity += (camVis - m.opacity) * 0.1; });
    this.buildingLabels.forEach((s) => { const m = s.material as THREE.SpriteMaterial; m.opacity += ((v === "campus" ? 1 : 0) - m.opacity) * 0.12; });
    if (this.transition) { const tr = this.transition; tr.t = Math.min(1, tr.t + 0.028); const e = tr.t < 0.5 ? 2 * tr.t * tr.t : 1 - Math.pow(-2 * tr.t + 2, 2) / 2; this.camera.position.lerpVectors(tr.fp, tr.tp, e); this.controls.target.lerpVectors(tr.ft, tr.tt, e); if (tr.t >= 1) { this.controls.target.copy(tr.tt); this.controls.enabled = true; this.transition = null; } }
    this.controls.update();
    if (this.composer) this.composer.render(); else this.renderer.render(this.scene, this.camera);
  };

  resize() { this._onResize(); }

  dispose() {
    cancelAnimationFrame(this._raf);
    window.removeEventListener("resize", this._onResize);
    document.removeEventListener("visibilitychange", this._onVis);
    this.renderer?.domElement.removeEventListener("mousemove", this.onMove);
    this.renderer?.domElement.removeEventListener("click", this.onClick);
    this.scene?.traverse((o) => {
      const any = o as THREE.Mesh;
      any.geometry?.dispose?.();
      const m = any.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(m)) m.forEach((mm) => mm.dispose()); else m?.dispose?.();
    });
    Object.values(this._iconTex).forEach((t) => t?.dispose());
    this.floorLabelTex.forEach((t) => t.dispose());
    this._persistTex.forEach((t) => t.dispose());
    this._ringTex?.dispose();
    this._packetTex?.dispose();
    this.starPts?.geometry.dispose();
    this.starMat?.dispose();
    this.nebulaTex.forEach((t) => t.dispose());
    this.bgTex?.dispose();
    this.reflector?.dispose?.();
    this.composer?.dispose?.();
    this.envRT?.dispose();
    this.controls?.dispose();
    this.renderer?.dispose();
    if (this.renderer?.domElement.parentNode) this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
  }
}

function visibleChain(o: THREE.Object3D | null): boolean { let c: THREE.Object3D | null = o; while (c) { if (!c.visible) return false; c = c.parent; } return true; }

type Slab = { group: THREE.Group; boxes: THREE.Mesh[]; edges: THREE.Object3D[]; floorId: number };
type MarkerUD = { device: SceneDevice; ring: THREE.Mesh; spr: THREE.Sprite; base: number; sw: number; sh: number; pulses: { s: THREE.Sprite; m: THREE.SpriteMaterial; phase: number }[]; label?: THREE.Sprite; floorId?: number };
