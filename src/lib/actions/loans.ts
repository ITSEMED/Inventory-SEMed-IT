"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { nextLoanNo, parseLoanRunning } from "@/lib/utils/loan-no";
import { assetHasLoanConflict } from "@/lib/queries/loan-conflicts";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
import { purgeMedia } from "@/lib/storage-cleanup";

export type ActionResult = { success: boolean; error?: string; id?: number };

function revalidateAll() {
  revalidatePath("/loans");
  revalidateTag("dashboard-alerts");
  revalidatePath("/today");
}

async function issueLoanNo(db: Prisma.TransactionClient, startDate: Date): Promise<string> {
  const buddhistYear = startDate.getFullYear() + 543;
  for (let attempt = 0; ; attempt++) {
    const latest = await db.assetLoan.findFirst({
      where: { loanNo: { startsWith: `LN-${buddhistYear}-` } },
      orderBy: { loanNo: "desc" },
      select: { loanNo: true },
    });
    const lastRunning = latest ? parseLoanRunning(latest.loanNo, buddhistYear) : 0;
    const loanNo = nextLoanNo(startDate.getFullYear(), lastRunning);
    const exists = await db.assetLoan.findUnique({ where: { loanNo }, select: { id: true } });
    if (!exists) return loanNo;
    if (attempt >= 4) throw new Error("ออกเลขที่ยืมไม่สำเร็จ กรุณาลองใหม่");
  }
}

/** IT สร้างรายการยืมให้เองโดยตรง (อนุมัติทันที) — ต่างจาก createLoanRequest ที่มาจากฟอร์มสาธารณะ (สถานะ requested รอตรวจ) */
export async function createLoanDirect(input: {
  assetId: number; borrowerName: string; borrowerSurname?: string | null; borrowerPhone?: string | null;
  departmentId?: number | null; purpose: string; startDate: string; endDate: string; note?: string | null;
}): Promise<ActionResult> {
  try {
    const op = await requireCap("asset:write");
    const borrowerName = input.borrowerName.trim();
    if (!borrowerName) return { success: false, error: "กรุณากรอกชื่อผู้ยืม" };
    const startDate = new Date(input.startDate);
    const endDate = new Date(input.endDate);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) return { success: false, error: "วันที่ไม่ถูกต้อง" };
    if (endDate < startDate) return { success: false, error: "วันคืนต้องไม่ก่อนวันเริ่มยืม" };

    // เช็คจองซ้อน + ออกเลขที่ + สร้างแถว ต้องอยู่ในทรานแซกชันเดียวกันแบบ Serializable
    // ไม่งั้นสองคนกดยืมเครื่องเดียวกัน+ช่วงเดียวกันพร้อมกัน จะเช็คผ่านทั้งคู่แล้ว insert ซ้อนกันได้จริง (race condition)
    let createdId: number;
    try {
      createdId = await prisma.$transaction(async (tx) => {
        const conflict = await assetHasLoanConflict(tx, input.assetId, startDate, endDate);
        if (conflict) throw new Error("เครื่องนี้ถูกจองในช่วงเวลาที่เลือกแล้ว");
        const loanNo = await issueLoanNo(tx, startDate);
        const created = await tx.assetLoan.create({
          data: {
            loanNo, assetId: input.assetId, borrowerName,
            borrowerSurname: input.borrowerSurname?.trim() || null,
            borrowerPhone: input.borrowerPhone?.trim() || null,
            departmentId: input.departmentId ?? null,
            purpose: input.purpose.trim(), startDate, endDate,
            status: "approved", note: input.note?.trim() || null, createdByEmail: op.email ?? null,
          },
          select: { id: true },
        });
        return created.id;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (e) {
      // P2034 = write conflict จาก serializable isolation — อีกฝั่งชนะไปเช็คไม่ทัน ให้ผู้ใช้ลองใหม่
      if ((e as { code?: string }).code === "P2034") {
        return { success: false, error: "มีคนกำลังจองเครื่องนี้พร้อมกัน กรุณาลองใหม่อีกครั้ง" };
      }
      return { success: false, error: (e as Error).message };
    }
    revalidateAll();
    return { success: true, id: createdId };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

async function setStatus(id: number, status: "approved" | "picked_up" | "returned" | "cancelled"): Promise<ActionResult> {
  const existing = await prisma.assetLoan.findUnique({ where: { id }, select: { id: true } });
  if (!existing) return { success: false, error: "ไม่พบรายการยืม" };
  await prisma.assetLoan.update({ where: { id }, data: { status } });
  revalidateAll();
  return { success: true };
}

export async function approveLoan(id: number): Promise<ActionResult> {
  try { await requireCap("asset:write"); return await setStatus(id, "approved"); }
  catch (e) { return { success: false, error: (e as Error).message }; }
}
export async function markLoanPickedUp(id: number): Promise<ActionResult> {
  try { await requireCap("asset:write"); return await setStatus(id, "picked_up"); }
  catch (e) { return { success: false, error: (e as Error).message }; }
}
export async function markLoanReturned(id: number): Promise<ActionResult> {
  try { await requireCap("asset:write"); return await setStatus(id, "returned"); }
  catch (e) { return { success: false, error: (e as Error).message }; }
}
export async function cancelLoan(id: number): Promise<ActionResult> {
  try { await requireCap("asset:write"); return await setStatus(id, "cancelled"); }
  catch (e) { return { success: false, error: (e as Error).message }; }
}

/** ตั้งค่าว่าเครื่องนี้ให้ยืมชั่วคราวได้ไหม — ใช้ทีละเครื่องหรือ bulk ก็ได้ (ส่ง assetIds หลายตัว) */
export async function setAssetsLoanable(assetIds: number[], isLoanable: boolean): Promise<ActionResult> {
  try {
    await requireCap("asset:write");
    if (assetIds.length === 0) return { success: false, error: "ไม่ได้เลือกเครื่อง" };
    await prisma.asset.updateMany({ where: { id: { in: assetIds } }, data: { isLoanable } });
    revalidateAll();
    // "/assets/item/[assetId]" คือ dynamic route pattern (assetId ในนี้คือรหัส asset แบบ string ไม่ใช่ id ตัวเลข
    // ที่เรามีอยู่ในมือ) — ส่งเป็น pattern + type "page" เพื่อ revalidate ทุกหน้าที่ match แทนการเดา path ผิด
    revalidatePath("/assets/item/[assetId]", "page");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function saveLoanSignature(id: number, signatureDataUrl: string): Promise<ActionResult> {
  try {
    await requireCap("asset:write");
    if (!signatureDataUrl.startsWith("data:image/png;base64,")) return { success: false, error: "รูปแบบลายเซ็นไม่ถูกต้อง" };
    const existing = await prisma.assetLoan.findUnique({ where: { id }, select: { signaturePath: true } });
    if (!existing) return { success: false, error: "ไม่พบรายการยืม" };
    const buffer = Buffer.from(signatureDataUrl.split(",")[1], "base64");
    const path = `loans/${id}/signature-${Date.now()}.png`;
    const admin = createAdminClient();
    const { error } = await admin.storage.from(MEDIA_BUCKET).upload(path, buffer, { contentType: "image/png", upsert: false });
    if (error) return { success: false, error: error.message };
    try {
      await prisma.assetLoan.update({ where: { id }, data: { signaturePath: path } });
    } catch (e) {
      await purgeMedia([path]); // DB เขียนไม่สำเร็จ — ลบไฟล์ที่เพิ่งอัปโหลดทิ้ง กันไฟล์กำพร้า
      throw e;
    }
    if (existing.signaturePath) await purgeMedia([existing.signaturePath]); // ลบลายเซ็นเก่าทิ้ง (ไม่งั้นเซ็นซ้ำกี่ครั้งก็สะสมไฟล์ค้าง)
    revalidateAll();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
