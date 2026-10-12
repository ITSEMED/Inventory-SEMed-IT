import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/price-compare/nx-price-compare.css";

/** โครงร่างตอนโหลด — จองพื้นที่ตามผังของหน้าจริง (ปุ่ม → รางขั้นตอน → การ์ดร้าน → ตารางเทียบ) (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="เปรียบเทียบราคา" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxpc">
            <span className="nx-sk h-[44px]" />
            <span className="nx-sk h-[76px]" />
            <span className="nx-sk h-[260px]" />
            <span className="nx-sk h-[520px]" />
          </div>
        </div>
      </div>
    </div>
  );
}
