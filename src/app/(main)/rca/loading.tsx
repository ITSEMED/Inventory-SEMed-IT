import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "@/components/rca/nx-rca.css";

/** โครงร่างตอนโหลด — จองพื้นที่ตามผังของหน้าจริง (หัวเรื่อง → มุมมอง → กระดาน 5 คอลัมน์ → คิวมาตรการ) · route นี้ query เรื่อง + มาตรการ + ใบซ่อมย้อนหลัง */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="วิเคราะห์สาเหตุราก (RCA)" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxr">
            <div className="nxr-wrap">
              <span className="nx-sk h-14 w-80 max-w-full" />
              <span className="nx-sk h-11 w-96 max-w-full" />
              <div className="nxrc-board">
                <span className="nx-sk h-[360px]" /><span className="nx-sk h-[360px]" /><span className="nx-sk h-[360px]" /><span className="nx-sk h-[360px]" /><span className="nx-sk h-[360px]" />
              </div>
              <span className="nx-sk h-[160px]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
