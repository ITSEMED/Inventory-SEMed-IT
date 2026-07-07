export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { EmployeeManager } from "./employee-manager";

export default async function EmployeesSettingsPage() {
  const [employees, departments] = await Promise.all([
    prisma.employee.findMany({
      include: { department: { select: { name: true } }, _count: { select: { assignedAssets: true, stockTransactions: true } } },
      orderBy: [{ isActive: "desc" }, { fullName: "asc" }],
    }),
    prisma.department.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  const rows = employees.map((e) => ({
    id: e.id,
    fullName: e.fullName,
    employeeCode: e.employeeCode,
    email: e.email,
    departmentId: e.departmentId,
    departmentName: e.department?.name ?? null,
    isActive: e.isActive,
    assetCount: e._count.assignedAssets,
    issueCount: e._count.stockTransactions,
  }));

  return (
    <div className="flex flex-col">
      <TopBar title="รายชื่อพนักงาน" subtitle={`จัดการรายชื่อพนักงานสำหรับเลือกตอนเบิก · ${rows.length} คน`} />
      <div className="flex-1 p-6">
        <EmployeeManager employees={rows} departments={departments} />
      </div>
    </div>
  );
}
