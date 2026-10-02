import { TopBar } from "@/components/layout/topbar";
import { StatRowSkeleton, TableSkeleton } from "@/components/ui/table-skeleton";

/** route นี้ query เรื่อง RCA + มาตรการทั้งหมด + ใบซ่อมย้อนหลังเพื่อหาเครื่องที่เสียซ้ำ — กันจอว่างระหว่างรอ (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="วิเคราะห์สาเหตุราก (RCA)" subtitle="กำลังโหลด…" />
      <div className="flex-1 space-y-6 p-4 md:p-6">
        <StatRowSkeleton count={5} />
        <TableSkeleton rows={8} />
      </div>
    </div>
  );
}
