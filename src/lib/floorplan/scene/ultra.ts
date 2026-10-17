/**
 * โหมด Ultra ของผังอาคาร 3 มิติ (ระดับแคมปัส · docs/handoff-floorplan-ultra.md) — โหลดเฉพาะตอนผู้ใช้เปิด Ultra (floor-scene.ts import แบบ dynamic)
 *
 * วิธีทำ: ไม่สร้างฉากใหม่ — สลับวัสดุ MeshLambert ของฉากเดิมเป็น MeshStandard "คู่" (adopt) แล้วคัดลอกความทึบ/สี/การมองเห็นจากวัสดุเดิมทุกเฟรม (sync)
 * โค้ดฉากที่จางชั้น/ผิวนอกจึงทำงานกับวัสดุเดิมได้ตามปกติ · ปิด Ultra = คืนวัสดุเดิม (release)
 *
 * ลายผิวซ้ำ (CC0 ambientCG) วางแบบ triplanar ตามพิกัดโลก ไม่ต้องมี UV — ใช้กับรูปทรงที่รวมเป็น mesh เดียวแล้วได้ · ชนิดผิวมาจาก userData.finish ที่ตั้งตอนสร้างวัสดุ
 * (campus-env.ts batch() · exterior-real.ts · ผิวดินใน floor-scene.ts) — วัสดุที่มีภาพของตัวเอง (ถนนมีเส้นจราจร ฯลฯ) ไม่เปลี่ยนสี แต่รับผลพื้นเปียก
 *
 * ระดับ (tier): 1 = A ลายผิว แสงท้องฟ้า เงานุ่ม · 2 = B + AO (N8AO) + bloom · 3 = C + พื้นเปียกสะท้อนจริงตอนฝน — ระบบลดระดับเองเมื่อช้า (nx-floorplan.tsx)
 * กติกาจากต้นแบบ (handoff): ห้าม transmission · ท้องฟ้า HDR ตัดดวงอาทิตย์ออกแล้ว (ไม่งั้นกลบเงาแดด) · tone mapping Neutral (ACES ทำสีซีด)
 */
import * as THREE from "three";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { N8AOPass } from "n8ao";
import { KawaseBlurPass, KernelSize } from "postprocessing";
import { compileSafe, precompileVariant } from "./compile-safe";
import { loadTrees, type TreeKit } from "./ultra-trees";
import { setVehicleProbe } from "./campus-models";
import type { TreeSpot } from "./campus-env";

/** 1–3 = Ultra A/B/C · 4 = Extreme (ทดลอง — ของ Ultra C + เส้นทางคุณภาพสูงสุดของภาพสวยทุกเฟรม: AO เต็มความละเอียด เงา 8K ภาพสะท้อนเต็มทุกเฟรม · ฉากวาดละเอียด 2 เท่าและวาดเงาทุกเฟรม · docs/handoff-floorplan-ultra.md "ระดับ Extreme") */
export type UltraTier = 1 | 2 | 3 | 4;
export type UltraWeather = "clear" | "cloudy" | "rain" | "fog";
export interface UltraEngine {
  /** สลับวัสดุของ mesh ที่ยังไม่ได้สลับในฉาก + ตั้งท้องฟ้า แผนที่เงา — เรียกทุกครั้งหลังฉากถูกสร้าง/เพิ่มของ (ทำซ้ำได้ ไม่สลับซ้ำ) */
  adopt(scene: THREE.Scene): void;
  /** คืนวัสดุเดิมทั้งฉาก (ปิด Ultra หรือเข้าอาคาร) — วัสดุคู่ยังเก็บไว้ใช้ซ้ำ */
  release(scene: THREE.Scene): void;
  setAtmos(dark: boolean, weather: UltraWeather): void;
  setTier(t: UltraTier): void;
  tier(): UltraTier;
  /** คอมไพล์ shader ของ Ultra เบื้องหลัง (รวมชุดที่ใช้ตอนวาดภาพสะท้อน) */
  warm(scene: THREE.Scene, cam: THREE.Camera): Promise<void>;
  /** คอมไพล์ shader ของฉาก (หรือของที่เพิ่งเพิ่มเข้าฉาก) แบบที่ Ultra ใช้วาดจริง — ไม่บล็อกหน้า */
  prewarm(scene: THREE.Scene, cam: THREE.Camera): Promise<void>;
  /** precompileVariant (compile-safe.ts) แบบที่ Ultra วาดจริง: ปลายทาง ท้องฟ้า โทนสี — คอมไพล์ shader ของอีกโหมดกลางวัน/กลางคืนไว้ล่วงหน้า */
  variant(scene: THREE.Scene, cam: THREE.Camera, lightsFrom: THREE.Scene, alive: () => boolean): Promise<void>;
  /** วาดของชุดนี้หนึ่งครั้งด้วยกล้องชั่วคราวลงปลายทางชนิดเดียวกับที่ Ultra วาดจริง — จ่ายค่าเริ่มใช้งานครั้งแรกของ shader (getUniforms ฯลฯ) ตอนโหลด ไม่ใช่ตอนของนั้นเข้าจอครั้งแรก */
  touch(scene: THREE.Scene, obj: THREE.Object3D): void;
  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera): void;
  /** ภาพนิ่งคุณภาพสูงสุด (ปุ่มถ่ายภาพสวย): AO เต็มความละเอียด แผนที่เงา 8K ภาพสะท้อนเต็มความละเอียดทุกเฟรม — เปิดเฉพาะระหว่างถ่าย */
  setHQ(on: boolean, scene: THREE.Scene): void;
  dispose(): void;
}

/**
 * ชนิดผิว (userData.finish) → ชุดลายผิว · s = ขนาดลายหนึ่งรอบ (ม.) · wet = รับน้ำได้แค่ไหน · str = ความเข้มของลาย
 * hp = ตัดคราบก้อนใหญ่ของภาพออก เหลือแค่เม็ดละเอียด (high-pass) แล้วใส่ความต่างสีจาง ๆ ระดับหลายสิบเมตรแทน — ภาพยางมะตอยมีคราบด่างจางเป็นก้อน
 * คูณกับสีถนนเทาอ่อนของแอปแล้วกลายเป็นก้อนขาวซ้ำทุกรอบลาย (ผู้ใช้ทักว่าลายถนน/ลานจอดดูแปลก 2569-10-15)
 */
interface FinishSpec { set?: string; s?: number; rough: number; metal?: number; wet?: number; str?: number; env?: number; hp?: boolean; /** ค่าคูณสีเดิม (กระจกเข้มกว่าสีของแอป) */ tint?: number }
const FINISH: Record<string, FinishSpec> = {
  asphalt: { set: "Asphalt025C", s: 2.2, rough: 0.85, wet: 1, str: 0.8, hp: true },
  paving: { set: "PavingStones130", s: 1.6, rough: 0.8, wet: 1 },
  plaster: { set: "Plaster001", s: 2.5, rough: 0.9, wet: 0.15, str: 0.8 },
  concrete: { set: "Concrete034", s: 3, rough: 0.85, wet: 0.9 },
  roof: { set: "RoofingTiles013A", s: 1.8, rough: 0.7, wet: 0.6 },
  grass: { set: "Grass004", s: 2.5, rough: 0.95, wet: 0.4 },
  land: { set: "Grass004", s: 3.5, rough: 0.95, wet: 0.4, str: 0.55 },
  metal: { rough: 0.38, metal: 0.55 },
  // กระจกเข้มตามมุมมอง (ผู้ใช้เลือก 2569-10-15): ไม่ใช่โลหะ → สะท้อนแบบ Fresnel มองตรงเห็นข้างในมืด (~4%) มองเฉียงสะท้อนท้องฟ้าเกือบเต็ม
  // เดิม metal 0.85 = กระจกเงาทุกมุม · ในอาคารยังไม่วาดตอนดูระดับแคมปัส จึงเข้มแทนการมองทะลุ · กลางคืนเห็นไฟในอาคารเรือง ๆ
  glass: { rough: 0.04, metal: 0.2, env: 3.5, tint: 0.6 },
};
const SETS = ["Asphalt025C", "Plaster001", "Concrete034", "Grass004", "RoofingTiles013A", "PavingStones130"];
const BASE = "/models/floorplan/ultra/";
/** ระนาบของภาพสะท้อนพื้นเปียก: เหนือผิวถนน (-0.25) และขอบทาง (-0.16) — ผิวที่สูงกว่าระนาบจะบังภาพสะท้อนทั้งหมด */
const REFL_Y = -0.14;

interface TexSet { col: THREE.Texture; rgh: THREE.Texture; nrm: THREE.Texture; mean: THREE.Vector3; /** uniform ร่วมของทุกวัสดุที่ใช้ชุดนี้ — Extreme สลับเป็นภาพ 2K ที่นี่ที่เดียว */ u?: { col: { value: THREE.Texture }; rgh: { value: THREE.Texture }; nrm: { value: THREE.Texture } } }
interface Pair { orig: THREE.Material; twin: THREE.Material; dim: number; /** ต้นไม้เดิมที่ถูกแทนด้วยต้นไม้สมจริง — มองไม่เห็นตลอด */ hide?: boolean; /** ความแรงของภาพสะท้อนท้องฟ้าเฉพาะวัสดุนี้ (ผูก envMap ตรง — scene.environment ไม่ใช้ envMapIntensity ของวัสดุ) */ env?: number }

/** โหลดลายผิวและท้องฟ้า (~4.6 MB ครั้งแรก เบราว์เซอร์เก็บในแคช) แล้วสร้างเครื่องวาด */
export async function loadUltra(renderer: THREE.WebGLRenderer): Promise<UltraEngine> {
  const tl = new THREE.TextureLoader(), aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const tex = (u: string, srgb: boolean) => tl.loadAsync(BASE + u).then((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t; });
  const sets: Record<string, TexSet> = {};
  await Promise.all(SETS.map(async (k) => {
    const [col, rgh, nrm] = await Promise.all([tex(`${k}-color.webp`, true), tex(`${k}-roughness.webp`, false), tex(`${k}-normal.webp`, false)]);
    sets[k] = { col, rgh, nrm, mean: meanLinear(col.image as CanvasImageSource) };
  }));
  const hl = new HDRLoader(), skies: Record<string, THREE.Texture> = {};
  const pm = new THREE.PMREMGenerator(renderer);
  await Promise.all((["day", "rain", "night"] as const).map(async (k) => { const h = await hl.loadAsync(`${BASE}sky-${k}.hdr`); h.mapping = THREE.EquirectangularReflectionMapping; skies[k] = pm.fromEquirectangular(h).texture; h.dispose(); }));
  pm.dispose();
  const trees = await loadTrees(renderer);
  // Extreme: ลายผิว 2K (ambientCG ชุดเดียวกัน · public/models/floorplan/ultra/2k) โหลดเมื่อเปิด Extreme ครั้งแรก
  const load2k = () => Promise.all(SETS.map(async (k) => [k, await Promise.all([tex(`2k/${k}-color.webp`, true), tex(`2k/${k}-roughness.webp`, false), tex(`2k/${k}-normal.webp`, false)])] as const));
  return createEngine(renderer, sets, skies, trees, load2k);
}

/** สีเฉลี่ยของลายผิว (ค่าเชิงเส้น) — ลายคูณสีเดิมของวัสดุโดยสีรวมไม่เปลี่ยน */
function meanLinear(img: CanvasImageSource): THREE.Vector3 {
  const cv = document.createElement("canvas"); cv.width = cv.height = 16;
  const g = cv.getContext("2d", { willReadFrequently: true }); if (!g) return new THREE.Vector3(0.5, 0.5, 0.5);
  g.drawImage(img, 0, 0, 16, 16);
  const d = g.getImageData(0, 0, 16, 16).data, lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }, m = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) m[c] += lin(d[i + c]) / 256;
  return new THREE.Vector3(Math.max(m[0], 0.02), Math.max(m[1], 0.02), Math.max(m[2], 0.02));
}

function createEngine(renderer: THREE.WebGLRenderer, sets: Record<string, TexSet>, skies: Record<string, THREE.Texture>, trees: TreeKit, load2k: () => Promise<(readonly [string, THREE.Texture[]])[]>): UltraEngine {
  let tier: UltraTier = 3, dark = false, weather: UltraWeather = "clear", hq = false, hqScene: THREE.Scene | null = null;
  // uniform ที่วัสดุทุกตัวใช้ร่วมกัน (เปลี่ยนค่าเดียวมีผลทั้งฉาก ไม่ต้องคอมไพล์ใหม่)
  const dummy = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); dummy.needsUpdate = true;
  const U = { wet: { value: 0 }, refl: { value: dummy as THREE.Texture }, reflMat: { value: new THREE.Matrix4() }, reflOn: { value: 0 }, reflPass: { value: 0 }, reflPx: { value: new THREE.Vector2(0.002, 0.002) } };
  /**
   * Extreme: ขอบเงานุ่มตามระยะ (PCSS — 2569-10-16): ค้นหาสิ่งบังในแผนที่ความลึกจากมุมดวงอาทิตย์ (pcssRT) แล้วขยายรัศมี PCF ตามระยะห่างสิ่งบัง–ผิวที่รับเงา
   * ใกล้สิ่งบัง (โคนเสา ล้อรถ) เงาคม · ไกล (เงายอดไม้ ขอบหลังคา) เงานุ่ม — แผนที่เงาของ three เป็น sampler2DShadow อ่านความลึกดิบไม่ได้ จึงวาดความลึกแยกอีกชุด
   * ระดับอื่น uOn = 0 = ใช้ getShadow เดิมของ three ทุกอย่าง
   */
  const P = { on: { value: 0 }, depth: { value: dummy as THREE.Texture }, k: { value: 0 }, texel: { value: 1 / 4096 } };
  const PCSS_FN = `
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0 && defined( SHADOWMAP_TYPE_PCF )
uniform float uPcssOn, uPcssK, uPcssTexel; uniform sampler2D uPcssDepth;
float getShadowPCSS( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
  if ( uPcssOn < 0.5 ) return getShadow( shadowMap, shadowMapSize, shadowIntensity, shadowBias, shadowRadius, shadowCoord );
  vec4 sc = shadowCoord; sc.xyz /= sc.w; float z = sc.z + shadowBias;
  if ( sc.x < 0.0 || sc.x > 1.0 || sc.y < 0.0 || sc.y > 1.0 || z > 1.0 ) return 1.0;
  float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2, sum = 0.0, n = 0.0;
  for ( int i = 0; i < 8; i ++ ) { float d = texture2D( uPcssDepth, sc.xy + vogelDiskSample( i, 8, phi ) * ( 28.0 * uPcssTexel ) ).r; if ( d < z - 0.0004 ) { sum += d; n += 1.0; } }
  // ไม่เจอสิ่งบังในแผนที่ความลึกที่หยาบกว่า (ของบาง ๆ) = ใช้ PCF เดิม ไม่ปล่อยให้เงาหาย
  if ( n < 0.5 ) return getShadow( shadowMap, shadowMapSize, shadowIntensity, shadowBias, shadowRadius, shadowCoord );
  float pen = clamp( ( z - sum / n ) * uPcssK, 1.5 * uPcssTexel, 40.0 * uPcssTexel ), s = 0.0;
  for ( int i = 0; i < 12; i ++ ) s += texture( shadowMap, vec3( sc.xy + vogelDiskSample( i, 12, phi + 1.3 ) * pen, z ) );
  return mix( 1.0, s / 12.0, shadowIntensity );
}
#endif
`;
  /** แทรก PCSS ให้วัสดุคู่ (ต่อจาก onBeforeCompile เดิม เช่น triplanar) — คีย์ของ shader ต่อท้าย |pcss */
  function pcss(m: THREE.Material) {
    const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
    m.onBeforeCompile = (sh, r) => {
      prev.call(m, sh, r);
      Object.assign(sh.uniforms, { uPcssOn: P.on, uPcssDepth: P.depth, uPcssK: P.k, uPcssTexel: P.texel });
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <shadowmap_pars_fragment>", "#include <shadowmap_pars_fragment>\n" + PCSS_FN)
        .replace("#include <lights_fragment_begin>", THREE.ShaderChunk.lights_fragment_begin.replace("getShadow( directionalShadowMap[ i ]", "getShadowPCSS( directionalShadowMap[ i ]"));
    };
    m.customProgramCacheKey = () => prevKey.call(m) + "|pcss";
  }
  const twinOf = new WeakMap<THREE.Material, Pair>();
  let pairs: Pair[] = [];
  const twins = new Set<THREE.Material>();

  function triplanar(m: THREE.MeshStandardMaterial, set: TexSet, scale: number, wetK: number, str: number, hp = false) {
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uCol: (set.u ??= { col: { value: set.col }, rgh: { value: set.rgh }, nrm: { value: set.nrm } }).col, uRgh: set.u.rgh, uNrm: set.u.nrm, uMean: { value: set.mean }, uScale: { value: scale }, uWet: U.wet, uWetK: { value: wetK }, uStr: { value: str }, uHp: { value: hp ? 1 : 0 }, uRefl: U.refl, uReflMat: U.reflMat, uReflOn: U.reflOn, uReflPass: U.reflPass, uReflPx: U.reflPx });
      sh.vertexShader = "varying vec3 vUW; varying vec3 vUN;\n" + sh.vertexShader.replace("#include <worldpos_vertex>", `#include <worldpos_vertex>
        vec4 uwp = vec4(transformed, 1.0); vec3 un = objectNormal;
        #ifdef USE_BATCHING
          uwp = batchingMatrix * uwp; un = mat3(batchingMatrix) * un;
        #endif
        #ifdef USE_INSTANCING
          uwp = instanceMatrix * uwp; un = mat3(instanceMatrix) * un;
        #endif
        vUW = (modelMatrix * uwp).xyz; vUN = normalize(mat3(modelMatrix) * un);`);
      sh.fragmentShader = "varying vec3 vUW; varying vec3 vUN; uniform sampler2D uCol, uRgh, uNrm, uRefl; uniform mat4 uReflMat; uniform vec2 uReflPx; uniform vec3 uMean; uniform float uScale, uWet, uWetK, uStr, uHp, uReflOn, uReflPass;\n" + sh.fragmentShader
        .replace("#include <map_fragment>", `#include <map_fragment>
          // ตอนวาดภาพสะท้อน: ผิวพื้นที่อยู่ใต้ระนาบสะท้อนไม่ต้องวาด (ไม่งั้นพื้นบังทุกอย่างในภาพสะท้อน)
          // ตัดใน shader แทน renderer.clippingPlanes — การสลับ clippingPlanes ทุกเฟรมทำให้ three หาโปรแกรม shader ใหม่ของทุกวัสดุ (CPU +8 ms ต่อเฟรม วัดแล้ว)
          if (uReflPass > 0.5 && vUW.y < ${REFL_Y.toFixed(2)}) discard;
          vec3 uN = normalize(vUN); vec3 bw = pow(abs(uN), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
          vec2 uvX = vUW.zy / uScale, uvY = vUW.xz / uScale, uvZ = vUW.xy / uScale;
          vec3 tc = texture2D(uCol, uvX).rgb * bw.x + texture2D(uCol, uvY).rgb * bw.y + texture2D(uCol, uvZ).rgb * bw.z;
          vec3 tn = tc / uMean;
          if (uHp > 0.5) {
            // high-pass: หารด้วยภาพเดียวกันที่ mip 5 (32 × 32 ช่องต่อรอบลาย — ยังเห็นคราบแต่ไม่เห็นเม็ดหิน) → คราบหาย เหลือเม็ดหิน
            // ระดับ mip ตายตัว (textureLod) ไม่ใช่ bias — bias ไปบวกกับระดับที่ GPU เลือก ใกล้กล้องเลยได้สีเฉลี่ยทั้งภาพ (ไม่ตัดอะไรเลย) · ไกลกว่า mip 5 ใช้ระดับเดียวกับภาพจริง = ผิวเรียบ
            float hpL = max(5.0, log2(max(max(length(dFdx(vUW)), length(dFdy(vUW))), 1e-6) / uScale * 1024.0));
            vec3 tb = textureLod(uCol, uvX, hpL).rgb * bw.x + textureLod(uCol, uvY, hpL).rgb * bw.y + textureLod(uCol, uvZ, hpL).rgb * bw.z;
            float lum = dot(tc / max(tb, vec3(0.004)), vec3(0.333));
            // ความต่างสีระดับ 30–40 ม. (ผิวซ่อม รอยล้อ) จากภาพคราบเดิมที่ขยายใหญ่ — ห่างกันมากจนไม่เห็นเป็นตาราง
            float wear = textureLod(uCol, vUW.xz / 37.0 + 0.17, 4.0).r / uMean.r;
            tn = vec3(clamp(lum, 0.55, 1.5) * mix(1.0, wear, 0.25));
          }
          diffuseColor.rgb *= mix(vec3(1.0), tn, uStr);
          float wetM = uWet * uWetK * smoothstep(0.6, 0.9, bw.y) * step(0.0, uN.y);
          // ฝนตก: ผิวเปียกทั่วไป = หมาด (เงาน้อย สะท้อนจาง) · เฉพาะแอ่งน้ำเป็นกระจก — ผู้ใช้แจ้ง 2569-10-16 ว่าถนน Extreme สะท้อนทั้งเส้นเหมือนน้ำท่วม
          // (เดิมผิวนอกแอ่ง roughness 0.32 + สะท้อน 30–54% · แอ่งครอบ ~ครึ่งถนน) — ลดแอ่งเหลือเป็นหย่อม ผิวนอกแอ่ง roughness 0.58 สะท้อน ~6–10%
          float puddle = smoothstep(0.5, 0.64, texture2D(uRgh, vUW.xz / 37.0 + 0.31).g);
          diffuseColor.rgb *= 1.0 - 0.38 * wetM;`)
        .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
          float tr = texture2D(uRgh, uvX).g * bw.x + texture2D(uRgh, uvY).g * bw.y + texture2D(uRgh, uvZ).g * bw.z;
          roughnessFactor = mix(roughnessFactor, roughnessFactor * (0.55 + tr * 0.6), uStr);
          roughnessFactor = mix(roughnessFactor, mix(0.58, 0.05, puddle), wetM);`)
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
          {
            vec3 tX = texture2D(uNrm, uvX).xyz * 2.0 - 1.0, tY = texture2D(uNrm, uvY).xyz * 2.0 - 1.0, tZ = texture2D(uNrm, uvZ).xyz * 2.0 - 1.0;
            tX = vec3(tX.xy + uN.zy, abs(tX.z) * uN.x); tY = vec3(tY.xy + uN.xz, abs(tY.z) * uN.y); tZ = vec3(tZ.xy + uN.xy, abs(tZ.z) * uN.z);
            vec3 wn = normalize(mix(uN, normalize(tX.zyx * bw.x + tY.xzy * bw.y + tZ.xyz * bw.z), uStr * (1.0 - 0.8 * wetM * puddle) * (1.0 - 0.75 * uHp)));
            normal = normalize(mat3(viewMatrix) * wn) * faceDirection;
          }`)
        .replace("#include <opaque_fragment>", `
          if (uReflOn > 0.5 && wetM > 0.001 && vUW.y < 0.9) {
            // ภาพสะท้อนเกลี่ยด้วย Kawase แล้ว (renderRefl) · สั่นจุดอ่านครึ่งช่องด้วย noise ต่อพิกเซล (interleaved gradient noise) ให้ขั้นของภาพ 40% กลายเป็นเกรนละเอียด
            // ผิวขรุขระ (ไม่ใช่แอ่งน้ำ) ภาพสะท้อนบิดตามลาย normal มากกว่า — แอ่งน้ำนิ่งเหมือนกระจก
            float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
            vec4 rp = uReflMat * vec4(vUW, 1.0); vec2 ruv = rp.xy / rp.w + (texture2D(uNrm, uvY).xy - 0.5) * 0.012 * (1.0 - puddle) + ign * uReflPx;
            vec3 rc = texture2D(uRefl, ruv).rgb; float ndv = clamp(dot(normalize(cameraPosition - vUW), uN), 0.0, 1.0);
            float fr = 0.04 + 0.96 * pow(1.0 - ndv, 5.0);
            outgoingLight = mix(outgoingLight, rc, wetM * (1.0 - smoothstep(0.15, 0.85, vUW.y - ${REFL_Y.toFixed(2)})) * clamp((0.06 + 0.94 * puddle) * (0.45 + 0.55 * fr) * 1.6, 0.0, 0.9));
          }
          #include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => "ultra-tri2:" + set.col.uuid;
  }

  /** วัสดุคู่ของวัสดุเดิม — MeshLambert → MeshStandard ตามชนิดผิว · วงไฟแบบบวกแสง → สำเนาที่หรี่ลง (มี tone mapping + bloom แล้ว) */
  function makeTwin(o: THREE.Material): Pair | null {
    // ต้นไม้เดิมที่ Ultra แทนด้วยต้นไม้สมจริง (campus-env TreeSpot)
    if (o.userData.ultraSwap) return { orig: o, twin: new THREE.MeshBasicMaterial({ visible: false }), dim: 1, hide: true };
    if ((o as THREE.MeshLambertMaterial).isMeshLambertMaterial) {
      const l = o as THREE.MeshLambertMaterial;
      const m = new THREE.MeshStandardMaterial({ color: l.color, map: l.map, emissive: l.emissive, emissiveMap: l.emissiveMap, emissiveIntensity: l.emissiveIntensity, side: l.side, transparent: l.transparent, opacity: l.opacity, depthWrite: l.depthWrite, depthTest: l.depthTest, alphaTest: l.alphaTest, vertexColors: l.vertexColors, fog: l.fog, polygonOffset: l.polygonOffset, polygonOffsetFactor: l.polygonOffsetFactor, polygonOffsetUnits: l.polygonOffsetUnits, roughness: 0.88, metalness: 0 });
      m.userData = l.userData; m.name = l.name;
      const f = FINISH[l.userData.finish as string];
      if (f) {
        m.roughness = f.rough; m.metalness = f.metal ?? 0; if (f.env) m.envMapIntensity = f.env;
        if (f.set && sets[f.set] && !l.map) triplanar(m, sets[f.set], f.s ?? 3, f.wet ?? 0, f.str ?? 1, f.hp);
      }
      // ผิวที่มีภาพของตัวเอง (ถนนมีเส้นจราจร ลายหินของลาน ฯลฯ): ไม่เปลี่ยนสี แต่หงายขึ้นแล้วเปียกได้
      if (!f?.set && l.map && !l.transparent) triplanar(m, sets.Concrete034, 3, 1, 0);
      pcss(m);
      return { orig: o, twin: m, dim: f?.tint ?? 1, env: f?.env };
    }
    const b = o as THREE.MeshBasicMaterial;
    if (b.isMeshBasicMaterial && b.blending === THREE.AdditiveBlending) { const m = b.clone(); m.userData = b.userData; return { orig: o, twin: m, dim: 0.4 }; }
    return null;
  }

  // แผนที่เงา: Ultra 4096 + ขอบนุ่ม · ค่าเดิมเก็บไว้คืนตอนปิด
  function shadow(scene: THREE.Scene, on: boolean) {
    scene.traverse((o) => {
      const l = o as THREE.DirectionalLight; if (!l.isDirectionalLight || !l.castShadow) return;
      const n = on ? (hq ? 8192 : 4096) : ((l.userData.ultraMap as number | undefined) ?? 2048);
      if (on && l.userData.ultraMap === undefined) { l.userData.ultraMap = l.shadow.mapSize.x; l.userData.ultraRadius = l.shadow.radius; }
      // เปลี่ยนขนาด = แผนที่เงาถูกสร้างใหม่ในเฟรมถัดไป — ภาพสะท้อนต้องรอจนมีแผนที่ใหม่ (ดู shadowReady)
      if (l.shadow.mapSize.x !== n) { l.shadow.mapSize.set(n, n); l.shadow.map?.dispose(); (l.shadow as { map: THREE.WebGLRenderTarget | null }).map = null; reflReady = false; U.reflOn.value = 0; }
      // รัศมีขอบเงา (texel): กรอบเงา 180 ม. / 4096 ≈ 4.4 ซม. ต่อ texel · 3 texel ≈ 13 ซม. ≈ ขอบเงาจริงของแดดที่ระยะ 10–15 ม.
      l.shadow.radius = on ? 3 : ((l.userData.ultraRadius as number | undefined) ?? 1);
    });
  }
  const sky = () => (dark ? skies.night : weather === "rain" || weather === "fog" || weather === "cloudy" ? skies.rain : skies.day);
  const skyK = () => (dark ? 0.6 : weather === "rain" ? 0.7 : 0.6);

  // ── ภาพสะท้อนพื้นเปียก: กล้องสะท้อนข้ามระนาบพื้น ตัดผิวพื้นใต้ระนาบใน shader (uReflPass) ลง RT ความละเอียด 34% วาดเฟรมเว้นเฟรม (กล้องนิ่งทุก 3 เฟรม) ระยะ 120 ม. ──
  //    ภาพสวย (hq) เต็มความละเอียด ทุกเฟรม 160 ม. · ลดจาก 40% / 160 ม. เมื่อ 2569-10-17 (ฝนกลางคืนกิน GPU)
  const vcam = new THREE.PerspectiveCamera(), reflRT = new THREE.WebGLRenderTarget(16, 16), reflBlurRT = new THREE.WebGLRenderTarget(16, 16, { depthBuffer: false });
  // เกลี่ยภาพสะท้อนแบบ Kawase (postprocessing — มาพร้อม N8AO อยู่แล้ว) ที่ความละเอียดเดียวกับภาพสะท้อน: ขอบนุ่มแบบผิวเปียกจริง ไม่หยักเป็นขั้น
  const kawase = new KawaseBlurPass({ kernelSize: KernelSize.VERY_SMALL, resolutionScale: 1 });
  const vp = new THREE.Vector3(), lp = new THREE.Vector3(), rm = new THREE.Matrix4(), nrm = new THREE.Vector3(0, 1, 0);
  let reflTick = 0, reflReady = false, reflScene: THREE.Scene | null = null;
  const reflCamLast = new THREE.Matrix4();
  function placeVcam(cam: THREE.PerspectiveCamera): boolean {
    vp.setFromMatrixPosition(cam.matrixWorld); if (vp.y < REFL_Y + 0.05) return false;
    rm.extractRotation(cam.matrixWorld); lp.set(0, 0, -1).applyMatrix4(rm).add(vp);
    vcam.position.set(vp.x, 2 * REFL_Y - vp.y, vp.z); vcam.up.set(0, 1, 0).applyMatrix4(rm).reflect(nrm); vcam.lookAt(lp.x, 2 * REFL_Y - lp.y, lp.z);
    vcam.near = cam.near; vcam.far = Math.min(cam.far, hq ? 160 : 120); vcam.fov = cam.fov; vcam.aspect = cam.aspect; vcam.updateProjectionMatrix(); vcam.updateMatrixWorld();
    U.reflMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(vcam.projectionMatrix).multiply(vcam.matrixWorldInverse);
    return true;
  }
  function renderRefl(scene: THREE.Scene, cam: THREE.PerspectiveCamera, w: number, h: number) {
    const k = hq ? 1 : 0.34, rw = Math.max(16, Math.round(w * k)), rh = Math.max(16, Math.round(h * k)); if (reflRT.width !== rw || reflRT.height !== rh) { reflRT.setSize(rw, rh); reflBlurRT.setSize(rw, rh); kawase.setSize(rw, rh); U.reflPx.value.set(1 / rw, 1 / rh); }
    if (!placeVcam(cam)) { U.reflOn.value = 0; return; }
    const prevT = renderer.getRenderTarget(), sm = renderer.shadowMap.needsUpdate;
    U.refl.value = dummy; U.reflOn.value = 0; renderer.shadowMap.needsUpdate = false;
    U.reflPass.value = 1; renderer.setRenderTarget(reflRT); renderer.clear(); renderer.render(scene, vcam); U.reflPass.value = 0;
    kawase.render(renderer, reflRT, reflBlurRT); renderer.setRenderTarget(prevT);
    renderer.shadowMap.needsUpdate = sm; U.refl.value = reflBlurRT.texture; U.reflOn.value = 1;
  }
  // ภาพสะท้อนวาดก่อนแผนที่เงาถูกสร้าง = WebGL "Mismatch between texture format and sampler type" (ต้นแบบ) — รอจนเงามีแผนที่แล้ว
  const shadowReady = (scene: THREE.Scene) => { let ok = false; scene.traverse((o) => { const l = o as THREE.DirectionalLight; if (l.isDirectionalLight && l.castShadow && l.shadow.map) ok = true; }); return ok; };
  /** ไฟที่ทอดเงาของแต่ละฉาก (เก็บไว้ ไม่เดินทั้งฉากทุกเฟรม) — ภาพสะท้อนรอบทิศต้องรอให้ทุกดวงมีแผนที่เงา: เข้า Extreme แผนที่เงาถูกสร้างใหม่เป็น 8K ถ้าวาดก่อน = "Mismatch between texture format and sampler type" (เจอ 2569-10-16) */
  const casters = new WeakMap<THREE.Scene, THREE.DirectionalLight[]>();
  const shadowsAll = (scene: THREE.Scene) => { let ls = casters.get(scene); if (!ls) { ls = []; scene.traverse((o) => { const l = o as THREE.DirectionalLight; if (l.isDirectionalLight && l.castShadow) ls!.push(l); }); casters.set(scene, ls); } return ls.every((l) => !!l.shadow.map); };

  // ── ขั้นตอนหลังเรนเดอร์ (tier ≥ 2): N8AO วาดฉาก + AO → bloom → tone mapping/sRGB ──
  let composer: EffectComposer | null = null, ao: N8AOPass | null = null, bloom: UnrealBloomPass | null = null, grainU: { value: number } | null = null, grainN = 0;
  const sz = new THREE.Vector2();
  function ensureComposer(scene: THREE.Scene, cam: THREE.PerspectiveCamera) {
    renderer.getDrawingBufferSize(sz);
    if (!composer) {
      composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(sz.x, sz.y, { type: THREE.HalfFloatType }));
      ao = new N8AOPass(scene, cam, sz.x, sz.y);
      // ขอบเรียบ: ภาพหลักของ N8AO วาดแบบ MSAA 4 เท่า (ไม่มี = ขอบหยักกว่าโหมดปกติที่เปิด antialias)
      ao.beautyRenderTarget.samples = 4;
      Object.assign(ao.configuration, { aoRadius: 3, distanceFalloff: 1, intensity: 2.2, gammaCorrection: false, halfRes: true, depthAwareUpsampling: true });
      ao.setQualityMode("Medium");
      // ปิดโหมดแยกวัตถุโปร่งแสง (N8AO เปิดเองเมื่อฉากมีวัสดุ transparent): วาดทั้งฉากเพิ่ม 2 รอบ + เดินทั้งฉาก 4 รอบทุกเฟรม
      // = CPU ~54% ของเฟรม ตอนซูมลงพื้น (รถคมชัดชิ้นย่อยเยอะ) วัด 1650S มุมต่ำ ~29 fps — ผู้ใช้แจ้ง RTX 5060 Ti เหลือ 60–75 (2569-10-16)
      // แลกกับ: ผิวโปร่งแสงที่ไม่เขียนความลึก (กระจก น้ำ) ได้เงาในซอกของสิ่งที่อยู่ข้างหลังทับเล็กน้อย
      (ao as unknown as { autoDetectTransparency: boolean }).autoDetectTransparency = false; ao.configuration.transparencyAware = false;
      composer.addPass(ao);
      bloom = new UnrealBloomPass(new THREE.Vector2(sz.x / 2, sz.y / 2), 0.12, 0.45, 3); composer.addPass(bloom);
      // ขั้นสุดท้าย (tone mapping + sRGB) ใส่เกรนละเอียดแบบสามเหลี่ยม ±2/255 ในตัวเดียวกัน (ไม่เพิ่มการวาดเต็มจอ) — กลบแถบสีเป็นขั้นของท้องฟ้ากลางคืนและเงานุ่ม
      const out = new OutputPass(); grainU = { value: 0 }; out.uniforms.uGrain = grainU;
      out.material.fragmentShader = out.material.fragmentShader.replace("uniform sampler2D tDiffuse;", "uniform sampler2D tDiffuse;\nuniform float uGrain;")
        .replace(/}\s*$/, `\tvec2 gp = gl_FragCoord.xy + vec2(uGrain * 7.13, uGrain * 3.71);
\t\tfloat g1 = fract(sin(dot(gp, vec2(12.9898, 78.233))) * 43758.5453), g2 = fract(sin(dot(gp, vec2(39.3468, 11.1353))) * 24634.6345);
\t\tgl_FragColor.rgb += (g1 + g2 - 1.0) * (2.0 / 255.0);
\t}`);
      composer.addPass(out);
    }
    const pr = renderer.getPixelRatio();
    if (composer.renderTarget1.width !== sz.x || composer.renderTarget1.height !== sz.y) { composer.setPixelRatio(pr); composer.setSize(sz.x / pr, sz.y / pr); }
    ao!.scene = scene; ao!.camera = cam;
    // รัศมี AO ตามความสูงกล้อง: ภาพแคมปัสปกติ 3 ม. · ซูมใกล้ระดับคนเดิน (กล้องห่าง ~1.5 ม. ซูมเข้าร้านได้แล้ว 419d0a53) เหลือ 0.4 ม. — รัศมี 3 ม. ตอนใกล้ ทำเงามืดเป็นวงใหญ่ผิดสเกล
    // N8AO อ่านค่านี้เป็น uniform ทุกเฟรม (ไม่คอมไพล์ใหม่)
    ao!.configuration.aoRadius = THREE.MathUtils.clamp((cam.position.y + 0.3) * 0.08, 0.4, 3);
    if (ao!.configuration.halfRes === hq) { ao!.configuration.halfRes = !hq; ao!.setQualityMode(hq ? "Ultra" : "Medium"); }
    // กลางวัน: เรืองเฉพาะของที่สว่างจัด (ผนังขาวโดนแดดต้องไม่เรือง) · กลางคืน: ไฟถนน ไฟรถ โถงที่เปิดไฟ
    bloom!.threshold = dark ? 0.9 : 3; bloom!.strength = dark ? 0.4 : 0.12; bloom!.radius = dark ? 0.25 : 0.45;
  }

  // ── Extreme กลางคืน: ลำแสงใต้โคมไฟ (ผู้ใช้เลือก 2569-10-15) — กรวยโปร่งแสงแบบบวกแสงจากดวงไฟถึงพื้นต่อโคม (InstancedMesh ต่อกลุ่ม) ──
  // สว่างใกล้ดวงไฟแล้วจางลงถึงพื้น · ขอบกรวยจางตามมุมมอง (ไม่เห็นเป็นกรวยทึบ) · ฝน/หมอกเข้มขึ้น (ละอองน้ำรับแสง) · ระดับอื่นและกลางวันซ่อน
  const beamGeo = new THREE.ConeGeometry(1, 1, 20, 1, true).translate(0, -0.5, 0);
  const beamK = { value: 0 };
  /** บัฟเฟอร์เล็กแบบเดียวกับที่ Ultra วาดจริง (HalfFloat · linear) ไว้ให้ prewarm ตั้งเป็นปลายทางระหว่าง compile */
  const warmRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  /** ความลึกจากมุมดวงอาทิตย์สำหรับ PCSS (หาเฉพาะระยะสิ่งบัง — ละเอียดน้อยกว่าแผนที่เงาได้) วาดเฟรมเว้นเฟรม · ความนุ่ม 0.03 ม. ต่อระยะสิ่งบัง 1 ม. */
  const pcssRT = new THREE.WebGLRenderTarget(2048, 2048, { depthBuffer: true }); pcssRT.depthTexture = new THREE.DepthTexture(2048, 2048);
  const pcssMat = new THREE.MeshBasicMaterial({ colorWrite: false });
  let pcssTick = 0;
  function renderPcss(scene: THREE.Scene) {
    const l = casters.get(scene)?.[0];
    if (!l?.shadow.map) { P.on.value = 0; return; }
    const sc = l.shadow.camera as THREE.OrthographicCamera;
    if (pcssTick++ % 2 === 0) {
      const prevT = renderer.getRenderTarget(), bg = scene.background, ov = scene.overrideMaterial, sm = renderer.shadowMap.needsUpdate;
      scene.background = null; scene.overrideMaterial = pcssMat; renderer.shadowMap.needsUpdate = false;
      renderer.setRenderTarget(pcssRT); renderer.clear(); renderer.render(scene, sc);
      renderer.setRenderTarget(prevT); scene.background = bg; scene.overrideMaterial = ov; renderer.shadowMap.needsUpdate = sm;
    }
    P.depth.value = pcssRT.depthTexture!; P.texel.value = 1 / l.shadow.mapSize.x; P.k.value = (0.03 * (sc.far - sc.near)) / (sc.right - sc.left); P.on.value = 1;
  }
  /** กลุ่มต้นไม้สมจริงในฉาก — Extreme สลับไม้ใหญ่ในป่าที่ใกล้กล้องเป็นต้นจริงทุก 12 เฟรม (ultra-trees.ts near) */
  let treeGroups: THREE.Group[] = [], treeTick = 0;
  let hi2k: Promise<boolean> | null = null, on2k = false; const hiTex: Record<string, THREE.Texture[]> = {};
  const camLocal = new THREE.Vector3();
  const beamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uK: beamK },
    vertexShader: `varying float vH; varying vec3 vN; varying vec3 vV;
      void main() { vH = -position.y; vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix * instanceMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `uniform float uK; varying float vH; varying vec3 vN; varying vec3 vV;
      void main() { float edge = pow(abs(dot(normalize(vN), normalize(vV))), 3.0), fall = pow(1.0 - clamp(vH, 0.0, 1.0), 2.4) * smoothstep(0.0, 0.06, vH); gl_FragColor = vec4(vec3(1.0, 0.86, 0.6) * uK * edge * fall, 1.0); }`,
  });
  function buildBeams(list: number[][]) {
    const m = new THREE.InstancedMesh(beamGeo, beamMat, list.length), q = new THREE.Matrix4();
    // ดวงไฟอยู่เหนือพื้นของชิ้น (−0.25) — กรวยเริ่มใต้ดวงไฟเล็กน้อย กว้างที่พื้นราวครึ่งรัศมีวงแสง
    list.forEach(([x, y, z, r], i) => { const h = Math.max(0.3, y - 0.12 + 0.25), w = Math.max(0.6, r * 0.36); m.setMatrixAt(i, q.makeScale(w, h, w).setPosition(x, y - 0.12, z)); });
    m.computeBoundingSphere(); m.renderOrder = 3; m.userData.ultraKeep = true; m.castShadow = false; m.receiveShadow = false;
    return m;
  }

  // ── Extreme: ภาพสะท้อนรอบทิศของฉากจริง (ผู้ใช้เลือก 2569-10-15 แทน SSR แบบเต็มจอที่หนักและขาดเป็นรอยขอบจอ) ──
  // กล้อง 6 ทิศที่ตำแหน่งกล้องหลัก วาดฉากจริงทีละทิศ (ทิศละ 2 เฟรม ครบรอบ 12 เฟรม) ลงลูกบาศก์ 256 px → กระจกอาคาร รถคมชัด อาคารสำเร็จรูป สะท้อนตึก ต้นไม้ ท้องฟ้าจริง
  const probeRT = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const probeCam = new THREE.CubeCamera(0.5, 400, probeRT);
  let probeFace = 0, probeTick = 0, probeOn = false, probeReady = false;
  function updateProbe(scene: THREE.Scene, cam: THREE.PerspectiveCamera) {
    if (probeCam.coordinateSystem !== renderer.coordinateSystem) { probeCam.coordinateSystem = renderer.coordinateSystem; probeCam.updateCoordinateSystem(); }
    if (++probeTick % 2) return;
    if (probeFace === 0) { probeCam.position.setFromMatrixPosition(cam.matrixWorld); probeCam.updateMatrixWorld(true); }
    const prevT = renderer.getRenderTarget(), sm = renderer.shadowMap.needsUpdate, fc = probeCam.children[probeFace] as THREE.PerspectiveCamera;
    renderer.shadowMap.needsUpdate = false; probeRT.texture.generateMipmaps = probeFace === 5;
    renderer.setRenderTarget(probeRT, probeFace); renderer.render(scene, fc); renderer.setRenderTarget(prevT);
    renderer.shadowMap.needsUpdate = sm;
    if (probeFace === 5) { probeRT.texture.needsPMREMUpdate = true; probeReady = true; }
    probeFace = (probeFace + 1) % 6;
  }

  function sync() {
    for (const p of pairs) {
      const o = p.orig as THREE.MeshLambertMaterial, t = p.twin as THREE.MeshStandardMaterial;
      if (t.transparent !== o.transparent) { t.transparent = o.transparent; t.needsUpdate = true; }
      t.opacity = o.opacity; t.visible = p.hide ? false : o.visible; t.depthWrite = o.depthWrite;
      if (o.color) t.color.copy(o.color).multiplyScalar(p.dim);
      // ของเรืองแสงในวัสดุ Lambert (ดาวน์ไลท์ใต้ระเบียง หน้าต่างที่เปิดไฟ): Ultra มี bloom แล้ว ค่าเดิมทำให้เรืองเป็นก้อนใหญ่ — หรี่ลงครึ่งหนึ่ง
      if (o.emissive && t.emissive) { t.emissive.copy(o.emissive); t.emissiveIntensity = o.emissiveIntensity * 0.5; }
      // ผิวที่ต้องสะท้อนท้องฟ้าแรงกว่าทั้งฉาก (กระจก): three ใช้ scene.environmentIntensity แทน envMapIntensity ของวัสดุเมื่อภาพมาจาก scene.environment
      // → ผูกภาพท้องฟ้าเข้าวัสดุตรง ๆ (ค่า env ของ FINISH เดิมจึงไม่เคยมีผลมาก่อน 2569-10-15)
      if (p.env) { const s = probeOn && probeReady ? probeRT.texture : sky(); if (t.envMap !== s) { if (!t.envMap) t.needsUpdate = true; t.envMap = s; } t.envMapIntensity = p.env * skyK(); }
    }
  }

  const engine: UltraEngine = {
    adopt(scene) {
      const next: Pair[] = [], seen = new Set<Pair>();
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh; if (!mesh.isMesh || Array.isArray(mesh.material)) return;
        let p = mesh.userData.ultraOrig ? twinOf.get(mesh.userData.ultraOrig as THREE.Material) : undefined;
        if (!p) {
          const o = mesh.material as THREE.Material; p = twinOf.get(o) ?? makeTwin(o) ?? undefined; if (!p) return;
          twinOf.set(o, p); twins.add(p.twin); mesh.userData.ultraOrig = o; mesh.material = p.twin;
        }
        if (!seen.has(p)) { seen.add(p); next.push(p); }
      });
      // วัสดุคู่ที่ไม่อยู่ในฉากนี้แล้ว (ของฉากเก่าที่ถูกสร้างใหม่) — แค่เลิกนับ ไม่ทิ้งที่นี่: floor-scene disposeTree ทิ้งเองหลังวาดเฟรมถัดไป
      // ทิ้งตรงนี้เคยทำ compileAsync ของ three ที่ยังรอคอมไพล์อยู่ล้ม ("reading 'isReady'" — วัสดุถูกลบจาก properties ระหว่างรอ) แล้วฉากค้างไม่วาดต่อ
      const live = new Set(next.map((p) => p.twin)); for (const t of twins) if (!live.has(t)) twins.delete(t);
      pairs = next; sync();
      // ต้นไม้สมจริง: กลุ่มของสภาพแวดล้อมที่มีจุดต้นไม้ (userData.trees) ได้กลุ่มต้นไม้ใหม่หนึ่งครั้ง
      const hosts: THREE.Object3D[] = []; scene.traverse((o) => { if (Array.isArray(o.userData.trees) && !o.userData.ultraTreeGroup) hosts.push(o); });
      for (const h of hosts) { const g = trees.build(h.userData.trees as TreeSpot[]); g.traverse((x) => { x.userData.ultraKeep = true; }); h.add(g); h.userData.ultraTreeGroup = g; treeGroups.push(g); }
      treeGroups = treeGroups.filter((g) => g.parent);
      // ลำแสงใต้โคมไฟ: mesh ดวงไฟของกลุ่มของวาง (userData.lampBeams — มีเฉพาะฉากกลางคืน) ได้กรวยหนึ่งชุดต่อ mesh
      const lamps: THREE.Object3D[] = []; scene.traverse((o) => { if (Array.isArray(o.userData.lampBeams) && !o.userData.ultraBeams && o.parent) lamps.push(o); });
      for (const o of lamps) { const b = buildBeams(o.userData.lampBeams as number[][]); o.parent!.add(b); o.userData.ultraBeams = b; }
      scene.environment = sky(); scene.environmentIntensity = skyK();
      shadow(scene, true);
    },
    release(scene) {
      scene.traverse((obj) => { const mesh = obj as THREE.Mesh; const o = mesh.userData?.ultraOrig as THREE.Material | undefined; if (o) { mesh.material = o; delete mesh.userData.ultraOrig; } });
      // เก็บวัสดุคู่ไว้ (twinOf) — เปิดกลับ (ออกจากอาคาร ออกจากโหมดแก้ไข) ใช้ shader ที่คอมไพล์แล้วได้ทันที ไม่ต้องรอคอมไพล์ใหม่
      const hosts: THREE.Object3D[] = []; scene.traverse((o) => { if (o.userData.ultraTreeGroup) hosts.push(o); });
      for (const h of hosts) { const g = h.userData.ultraTreeGroup as THREE.Group; h.remove(g); g.traverse((x) => { if ((x as THREE.InstancedMesh).isInstancedMesh) (x as THREE.InstancedMesh).dispose(); }); delete h.userData.ultraTreeGroup; }
      const lit: THREE.Object3D[] = []; scene.traverse((o) => { if (o.userData.ultraBeams) lit.push(o); });
      for (const o of lit) { const b = o.userData.ultraBeams as THREE.InstancedMesh; b.parent?.remove(b); b.dispose(); delete o.userData.ultraBeams; }
      pairs = []; scene.environment = null; shadow(scene, false);
      renderer.toneMapping = THREE.NoToneMapping;
    },
    setAtmos(d, w) { dark = d; weather = w; U.wet.value = w === "rain" ? 1 : 0; trees.setDark(d); },
    // Extreme = เปิด hq ค้างไว้ (แผนที่เงาเปลี่ยนขนาดในเฟรมถัดไปที่วาด — setTier ไม่มีฉากในมือ)
    setTier(t) { tier = t; if (t < 3) U.reflOn.value = 0; const want = t === 4; if (want !== hq) { hq = want; hqScene = null; } },
    setHQ(on, scene) { if (hq === on) return; hq = on; shadow(scene, true); hqScene = scene; },
    tier: () => tier,
    // ระดับ B ขึ้นไปวาดผ่าน N8AO/composer ลงบัฟเฟอร์ HalfFloat (สีแบบ linear) ไม่ใช่จอ (sRGB) — shader ทั้งสองแบบเป็นคนละชุด (outputColorSpace อยู่ในคีย์ของ shader)
    // เดิมอุ่นด้วย compile ตรง ๆ = ได้ชุดของจอ ไม่ตรงกับที่วาดจริง → เฟรมแรกคอมไพล์ใหม่ทั้งหมด (ฉากกระตุก/ค้างตอนเปิด Ultra กลับจากอาคาร — ผู้ใช้แจ้ง 2569-10-15)
    // compileSafe ทยอยคอมไพล์หลายช่วง — ตั้งปลายทางให้เองทุกช่วง
    prewarm(scene, cam) { return compileSafe(renderer, scene, cam, tier >= 2 ? warmRT : undefined); },
    variant(scene, cam, lightsFrom, alive) {
      lightsFrom.environment = sky(); lightsFrom.environmentIntensity = skyK(); renderer.toneMapping = THREE.NeutralToneMapping;
      return precompileVariant(renderer, scene, cam, lightsFrom, alive, tier >= 2 ? warmRT : undefined);
    },
    // วัดบน GTX 1650 SUPER Ultra C (2569-10-16): shader ของรถคมชัดคอมไพล์ไว้แล้ว แต่ใช้ครั้งแรกตอนรถเข้าใกล้กล้อง = เฟรมค้าง 0.2–0.45 วิ (เวลาอยู่ใน getProgramParameter)
    // ระดับ A วาดลงจอ (มีโทนสีในคีย์ shader) — วาดลงจอแค่พิกเซลเดียวที่มุม เฟรมถัดไปวาดทับ · B ขึ้นไปลงบัฟเฟอร์ HalfFloat แบบเดียวกับของจริง
    touch(scene, obj) {
      obj.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(obj), c = box.getCenter(new THREE.Vector3()), r = Math.max(1, box.getSize(new THREE.Vector3()).length());
      const tc = new THREE.PerspectiveCamera(70, 1, 0.1, r * 3); tc.position.copy(c).add(new THREE.Vector3(0, r * 0.35, r * 0.9)); tc.lookAt(c); tc.updateMatrixWorld();
      const prev = renderer.getRenderTarget(), env = scene.environment, envK = scene.environmentIntensity, tm = renderer.toneMapping;
      scene.environment = sky(); scene.environmentIntensity = skyK(); renderer.toneMapping = THREE.NeutralToneMapping;
      try {
        if (tier >= 2) { renderer.setRenderTarget(warmRT); renderer.render(scene, tc); }
        else { const vp = new THREE.Vector4(), sc = renderer.getScissorTest(); renderer.getViewport(vp); renderer.setRenderTarget(null); renderer.setViewport(0, 0, 1, 1); renderer.setScissor(0, 0, 1, 1); renderer.setScissorTest(true); renderer.render(scene, tc); renderer.setScissorTest(sc); renderer.setViewport(vp); }
      } finally { renderer.setRenderTarget(prev); scene.environment = env; scene.environmentIntensity = envK; renderer.toneMapping = tm; }
    },
    async warm(scene, cam) {
      renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = dark ? 1.1 : 0.95;
      await engine.prewarm(scene, cam);
    },
    render(scene, cam) {
      sync();
      scene.environment = sky(); scene.environmentIntensity = skyK();
      renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = dark ? 1.1 : 0.95;
      if (hqScene !== scene) { shadow(scene, true); hqScene = scene; }
      beamK.value = tier === 4 && dark ? (weather === "rain" || weather === "fog" ? 0.34 : 0.2) : 0; beamMat.visible = beamK.value > 0;
      // ภาพสะท้อนรอบทิศ: เปิด/ปิดตามระดับ (รถคมชัดเปลี่ยนแผนที่สะท้อนตาม — campus-models.ts)
      // ลายผิว 2K: โหลดครั้งแรกที่เข้า Extreme (เบื้องหลัง ระหว่างนั้นใช้ 1K) · ออกจาก Extreme สลับกลับ 1K
      if (tier === 4 && !hi2k) hi2k = load2k().then((list) => { for (const [k, t] of list) hiTex[k] = t; return true; }).catch(() => false);
      const want2k = tier === 4 && Object.keys(hiTex).length > 0;
      if (want2k !== on2k) { on2k = want2k; for (const [k, set] of Object.entries(sets)) { if (!set.u) continue; const t = on2k ? hiTex[k] : null; set.u.col.value = t?.[0] ?? set.col; set.u.rgh.value = t?.[1] ?? set.rgh; set.u.nrm.value = t?.[2] ?? set.nrm; } }
      const wantProbe = tier === 4; if (wantProbe !== probeOn) { probeOn = wantProbe; probeReady = false; probeFace = 0; if (!wantProbe) setVehicleProbe(null, 0); }
      if (probeOn && shadowsAll(scene)) { updateProbe(scene, cam); if (probeReady) setVehicleProbe(probeRT.texture, dark ? 0.45 : 0.8); }
      if (++treeTick % 12 === 0) for (const g of treeGroups) if (g.parent) trees.near(g, g.worldToLocal(camLocal.setFromMatrixPosition(cam.matrixWorld)), tier === 4);
      if (tier === 4 && shadowsAll(scene)) renderPcss(scene); else P.on.value = 0;
      if (tier < 2) { renderer.render(scene, cam); return; }
      ensureComposer(scene, cam);
      if (tier >= 3 && U.wet.value > 0) {
        if (scene !== reflScene) { reflScene = scene; reflReady = false; U.reflOn.value = 0; }
        if (!reflReady) reflReady = shadowReady(scene);
        // เฟรมเว้นเฟรมตอนกล้องขยับ · กล้องนิ่งวาดทุก 3 เฟรม (2569-10-17: ภาพสะท้อนวาดทั้งฉากซ้ำ ฝนกลางคืนกิน GPU — ของที่ขยับในภาพสะท้อนตามช้าไม่เกิน 2 เฟรม มองไม่ออกบนผิวน้ำที่เกลี่ยแล้ว)
        // เฟรมที่ไม่วาดใหม่ใช้ภาพและเมทริกซ์ชุดเดิมคู่กัน
        const camMoved = !reflCamLast.equals(cam.matrixWorld); if (camMoved) reflCamLast.copy(cam.matrixWorld);
        if (reflReady && (hq || reflTick++ % (camMoved ? 2 : 3) === 0)) renderRefl(scene, cam, sz.x, sz.y);
      } else U.reflOn.value = 0;
      if (grainU) grainU.value = grainN = (grainN + 1) % 61;
      composer!.render();
    },
    dispose() {
      composer?.dispose(); ao?.dispose(); bloom?.dispose(); reflRT.dispose(); reflBlurRT.dispose(); kawase.dispose(); dummy.dispose(); trees.dispose(); beamGeo.dispose(); beamMat.dispose(); warmRT.dispose(); pcssRT.dispose(); pcssMat.dispose(); for (const t of Object.values(hiTex)) for (const x of t) x.dispose(); probeRT.dispose();
      for (const t of twins) t.dispose();
      for (const k of Object.keys(skies)) skies[k].dispose();
      for (const s of Object.values(sets)) { s.col.dispose(); s.rgh.dispose(); s.nrm.dispose(); }
    },
  };
  return engine;
}
