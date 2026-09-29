import Link from "next/link";
import { Clock, Wrench, CheckCircle2, XCircle } from "lucide-react";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";

export type AccessRequestStats = {
  pending: number;
  provisioning: number;
  completed: number;
  rejectedOrCancelled: number;
};

/**
 * การ์ดสรุป 4 ใบเหนือตาราง — ใช้ <StatTile> ชุดเดียวกับหน้ายืม-คืน/ซ่อมบำรุง (ธีมเดิมทั้งหมด
 * ไม่มีสี/เอฟเฟกต์ใหม่) กดแล้วพาไปตารางด้านล่างพร้อมตัวกรองสถานะตั้งไว้แล้วผ่าน query param
 * `access-requests.s` (namespace ตรงกับ tableId="access-requests" ใน <DataTable urlState>)
 * เดิมหน้านี้มีแต่หัวเรื่อง + ตารางว่างเปล่าด้านบน ดูโล่งและไม่บอกภาพรวมงานค้างเลย
 */
export function AccessRequestStatsCards({ stats }: { stats: AccessRequestStats }) {
  return (
    <div className="stat-compact grid grid-cols-2 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Link href="/access-requests?access-requests.s=pending">
        <StatTile label="รออนุมัติ" value={`${stats.pending}`} sub="อยู่ในขั้นตอนอนุมัติ" icon={Clock} accent={STAT_TILE_ACCENTS.primary} />
      </Link>
      <Link href="/access-requests?access-requests.s=provisioning">
        <StatTile label="IT กำลังดำเนินการ" value={`${stats.provisioning}`} sub="อนุมัติแล้ว รอจัดสิทธิ์" icon={Wrench} accent={STAT_TILE_ACCENTS.violet} />
      </Link>
      <Link href="/access-requests?access-requests.s=completed">
        <StatTile label="เสร็จสิ้น" value={`${stats.completed}`} sub="จัดสิทธิ์ครบแล้ว" icon={CheckCircle2} accent={STAT_TILE_ACCENTS.emerald} />
      </Link>
      {/* รวม 2 สถานะ (ไม่อนุมัติ + ยกเลิก) เข้าด้วยกัน — ตัวกรองสถานะของตารางเลือกได้ทีละค่าเดียว
          จึงไม่ทำเป็นลิงก์ (กด "s=rejected" อย่างเดียวจะทำให้ตัวเลขในตารางไม่ตรงกับการ์ด) */}
      <StatTile label="ไม่อนุมัติ/ยกเลิก" value={`${stats.rejectedOrCancelled}`} sub={stats.rejectedOrCancelled > 0 ? "ควรตรวจสอบเหตุผล" : "ไม่มีรายการ"} icon={XCircle} accent={STAT_TILE_ACCENTS.red} />
    </div>
  );
}
