import { TopBar } from "@/components/layout/topbar";
import { TableSkeleton } from "@/components/ui/table-skeleton";

/** route นี้โหลดใบเปรียบเทียบ + รายการ + ใบเสนอราคาทุกร้าน + เซ็น URL ไฟล์แนบ — กันจอว่างระหว่างรอ (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="เปรียบเทียบราคา" subtitle="กำลังโหลด…" />
      <div className="flex-1 space-y-4 p-4 md:p-6">
        <TableSkeleton rows={8} />
      </div>
    </div>
  );
}
