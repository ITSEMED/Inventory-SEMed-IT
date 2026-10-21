import { ProgrammerRequestHistory } from "@/components/programmer/programmer-request-history";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

export default async function FacilityRequestHistoryPage() {
  const denied = await viewGate("repair:view");
  if (denied) return denied;
  return (
    <ProgrammerRequestHistory
      streamCode="facility"
      title="ประวัติคำร้องระบบ รปภ/แม่บ้าน/ยานพาหนะ"
      backHref="/facility"
      backLabel="กลับกระดาน รปภ/แม่บ้าน/ยานพาหนะ"
    />
  );
}
