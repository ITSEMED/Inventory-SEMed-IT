import { requireAuth } from "@/lib/actions/_session";
import { ProgrammerReport } from "@/components/programmer/programmer-report";

export const dynamic = "force-dynamic";

export default async function FacilityReportPage({ searchParams }: {
  searchParams: Promise<{ period?: string; from?: string; to?: string }>;
}) {
  await requireAuth();
  return (
    <ProgrammerReport
      streamCode="facility"
      streamName="รปภ/แม่บ้าน/ยานพาหนะ"
      backHref="/reports"
      backLabel="กลับศูนย์รายงาน"
      searchParams={searchParams}
    />
  );
}
