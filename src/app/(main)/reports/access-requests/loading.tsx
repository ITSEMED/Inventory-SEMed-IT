import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/access-requests/nx-access-report.css";

/** โครงร่างตอนโหลดของ /reports/access-requests — จองพื้นที่ตามผังจริง (หัว → แถบตัวกรอง → รางซ้าย | ตาราง) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="รายงานคำขอสิทธิ์ใช้งานระบบ" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxar">
            <div className="nxar-head"><span className="nx-sk h-20 w-64" /><span className="nx-sk h-11 w-96 max-w-full" /></div>
            <span className="nx-sk h-[70px]" />
            <div className="nxar-cols">
              <div className="nxar-rail"><span className="nx-sk h-[340px]" /><span className="nx-sk h-[170px]" /></div>
              <span className="nx-sk h-[640px]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
