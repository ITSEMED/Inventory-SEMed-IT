import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/network/nx-monitor.css";

/** โครงร่างตอนโหลด — จองพื้นที่ตามผังของหน้าจริง (หัว → การ์ดบริการ → การ์ดวันหมดอายุ) (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="เฝ้าระวังบริการ" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxmt">
            <span className="nx-sk h-[80px]" />
            <span className="nx-sk h-[620px]" />
            <span className="nx-sk h-[420px]" />
          </div>
        </div>
      </div>
    </div>
  );
}
