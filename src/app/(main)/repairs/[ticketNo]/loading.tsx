import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-ticket.css";

/** โครงร่างตอนโหลดของ /repairs/[ticketNo] — จองพื้นที่ตามผังจริง (หัวหน้า → พาดหัว → สองคอลัมน์) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="ใบซ่อม" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxr nxvt">
            <div className="nxr-wrap">
              <span className="nx-sk h-11 w-full max-w-xl" />
              <span className="nx-sk h-24 w-full max-w-3xl" />
              <div className="nxvt-sk">
                <span className="nx-sk h-[440px]" />
                <span className="nx-sk h-[440px]" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
