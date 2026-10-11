import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/budget/nx-budget.css";

/** โครงร่างของแดชบอร์ดงบ (ธีม nx): ตัวเลขคงเหลือ + เส้นงบ → ต้องดูคู่กราฟ → หมวด → โครงการ (DESIGN.md §12)
    ใช้กับหน้าอื่นใต้ /budget ด้วยระหว่างที่ยังไม่มี loading.tsx ของตัวเอง */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="Dashboard งบประมาณ" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxbg-sk">
            <span className="nx-sk mx-auto h-11 w-full max-w-xl" style={{ borderRadius: 999 }} />
            <span className="nx-sk mx-auto h-28 w-full max-w-2xl" />
            <span className="nx-sk h-24" />
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
              <span className="nx-sk h-96" />
              <span className="nx-sk h-96" />
            </div>
            <span className="nx-sk h-72" />
            <span className="nx-sk h-80" />
          </div>
        </div>
      </div>
    </div>
  );
}
