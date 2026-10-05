import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/access-requests/nx-access.css";

/** โครงร่างตอนโหลดของ /access-requests/new — จองพื้นที่ตามผังจริง (ฟอร์ม 4 ส่วน + การ์ดสรุป) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="สร้างคำขอสิทธิ์" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxr">
            <div className="nxr-wrap">
              <span className="nx-sk h-11 w-56" />
              <div className="nxp-form"><span className="nx-sk h-[900px]" /><span className="nx-sk h-[460px]" /></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
