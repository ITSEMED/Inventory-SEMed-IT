import { ProgrammerRequestHistory } from "@/components/programmer/programmer-request-history";

export const dynamic = "force-dynamic";

export default function CrmRequestHistoryPage() {
  return (
    <ProgrammerRequestHistory
      streamCode="crm"
      title="ประวัติคำร้องระบบ CRM"
      backHref="/crm"
      backLabel="กลับหน้าคำร้องระบบ CRM"
    />
  );
}
