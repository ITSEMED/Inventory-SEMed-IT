import { TopBar } from "@/components/layout/topbar";
import { prisma } from "@/lib/prisma";
import { getOperator } from "@/lib/actions/_session";
import { getSignedUrls } from "@/lib/media";
import { SettingsClient } from "@/components/settings/settings-client";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const op = await getOperator();
  const [users, employees, departments] = await Promise.all([
    prisma.appUser.findMany({ orderBy: [{ role: "asc" }, { email: "asc" }] }),
    prisma.employee.findMany({ include: { department: { select: { name: true } }, _count: { select: { assignedAssets: true } } }, orderBy: { fullName: "asc" } }),
    prisma.department.findMany({ include: { _count: { select: { assets: true, employees: true } } }, orderBy: { name: "asc" } }),
  ]);

  // sign รูปผู้ใช้แบบ batch
  const signed = await getSignedUrls(users.map((u) => u.photoPath).filter((p): p is string => !!p));
  const userCards = users.map((u) => ({
    id: u.id, email: u.email,
    firstName: u.firstName, lastName: u.lastName, jobTitle: u.jobTitle,
    photoUrl: u.photoPath ? signed[u.photoPath] ?? null : null,
    role: u.role, isActive: u.isActive,
    createdAt: u.createdAt.toISOString(),
  }));

  return (
    <div className="flex flex-col">
      <TopBar title="ตั้งค่าระบบ" subtitle="จัดการผู้ใช้งาน สิทธิ์ และข้อมูลหลัก" />
      <div className="flex-1 p-6">
        <SettingsClient
          role={op.role}
          users={userCards}
          employees={employees.map((e) => ({ id: e.id, name: e.fullName, sub: `${e.department?.name ?? "-"} · ${e._count.assignedAssets} ชิ้น` }))}
          departments={departments.map((d) => ({ id: d.id, name: d.name, sub: `${d._count.assets} ชิ้น · ${d._count.employees} คน` }))}
        />
      </div>
    </div>
  );
}
