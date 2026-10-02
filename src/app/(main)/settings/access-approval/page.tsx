export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { BackButton } from "@/components/assets/back-button";
import { requireCap } from "@/lib/actions/_session";
import { CAPABILITIES, MODULE_CAPABILITIES } from "@/lib/permissions";
import { AccessApprovalClient } from "./access-approval-client";

export default async function AccessApprovalSettingsPage() {
  await requireCap("access:template");

  const [templates, systemOptions, taskTemplates, appUsers, employees, departments] = await Promise.all([
    prisma.accessApprovalTemplate.findMany({
      include: { steps: { orderBy: { stepNo: "asc" } } },
    }),
    prisma.accessSystemOption.findMany({ orderBy: { sortOrder: "asc" }, include: { variants: { orderBy: { sortOrder: "asc" } } } }),
    prisma.accessProvisionTaskTemplate.findMany({ orderBy: [{ kind: "asc" }, { sortOrder: "asc" }] }),
    prisma.appUser.findMany({ where: { isActive: true }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true, email: true, lineUserId: true } }),
    prisma.employee.findMany({ where: { deletedAt: null, isActive: true }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true, jobTitle: true, lineUserId: true } }),
    prisma.department.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true, headEmployeeId: true } }),
  ]);

  return (
    <div className="flex flex-col">
      <TopBar title="สายอนุมัติสิทธิ์ใช้งานระบบ" subtitle="ตั้งค่าลำดับผู้อนุมัติ · ระบบที่ขอได้ · เช็คลิสต์งาน IT (FM-IT-01 / FM-IT-09 / FM-IT-10)" />
      <div className="px-6 pt-4"><BackButton fallback="/settings?tab=system" label="กลับหน้าตั้งค่า" /></div>
      <div className="flex-1 p-6">
        <AccessApprovalClient
          templates={templates}
          systemOptions={systemOptions}
          taskTemplates={taskTemplates}
          appUsers={appUsers.map((u) => ({ id: u.id, fullName: u.fullName ?? u.email, email: u.email, lineUserId: u.lineUserId }))}
          employees={employees}
          departments={departments}
          capabilities={CAPABILITIES.filter((c) => !MODULE_CAPABILITIES.some((m) => m.key === c.key))}
        />
      </div>
    </div>
  );
}
