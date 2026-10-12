import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";

/** route นี้ดึงทั้งตาราง Asset พร้อม join 6 ตาราง (category/department/site/assignedEmployee/vendor/computerSpecs)
    ทุกครั้งที่เข้าหน้า — หนักที่สุดในกลุ่มรายงาน แต่เดิมไม่มี loading.tsx เหมือน mttr/vendors/pm (DESIGN.md §12)
    โครงโหลดเป็นธีม nx แบบเดียวกับ (main)/loading.tsx: หัวเรื่อง · แถบเครื่องมือ · รายงานแนะนำ · ตาราง */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="Custom Report Builder" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="mx-auto grid max-w-[1560px] grid-cols-1 gap-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <span className="nx-sk h-16 w-72 max-w-full" />
              <span className="nx-sk h-11 w-40 max-w-full" />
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
