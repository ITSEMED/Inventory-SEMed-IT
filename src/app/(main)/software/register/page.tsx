export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { SoftwareSubnav } from "@/components/layout/module-subnavs";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { SoftwareRegisterNxView, type RegisterListRow } from "@/components/software/software-register-nx-view";
import { deriveRegisterStatus } from "@/lib/utils/software-register-status";
import { SOFTWARE_REGISTER_DOC_META } from "@/lib/utils/software-register-doc-meta";
import { daysUntil, formatDate, todayISOInThailand } from "@/lib/utils";
import { getSignedUrls } from "@/lib/media";
import { getDepartments } from "@/lib/lookups";
import { loadSeatConsumers } from "@/lib/software/seat-usage";
import { viewGate } from "@/components/layout/require-view";

/** คอลัมน์ @db.Date เก็บเป็นเที่ยงคืน UTC ของวันนั้น — ตัดเอาส่วนวันที่ตรง ๆ ได้ (ไม่ใช่การหา "วันนี้") */
const dateISO = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export default async function SoftwareRegisterPage() {
  const denied = await viewGate("software:view");
  if (denied) return denied;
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
    // สูตรนับ seat อยู่ที่ lib/software/seat-usage.ts แหล่งเดียว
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

  // สถานะและวันคงเหลือคิดฝั่ง server ตามเวลาไทย แล้วส่งลง client (ห้ามใช้เวลาของเบราว์เซอร์ตอน render)
  const rows: RegisterListRow[] = entries.map((e) => ({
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
    expiryISO: dateISO(e.expiryDate),
    expiryLabel: e.expiryDate ? formatDate(e.expiryDate) : null,
    daysToExpiry: e.isPerpetual ? null : daysUntil(e.expiryDate, now),
    derived: deriveRegisterStatus({ status: e.status, expiryDate: e.expiryDate, isPerpetual: e.isPerpetual, renewalRequested: e.renewalRequested }, now),
  }));

  return (
    <PageShell subnav={<SoftwareSubnav />} title="ทะเบียนซอฟต์แวร์ ISO 9001" subtitle={`ทั้งหมด ${rows.length} รายการ (${SOFTWARE_REGISTER_DOC_META.formCode})`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <SoftwareRegisterNxView
            rows={rows}
            departments={departments}
            licenses={licenseOptions}
            licenseTypes={licenseTypes}
            doc={{ formCode: SOFTWARE_REGISTER_DOC_META.formCode, revision: SOFTWARE_REGISTER_DOC_META.revision, effectiveLabel: formatDate(SOFTWARE_REGISTER_DOC_META.effectiveDate) }}
            todayISO={todayISOInThailand()}
          />
        </div>
      </div>
    </PageShell>
  );
}
