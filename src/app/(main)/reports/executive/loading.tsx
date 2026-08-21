import { TopBar } from "@/components/layout/topbar";
import { StatRowSkeleton, TableSkeleton } from "@/components/ui/table-skeleton";

/** route นี้ query หนักที่สุดจุดหนึ่งในระบบ (16 prisma call ผ่าน 3 Promise.all) — กันจอว่างระหว่างรอ (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="รายงานค่าเสื่อมราคา / ผู้บริหาร" subtitle="กำลังโหลด…" />
      <div className="flex-1 space-y-6 p-4 md:p-6">
        <StatRowSkeleton count={4} />
        <TableSkeleton rows={8} />
      </div>
    </div>
  );
}
