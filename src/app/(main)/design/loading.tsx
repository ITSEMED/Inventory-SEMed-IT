import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/design/nx-design.css";

/** โครงร่างตอนโหลดของ /design — จองพื้นที่ตามผังจริง (ตัวเลขใหญ่ + เครื่องมือ → เส้นกำหนดส่ง → ชิปขั้น → ตาราง) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="งานสั่งทำกราฟิก" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxr">
            <div className="nxr-wrap">
              <div className="nxg-sk-sum"><span className="nx-sk h-20 w-64" /><span className="nx-sk h-11 w-80 max-w-full" /></div>
              <span className="nx-sk h-[212px]" />
              <span className="nx-sk h-11 w-full max-w-2xl" />
              <span className="nx-sk h-[520px]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
