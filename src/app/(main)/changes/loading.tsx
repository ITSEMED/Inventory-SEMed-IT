import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/repairs/nx-repair-report.css";

/** โครงร่างตอนโหลด — จองพื้นที่ตามผังของหน้าจริง (หัวเรื่อง → การ์ดตัวเลข 4 ใบ → ช่วงลงมือ → ทะเบียน) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="การเปลี่ยนแปลงระบบ" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxr">
            <div className="nxr-wrap">
              <span className="nx-sk h-14 w-72 max-w-full" />
              <div className="nxrp-pods">
                <span className="nx-sk h-[150px]" /><span className="nx-sk h-[150px]" /><span className="nx-sk h-[150px]" /><span className="nx-sk h-[150px]" />
              </div>
              <span className="nx-sk h-[420px]" />
              <span className="nx-sk h-[520px]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
