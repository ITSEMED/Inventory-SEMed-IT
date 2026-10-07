import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "@/components/pm/nx-pm-labels.css";

/** โครงร่างตอนโหลด — จองพื้นที่ตามผังของหน้าจริง (หัวเรื่อง → แถบค้นหา → รายการเครื่องคู่กับม้วนที่จะพิมพ์) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="พิมพ์สติ๊กเกอร์ QR (PM)" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxr nxlb">
            <div className="nxr-wrap">
              <span className="nx-sk h-14 w-96 max-w-full" />
              <span className="nx-sk h-11" />
              <div className="nxlb-cols">
                <span className="nx-sk h-[620px]" />
                <span className="nx-sk h-[520px]" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
