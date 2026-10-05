import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/access-requests/nx-access.css";

/** โครงร่างตอนโหลดของ /access-requests/[id] — จองพื้นที่ตามผังจริง (หัวหน้า → ชื่อผู้ขอ → แถบข้อมูล → การ์ดคู่) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="คำขอสิทธิ์ใช้งานระบบ" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxr">
            <div className="nxr-wrap">
              <span className="nx-sk h-11 w-72 max-w-full" />
              <span className="nx-sk h-24 w-full max-w-xl" />
              <span className="nx-sk h-[92px]" />
              <div className="nxr-dt"><span className="nx-sk h-[420px]" /><span className="nx-sk h-[420px]" /></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
