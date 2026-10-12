import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";

/** route นี้ดึงภาพรวมอุปกรณ์ตามสาขา/อาคารทั้งหมด — กันจอว่างระหว่างรอ (DESIGN.md §12)
    ใช้ .nx-sk แบบเดียวกับ (main)/loading.tsx — ของเดิมเป็น .skeleton สีเขียวของธีมเก่า */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="แผนที่ทรัพย์สิน" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" style={{ padding: 0, background: "transparent" }} aria-hidden="true">
          <span className="nx-sk" style={{ height: "60vh" }} />
        </div>
      </div>
    </div>
  );
}
