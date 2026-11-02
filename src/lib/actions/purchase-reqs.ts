"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { parseDateInput, thTodayDate } from "@/lib/utils";
import { minEditableQty, pendingQty, validateLineResult } from "@/lib/budget/purchase-req.pure";
import { requireCap } from "./_session";
import { logAudit } from "./audit";

/** ทะเบียน PR ถึงฝ่ายจัดซื้อ (ADR 0027) — คนละเรื่องกับ procurement-requests.ts ที่เป็นคำขอเบิกจากคลัง */

type Result = { ok: true; id?: number } | { ok: false; error: string; fieldErrors?: Record<string, string> };

export type PurchaseReqInput = {
  id?: number;
  prNo?: string | null;
  requestDate: string;
  kind: "goods" | "service";
  categoryId: number;
  note?: string | null;
  lines: { id?: number; itemName: string; quantity: number; unit?: string | null }[];
};

const ref = (r: { prNo: string | null; requestDate: Date }) => r.prNo || `PR วันที่ ${r.requestDate.toISOString().slice(0, 10)}`;
const fail = (e: unknown): Result => ({ ok: false, error: (e as Error).message });

function done() {
  revalidatePath("/budget", "layout");
}

function validateHeader(input: PurchaseReqInput): string | null {
  if (!parseDateInput(input.requestDate)) return "กรุณาระบุวันที่ส่งจัดซื้อ";
  if (!input.categoryId) return "กรุณาเลือกหมวดงบ";
  if (input.kind !== "goods" && input.kind !== "service") return "ประเภทไม่ถูกต้อง";
  if (input.lines.length === 0) return "ต้องมีอย่างน้อย 1 รายการ";
  for (const l of input.lines) {
    if (!l.itemName.trim()) return "กรุณาระบุชื่อรายการให้ครบ";
    if (!Number.isInteger(l.quantity) || l.quantity < 1) return `จำนวนของ "${l.itemName.trim()}" ต้องเป็นจำนวนเต็มตั้งแต่ 1`;
  }
  return null;
}

export async function savePurchaseReq(input: PurchaseReqInput): Promise<Result> {
  try {
    const op = await requireCap(input.id ? "budget:update" : "budget:create");
    const bad = validateHeader(input);
    if (bad) return { ok: false, error: bad };
    const requestDate = parseDateInput(input.requestDate)!;
    const header = {
      prNo: input.prNo?.trim() || null, requestDate, kind: input.kind, categoryId: input.categoryId,
      fiscalYearBE: requestDate.getUTCFullYear() + 543, note: input.note?.trim() || null,
    };

    if (!input.id) {
      const row = await prisma.purchaseRequisition.create({
        data: {
          ...header, createdByEmail: op.email,
          items: { create: input.lines.map((l, i) => ({ lineNo: i + 1, itemName: l.itemName.trim(), quantity: l.quantity, unit: l.unit?.trim() || null })) },
        },
      });
      await logAudit({ entity: "purchase_requisition", entityId: row.id, entityRef: ref(row), action: "create", byEmail: op.email, summary: `ลงใบ PR ${ref(row)} ${input.lines.length} รายการ` });
      done();
      return { ok: true, id: row.id };
    }

    const existing = await prisma.purchaseRequisition.findFirst({ where: { id: input.id, deletedAt: null }, include: { items: true } });
    if (!existing) return { ok: false, error: "ไม่พบใบ PR" };
    const keepIds = new Set(input.lines.flatMap((l) => (l.id ? [l.id] : [])));
    const removed = existing.items.filter((i) => !keepIds.has(i.id));
    const withResult = removed.find((i) => i.receivedQty > 0 || i.rejectedQty > 0);
    if (withResult) return { ok: false, error: `ลบ "${withResult.itemName}" ไม่ได้ เพราะลงผลไปแล้ว` };
    for (const l of input.lines) {
      if (!l.id) continue;
      const cur = existing.items.find((i) => i.id === l.id);
      if (!cur) return { ok: false, error: "รายการในใบเปลี่ยนไปแล้ว กรุณาเปิดใบใหม่" };
      if (l.quantity < minEditableQty(cur)) return { ok: false, error: `จำนวนของ "${cur.itemName}" ต้องไม่น้อยกว่า ${minEditableQty(cur)} เพราะลงผลไปแล้ว` };
    }
    await prisma.$transaction(async (tx) => {
      await tx.purchaseRequisition.update({ where: { id: input.id }, data: header });
      await tx.purchaseRequisitionItem.deleteMany({ where: { id: { in: removed.map((i) => i.id) } } });
      // ย้ายเลขลำดับไปช่วงติดลบก่อน ไม่งั้นสลับลำดับแล้วชน @@unique([requisitionId, lineNo])
      for (const i of existing.items) if (keepIds.has(i.id)) await tx.purchaseRequisitionItem.update({ where: { id: i.id }, data: { lineNo: -i.id } });
      for (const [idx, l] of input.lines.entries()) {
        const data = { lineNo: idx + 1, itemName: l.itemName.trim(), quantity: l.quantity, unit: l.unit?.trim() || null };
        if (l.id) await tx.purchaseRequisitionItem.update({ where: { id: l.id }, data });
        else await tx.purchaseRequisitionItem.create({ data: { ...data, requisitionId: input.id! } });
      }
    }, { timeout: 60_000, maxWait: 15_000 });
    await logAudit({ entity: "purchase_requisition", entityId: input.id, entityRef: header.prNo ?? undefined, action: "update", byEmail: op.email, summary: `แก้ใบ PR ${ref({ ...header })} ${input.lines.length} รายการ` });
    done();
    return { ok: true, id: input.id };
  } catch (e) { return fail(e); }
}

async function loadLine(id: number) {
  return prisma.purchaseRequisitionItem.findFirst({ where: { id, requisition: { deletedAt: null } }, include: { requisition: { select: { id: true, prNo: true, requestDate: true } } } });
}

/** ลงผลของรายการ: จำนวนที่ได้ ราคา วันที่ได้ของ เลข PO · ได้ของแล้วไม่ระบุวัน = วันนี้ */
export async function recordPurchaseReqLine(input: { id: number; receivedQty: number; unitPrice: number | null; receivedDate?: string | null; poNo?: string | null }): Promise<Result> {
  try {
    const op = await requireCap("budget:update");
    const line = await loadLine(input.id);
    if (!line) return { ok: false, error: "ไม่พบรายการ" };
    const fieldErrors = validateLineResult({ quantity: line.quantity, rejectedQty: line.rejectedQty, receivedQty: input.receivedQty, unitPrice: input.unitPrice });
    const parsed = input.receivedDate ? parseDateInput(input.receivedDate) : null;
    if (parsed && parsed > thTodayDate()) fieldErrors.receivedDate = "วันที่ได้ของต้องไม่เกินวันนี้";
    if (Object.keys(fieldErrors).length > 0) return { ok: false, error: Object.values(fieldErrors)[0], fieldErrors };
    await prisma.purchaseRequisitionItem.update({
      where: { id: line.id },
      data: {
        receivedQty: input.receivedQty, unitPrice: input.unitPrice, poNo: input.poNo?.trim() || null,
        receivedDate: input.receivedQty > 0 ? parsed ?? line.receivedDate ?? thTodayDate() : null,
      },
    });
    await logAudit({ entity: "purchase_requisition", entityId: line.requisition.id, action: "update", byEmail: op.email, summary: `ลงผล "${line.itemName}" ใน ${ref(line.requisition)}: ได้ ${input.receivedQty}/${line.quantity}${input.unitPrice != null ? ` ราคา ${input.unitPrice}` : ""}` });
    done();
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** ปฏิเสธส่วนที่ยังค้างของรายการ — เหตุผลบังคับ */
export async function rejectPurchaseReqLine(id: number, reason: string): Promise<Result> {
  try {
    const op = await requireCap("budget:update");
    if (!reason?.trim()) return { ok: false, error: "กรุณาระบุเหตุผล" };
    const line = await loadLine(id);
    if (!line) return { ok: false, error: "ไม่พบรายการ" };
    const rest = pendingQty({ ...line, unitPrice: null });
    if (rest === 0) return { ok: false, error: "รายการนี้ไม่มีของค้างแล้ว" };
    await prisma.purchaseRequisitionItem.update({ where: { id }, data: { rejectedQty: line.rejectedQty + rest, rejectReason: reason.trim() } });
    await logAudit({ entity: "purchase_requisition", entityId: line.requisition.id, action: "update", byEmail: op.email, summary: `ปฏิเสธ "${line.itemName}" ${rest} ใน ${ref(line.requisition)}: ${reason.trim()}` });
    done();
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** ล้างการปฏิเสธ — กดผิดหรือจัดซื้อเปลี่ยนใจ ของกลับไปเป็น "ยังรอ" */
export async function clearPurchaseReqRejection(id: number): Promise<Result> {
  try {
    const op = await requireCap("budget:update");
    const line = await loadLine(id);
    if (!line) return { ok: false, error: "ไม่พบรายการ" };
    await prisma.purchaseRequisitionItem.update({ where: { id }, data: { rejectedQty: 0, rejectReason: null } });
    await logAudit({ entity: "purchase_requisition", entityId: line.requisition.id, action: "update", byEmail: op.email, summary: `ล้างการปฏิเสธ "${line.itemName}" ใน ${ref(line.requisition)}` });
    done();
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** ปฏิเสธทุกรายการที่ยังค้างในใบ (เช่น ผู้อนุมัติไม่อนุมัติทั้งใบ) */
export async function rejectOpenPurchaseReqLines(requisitionId: number, reason: string): Promise<Result> {
  try {
    const op = await requireCap("budget:update");
    if (!reason?.trim()) return { ok: false, error: "กรุณาระบุเหตุผล" };
    const req = await prisma.purchaseRequisition.findFirst({ where: { id: requisitionId, deletedAt: null }, include: { items: true } });
    if (!req) return { ok: false, error: "ไม่พบใบ PR" };
    const open = req.items.filter((i) => pendingQty({ ...i, unitPrice: null }) > 0);
    if (open.length === 0) return { ok: false, error: "ไม่มีรายการค้างแล้ว" };
    await prisma.$transaction(open.map((i) => prisma.purchaseRequisitionItem.update({
      where: { id: i.id }, data: { rejectedQty: i.quantity - i.receivedQty, rejectReason: reason.trim() },
    })));
    await logAudit({ entity: "purchase_requisition", entityId: req.id, action: "update", byEmail: op.email, summary: `ปฏิเสธ ${open.length} รายการที่ค้างใน ${ref(req)}: ${reason.trim()}` });
    done();
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function deletePurchaseReq(id: number): Promise<Result> {
  try {
    const op = await requireCap("budget:delete");
    const req = await prisma.purchaseRequisition.findFirst({ where: { id, deletedAt: null } });
    if (!req) return { ok: false, error: "ไม่พบใบ PR" };
    await prisma.purchaseRequisition.update({ where: { id }, data: { deletedAt: new Date() } });
    await logAudit({ entity: "purchase_requisition", entityId: id, action: "delete", byEmail: op.email, summary: `ลบใบ PR ${ref(req)}` });
    done();
    return { ok: true };
  } catch (e) { return fail(e); }
}
