import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/network/nx-wifi.css";

/** โครงร่างตอนโหลด — จองพื้นที่ตามผังของหน้าจริง (ค้นหา → แท็บ → ชิปสาขา → รายการ + แผงขวา) (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="WiFi และรหัสอุปกรณ์" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxwk">
            <span className="nx-sk h-[44px]" />
            <span className="nx-sk h-[80px]" />
            <span className="nx-sk h-[44px]" />
            <div className="nxwk-body">
              <span className="nx-sk h-[640px]" />
              <span className="nx-sk h-[520px]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
