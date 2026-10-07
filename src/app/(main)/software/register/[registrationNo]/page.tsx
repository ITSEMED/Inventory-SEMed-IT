export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound } from "next/navigation";
import { ScrollText, KeyRound } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getSignedUrl, getSignedUrls } from "@/lib/media";
import { PageShell } from "@/components/layout/page-shell";
import { BackLink } from "@/components/ui/back-link";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDate, formatDateTime } from "@/lib/utils";
import { RegisterFormDialog } from "../register-form-dialog";
import type { RegisterRow } from "../register-types";
import { deriveRegisterStatus, daysToRegisterExpiry } from "@/lib/utils/software-register-status";
import { RegisterStatusBadge } from "../register-status-badge";
import { RegisterDetailHeader } from "../register-detail-header";
import { RegisterQr } from "../register-qr";
import { RegisterSinglePrintButton } from "../register-single-print";
import { RegisterAttachmentsPanel } from "../register-attachments-panel";
import { getDepartments } from "@/lib/lookups";
import { loadSeatConsumers } from "@/lib/software/seat-usage";

/** action นี้เขียนแค่ create/update เท่านั้น (ยกเลิก/เปิดใช้งานอีกครั้งก็ log เป็น update พร้อม summary
    บอกเหตุผลเอง) — ไม่มี delete/view เหมือนหน้าใบซ่อม จึงไม่ต้องมี label ให้ */
const AUDIT_ACTION_LABEL: Record<string, string> = { create: "เพิ่มทะเบียน", update: "แก้ไข" };

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  if (value == null || value === "") return null;
  return (
    <div>
      <dt className="text-2xs uppercase tracking-wider text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm text-foreground">{value}</dd>
    </div>
  );
}

export default async function SoftwareRegisterEntryPage({ params }: { params: Promise<{ registrationNo: string }> }) {
  const { registrationNo } = await params;

  // สูตรนับ seat อยู่ที่ lib/software/seat-usage.ts แหล่งเดียว — เดิมนับจาก LicenseInstallation.length
  // (ตารางที่ไม่เคยมีที่เขียนเลย ถูกถอดทิ้งแล้ว) ได้ 0 เสมอ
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

  const onUsage = [entry.onPc && "PC", entry.onCloud && "Cloud", entry.onServer && "Server"].filter(Boolean).join(" · ") || "—";

  const now = new Date();
  const derivedStatus = deriveRegisterStatus({ status: entry.status, expiryDate: entry.expiryDate, isPerpetual: entry.isPerpetual, renewalRequested: entry.renewalRequested }, now);
  const daysToExpiry = entry.expiryDate ? daysToRegisterExpiry(entry.expiryDate, now) : null;

  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "");
  const detailUrl = siteUrl ? `${siteUrl}/software/register/${encodeURIComponent(entry.registrationNo)}` : null;

  return (
    <PageShell title={entry.name} subtitle={entry.registrationNo}>
      {/* flex-wrap + gap ทั้งสองชั้น — ปุ่มทุกตัวเป็น whitespace-nowrap จึงหดไม่ได้เลย ถ้าไม่ให้ขึ้น
          บรรทัดใหม่ แถวจะยื่นเกินคอลัมน์แล้วโดน overflow-x-hidden ของ (main)/layout ตัดหายเงียบ ๆ
          ปุ่ม "แก้ไขรายการ" จึงกดไม่ได้เลยบนมือถือ (ผู้ใช้แจ้ง 2569-08-30) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <BackLink href="/software/register" label="กลับทะเบียนซอฟต์แวร์" />
        <div className="flex flex-wrap items-center gap-2">
          <RegisterSinglePrintButton row={row} />
          <RegisterFormDialog departments={departments} licenses={licenseOptions} licenseTypes={licenseTypes} init={row} trigger="edit" triggerContent="แก้ไขรายการ" />
        </div>
      </div>

      <RegisterDetailHeader name={entry.name} registrationNo={entry.registrationNo} logoUrl={logoUrl} status={derivedStatus} type={entry.type} category={entry.category} />

      {/* สองคอลัมน์ตาม design handoff (3b): ซ้าย = ข้อมูลทะเบียน/License/หมายเหตุ/ประวัติ, ขวา = countdown+แผนก
          (ไม่ทำ renewal timeline/แนบไฟล์ตามต้นแบบ — ไม่มีข้อมูลรองรับในระบบ ยุบเป็น 1 คอลัมน์ต่ำกว่า lg) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4 overflow-hidden">
          {entry.status === "cancelled" && (
            <Card className="border-destructive/30 bg-destructive/5 p-4">
              <h2 className="mb-2 font-manrope text-sm font-semibold text-destructive">ยกเลิกใช้งาน</h2>
              <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-xs sm:grid-cols-2">
                <Fact label="วันที่ยกเลิก" value={formatDate(entry.cancelledAt)} />
                <Fact label="เหตุผล" value={entry.cancelledReason} />
              </dl>
            </Card>
          )}

          <Card className="p-4">
            <h2 className="mb-3 font-manrope text-sm font-semibold text-foreground">ข้อมูลทะเบียน</h2>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
              <Fact label="รายละเอียดการใช้งาน" value={entry.description} />
              <Fact label="ประเภทสิทธิ์การใช้งาน" value={entry.licenseType} />
              <Fact
                label="วันที่ติดตั้ง"
                value={entry.installedDate ? `${formatDate(entry.installedDate)}${entry.installedDateApprox ? " (ทราบเฉพาะปี)" : ""}` : null}
              />
              <Fact label="วันหมดอายุ" value={entry.isPerpetual ? "ตลอดชีพ" : entry.expiryDate ? formatDate(entry.expiryDate) : null} />
              <Fact label="ราคาค่าบริการ" value={entry.priceNote} />
              <Fact label="ใช้งานบน" value={onUsage} />
            </dl>
          </Card>

          {entry.softwareLicense && (
            <Card className="p-4">
              <h2 className="mb-3 flex items-center gap-1.5 font-manrope text-sm font-semibold text-foreground">
                <KeyRound className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> License ที่ผูกไว้
              </h2>
              <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
                <Fact
                  label="ชื่อ License"
                  value={<Link href={`/software/${entry.softwareLicense.id}`} className="text-primary hover:underline">{entry.softwareLicense.softwareName ?? "-"}</Link>}
                />
                <Fact label="Seats" value={entry.softwareLicense.totalSeats ?? "—"} />
                <Fact label="ลงจริง" value={`${consumersFor(entry.softwareLicense.id, entry.softwareLicense.seatSource).length} เครื่อง`} />
                <Fact label="หมดอายุ" value={formatDate(entry.softwareLicense.expiryDate)} />
              </dl>
            </Card>
          )}

          {entry.notes && (
            <Card className="p-4">
              <h2 className="mb-2 font-manrope text-sm font-semibold text-foreground">หมายเหตุ</h2>
              <p className="whitespace-pre-wrap text-sm text-foreground">{entry.notes}</p>
            </Card>
          )}

          <RegisterAttachmentsPanel
            entryId={entry.id}
            attachments={entry.attachments.map((a) => ({ id: a.id, fileName: a.fileName, contentType: a.contentType, url: attachmentUrls[a.filePath] ?? null }))}
          />

          <Card className="p-4">
            <h2 className="mb-3 flex items-center gap-1.5 font-manrope text-sm font-semibold text-foreground">
              <ScrollText className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> ประวัติการเปลี่ยนแปลง
            </h2>
            {auditLog.length === 0 ? (
              <p className="text-xs text-muted-foreground">ยังไม่มีประวัติการเปลี่ยนแปลง</p>
            ) : (
              <ol className="space-y-2">
                {auditLog.map((l) => (
                  <li key={l.id} className="rounded-lg border border-border px-3 py-2 text-xs">
                    <p className="text-foreground">{AUDIT_ACTION_LABEL[l.action] ?? l.action} — {l.summary ?? "-"}</p>
                    <p className="mt-0.5 text-2xs text-muted-foreground">{l.byEmail ?? "ระบบ"} · {formatDateTime(l.createdAt)}</p>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>

        <div className="space-y-4 lg:rounded-xl lg:bg-muted/20 lg:p-4">
          {(derivedStatus === "nearExpiry" || derivedStatus === "pendingRenewal" || derivedStatus === "expired") && daysToExpiry !== null && (
            <Card className={
              derivedStatus === "expired"
                ? "border-destructive/30 bg-destructive/5 p-4"
                : derivedStatus === "pendingRenewal"
                  ? "border-violet/30 bg-violet/5 p-4"
                  : "border-warm/30 bg-warm/5 p-4"
            }>
              <RegisterStatusBadge status={derivedStatus} />
              <p className="kpi-value mt-2 font-manrope text-foreground">
                {daysToExpiry >= 0 ? `เหลือ ${daysToExpiry} วัน` : `เกินกำหนด ${Math.abs(daysToExpiry)} วัน`}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">ครบกำหนด {formatDate(entry.expiryDate)}</p>
            </Card>
          )}

          {entry.departments.length > 0 && (
            <Card className="p-4">
              <h2 className="mb-3 font-manrope text-sm font-semibold text-foreground">แผนกที่ใช้งาน</h2>
              <div className="flex flex-wrap gap-1.5">
                {entry.departments.map((d) => (
                  <Badge key={d.department.id} variant="secondary">{d.department.name}</Badge>
                ))}
              </div>
            </Card>
          )}

          {detailUrl && <RegisterQr url={detailUrl} />}
        </div>
      </div>
    </PageShell>
  );
}
