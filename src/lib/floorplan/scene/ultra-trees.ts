/**
 * ต้นไม้สมจริงของโหมด Ultra (ขั้นที่ 4 แบบ C ที่ผู้ใช้เลือก 2569-10-15 — docs/handoff-floorplan-ultra.md · ภาพเทียบ docs/mockups/floorplan-trees-nx.src.html)
 * ต้นเดี่ยวที่วางในผัง = ต้นไม้ 3 มิติจริง (ez-tree ส่งออกเป็น .glb · InstancedMesh ต่อชนิด) · ไม้ใหญ่และไม้พุ่มในป่า = ภาพหลายมุม (impostor)
 * impostor: ต้นไม้สมจริงที่อบไว้ 8 ทิศรอบต้น × 3 มุมก้ม (atlas ช่องละ 256 px · ตัวอบอยู่ docs/floorplan-ultra-prototype/trees/) วาดเป็นแผ่นหันหากล้อง
 * เลือกช่องตามทิศของกล้องต่อต้นใน shader · ทอดเงาได้ (customDepthMaterial ใช้ภาพเดียวกัน — แผ่นหันหาแสงตอนวาดแผนที่เงา)
 * ใช้เฉพาะ Ultra — ของเดิมยังอยู่ในฉาก Ultra ซ่อนด้วยวัสดุคู่ที่มองไม่เห็น (ultra.ts makeTwin · userData.ultraSwap)
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { TreeSpot } from "./campus-env";

const BASE = "/models/floorplan/ultra/";
/** สัดส่วนของภาพในแต่ละ atlas (จากตัวอบ: ครึ่งความกว้างของช่อง ÷ ความสูงต้น) — กลางช่องอยู่ที่ครึ่งความสูงต้น */
const IMPOSTORS = { oak: 0.54, ash: 0.52, bush: 0.665 } as const;
const AZ = 8, EL = [8, 35, 65];
const NEAR_R = 70, NEAR_N = 40;
interface NearSet { spots: TreeSpot[]; imp: THREE.InstancedMesh; reals: THREE.InstancedMesh[]; shown: Set<number> }

export interface TreeKit {
  /** ของใหม่สำหรับจุดต้นไม้ของกลุ่มหนึ่ง (พิกัดของกลุ่มนั้น) */
  build(spots: TreeSpot[]): THREE.Group;
  /** Extreme: ไม้ใหญ่ในป่าที่ใกล้กล้อง (ระยะ NEAR_R ไม่เกิน NEAR_N ต้นต่อชนิด) เป็นต้นจริงแทนภาพหลายมุม · local = ตำแหน่งกล้องในพิกัดของกลุ่ม · on = false คืนภาพหลายมุมทั้งหมด */
  near(g: THREE.Group, local: THREE.Vector3, on: boolean): void;
  setDark(dark: boolean): void;
  dispose(): void;
}

export async function loadTrees(renderer: THREE.WebGLRenderer): Promise<TreeKit> {
  const tl = new THREE.TextureLoader(), aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const tex = (n: string) => tl.loadAsync(`${BASE}impostor-${n}.webp`).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; t.generateMipmaps = true; return t; });
  const gl = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [oakT, ashT, bushT, oakG, ashG] = await Promise.all([tex("oak"), tex("ash"), tex("bush"), gl.loadAsync(`${BASE}tree-oak.glb`), gl.loadAsync(`${BASE}tree-ash.glb`)]);
  const tint = { value: new THREE.Color(1, 1, 1) };

  function impostorMaterials(map: THREE.Texture, ratio: number) {
    const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uMap: { value: map }, uRatio: { value: ratio } }]) as Record<string, THREE.IUniform>;
    uniforms.uMap.value = map; uniforms.uTint = tint;
    const vert = `uniform float uRatio; varying vec2 vUv; varying float vShade;
      #include <fog_pars_vertex>
      void main() {
        vec3 c = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; float s = length(instanceMatrix[1].xyz), spin = atan(instanceMatrix[0].z, instanceMatrix[0].x);
        vec3 d = cameraPosition - c; float az = atan(d.x, d.z) + spin, el = degrees(atan(d.y, length(d.xz)));
        float ai = mod(floor(az / (6.2831853 / ${AZ.toFixed(1)}) + 0.5), ${AZ.toFixed(1)});
        float ei = el < ${((EL[0] + EL[1]) / 2).toFixed(1)} ? 0.0 : el < ${((EL[1] + EL[2]) / 2).toFixed(1)} ? 1.0 : 2.0;
        vec3 right = normalize(vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0])), up = normalize(vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]));
        vec3 p = c + vec3(0.0, s * 0.5, 0.0) + (right * position.x + up * position.y) * s * uRatio;
        vUv = vec2((ai + uv.x) / ${AZ.toFixed(1)}, (2.0 - ei + uv.y) / 3.0); vShade = 0.82 + 0.18 * uv.y;
        vec4 mvPosition = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`;
    const color = new THREE.ShaderMaterial({
      uniforms, fog: true, vertexShader: vert,
      fragmentShader: `uniform sampler2D uMap; uniform vec3 uTint; varying vec2 vUv; varying float vShade;
        #include <fog_pars_fragment>
        void main() { vec4 t = texture2D(uMap, vUv); if (t.a < 0.45) discard; gl_FragColor = vec4(t.rgb * uTint * vShade, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    // เงา: วาดลงแผนที่เงาด้วยรูปทรงและภาพเดียวกัน (ตัดส่วนโปร่งใสทิ้ง) — แผ่นหันหาแสงเพราะใช้กล้องของแสงตอนวาด
    const depth = new THREE.ShaderMaterial({ uniforms: { uMap: { value: map }, uRatio: { value: ratio }, ...THREE.UniformsLib.fog }, vertexShader: vert, fragmentShader: `uniform sampler2D uMap; varying vec2 vUv; void main() { if (texture2D(uMap, vUv).a < 0.45) discard; gl_FragColor = vec4(1.0); }` });
    return { color, depth };
  }
  const mats = { oak: impostorMaterials(oakT, IMPOSTORS.oak), ash: impostorMaterials(ashT, IMPOSTORS.ash), bush: impostorMaterials(bushT, IMPOSTORS.bush) };
  const quad = new THREE.PlaneGeometry(2, 2);
  /** รูปทรงต้นไม้จริงต่อชนิด: ไฟล์ส่งออกให้สูง 1 หน่วย ฐานที่ y = 0 */
  const realParts = [oakG, ashG].map((g) => { const out: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = []; g.scene.updateMatrixWorld(true); g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) out.push({ geo: m.geometry.clone().applyMatrix4(m.matrixWorld), mat: m.material as THREE.Material }); }); return out; });

  const zero = new THREE.Matrix4().makeScale(0, 0, 0), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  function impostorMesh(kind: keyof typeof mats, spots: TreeSpot[]) {
    const im = new THREE.InstancedMesh(quad, mats[kind].color, spots.length); im.customDepthMaterial = mats[kind].depth; im.castShadow = true; im.frustumCulled = false; im.userData.hide = "tree";
    spots.forEach((p, i) => im.setMatrixAt(i, m4.compose(pos.set(p.x, -0.25, p.z), q.setFromAxisAngle(Y, p.spin), sc.set(p.h, p.h, p.h))));
    return im;
  }
  return {
    build(spots) {
      const g = new THREE.Group(); g.name = "ultra-trees";
      const real = spots.filter((p) => p.kind === "real"), forest = spots.filter((p) => p.kind === "forest"), bush = spots.filter((p) => p.kind === "bush");
      // ต้นเดี่ยว: สลับโอ๊ก/แอชตามลำดับ · ป่า: ครึ่งหนึ่งโอ๊ก ครึ่งหนึ่งแอช
      realParts.forEach((parts, k) => {
        const mine = real.filter((_, i) => i % 2 === k); if (!mine.length) return;
        for (const { geo, mat } of parts) {
          const im = new THREE.InstancedMesh(geo, mat, mine.length); im.castShadow = true; im.receiveShadow = true; im.userData.hide = "tree";
          mine.forEach((p, i) => im.setMatrixAt(i, m4.compose(pos.set(p.x, -0.25, p.z), q.setFromAxisAngle(Y, p.spin), sc.set(p.h, p.h, p.h))));
          im.computeBoundingSphere(); g.add(im);
        }
      });
      const f0 = forest.filter((_, i) => i % 2 === 0), f1 = forest.filter((_, i) => i % 2 === 1);
      // ไม้ใหญ่ในป่า: ภาพหลายมุม + ชุดต้นจริงว่าง (count 0) ไว้ให้ near() ใส่ต้นที่ใกล้กล้อง (Extreme)
      const sets: NearSet[] = [];
      ([[f0, "oak", 0], [f1, "ash", 1]] as const).forEach(([fs, kind, k]) => {
        if (!fs.length) return;
        const imp = impostorMesh(kind, fs); g.add(imp);
        const reals = realParts[k].map(({ geo, mat }) => { const im = new THREE.InstancedMesh(geo, mat, Math.min(NEAR_N, fs.length)); im.count = 0; im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; im.userData.hide = "tree"; g.add(im); return im; });
        sets.push({ spots: fs, imp, reals, shown: new Set() });
      });
      g.userData.near = sets;
      if (bush.length) g.add(impostorMesh("bush", bush));
      return g;
    },
    near(g, local, on) {
      for (const s of (g.userData.near ?? []) as NearSet[]) {
        const cap = s.reals[0]?.instanceMatrix.count ?? 0;
        const pick = on ? s.spots.map((p, i) => [i, (p.x - local.x) ** 2 + (p.z - local.z) ** 2] as const).filter(([, d]) => d < NEAR_R * NEAR_R).sort((a, b) => a[1] - b[1]).slice(0, cap) : [];
        const now = new Set(pick.map(([i]) => i));
        if (!now.size && !s.shown.size) continue;
        const at = (p: TreeSpot) => m4.compose(pos.set(p.x, -0.25, p.z), q.setFromAxisAngle(Y, p.spin), sc.set(p.h, p.h, p.h));
        for (const i of s.shown) if (!now.has(i)) s.imp.setMatrixAt(i, at(s.spots[i]));
        for (const i of now) if (!s.shown.has(i)) s.imp.setMatrixAt(i, zero);
        pick.forEach(([i], k) => { const mm = at(s.spots[i]); for (const r of s.reals) r.setMatrixAt(k, mm); });
        for (const r of s.reals) { r.count = pick.length; r.instanceMatrix.needsUpdate = true; }
        s.imp.instanceMatrix.needsUpdate = true; s.shown = now;
      }
    },
    setDark(dark) { tint.value.setRGB(dark ? 0.3 : 1, dark ? 0.34 : 1, dark ? 0.4 : 1); },
    dispose() {
      quad.dispose(); for (const k of Object.keys(mats) as (keyof typeof mats)[]) { mats[k].color.dispose(); mats[k].depth.dispose(); }
      oakT.dispose(); ashT.dispose(); bushT.dispose(); for (const parts of realParts) for (const p of parts) { p.geo.dispose(); p.mat.dispose(); }
    },
  };
}
