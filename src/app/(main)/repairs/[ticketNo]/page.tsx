import { Breadcrumb } from "@/components/layout/breadcrumb";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Store, Receipt, ShieldCheck, Stethoscope, Wrench, User2, Hash, UserRound, Network, ScrollText } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { BackButton } from "@/components/assets/back-button";
import { getSignedUrls } from "@/lib/media";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { REPAIR_TYPE_LABEL, REPAIR_TYPE_BADGE_CLASS } from "@/lib/repair-type";
import { REPAIR_STATUS_META, FactGrid, Fact, LongTextCard, MetaFooter, type RepairTicketFull } from "@/components/repairs/repair-timeline";
import { RepairTracker } from "@/components/repairs/repair-tracker";
import { RepairActions } from "@/components/repairs/repair-actions";
import { RepairAttachmentsPanel } from "@/components/repairs/repair-attachments-panel";
import { RepairComments } from "@/components/repairs/repair-comments";
import { RepairPartsCard } from "@/components/repairs/repair-parts-card";
import { RepairDetailTabs } from "@/components/repairs/repair-detail-tabs";
import { RepairApproveButton } from "@/components/repairs/repair-approve-button";
import { getOperator, hasCap } from "@/lib/actions/_session";
import { getRepairApprovalThreshold, needsRepairApproval } from "@/lib/repair-approval";
import { getNameMap } from "@/lib/user-names.server";
import { resolveName } from "@/lib/user-names";

export const dynamic = "force-dynamic";

const COMPONENT_TH: Record<string, string> = {
  cpu: "CPU", ram: "RAM", storage: "Storage", gpu: "การ์ดจอ", motherboard: "เมนบอร์ด",
  psu: "Power Supply", case_chassis: "เคส", cooler: "ชุดระบายความร้อน", monitor: "จอมอนิเตอร์", other: "ชิ้นส่วน",
};

const AUDIT_ACTION_LABEL: Record<string, string> = { create: "เปิดใบงาน", update: "แก้ไข", delete: "ลบ", view: "เปิดดู" };

export default async function RepairTicketPage({ params }: { params: Promise<{ ticketNo: string }> }) {
  const { ticketNo } = await params;

  const ticket = await prisma.repairTicket.findUnique({
    where: { ticketNo },
    include: {
      asset: {
        select: {
          id: true, assetId: true, deviceName: true, brand: true, serialNo: true,
          category: { select: { code: true, nameTh: true } },
          assignedEmployee: { select: { fullName: true } },
          networkDetails: { select: { ipAddress: true } },
        },
      },
      vendor: { select: { name: true } },
      approver: { select: { fullName: true } },
      attachments: true,
      comments: { orderBy: { createdAt: "asc" } },
      stockTransactions: { include: { stockItem: { select: { name: true, unit: true } } }, orderBy: { createdAt: "desc" } },
      assetComponent: { select: { componentType: true, brand: true, model: true } },
    },
  });
  if (!ticket) notFound();

  const [signed, auditLog, employees, operator, canApprove, threshold, nameMap] = await Promise.all([
    getSignedUrls(ticket.attachments.map((a) => a.filePath)),
    prisma.auditLog.findMany({ where: { entity: "repair", entityRef: ticketNo }, orderBy: { createdAt: "desc" } }),
    prisma.employee.findMany({
      where: { isActive: true, department: { OR: [{ code: { startsWith: "10" } }, { code: { startsWith: "50" } }] } },
      select: { fullName: true },
      orderBy: { fullName: "asc" },
    }),
    getOperator(),
    hasCap("repair:approve"),
    getRepairApprovalThreshold(),
    getNameMap([ticket.createdByEmail]),
  ]);

  const full: RepairTicketFull = {
    id: ticket.id, ticketNo: ticket.ticketNo, type: ticket.type, status: ticket.status,
    assetId: ticket.asset.assetId, assetName: ticket.asset.deviceName ?? ticket.asset.brand ?? ticket.asset.category.nameTh,
    assignedUser: ticket.asset.assignedEmployee?.fullName ?? null,
    serialNo: ticket.asset.serialNo, ipAddress: ticket.asset.networkDetails?.ipAddress ?? null,
    vendorName: ticket.vendorName, symptom: ticket.symptom, resolution: ticket.resolution,
    cost: ticket.cost != null ? Number(ticket.cost) : null, claimRef: ticket.claimRef,
    sentDate: ticket.sentDate?.toISOString() ?? null, expectedReturn: ticket.expectedReturn?.toISOString() ?? null, returnedDate: ticket.returnedDate?.toISOString() ?? null,
    technicianName: ticket.technicianName, createdByEmail: ticket.createdByEmail,
    createdByName: resolveName(nameMap, ticket.createdByEmail), createdAt: ticket.createdAt.toISOString(),
    attachments: ticket.attachments.map((a) => ({ id: a.id, fileName: a.fileName, contentType: a.contentType, url: signed[a.filePath] ?? null })),
    componentLabel: ticket.assetComponent
      ? [COMPONENT_TH[ticket.assetComponent.componentType] ?? ticket.assetComponent.componentType, ticket.assetComponent.brand, ticket.assetComponent.model].filter(Boolean).join(" ")
      : null,
  };

  const cost = ticket.cost != null ? Number(ticket.cost) : null;
  const isOverThreshold = needsRepairApproval(cost, threshold);
  const needsApproval = isOverThreshold && !ticket.approvedAt;
  const receiverNames = Array.from(new Set(employees.map((e) => e.fullName))).sort();

  return (
    <PageShell title={`ใบซ่อม ${ticket.ticketNo}`} subtitle={full.assetName}>
        <div className="no-print"><Breadcrumb items={[{ label: "งานซ่อม / เคลม", href: "/repairs" }, { label: ticket.ticketNo }]} /></div>
        <BackButton fallback="/repairs" label="กลับหน้างานซ่อม" className="no-print" />

        {/* Header band */}
        <div className="relative overflow-hidden rounded-2xl border border-border bg-gradient-to-br from-primary/12 via-card to-card p-5">
          <div className="pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full bg-primary/10 blur-3xl" />
          <div className="relative flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-lg tracking-tight text-primary">{ticket.ticketNo}</span>
                <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-2xs font-semibold ${REPAIR_TYPE_BADGE_CLASS[ticket.type]}`}>
                  {REPAIR_TYPE_LABEL[ticket.type]}
                </span>
                <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-2xs font-semibold ${REPAIR_STATUS_META[ticket.status]?.cls ?? ""}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${REPAIR_STATUS_META[ticket.status]?.dot ?? "bg-muted"}`} />
                  {REPAIR_STATUS_META[ticket.status]?.label ?? ticket.status}
                </span>
                {needsApproval && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 text-2xs font-semibold text-amber-600 dark:text-amber-400">
                    เกินวงเงิน · รออนุมัติ
                  </span>
                )}
                {ticket.approvedAt && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-2xs font-semibold text-emerald-600 dark:text-emerald-400">
                    <ShieldCheck className="h-3 w-3" aria-hidden="true" /> อนุมัติแล้ว{ticket.approver ? ` · ${ticket.approver.fullName}` : ""}
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-sm text-foreground">
                <Link href={`/assets/item/${ticket.asset.assetId}`} className="font-mono text-primary/90 hover:underline">{ticket.asset.assetId}</Link>
                <span className="mx-1.5 text-muted-foreground">·</span>
                <span className="text-muted-foreground">{full.assetName}</span>
              </p>
              {(full.assignedUser || full.serialNo || full.ipAddress) && (
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  {full.assignedUser && <span className="inline-flex items-center gap-1"><UserRound className="h-3 w-3" aria-hidden="true" /> {full.assignedUser}</span>}
                  {full.serialNo && <span className="inline-flex items-center gap-1"><Hash className="h-3 w-3" aria-hidden="true" /> SN: <span className="font-mono text-foreground/80">{full.serialNo}</span></span>}
                  {full.ipAddress && <span className="inline-flex items-center gap-1"><Network className="h-3 w-3" aria-hidden="true" /> <span className="font-mono text-foreground/80">{full.ipAddress}</span></span>}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {needsApproval && canApprove && <RepairApproveButton id={ticket.id} approved={false} />}
              {ticket.approvedAt && canApprove && <RepairApproveButton id={ticket.id} approved={true} />}
              <RepairActions
                id={ticket.id} cost={cost} receiverNames={receiverNames}
                isComponentTicket={ticket.assetComponentId != null}
                assetId={ticket.asset.assetId} assetDbId={ticket.asset.id} categoryCode={ticket.asset.category.code}
              />
            </div>
          </div>
        </div>

        <RepairDetailTabs
          tabs={[
            {
              key: "detail", label: "รายละเอียด",
              content: (
                <div className="space-y-4">
                  <FactGrid>
                    <Fact Icon={Store} label="ร้าน/ศูนย์" value={ticket.vendorName ?? ticket.vendor?.name} />
                    <Fact Icon={Receipt} label="ค่าซ่อม" value={cost != null ? formatCurrency(cost) : "-"} emphasize />
                    <Fact Icon={ShieldCheck} label="เลขเคลม/RMA" value={ticket.claimRef} />
                    <Fact Icon={User2} label="ช่างซ่อม" value={ticket.technicianName} />
                  </FactGrid>
                  <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                    <LongTextCard Icon={Stethoscope} title="อาการที่แจ้ง" body={ticket.symptom} emptyText="ไม่ได้ระบุอาการ" accent="border-l-amber-500/60" />
                    <LongTextCard Icon={Wrench} title="ผลการซ่อม / สิ่งที่ทำ" body={ticket.resolution} emptyText="ยังไม่ได้บันทึกผลการซ่อม" accent="border-l-emerald-500/60" />
                  </div>
                  <RepairTracker ticket={full} />
                  <MetaFooter Icon={Hash} name={full.createdByName} email={ticket.createdByEmail} date={ticket.createdAt.toISOString()} />
                </div>
              ),
            },
            { key: "attachments", label: "ไฟล์แนบ", count: full.attachments.length, content: <RepairAttachmentsPanel ticketId={ticket.id} attachments={full.attachments} /> },
            {
              key: "parts", label: "อะไหล่ที่เบิก", count: ticket.stockTransactions.length,
              content: (
                <RepairPartsCard
                  mode="ticket"
                  ticketId={ticket.id}
                  issued={ticket.stockTransactions.map((t) => ({ id: t.id, stockItemName: t.stockItem.name, quantity: t.quantity, unit: t.stockItem.unit, note: t.note, createdAt: t.createdAt.toISOString() }))}
                />
              ),
            },
            {
              key: "comments", label: "ความคิดเห็น", count: ticket.comments.length,
              content: (
                <RepairComments
                  target={{ repairTicketId: ticket.id }}
                  currentEmail={operator.email}
                  comments={ticket.comments.map((c) => ({ id: c.id, body: c.body, authorEmail: c.authorEmail, createdAt: c.createdAt.toISOString(), internal: c.internal }))}
                />
              ),
            },
            {
              key: "history", label: "ประวัติ", count: auditLog.length,
              content: auditLog.length === 0 ? (
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><ScrollText className="h-3.5 w-3.5" aria-hidden="true" /> ยังไม่มีประวัติการเปลี่ยนแปลง</p>
              ) : (
                <ol className="space-y-2">
                  {auditLog.map((l) => (
                    <li key={l.id} className="rounded-lg border border-border px-3 py-2 text-xs">
                      <p className="text-foreground">{AUDIT_ACTION_LABEL[l.action] ?? l.action} — {l.summary ?? "-"}</p>
                      <p className="mt-0.5 text-2xs text-muted-foreground">{l.byEmail ?? "ระบบ"} · {formatDateTime(l.createdAt)}</p>
                    </li>
                  ))}
                </ol>
              ),
            },
          ]}
        />
    </PageShell>
  );
}
