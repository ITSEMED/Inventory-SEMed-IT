export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { RegisterTable } from "./register-table";
import type { RegisterRow } from "./register-table";

export default async function SoftwareRegisterPage() {
  const [entries, departments, licenses] = await Promise.all([
    prisma.softwareRegisterEntry.findMany({
      include: { departments: { include: { department: { select: { id: true, name: true } } } }, softwareLicense: { select: { id: true, softwareName: true, totalSeats: true, expiryDate: true } } },
      orderBy: { registrationNo: "asc" },
    }),
    prisma.department.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.softwareLicense.findMany({
      where: { deletedAt: null },
      select: { id: true, softwareName: true, totalSeats: true, expiryDate: true, _count: { select: { installations: true } } },
      orderBy: { softwareName: "asc" },
    }),
  ]);

  const licenseOptions = licenses.map((l) => ({
    id: l.id,
    softwareName: l.softwareName,
    totalSeats: l.totalSeats,
    expiryDate: l.expiryDate ? l.expiryDate.toISOString() : null,
    installedCount: l._count.installations,
  }));

  const rows: RegisterRow[] = entries.map((e) => ({
    id: e.id,
    registrationNo: e.registrationNo,
    type: e.type,
    category: e.category,
    name: e.name,
    description: e.description,
    licenseType: e.licenseType,
    installedDate: e.installedDate ? e.installedDate.toISOString() : null,
    installedDateApprox: e.installedDateApprox,
    expiryDate: e.expiryDate ? e.expiryDate.toISOString() : null,
    isPerpetual: e.isPerpetual,
    priceNote: e.priceNote,
    onPc: e.onPc,
    onCloud: e.onCloud,
    onServer: e.onServer,
    status: e.status,
    cancelledAt: e.cancelledAt ? e.cancelledAt.toISOString() : null,
    cancelledReason: e.cancelledReason,
    notes: e.notes,
    softwareLicenseId: e.softwareLicenseId,
    softwareLicenseName: e.softwareLicense?.softwareName ?? null,
    departmentIds: e.departments.map((d) => d.department.id),
    departmentNames: e.departments.map((d) => d.department.name),
  }));

  return (
    <div className="flex flex-col">
      <TopBar title="ทะเบียนซอฟต์แวร์ ISO 9001" subtitle={`ทั้งหมด ${rows.length} รายการ (FM-IT-14)`} />
      <RegisterTable rows={rows} departments={departments} licenses={licenseOptions} />
    </div>
  );
}
