import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "@/components/pm/nx-pm-checklists.css";

/** โครงร่างตอนโหลด — จองพื้นที่ตามผังของหน้าจริง (หัวเรื่อง → แถบค้นหา → รายการแม่แบบคู่กับใบตรวจ) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="แม่แบบ Checklist PM" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxr nxcl">
            <div className="nxr-wrap">
              <span className="nx-sk h-14 w-80 max-w-full" />
              <span className="nx-sk h-11" />
              <div className="nxcl-cols">
                <span className="nx-sk h-[560px]" />
                <span className="nx-sk h-[560px]" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
