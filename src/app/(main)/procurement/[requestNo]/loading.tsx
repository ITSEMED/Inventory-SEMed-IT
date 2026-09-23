import { TopBar } from "@/components/layout/topbar";
import { TableSkeleton } from "@/components/ui/table-skeleton";

/** หน้าเต็มของคำขอเบิกใบเดียว — ดึงคลัง/แผนก/ประวัติการจ่าย/audit log พร้อมกัน (DESIGN.md §12)
    เดิมไม่มีไฟล์นี้ จึงตกไปใช้โครงร่างของหน้ารายการ (ตารางยาว) ซึ่งไม่ตรงกับหน้าที่กำลังเปิด */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="รายละเอียดคำขอเบิก" subtitle="กำลังโหลด…" />
      <div className="flex-1 space-y-4 p-4 md:p-6">
        <TableSkeleton rows={6} cols={3} />
      </div>
    </div>
  );
}
