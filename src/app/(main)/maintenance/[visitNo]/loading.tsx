import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "@/components/maintenance/nx-maintenance.css";

/** โครงร่างตอนโหลดของหน้าใบงาน — หัวเรื่อง → ต้องทำอะไรต่อ → สองคอลัมน์ (รอบ | ค่าใช้จ่าย) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="ใบงานเข้าหน้างาน" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxr nxmv">
            <div className="nxr-wrap">
              <span className="nx-sk h-14 w-80 max-w-full" />
              <span className="nx-sk h-[170px]" />
              <div className="nxmv-cols">
                <span className="nx-sk h-[420px]" />
                <span className="nx-sk h-[420px]" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
