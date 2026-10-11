import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/network/nx-floorplan.css";

/** โครงร่างตอนโหลด — จองพื้นที่ตามผังของหน้าจริง (เส้นทาง → แถบความครอบคลุม → เวที + รายการอุปกรณ์) (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="แผนผังอาคาร 3 มิติ" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxfp">
            <span className="nx-sk h-[44px]" />
            <span className="nx-sk h-[92px]" />
            <div className="nxfp-lay">
              <span className="nx-sk h-[60vh]" />
              <span className="nx-sk h-[60vh]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
