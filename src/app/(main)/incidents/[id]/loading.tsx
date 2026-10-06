import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "@/components/incidents/nx-incidents.css";

/** โครงร่างตอนโหลด — จองพื้นที่ตามผังของหน้าจริง (หัวเรื่อง → แถบเวลา + 3 ช่วง → เวลา 4 จุด | สาเหตุ) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="เหตุขัดข้องของระบบ" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxr">
            <div className="nxr-wrap">
              <span className="nx-sk h-14 w-96 max-w-full" />
              <span className="nx-sk h-[240px]" />
              <div className="nxi-dt">
                <span className="nx-sk h-[220px]" /><span className="nx-sk h-[220px]" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
