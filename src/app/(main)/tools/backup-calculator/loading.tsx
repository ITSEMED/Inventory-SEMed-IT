import { TopBar } from "@/components/layout/topbar";
import { TableSkeleton } from "@/components/ui/table-skeleton";

export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="คำนวณพื้นที่ Backup" subtitle="กำลังโหลด…" />
      <div className="flex-1 space-y-4 p-4 md:p-6">
        <TableSkeleton rows={6} />
      </div>
    </div>
  );
}
