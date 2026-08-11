import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getOperator } from "@/lib/actions/_session";
import { PageShell } from "@/components/layout/page-shell";
import { BackLink } from "@/components/ui/back-link";
import { cn, formatDateTime } from "@/lib/utils";
import { PROC_STATUS_TH } from "@/lib/procurement";
import { toProcRow } from "@/lib/queries/procurement-request-row";
import { ProcurementTicketBody, RequestInfo } from "@/components/procurement/procurement-ticket-body";
import { ProcurementTracker } from "@/components/procurement/procurement-tracker";
import { Breadcrumb } from "@/components/layout/breadcrumb";
import type { ProcurementStatus, RequestPriority } from "@prisma/client";

export const dynamic = "force-dynamic";

const PRIORITY_TH: Record<RequestPriority, string> = { low: "ไม่เร่ง", medium: "ปกติ", high: "เร่งด่วน" };
const PRIORITY_CLASS: Record<RequestPriority, string> = {
  low: "bg-muted text-muted-foreground",
  medium: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  high: "bg-red-500/10 text-red-600 dark:text-red-400",
};
const STATUS_CLASS: Record<ProcurementStatus, string> = {
  requested: "bg-slate-500/10 text-slate-600 dark:text-slate-300",
  verified: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  approved: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  ordered: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  received: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400",
  issued: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  rejected: "bg-red-500/10 text-red-600 dark:text-red-400",
  cancelled: "bg-muted text-muted-foreground",
};

export default async function ProcurementDetailPage({ params }: { params: Promise<{ requestNo: string }> }) {
  const { requestNo } = await params;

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
  const assets = assetIds.length
    ? await prisma.asset.findMany({ where: { id: { in: assetIds } }, select: { id: true, assetId: true, deviceName: true } })
    : [];
  const assetById = new Map(assets.map((a) => [a.id, a]));

  // ชื่อบริษัทที่เบิกให้ — เฉพาะรายการที่จ่ายด้วยโหมด "customer" ผูกผ่าน procurementRequestItemId
  const itemIds = request.items.map((i) => i.id);
  const companyTxns = itemIds.length
    ? await prisma.stockTransaction.findMany({
        where: { procurementRequestItemId: { in: itemIds }, issueType: "customer" },
        select: { procurementRequestItemId: true, recipientOrg: true },
      })
    : [];
  const companyByItemId = new Map(companyTxns.filter((t) => t.recipientOrg).map((t) => [t.procurementRequestItemId!, t.recipientOrg!]));

  const row = toProcRow(request, assetById, companyByItemId);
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
              <span className={cn("rounded-md px-1.5 py-0.5 text-2xs font-medium", STATUS_CLASS[row.status])}>{PROC_STATUS_TH[row.status]}</span>
              <span className={cn("rounded-md px-1.5 py-0.5 text-2xs font-medium", PRIORITY_CLASS[row.priority])}>{PRIORITY_TH[row.priority]}</span>
            </div>
            <Link href={`/procurement/${row.requestNo}/print`} className="rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-foreground/[0.04]">
              🖨️ พิมพ์ใบเบิก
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
            orderedAt: request.orderedAt,
            poNumber: request.poNumber,
            vendorName: request.vendorName,
            closedAt: request.closedAt,
            reporterName: request.reporterName,
            items: request.items.map((i) => ({ status: i.status, quantity: i.quantity, issuedQty: i.issuedQty })),
          }}
        />

        {/* รายการ + ปุ่มจ่าย — งานหลักของหน้านี้ ต้องอยู่เหนือบันทึกการดำเนินการซึ่งเป็นข้อมูลอ้างอิง */}
        <ProcurementTicketBody row={row} departments={departments} sites={sites} categories={categories} stockPick={stockPick} vendorNames={vendors.map((v) => v.name)} hideRequestInfo />

        {/* บันทึกการดำเนินการ — ฟิลด์พวกนี้มีข้อมูลอยู่แล้วแต่ไม่เคยแสดงที่ไหนเลย
            (โรคเดียวกับ fromEmployee ของไทม์ไลน์อุปกรณ์) · ป็อปอัปใส่ไม่ไหว จึงอยู่เฉพาะหน้าเต็ม */}
        {(request.verifiedAt || request.approvedAt || request.orderedAt || request.poNumber || request.closedAt || oldAssets.length > 0) && (
          <div className="rounded-2xl border border-border bg-card p-4 sm:p-5">
            <h2 className="mb-3 font-manrope text-sm font-semibold text-foreground">บันทึกการดำเนินการ</h2>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
              <ProcFact label="ตรวจของชำรุด" when={request.verifiedAt} by={request.verifiedByEmail} note={request.verifyNote} />
              <ProcFact label="อนุมัติจัดซื้อ" when={request.approvedAt} by={request.approvedByEmail} note={request.approveNote} />
              <ProcFact label="สั่งของ" when={request.orderedAt} by={null} note={[request.poNumber && `PO ${request.poNumber}`, request.vendorName].filter(Boolean).join(" · ") || null} />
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
