import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";

/** ใบ KPI รายตัว — คำนวณทุกงวดจากข้อมูลต้นทางจริง จึงใช้เวลาพอควร · โครงร่างรูปเดียวกับหน้าจริง (รางงวด + แผงของงวด) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="ใบบันทึก KPI" subtitle="กำลังโหลด…" />
      <div className={`flex-1 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="mx-auto grid max-w-[1560px] grid-cols-1 gap-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <span className="nx-sk h-16 w-72 max-w-full" />
              <span className="nx-sk h-11 w-64 max-w-full" />
            </div>
            <span className="nx-sk h-[82px]" />
            <span className="nx-sk h-[420px]" />
            <span className="nx-sk h-[240px]" />
          </div>
        </div>
      </div>
    </div>
  );
}
