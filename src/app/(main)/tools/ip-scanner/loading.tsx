import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/ip-scanner/nx-ip-scanner.css";

/** โครงร่างตอนโหลด — จองพื้นที่ตามผังของหน้าจริง (แถบเครื่องสแกน · แท็บ VLAN · ชิ้นสรุป · รายการ) (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="สแกน IP เครือข่าย" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxsc">
            <span className="nx-sk h-[78px]" />
            <div className="nxsc-vlans"><span className="nx-sk h-[76px]" /><span className="nx-sk h-[76px]" /><span className="nx-sk h-[76px]" /></div>
            <span className="nx-sk h-[88px]" />
            <span className="nx-sk h-[620px]" />
          </div>
        </div>
      </div>
    </div>
  );
}
