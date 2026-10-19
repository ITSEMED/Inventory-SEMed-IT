import { ProgrammerRequestHistory } from "@/components/programmer/programmer-request-history";

export const dynamic = "force-dynamic";

export default function FacilityRequestHistoryPage() {
  return (
    <ProgrammerRequestHistory
      streamCode="facility"
      title="ประวัติคำร้องระบบ รปภ/แม่บ้าน/ยานพาหนะ"
      backHref="/facility"
      backLabel="กลับกระดาน รปภ/แม่บ้าน/ยานพาหนะ"
    />
  );
}
