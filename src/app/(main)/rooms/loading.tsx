import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/rooms/nx-rooms.css";

/** โครงร่างตอนโหลด — จองพื้นที่ตามผังของหน้าจริง (หัวเรื่อง → แถบเบาะแส → ผังตึก → การ์ดของชั้น) (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="อุปกรณ์ตามห้อง" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxr nxrm">
            <div className="nxr-wrap">
              <span className="nx-sk h-16 w-80 max-w-full" />
              <span className="nx-sk h-[190px]" />
              <span className="nx-sk h-[520px]" />
              <span className="nx-sk h-[420px]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
