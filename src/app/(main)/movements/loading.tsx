import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";

/** โครงร่างตอนโหลดของหน้าประวัติเบิก-จ่าย — จองพื้นที่ตามผังของหน้าจริง (แถบช่วงเวลา → กราฟรายวัน → ตาราง) (DESIGN.md §12)
    ใส่หัวเรื่องจริงไว้ด้วย เพื่อให้ตอนกำลังโหลดยังบอกได้ว่าเปิดหน้าอะไรอยู่ */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="ประวัติเบิก-จ่าย" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxr">
            <div className="nxr-wrap">
              <span className="nx-sk h-[46px] w-[28rem] max-w-full" />
              <span className="nx-sk h-[226px]" />
              <span className="nx-sk h-[560px]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
