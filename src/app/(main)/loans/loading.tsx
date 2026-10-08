import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/loans/nx-loans.css";

/** โครงร่างตอนโหลดของหน้ายืม-คืน — จองพื้นที่ตามผังของหน้าจริง (หัวเรื่อง → แถบขั้นของงาน → ตารางจอง → คิว) (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="ยืม-คืนอุปกรณ์ชั่วคราว" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxln">
            <div className="nxln-page">
              <span className="nx-sk h-16 w-80 max-w-full" />
              <span className="nx-sk h-[96px]" />
              <span className="nx-sk h-[220px]" />
              <span className="nx-sk h-[360px]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
