import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";

/**
 * Route-level loading UI — Next.js แสดงทันทีที่คลิกไปหน้าอื่น ระหว่างที่
 * Server Component กำลังดึงข้อมูล ทำให้ "คลิกแล้วตอบสนองทันที" ไม่ค้างหน้าจอ
 *
 * โครงนี้โผล่ก่อน loading.tsx ของหน้าเสมอเมื่อข้ามหมวด: ด่านสิทธิ์ <RequireView> ใน layout.tsx ของหมวด
 * อยู่นอกขอบเขต loading.tsx ของหมวดนั้น ระหว่างที่ด่านรอเช็กสิทธิ์ Next จึงตกมาใช้ไฟล์นี้
 * → ต้องเป็นธีม nx สีกลางแบบเดียวกับโครงโหลดของหน้า ไม่งั้นเห็นธีมเดิมแวบหนึ่งทุกครั้งที่เปลี่ยนหมวด
 */
export default function Loading() {
  return (
    <div className="flex flex-col">
      {/* topbar skeleton */}
      <div className="flex items-center justify-between border-b border-border px-6 py-4">
        <div className="space-y-2">
          <div className="h-5 w-48 rounded-md bg-foreground/10" />
          <div className="h-3 w-64 rounded bg-foreground/[0.06]" />
        </div>
        <div className="h-9 w-32 rounded-xl bg-foreground/[0.06]" />
      </div>

      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="mx-auto grid max-w-[1560px] grid-cols-1 gap-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <span className="nx-sk h-20 w-64 max-w-full" />
              <span className="nx-sk h-11 w-72 max-w-full" />
            </div>
            <span className="nx-sk h-11" />
            <span className="nx-sk h-[150px]" />
            <span className="nx-sk h-[520px]" />
          </div>
        </div>
      </div>
    </div>
  );
}
