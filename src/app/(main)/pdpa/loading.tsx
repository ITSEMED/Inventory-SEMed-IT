import { TopBar } from "@/components/layout/topbar";
import { StatRowSkeleton, TableSkeleton } from "@/components/ui/table-skeleton";

/** ทะเบียน PDPA — โหลดกิจกรรม/คำขอ/เหตุละเมิด/audit การเปิดดูพร้อมกัน (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="ทะเบียน PDPA" subtitle="กำลังโหลด…" />
      <div className="flex-1 space-y-4 p-4 md:p-6">
        <StatRowSkeleton count={2} />
        <TableSkeleton rows={8} />
      </div>
    </div>
  );
}
