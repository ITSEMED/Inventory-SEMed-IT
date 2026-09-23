import { TopBar } from "@/components/layout/topbar";
import { StatRowSkeleton, TableSkeleton } from "@/components/ui/table-skeleton";

/** ทะเบียนสัญญาทั้งองค์กร — ดึงทุกสัญญาพร้อม vendor/site/assets/attachments ซ้อน (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="ทะเบียนสัญญา" subtitle="กำลังโหลด…" />
      <div className="flex-1 space-y-4 p-4 md:p-6">
        <StatRowSkeleton count={4} />
        <TableSkeleton rows={8} />
      </div>
    </div>
  );
}
