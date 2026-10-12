import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/ideas/nx-ideas.css";

/** โครงร่างตอนโหลด — จองพื้นที่ตามผังของหน้าจริง (แถวปุ่มสถานะ → รายการ | แผงอ่าน) (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="ไอเดียปรับปรุงพัฒนาระบบ" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxid">
            <span className="nx-sk h-[44px]" />
            <div className="nxid-split">
              <span className="nx-sk h-[640px]" />
              <span className="nx-sk h-[640px]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
