"use client";

import { createPortal } from "react-dom";

/**
 * เรนเดอร์ children ไปที่ document.body แทนตำแหน่งเดิมในทรี เมื่อ `active` — ใช้กับโหมด
 * "เต็มจอ" (`position: fixed; inset: 0`) เท่านั้น
 *
 * เหตุผลที่ต้องมี: `(main)/layout.tsx` ห่อเนื้อหาทุกหน้าด้วย `<div className="... relative z-10 ...">`
 * (เพื่อให้เนื้อหาลอยเหนือเอฟเฟกต์แสงพื้นหลัง) ซึ่ง `position: relative` + `z-index` ที่ไม่ใช่ auto
 * สร้าง stacking context ใหม่เสมอ — องค์ประกอบ `position: fixed` ที่อยู่ *ข้างใน* ทรีนั้น ต่อให้
 * z-index สูงแค่ไหน ก็เทียบกันได้แค่ "ภายใน" stacking context นั้น ไม่มีทางชนะ `<Sidebar>` (z-40,
 * อยู่นอกทรีนี้) ได้เลย เพราะทั้งก้อน z-10 ถูกจัดเรียงแพ้ Sidebar ตั้งแต่ระดับนอกสุดแล้ว
 * (ยืนยันด้วยภาพจริง: กดเต็มจอ Gantt แล้ว sidebar ยังทับอยู่ครึ่งซ้ายของจอ)
 *
 * ทางแก้เดียวที่ตรงจุด: หนีออกจากทรีนั้นด้วย Portal ไป document.body ตรง ๆ (แพทเทิร์นเดียวกับที่
 * Dialog ของ Radix ทำอยู่แล้ว — ดู DialogPrimitive.Portal ใน dialog.tsx ถึงลอยเหนือทุกอย่างได้เสมอ)
 *
 * เช็ค `typeof document` ตรง ๆ แทนพึ่ง useState+useEffect "mounted" — ปลอดภัยเพราะ `active` ของ
 * ผู้เรียกทั้งสองจุด (`useState(false)`) เริ่มที่ false เสมอตอน mount ครั้งแรก จึงไม่มีทาง portal
 * ก่อนไฮเดรตจนทำให้ SSR/client mismatch ได้ — ถ้าจะใช้ค่า active เริ่มต้นเป็น true ที่จุดอื่นในอนาคต
 * ต้องกลับไปใช้ pattern useEffect(() => setMounted(true)) แทน
 */
export function FullscreenPortal({ active, children }: { active: boolean; children: React.ReactNode }) {
  if (active && typeof document !== "undefined") return createPortal(children, document.body);
  return <>{children}</>;
}
