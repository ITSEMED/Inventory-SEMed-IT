import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";

/** โครงตามหน้าจริง: หัว → ตัวเลขพื้นที่เหลือ+แถบ → ภาพตัวเครื่อง → การ์ดคู่ */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="NAS — สถานะที่เก็บข้อมูล" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nx-wrap">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <span className="nx-sk h-10 w-56 max-w-full" />
              <span className="nx-sk h-10 w-32" style={{ borderRadius: 999 }} />
            </div>
            <span className="nx-sk mx-auto h-48 w-full max-w-xl" />
            <span className="nx-sk h-56" />
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <span className="nx-sk h-64" />
              <span className="nx-sk h-64" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
