import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";

/** route นี้ query หนัก (คำนวณทุกงวดทั้งปีจากข้อมูลต้นทางจริง) — โครงร่างกันจอว่างระหว่างรอ รูปเดียวกับหน้าจริง */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="ตัวชี้วัด KPI" subtitle="กำลังโหลด…" />
      <div className={`flex-1 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="mx-auto grid max-w-[1560px] grid-cols-1 gap-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <span className="nx-sk h-16 w-64 max-w-full" />
              <span className="nx-sk h-11 w-80 max-w-full" />
            </div>
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <span className="nx-sk h-[300px]" />
              <span className="nx-sk h-[300px]" />
            </div>
            <span className="nx-sk h-[360px]" />
            <span className="nx-sk h-[240px]" />
          </div>
        </div>
      </div>
    </div>
  );
}
