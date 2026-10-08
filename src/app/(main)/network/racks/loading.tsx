import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/network/nx-racks.css";

/** โครงร่างตอนโหลด — จองพื้นที่ตามผังของหน้าจริง (หัวข้อ → ทางเดินหน้าตู้ → แถบสถานะ → ตารางตามสาย) (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="Visual Rack & Port Mapping" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxrk">
            <div className="nxrk-pg">
              <span className="nx-sk h-[44px]" />
              <span className="nx-sk h-[340px]" />
              <span className="nx-sk h-[76px]" />
              <span className="nx-sk h-[220px]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
