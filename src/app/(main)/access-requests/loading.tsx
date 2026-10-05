import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/access-requests/nx-access.css";

/** โครงร่างตอนโหลดของ /access-requests — จองพื้นที่ตามผังจริง (ตัวเลขใหญ่ + เครื่องมือ → ชิปสถานะ → ตาราง) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="คำขอสิทธิ์ใช้งานระบบ" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxr">
            <div className="nxr-wrap">
              <div className="nxp-sk-sum"><span className="nx-sk h-20 w-64" /><span className="nx-sk h-11 w-96 max-w-full" /></div>
              <span className="nx-sk h-11 w-full max-w-2xl" />
              <span className="nx-sk h-[520px]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
