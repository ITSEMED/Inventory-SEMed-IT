import { TopBar } from "@/components/layout/topbar";
import { TableSkeleton } from "@/components/ui/table-skeleton";

/** route นี้ query หนัก (2 Promise.all) — โครงร่างกันจอว่างระหว่างรอ (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="ยืม-คืนอุปกรณ์ชั่วคราว" subtitle="กำลังโหลด…" />
      <div className="flex-1 p-6">
        <TableSkeleton rows={8} />
      </div>
    </div>
  );
}
