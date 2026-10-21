import { ProgrammerRequestHistory } from "@/components/programmer/programmer-request-history";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

export default async function CrmRequestHistoryPage() {
  const denied = await viewGate("repair:view");
  if (denied) return denied;
  return (
    <ProgrammerRequestHistory
      streamCode="crm"
      title="ประวัติคำร้องระบบ CRM"
      backHref="/crm"
      backLabel="กลับกระดาน CRM"
    />
  );
}
