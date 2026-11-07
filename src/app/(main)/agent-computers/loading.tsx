import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/agent-computers/nx-agent.css";

/** โครงร่างตอนโหลด — จองพื้นที่ตามผังของหน้าภาพรวม (ความครอบคลุม → ตอนนี้ + ความเงียบ → ต้องจัดการ → Windows + ฮาร์ดแวร์) (DESIGN.md §12)
 *  หน้าย่อยของหมวดนี้ที่ยังไม่มี loading ของตัวเองใช้โครงนี้ร่วมด้วย */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="ตัวเก็บข้อมูลเครื่อง (Agent)" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxag">
            <div className="nxag-wrap">
              <span className="nx-sk h-[84px]" />
              <div className="nxag-top">
                <span className="nx-sk h-[460px]" />
                <span className="nx-sk h-[460px]" />
              </div>
              <span className="nx-sk h-[520px]" />
              <div className="nxag-two">
                <span className="nx-sk h-[520px]" />
                <span className="nx-sk h-[520px]" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
