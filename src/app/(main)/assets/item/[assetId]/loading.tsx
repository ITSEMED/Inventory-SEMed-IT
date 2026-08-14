import { TopBar } from "@/components/layout/topbar";
import { TableSkeleton } from "@/components/ui/table-skeleton";

/** หน้ารายละเอียดทรัพย์สิน — 3 Promise.all / 4 prisma call (ความสัมพันธ์เยอะ) — กันจอว่างระหว่างรอ (DESIGN.md §12)
    ไม่รู้ asset ID/ชื่อเครื่องจนกว่าจะโหลดเสร็จ ใช้หัวเรื่องกลางไปก่อน */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="รายละเอียดทรัพย์สิน" subtitle="กำลังโหลด…" />
      <div className="flex-1 p-6">
        <TableSkeleton rows={6} />
      </div>
    </div>
  );
}
