import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/stock/nx-stock.css";
import "@/components/procurement/nx-procurement.css";

/** โครงร่างตอนโหลดของ /procurement — จองพื้นที่ตามผังจริง
    (หัวเรื่อง + ปุ่ม → แถบคิว 6 ช่อง → แถบค้นหา/ตัวกรอง → รายการคู่กับแผงของที่ต้องเตรียม) (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="คำขอเบิกอุปกรณ์" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxsk nxpq">
            <div className="nxsk-page">
              <div className="nxsk-head">
                <span className="nx-sk h-20 w-96 max-w-full" />
                <span className="nx-sk h-11 w-80 max-w-full" />
              </div>
              <span className="nx-sk h-[86px]" />
              <span className="nx-sk h-11" />
              <div className="nxpq-split">
                <span className="nx-sk h-[520px]" />
                <span className="nx-sk h-[300px]" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
