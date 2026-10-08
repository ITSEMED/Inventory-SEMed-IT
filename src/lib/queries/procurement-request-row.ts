import type { ProcurementStatus, RequestPriority, Prisma } from "@prisma/client";
import type { ItemStatus } from "@/lib/procurement";

export type ProcItemRow = {
  id: number; lineNo: number; itemDescription: string; quantity: number;
  /** จ่ายไปแล้วกี่ชิ้น (รองรับจ่ายบางส่วน: ขอ 2 จ่าย 1 ที่เหลือรอของ) */
  issuedQty: number;
  stockItemId: number | null; categoryId: number | null; categoryCode: string | null; categoryLabel: string | null;
  status: ItemStatus; issueMode: string | null;
  createdAssetLabel: string | null; oldAssetLabel: string | null;
  /** ของเก่าที่ผู้ขอระบุไว้ตอนยื่นคำร้อง — ต้องส่งต่อถึงฟอร์มจ่ายของ
   *  ไม่งั้นระบบปลดระวางเครื่องเก่าอัตโนมัติไม่ทำงาน (ฟอร์มจ่ายส่ง oldDisposition: "none" มาทับ) */
  requestKind: string; oldAssetId: number | null;
  /** ยี่ห้อ/รุ่น/ราคา/หน่วย — ดึงจาก StockItem ที่รายการนี้ผูกไว้ (ถ้าเลือกจากคลัง) เพื่อโชว์บนหน้าคำขอ
   *  โดยไม่ต้องเปิดไปหาที่หน้าคลังแยก (มีหมวดหมู่ (categoryId) แล้วแยกครุภัณฑ์/สิ้นเปลืองได้จากตรงนั้น) */
  stockItemBrand: string | null; stockItemModel: string | null; stockItemUnitPrice: number | null; stockItemUnit: string | null;
  /** ชื่อบริษัท/ลูกค้าที่เบิกให้ — มีเฉพาะรายการที่จ่ายด้วยโหมด "customer" (เบิกให้บริษัท ไม่ใช่ใช้ในองค์กร)
   *  ดึงจาก StockTransaction.recipientOrg ผ่านลิงก์ procurementRequestItemId (เชื่อมได้เฉพาะรายการที่จ่ายหลังมีคอลัมน์นี้) */
  companyName: string | null;
  /** ประวัติการจ่ายของรายการนี้ — **หลายครั้งได้** (ขอ 3 จ่าย 1 วันนี้ อีก 2 อาทิตย์หน้า คนละคนคนละวัน)
   *  ว่าง = ยังไม่เคยจ่าย หรือหน้าที่เรียกไม่ได้ขอข้อมูลส่วนนี้มา (หน้ารายการไม่ขอ — ใช้แค่ companyName) */
  issues: ProcIssueEvent[];
  /** เหตุผลที่ไม่อนุมัติ/ตัดออก — ผู้ขอเห็นในหน้าติดตาม IT เห็นบนการ์ดรายการ */
  resolutionNote: string | null;
};

/** การจ่ายของหนึ่งครั้ง (ดู "Issue event" ใน CONTEXT.md) — ประกอบจาก StockTransaction แถวเดียว */
export type ProcIssueEvent = {
  id: number;
  /** ISO — หน้าที่แสดงผลเป็น client component แปลงเป็น Date เองไม่ได้ถ้าส่ง Date ดิบข้าม boundary */
  txnDate: string;
  quantity: number;
  /** ราคา/หน่วย ณ ครั้งที่จ่าย — null สำหรับรายการที่จ่ายก่อน 2569-09-21 (ตอนนั้นยังไม่ได้บันทึกไว้)
   *  ฝั่งแสดงผลตกไปใช้ราคาปัจจุบันของคลังแทน **ห้าม backfill ค่านี้ด้วยราคาวันนี้** (ดู CONTEXT.md
   *  "Price at issue vs current stock price") */
  unitPrice: number | null;
  /** ⚠️ บทบาทของคนนี้กลับด้านตาม issueType — customer = คนของเราที่เอาของไปส่ง · internal = คนที่
   *  รับของไปใช้ (ดู "Issue actor" ใน CONTEXT.md) ฝั่ง UI ต้องเลือกป้ายตาม issueType เสมอ */
  actorName: string | null;
  actorDepartment: string | null;
  approverName: string | null;
  /** บัญชีที่กดจ่ายในระบบ — คนละคนกับ actor/approver ได้ (เช่น IT คีย์แทนหน้างาน) */
  performedByEmail: string | null;
  issueType: string | null;
};

export type ProcRow = {
  id: number;
  requestNo: string;
  trackToken: string | null;
  source: string;
  reporterName: string;
  reporterPhone: string | null;
  requesterEmployeeId: number | null;
  departmentId: number | null;
  departmentName: string | null;
  neededByDate: string | null;
  reason: string | null;
  priority: RequestPriority;
  status: ProcurementStatus;
  poNumber: string | null;
  vendorName: string | null;
  verifiedByEmail: string | null;
  verifyNote: string | null;
  approvedByEmail: string | null;
  approveNote: string | null;
  resolutionNote: string | null;
  createdAt: string;
  closedAt: string | null;
  items: ProcItemRow[];
};

/** รูปร่างที่ toProcRow ต้องการจาก Prisma — ตรงกับ include ของทั้งหน้ารายการและหน้าใบเต็ม */
type ProcurementRequestForRow = {
  id: number; requestNo: string; trackToken: string | null; source: string;
  reporterName: string; reporterPhone: string | null; requesterEmployeeId: number | null;
  departmentId: number | null; neededByDate: Date | null; reason: string | null;
  priority: RequestPriority; status: ProcurementStatus; poNumber: string | null; vendorName: string | null;
  verifiedByEmail: string | null; verifyNote: string | null; approvedByEmail: string | null; approveNote: string | null;
  resolutionNote: string | null; createdAt: Date; closedAt: Date | null;
  department: { name: string } | null;
  items: {
    id: number; lineNo: number; itemDescription: string; quantity: number; issuedQty: number;
    stockItemId: number | null; categoryId: number | null; status: ItemStatus; issueMode: string | null;
    createdAssetId: number | null; oldAssetId: number | null; requestKind: string;
    resolutionNote: string | null;
    category: { code: string; nameTh: string } | null;
    stockItem: { brand: string | null; model: string | null; unitPrice: Prisma.Decimal | number | null; unit: string } | null;
  }[];
};

/** คอลัมน์ของ StockTransaction ที่ใช้ประกอบประวัติการจ่าย — ใช้คู่กับ groupIssueEvents() */
export const ISSUE_EVENT_SELECT = {
  id: true, procurementRequestItemId: true, recipientOrg: true, issueType: true,
  txnDate: true, quantity: true, unitPrice: true, performedByEmail: true, approverName: true,
  employee: { select: { fullName: true } },
  department: { select: { name: true } },
  approver: { select: { fullName: true } },
} satisfies Prisma.StockTransactionSelect;
type IssueTxn = Prisma.StockTransactionGetPayload<{ select: typeof ISSUE_EVENT_SELECT }>;

/**
 * ประวัติการจ่ายรายครั้งของแต่ละรายการในคำขอ จากรายการเบิกของคลังที่ผูก procurementRequestItemId
 * ใช้ทั้งหน้าใบเต็มและหน้ารายการ (หน้าต่าง "จ่าย / จัดการ") · ค่าที่คืนไม่มี Date (เก็บใน unstable_cache ได้)
 */
export function groupIssueEvents(txns: IssueTxn[]): Map<number, ProcIssueEvent[]> {
  const byItem = new Map<number, ProcIssueEvent[]>();
  for (const t of txns) {
    if (t.procurementRequestItemId == null) continue;
    const list = byItem.get(t.procurementRequestItemId) ?? [];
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
    byItem.set(t.procurementRequestItemId, list);
  }
  return byItem;
}

/** แปลง Prisma row → ProcRow — ใช้ร่วมกันทั้งหน้ารายการ (/procurement) และหน้าใบเต็ม (/procurement/[requestNo])
 *  companyByItemId: ชื่อบริษัทที่เบิกให้ ต่อ ProcurementRequestItem.id (batch-fetch จาก StockTransaction ก่อนเรียกฟังก์ชันนี้ — ดูคอมเมนต์ที่ ProcItemRow.companyName) */
export function toProcRow(
  r: ProcurementRequestForRow,
  assetById: Map<number, { assetId: string }>,
  companyByItemId?: Map<number, string>,
  issuesByItemId?: Map<number, ProcIssueEvent[]>
): ProcRow {
  return {
    id: r.id, requestNo: r.requestNo, trackToken: r.trackToken, source: r.source,
    reporterName: r.reporterName, reporterPhone: r.reporterPhone, requesterEmployeeId: r.requesterEmployeeId,
    departmentId: r.departmentId, departmentName: r.department?.name ?? null,
    neededByDate: r.neededByDate ? r.neededByDate.toISOString() : null,
    reason: r.reason, priority: r.priority, status: r.status,
    poNumber: r.poNumber, vendorName: r.vendorName,
    verifiedByEmail: r.verifiedByEmail, verifyNote: r.verifyNote,
    approvedByEmail: r.approvedByEmail, approveNote: r.approveNote,
    resolutionNote: r.resolutionNote,
    createdAt: r.createdAt.toISOString(), closedAt: r.closedAt ? r.closedAt.toISOString() : null,
    items: r.items.map((i) => ({
      id: i.id, lineNo: i.lineNo, itemDescription: i.itemDescription, quantity: i.quantity, issuedQty: i.issuedQty,
      stockItemId: i.stockItemId, categoryId: i.categoryId,
      categoryCode: i.category?.code ?? null,
      categoryLabel: i.category ? `${i.category.code} · ${i.category.nameTh}` : null,
      status: i.status, issueMode: i.issueMode,
      createdAssetLabel: i.createdAssetId ? assetById.get(i.createdAssetId)?.assetId ?? null : null,
      oldAssetLabel: i.oldAssetId ? assetById.get(i.oldAssetId)?.assetId ?? null : null,
      requestKind: i.requestKind, oldAssetId: i.oldAssetId,
      stockItemBrand: i.stockItem?.brand ?? null,
      stockItemModel: i.stockItem?.model ?? null,
      stockItemUnitPrice: i.stockItem?.unitPrice != null ? Number(i.stockItem.unitPrice) : null,
      stockItemUnit: i.stockItem?.unit ?? null,
      companyName: companyByItemId?.get(i.id) ?? null,
      issues: issuesByItemId?.get(i.id) ?? [],
      resolutionNote: i.resolutionNote,
    })),
  };
}
