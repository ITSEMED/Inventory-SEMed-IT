import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/stock/nx-stock.css";
import "@/components/procurement/nx-procurement.css";
import "@/components/procurement/nx-procurement-detail.css";

/** โครงร่างตอนโหลดของ /procurement/[requestNo] — จองพื้นที่ตามผังจริง
    (หัวใบ + ปุ่ม → เส้นทางของใบ → รายการที่ขอคู่กับแถบข้อมูลคำขอ) (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="รายละเอียดคำขอเบิก" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxsk nxpq nxpd">
            <div className="nxsk-page">
              <div className="nxsk-head">
                <span className="nx-sk h-20 w-96 max-w-full" />
                <span className="nx-sk h-11 w-80 max-w-full" />
              </div>
              <span className="nx-sk h-[168px]" />
              <div className="nxpd-cols">
                <div className="nxpd-col">
                  <span className="nx-sk h-[320px]" />
                  <span className="nx-sk h-[160px]" />
                </div>
                <aside className="nxpd-col">
                  <span className="nx-sk h-[260px]" />
                  <span className="nx-sk h-[200px]" />
                </aside>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
