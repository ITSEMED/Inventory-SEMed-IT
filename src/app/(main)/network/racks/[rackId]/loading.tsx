import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/network/nx-racks.css";

/** โครงร่างตอนโหลด — จองพื้นที่ตามผังของหน้าจริง (หัวตู้ → ผังหน้าตู้ซ้าย → แถบสถานะ หน้าเครื่อง ตารางพอร์ต) ยังไม่รู้ชื่อตู้จนกว่าจะโหลดเสร็จ (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="ตู้ Rack" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxrk">
            <div className="nxrk-pg">
              <span className="nx-sk h-[56px]" />
              <div className="nxrk-lay">
                <div className="nxrk-side"><span className="nx-sk h-[44px]" /><span className="nx-sk h-[520px]" /></div>
                <div className="nxrk-main">
                  <span className="nx-sk h-[56px]" />
                  <span className="nx-sk h-[76px]" />
                  <span className="nx-sk h-[330px]" />
                  <span className="nx-sk h-[260px]" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
