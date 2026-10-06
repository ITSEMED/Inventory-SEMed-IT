import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "@/components/incidents/nx-incidents.css";

/** โครงร่างตอนโหลด — จองพื้นที่ตามผังของหน้าจริง (หัวเรื่อง → สถานะ + ปฏิทิน → เวลา 3 ช่วง → ระบบ | ต้นเหตุ → ทะเบียน) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="เหตุขัดข้องของระบบ" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxr">
            <div className="nxr-wrap">
              <span className="nx-sk h-14 w-72 max-w-full" />
              <span className="nx-sk h-[260px]" />
              <span className="nx-sk h-[170px]" />
              <div className="nxi-two">
                <span className="nx-sk h-[230px]" /><span className="nx-sk h-[230px]" />
              </div>
              <span className="nx-sk h-[420px]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
