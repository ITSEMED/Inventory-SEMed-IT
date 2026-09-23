import { TopBar } from "@/components/layout/topbar";
import { TableSkeleton } from "@/components/ui/table-skeleton";

/** หน้าเต็มของสัญญาฉบับเดียว — ดึง vendor/site/assets/attachments/audit log พร้อมกัน (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="รายละเอียดสัญญา" subtitle="กำลังโหลด…" />
      <div className="flex-1 space-y-4 p-4 md:p-6">
        <TableSkeleton rows={6} cols={3} />
      </div>
    </div>
  );
}
