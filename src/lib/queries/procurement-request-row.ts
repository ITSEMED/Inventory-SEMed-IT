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
    category: { code: string; nameTh: string } | null;
    stockItem: { brand: string | null; model: string | null; unitPrice: Prisma.Decimal | number | null; unit: string } | null;
  }[];
};

/** แปลง Prisma row → ProcRow — ใช้ร่วมกันทั้งหน้ารายการ (/procurement) และหน้าใบเต็ม (/procurement/[requestNo])
 *  companyByItemId: ชื่อบริษัทที่เบิกให้ ต่อ ProcurementRequestItem.id (batch-fetch จาก StockTransaction ก่อนเรียกฟังก์ชันนี้ — ดูคอมเมนต์ที่ ProcItemRow.companyName) */
export function toProcRow(r: ProcurementRequestForRow, assetById: Map<number, { assetId: string }>, companyByItemId?: Map<number, string>): ProcRow {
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
    })),
  };
}
