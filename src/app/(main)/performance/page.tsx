import "./board.css";
import { requireStaff, hasCap } from "@/lib/actions/_session";
import { listBoardData } from "@/lib/actions/performance";
import { getAppSettings } from "@/lib/actions/app-settings";
import { LEAVE_QUOTA_KEY, parseLeaveQuotaConfig, resolveLeaveQuotas } from "@/lib/performance/leave-quota-config";
import { PerformanceBoard } from "@/components/performance/performance-board";
import { CharacterSelect } from "@/components/performance/character-select";
import { TopBar } from "@/components/layout/topbar";

export const dynamic = "force-dynamic";
export const metadata = { title: "IT Performance Board" };

export default async function PerformancePage({
  searchParams,
}: {
  searchParams: Promise<{ employee?: string }>;
}) {
  await requireStaff();
  const { employee } = await searchParams;

  const year = new Date().getFullYear();
  const [data, canEdit, settings] = await Promise.all([
    listBoardData(year), hasCap("performance:write"), getAppSettings([LEAVE_QUOTA_KEY]),
  ]);
  const leaveQuotas = resolveLeaveQuotas(parseLeaveQuotaConfig(settings[LEAVE_QUOTA_KEY]));

  // ไม่มี ?employee= → หน้าเลือกตัวละครก่อนเสมอ (ยังไม่เห็นคะแนนใครจนกว่าจะเลือก)
  const selectedId = employee ? Number(employee) : null;
  const showSelect = !selectedId || !data.employees.some((e) => e.id === selectedId);

  return (
    <div className="flex flex-col">
      <TopBar
        title="IT Performance Board"
        subtitle={showSelect ? "เลือกดูข้อมูลพนักงาน" : "คะแนนการทำงาน · ทักษะ · วันลา"}
      />
      {showSelect ? (
        <CharacterSelect employees={data.employees} />
      ) : (
        <PerformanceBoard
          initialEmployees={data.employees}
          initialSkills={data.skills}
          initialYear={year}
          years={[year - 1, year, year + 1]}
          canEdit={canEdit}
          leaveQuotas={leaveQuotas}
        />
      )}
    </div>
  );
}
