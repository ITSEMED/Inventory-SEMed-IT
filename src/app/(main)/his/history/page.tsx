import { ProgrammerRequestHistory } from "@/components/programmer/programmer-request-history";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

export default async function HisRequestHistoryPage() {
  const denied = await viewGate("repair:view");
  if (denied) return denied;
  return (
    <ProgrammerRequestHistory
      streamCode="his"
      title="ประวัติคำร้องระบบ HIS"
      backHref="/his"
      backLabel="กลับกระดาน HIS"
    />
  );
}
