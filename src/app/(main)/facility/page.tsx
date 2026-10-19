import { ProgrammerRequestBoard } from "@/components/programmer/programmer-request-board";

export const dynamic = "force-dynamic";

/**
 * บอร์ดคำร้องระบบ รปภ/แม่บ้าน/ยานพาหนะ (stream "facility" เพิ่ม 2569-10-19) — ขั้นตอนงานและหน้าจอ
 * เหมือน /his, /crm ทุกประการ (ProgrammerRequestBoard) ต่างแค่ stream ที่กรองตายตัวตั้งแต่ query
 */
export default function FacilityRequestsPage() {
  return (
    <ProgrammerRequestBoard
      streamCode="facility"
      title="คำร้องระบบ รปภ/แม่บ้าน/ยานพาหนะ"
      subtitle="ปัญหาการใช้งานระบบของงาน รปภ. แม่บ้าน และยานพาหนะ ที่พนักงานแจ้งเข้ามา"
    />
  );
}
