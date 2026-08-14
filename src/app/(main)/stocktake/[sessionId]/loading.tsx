import { TopBar } from "@/components/layout/topbar";
import { TableSkeleton } from "@/components/ui/table-skeleton";

/** หน้ารายละเอียดรอบตรวจนับ — ไม่รู้ชื่อรอบจนกว่าจะโหลดเสร็จ ใช้หัวเรื่องกลางไปก่อน (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="รอบตรวจนับทรัพย์สิน" subtitle="กำลังโหลด…" />
      <div className="flex-1 p-6">
        <TableSkeleton rows={8} />
      </div>
    </div>
  );
}
