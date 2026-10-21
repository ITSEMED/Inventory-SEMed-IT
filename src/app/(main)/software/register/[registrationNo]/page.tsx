export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSignedUrl, getSignedUrls } from "@/lib/media";
import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { daysUntil, formatDate, formatDateTime } from "@/lib/utils";
import { deriveRegisterStatus } from "@/lib/utils/software-register-status";
import { getDepartments } from "@/lib/lookups";
import { loadSeatConsumers } from "@/lib/software/seat-usage";
import { SoftwareRegisterDetailNxView, type RegisterDetail } from "@/components/software/software-register-detail-nx-view";
import type { RegisterRow } from "../register-types";
import { viewGate } from "@/components/layout/require-view";

/** action นี้เขียนแค่ create/update เท่านั้น (ยกเลิก/เปิดใช้งานอีกครั้งก็ log เป็น update พร้อม summary
    บอกเหตุผลเอง) — ไม่มี delete/view เหมือนหน้าใบซ่อม จึงไม่ต้องมี label ให้ */
const AUDIT_ACTION_LABEL: Record<string, string> = { create: "เพิ่มทะเบียน", update: "แก้ไข" };

export default async function SoftwareRegisterEntryPage({ params }: { params: Promise<{ registrationNo: string }> }) {
  const denied = await viewGate("software:view");
  if (denied) return denied;
  const { registrationNo } = await params;

  // สูตรนับ seat อยู่ที่ lib/software/seat-usage.ts แหล่งเดียว
  const [entry, departments, licenses, distinctLicenseTypes, consumersFor] = await Promise.all([
    prisma.softwareRegisterEntry.findUnique({
      where: { registrationNo },
      include: {
        departments: { include: { department: { select: { id: true, name: true } } } },
        softwareLicense: { select: { id: true, softwareName: true, totalSeats: true, expiryDate: true, seatSource: true } },
        attachments: { orderBy: { createdAt: "desc" } },
      },
    }),
    getDepartments(),
    prisma.softwareLicense.findMany({
      where: { deletedAt: null },
      select: { id: true, softwareName: true, totalSeats: true, expiryDate: true, seatSource: true },
      orderBy: { softwareName: "asc" },
    }),
    prisma.softwareRegisterEntry.findMany({ distinct: ["licenseType"], select: { licenseType: true } }),
    loadSeatConsumers(),
  ]);
  if (!entry) notFound();

  const licenseTypes = Array.from(new Set(distinctLicenseTypes.map((e) => e.licenseType).filter((v): v is string => !!v))).sort();

  // logoUrl กับ auditLog ไม่ขึ้นต่อกันเลย (auditLog ใช้แค่ registrationNo จาก params) — ยิงคู่ขนานแทน
  const [logoUrl, auditLog, attachmentUrls] = await Promise.all([
    entry.logoUrl ? getSignedUrl(entry.logoUrl) : Promise.resolve(null),
    prisma.auditLog.findMany({
      where: { entity: "software_register_entry", entityRef: registrationNo },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: { id: true, action: true, summary: true, byEmail: true, createdAt: true },
    }),
    getSignedUrls(entry.attachments.map((a) => a.filePath)),
  ]);

  const licenseOptions = licenses.map((l) => ({
    id: l.id,
    softwareName: l.softwareName,
    totalSeats: l.totalSeats,
    expiryDate: l.expiryDate ? l.expiryDate.toISOString() : null,
    installedCount: consumersFor(l.id, l.seatSource).length,
  }));

  const row: RegisterRow = {
    id: entry.id,
    registrationNo: entry.registrationNo,
    type: entry.type,
    category: entry.category,
    name: entry.name,
    description: entry.description,
    licenseType: entry.licenseType,
    installedDate: entry.installedDate ? entry.installedDate.toISOString() : null,
    installedDateApprox: entry.installedDateApprox,
    expiryDate: entry.expiryDate ? entry.expiryDate.toISOString() : null,
    isPerpetual: entry.isPerpetual,
    priceNote: entry.priceNote,
    onPc: entry.onPc,
    onCloud: entry.onCloud,
    onServer: entry.onServer,
    status: entry.status,
    cancelledAt: entry.cancelledAt ? entry.cancelledAt.toISOString() : null,
    cancelledReason: entry.cancelledReason,
    notes: entry.notes,
    renewalRequested: entry.renewalRequested,
    logoUrl,
    attachmentCount: entry.attachments.length,
    softwareLicenseId: entry.softwareLicenseId,
    softwareLicenseName: entry.softwareLicense?.softwareName ?? null,
    departmentIds: entry.departments.map((d) => d.department.id),
    departmentNames: entry.departments.map((d) => d.department.name),
  };

  // สถานะ วันคงเหลือ และสัดส่วนอายุสิทธิ์ คิดฝั่ง server ตามเวลาไทย แล้วส่งลง client
  const now = new Date();
  const daysToExpiry = entry.isPerpetual ? null : daysUntil(entry.expiryDate, now);
  // คอลัมน์ @db.Date ทั้งคู่เป็นเที่ยงคืน UTC — ช่วงอายุสิทธิ์นับเป็นวันได้ตรง ๆ
  const termDays = entry.installedDate && entry.expiryDate ? Math.round((entry.expiryDate.getTime() - entry.installedDate.getTime()) / 86_400_000) : null;
  const elapsedPct = termDays != null && termDays > 0 && daysToExpiry != null
    ? Math.max(0, Math.min(100, ((termDays - daysToExpiry) / termDays) * 100))
    : null;

  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "");

  const detail: RegisterDetail = {
    row,
    derived: deriveRegisterStatus({ status: entry.status, expiryDate: entry.expiryDate, isPerpetual: entry.isPerpetual, renewalRequested: entry.renewalRequested }, now),
    daysToExpiry,
    elapsedPct,
    installedLabel: entry.installedDate ? `${formatDate(entry.installedDate)}${entry.installedDateApprox ? " (ทราบเฉพาะปี)" : ""}` : null,
    expiryLabel: entry.expiryDate ? formatDate(entry.expiryDate) : null,
    cancelledLabel: entry.cancelledAt ? formatDate(entry.cancelledAt) : null,
    attachments: entry.attachments.map((a) => ({ id: a.id, fileName: a.fileName, contentType: a.contentType, url: attachmentUrls[a.filePath] ?? null })),
    license: entry.softwareLicense ? {
      id: entry.softwareLicense.id,
      name: entry.softwareLicense.softwareName ?? `#${entry.softwareLicense.id}`,
      used: consumersFor(entry.softwareLicense.id, entry.softwareLicense.seatSource).length,
      total: entry.softwareLicense.totalSeats,
      expiryLabel: entry.softwareLicense.expiryDate ? formatDate(entry.softwareLicense.expiryDate) : null,
    } : null,
    logs: auditLog.map((l) => ({
      id: l.id,
      actionLabel: AUDIT_ACTION_LABEL[l.action] ?? l.action,
      summary: l.summary ?? "-",
      meta: `${l.byEmail ?? "ระบบ"} · ${formatDateTime(l.createdAt)}`,
    })),
    detailUrl: siteUrl ? `${siteUrl}/software/register/${encodeURIComponent(entry.registrationNo)}` : null,
  };

  return (
    <PageShell title={entry.name} subtitle={entry.registrationNo}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <SoftwareRegisterDetailNxView detail={detail} departments={departments} licenses={licenseOptions} licenseTypes={licenseTypes} />
        </div>
      </div>
    </PageShell>
  );
}
