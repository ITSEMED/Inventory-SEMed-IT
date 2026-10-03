import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";

/** โครงตามหน้าจริง: ตัวเลขพระเอก + การ์ดระดับ → วันนี้ + กราฟ → รายการหมวด + รายละเอียด (DESIGN.md §12, §15) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="การแจ้งเตือน" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nx-wrap" style={{ gap: 20, maxWidth: 1560 }}>
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
              <span className="nx-sk h-48" />
              <span className="nx-sk h-48" />
            </div>
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <span className="nx-sk h-96" />
              <span className="nx-sk h-96" />
            </div>
            <span className="nx-sk h-[28rem]" />
          </div>
        </div>
      </div>
    </div>
  );
}
