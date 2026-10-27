import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/signage/nx-signage.css";

/** โครงร่างตอนโหลด — จองพื้นที่ตามผังของหน้าจริง (ส่วนบน → ผัง + แผงขวา) (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="จอประชาสัมพันธ์" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxsn">
            <span className="nx-sk h-[220px]" />
            <div className="nxsn-main">
              <span className="nx-sk h-[640px]" />
              <div className="nxsn-side">
                <span className="nx-sk h-[220px]" />
                <span className="nx-sk h-[200px]" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
