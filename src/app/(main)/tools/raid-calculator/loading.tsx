import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/storage/nx-raid-calculator.css";

/** โครงร่างตอนโหลด — จองพื้นที่ตามผังของหน้าจริง (ตัวเลขพื้นที่ · ตัวเครื่อง · ตารางเทียบ RAID) (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="คำนวณ RAID" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxrd">
            <div className="nxrd-grid">
              <span className="nx-sk nxrd-hero h-[380px]" />
              <span className="nx-sk nxrd-mach h-[520px]" />
              <span className="nx-sk nxrd-comp h-[560px]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
