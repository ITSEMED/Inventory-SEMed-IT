import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";

/** route นี้ query หนัก (Promise.all: ข้อมูลบอร์ดทั้งปี + สิทธิ์ + ค่าตั้งค่าวันลา) — โครงร่างธีม nx จองที่ตามผังหน้าเลือกพนักงาน (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="IT Performance Board" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxr">
            <div className="nxr-wrap">
              <span className="nx-sk h-16 w-80 max-w-full" />
              <span className="nx-sk h-11 w-full max-w-md" />
              <span className="nx-sk h-[460px]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
