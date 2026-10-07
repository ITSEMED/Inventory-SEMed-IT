import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/stock/nx-stock.css";

/** โครงร่างตอนโหลดของหน้าคลัง — จองพื้นที่ตามผังของหน้าจริง (หัวเรื่อง → ฐานะคลัง → ช่องค้นหา → แถบมุมมอง → ชั้นวาง) (DESIGN.md §12)
    ใส่หัวเรื่องจริงไว้ด้วย เพื่อให้ตอนกำลังโหลดยังบอกได้ว่าเปิดหน้าอะไรอยู่ */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="คลังอุปกรณ์สิ้นเปลือง" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxsk">
            <div className="nxsk-page">
              <span className="nx-sk h-16 w-80 max-w-full" />
              <span className="nx-sk h-[88px]" />
              <span className="nx-sk h-[52px]" />
              <span className="nx-sk h-[46px] w-96 max-w-full" />
              <span className="nx-sk h-[560px]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
