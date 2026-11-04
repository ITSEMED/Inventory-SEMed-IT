import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";

/** โครงร่างของสไลด์แรกระหว่างรอข้อมูลไอเดียทั้งปีงบ */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="นำเสนอไอเดีย" subtitle="กำลังเตรียมสไลด์…" />
      <div className={`flex-1 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-6">
            <span className="nx-sk h-6 w-56 max-w-full" />
            <span className="nx-sk h-28 w-full" />
            <div className="grid grid-cols-2 gap-4"><span className="nx-sk h-36" /><span className="nx-sk h-36" /></div>
          </div>
        </div>
      </div>
    </div>
  );
}
