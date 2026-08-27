import { prisma } from "@/lib/prisma";
import { toProcRow } from "@/lib/queries/procurement-request-row";
import { PageShell } from "@/components/layout/page-shell";
import { getOperator } from "@/lib/actions/_session";
import { ProcurementInbox } from "./procurement-inbox";

export const dynamic = "force-dynamic";

const OPEN = ["requested", "verified", "approved", "ordered", "received"] as const;

export default async function ProcurementPage() {
  const closedCutoff = new Date(Date.now() - 30 * 86400000); // ปิดแล้ว = เอาแค่ 30 วันล่าสุด

  const [requests, departments, sites, stockItems, vendors, categories, operator] = await Promise.all([
    prisma.procurementRequest.findMany({
      where: {
        deletedAt: null,
        OR: [
          { status: { in: [...OPEN] } },
          { status: { in: ["issued", "rejected", "cancelled"] }, createdAt: { gte: closedCutoff } },
        ],
      },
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
      orderBy: { createdAt: "desc" },
    }),
    prisma.department.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.site.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }),
    prisma.stockItem.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, onHand: true, unit: true, canConvertToAsset: true, categoryId: true, category: { select: { nameTh: true } } } }),
    prisma.vendor.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
    prisma.assetCategory.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, nameTh: true } }),
    getOperator(),
  ]);

  // รายการคลังสำหรับ picker (ฝั่ง IT โชว์ยอดจริงได้) — canConvertToAsset ใช้เสนอวิธีจ่าย
  const stockPick = stockItems.map((s) => ({ id: s.id, name: s.name, category: s.category?.nameTh ?? null, categoryId: s.categoryId, inStock: s.onHand > 0, onHand: s.onHand, canConvertToAsset: s.canConvertToAsset }));

  // เลข asset ที่จ่ายไปแล้ว + อุปกรณ์เดิมที่ถูกแทน — อยู่ที่ระดับรายการแล้ว
  const assetIds = [
    ...requests.flatMap((r) => r.items.map((i) => i.createdAssetId)),
    ...requests.flatMap((r) => r.items.map((i) => i.oldAssetId)),
  ].filter((x): x is number => x != null);
  // ชื่อบริษัทที่เบิกให้ — เฉพาะรายการที่จ่ายด้วยโหมด "customer" ผูกผ่าน procurementRequestItemId
  const itemIds = requests.flatMap((r) => r.items.map((i) => i.id));
  // assets/companyTxns/reads ทั้ง 3 ต้องรอ requests (+ operator สำหรับ reads) ก่อนก็จริง แต่ไม่ขึ้นต่อกันเอง
  // เดิมยิงทีละตัวเรียงต่อกัน 3 round-trip ทั้งที่ขนานกันได้ตั้งแต่รู้ requests/operator แล้ว
  const [assets, companyTxns, reads] = await Promise.all([
    assetIds.length
      ? prisma.asset.findMany({ where: { id: { in: assetIds } }, select: { id: true, assetId: true, deviceName: true } })
      : Promise.resolve([]),
    itemIds.length
      ? prisma.stockTransaction.findMany({
          where: { procurementRequestItemId: { in: itemIds }, issueType: "customer" },
          select: { procurementRequestItemId: true, recipientOrg: true },
        })
      : Promise.resolve([]),
    // จุด "ใหม่" ต่อผู้ใช้ — ใบที่ยังไม่มีแถวในนี้ (ของอีเมลปัจจุบัน) ถือว่ายังไม่เคยเปิดดู
    operator.email
      ? prisma.procurementRequestRead.findMany({
          where: { userEmail: operator.email, requestId: { in: requests.map((r) => r.id) } },
          select: { requestId: true },
        })
      : Promise.resolve([]),
  ]);
  const assetById = new Map(assets.map((a) => [a.id, a]));
  const companyByItemId = new Map(companyTxns.filter((t) => t.recipientOrg).map((t) => [t.procurementRequestItemId!, t.recipientOrg!]));
  const rows = requests.map((r) => toProcRow(r, assetById, companyByItemId));
  const readIds = new Set(reads.map((r) => r.requestId));
  const unreadIds = operator.email ? rows.filter((r) => !readIds.has(r.id)).map((r) => r.id) : [];

  return (
    <PageShell title="คำขอเบิกอุปกรณ์" subtitle="พนักงานขอเบิกออนไลน์ → IT ตรวจ + จ่ายอุปกรณ์ (จากคลัง หรือสร้างเป็นอุปกรณ์ตรง)">
      <ProcurementInbox requests={rows} departments={departments} sites={sites} categories={categories} stockPick={stockPick} vendorNames={vendors.map((v) => v.name)} unreadIds={unreadIds} />
    </PageShell>
  );
}
