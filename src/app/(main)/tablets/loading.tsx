import { PageShell } from "@/components/layout/page-shell";
import { TableSkeleton } from "@/components/ui/table-skeleton";

export default function Loading() {
  return (
    <PageShell title="เบิก-คืนและควบคุม Tablet" subtitle="สถานะเครื่อง เบิก คืน ประวัติ และคำสั่งควบคุมระยะไกล">
      <TableSkeleton />
    </PageShell>
  );
}
