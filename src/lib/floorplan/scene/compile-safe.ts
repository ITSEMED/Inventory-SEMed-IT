import type * as THREE from "three";

/**
 * แทน renderer.compileAsync ของ three (0.185): คอมไพล์ shader ของฉากแล้วรอจนพร้อมโดยไม่บล็อกหน้า (KHR_parallel_shader_compile)
 * ต่างจากของ three ตรงที่ข้ามวัสดุที่ถูกทิ้งระหว่างรอ — ของ three อ่าน currentProgram ของวัสดุที่ทิ้งแล้วโยน "reading 'isReady'" และ promise ไม่จบ
 * (เกิดเมื่อฉากถูกสร้างใหม่ซ้อนกัน เช่น โมเดลรถคมชัดโหลดเสร็จระหว่างที่รอบก่อนยังคอมไพล์ แล้วฉากเก่าถูกทิ้ง)
 */
export function compileSafe(renderer: THREE.WebGLRenderer, scene: THREE.Object3D, cam: THREE.Camera): Promise<void> {
  const mats = renderer.compile(scene, cam) as Set<THREE.Material>;
  return new Promise((resolve) => {
    const check = () => {
      for (const m of mats) {
        const p = (renderer.properties.get(m) as { currentProgram?: { isReady(): boolean } }).currentProgram;
        if (!p || p.isReady()) mats.delete(m);
      }
      if (mats.size === 0) resolve(); else setTimeout(check, 10);
    };
    if (renderer.extensions.has("KHR_parallel_shader_compile")) check(); else setTimeout(check, 10);
  });
}
