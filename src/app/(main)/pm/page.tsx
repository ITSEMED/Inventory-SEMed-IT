import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { PmDashboard, type PmScheduleRow, type EmployeeOption, type PmAssetOption } from "./pm-dashboard";

export const dynamic = "force-dynamic";

export default async function PmPage() {
  const [schedules, employees, assets] = await Promise.all([
    prisma.pmSchedule.findMany({
      include: { assignedTo: true, checklistItems: { orderBy: { sortOrder: "asc" } }, asset: true },
      orderBy: { dueDate: "desc" },
    }),
    prisma.employee.findMany({ where: { isActive: true }, orderBy: { fullName: "asc" } }),
    prisma.asset.findMany({
      where: { status: { in: ["active", "spare", "repair"] } },
      include: { category: { select: { code: true, nameTh: true } }, department: { select: { name: true } } },
      orderBy: { assetId: "asc" },
    }),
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

  // map category code → suggested PM device type
  const CAT_TO_TYPE: Record<string, PmAssetOption["deviceType"]> = {
    "01": "computer", "14": "printer", "12": "cctv",
    "11": "network", "13": "network", "10": "network",
  };
  const assetOptions: PmAssetOption[] = assets.map((a) => ({
    id: a.id,
    assetId: a.assetId,
    deviceName: a.deviceName ?? a.brand ?? a.category.nameTh,
    location: a.location ?? a.department?.name ?? null,
    categoryCode: a.category.code,
    categoryName: a.category.nameTh,
    deviceType: a.category.code === "01" && a.itemType?.toLowerCase() === "server" ? "server" : (CAT_TO_TYPE[a.category.code] ?? "custom"),
  }));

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
          assetOptions={assetOptions}
          stats={{ total, completed, pending, completionRate }}
        />
      </div>
    </div>
  );
}
