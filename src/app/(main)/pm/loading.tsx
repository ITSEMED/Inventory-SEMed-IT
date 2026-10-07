import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "@/components/pm/nx-pm.css";

/** route นี้ query หนัก — โครงร่างจองพื้นที่ตามผังของหน้าจริง (หัวเรื่อง → จุดเดินตรวจ → รอบ PM → รายการงาน) (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="แผนงานบำรุงรักษา (PM)" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxr nxrp nxpm">
            <div className="nxr-wrap">
              <span className="nx-sk h-14 w-80 max-w-full" />
              <span className="nx-sk h-[280px]" />
              <span className="nx-sk h-[220px]" />
              <span className="nx-sk h-[360px]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
