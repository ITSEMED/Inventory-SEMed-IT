import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getOperator } from "@/lib/actions/_session";
import { PageShell } from "@/components/layout/page-shell";
import { BackLink } from "@/components/ui/back-link";
import { cn, formatDateTime } from "@/lib/utils";
import { PROC_STATUS_TH, procColumnOf } from "@/lib/procurement";
import { Printer, ScrollText } from "lucide-react";
import { SectionCard } from "@/components/ui/section-card";
import { AuditTrailList } from "@/components/audit/audit-trail-list";
import { toProcRow, type ProcIssueEvent } from "@/lib/queries/procurement-request-row";
import { ProcurementTicketBody, RequestInfo } from "@/components/procurement/procurement-ticket-body";
import { ProcurementTracker } from "@/components/procurement/procurement-tracker";
import { Breadcrumb } from "@/components/layout/breadcrumb";
import type { ProcurementStatus, RequestPriority } from "@prisma/client";

export const dynamic = "force-dynamic";

const PRIORITY_TH: Record<RequestPriority, string> = { low: "ไม่เร่ง", medium: "ปกติ", high: "เร่งด่วน" };
const PRIORITY_CLASS: Record<RequestPriority, string> = {
  low: "bg-muted text-muted-foreground",
  medium: "bg-violet/10 text-violet",
  high: "bg-destructive/10 text-destructive",
};
const STATUS_CLASS: Record<ProcurementStatus, string> = {
  requested: "bg-muted text-muted-foreground",
  verified: "bg-violet/10 text-violet",
  approved: "bg-violet/10 text-violet",
  ordered: "bg-violet/10 text-violet",
  received: "bg-violet/10 text-violet",
  issued: "bg-primary/10 text-primary",
  rejected: "bg-destructive/10 text-destructive",
  cancelled: "bg-muted text-muted-foreground",
};

export default async function ProcurementDetailPage({ params, searchParams }: {
  params: Promise<{ requestNo: string }>;
  searchParams: Promise<{ issue?: string }>;
}) {
  const { requestNo } = await params;
  const { issue } = await searchParams;
  const openIssueItemId = issue && /^\d+$/.test(issue) ? Number(issue) : null;

  // ชุด lookup 5 ตัวไม่ขึ้นกับ request เลย — ยิงตั้งแต่ตอนนี้ ไม่ต้องรอ request จบก่อน
  const lookupsPromise = Promise.all([
    prisma.department.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.site.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }),
    prisma.stockItem.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, onHand: true, unit: true, canConvertToAsset: true, category: { select: { nameTh: true } } } }),
    prisma.vendor.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
    prisma.assetCategory.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, nameTh: true } }),
  ]);

  const request = await prisma.procurementRequest.findUnique({
    where: { requestNo },
    include: {
      department: { select: { name: true } },
      items: {
        orderBy: { lineNo: "asc" },
        include: {
          category: { select: { code: true, nameTh: true } },
          stockItem: { select: { brand: true, model: true, unitPrice: true, unit: true } },
        },
      },
    },
  });
  if (!request || request.deletedAt) notFound();

  // เข้าหน้าเต็มตรงๆ (ไม่ผ่าน dialog ในหน้ารายการ) ก็ต้องนับว่า "เปิดดูแล้ว" เหมือนกัน
  // ต้อง await จริง (ไม่ใช่ .then() ทิ้งไว้) — บน serverless function ที่ตอบ response แล้ว
  // promise ที่ไม่ได้ await อาจถูกตัดก่อนรันเสร็จ ใส่ try/catch แทนเพื่อไม่ให้ล้มทั้งหน้าถ้าเขียนพลาด
  try {
    const op = await getOperator();
    if (op.email) {
      await prisma.procurementRequestRead.upsert({
        where: { userEmail_requestId: { userEmail: op.email, requestId: request.id } },
        create: { userEmail: op.email, requestId: request.id },
        update: { readAt: new Date() },
      });
    }
  } catch { /* ไม่บล็อกการ render ถ้าจุดนี้พลาด */ }

  const [departments, sites, stockItems, vendors, categories] = await lookupsPromise;
  const stockPick = stockItems.map((s) => ({ id: s.id, name: s.name, category: s.category?.nameTh ?? null, inStock: s.onHand > 0, onHand: s.onHand, canConvertToAsset: s.canConvertToAsset }));

  const assetIds = [
    ...request.items.map((i) => i.createdAssetId),
    ...request.items.map((i) => i.oldAssetId),
  ].filter((x): x is number => x != null);
  // ชื่อบริษัทที่เบิกให้ — เฉพาะรายการที่จ่ายด้วยโหมด "customer" ผูกผ่าน procurementRequestItemId
  const itemIds = request.items.map((i) => i.id);
  // assets กับ companyTxns ไม่ขึ้นต่อกันเลย (คนละตาราง คนละ where) — เดิมรอทีละตัว ยิงคู่ขนานแทน
  const [assets, companyTxns, auditLog] = await Promise.all([
    assetIds.length
      ? prisma.asset.findMany({ where: { id: { in: assetIds } }, select: { id: true, assetId: true, deviceName: true } })
      : Promise.resolve([]),
    itemIds.length
      ? // ทุกครั้งที่จ่าย (ไม่ใช่เฉพาะโหมด customer เหมือนเดิม) — หน้านี้แสดงประวัติการจ่ายรายครั้ง
        // ใต้การ์ดแต่ละรายการ ส่วนชื่อบริษัทยังกรองเอาเฉพาะแถว customer เหมือนเดิมจากชุดเดียวกันนี้
        prisma.stockTransaction.findMany({
          where: { procurementRequestItemId: { in: itemIds }, txnType: "issue" },
          select: {
            id: true, procurementRequestItemId: true, recipientOrg: true, issueType: true,
            txnDate: true, quantity: true, unitPrice: true, performedByEmail: true, approverName: true,
            employee: { select: { fullName: true } },
            department: { select: { name: true } },
            approver: { select: { fullName: true } },
          },
          orderBy: { txnDate: "asc" },
        })
      : Promise.resolve([]),
    // ประวัติการแก้ไขของใบนี้ — เดิมดูได้เฉพาะแอดมินที่เข้า /logs เป็น
    prisma.auditLog.findMany({
      where: { entity: "procurement_request", entityId: request.id },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: { id: true, action: true, summary: true, byEmail: true, createdAt: true },
    }),
  ]);
  const assetById = new Map(assets.map((a) => [a.id, a]));
  const companyByItemId = new Map(
    companyTxns.filter((t) => t.issueType === "customer" && t.recipientOrg).map((t) => [t.procurementRequestItemId!, t.recipientOrg!])
  );
  const issuesByItemId = new Map<number, ProcIssueEvent[]>();
  for (const t of companyTxns) {
    const itemId = t.procurementRequestItemId!;
    const list = issuesByItemId.get(itemId) ?? [];
    list.push({
      id: t.id,
      txnDate: t.txnDate.toISOString(),
      quantity: t.quantity,
      unitPrice: t.unitPrice != null ? Number(t.unitPrice) : null,
      actorName: t.employee?.fullName ?? null,
      actorDepartment: t.department?.name ?? null,
      approverName: t.approver?.fullName ?? t.approverName ?? null,
      performedByEmail: t.performedByEmail,
      issueType: t.issueType,
    });
    issuesByItemId.set(itemId, list);
  }

  const row = toProcRow(request, assetById, companyByItemId, issuesByItemId);
  const col = procColumnOf(request.status, request.items);
  const oldAssets = request.items
    .map((i) => (i.oldAssetId != null ? assetById.get(i.oldAssetId) : null))
    .filter((a): a is NonNullable<typeof a> => a != null);

  return (

    <PageShell title={`คำขอเบิก ${row.requestNo}`} subtitle={`ผู้ขอ: ${row.reporterName}${row.departmentName ? ` · ${row.departmentName}` : ""}`}

    >
        <Breadcrumb items={[{ label: "คำขอเบิกอุปกรณ์", href: "/procurement" }, { label: row.requestNo }]} />
        <BackLink href="/procurement" label="กลับหน้าคำขอเบิกอุปกรณ์" />

        <div className="relative overflow-hidden rounded-2xl border border-border bg-gradient-to-br from-primary/12 via-card to-card p-5">
          <div className="pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full bg-primary/10 blur-3xl" />
          <div className="relative flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-lg tracking-tight text-primary">{row.requestNo}</span>
              <span className={cn("rounded-md px-1.5 py-0.5 text-2xs font-medium", col === "awaiting" ? STATUS_CLASS.ordered : STATUS_CLASS[row.status])}>{col === "awaiting" ? "รอของเข้า" : PROC_STATUS_TH[row.status]}</span>
              <span className={cn("rounded-md px-1.5 py-0.5 text-2xs font-medium", PRIORITY_CLASS[row.priority])}>{PRIORITY_TH[row.priority]}</span>
            </div>
            <Link href={`/procurement/${row.requestNo}/print`} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-foreground/[0.04] sm:min-h-0">
              <Printer className="h-3.5 w-3.5" aria-hidden="true" /> พิมพ์ใบเบิก
            </Link>
          </div>
        </div>

        {/* ข้อมูลคำขออยู่ใต้เลข PR ทันที — เปิดใบมาต้องรู้ก่อนว่า "ใครขออะไร ต้องการเมื่อไหร่"
            แล้วค่อยดูว่าเรื่องเดินไปถึงไหน เดิมข้อมูลชุดนี้อยู่ล่างสุดใต้ tracker + บันทึกการดำเนินการ */}
        <RequestInfo row={row} />

        {/* ตัวติดตามสถานะ — โครงเดียวกับใบยืม (FlowTracker) เส้นตายคือ "วันที่ต้องการของ"
            เดิมของแบบนี้มีแต่บนหน้าติดตามสาธารณะ คนนอกจึงเห็นสถานะดีกว่าเจ้าหน้าที่ที่ทำงานกับใบ */}
        <ProcurementTracker
          req={{
            status: request.status,
            createdAt: request.createdAt,
            neededByDate: request.neededByDate,
            verifiedAt: request.verifiedAt,
            verifiedByEmail: request.verifiedByEmail,
            closedAt: request.closedAt,
            reporterName: request.reporterName,
            items: request.items.map((i) => ({ status: i.status, quantity: i.quantity, issuedQty: i.issuedQty })),
          }}
        />

        {/* รายการ + ปุ่มจ่าย — งานหลักของหน้านี้ ต้องอยู่เหนือบันทึกการดำเนินการซึ่งเป็นข้อมูลอ้างอิง */}
        <ProcurementTicketBody row={row} departments={departments} sites={sites} categories={categories} stockPick={stockPick} vendorNames={vendors.map((v) => v.name)} hideRequestInfo openIssueItemId={openIssueItemId} />

        {/* บันทึกการดำเนินการ — ฟิลด์พวกนี้มีข้อมูลอยู่แล้วแต่ไม่เคยแสดงที่ไหนเลย
            (โรคเดียวกับ fromEmployee ของไทม์ไลน์อุปกรณ์) · ป็อปอัปใส่ไม่ไหว จึงอยู่เฉพาะหน้าเต็ม */}
        {(request.verifiedAt || request.approvedAt || request.orderedAt || request.poNumber || request.closedAt || oldAssets.length > 0) && (
          <div className="rounded-2xl border border-border bg-card p-4 sm:p-5">
            <h2 className="mb-3 font-manrope text-sm font-semibold text-foreground">บันทึกการดำเนินการ</h2>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
              <ProcFact label="ตรวจของชำรุด" when={request.verifiedAt} by={request.verifiedByEmail} note={request.verifyNote} />
              {/* อนุมัติจัดซื้อ/สั่งของ — ข้อมูลจาก flow เดิมก่อน 2569-09-23 (ตอนนี้สั่งซื้ออยู่นอกระบบ)
                  โชว์เฉพาะใบเก่าที่มีข้อมูลจริง ProcFact ซ่อนตัวเองถ้าว่าง */}
              <ProcFact label="อนุมัติจัดซื้อ (ข้อมูลเดิม)" when={request.approvedAt} by={request.approvedByEmail} note={request.approveNote} />
              <ProcFact label="สั่งของ (ข้อมูลเดิม)" when={request.orderedAt} by={null} note={[request.poNumber && `PO ${request.poNumber}`, request.vendorName].filter(Boolean).join(" · ") || null} />
              <ProcFact label="ปิดเรื่อง" when={request.closedAt} by={null} note={request.resolutionNote} />
              {oldAssets.length > 0 && (
                <div className="sm:col-span-2 lg:col-span-3">
                  <dt className="text-2xs text-muted-foreground">ของเก่าที่จะถูกแทนที่</dt>
                  <dd className="mt-1 flex flex-wrap gap-1.5">
                    {oldAssets.map((a) => (
                      <Link key={a.id} href={`/assets/item/${a.assetId}`}
                        className="rounded-lg border border-border bg-foreground/[0.03] px-2 py-1 font-mono text-2xs text-primary hover:underline">
                        {a.assetId}{a.deviceName ? ` · ${a.deviceName}` : ""}
                      </Link>
                    ))}
                  </dd>
                </div>
              )}
            </dl>
          </div>
        )}

        <SectionCard title="ประวัติการแก้ไข" icon={<ScrollText className="h-4 w-4 text-muted-foreground" />}>
          <AuditTrailList rows={auditLog} emptyText="ยังไม่มีการเปลี่ยนแปลงในใบนี้" />
        </SectionCard>

    </PageShell>

  );
}

/** ช่องหนึ่งของบันทึกการดำเนินการ — ไม่มีเวลาก็บอกตรง ๆ ไม่เดาจาก createdAt */
function ProcFact({ label, when, by, note }: { label: string; when: Date | null; by: string | null; note: string | null }) {
  if (!when && !note) return null;
  return (
    <div>
      <dt className="text-2xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-foreground">
        <span className="tabular-nums">{when ? formatDateTime(when) : "ไม่ได้บันทึกเวลา"}</span>
        {by && <span className="text-muted-foreground"> · {by}</span>}
        {note && <span className="block text-2xs text-muted-foreground">{note}</span>}
      </dd>
    </div>
  );
}
