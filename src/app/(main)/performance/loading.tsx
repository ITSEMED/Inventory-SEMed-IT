import { TopBar } from "@/components/layout/topbar";
import { StatRowSkeleton } from "@/components/ui/table-skeleton";

/** route นี้ query หนัก (Promise.all: ข้อมูลบอร์ดทั้งปี + สิทธิ์ + ค่าตั้งค่าวันลา) — กันจอว่างระหว่างรอ (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="IT Performance Board" subtitle="กำลังโหลด…" />
      <div className="flex-1 space-y-6 p-4 md:p-6">
        <StatRowSkeleton count={4} />
        <StatRowSkeleton count={4} />
      </div>
    </div>
  );
}
