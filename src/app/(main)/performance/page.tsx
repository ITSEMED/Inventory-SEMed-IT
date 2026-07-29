import "./board.css";
import { requireStaff, hasCap } from "@/lib/actions/_session";
import { listBoardData } from "@/lib/actions/performance";
import { PerformanceBoard } from "@/components/performance/performance-board";

export const dynamic = "force-dynamic";
export const metadata = { title: "IT Performance Board" };

export default async function PerformancePage() {
  await requireStaff();

  const year = new Date().getFullYear();
  const [data, canEdit] = await Promise.all([listBoardData(year), hasCap("performance:write")]);

  return (
    <PerformanceBoard
      initialEmployees={data.employees}
      initialSkills={data.skills}
      initialYear={year}
      years={[year - 1, year, year + 1]}
      canEdit={canEdit}
    />
  );
}
