import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getOperator } from "@/lib/actions/_session";
import { PageShell } from "@/components/layout/page-shell";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { formatDate, formatDateTime } from "@/lib/utils";
import { buildProcSteps, procItemSummary } from "@/lib/procurement-flow";
import { loanProgress } from "@/lib/loan-progress";
import { toProcRow, type ProcIssueEvent } from "@/lib/queries/procurement-request-row";
import { ProcurementTicketNx, type TicketFact, type TicketTrack } from "@/components/procurement/procurement-ticket-nx";

export const dynamic = "force-dynamic";

/**
 * หน้ารายละเอียดของคำขอเบิก — หน้าจอ: components/procurement/procurement-ticket-nx.tsx
 * หน้านี้ดึงข้อมูล จัดรูปวันที่ตามเวลาไทย และคิดเส้นทางของใบ (ขั้น เส้นตาย ความคืบหน้า) ให้เสร็จก่อนส่งลง client
 */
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
  const oldAssets = request.items
    .map((i) => (i.oldAssetId != null ? assetById.get(i.oldAssetId) : null))
    .filter((a): a is NonNullable<typeof a> => a != null);

  // ── เส้นทางของใบ: ขั้น + เส้นตาย + ความคืบหน้านับเป็นชิ้น (ตรรกะเดียวกับ ProcurementTracker เดิม) ──
  const summary = procItemSummary(request.items);
  const dead = request.status === "rejected" || request.status === "cancelled";
  const done = request.status === "issued";
  const p = request.neededByDate
    ? loanProgress({ startDate: request.createdAt, endDate: request.neededByDate, status: dead ? "cancelled" : done ? "returned" : "picked_up", returnedAt: request.closedAt, now: new Date() })
    : null;
  const headline =
    dead ? `คำขอนี้${request.status === "rejected" ? "ไม่ได้รับการอนุมัติ" : "ถูกยกเลิก"}แล้ว`
    : done ? (p?.lateDays ? `จ่ายอุปกรณ์ครบแล้ว แต่ช้ากว่าที่ต้องการ ${p.lateDays} วัน` : "จ่ายอุปกรณ์ครบแล้ว")
    : !p ? "ยังไม่ได้ระบุวันที่ต้องการของ — ไม่มีเส้นตายให้ติดตาม"
    : p.tone === "overdue" ? `เลยวันที่ต้องการของมาแล้ว ${p.daysOverdue} วัน`
    : p.daysLeft === 0 ? "ต้องการของภายในวันนี้"
    : `ยังทันกำหนด — ต้องการของภายใน ${p.daysLeft} วัน`;
  const track: TicketTrack = {
    headline,
    tone: dead || (!done && p?.tone === "overdue") ? "late" : done ? "ok" : "",
    neededLabel: request.neededByDate ? formatDate(request.neededByDate) : "ไม่ได้ระบุ",
    steps: buildProcSteps(request, request.items).map((s) => {
      const at = s.key === "requested" ? request.createdAt : s.key === "review" ? request.verifiedAt : s.key === "issued" && done ? request.closedAt : null;
      const who = s.key === "requested" ? request.reporterName
        : s.key === "review" ? request.verifiedByEmail
        : s.key === "awaiting" && summary.awaitingStock > 0 ? `${summary.awaitingStock} รายการ`
        : s.key === "issued" && summary.qtyTotal > 0 ? `${summary.qtyIssued}/${summary.qtyTotal} ชิ้น` : null;
      // ใบเก่าที่คีย์ก่อนแก้บั๊กบันทึกเวลา — บอกตรง ๆ ห้าม backfill ด้วย createdAt (จะเป็นเวลาปลอม)
      const when = at ? formatDateTime(at) : s.state === "done" && s.key !== "review" && s.key !== "awaiting" ? "ไม่ได้บันทึกเวลา" : s.state === "done" ? null : "รอดำเนินการ";
      return { key: s.key, label: s.label, state: dead && s.key === "issued" ? "dead" : s.state, sub: [when, who].filter(Boolean).join(" · ") };
    }),
    qtyIssued: summary.qtyIssued, qtyTotal: summary.qtyTotal, rejected: summary.rejected, cancelled: summary.cancelled,
  };

  // บันทึกการดำเนินการ — ไม่มีเวลาก็บอกตรง ๆ ไม่เดาจาก createdAt · อนุมัติจัดซื้อ/สั่งของเป็นข้อมูลจาก flow เดิมก่อน 2569-09-23
  const fact = (label: string, when: Date | null, by: string | null, note: string | null): TicketFact | null =>
    !when && !note ? null : { label, when: when ? formatDateTime(when) : "ไม่ได้บันทึกเวลา", by, note };
  const facts = [
    fact("ตรวจของชำรุด", request.verifiedAt, request.verifiedByEmail, request.verifyNote),
    fact("อนุมัติจัดซื้อ (ข้อมูลเดิม)", request.approvedAt, request.approvedByEmail, request.approveNote),
    fact("สั่งของ (ข้อมูลเดิม)", request.orderedAt, null, [request.poNumber && `PO ${request.poNumber}`, request.vendorName].filter(Boolean).join(" · ") || null),
    fact("ปิดเรื่อง", request.closedAt, null, request.resolutionNote),
  ].filter((f): f is TicketFact => f !== null);

  return (
    <PageShell title={`คำขอเบิก ${row.requestNo}`} subtitle={`ผู้ขอ: ${row.reporterName}${row.departmentName ? ` · ${row.departmentName}` : ""}`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <ProcurementTicketNx
            row={row} departments={departments} sites={sites} categories={categories} stockPick={stockPick} vendorNames={vendors.map((v) => v.name)}
            openIssueItemId={openIssueItemId} track={track} facts={facts}
            oldAssets={oldAssets.map((a) => ({ assetId: a.assetId, label: a.deviceName }))}
            audit={auditLog.map((a) => ({ id: a.id, summary: a.summary ?? "", by: a.byEmail, when: formatDateTime(a.createdAt) }))}
          />
        </div>
      </div>
    </PageShell>
  );
}
