"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getOperator } from "./_session";

type ActionResult = { ok: boolean; error?: string };

function revalidateStock(id?: number) {
  revalidatePath("/stock");
  revalidatePath("/movements");
  if (id) revalidatePath(`/stock/${id}`);
}

// ─── Create / update item ─────────────────────────────────────────────────────
export async function createStockItem(input: {
  name: string;
  sku?: string | null;
  categoryId?: number | null;
  unit?: string;
  reorderLevel?: number;
  location?: string | null;
  unitPrice?: number | null;
  initialQty?: number;
}): Promise<ActionResult & { id?: number }> {
  try {
    if (!input.name?.trim()) return { ok: false, error: "ต้องระบุชื่อรายการ" };
    const { email } = await getOperator();
    const item = await prisma.$transaction(async (tx) => {
      const created = await tx.stockItem.create({
        data: {
          name: input.name.trim(),
          sku: input.sku || null,
          categoryId: input.categoryId ?? null,
          unit: input.unit || "ชิ้น",
          reorderLevel: input.reorderLevel ?? 0,
          location: input.location || null,
          unitPrice: input.unitPrice ?? null,
          onHand: input.initialQty && input.initialQty > 0 ? input.initialQty : 0,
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
  data: { name?: string; sku?: string | null; unit?: string; reorderLevel?: number; location?: string | null; unitPrice?: number | null; isActive?: boolean };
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
  stockItemId: number; quantity: number; employeeId?: number | null; departmentId?: number | null;
  documentNo?: string | null; txnDate?: string | null; note?: string | null;
}): Promise<ActionResult> {
  return moveStock({ ...input, txnType: "issue", delta: -Math.abs(input.quantity) });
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
  employeeId?: number | null; departmentId?: number | null;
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
