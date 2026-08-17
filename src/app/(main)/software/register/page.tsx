export const dynamic = "force-dynamic";

import { ListChecks, CheckCircle2, Clock3, Ban } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { Card } from "@/components/ui/card";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { RegisterTable } from "./register-table";
import type { RegisterRow } from "./register-table";
import { deriveRegisterStatus } from "@/lib/utils/software-register-status";
import { SOFTWARE_REGISTER_DOC_META } from "@/lib/utils/software-register-doc-meta";
import { formatDate } from "@/lib/utils";

export default async function SoftwareRegisterPage() {
  const now = new Date();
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
    renewalRequested: e.renewalRequested,
    softwareLicenseId: e.softwareLicenseId,
    softwareLicenseName: e.softwareLicense?.softwareName ?? null,
    departmentIds: e.departments.map((d) => d.department.id),
    departmentNames: e.departments.map((d) => d.department.name),
  }));

  const derived = rows.map((r) => deriveRegisterStatus({ status: r.status, expiryDate: r.expiryDate ? new Date(r.expiryDate) : null, isPerpetual: r.isPerpetual, renewalRequested: r.renewalRequested }, now));
  const countOf = (...statuses: string[]) => derived.filter((s) => statuses.includes(s)).length;

  return (
    <PageShell title="ทะเบียนซอฟต์แวร์ ISO 9001" subtitle={`ทั้งหมด ${rows.length} รายการ (${SOFTWARE_REGISTER_DOC_META.formCode})`}>
      <Card className="flex flex-wrap items-center justify-between gap-4 border-l-4 border-l-primary p-4">
        <div>
          <p className="font-mono text-2xs font-semibold tracking-widest text-primary">CONTROLLED DOCUMENT · ISO 9001</p>
          <h2 className="mt-1 font-manrope text-lg font-bold text-foreground">ทะเบียนซอฟต์แวร์</h2>
        </div>
        <div className="flex flex-wrap gap-6 text-xs">
          <div>
            <p className="font-mono text-2xs font-medium text-muted-foreground">DOCUMENT NO.</p>
            <p className="mt-0.5 font-semibold text-foreground">{SOFTWARE_REGISTER_DOC_META.formCode}</p>
          </div>
          <div>
            <p className="font-mono text-2xs font-medium text-muted-foreground">REVISION</p>
            <p className="mt-0.5 font-semibold text-foreground">{SOFTWARE_REGISTER_DOC_META.revision}</p>
          </div>
          <div>
            <p className="font-mono text-2xs font-medium text-muted-foreground">ประกาศใช้</p>
            <p className="mt-0.5 font-semibold text-foreground">{formatDate(SOFTWARE_REGISTER_DOC_META.effectiveDate)}</p>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="ทั้งหมด" value={String(rows.length)} sub="รายการในทะเบียน" icon={ListChecks} accent={STAT_TILE_ACCENTS.primary} />
        <StatTile label="ใช้งานอยู่" value={String(countOf("active"))} sub="สถานะปกติ" icon={CheckCircle2} accent={STAT_TILE_ACCENTS.emerald} />
        <StatTile label="ใกล้/รอต่ออายุ" value={String(countOf("nearExpiry", "pendingRenewal", "expired"))} sub="ต้องติดตาม" icon={Clock3} accent={STAT_TILE_ACCENTS.amber} />
        <StatTile label="ยกเลิกใช้งาน" value={String(countOf("cancelled"))} sub="ปิดรายการแล้ว" icon={Ban} accent={STAT_TILE_ACCENTS.red} />
      </div>

      <RegisterTable rows={rows} departments={departments} licenses={licenseOptions} now={now} />
    </PageShell>
  );
}
