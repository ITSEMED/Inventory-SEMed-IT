import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/vendors/nx-vendors.css";
import "@/components/vendors/nx-vendor-detail.css";

/** โครงร่างตอนโหลด — จองพื้นที่ตามผังของหน้าจริง (นามบัตรทางซ้าย · แถบแท็บ + เนื้อหาทางขวา) (DESIGN.md §12)
 *  หน้านี้ยิง 12 query ขนาน + $queryRaw + round-trip ที่ 2 และไม่มี unstable_cache จึงเห็นโครงนี้ทุกครั้งที่เปิด */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="ผู้ให้บริการ" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxvp">
            <span className="nx-sk h-[44px] w-[200px]" />
            <div className="nxvp-cols">
              <span className="nx-sk h-[520px]" />
              <div className="nxvp-main">
                <span className="nx-sk h-[92px]" />
                <span className="nx-sk h-[460px]" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
