import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/storage/nx-raid-calculator.css";
import "@/components/storage/nx-cctv-calculator.css";

/** โครงร่างตอนโหลด — จองพื้นที่ตามผังของหน้าจริง (คำตอบ · แถบเล่นภาพย้อนหลัง · ตารางกลุ่มกล้อง) (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="คำนวณพื้นที่ CCTV" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxrd">
            <div className="nxcc">
              <span className="nx-sk h-[220px]" />
              <span className="nx-sk h-[170px]" />
              <span className="nx-sk h-[260px]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
