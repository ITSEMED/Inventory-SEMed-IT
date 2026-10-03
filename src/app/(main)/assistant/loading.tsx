import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";

/** โครงตามหน้าจริง: หัวข้อ + การ์ดคำถามตัวอย่าง 4 ใบ + ช่องพิมพ์ (DESIGN.md §12, §15) */
export default function Loading() {
  return (
    <div className="flex h-full flex-col">
      <TopBar title="ผู้ช่วย AI" subtitle="กำลังโหลด…" />
      <div className={`flex-1 px-4 md:px-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="mx-auto grid max-w-[820px] grid-cols-1 gap-5 pt-16">
            <span className="nx-sk mx-auto h-16 w-3/4" />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <span className="nx-sk h-20" /><span className="nx-sk h-20" /><span className="nx-sk h-20" /><span className="nx-sk h-20" />
            </div>
            <span className="nx-sk h-28" />
          </div>
        </div>
      </div>
    </div>
  );
}
