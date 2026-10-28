import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/signage/nx-signage.css";

/** โครงร่างตอนโหลด — ส่วนสรุป → ตาราง + แผงรายละเอียด (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="รายงานการออกอากาศ" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxsn">
            <span className="nx-sk h-[260px]" />
            <span className="nx-sk h-[560px]" />
          </div>
        </div>
      </div>
    </div>
  );
}
