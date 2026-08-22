import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { AccessSubnav } from "@/components/layout/module-subnavs";
import { requireCap } from "@/lib/actions/_session";
import { getDepartments } from "@/lib/lookups";
import { NewAccessRequestForm } from "./new-access-request-form";

export const dynamic = "force-dynamic";

export default async function NewAccessRequestPage() {
  await requireCap("access:write");

  const [departments, systemOptions, employees] = await Promise.all([
    getDepartments(),
    prisma.accessSystemOption.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" } }),
    prisma.employee.findMany({
      where: { deletedAt: null, isActive: true },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, jobTitle: true, department: { select: { id: true, name: true } } },
    }),
  ]);

  return (
    <PageShell subnav={<AccessSubnav />} title="สร้างคำขอสิทธิ์" subtitle="สำหรับ IT คีย์แทนพนักงาน (เดินมาบอก / ตามใบกระดาษเดิม)">
      <NewAccessRequestForm departments={departments} systemOptions={systemOptions} employees={employees} />
    </PageShell>
  );
}
