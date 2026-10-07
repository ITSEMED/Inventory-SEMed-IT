import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "@/components/software/nx-software.css";

/** โครงร่างตอนโหลด — จองพื้นที่ตามผังของหน้าจริง (หัวเรื่อง → แถบออกเอกสาร → ผลรวมคู่กับผลตรวจรายข้อ → สิ่งที่ตรวจพบ → ผลตรวจรายใบ) (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="รายงานตรวจลิขสิทธิ์ซอฟต์แวร์" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxr nxrp nxsw">
            <div className="nxr-wrap">
              <span className="nx-sk h-14 w-80 max-w-full" />
              <span className="nx-sk h-11" />
              <div className="nxsw-top">
                <span className="nx-sk h-[296px]" />
                <span className="nx-sk h-[296px]" />
              </div>
              <span className="nx-sk h-[200px]" />
              <span className="nx-sk h-[360px]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
