import { TopBar } from "@/components/layout/topbar";
import { TableSkeleton } from "@/components/ui/table-skeleton";

/** route นี้ query พนักงาน+แผนกทั้งหมดแล้วเซ็นรูปเป็น batch (DESIGN.md ข้อ 13) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="ภาพรวมพนักงานตามแผนก" subtitle="กำลังโหลด…" />
      <div className="flex-1 p-4 md:p-6">
        <TableSkeleton rows={8} />
      </div>
    </div>
  );
}
