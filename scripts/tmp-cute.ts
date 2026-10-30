// ชั่วคราว: ประกอบสภาพแวดล้อม + ผิวนอกจริง + ของวางรอบแคมปัส แล้วตั้งกล้องเอง เพื่อถ่ายภาพตรวจส่วนต่อเติมของ 111 — ลบหลังใช้
import * as THREE from "three";
import { walkerSensor } from "../src/lib/floorplan/scene/door-sensors";
import { buildRealExteriors, REAL_HOME } from "../src/lib/floorplan/scene/exterior-real";
import { buildCampusEnv, buildCampusProps, campusLand, renderCampusThumbs } from "../src/lib/floorplan/scene/campus-env";
import { B111 } from "../src/lib/floorplan/floor-view.pure";

const canvas = document.getElementById("c") as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setSize(1200, 700, false); renderer.shadowMap.enabled = true;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0xdfe8ee);
scene.add(new THREE.HemisphereLight(0xffffff, 0xe6ede7, 0.72 * Math.PI));
const sun = new THREE.DirectionalLight(0xffffff, 1.05 * Math.PI); sun.position.set(70, 120, 50); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -110, right: 110, top: 110, bottom: -110, near: 10, far: 320 }); scene.add(sun);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshLambertMaterial({ color: campusLand(false) })); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.32; ground.receiveShadow = true; scene.add(ground);
const K = { skin: [0xf1d3b3], hair: [0x1c1a19], shirt: [0x1f9d7a], pants: [0x2b3445], shoe: 0x23262b } as never;
scene.add(buildCampusEnv(false, K, true).group);
const real = buildRealExteriors(false);
for (const code of ["115", "111", "123"] as const) { const pos = code === "111" ? B111.pos : code === "123" ? [-2.75, 48] : REAL_HOME[code], h = REAL_HOME[code]; real[code].group.position.set(pos[0] - h[0], -0.25, pos[1] - h[1]); scene.add(real[code].group); }
const EXTRA = [[900,"fence",-12,12,0,13,0.2,null],[901,"sgate",-2,12,0,7,0.3,null],[902,"wicket",4,12,0,1.2,1.2,null],[903,"sgate",21,7,90,2,0.3,null],[904,"hedge",-4.5,10,0,11,1,2.4],[905,"transformer",20.5,13.5,0,1.4,2.8,null],[906,"transformer",-29.5,10,0,1.4,2.8,null],[907,"block",-16.5,-0.5,0,2.5,2,2.3],[908,"covidbooth",11.5,-9.5,180,1.5,1,null],[909,"covidbooth",9.5,-9.5,180,1.5,1,null],[910,"covidbooth",7.5,-9.5,180,1.5,1,null],[920,"meshfence",0.25,-12,0,38.5,1.2,null],[921,"woodshed",-16.5,-10.5,0,4,2,null],[930,"slope",17,-7.5,0,1.5,2.5,null],[931,"mustang",18.8,-6,90,4.7,1.95,null],[932,"mini",20.5,-6,90,3.85,1.75,null],[933,"wild",-2.75,-31.5,0,33.5,40,null],[940,"transformer",-17.6,10.5,0,1.4,2.8,null],[941,"meshfence",-18.5,0,90,24,1.2,null],[934,"bins",20.5,-14.5,90,2.8,0.8,null],[935,"hedge",8.5,9,0,7,1,2.4],[911,"f:dining",12,-7,0,1.5,1.6,null],[912,"f:dining",15,-7.5,0,1.5,1.6,null],[913,"guard",18,-10.5,0,2.8,2.8,null],[914,"shrine",19,11,0,1.5,1.5,null],[950,"golfcart",-13.6,42.6,0,2.9,1.3,null],[951,"gardenset",-9.6,39.6,0,1.6,1.8,null],[952,"gardenset",-7.4,39.6,0,1.6,1.8,null],[953,"stools",-11.2,50.8,90,2,0.6,null],[954,"stools",-10.4,51.0,90,2,0.6,null],[955,"foambox",-7.4,56.6,0,2.5,0.7,null],[956,"tree",-15.9,40.4,0,4.6,4.6,8.4],[957,"fence",-7.6,38.6,0,19.2,0.2,null],[958,"walkway",-7.6,41.0,0,19.2,1.0,null],[959,"forest",0.5,28.5,0,38,20,null]].map(([id,type,x,z,rotation,w,d,h]) => ({ id, type, x, z, rotation, w, d, h })) as never[];
scene.add(buildCampusProps([...EXTRA, {"id": 100, "type": "bikes", "x": 18.0, "z": 5.5, "rotation": 0, "w": 3.6, "d": 2.0, "h": null}, {"id": 101, "type": "lawn", "x": -2.75, "z": -31.5, "rotation": 0, "w": 33.5, "d": 40.0, "h": null}, {"id": 102, "type": "lawn", "x": -7.0, "z": 28.0, "rotation": 0, "w": 42.0, "d": 20.0, "h": null}, {"id": 103, "type": "paved", "x": 17.75, "z": 0.0, "rotation": 0, "w": 7.0, "d": 24.0, "h": null}, {"id": 104, "type": "walkway", "x": -2.5, "z": -10.75, "rotation": 0, "w": 33.5, "d": 2.5, "h": null}, {"id": 105, "type": "walkway", "x": -2.5, "z": 10.75, "rotation": 0, "w": 33.5, "d": 2.5, "h": null}, {"id": 106, "type": "walkway", "x": -16.5, "z": 0.0, "rotation": 0, "w": 5.0, "d": 24.0, "h": null}, {"id": 107, "type": "shrine", "x": 19.0, "z": 11.0, "rotation": 0, "w": 1.5, "d": 1.5, "h": null}, {"id": 108, "type": "fountain", "x": 17.0, "z": -3.5, "rotation": 0, "w": 2.0, "d": 5.6, "h": null}, {"id": 109, "type": "ramp", "x": 14.5, "z": -11.0, "rotation": 0, "w": 4.4, "d": 1.4, "h": null}, {"id": 110, "type": "hedge", "x": 27.5, "z": -20.5, "rotation": 90, "w": 27.0, "d": 1.0, "h": 2.1}, {"id": 111, "type": "transformer", "x": 27.0, "z": -30.5, "rotation": 0, "w": 1.4, "d": 2.8, "h": null}, {"id": 112, "type": "hospsign", "x": 21.0, "z": 17.5, "rotation": 90, "w": 6.5, "d": 0.3, "h": null}, {"id": 113, "type": "tree", "x": 27.0, "z": -4.5, "rotation": 0, "w": 4.6, "d": 4.6, "h": 5.1}, {"id": 114, "type": "tree", "x": -20.0, "z": -42.0, "rotation": 0, "w": 4.6, "d": 4.6, "h": 7.2}, {"id": 115, "type": "tree", "x": -8.0, "z": -30.0, "rotation": 0, "w": 4.6, "d": 4.6, "h": null}, {"id": 116, "type": "tree", "x": 4.0, "z": -45.0, "rotation": 0, "w": 4.6, "d": 4.6, "h": 7.8}, {"id": 117, "type": "tree", "x": -14.0, "z": -19.0, "rotation": 0, "w": 4.6, "d": 4.6, "h": 5.4}, {"id": 118, "type": "tree", "x": 8.0, "z": -24.0, "rotation": 0, "w": 4.6, "d": 4.6, "h": 6.6}, {"id": 119, "type": "tree", "x": -24.0, "z": -27.0, "rotation": 0, "w": 4.6, "d": 4.6, "h": null}, {"id": 120, "type": "tree", "x": -22.0, "z": 36.0, "rotation": 0, "w": 4.6, "d": 4.6, "h": null}, {"id": 121, "type": "tree", "x": 10.0, "z": 35.0, "rotation": 0, "w": 4.6, "d": 4.6, "h": 6.6}, {"id": 122, "type": "tree", "x": 48.0, "z": 60.0, "rotation": 0, "w": 4.6, "d": 4.6, "h": 7.2}, {"id": 123, "type": "tree", "x": -37.0, "z": -66.0, "rotation": 0, "w": 4.6, "d": 4.6, "h": 6.6}, {"id": 124, "type": "tree", "x": -4.0, "z": -84.0, "rotation": 0, "w": 4.6, "d": 4.6, "h": 6.6}, {"id": 125, "type": "tree", "x": 12.0, "z": -128.0, "rotation": 0, "w": 4.6, "d": 4.6, "h": null}, {"id": 126, "type": "tree", "x": 46.0, "z": -86.0, "rotation": 0, "w": 4.6, "d": 4.6, "h": 7.2}, {"id": 127, "type": "tree", "x": -26.0, "z": 70.0, "rotation": 0, "w": 4.6, "d": 4.6, "h": null}, {"id": 128, "type": "tree", "x": 8.0, "z": 108.0, "rotation": 0, "w": 4.6, "d": 4.6, "h": 6.6}, {"id": 129, "type": "tree", "x": 44.0, "z": 96.0, "rotation": 0, "w": 4.6, "d": 4.6, "h": null}, {"id": 130, "type": "tree", "x": -38.0, "z": 118.0, "rotation": 0, "w": 4.6, "d": 4.6, "h": 7.2}, {"id": 131, "type": "tree", "x": 26.0, "z": -132.0, "rotation": 0, "w": 4.6, "d": 4.6, "h": null}, {"id": 132, "type": "pole", "x": 20.5, "z": -144.5, "rotation": 0, "w": 2.4, "d": 0.6, "h": null}, {"id": 133, "type": "pole", "x": 20.5, "z": -124.0, "rotation": 0, "w": 2.4, "d": 0.6, "h": null}, {"id": 134, "type": "pole", "x": 20.5, "z": -103.0, "rotation": 0, "w": 2.4, "d": 0.6, "h": null}, {"id": 135, "type": "pole", "x": 20.5, "z": -82.5, "rotation": 0, "w": 2.4, "d": 0.6, "h": null}, {"id": 136, "type": "pole", "x": 20.5, "z": -62.0, "rotation": 0, "w": 2.4, "d": 0.6, "h": null}, {"id": 137, "type": "pole", "x": 20.5, "z": -41.5, "rotation": 0, "w": 2.4, "d": 0.6, "h": null}, {"id": 138, "type": "pole", "x": 20.5, "z": -21.0, "rotation": 0, "w": 2.4, "d": 0.6, "h": null}, {"id": 139, "type": "pole", "x": 20.5, "z": 0.0, "rotation": 0, "w": 2.4, "d": 0.6, "h": null}, {"id": 140, "type": "pole", "x": 20.5, "z": 20.5, "rotation": 0, "w": 2.4, "d": 0.6, "h": null}, {"id": 141, "type": "pole", "x": 20.5, "z": 41.0, "rotation": 0, "w": 2.4, "d": 0.6, "h": null}, {"id": 142, "type": "pole", "x": 20.5, "z": 61.5, "rotation": 0, "w": 2.4, "d": 0.6, "h": null}, {"id": 143, "type": "pole", "x": 20.5, "z": 82.0, "rotation": 0, "w": 2.4, "d": 0.6, "h": null}, {"id": 144, "type": "pole", "x": 20.5, "z": 103.0, "rotation": 0, "w": 2.4, "d": 0.6, "h": null}, {"id": 145, "type": "pole", "x": 20.5, "z": 123.5, "rotation": 0, "w": 2.4, "d": 0.6, "h": null}, {"id": 1, "type": "guard", "x": 18, "z": -10.5, "rotation": 0, "w": 2.8, "d": 2.8}, {"id": 2, "type": "fence", "x": 0.25, "z": -12, "rotation": 0, "w": 38.5, "d": 0.2}, {"id": 3, "type": "shop", "x": 37, "z": 4.1, "rotation": 270, "w": 20, "d": 19}] as never, false).group);
const cam = new THREE.PerspectiveCamera(40, 1200 / 700, 0.5, 900);
Object.assign(window, { shot: (p: number[], t: number[]) => { cam.position.set(p[0], p[1], p[2]); cam.lookAt(t[0], t[1], t[2]); if ((window as never as { doorTest?: boolean }).doorTest) { walkerSensor.n = 1; walkerSensor.x[0] = 12.0; walkerSensor.y[0] = 0; walkerSensor.z[0] = 4.4; walkerSensor.shown[0] = true; scene.updateMatrixWorld(true); for (let i = 0; i < 40; i++) real["115"].update?.(0, 0.1); } renderer.render(scene, cam); } });

import { CAMPUS_PROP_CATALOG } from "../src/lib/floorplan/campus-props.pure";
import { PROP_CATALOG } from "../src/lib/floorplan/props.pure";
Object.assign(window, { thumbs: () => { const t = renderCampusThumbs(CAMPUS_PROP_CATALOG.map((p) => p.type), 120); const d = document.createElement("div"); d.id = "th"; d.style.cssText = "position:absolute;left:0;top:0;width:1200px;background:#fff;display:flex;flex-wrap:wrap"; for (const k of Object.keys(t)) { const i = new Image(); i.src = t[k]; i.title = k; d.appendChild(i); } document.body.appendChild(d); return [Object.keys(t).length, PROP_CATALOG.find((p) => p.type === "bench") ? "bench" : PROP_CATALOG[0].type]; } });

// ---- ชั่วคราว: ทดลองแนว "น่ารัก" ทับฉากจริง (mockup เท่านั้น) ----
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
function cuteColor(c: THREE.Color) {
  const hsl = { h: 0, s: 0, l: 0 }; c.getHSL(hsl);
  const s = hsl.s < 0.06 ? hsl.s : Math.min(1, hsl.s * 1.35 + 0.08);
  const l = Math.min(0.9, hsl.l * 0.94 + 0.03);
  c.setHSL(hsl.h, s, l);
}
Object.assign(window, { cute: () => {
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene.background = new THREE.Color(0xcfe9ff);
  scene.fog = new THREE.Fog(0xcfe9ff, 220, 520);
  sun.color.set(0xfff1dc); sun.intensity = 1.5 * Math.PI; sun.shadow.radius = 6; sun.shadow.bias = -0.0005;
  scene.traverse((o) => {
    const l = o as THREE.HemisphereLight;
    if (l.isHemisphereLight) { l.color.set(0xeaf4ff); l.groundColor.set(0xd9ead0); l.intensity = 0.62 * Math.PI; }
  });
  (ground.material as THREE.MeshLambertMaterial).color.set(0x9ccf7e);
  const seenMat = new Set<THREE.Material>(), seenGeo = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry as THREE.BoxGeometry;
    if (g.type === "BoxGeometry" && !(m as unknown as THREE.InstancedMesh).isInstancedMesh) {
      let r = seenGeo.get(g);
      if (!r) {
        const { width: w, height: h, depth: d } = g.parameters;
        const rad = Math.min(w, h, d) * 0.18;
        r = rad > 0.01 ? new RoundedBoxGeometry(w, h, d, 3, rad) : g;
        seenGeo.set(g, r);
      }
      m.geometry = r;
    }
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      if (seenMat.has(mat)) continue; seenMat.add(mat);
      const mm = mat as THREE.MeshStandardMaterial;
      if (mm.color) cuteColor(mm.color);
      if ("roughness" in mm) { mm.roughness = Math.max(mm.roughness ?? 0.8, 0.7); mm.metalness = Math.min(mm.metalness ?? 0, 0.1); }
      mm.needsUpdate = true;
    }
  });
} });
