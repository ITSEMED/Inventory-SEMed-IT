import { ProgrammerRequestBoard } from "@/components/programmer/programmer-request-board";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

/**
 * บอร์ดคำร้องระบบ HIS — แยกจาก /repairs/requests เต็มรูปแบบ (ตกลงกับผู้ใช้ 2569-09-05: HIS/CRM มี
 * เจ้าของคนละคนคนละระบบ ไม่มีทางเห็นงานปนกัน ไม่ใช่แค่ตัวกรอง) กรอง stream="his" ตายตัวตั้งแต่ query
 * ไม่มีตัวเลือกสลับ stream ในหน้านี้เลย — มุมมองรวมทั้ง 3 stream ดูที่ /service-desk-overview แทน
 *
 * หน้าจอเหมือนบอร์ด IT ทุกประการ (ดู ProgrammerRequestBoard) ต่างแค่คอลัมน์/สถานะของงานซอฟต์แวร์
 */
export default async function HisRequestsPage() {
  const denied = await viewGate("repair:view");
  if (denied) return denied;
  return (
    <ProgrammerRequestBoard
      streamCode="his"
      title="คำร้องระบบ HIS"
      subtitle="บั๊ก/ปัญหาการใช้งานโปรแกรมโรงพยาบาล (HIS) ที่พนักงานแจ้งเข้ามา"
    />
  );
}
