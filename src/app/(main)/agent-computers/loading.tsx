import { TopBar } from "@/components/layout/topbar";
import { StatRowSkeleton } from "@/components/ui/table-skeleton";

/** route นี้ query หนัก (สถิติภาพรวม + ข้อมูล heartbeat 72 ชม. ของทุกเครื่อง) — กันจอว่างระหว่างรอ (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="Agent Computers" subtitle="กำลังโหลด…" />
      <div className="flex-1 space-y-6 p-4 md:p-6">
        <StatRowSkeleton count={4} />
        <span className="skeleton block h-64 rounded-2xl" aria-hidden="true" />
      </div>
    </div>
  );
}
