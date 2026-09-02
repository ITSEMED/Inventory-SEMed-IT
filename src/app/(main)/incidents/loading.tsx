import { TopBar } from "@/components/layout/topbar";
import { TableSkeleton } from "@/components/ui/table-skeleton";

/** route นี้ query หนัก (คำนวณทุกงวดทั้งปีจากข้อมูลต้นทางจริง) — โครงร่างกันจอว่างระหว่างรอ */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="เหตุขัดข้องของระบบ" subtitle="กำลังโหลด…" />
      <div className="flex-1 p-4 md:p-6">
        <TableSkeleton rows={8} />
      </div>
    </div>
  );
}
