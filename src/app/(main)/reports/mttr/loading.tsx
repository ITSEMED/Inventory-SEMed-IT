import { TopBar } from "@/components/layout/topbar";
import { TableSkeleton } from "@/components/ui/table-skeleton";

/** route นี้ query หนัก — โครงร่างกันจอว่างระหว่างรอ (DESIGN.md §12)
    ใส่หัวเรื่องจริงไว้ด้วย เพื่อให้ตอนกำลังโหลดยังบอกได้ว่าเปิดหน้าอะไรอยู่ */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="เวลาซ่อมเฉลี่ย (MTTR)" subtitle="กำลังโหลด…" />
      <div className="flex-1 p-6">
        <TableSkeleton rows={8} />
      </div>
    </div>
  );
}
