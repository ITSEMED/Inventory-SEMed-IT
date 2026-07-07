"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getOperator, requireStaff } from "./_session";

type ActionResult = { ok: boolean; error?: string };

function revalidateStock(id?: number) {
  revalidatePath("/stock");
  revalidatePath("/movements");
  if (id) revalidatePath(`/stock/${id}`);
}

// ─── Create / update item ─────────────────────────────────────────────────────
export async function createStockItem(input: {
  name: string;
  brand?: string | null;
  model?: string | null;
  sku?: string | null;
  categoryId?: number | null;
  unit?: string;
  reorderLevel?: number;
  location?: string | null;
  unitPrice?: number | null;
  initialQty?: number;
  canConvertToAsset?: boolean;
}): Promise<ActionResult & { id?: number }> {
  try {
    if (!input.name?.trim()) return { ok: false, error: "ต้องระบุชื่อรายการ" };
    const { email } = await getOperator();
    const item = await prisma.$transaction(async (tx) => {
      const created = await tx.stockItem.create({
        data: {
          name: input.name.trim(),
          brand: input.brand || null,
          model: input.model || null,
          sku: input.sku || null,
          categoryId: input.categoryId ?? null,
          unit: input.unit || "ชิ้น",
          reorderLevel: input.reorderLevel ?? 0,
          location: input.location || null,
          unitPrice: input.unitPrice ?? null,
          onHand: input.initialQty && input.initialQty > 0 ? input.initialQty : 0,
          canConvertToAsset: input.canConvertToAsset ?? false,
        },
      });
      if (input.initialQty && input.initialQty > 0) {
        await tx.stockTransaction.create({
          data: {
            stockItemId: created.id,
            txnType: "receive",
            quantity: input.initialQty,
            balanceAfter: input.initialQty,
            performedByEmail: email,
            note: "ยอดยกมาเริ่มต้น",
          },
        });
      }
      return created;
    });
    revalidateStock();
    return { ok: true, id: item.id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function updateStockItem(input: {
  id: number;
  data: { name?: string; brand?: string | null; model?: string | null; sku?: string | null; unit?: string; reorderLevel?: number; location?: string | null; unitPrice?: number | null; isActive?: boolean; canConvertToAsset?: boolean };
}): Promise<ActionResult> {
  try {
    await prisma.stockItem.update({ where: { id: input.id }, data: input.data });
    revalidateStock(input.id);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

// ─── รับเข้า / เบิก / คืน / ปรับยอด ─────────────────────────────────────────────
export async function receiveStock(input: {
  stockItemId: number; quantity: number; documentNo?: string | null; note?: string | null;
}): Promise<ActionResult> {
  return moveStock({ ...input, txnType: "receive", delta: Math.abs(input.quantity) });
}

export async function returnStock(input: {
  stockItemId: number; quantity: number; employeeId?: number | null; note?: string | null;
}): Promise<ActionResult> {
  return moveStock({ ...input, txnType: "return", delta: Math.abs(input.quantity) });
}

export async function issueStock(input: {
  stockItemId: number; quantity: number; employeeId?: number | null; recipientName?: string | null; departmentId?: number | null;
  documentNo?: string | null; txnDate?: string | null; note?: string | null;
}): Promise<ActionResult> {
  return moveStock({ ...input, txnType: "issue", delta: -Math.abs(input.quantity) });
}

// ─── เบิกของที่ "canConvertToAsset" (เช่น แฟลชไดร์ฟ) — 2 เส้นทางตามปลายทาง ─────────

/**
 * เบิกให้ลูกค้า — ของสิ้นเปลืองจริง ออกจากบริษัทถาวร ไม่มี Asset ID
 * เก็บ recipientOrg + dataCategory ไว้เป็น log การเปิดเผยข้อมูล (PDPA)
 */
export async function issueStockToCustomer(input: {
  stockItemId: number;
  quantity: number;
  recipientOrg: string;
  dataCategory?: string | null;
  employeeId?: number | null; // ผู้ดำเนินการส่งมอบภายใน
  departmentId?: number | null; // แผนกของผู้ดำเนินการ
  approvedById?: number | null; // ผู้อนุมัติ (FK employee — ถ้ามี)
  approverName?: string | null; // ผู้อนุมัติ (รายชื่อประจำ)
  documentNo?: string | null;
  txnDate?: string | null;
  note?: string | null;
}): Promise<ActionResult> {
  try {
    if (!input.quantity || input.quantity <= 0) return { ok: false, error: "จำนวนต้องมากกว่า 0" };
    if (!input.recipientOrg?.trim()) return { ok: false, error: "ต้องระบุชื่อบริษัท/ลูกค้าที่รับ" };
    await requireStaff();
    const { email } = await getOperator();
    await prisma.$transaction(async (tx) => {
      const item = await tx.stockItem.findUniqueOrThrow({ where: { id: input.stockItemId } });
      const newOnHand = item.onHand - input.quantity;
      if (newOnHand < 0) throw new Error(`ยอดคงเหลือไม่พอ (มี ${item.onHand} ${item.unit})`);
      await tx.stockItem.update({ where: { id: item.id }, data: { onHand: newOnHand } });
      await tx.stockTransaction.create({
        data: {
          stockItemId: item.id,
          txnType: "issue",
          quantity: input.quantity,
          balanceAfter: newOnHand,
          employeeId: input.employeeId ?? null,
          performedByEmail: email,
          documentNo: input.documentNo ?? null,
          txnDate: input.txnDate ? new Date(input.txnDate) : new Date(),
          note: input.note ?? null,
          departmentId: input.departmentId ?? null,
          issueType: "customer",
          recipientOrg: input.recipientOrg.trim(),
          dataCategory: input.dataCategory || null,
          approvedBy: input.approvedById ?? null,
          approverName: input.approverName?.trim() || null,
        },
      });
    });
    await syncLowStockAlert(input.stockItemId);
    revalidateStock(input.stockItemId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * เบิกใช้ในองค์กร — แปลงเป็น Asset จริง (auto-gen asset_id ต่อจากเลขเดิมในหมวด 04)
 * ยังอยู่ในบริษัท ใช้ซ้ำ/คืน/ยืมต่อได้ ต้องมี lifecycle เหมือนอุปกรณ์อื่น
 */
export async function issueStockToInternal(input: {
  stockItemId: number;
  employeeId: number;
  departmentId?: number | null;
  siteId?: number | null;
  approverName?: string | null;
  documentNo?: string | null;
  txnDate?: string | null;
  note?: string | null;
  // รับคืนของเก่าที่เสีย พร้อมเบิกของใหม่ → ตั้งของเก่าเป็นชำรุดอัตโนมัติ
  returnedOldAssetId?: number | null;
  returnedOldNote?: string | null;
}): Promise<ActionResult & { createdAssetId?: string }> {
  try {
    if (!input.employeeId) return { ok: false, error: "ต้องระบุผู้เบิก" };
    await requireStaff();
    const { email } = await getOperator();

    const newAssetId = await prisma.$transaction(async (tx) => {
      const item = await tx.stockItem.findUniqueOrThrow({ where: { id: input.stockItemId } });
      // เบิกใช้ในองค์กร = สร้าง Asset เสมอ (ไม่ต้องตั้งค่า canConvertToAsset ล่วงหน้า)
      const newOnHand = item.onHand - 1;
      if (newOnHand < 0) throw new Error(`ยอดคงเหลือไม่พอ (มี ${item.onHand} ${item.unit})`);

      // ใช้หมวดของรายการคลัง ถ้ามี ไม่งั้น default เป็นอุปกรณ์เสริม (04)
      const category = item.categoryId
        ? await tx.assetCategory.findUnique({ where: { id: item.categoryId } })
        : await tx.assetCategory.findUnique({ where: { code: "04" } });
      if (!category) throw new Error("ไม่พบหมวดอุปกรณ์สำหรับสร้าง Asset");

      // สร้าง asset_id ถัดไปในหมวดนี้: prefix = category code ตัด 0 นำหน้า (04 → "4")
      const prefix = String(parseInt(category.code, 10));
      const existing = await tx.asset.findMany({
        where: { categoryId: category.id },
        select: { assetId: true },
      });
      let maxSeq = 0;
      for (const a of existing) {
        if (a.assetId.startsWith(prefix)) {
          const seq = parseInt(a.assetId.slice(prefix.length), 10);
          if (!isNaN(seq) && seq > maxSeq) maxSeq = seq;
        }
      }
      const newAssetId = `${prefix}${maxSeq + 1}`;

      await tx.stockItem.update({ where: { id: item.id }, data: { onHand: newOnHand } });

      const asset = await tx.asset.create({
        data: {
          assetId: newAssetId,
          categoryId: category.id,
          // ชื่อรายการในคลัง → ประเภทของทรัพย์สิน (itemType); ยี่ห้อ/รุ่น → ช่องยี่ห้อ/รุ่น
          itemType: item.name,
          deviceName: [item.brand, item.model].filter(Boolean).join(" ") || item.name,
          brand: item.brand,
          series: item.model,
          departmentId: input.departmentId ?? null,
          siteId: input.siteId ?? item.siteId ?? null,
          assignedTo: input.employeeId,
          assignedDate: input.txnDate ? new Date(input.txnDate) : new Date(),
          dateAdded: input.txnDate ? new Date(input.txnDate) : new Date(),
          purchasePrice: item.unitPrice,
          status: "active",
          remark: `แปลงจากคลังวัสดุสิ้นเปลือง (${item.name})`,
        },
      });

      await tx.assetMovement.create({
        data: {
          assetId: asset.id,
          movementType: "receive",
          movementDate: new Date(),
          performedByEmail: email,
          notes: "เพิ่มอุปกรณ์เข้าระบบ (แปลงจากคลังวัสดุสิ้นเปลือง)",
        },
      });
      await tx.assetMovement.create({
        data: {
          assetId: asset.id,
          movementType: "assign",
          toEmployeeId: input.employeeId,
          toDepartmentId: input.departmentId ?? null,
          movementDate: input.txnDate ? new Date(input.txnDate) : new Date(),
          performedByEmail: email,
          documentNo: input.documentNo ?? null,
          notes: input.note ?? "เบิกใช้ในองค์กร",
        },
      });

      await tx.stockTransaction.create({
        data: {
          stockItemId: item.id,
          txnType: "issue",
          quantity: 1,
          balanceAfter: newOnHand,
          employeeId: input.employeeId,
          departmentId: input.departmentId ?? null,
          performedByEmail: email,
          documentNo: input.documentNo ?? null,
          txnDate: input.txnDate ? new Date(input.txnDate) : new Date(),
          note: input.note ?? null,
          issueType: "internal",
          createdAssetId: asset.id,
          siteId: input.siteId ?? null,
          approverName: input.approverName?.trim() || null,
        },
      });

      // รับคืนของเก่าที่เสีย → ตั้งเป็นชำรุด (retired) + บันทึกประวัติ
      if (input.returnedOldAssetId) {
        const old = await tx.asset.findUnique({ where: { id: input.returnedOldAssetId } });
        if (old) {
          await tx.assetMovement.create({
            data: {
              assetId: old.id,
              movementType: "retire",
              fromEmployeeId: old.assignedTo,
              fromDepartmentId: old.departmentId,
              fromLocation: old.location,
              movementDate: input.txnDate ? new Date(input.txnDate) : new Date(),
              performedByEmail: email,
              documentNo: input.documentNo ?? null,
              notes: `นำมาคืน (เสีย) พร้อมเบิกของใหม่ ${asset.assetId}${input.returnedOldNote ? ` · ${input.returnedOldNote}` : ""}`,
            },
          });
          await tx.asset.update({ where: { id: old.id }, data: { status: "retired", assignedTo: null, assignedDate: null } });
        }
      }

      return newAssetId;
    });

    await syncLowStockAlert(input.stockItemId);
    revalidateStock(input.stockItemId);
    revalidatePath(`/assets/item/${newAssetId}`);
    revalidatePath("/defects");
    return { ok: true, createdAssetId: newAssetId };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Set an absolute on-hand count; logs the signed delta. */
export async function adjustStock(input: {
  stockItemId: number; newOnHand: number; note?: string | null;
}): Promise<ActionResult> {
  try {
    if (input.newOnHand < 0) return { ok: false, error: "ยอดคงเหลือต้องไม่ติดลบ" };
    const { email } = await getOperator();
    await prisma.$transaction(async (tx) => {
      const item = await tx.stockItem.findUniqueOrThrow({ where: { id: input.stockItemId } });
      const delta = input.newOnHand - item.onHand;
      await tx.stockItem.update({ where: { id: item.id }, data: { onHand: input.newOnHand } });
      await tx.stockTransaction.create({
        data: {
          stockItemId: item.id,
          txnType: "adjust",
          quantity: Math.abs(delta),
          balanceAfter: input.newOnHand,
          performedByEmail: email,
          note: input.note ?? `ปรับยอด (${delta >= 0 ? "+" : ""}${delta})`,
        },
      });
    });
    await syncLowStockAlert(input.stockItemId);
    revalidateStock(input.stockItemId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

async function moveStock(input: {
  stockItemId: number; quantity: number; delta: number;
  txnType: "receive" | "issue" | "return";
  employeeId?: number | null; recipientName?: string | null; departmentId?: number | null;
  documentNo?: string | null; txnDate?: string | null; note?: string | null;
}): Promise<ActionResult> {
  try {
    if (!input.quantity || input.quantity <= 0) return { ok: false, error: "จำนวนต้องมากกว่า 0" };
    const { email } = await getOperator();
    await prisma.$transaction(async (tx) => {
      // Re-read on-hand INSIDE the transaction to prevent oversell
      const item = await tx.stockItem.findUniqueOrThrow({ where: { id: input.stockItemId } });
      const newOnHand = item.onHand + input.delta;
      if (newOnHand < 0) {
        throw new Error(`ยอดคงเหลือไม่พอ (มี ${item.onHand} ${item.unit})`);
      }
      await tx.stockItem.update({ where: { id: item.id }, data: { onHand: newOnHand } });
      await tx.stockTransaction.create({
        data: {
          stockItemId: item.id,
          txnType: input.txnType,
          quantity: input.quantity,
          balanceAfter: newOnHand,
          employeeId: input.employeeId ?? null,
          recipientName: input.employeeId ? null : input.recipientName ?? null,
          departmentId: input.departmentId ?? null,
          performedByEmail: email,
          documentNo: input.documentNo ?? null,
          txnDate: input.txnDate ? new Date(input.txnDate) : new Date(),
          note: input.note ?? null,
        },
      });
    });
    await syncLowStockAlert(input.stockItemId);
    revalidateStock(input.stockItemId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Create or clear a low_stock alert based on current on-hand vs reorder level. */
async function syncLowStockAlert(stockItemId: number) {
  const item = await prisma.stockItem.findUnique({ where: { id: stockItemId } });
  if (!item) return;
  const low = item.reorderLevel > 0 && item.onHand <= item.reorderLevel;
  const existing = await prisma.alertNotification.findFirst({
    where: { stockItemId, alertType: "low_stock", isSent: false },
  });
  if (low && !existing) {
    await prisma.alertNotification.create({
      data: {
        alertType: "low_stock",
        stockItemId,
        alertDate: new Date(),
        daysBefore: 0,
      },
    });
  } else if (!low && existing) {
    await prisma.alertNotification.delete({ where: { id: existing.id } });
  }
}
