import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/pdf-tools/nx-pdf-tools.css";

/** โครงร่างตอนโหลด ใช้ร่วมทุกหน้าใต้ /tools/pdf — จองพื้นที่วางไฟล์ + แผงผลลัพธ์ (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="เครื่องมือ PDF" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxpdf">
            <div className="nxpdf-work">
              <span className="nx-sk h-[420px]" />
              <span className="nx-sk h-[420px]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
