import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";

/** โครงร่างตอนโหลดของ /reports/satisfaction — หัว → ชิ้นสรุป 4 ใบ → การ์ดสองคอลัมน์ → รายการ */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="ความพึงพอใจผู้แจ้ง" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="mx-auto grid max-w-[1560px] grid-cols-1 gap-5">
            <span className="nx-sk h-16 w-80 max-w-full" />
            <div className="grid grid-cols-1 gap-4 md:grid-cols-4"><span className="nx-sk h-28" /><span className="nx-sk h-28" /><span className="nx-sk h-28" /><span className="nx-sk h-28" /></div>
            <span className="nx-sk h-[100px]" />
            <span className="nx-sk h-[300px]" />
          </div>
        </div>
      </div>
    </div>
  );
}
