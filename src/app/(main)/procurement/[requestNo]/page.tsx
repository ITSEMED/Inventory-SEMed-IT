import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { BackLink } from "@/components/ui/back-link";
import { cn } from "@/lib/utils";
import { PROC_STATUS_TH } from "@/lib/procurement";
import { toProcRow } from "@/lib/queries/procurement-request-row";
import { ProcurementTicketBody } from "@/components/procurement/procurement-ticket-body";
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

  const request = await prisma.procurementRequest.findUnique({
    where: { requestNo },
    include: {
      department: { select: { name: true } },
      items: { orderBy: { lineNo: "asc" }, include: { category: { select: { code: true, nameTh: true } } } },
    },
  });
  if (!request || request.deletedAt) notFound();

  const [departments, sites, stockItems, vendors, categories] = await Promise.all([
    prisma.department.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.site.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }),
    prisma.stockItem.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, onHand: true, unit: true, canConvertToAsset: true, category: { select: { nameTh: true } } } }),
    prisma.vendor.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
    prisma.assetCategory.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, nameTh: true } }),
  ]);
  const stockPick = stockItems.map((s) => ({ id: s.id, name: s.name, category: s.category?.nameTh ?? null, inStock: s.onHand > 0, onHand: s.onHand, canConvertToAsset: s.canConvertToAsset }));

  const assetIds = [
    ...request.items.map((i) => i.createdAssetId),
    ...request.items.map((i) => i.oldAssetId),
  ].filter((x): x is number => x != null);
  const assets = assetIds.length
    ? await prisma.asset.findMany({ where: { id: { in: assetIds } }, select: { id: true, assetId: true, deviceName: true } })
    : [];
  const assetById = new Map(assets.map((a) => [a.id, a]));

  const row = toProcRow(request, assetById);

  return (
    <div className="flex flex-col">
      <TopBar title={`คำขอเบิก ${row.requestNo}`} subtitle={`ผู้ขอ: ${row.reporterName}${row.departmentName ? ` · ${row.departmentName}` : ""}`} />
      <div className="flex-1 space-y-4 p-6">
        <Breadcrumb items={[{ label: "คำขอเบิกอุปกรณ์", href: "/procurement" }, { label: row.requestNo }]} />
        <BackLink href="/procurement" label="กลับหน้าคำขอเบิกอุปกรณ์" />

        <div className="relative overflow-hidden rounded-2xl border border-border bg-gradient-to-br from-primary/12 via-card to-card p-5">
          <div className="pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full bg-primary/10 blur-3xl" />
          <div className="relative flex flex-wrap items-center gap-2">
            <span className="font-mono text-lg tracking-tight text-primary">{row.requestNo}</span>
            <span className={cn("rounded-md px-1.5 py-0.5 text-2xs font-medium", STATUS_CLASS[row.status])}>{PROC_STATUS_TH[row.status]}</span>
            <span className={cn("rounded-md px-1.5 py-0.5 text-2xs font-medium", PRIORITY_CLASS[row.priority])}>{PRIORITY_TH[row.priority]}</span>
          </div>
        </div>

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
            items: request.items.map((i) => ({ status: i.status })),
          }}
        />

        <ProcurementTicketBody row={row} departments={departments} sites={sites} categories={categories} stockPick={stockPick} vendorNames={vendors.map((v) => v.name)} />
      </div>
    </div>
  );
}
