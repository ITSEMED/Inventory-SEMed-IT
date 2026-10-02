import { TopBar } from "@/components/layout/topbar";

/** หน้าเรื่อง RCA โหลดเรื่อง + มาตรการ + ไฟล์หลักฐาน (เซ็น URL) + ประวัติซ่อม + audit — กันจอว่างระหว่างรอ (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="เรื่อง RCA" subtitle="กำลังโหลด…" />
      <div className="flex-1 space-y-4 p-4 md:p-6">
        <div className="skeleton h-40 rounded-2xl" />
        <div className="skeleton h-72 rounded-2xl" />
      </div>
    </div>
  );
}
