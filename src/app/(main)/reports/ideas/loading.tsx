import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";

/** โครงร่างตอนโหลดของ /reports/ideas — หัว → การ์ดตัวเลข 2 ใบ → ท่อสถานะ → กราฟ */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="รายงานไอเดียปรับปรุงพัฒนาระบบ" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="mx-auto grid max-w-[1560px] grid-cols-1 gap-5">
            <span className="nx-sk h-16 w-80 max-w-full" />
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2"><span className="nx-sk h-40" /><span className="nx-sk h-40" /></div>
            <span className="nx-sk h-[100px]" />
            <span className="nx-sk h-[300px]" />
          </div>
        </div>
      </div>
    </div>
  );
}
