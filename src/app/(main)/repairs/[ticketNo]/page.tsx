import { Breadcrumb } from "@/components/layout/breadcrumb";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Store, Receipt, ShieldCheck, Stethoscope, Wrench, User2, Hash, UserRound, Network, ScrollText, Cpu, Inbox, Phone, Trash2, Printer } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { BackButton } from "@/components/assets/back-button";
import { getSignedUrls } from "@/lib/media";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";
import { CopyTrackLinkButton } from "@/components/loans/copy-track-link-button";
import { REPAIR_TYPE_LABEL, REPAIR_TYPE_BADGE_CLASS } from "@/lib/repair-type";
import { REPAIR_OUTCOME_META } from "@/lib/repair-outcome";
import { CLAIM_OUTCOME_LABEL } from "@/lib/claim-outcome";
import { WIPE_METHOD_LABEL } from "@/lib/wipe-method";
import { isOpenRepairStatus } from "@/lib/repair-status";
import { REPAIR_STATUS_META, FactGrid, Fact, LongTextCard, type RepairTicketFull } from "@/components/repairs/repair-timeline";
import { WAITING_PARTS_LONG_DAYS } from "@/lib/alerts";
import { RepairTracker } from "@/components/repairs/repair-tracker";
import { RcaEntry } from "@/components/rca/rca-entry";
import { RepairActions } from "@/components/repairs/repair-actions";
import { RepairAttachmentsPanel } from "@/components/repairs/repair-attachments-panel";
import { RepairComments } from "@/components/repairs/repair-comments";
import { RepairPartsCard } from "@/components/repairs/repair-parts-card";
import { RepairDetailTabs } from "@/components/repairs/repair-detail-tabs";
import { RepairApproveButton } from "@/components/repairs/repair-approve-button";
import { RepairEditDialog } from "@/components/repairs/repair-edit-dialog";
import { PrintComponentLabelButton } from "@/components/repairs/print-component-label-button";
import { getOperator, hasCap } from "@/lib/actions/_session";
import { getRepairApprovalThreshold, needsRepairApproval } from "@/lib/repair-approval";
import { getNameMap } from "@/lib/user-names.server";
import { resolveName } from "@/lib/user-names";
import { humanizeRepairAuditSummary, auditActorName } from "@/lib/repair-audit-summary";
import { getAssetRepairHistoryRows } from "@/lib/queries/asset-repair-cost";
import { buildAssetRepairTrend } from "@/lib/asset-repair-trend";
import { AssetRepairHistoryTab } from "@/components/repairs/asset-repair-history-tab";
import { COMPONENT_TYPE_LABEL } from "@/lib/asset-component-spec";

export const dynamic = "force-dynamic";

const COMPONENT_TH = COMPONENT_TYPE_LABEL;

const AUDIT_ACTION_LABEL: Record<string, string> = { create: "เปิดใบงาน", update: "แก้ไข", delete: "ลบ", view: "เปิดดู" };

/** ช่องหนึ่งของบันทึกการดำเนินการ — ไม่มีเวลาก็ไม่ต้องแสดง ไม่เดาจาก createdAt */
function TicketFact({ label, when, by, note, dateOnly }: {
  label: string; when: Date | null; by: string | null; note: string | null;
  /** ฟิลด์ @db.Date (ส่ง/คาดคืน/รับคืน) เก็บเที่ยงคืน UTC — แสดงเวลาด้วยจะอ่านเพี้ยน */
  dateOnly?: boolean;
}) {
  if (!when && !note && !by) return null;
  return (
    <div>
      <dt className="text-2xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-foreground">
        <span className="tabular-nums">{when ? (dateOnly ? formatDate(when) : formatDateTime(when)) : "ยังไม่บันทึก"}</span>
        {by && <span className="text-muted-foreground"> · {by}</span>}
        {note && <span className="block text-2xs text-muted-foreground">{note}</span>}
      </dd>
    </div>
  );
}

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
      // ผู้ติดต่อของร้าน (VendorContact — Vendor.contact/phone เดิม deprecated แล้ว) ดึงมาด้วย
      // เพื่อให้โทรตามของจากหน้านี้ได้เลย ไม่ต้องเปิด /vendors/[vendorId] อีกแท็บ
      vendor: { select: { name: true, contacts: { orderBy: [{ isPrimary: "desc" }, { id: "asc" }], take: 1, select: { name: true, phone: true } } } },
      approver: { select: { fullName: true } },
      attachments: true,
      comments: { orderBy: { createdAt: "asc" } },
      stockTransactions: { include: { stockItem: { select: { name: true, unit: true } } }, orderBy: { createdAt: "desc" } },
      assetComponent: { select: { componentType: true, brand: true, model: true, serialNo: true, status: true } },
      // คำร้องต้นทาง — เดิมไม่ได้ query เลย จากใบซ่อมจึงกลับไปหาผู้แจ้ง/เบอร์/แผนกไม่ได้ (ทางเดียว)
      sourceRequest: {
        select: {
          id: true, requestNo: true, trackToken: true, location: true, priority: true,
          reporterName: true, reporterSurname: true, reporterPhone: true,
          department: { select: { name: true } },
        },
      },
      handedOverByEmployee: { select: { fullName: true } },
      handedOverDepartment: { select: { name: true } },
    },
  });
  // ใบที่ถูก soft-delete ต้องเปิดไม่ได้ (เหมือน maintenance/procurement) — เดิมยังเปิดดูได้ด้วย URL
  if (!ticket || ticket.deletedAt) notFound();

  const [signed, auditLog, employees, operator, canApprove, canEdit, threshold, nameMap, departments, repairHistoryRows] = await Promise.all([
    // ลายเซ็นผู้รับคืนอยู่ใน bucket เดียวกับไฟล์แนบ — เซ็นครั้งเดียวพร้อมกันไม่ต้องยิงเพิ่ม
    getSignedUrls([...ticket.attachments.map((a) => a.filePath), ...(ticket.signaturePath ? [ticket.signaturePath] : [])]),
    prisma.auditLog.findMany({ where: { entity: "repair", entityRef: ticketNo }, orderBy: { createdAt: "desc" } }),
    prisma.employee.findMany({
      where: { isActive: true, department: { OR: [{ code: { startsWith: "10" } }, { code: { startsWith: "50" } }] } },
      select: { fullName: true },
      orderBy: { fullName: "asc" },
    }),
    getOperator(),
    hasCap("repair:approve"),
    hasCap("repair:update"),
    getRepairApprovalThreshold(),
    getNameMap([ticket.createdByEmail]),
    // ให้เลือก "แผนก" เฉยๆ ตอนรับคืนจากซ่อมได้ — ของกลางที่ไม่สังกัดใครสักคน (เช่น ปริ้นเตอร์ใช้ร่วมกัน)
    prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    // ประวัติซ่อม/บำรุงของเครื่องนี้ (รวมใบนี้เอง) — ป้อนแท็บ "ประวัติเครื่องนี้" ด้านล่าง
    // where-clause เดียวกับที่หน้าอุปกรณ์ใช้ (asset-repair-cost.ts) กันตัวเลขไม่ตรงกัน
    getAssetRepairHistoryRows(ticket.asset.id),
  ]);

  const full: RepairTicketFull = {
    id: ticket.id, ticketNo: ticket.ticketNo, type: ticket.type, status: ticket.status,
    assetId: ticket.asset.assetId, assetName: ticket.asset.deviceName ?? ticket.asset.brand ?? ticket.asset.category.nameTh,
    assignedUser: ticket.asset.assignedEmployee?.fullName ?? null,
    serialNo: ticket.asset.serialNo, ipAddress: ticket.asset.networkDetails?.ipAddress ?? null,
    vendorName: ticket.vendorName, symptom: ticket.symptom, resolution: ticket.resolution,
    cost: ticket.cost != null ? Number(ticket.cost) : null,
    estimatedCost: ticket.estimatedCost != null ? Number(ticket.estimatedCost) : null,
    claimRef: ticket.claimRef,
    sentDate: ticket.sentDate?.toISOString() ?? null, expectedReturn: ticket.expectedReturn?.toISOString() ?? null, returnedDate: ticket.returnedDate?.toISOString() ?? null,
    technicianName: ticket.technicianName, createdByEmail: ticket.createdByEmail,
    createdByName: resolveName(nameMap, ticket.createdByEmail), createdAt: ticket.createdAt.toISOString(),
    attachments: ticket.attachments.map((a) => ({ id: a.id, fileName: a.fileName, contentType: a.contentType, url: signed[a.filePath] ?? null })),
    componentLabel: ticket.assetComponent
      ? [COMPONENT_TH[ticket.assetComponent.componentType] ?? ticket.assetComponent.componentType, ticket.assetComponent.brand, ticket.assetComponent.model].filter(Boolean).join(" ")
      : null,
  };

  const signatureUrl = ticket.signaturePath ? signed[ticket.signaturePath] ?? null : null;
  // technicianSignature (base64 PNG ฝังตรงคอลัมน์) คือของเก่าก่อนย้ายมาเก็บเป็นไฟล์ที่ signaturePath
  // — ใบเก่าที่เซ็นไว้ตั้งแต่ตอนนั้นมีแต่ค่านี้เท่านั้น ไม่มี signaturePath เลย แสดงเป็น fallback
  // ค่าที่เก็บไว้เดิมมี "data:image/png;base64," นำหน้าอยู่แล้ว (ดู prisma/backfill-signatures.ts)
  // ต่อ prefix ซ้ำเฉพาะกรณีเป็น base64 ดิบล้วน ๆ (เผื่อแถวที่กรอกมาคนละทาง)
  const legacySignatureDataUrl = !signatureUrl && ticket.technicianSignature
    ? (ticket.technicianSignature.startsWith("data:") ? ticket.technicianSignature : `data:image/png;base64,${ticket.technicianSignature}`)
    : null;
  const cost = ticket.cost != null ? Number(ticket.cost) : null;
  const estimatedCost = ticket.estimatedCost != null ? Number(ticket.estimatedCost) : null;
  // วงเงินอนุมัติเช็คจากค่าประมาณการระหว่างใบยังเปิดอยู่ (ค่าจริงยังไม่รู้) พอปิดแล้วอิงค่าจริง — เดิมยึด
  // cost อย่างเดียวเป็นค่าเดียวใช้ซ้ำสองช่วงเวลา ตอนนี้แยกเป็น 2 ฟิลด์แล้ว (ดู CONTEXT.md "Estimated Cost vs Actual Cost")
  const isOverThreshold = needsRepairApproval(ticket.status === "returned" ? cost : estimatedCost, threshold);
  const partsTotal = ticket.stockTransactions.reduce((sum, t) => sum + (t.unitPrice != null ? Number(t.unitPrice) : 0) * t.quantity, 0);
  const needsApproval = isOverThreshold && !ticket.approvedAt;
  const receiverNames = Array.from(new Set(employees.map((e) => e.fullName))).sort();
  // ชื่อผู้ทำรายการในแท็บ "ประวัติ" — query ได้หลังรู้ว่ามี log อะไรบ้าง
  const auditNameMap = await getNameMap(auditLog.map((l) => l.byEmail));
  const commentNameMap = await getNameMap(ticket.comments.map((c) => c.authorEmail));
  const repairTrendPoints = buildAssetRepairTrend(repairHistoryRows, Date.now());
  // ส่วนต่างค่าใช้จ่ายจริงเทียบประมาณการ — แสดงเฉพาะตอนปิดงานแล้วและมีทั้งสองค่า
  // L3: อายุงานที่ค้าง — ใบไม่ได้เก็บเวลาที่เข้าสถานะ "รออะไหล่" จึงนับจากวันเปิดใบ (บอกตามจริงว่านับจากเปิดใบ)
  // เกณฑ์เตือน = WAITING_PARTS_LONG_DAYS ตัวเดียวกับหมวดแจ้งเตือน "รออะไหล่เกิน N วัน" ไม่คำนวณเลขซ้ำ
  const openDays = Math.max(0, Math.floor((Date.now() - ticket.createdAt.getTime()) / 86400000));
  const isOpenNow = isOpenRepairStatus(ticket.status);
  const ageWarn = isOpenNow && ticket.status === "waiting_parts" && openDays >= WAITING_PARTS_LONG_DAYS;
  const expectedText = ticket.expectedReturn ? ` · คาดว่าจะได้คืน ${formatDate(ticket.expectedReturn)}` : "";
  const ageLine = isOpenNow
    ? `${ticket.status === "waiting_parts" ? "ติดรออะไหล่ · " : ""}เปิดใบมาแล้ว ${openDays} วัน${expectedText}${ageWarn ? ` (เกิน ${WAITING_PARTS_LONG_DAYS} วัน — ควรตามของ)` : ""}`
    : ticket.returnedDate
      ? `ใช้เวลารวม ${Math.max(0, Math.round((ticket.returnedDate.getTime() - ticket.createdAt.getTime()) / 86400000))} วัน (เปิดใบ → รับคืน)`
      : null;
  const costDelta = cost != null && estimatedCost != null ? cost - estimatedCost : null;

  return (
    <PageShell title={`ใบซ่อม ${ticket.ticketNo}`} subtitle={full.assetName}>
        <div className="no-print"><Breadcrumb items={[{ label: "งานซ่อม / เคลม", href: "/repairs" }, { label: ticket.ticketNo }]} /></div>
        <BackButton fallback="/repairs" label="กลับหน้างานซ่อม" className="no-print" />
        <RcaEntry
          className="no-print flex flex-wrap items-center gap-2 text-xs"
          where={{ repairTicketId: ticket.id }}
          prefill={{ title: `${full.assetId} ${(ticket.symptom ?? "").slice(0, 80)}`.trim(), problem: ticket.symptom ?? undefined, assetId: ticket.asset.id, assetLabel: `${full.assetId} · ${full.assetName}`, repairTicketId: ticket.id }}
        />

        <div className="print-root space-y-4">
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
                {ticket.outcome && (
                  <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-2xs font-semibold ${REPAIR_OUTCOME_META[ticket.outcome].cls}`}>
                    {REPAIR_OUTCOME_META[ticket.outcome].label}
                  </span>
                )}
                {needsApproval && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-warm/30 bg-warm/15 px-2 py-0.5 text-2xs font-semibold text-warm">
                    เกินวงเงิน · รออนุมัติ
                  </span>
                )}
                {ticket.approvedAt && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/15 px-2 py-0.5 text-2xs font-semibold text-primary">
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
              {(() => {
                const handedOverName = ticket.handedOverByEmployee?.fullName || ticket.handedOverByName;
                const handedOverDept = ticket.handedOverDepartment?.name;
                if (!handedOverName && !handedOverDept) return null;
                return (
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    ผู้ส่งซ่อม: {handedOverName ?? "-"}{handedOverDept ? ` · ${handedOverDept}` : ""}
                  </p>
                );
              })()}
            </div>
            <div className="no-print flex flex-wrap items-center gap-1.5">
              {needsApproval && canApprove && <RepairApproveButton id={ticket.id} approved={false} />}
              {ticket.approvedAt && canApprove && <RepairApproveButton id={ticket.id} approved={true} />}
              {ticket.assetComponentId != null && (
                <PrintComponentLabelButton
                  ticketNo={ticket.ticketNo}
                  assetIdStr={ticket.asset.assetId}
                  componentTypeLabel={ticket.assetComponent ? (COMPONENT_TH[ticket.assetComponent.componentType] ?? ticket.assetComponent.componentType) : "ชิ้นส่วน"}
                  sentDateLabel={formatDate(ticket.sentDate ?? ticket.createdAt)}
                  label="พิมพ์ป้ายชิ้นส่วนซ้ำ"
                />
              )}
              {/* ทางพิมพ์ใบซ่อมมีทางเดียว = ฟอร์ม react-pdf ที่ /print — เดิมมีปุ่ม window.print() ของหน้าจอ
                  คู่กันอยู่ด้วย ซึ่งพิมพ์ทุกแท็บ+ช่องกรอก+ปุ่มลงกระดาษ 3 หน้าและไม่มีหัวกระดาษ/ช่องเซ็น
                  (หน้านี้เป็นหน้าเดียวในแอปที่เคยมีปุ่มแบบนั้น เอกสารอื่นทุกใบมีแต่ฟอร์ม) — ตัดออก 2569-09-18 */}
              <Link href={`/repairs/${ticket.ticketNo}/print`} className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-foreground/[0.04]">
                <Printer className="h-3.5 w-3.5" aria-hidden="true" /> พิมพ์ใบซ่อม
              </Link>
              {canEdit && (
                <RepairEditDialog init={{
                  id: ticket.id,
                  type: ticket.type,
                  vendorName: ticket.vendorName,
                  technicianName: ticket.technicianName,
                  symptom: ticket.symptom,
                  resolution: ticket.resolution,
                  estimatedCost,
                  cost,
                  claimRef: ticket.claimRef,
                  claimOutcome: ticket.claimOutcome,
                  outcome: ticket.outcome,
                  replacementSerial: ticket.replacementSerial,
                  expectedReturn: ticket.expectedReturn ? ticket.expectedReturn.toISOString().slice(0, 10) : null,
                  status: ticket.status,
                  assetDbId: ticket.asset.id,
                  isComputerAsset: ticket.asset.category.code === "01",
                  assetComponentId: ticket.assetComponentId,
                }} />
              )}
              {/* เดิมไม่มีเงื่อนไขนี้ — ปุ่ม "รับคืน"/"ยกเลิกใบงาน" โผล่ค้างแม้ใบซ่อมปิดไปแล้ว (ต่างจากหน้ารายการ/หน้าเครื่อง
                  ที่กรองเฉพาะใบที่ยังเปิดอยู่ก่อนส่งเข้ามาให้ RepairActions render) */}
              {isOpenRepairStatus(ticket.status) && (
                <RepairActions
                  id={ticket.id} estimatedCost={estimatedCost} partsTotal={partsTotal} status={ticket.status === "returned" || ticket.status === "cancelled" ? undefined : ticket.status}
                  receiverNames={receiverNames} departments={departments}
                  isComponentTicket={ticket.assetComponentId != null}
                  componentLabel={full.componentLabel}
                  componentSerialNo={ticket.assetComponent?.serialNo ?? null}
                  componentType={ticket.assetComponent?.componentType ?? null}
                  componentAlreadyOut={ticket.assetComponent != null && ticket.assetComponent.status !== "active"}
                  operatorEmail={operator.email}
                  repairType={ticket.type} initialClaimOutcome={ticket.claimOutcome}
                  assetId={ticket.asset.assetId} assetDbId={ticket.asset.id} categoryCode={ticket.asset.category.code}
                />
              )}
            </div>
            {/* ใบทั้งเครื่องของคอมพิวเตอร์ที่ยังไม่ผูกกับชิ้นส่วนไหน — บอกไว้ตรงนี้เลยว่าผูกย้อนหลังได้ที่ปุ่ม
                "แก้ไข" เพราะเดิมมีแต่คำใบ้ซ่อนอยู่ในไดอะล็อกแก้ไข คนที่ไม่เคยรู้จะไม่มีทางเจอ (พบจาก
                /impeccable critique 2569-08-25 — P3) */}
            {canEdit && ticket.asset.category.code === "01" && ticket.assetComponentId == null && isOpenRepairStatus(ticket.status) && (
              <p className="no-print text-2xs text-muted-foreground">
                ใบนี้เป็นใบทั้งเครื่อง — ถ้าปัญหามาจากชิ้นส่วนเดียว ผูกกับชิ้นส่วนย้อนหลังได้ที่ปุ่ม &quot;แก้ไข&quot;
              </p>
            )}
          </div>
        </div>

        {/* L1/L2: สถานะ + อาการ ขึ้นมาก่อนทุกอย่าง — เดิมอยู่ใต้การ์ดอื่น 4 ชั้น มือถือจอแรกเห็นแต่หัวใบกับปุ่ม */}
        <RepairTracker ticket={full} showStatus={false} />
        {ageLine && (
          <p className={`text-xs ${ageWarn ? "font-medium text-warm" : "text-muted-foreground"}`}>
            {ageLine}
          </p>
        )}
        <LongTextCard Icon={Stethoscope} title="อาการที่แจ้ง" body={ticket.symptom} emptyText="ไม่ได้ระบุอาการ" accent="border-l-amber-500/60" />

        <RepairDetailTabs
          tabs={[
            {
              key: "detail", label: "รายละเอียด",
              content: (
                <div className="space-y-4">
                  <FactGrid>
                    {/* L4: ใบซ่อมภายในไม่มีร้าน/เลขเคลม — ซ่อนแทนโชว์ "-" สองช่อง (ถ้ากรอกไว้เองก็ยังโชว์) */}
                    {(ticket.type !== "internal" || ticket.vendorName || ticket.vendor) && (
                      <Fact Icon={Store} label="ร้าน/ศูนย์" value={ticket.vendorName ?? ticket.vendor?.name} />
                    )}
                    {(() => {
                      const vc = ticket.vendor?.contacts[0];
                      if (!vc?.name && !vc?.phone) return null;
                      return (
                        <Fact
                          Icon={Phone}
                          label="ผู้ติดต่อร้าน"
                          value={
                            <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              {vc.name && <span>{vc.name}</span>}
                              {vc.phone && (
                                <a href={`tel:${vc.phone}`} className="inline-flex items-center gap-1 text-primary hover:underline">
                                  <Phone className="h-3 w-3" aria-hidden="true" /> {vc.phone}
                                </a>
                              )}
                            </span>
                          }
                        />
                      );
                    })()}
                    {(ticket.type !== "internal" || ticket.claimRef) && (
                      <Fact Icon={ShieldCheck} label="เลขเคลม/RMA" value={ticket.claimRef} />
                    )}
                    <Fact Icon={User2} label="ช่างซ่อม" value={ticket.technicianName} />
                    {/* ฟิลด์เคลม: กรอกตอนเปิดใบมาตลอดแต่ไม่เคยแสดงที่ไหน — ใบเคลมจึงไม่บอกผลเคลม
                        โชว์เสมอสำหรับ type=claim (ถึงยังไม่มีค่า ก็ต้องรู้ว่ายังไม่ได้บันทึก) */}
                    {(ticket.type === "claim" || ticket.claimOutcome) && (
                      <Fact Icon={ShieldCheck} label="ผลเคลม (สถานะอนุมัติกับร้าน)" value={ticket.claimOutcome ? CLAIM_OUTCOME_LABEL[ticket.claimOutcome] : null} />
                    )}
                    {ticket.replacementSerial && (
                      <Fact Icon={Hash} label="S/N ตัวที่ได้มา" value={<span className="font-mono text-xs">{ticket.replacementSerial}</span>} />
                    )}
                    {full.componentLabel && <Fact Icon={Cpu} label="ชิ้นส่วนที่ซ่อม" value={full.componentLabel} />}
                    {/* ผลลัพธ์ unrepairable = ชิ้นถูกถอดทิ้งถาวร — โชว์หลักฐานล้าง/ทำลายข้อมูลถ้ากรอกไว้ตอนรับคืน (returnComponentFromRepair) */}
                    {ticket.outcome === "unrepairable" && ticket.wipeMethod && (
                      <Fact Icon={Trash2} label="วิธีล้าง/ทำลายข้อมูล" value={
                        <span className="flex flex-wrap items-center gap-x-1.5">
                          {WIPE_METHOD_LABEL[ticket.wipeMethod]}
                          {ticket.wipeVerifiedByEmail && <span className="text-muted-foreground">· ยืนยันโดย {ticket.wipeVerifiedByEmail}</span>}
                        </span>
                      } />
                    )}
                  </FactGrid>

                  {/* ต้นทุนงานซ่อม — ประมาณการ / ค่าอะไหล่ที่เบิก / ค่าใช้จ่ายจริง (แทนแถว "ค่าซ่อม"
                      เดิมใน FactGrid ที่โชว์แค่ตัวเลขเดียวไม่บอกว่ายังไม่ปิดงานหรือมีค่าอะไหล่เท่าไร) */}
                  <div className="rounded-2xl border border-border bg-card p-4">
                    <h3 className="mb-3 flex items-center gap-1.5 font-manrope text-sm font-semibold text-foreground">
                      <Receipt className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> ต้นทุนงานซ่อม
                    </h3>
                    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-xs sm:grid-cols-3">
                      <div>
                        <dt className="text-2xs text-muted-foreground">ค่าประมาณการ</dt>
                        <dd className="mt-0.5 tabular-nums text-foreground">{estimatedCost != null ? formatCurrency(estimatedCost) : "ยังไม่ประมาณการ"}</dd>
                      </div>
                      <div>
                        <dt className="text-2xs text-muted-foreground">ค่าอะไหล่ที่เบิก</dt>
                        <dd className="mt-0.5 tabular-nums text-foreground">{partsTotal > 0 ? formatCurrency(partsTotal) : "ยังไม่เบิกอะไหล่"}</dd>
                      </div>
                      <div className="sm:col-span-1">
                        <dt className="text-2xs text-muted-foreground">ค่าใช้จ่ายจริง</dt>
                        {/* ค่าที่ยังไม่มีเป็นข้อความจาง ตัวเลขจริงเท่านั้นที่เด่น (เดิม "ยังไม่ปิดงาน" ตัวใหญ่หนาที่สุดในการ์ด) */}
                        <dd className={cost != null ? "mt-0.5 font-manrope text-base font-bold tabular-nums text-foreground" : "mt-0.5 text-foreground/60"}>
                          {cost != null ? formatCurrency(cost) : "ยังไม่ปิดงาน"}
                        </dd>
                        {/* ห้ามสื่อด้วยสีอย่างเดียว — มีข้อความ "สูงกว่า/ต่ำกว่า" กำกับเสมอ */}
                        {costDelta != null && costDelta !== 0 && (
                          <p className={`mt-0.5 text-2xs font-medium ${costDelta > 0 ? "text-destructive" : "text-primary"}`}>
                            {costDelta > 0 ? "สูงกว่า" : "ต่ำกว่า"}ประมาณการ {formatCurrency(Math.abs(costDelta))}
                          </p>
                        )}
                      </div>
                    </dl>
                  </div>

                  {/* อะไหล่ — ใบที่รออะไหล่ต้องเห็นเรื่องอะไหล่ตั้งแต่หน้าแรก ไม่ต้องกดเข้าแท็บ "อะไหล่ที่เบิก" ก่อน */}
                  {(ticket.status === "waiting_parts" || ticket.stockTransactions.length > 0) && (
                    <div className="rounded-2xl border border-border bg-card p-4">
                      <h3 className="mb-2 font-manrope text-sm font-semibold text-foreground">อะไหล่</h3>
                      {ticket.stockTransactions.length === 0 ? (
                        <p className="text-xs text-muted-foreground">ติดรออะไหล่ — ยังไม่ได้เบิกอะไหล่เข้าใบนี้ · เบิกได้ที่แท็บ "อะไหล่ที่เบิก"</p>
                      ) : (
                        <ul className="space-y-1 text-xs">
                          {ticket.stockTransactions.map((t) => (
                            <li key={t.id} className="flex items-center justify-between gap-3">
                              <span className="min-w-0 truncate text-foreground">{t.stockItem.name}</span>
                              <span className="shrink-0 tabular-nums text-muted-foreground">{t.quantity} {t.stockItem.unit}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  {/* บันทึกการดำเนินการ — ฟิลด์พวกนี้มีข้อมูลอยู่แล้วแต่ไม่เคยแสดงที่ไหนเลย
                      (โรคเดียวกับหน้าจัดซื้อที่รักษาไปแล้ว ดู procurement/[requestNo]/page.tsx) */}
                  <div className="rounded-2xl border border-border bg-card p-4">
                    <h3 className="mb-3 font-manrope text-sm font-semibold text-foreground">บันทึกการดำเนินการ</h3>
                    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
                      {/* L5: เปิดใบ/ส่งซ่อม/คาดคืน/รับคืน (วันที่) อยู่ในแถบขั้นตอนด้านบนแล้ว — เหลือเฉพาะที่แถบไม่มี */}
                      {ticket.receivedBy && <TicketFact label="ผู้รับคืน" when={ticket.returnedDate} by={ticket.receivedBy} note={null} dateOnly />}
                      <TicketFact label="อนุมัติค่าซ่อม" when={ticket.approvedAt} by={ticket.approver?.fullName ?? null} note={null} />
                      <TicketFact label="แก้ไขล่าสุด" when={ticket.updatedAt} by={null} note={null} />
                      {(signatureUrl || legacySignatureDataUrl) && (
                        <div className="sm:col-span-2 lg:col-span-3">
                          <dt className="text-2xs text-muted-foreground">ลายเซ็นผู้รับคืน</dt>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <dd className="mt-1"><img src={signatureUrl ?? legacySignatureDataUrl!} alt="ลายเซ็นผู้รับคืน" className="signature-surface h-16 rounded-lg border border-border p-1" /></dd>
                        </div>
                      )}
                    </dl>
                  </div>

                  {/* มาจากคำร้องไหน — เดิมเป็นทางตัน จากใบซ่อมกลับไปหาผู้แจ้งไม่ได้ */}
                  {ticket.sourceRequest && (
                    <div className="rounded-2xl border border-border bg-card p-4">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <h3 className="flex items-center gap-1.5 font-manrope text-sm font-semibold text-foreground">
                          <Inbox className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> มาจากคำร้อง
                        </h3>
                        {/* ลิงก์ติดตามเป็นของคำร้อง (RepairTicket ไม่มี trackToken ของตัวเอง) —
                            ใบที่เปิดเองโดยไม่มีคำร้องจึงไม่มีปุ่มนี้ ไม่ใช่ปุ่มค้างที่กดแล้วพัง */}
                        {ticket.sourceRequest.trackToken && (
                          <CopyTrackLinkButton token={ticket.sourceRequest.trackToken} basePath="/track" />
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        <Link href={`/repairs/requests/${ticket.sourceRequest.id}`} className="font-mono text-primary hover:underline">
                          {ticket.sourceRequest.requestNo}
                        </Link>
                        <span className="text-foreground">
                          {[ticket.sourceRequest.reporterName, ticket.sourceRequest.reporterSurname].filter(Boolean).join(" ")}
                        </span>
                        {ticket.sourceRequest.reporterPhone && (
                          <a href={`tel:${ticket.sourceRequest.reporterPhone}`} className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground hover:underline">
                            <Phone className="h-3 w-3" aria-hidden="true" /> {ticket.sourceRequest.reporterPhone}
                          </a>
                        )}
                        {ticket.sourceRequest.department?.name && <span className="text-muted-foreground">· {ticket.sourceRequest.department.name}</span>}
                        {ticket.sourceRequest.location && <span className="text-muted-foreground">· {ticket.sourceRequest.location}</span>}
                      </div>
                    </div>
                  )}
                  <LongTextCard Icon={Wrench} title="ผลการซ่อม / สิ่งที่ทำ" body={ticket.resolution} emptyText="ยังไม่ได้บันทึกผลการซ่อม" accent="border-l-emerald-500/60" />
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
                  ticketNo={ticket.ticketNo}
                  issued={ticket.stockTransactions.map((t) => ({ id: t.id, stockItemName: t.stockItem.name, quantity: t.quantity, unit: t.stockItem.unit, note: t.note, createdAt: t.createdAt.toISOString(), warrantyEnd: t.partWarrantyEnd ? t.partWarrantyEnd.toISOString() : null, unitPrice: t.unitPrice != null ? Number(t.unitPrice) : null }))}
                />
              ),
            },
            {
              key: "comments", label: "ความคิดเห็น", count: ticket.comments.length,
              content: (
                <RepairComments
                  target={{ repairTicketId: ticket.id }}
                  currentEmail={operator.email}
                  comments={ticket.comments.map((c) => ({ id: c.id, body: c.body, authorEmail: c.authorEmail, authorName: resolveName(commentNameMap, c.authorEmail), createdAt: c.createdAt.toISOString(), internal: c.internal }))}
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
                      <p className="text-foreground">{AUDIT_ACTION_LABEL[l.action] ?? l.action} — {humanizeRepairAuditSummary(l.summary)}</p>
                      <p className="mt-0.5 text-2xs text-muted-foreground">{auditActorName(auditNameMap, l.byEmail)} · {formatDateTime(l.createdAt)}</p>
                    </li>
                  ))}
                </ol>
              ),
            },
            {
              key: "asset-history", label: "ประวัติเครื่องนี้", count: repairHistoryRows.tickets.filter((t) => t.id !== ticket.id).length,
              content: (
                <AssetRepairHistoryTab
                  points={repairTrendPoints}
                  tickets={repairHistoryRows.tickets}
                  currentTicketId={ticket.id}
                />
              ),
            },
          ]}
        />
        </div>
    </PageShell>
  );
}
