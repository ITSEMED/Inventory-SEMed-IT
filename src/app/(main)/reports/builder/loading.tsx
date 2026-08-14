import { TopBar } from "@/components/layout/topbar";
import { TableSkeleton } from "@/components/ui/table-skeleton";

/** route นี้ดึงทั้งตาราง Asset พร้อม join 6 ตาราง (category/department/site/assignedEmployee/vendor/computerSpecs)
    ทุกครั้งที่เข้าหน้า — หนักที่สุดในกลุ่มรายงาน แต่เดิมไม่มี loading.tsx เหมือน mttr/vendors/pm (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="Custom Report Builder" subtitle="กำลังโหลด…" />
      <div className="flex-1 p-6">
        <TableSkeleton rows={10} cols={6} />
      </div>
    </div>
  );
}
