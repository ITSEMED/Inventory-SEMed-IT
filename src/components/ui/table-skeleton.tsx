import type { CSSProperties } from "react";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";

/**
 * โครงร่างระหว่างรอข้อมูล — ใช้ใน `loading.tsx` ของ route ที่โหลดหนัก
 *
 * ทำไมไม่ใช่สปินเนอร์: หน้าพวกนี้เปลี่ยนความสูงมากตอนข้อมูลมาถึง สปินเนอร์กลางจอ
 * จะทำให้เนื้อหากระโดด ส่วนโครงร่างจองที่ไว้ล่วงหน้าและบอกได้ด้วยว่า "กำลังจะมาเป็นตาราง"
 *
 * เป็นธีม nx (`.nx-sk` ใน nx-theme.css) เหมือน `(main)/loading.tsx` — ของเดิมใช้ `.skeleton` สีเขียวของธีมเก่า
 * ทำให้เห็นธีมเดิมแวบหนึ่งทุกครั้งที่เปลี่ยนหน้า · `.nasx` ตัดพื้นหลัง/ระยะขอบของตัวเองทิ้ง
 * เพราะกล่องแม่ของ loading.tsx แต่ละหน้าจัดระยะให้แล้ว
 *
 * ไม่ใช่ทุก route ที่ต้องมี — ใส่เฉพาะที่ query หนักจริง (ดู DESIGN.md §12)
 */
const BARE: CSSProperties = { padding: 0, background: "transparent" };

/** ความสูงแถวหัวตาราง + แถวละ 48px ให้ใกล้ของจริง ไม่ใช่กล่องสูงเท่ากันทุกหน้า */
export function TableSkeleton({ rows = 8, title = true }: { rows?: number; cols?: number; title?: boolean }) {
  return (
    <div className={nxFontVars}>
      <div className="nasx" style={BARE} role="status" aria-live="polite" aria-busy="true">
        <span className="sr-only">กำลังโหลดข้อมูล</span>
        <div className="mx-auto grid max-w-[1560px] grid-cols-1 gap-5" aria-hidden="true">
          {title && (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <span className="nx-sk h-20 w-64 max-w-full" />
              <span className="nx-sk h-11 w-72 max-w-full" />
            </div>
          )}
          <span className="nx-sk" style={{ height: 48 + rows * 48 }} />
        </div>
      </div>
    </div>
  );
}

/** โครงร่างการ์ด KPI แถวบนของหน้ารายงาน/แดชบอร์ด */
export function StatRowSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className={nxFontVars}>
      <div className="nasx" style={BARE} aria-hidden="true">
        <div className="mx-auto grid max-w-[1560px] grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: count }, (_, i) => (
            <span key={i} className="nx-sk h-[6.5rem]" />
          ))}
        </div>
      </div>
    </div>
  );
}
