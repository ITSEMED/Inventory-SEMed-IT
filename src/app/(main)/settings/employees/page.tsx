export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { getSignedUrls } from "@/lib/media";
import EmployeeDirectory, { type Employee } from "./employee-directory";

export default async function EmployeesSettingsPage() {
  const [employees, departments] = await Promise.all([
    prisma.employee.findMany({
      include: {
        department: { select: { name: true } },
        _count: { select: { assignedAssets: true } },
        assignedAssets: {
          select: { assetId: true, deviceName: true, brand: true, series: true, serialNo: true, category: { select: { nameTh: true } } },
          orderBy: { assetId: "asc" },
        },
      },
      orderBy: [{ isActive: "desc" }, { fullName: "asc" }],
    }),
    prisma.department.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  const signed = await getSignedUrls(employees.map((e) => e.photoPath).filter((p): p is string => !!p));

  const mapped: Employee[] = employees.map((e) => ({
    id: e.id,
    empId: e.employeeCode ?? `EMP-${String(e.id).padStart(5, "0")}`,
    name: e.fullName,
    role: e.jobTitle ?? "",
    dept: e.department?.name ?? "",
    departmentId: e.departmentId,
    email: e.email ?? "",
    phone: e.phone ?? "",
    perm: "ผู้ใช้งาน",
    status: e.isActive ? "on" : "off",
    deviceCount: e._count.assignedAssets,
    photo: e.photoPath ? signed[e.photoPath] ?? undefined : undefined,
    assets: e.assignedAssets.map((a) => ({
      type: a.category?.nameTh ?? "อุปกรณ์",
      model: [a.brand, a.series].filter(Boolean).join(" ") || a.deviceName || a.assetId,
      tag: a.assetId,
      serial: a.serialNo ?? "-",
    })),
  }));

  return (
    <div className="flex flex-col">
      <TopBar title="รายชื่อพนักงาน" subtitle={`จัดการรายชื่อพนักงาน · ${mapped.length} คน`} />
      <div className="flex-1">
        <EmployeeDirectory initialEmployees={mapped} departments={departments} />
      </div>
    </div>
  );
}
