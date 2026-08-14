import { TopBar } from "@/components/layout/topbar";

/** route นี้ดึงภาพรวมอุปกรณ์ตามสาขา/อาคารทั้งหมด — กันจอว่างระหว่างรอ (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="แผนที่ทรัพย์สิน" subtitle="กำลังโหลด…" />
      <div className="flex-1 p-6">
        <span className="skeleton block h-[60vh] rounded-2xl" aria-hidden="true" />
      </div>
    </div>
  );
}
