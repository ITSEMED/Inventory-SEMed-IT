import { TopBar } from "@/components/layout/topbar";
import { StatRowSkeleton } from "@/components/ui/table-skeleton";

/** route นี้หนักที่สุดในระบบ (force-dynamic, ~9 query ใน 2 Promise.all) — โครงร่างกันจอว่างระหว่างรอ (DESIGN.md §12)
    ใส่หัวเรื่องจริงไว้ด้วย เพื่อให้ตอนกำลังโหลดยังบอกได้ว่าเปิดหน้าอะไรอยู่ */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="Dashboard" subtitle="ภาพรวมทรัพย์สิน IT ทั้งหมด — กำลังโหลด…" />
      <div className="flex-1 space-y-7 p-4 md:p-6" aria-busy="true">
        <span className="skeleton block h-12 rounded-2xl" aria-hidden="true" />
        <StatRowSkeleton count={4} />
        <StatRowSkeleton count={4} />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <span className="skeleton h-72 rounded-2xl lg:col-span-2" aria-hidden="true" />
          <span className="skeleton h-72 rounded-2xl" aria-hidden="true" />
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <span className="skeleton h-80 rounded-2xl" aria-hidden="true" />
          <span className="skeleton h-80 rounded-2xl" aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}
