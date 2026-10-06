import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "@/components/defects/nx-defects.css";

/** โครงร่างตอนโหลด — จองพื้นที่ตามผังของหน้าจริง (แถบช่วงเวลา → หัวเรื่อง → วงแหวน + กราฟรายเดือน → ประเภท → รายการ) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="อุปกรณ์ชำรุด / สูญหาย" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxr">
            <div className="nxr-wrap">
              <span className="nx-sk h-10 w-full max-w-xl" />
              <span className="nx-sk h-14 w-72 max-w-full" />
              <div className="nxdf-sum">
                <span className="nx-sk h-[248px]" /><span className="nx-sk h-[248px]" />
                <span className="nx-sk nxdf-cats h-[150px]" />
              </div>
              <span className="nx-sk h-[520px]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
