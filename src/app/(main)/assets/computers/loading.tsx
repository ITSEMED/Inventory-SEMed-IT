import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/assets/nx-assets.css";

/** โครงร่างตอนโหลด — จองพื้นที่ตามผังจริง (ตัวเลขใหญ่ + ปุ่ม → แถวหมวด → ภาพรวม → เครื่องมือ → ตาราง) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="คอมพิวเตอร์" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxr nxas">
            <div className="nxr-wrap">
              <div className="nxas-sk-top"><span className="nx-sk h-20 w-64" /><span className="nx-sk h-11 w-72 max-w-full" /></div>
              <span className="nx-sk h-11" />
              <span className="nx-sk h-[150px]" />
              <span className="nx-sk h-11 w-full max-w-3xl" />
              <span className="nx-sk h-[520px]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
