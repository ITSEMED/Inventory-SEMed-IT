import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repairs.css";

/** โครงร่างตอนโหลดของ /repairs — จองพื้นที่ตามผังจริง (ตัวเลขใหญ่ + ปุ่ม → แถบตัวเลข → เครื่องมือ → ตาราง) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="งานซ่อม / เคลม" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxr nxv">
            <div className="nxr-wrap">
              <div className="nxv-sk-top"><span className="nx-sk h-20 w-64" /><span className="nx-sk h-11 w-96 max-w-full" /></div>
              <span className="nx-sk h-[120px]" />
              <span className="nx-sk h-11 w-full max-w-3xl" />
              <span className="nx-sk h-[420px]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
