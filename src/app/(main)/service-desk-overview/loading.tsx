import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-service-desk.css";

/**
 * ใช้เฉพาะตอนเข้าหน้านี้ครั้งแรก — page.tsx ไม่ await ข้อมูลหนัก (อยู่ใน <Suspense>) สลับแท็บ/ช่วงเวลา
 * จึงไม่กลับมาที่หน้านี้ · โครงตามหน้าจริง: พระเอก + ช่องรับงาน → ตัวเลขช่วงเวลา → สองการ์ด (DESIGN.md §12, §15)
 */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="ภาพรวมงานบริการ" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxsd-wrap">
            <span className="nx-sk h-11 w-64" />
            <div className="nxsd-top"><span className="nx-sk h-72" /><span className="nx-sk h-72" /></div>
            <span className="nx-sk h-40" />
            <div className="nxsd-two"><span className="nx-sk h-80" /><span className="nx-sk h-80" /></div>
          </div>
        </div>
      </div>
    </div>
  );
}
