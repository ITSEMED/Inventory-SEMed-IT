import * as THREE from "three";

/** เวลาที่ใช้คอมไพล์ต่อหนึ่งงานก่อนคืนเธรดให้หน้าเว็บ (มิลลิวินาที) */
const SLICE_MS = 8;

/** ลักษณะของ mesh ที่ three ใช้เลือก shader นอกจากวัสดุ (WebGLPrograms.getParameters) — วัสดุเดียวกันบน mesh ลักษณะเดียวกันได้ shader ชุดเดียวกัน */
function shapeKey(o: THREE.Object3D): string {
  const x = o as THREE.Mesh & { instanceColor?: unknown; morphTexture?: unknown; _colorsTexture?: unknown };
  const g = x.geometry as THREE.BufferGeometry | undefined, a = g?.attributes ?? {}, mo = g?.morphAttributes ?? {};
  return [o.type, x.instanceColor ? 1 : 0, x.morphTexture ? 1 : 0, x._colorsTexture ? 1 : 0, a.tangent ? 1 : 0, a.normal ? 1 : 0, (a.color as THREE.BufferAttribute | undefined)?.itemSize ?? 0, a.uv ? 1 : 0, a.position ? 1 : 0, mo.position ? 1 : 0, mo.normal ? 1 : 0, mo.color ? 1 : 0].join();
}

/**
 * แทน renderer.compileAsync ของ three (0.185): คอมไพล์ shader ของฉากแล้วรอจนพร้อมโดยไม่บล็อกหน้า (KHR_parallel_shader_compile)
 * ต่างจากของ three ตรงที่ข้ามวัสดุที่ถูกทิ้งระหว่างรอ — ของ three อ่าน currentProgram ของวัสดุที่ทิ้งแล้วโยน "reading 'isReady'" และ promise ไม่จบ
 * (เกิดเมื่อฉากถูกสร้างใหม่ซ้อนกัน เช่น โมเดลรถคมชัดโหลดเสร็จระหว่างที่รอบก่อนยังคอมไพล์ แล้วฉากเก่าถูกทิ้ง)
 *
 * ทยอยคอมไพล์ทีละ ~8 ms แล้วคืนเธรด และคอมไพล์ mesh ละหนึ่งตัวต่อคู่ วัสดุ × ลักษณะ mesh (2569-10-16):
 * renderer.compile ทั้งฉากในงานเดียวใช้ CPU 0.3–0.5 วิ (getParameters ของทุก mesh) = หน้าค้างช่วงนั้นแม้ตัวคอมไพล์จริงจะทำเบื้องหลัง
 * `target` = ปลายทางที่จะวาดจริง (สี linear ของบัฟเฟอร์ HalfFloat ≠ จอ — อยู่ในคีย์ของ shader) ตั้งให้ทุกช่วง เพราะระหว่างช่วงฉากอาจวาดลงที่อื่น
 */
export function compileSafe(renderer: THREE.WebGLRenderer, scene: THREE.Object3D, cam: THREE.Camera, target?: THREE.WebGLRenderTarget | null): Promise<void> {
  const reps: THREE.Object3D[] = [], seen = new Set<string>();
  scene.traverse((o) => {
    const m = o as THREE.Mesh & { isPoints?: boolean; isLine?: boolean; isSprite?: boolean };
    if (!(m.isMesh || m.isPoints || m.isLine || m.isSprite) || !m.material) return;
    const k = shapeKey(o); let fresh = false;
    for (const x of Array.isArray(m.material) ? m.material : [m.material]) { const id = x.uuid + "|" + k; if (!seen.has(id)) { seen.add(id); fresh = true; } }
    if (fresh) reps.push(o);
  });
  const mats = new Set<THREE.Material>(), targetScene = (scene as THREE.Scene).isScene ? (scene as THREE.Scene) : null;
  // renderer.compile เดินด้วย traverse ของสิ่งที่ส่งไป — กลุ่มปลอมที่เดินเฉพาะ mesh ในช่วงนี้ (ไม่เดินลูก) ส่วนไฟและสภาพแวดล้อมมาจากฉากจริง (targetScene)
  const batch = new THREE.Object3D(); let part: THREE.Object3D[] = [];
  batch.traverse = (cb) => { for (const o of part) cb(o); };
  batch.traverseVisible = () => {};
  const inScene = (o: THREE.Object3D) => { let p: THREE.Object3D | null = o; while (p.parent) p = p.parent; return p === scene; };
  let i = 0;
  return new Promise((resolve) => {
    const check = () => {
      for (const m of mats) {
        const p = (renderer.properties.get(m) as { currentProgram?: { isReady(): boolean } }).currentProgram;
        if (!p || p.isReady()) mats.delete(m);
      }
      if (mats.size === 0) resolve(); else setTimeout(check, 10);
    };
    const step = () => {
      const t0 = performance.now(), prev = renderer.getRenderTarget();
      if (target !== undefined) renderer.setRenderTarget(target);
      try {
        if (!targetScene) { for (const m of renderer.compile(scene, cam) as Set<THREE.Material>) mats.add(m); i = reps.length; }
        while (i < reps.length && performance.now() - t0 < SLICE_MS) {
          // ของที่ถูกถอดออกจากฉากระหว่างรอ (ฉากถูกสร้างใหม่) ไม่ต้องคอมไพล์
          part = reps.slice(i, i + 4).filter(inScene); i += 4;
          if (part.length) for (const m of renderer.compile(batch, cam, targetScene) as Set<THREE.Material>) mats.add(m);
        }
      } finally { part = []; if (target !== undefined) renderer.setRenderTarget(prev); }
      if (i < reps.length) { setTimeout(step, 0); return; }
      upload();
    };
    // ส่งลายผิวขึ้นการ์ดจอทีละช่วงก่อนวาดจริง (2569-10-16): เดิมลายผิวทุกแผ่น (ป้ายร้าน canvas ของปั๊ม ลายของโมเดล) ขึ้นในเฟรมแรกพร้อมกัน ~1.2–1.7 วิ = เปิดเมนูแล้วค้าง
    const texs: THREE.Texture[] = [], seenTex = new Set<THREE.Texture>();
    for (const o of reps) for (const x of [(o as THREE.Mesh).material].flat() as THREE.Material[]) for (const v of Object.values(x)) if ((v as THREE.Texture)?.isTexture && !seenTex.has(v as THREE.Texture)) { seenTex.add(v as THREE.Texture); texs.push(v as THREE.Texture); }
    let ti = 0;
    const upload = () => {
      const t0 = performance.now();
      while (ti < texs.length && performance.now() - t0 < SLICE_MS) { const t = texs[ti++]; if (t.image) try { renderer.initTexture(t); } catch { /* ลายผิวที่ถูกทิ้งระหว่างรอ — ข้าม */ } }
      if (ti < texs.length) { setTimeout(upload, 0); return; }
      if (renderer.extensions.has("KHR_parallel_shader_compile")) check(); else setTimeout(check, 10);
    };
    step();
  });
}

/**
 * คอมไพล์ shader ชุดที่ฉากนี้จะใช้เมื่อแสงเป็นแบบ `lightsFrom` ไว้ล่วงหน้าเบื้องหลัง โดยไม่แตะภาพที่วาดอยู่ (2569-10-17)
 * ใช้กับกลางวัน ↔ กลางคืน: กลางคืนมีไฟจุดเพิ่ม และจำนวนไฟอยู่ในคีย์ shader ของ three — เดิมกดสลับแล้วทุกวัสดุคอมไพล์ใหม่ หน้าค้าง 10–13 วิ
 * (ใส่ไฟครบทั้งสองโหมดแทนไม่ได้: กลางวันใน Ultra fps ลด ~20% เพราะวัสดุ PBR คิดไฟทุกดวงทุกพิกเซลแม้ความสว่าง 0)
 *
 * ทีละช่วง ~8 ms: คอมไพล์ mesh กลุ่มหนึ่งกับไฟของ `lightsFrom` แล้วคืนเป็นไฟของฉากจริงในช่วงเดียวกันทันที (โปรแกรมเดิมอยู่ในแคชของวัสดุ ไม่คอมไพล์ซ้ำ)
 * — ถ้าไม่คืน เฟรมถัดไปทุกวัสดุต้องหาโปรแกรมใหม่พร้อมกันในเฟรมเดียว (CPU 0.3–0.5 วิ)
 * โปรแกรมที่ได้อยู่ในแคชของ three ตราบที่วัสดุชุดนี้ยังอยู่ — ฉากสลับโหมดแล้วสร้างวัสดุใหม่ ได้โปรแกรมเดิมจากแคชทันที · ตัวคอมไพล์จริงทำเบื้องหลัง (KHR_parallel_shader_compile) ไม่ต้องรอผล
 * `alive()` = false (ฉากถูกสร้างใหม่ ปิด หรือกำลังอุ่น) → เลิกกลางทาง · `target` เหมือน compileSafe
 */
export function precompileVariant(renderer: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.Camera, lightsFrom: THREE.Scene, alive: () => boolean, target?: THREE.WebGLRenderTarget | null): Promise<void> {
  const reps: THREE.Object3D[] = [], seen = new Set<string>();
  scene.traverseVisible((o) => {
    const m = o as THREE.Mesh & { isPoints?: boolean; isLine?: boolean; isSprite?: boolean };
    if (!(m.isMesh || m.isPoints || m.isLine || m.isSprite) || !m.material) return;
    const k = shapeKey(o); let fresh = false;
    for (const x of Array.isArray(m.material) ? m.material : [m.material]) { const id = x.uuid + "|" + k; if (!seen.has(id)) { seen.add(id); fresh = true; } }
    if (fresh) reps.push(o);
  });
  const batch = new THREE.Object3D(); let part: THREE.Object3D[] = [];
  batch.traverse = (cb) => { for (const o of part) cb(o); };
  batch.traverseVisible = () => {};
  let i = 0;
  return new Promise((resolve) => {
    const step = () => {
      if (!alive()) { resolve(); return; }
      const t0 = performance.now(), prev = renderer.getRenderTarget();
      if (target !== undefined) renderer.setRenderTarget(target);
      try {
        while (i < reps.length && performance.now() - t0 < SLICE_MS) {
          part = reps.slice(i, i + 4); i += 4;
          renderer.compile(batch, cam, lightsFrom);
          renderer.compile(batch, cam, scene);
        }
      } catch { i = reps.length; /* วัสดุที่ถูกทิ้งระหว่างทาง — เลิก ไม่ใช่งานจำเป็น */ } finally { part = []; if (target !== undefined) renderer.setRenderTarget(prev); }
      if (i < reps.length) setTimeout(step, 0); else resolve();
    };
    step();
  });
}
