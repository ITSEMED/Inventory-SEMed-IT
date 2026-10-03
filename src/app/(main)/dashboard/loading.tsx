import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";

/** route นี้หนักที่สุดในระบบ (force-dynamic, ~9 query ใน 2 Promise.all) — โครงร่างกันจอว่างระหว่างรอ (DESIGN.md §12)
    ใส่หัวเรื่องจริงไว้ด้วย เพื่อให้ตอนกำลังโหลดยังบอกได้ว่าเปิดหน้าอะไรอยู่
    โครงตามแบบ "สมดุล" (ค่าเริ่มต้นของ NxDashboard): หัว → แถบวิ่ง → 4 การ์ดต้องดำเนินการ → พระเอก → กระดาน 3 คอลัมน์ */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="Dashboard" subtitle="ภาพรวมทรัพย์สิน IT ทั้งหมด — กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nx-wrap" style={{ gap: 30 }}>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <span className="nx-sk h-12 w-64 max-w-full" />
              <span className="nx-sk h-12 w-40" />
            </div>
            <span className="nx-sk h-11" style={{ borderRadius: 999 }} />
            <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
              {[0, 1, 2, 3].map((i) => <span key={i} className="nx-sk h-32" />)}
            </div>
            <span className="nx-sk h-44" />
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              <span className="nx-sk h-72 md:col-span-2" />
              <span className="nx-sk h-72" />
              <span className="nx-sk h-64" />
              <span className="nx-sk h-64" />
              <span className="nx-sk h-64 md:col-span-2 xl:col-span-1" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
