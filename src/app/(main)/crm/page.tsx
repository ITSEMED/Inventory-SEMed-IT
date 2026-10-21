import { ProgrammerRequestBoard } from "@/components/programmer/programmer-request-board";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

/** บอร์ดคำร้องระบบ CRM — มิเรอร์ /his ทุกประการ ต่างแค่ stream (ดูคอมเมนต์เต็มที่ his/page.tsx) */
export default async function CrmRequestsPage() {
  const denied = await viewGate("repair:view");
  if (denied) return denied;
  return (
    <ProgrammerRequestBoard
      streamCode="crm"
      title="คำร้องระบบ CRM"
      subtitle="บั๊ก/ปัญหาการใช้งานระบบลูกค้าสัมพันธ์ (CRM) ที่พนักงานแจ้งเข้ามา"
    />
  );
}
