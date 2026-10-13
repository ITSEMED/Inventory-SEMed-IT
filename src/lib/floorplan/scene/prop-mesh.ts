/**
 * รูปทรงของของวางบนผังอาคาร — แปลง PROP_BUILDERS (../props.pure.ts) เป็น geometry ของ three.js
 * propGeometries: กองรูปทรงตามวัสดุ ให้ floor-scene.ts รวมเข้า mesh ของชั้น (ห้ามสร้าง Mesh ต่อชิ้น — ดูหัวไฟล์ floor-scene.ts)
 * buildPropGroup: ของชิ้นเดียวเป็นกลุ่ม mesh แยก ใช้กับเงาตัวอย่างตอนกำลังวาง และภาพย่อในคลัง (renderPropThumbs)
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { PROP_BUILDERS, PROP_BY_TYPE, PROP_COLORS, type PropMat } from "../props.pure";

/** live = ไม่ปั้นตัวเจ้าหน้าที่ประจำจุดติดกับของ (ฉากวาดเป็นคนที่ลุกเดินได้แทน — props.pure.ts propStaffSeats) */
export function propGeometries(type: string, live = false): Map<PropMat, THREE.BufferGeometry[]> {
  const out = new Map<PropMat, THREE.BufferGeometry[]>(), build = PROP_BUILDERS[type];
  if (!build) return out;
  const push = (m: PropMat, geo: THREE.BufferGeometry) => { const list = out.get(m); if (list) list.push(geo); else out.set(m, [geo]); };
  build({
    box(w, h, d, x, y0, z, m) { push(m, new THREE.BoxGeometry(w, h, d).translate(x, y0 + h / 2, z)); },
    cyl(r, h, x, y0, z, m, rTop = r, axis = "y") {
      const geo = new THREE.CylinderGeometry(rTop, r, h, 14);
      if (axis === "x") geo.rotateZ(Math.PI / 2); else if (axis === "z") geo.rotateX(Math.PI / 2);
      push(m, geo.translate(x, axis === "y" ? y0 + h / 2 : y0, z));
    },
    ...(live ? { person() {} } : {}),
  });
  return out;
}

export function buildPropGroup(type: string, opacity = 1): THREE.Group {
  const g = new THREE.Group();
  for (const [m, list] of propGeometries(type)) {
    const mesh = new THREE.Mesh(mergeGeometries(list), new THREE.MeshLambertMaterial({ color: PROP_COLORS[m], transparent: opacity < 1, opacity, depthWrite: opacity >= 1 }));
    list.forEach((x) => x.dispose()); mesh.castShadow = opacity >= 1; g.add(mesh);
  }
  return g;
}

/** ภาพย่อของของแต่ละชนิด (data URL ของ PNG พื้นโปร่งใส) — สร้าง renderer ชั่วคราวตัวเดียว วาดครบแล้วคืนทรัพยากร · {} เมื่อเปิด WebGL ไม่ได้ */
export function renderPropThumbs(types: string[], size = 168): Record<string, string> {
  const out: Record<string, string> = {};
  let renderer: THREE.WebGLRenderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); } catch { return out; }
  renderer.setPixelRatio(1); renderer.setSize(size, size, false);
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 50);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a94a3, 0.85 * Math.PI));
  const sun = new THREE.DirectionalLight(0xffffff, 0.9 * Math.PI); sun.position.set(3, 6, 5); scene.add(sun);
  for (const type of types) {
    const def = PROP_BY_TYPE[type]; if (!def) continue;
    const g = buildPropGroup(type); scene.add(g);
    // จัดกรอบตามรูปทรงที่ปั้นจริง (ไม่ใช่กรอบ w × d × h) — ของติดเพดาน/ผนังชิ้นเล็กจึงไม่กลายเป็นจุดเล็ก ๆ ในภาพย่อ
    const bb = new THREE.Box3().setFromObject(g), ctr = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3()), half = Math.max(sz.x, sz.y, sz.z, 0.25) * 0.78;
    cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half; cam.updateProjectionMatrix();
    cam.position.set(ctr.x + 6, ctr.y + 5.2, ctr.z + 8); cam.lookAt(ctr);
    renderer.render(scene, cam); out[type] = renderer.domElement.toDataURL("image/png");
    scene.remove(g); g.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); });
  }
  renderer.dispose(); renderer.forceContextLoss();
  return out;
}
