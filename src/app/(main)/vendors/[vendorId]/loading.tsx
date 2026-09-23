import { TopBar } from "@/components/layout/topbar";
import { StatRowSkeleton, TableSkeleton } from "@/components/ui/table-skeleton";

/** หน้าเต็มของร้าน — ยิง 12 query ขนาน + $queryRaw + round-trip ที่ 2 (ใบซ่อมของทุกเครื่องที่เคยซ่อม)
 *  + เซ็น signed URL ของไฟล์แนบทุกไฟล์ ไม่มี unstable_cache เลย (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="ผู้ให้บริการ" subtitle="กำลังโหลด…" />
      <div className="flex-1 space-y-4 p-4 md:p-6">
        <StatRowSkeleton count={4} />
        <TableSkeleton rows={6} cols={4} />
      </div>
    </div>
  );
}
