import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";

/** route นี้ query หนัก (คำนวณ KPI ทั้งปี + คำร้องทั้งปี) — โครงร่างของสไลด์แรกกันจอว่างระหว่างรอ */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="นำเสนอ KPI" subtitle="กำลังเตรียมสไลด์…" />
      <div className={`flex-1 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-6">
            <span className="nx-sk h-6 w-56 max-w-full" />
            <span className="nx-sk h-28 w-full" />
            <span className="nx-sk h-8 w-96 max-w-full" />
            <span className="nx-sk h-11 w-44" />
          </div>
        </div>
      </div>
    </div>
  );
}
