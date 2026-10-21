import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { ISSUE_EVENT_SELECT, groupIssueEvents, toProcRow } from "@/lib/queries/procurement-request-row";
import { PageShell } from "@/components/layout/page-shell";
import { getOperator } from "@/lib/actions/_session";
import { ProcurementInbox } from "./procurement-inbox";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

// approved/ordered/received ไม่มีทางตั้งได้แล้ว (2569-09-23) แต่ยังนับเป็น "ยังไม่ปิด" เผื่อแถวเก่า
const OPEN = ["requested", "verified", "approved", "ordered", "received"] as const;

// ครอบทุก query ที่ไม่ผูกผู้ใช้ (requests/departments/sites/stockItems/vendors/categories/assets/
// companyTxns) — **ไม่รวม** getOperator()/procurementRequestRead เพราะการ์ด "ยังไม่อ่าน" ผูกกับ
// operator.email ตรงๆ (คนละคนต้องเห็นสถานะ "ใหม่" ไม่เหมือนกัน) เรียกแยกนอกฟังก์ชัน cache แล้วเทียบ
// กับ id ที่ได้จาก cache แทน (แพทเทิร์นเดียวกับ getOperator() ของ /repairs/requests)
// revalidate 20 วิ (สั้นกว่าหน้าอื่น — เป็นกระดานปฏิบัติการที่ IT ตรวจ/จ่ายอุปกรณ์กันทั้งวัน) +
// updateTag(PAGE_CACHE_TAGS.procurement) ที่ revalidate() กลางใน actions/procurement-requests.ts
// toProcRow() แปลง createdAt/closedAt/neededByDate เป็น string ก่อน return เสมอ (ดู
// procurement-request-row.ts) จึงไม่มี Date object หลุดออกจากฟังก์ชัน cache ให้พังตอน cache hit
// (บทเรียนจาก /reports/mttr และ /agent-computers ที่เจอบั๊กนี้มาก่อน)
// allClosed = true → โหลดใบที่ปิดแล้วทั้งหมด (?closed=all) — เดิมใบที่ปิดเกิน 30 วันหาจากหน้านี้ไม่ได้เลย
// unstable_cache แยก cache ตาม argument ให้เองอยู่แล้ว (ค่าเริ่มต้นยังเบาเท่าเดิม)
const getCachedProcurementData = unstable_cache(
  async (allClosed: boolean) => {
    const closedCutoff = new Date(Date.now() - 30 * 86400000); // ปิดแล้ว = เอาแค่ 30 วันล่าสุด (นับจากวันที่ปิด)

    const [requests, departments, sites, stockItems, vendors, categories] = await Promise.all([
      prisma.procurementRequest.findMany({
        where: {
          deletedAt: null,
          OR: [
            { status: { in: [...OPEN] } },
            allClosed
              ? { status: { in: ["issued", "rejected", "cancelled"] } }
              : { status: { in: ["issued", "rejected", "cancelled"] }, OR: [{ closedAt: { gte: closedCutoff } }, { closedAt: null, createdAt: { gte: closedCutoff } }] },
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
    const [assets, companyTxns] = await Promise.all([
      assetIds.length
        ? prisma.asset.findMany({ where: { id: { in: assetIds } }, select: { id: true, assetId: true, deviceName: true } })
        : Promise.resolve([]),
      itemIds.length
        ? // ทุกครั้งที่จ่าย — หน้าต่าง "จ่าย / จัดการ" แสดงประวัติการจ่ายใต้บรรทัดเหมือนหน้าใบเต็ม · ชื่อบริษัทกรองเอาเฉพาะแถว customer จากชุดเดียวกัน
          prisma.stockTransaction.findMany({
            where: { procurementRequestItemId: { in: itemIds }, txnType: "issue" },
            select: ISSUE_EVENT_SELECT,
            orderBy: { txnDate: "asc" },
          })
        : Promise.resolve([]),
    ]);
    const assetById = new Map(assets.map((a) => [a.id, a]));
    const companyByItemId = new Map(companyTxns.filter((t) => t.issueType === "customer" && t.recipientOrg).map((t) => [t.procurementRequestItemId!, t.recipientOrg!]));
    const issuesByItemId = groupIssueEvents(companyTxns);
    const rows = requests.map((r) => toProcRow(r, assetById, companyByItemId, issuesByItemId));

    return { rows, departments, sites, stockPick, vendors: vendors.map((v) => v.name), categories };
  },
  ["procurement-page"],
  { revalidate: 20, tags: [PAGE_CACHE_TAGS.procurement] }
);

export default async function ProcurementPage({ searchParams }: { searchParams: Promise<{ closed?: string }> }) {
  const denied = await viewGate("procurement:view");
  if (denied) return denied;
  const allClosed = (await searchParams).closed === "all";
  const [{ rows, departments, sites, stockPick, vendors, categories }, operator] = await Promise.all([
    getCachedProcurementData(allClosed),
    getOperator(),
  ]);

  // จุด "ใหม่" ต่อผู้ใช้ — ใบที่ยังไม่มีแถวในนี้ (ของอีเมลปัจจุบัน) ถือว่ายังไม่เคยเปิดดู — ต้องยิงสด
  // เสมอ (ไม่ผ่าน cache) เพราะขึ้นกับ operator.email ตรงๆ
  const reads = operator.email
    ? await prisma.procurementRequestRead.findMany({
        where: { userEmail: operator.email, requestId: { in: rows.map((r) => r.id) } },
        select: { requestId: true },
      })
    : [];
  const readIds = new Set(reads.map((r) => r.requestId));
  const unreadIds = operator.email ? rows.filter((r) => !readIds.has(r.id)).map((r) => r.id) : [];

  return (
    <PageShell title="คำขอเบิกอุปกรณ์" subtitle="พนักงานขอเบิกจากคลัง IT → IT ตัดสินทีละรายการ: จ่าย / ไม่อนุมัติ / ของหมด รอของเข้า">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <ProcurementInbox requests={rows} departments={departments} sites={sites} categories={categories} stockPick={stockPick} vendorNames={vendors} unreadIds={unreadIds} allClosed={allClosed} />
        </div>
      </div>
    </PageShell>
  );
}
