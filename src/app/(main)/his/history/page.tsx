import { ProgrammerRequestHistory } from "@/components/programmer/programmer-request-history";

export const dynamic = "force-dynamic";

export default function HisRequestHistoryPage() {
  return (
    <ProgrammerRequestHistory
      streamCode="his"
      title="ประวัติคำร้องระบบ HIS"
      backHref="/his"
      backLabel="กลับหน้าคำร้องระบบ HIS"
    />
  );
}
