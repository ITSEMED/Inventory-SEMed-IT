import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/stocktake/nx-stocktake.css";

/** โครงร่างตอนโหลดของหน้ารอบตรวจนับ — จองพื้นที่ตามผังของหน้าจริง (หัวเรื่อง → การ์ดความคืบหน้า → จุดที่ต้องไป | รายการ)
 *  ไม่รู้ชื่อรอบจนกว่าจะโหลดเสร็จ ใช้หัวเรื่องกลางไปก่อน (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="รอบตรวจนับทรัพย์สิน" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxst">
            <div className="nxst-page">
              <span className="nx-sk h-20 w-80 max-w-full" />
              <span className="nx-sk h-[330px]" />
              <div className="nxst-split">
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
