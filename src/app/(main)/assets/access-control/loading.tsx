import { TopBar } from "@/components/layout/topbar";
import { TableSkeleton } from "@/components/ui/table-skeleton";

/** route นี้ query หนัก — โครงร่างกันจอว่างระหว่างรอ (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="ระบบควบคุมการเข้าออก" subtitle="กำลังโหลด…" />
      <div className="flex-1 p-4 md:p-6">
        <TableSkeleton rows={8} cols={5} />
      </div>
    </div>
  );
}
