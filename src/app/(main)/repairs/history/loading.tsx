import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/service-desk/nx-history.css";
import "@/components/repairs/nx-repair-history.css";

/** โครงร่างตอนโหลด — จองพื้นที่ตามผังของหน้าจริง (แถบค้นหา → ตัวเลขใหญ่ + ช่วงเวลา → การ์ด 3 ใบ → รางตัวกรอง + รายการ) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="ประวัติซ่อม / เคลม" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxr">
            <div className="nxr-wrap">
              <span className="nx-sk h-11 w-full max-w-xl" />
              <div className="nxh-sk-sum"><span className="nx-sk h-20 w-64" /><span className="nx-sk h-11 w-80 max-w-full" /></div>
              <div className="nxh-cards"><span className="nx-sk h-[324px]" /><span className="nx-sk h-[324px]" /><span className="nx-sk h-[324px]" /></div>
              <div className="nxl-cols">
                <div className="nxl-sk-rail"><span className="nx-sk h-28" /><span className="nx-sk h-44" /></div>
                <span className="nx-sk h-[520px]" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
