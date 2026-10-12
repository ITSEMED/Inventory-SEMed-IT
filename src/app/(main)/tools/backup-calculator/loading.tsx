import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/storage/nx-raid-calculator.css";
import "@/components/storage/nx-backup-calculator.css";

/** โครงร่างตอนโหลด — จองพื้นที่ตามผังของหน้าจริง (ตัวเลข + กราฟเส้นเวลา → ช่องกรอกคู่กับคำแนะนำดิสก์) (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="คำนวณพื้นที่ Backup" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxrd">
            <div className="nxbk">
              <div className="nxbk-top">
                <span className="nx-sk h-[260px]" />
                <span className="nx-sk h-[460px]" />
              </div>
              <div className="nxbk-two">
                <span className="nx-sk h-[860px]" />
                <span className="nx-sk h-[700px]" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
