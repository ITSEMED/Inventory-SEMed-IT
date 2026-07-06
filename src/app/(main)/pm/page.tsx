import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { PmDashboard, type PmScheduleRow, type EmployeeOption } from "./pm-dashboard";

export const dynamic = "force-dynamic";

export default async function PmPage() {
  const [schedules, employees] = await Promise.all([
    prisma.pmSchedule.findMany({
      include: { assignedTo: true, checklistItems: { orderBy: { sortOrder: "asc" } }, asset: true },
      orderBy: { dueDate: "desc" },
    }),
    prisma.employee.findMany({ where: { isActive: true }, orderBy: { fullName: "asc" } }),
  ]);

  const rows: PmScheduleRow[] = schedules.map((s) => ({
    id: s.id,
    pmNo: s.pmNo,
    deviceType: s.deviceType,
    deviceName: s.deviceName,
    location: s.location,
    assignedToId: s.assignedToId,
    assignedToName: s.assignedTo?.fullName ?? null,
    dueDate: s.dueDate.toISOString(),
    completedDate: s.completedDate ? s.completedDate.toISOString() : null,
    status: s.status,
    notes: s.notes,
    checklistItems: s.checklistItems.map((c) => ({ id: c.id, label: c.label, checked: c.checked, sortOrder: c.sortOrder })),
  }));

  const employeeOptions: EmployeeOption[] = employees.map((e) => ({ id: e.id, fullName: e.fullName }));

  const total = rows.length;
  const completed = rows.filter((r) => r.status === "done").length;
  const pending = total - completed;
  const completionRate = total ? Math.round((completed / total) * 100) : 0;

  return (
    <div className="flex flex-col">
      <TopBar title="แผนงานบำรุงรักษา (PM)" subtitle="จัดการและติดตามแผน Preventive Maintenance" />
      <div className="flex-1 p-6">
        <PmDashboard
          schedules={rows}
          employees={employeeOptions}
          stats={{ total, completed, pending, completionRate }}
        />
      </div>
    </div>
  );
}
