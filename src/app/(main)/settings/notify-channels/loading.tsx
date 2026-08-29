import { TopBar } from "@/components/layout/topbar";
import { TableSkeleton } from "@/components/ui/table-skeleton";

/** route นี้ query สถานะช่องแจ้งเตือน + ประวัติการส่ง (DESIGN.md ข้อ 13) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="การแจ้งเตือนและเชื่อมต่อ" subtitle="กำลังโหลด…" />
      <div className="flex-1 p-4 md:p-6">
        <TableSkeleton rows={6} />
      </div>
    </div>
  );
}
