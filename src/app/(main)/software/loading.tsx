import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "@/components/software/nx-software.css";

/** โครงร่างตอนโหลด — จองพื้นที่ตามผังของหน้าจริง (หัวเรื่อง → สรุปคู่กับแกนอายุสิทธิ์ → แถบตัวกรอง → ใบสิทธิ์) (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="Software Asset Management" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxr nxrp nxsw">
            <div className="nxr-wrap">
              <span className="nx-sk h-14 w-80 max-w-full" />
              <div className="nxsw-top">
                <span className="nx-sk h-[300px]" />
                <span className="nx-sk h-[300px]" />
              </div>
              <span className="nx-sk h-16" />
              <span className="nx-sk h-[280px]" />
              <span className="nx-sk h-[280px]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
