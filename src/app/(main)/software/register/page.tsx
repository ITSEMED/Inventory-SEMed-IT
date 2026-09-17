export const dynamic = "force-dynamic";

import { ListChecks, CheckCircle2, Clock3, Ban, Code2, Building2 } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { SoftwareSubnav } from "@/components/layout/module-subnavs";
import { Card } from "@/components/ui/card";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { StatDetailDialog, type StatItem } from "@/components/dashboard/stat-detail-dialog";
import { RegisterTable } from "./register-table";
import type { RegisterRow } from "./register-table";
import { deriveRegisterStatus, type DerivedRegisterStatus } from "@/lib/utils/software-register-status";
import { SOFTWARE_REGISTER_DOC_META } from "@/lib/utils/software-register-doc-meta";
import { formatDate } from "@/lib/utils";
import { getSignedUrls } from "@/lib/media";
import { getDepartments } from "@/lib/lookups";
import { loadSeatConsumers } from "@/lib/software/seat-usage";

export default async function SoftwareRegisterPage() {
  const now = new Date();
  const [entries, departments, licenses, distinctLicenseTypes, consumersFor] = await Promise.all([
    prisma.softwareRegisterEntry.findMany({
      include: {
        departments: { include: { department: { select: { id: true, name: true } } } },
        softwareLicense: { select: { id: true, softwareName: true, totalSeats: true, expiryDate: true } },
        _count: { select: { attachments: true } },
      },
      orderBy: { registrationNo: "asc" },
    }),
    getDepartments(),
    prisma.softwareLicense.findMany({
      where: { deletedAt: null },
      select: { id: true, softwareName: true, totalSeats: true, expiryDate: true, seatSource: true },
      orderBy: { softwareName: "asc" },
    }),
    prisma.softwareRegisterEntry.findMany({ distinct: ["licenseType"], select: { licenseType: true } }),
    // สูตรนับ seat อยู่ที่ lib/software/seat-usage.ts แหล่งเดียว — เดิมนับจาก
    // LicenseInstallation.length (ตารางที่ไม่เคยมีที่เขียนเลย ถูกถอดทิ้งแล้ว) ได้ 0 เสมอ
    loadSeatConsumers(),
  ]);

  const licenseTypes = Array.from(new Set(distinctLicenseTypes.map((e) => e.licenseType).filter((v): v is string => !!v))).sort();

  const licenseOptions = licenses.map((l) => ({
    id: l.id,
    softwareName: l.softwareName,
    totalSeats: l.totalSeats,
    expiryDate: l.expiryDate ? l.expiryDate.toISOString() : null,
    installedCount: consumersFor(l.id, l.seatSource).length,
  }));

  const logoPaths = entries.map((e) => e.logoUrl).filter((v): v is string => !!v);
  const signedLogos = await getSignedUrls(logoPaths);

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
    logoUrl: e.logoUrl ? signedLogos[e.logoUrl] ?? null : null,
    attachmentCount: e._count.attachments,
    softwareLicenseId: e.softwareLicenseId,
    softwareLicenseName: e.softwareLicense?.softwareName ?? null,
    departmentIds: e.departments.map((d) => d.department.id),
    departmentNames: e.departments.map((d) => d.department.name),
  }));

  const rowsWithStatus = rows.map((r) => ({
    row: r,
    status: deriveRegisterStatus({ status: r.status, expiryDate: r.expiryDate ? new Date(r.expiryDate) : null, isPerpetual: r.isPerpetual, renewalRequested: r.renewalRequested }, now),
  }));
  const countOf = (...statuses: DerivedRegisterStatus[]) => rowsWithStatus.filter((x) => statuses.includes(x.status)).length;

  // แปลงแถวเป็นรายการใน dialog ที่เปิดจากการ์ดสถิติ (คลิกได้ทุกใบ — เหมือน loans/history, repairs/history)
  const toItem = (r: RegisterRow): StatItem => ({
    id: r.id,
    href: `/software/register/${encodeURIComponent(r.registrationNo)}`,
    primary: `${r.registrationNo} · ${r.name}`,
    secondary: r.departmentNames.join(", ") || undefined,
    meta: r.isPerpetual ? "ตลอดชีพ" : formatDate(r.expiryDate),
  });
  const itemsFor = (...statuses: DerivedRegisterStatus[]) => rowsWithStatus.filter((x) => statuses.includes(x.status)).map((x) => toItem(x.row));
  const allItems = rows.map(toItem);
  const internalItems = rows.filter((r) => r.type === "internal").map(toItem);
  const externalItems = rows.filter((r) => r.type === "external").map(toItem);

  return (
    <PageShell subnav={<SoftwareSubnav />} title="ทะเบียนซอฟต์แวร์ ISO 9001" subtitle={`ทั้งหมด ${rows.length} รายการ (${SOFTWARE_REGISTER_DOC_META.formCode})`}>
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

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatDetailDialog title="ทั้งหมด" items={allItems}>
          <StatTile label="ทั้งหมด" value={String(rows.length)} sub="รายการในทะเบียน" icon={ListChecks} accent={STAT_TILE_ACCENTS.primary} />
        </StatDetailDialog>
        <StatDetailDialog title="ใช้งานอยู่" items={itemsFor("active")}>
          <StatTile label="ใช้งานอยู่" value={String(countOf("active"))} sub="สถานะปกติ" icon={CheckCircle2} accent={STAT_TILE_ACCENTS.emerald} />
        </StatDetailDialog>
        <StatDetailDialog title="ใกล้/รอต่ออายุ" items={itemsFor("nearExpiry", "pendingRenewal", "expired")}>
          <StatTile label="ใกล้/รอต่ออายุ" value={String(countOf("nearExpiry", "pendingRenewal", "expired"))} sub="ต้องติดตาม" icon={Clock3} accent={STAT_TILE_ACCENTS.amber} />
        </StatDetailDialog>
        <StatDetailDialog title="ยกเลิกใช้งาน" items={itemsFor("cancelled")}>
          <StatTile label="ยกเลิกใช้งาน" value={String(countOf("cancelled"))} sub="ปิดรายการแล้ว" icon={Ban} accent={STAT_TILE_ACCENTS.red} />
        </StatDetailDialog>
        <StatDetailDialog title="โปรแกรมภายใน" items={internalItems}>
          <StatTile label="โปรแกรมภายใน" value={String(internalItems.length)} sub="พัฒนาเอง" icon={Code2} accent={STAT_TILE_ACCENTS.violet} />
        </StatDetailDialog>
        <StatDetailDialog title="โปรแกรมภายนอก" items={externalItems}>
          <StatTile label="โปรแกรมภายนอก" value={String(externalItems.length)} sub="จากผู้ผลิต/ผู้ขาย" icon={Building2} accent={STAT_TILE_ACCENTS.sky} />
        </StatDetailDialog>
      </div>

      <RegisterTable rows={rows} departments={departments} licenses={licenseOptions} licenseTypes={licenseTypes} now={now} />
    </PageShell>
  );
}
