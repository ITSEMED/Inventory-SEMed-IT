import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/vendors/nx-vendors.css";

/** โครงร่างตอนโหลด — จองพื้นที่ตามผังของหน้าจริง (เส้นเวลาสัญญา → ช่องค้นหา → รายชื่อคู่นามบัตร) (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="ผู้ให้บริการ" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxvd">
            <span className="nx-sk h-[250px]" />
            <span className="nx-sk h-[56px]" />
            <div className="nxvd-two">
              <span className="nx-sk h-[640px]" />
              <span className="nx-sk hidden h-[520px] lg:block" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
