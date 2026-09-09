import { TopBar } from "@/components/layout/topbar";
import { TableSkeleton } from "@/components/ui/table-skeleton";

/**
 * ใช้เฉพาะตอนเข้าหน้านี้ครั้งแรก (hard navigation) — page.tsx เองไม่ await ข้อมูลหนักอีกต่อไป
 * (ย้ายเข้า <Suspense> รอบ <OverviewData> แทน ตั้งแต่เพิ่มตัวกรองช่วงเวลา 2569-09-08) ตัดตัวกรอง/
 * แท็บแล้วจะไม่กะพริบมาที่หน้านี้ซ้ำอีก — เห็นแค่ fallback ในกรอบเนื้อหาแทน
 */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="ภาพรวมงานบริการ" subtitle="กำลังโหลด…" />
      <div className="flex-1 space-y-4 p-4 md:p-6">
        <TableSkeleton rows={6} />
      </div>
    </div>
  );
}
