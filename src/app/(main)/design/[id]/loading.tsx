import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/design/nx-design.css";

/** โครงร่างตอนโหลดของหน้ารายละเอียดงานกราฟิก — ผังเดียวกับหน้าจริง (หัวเรื่อง → แถบข้อมูล → การ์ดคู่ 2 แถว) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="งานสั่งทำกราฟิก" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxr">
            <div className="nxr-wrap nxr-detail">
              <span className="nx-sk h-11 w-56" />
              <span className="nx-sk h-24 w-full max-w-3xl" />
              <span className="nx-sk h-[84px]" />
              <div className="nxr-dt"><span className="nx-sk h-[420px]" /><span className="nx-sk h-[420px]" /></div>
              <div className="nxr-dt"><span className="nx-sk h-[240px]" /><span className="nx-sk h-[240px]" /></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
