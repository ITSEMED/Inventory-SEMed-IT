import { requireAuth } from "@/lib/actions/_session";
import { ProgrammerReport } from "@/components/programmer/programmer-report";

export const dynamic = "force-dynamic";

export default async function HisReportPage({ searchParams }: {
  searchParams: Promise<{ period?: string; from?: string; to?: string }>;
}) {
  await requireAuth();
  return (
    <ProgrammerReport
      streamCode="his"
      streamName="HIS"
      backHref="/reports"
      backLabel="กลับศูนย์รายงาน"
      searchParams={searchParams}
    />
  );
}
