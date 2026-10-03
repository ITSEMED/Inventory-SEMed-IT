import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";

/** โครงตามหน้าจริง: หัว → ตัวเลขพระเอก + ทางลัดหมวด → การ์ดคู่ (DESIGN.md §12, §15) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="งานประจำวัน" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nx-wrap" style={{ gap: 48, maxWidth: 1120 }}>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <span className="nx-sk h-11 w-56 max-w-full" />
              <span className="nx-sk h-11 w-40" style={{ borderRadius: 999 }} />
            </div>
            <span className="nx-sk mx-auto h-64 w-full max-w-3xl" />
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <span className="nx-sk h-72" />
              <span className="nx-sk h-72" />
              <span className="nx-sk h-72" />
              <span className="nx-sk h-72" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
