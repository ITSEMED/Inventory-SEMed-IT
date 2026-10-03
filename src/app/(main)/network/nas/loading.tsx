import { TopBar } from "@/components/layout/topbar";
import { StatRowSkeleton, TableSkeleton } from "@/components/ui/table-skeleton";

export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="NAS — สถานะที่เก็บข้อมูล" subtitle="กำลังโหลด…" />
      <div className="flex-1 space-y-4 p-4 md:p-6">
        <StatRowSkeleton count={4} />
        <TableSkeleton rows={6} />
      </div>
    </div>
  );
}
