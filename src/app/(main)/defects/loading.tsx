import { TopBar } from "@/components/layout/topbar";
import { TableSkeleton } from "@/components/ui/table-skeleton";

/** route นี้ดึงเหตุการณ์ retire/lost ทั้งช่วงเวลา (default ทั้งปี) พร้อมความสัมพันธ์ซ้อน — กันจอว่างระหว่างรอ (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="อุปกรณ์ชำรุด / สูญหาย" subtitle="กำลังโหลด…" />
      <div className="flex-1 p-6">
        <TableSkeleton rows={8} />
      </div>
    </div>
  );
}
