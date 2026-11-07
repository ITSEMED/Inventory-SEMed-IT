"use server";

import { revalidatePath, updateTag } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { nextLoanNo, parseLoanRunning } from "@/lib/utils/loan-no";
import { assetHasLoanConflict, LOANABLE_ASSET_STATUSES } from "@/lib/queries/loan-conflicts";
import { reservationBlockedReason } from "@/lib/onboarding/reserve-guard";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
import { purgeMedia } from "@/lib/storage-cleanup";
import { validateExtension } from "@/lib/loan-extension";
import { generateTrackToken } from "@/lib/track-token-server";
import { CUSTODY_LABELS, LOAN_CONDITION_LABEL, type LoanCustodyPhase } from "@/lib/loans/custody-labels";
import { LOOKUP_TAGS } from "@/lib/lookups";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";

export type ActionResult = { success: boolean; error?: string; id?: number };
export type LoanConditionGrade = "good" | "minor_flaw" | "damaged";
/** reason ใส่เฉพาะตอน included=false (ของไม่ครบตอนคืน) — ไม่บังคับที่ระดับ type เพราะ handover ไม่มีเหตุผลให้กรอก */
export type LoanAccessoryItem = { name: string; included: boolean; reason?: string };

export type LoanCustodyInput = {
  at: string;
  byEmployeeId: number | null;
  by: string;
  toEmployeeId: number | null;
  to: string;
  condition: LoanConditionGrade;
  note?: string | null;
  accessories: LoanAccessoryItem[];
  signatureDataUrl?: string | null;
};

function revalidateAll() {
  revalidatePath("/loans");
  // "/loans/[loanNo]" คือ dynamic route pattern — revalidatePath("/loans") ไม่ครอบถึงหน้ารายใบ
  revalidatePath("/loans/[loanNo]", "page");
  updateTag("dashboard-alerts");
  revalidatePath("/today");
}

/** ลง audit ของใบยืม — entity "loan" อ้างด้วยเลขที่ใบ (เดิมการสร้าง/อนุมัติ/ยกเลิก/ส่งมอบ/รับคืน/ต่ออายุ/แก้ไข ไม่ลง audit เลย) */
async function auditLoan(id: number, action: "create" | "update", summary: string, byEmail: string | null | undefined) {
  const loan = await prisma.assetLoan.findUnique({ where: { id }, select: { loanNo: true } });
  await logAudit({ entity: "loan", entityId: id, entityRef: loan?.loanNo ?? null, action, summary, byEmail: byEmail ?? null });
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
    const op = await requireCap("asset:create");
    const borrowerName = input.borrowerName.trim();
    if (!borrowerName) return { success: false, error: "กรุณากรอกชื่อผู้ยืม" };
    const startDate = new Date(input.startDate);
    const endDate = new Date(input.endDate);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) return { success: false, error: "วันที่ไม่ถูกต้อง" };
    if (endDate < startDate) return { success: false, error: "วันคืนต้องไม่ก่อนวันเริ่มยืม" };
    // กติกาเดียวกับฟอร์มสาธารณะ (/api/loan-request) — เครื่องต้องเปิดให้ยืมและยังใช้งาน/สำรองอยู่
    // เดิมไม่เช็ค เรียก action ตรงสร้างใบยืมให้เครื่องที่ส่งซ่อม/ปลดระวาง/โอนออกไปแล้วได้
    const asset = await prisma.asset.findUnique({ where: { id: input.assetId }, select: { isLoanable: true, status: true } });
    if (!asset) return { success: false, error: "ไม่พบอุปกรณ์นี้" };
    if (!asset.isLoanable || !(LOANABLE_ASSET_STATUSES as readonly string[]).includes(asset.status)) {
      return { success: false, error: "เครื่องนี้ไม่ได้เปิดให้ยืม หรือไม่อยู่ในสถานะที่ยืมได้" };
    }
    // ใบที่ IT คีย์เองได้สถานะ "อนุมัติแล้ว" ทันที — คนคีย์คือผู้อนุมัติ ต้องบันทึกไว้ให้ดูย้อนหลังได้ว่าใครอนุมัติ เมื่อไร
    // (เดิมไม่บันทึก เส้นเวลาของใบขึ้น "ไม่ได้บันทึกเวลา" และช่องผู้อนุมัติในใบพิมพ์ว่าง — ผู้ใช้สั่ง 2569-10-08)
    const approver = op.email ? await prisma.employee.findUnique({ where: { email: op.email }, select: { id: true } }) : null;

    let createdId: number;
    try {
      // ต้องออก trackToken ให้เหมือนใบที่มาจากฟอร์มสาธารณะ — ไม่งั้นใบที่ IT คีย์เองจะ
      // แชร์ลิงก์ติดตาม (/track-loan/[token]) ไม่ได้ และค้นด้วยรหัสที่หน้า /service ไม่เจอ
      // (ทั้งสองที่ lookup ด้วย trackToken/requestGroupToken เท่านั้น) — retry เผื่อ token ชนกัน
      createdId = await (async () => {
        for (let attempt = 0; ; attempt++) {
          const trackToken = generateTrackToken();
          try {
            return await prisma.$transaction(async (tx) => {
              const conflict = await assetHasLoanConflict(tx, input.assetId, startDate, endDate);
              if (conflict) throw new Error("เครื่องนี้ถูกจองในช่วงเวลาที่เลือกแล้ว");
              // ใบยืมไม่ผูกผู้ยืมกับ Employee → เครื่องที่จองไว้ให้พนักงานใหม่ ยืมไม่ได้เลย (ส่ง null)
              const reserved = await reservationBlockedReason(tx, input.assetId, null);
              if (reserved) throw new Error(reserved);
              const loanNo = await issueLoanNo(tx, startDate);
              const created = await tx.assetLoan.create({
                data: {
                  loanNo, trackToken, assetId: input.assetId, borrowerName,
                  borrowerSurname: input.borrowerSurname?.trim() || null,
                  borrowerPhone: input.borrowerPhone?.trim() || null,
                  departmentId: input.departmentId ?? null,
                  purpose: input.purpose.trim(), startDate, endDate,
                  status: "approved", note: input.note?.trim() || null, createdByEmail: op.email ?? null,
                  approvedByEmployeeId: approver?.id ?? null, approvedByName: op.name ?? op.email ?? null, approvedAt: new Date(),
                },
                select: { id: true },
              });
              return created.id;
            }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
          } catch (e) {
            // P2002 = trackToken ชน (unique) → สุ่มใหม่ ส่วน error อื่นโยนต่อให้ตัวข้างนอกจัดการ
            if (attempt < 5 && (e as { code?: string }).code === "P2002") continue;
            throw e;
          }
        }
      })();
    } catch (e) {
      if ((e as { code?: string }).code === "P2034") {
        return { success: false, error: "มีคนกำลังจองเครื่องนี้พร้อมกัน กรุณาลองใหม่อีกครั้ง" };
      }
      return { success: false, error: (e as Error).message };
    }
    await auditLoan(createdId, "create", `สร้างรายการยืม (IT คีย์เอง) ผู้ยืม ${borrowerName} ${input.startDate}–${input.endDate}`, op.email);
    revalidateAll();
    return { success: true, id: createdId };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

async function setStatus(id: number, status: "approved" | "cancelled", byEmail?: string | null): Promise<ActionResult> {
  const existing = await prisma.assetLoan.findUnique({ where: { id }, select: { id: true, status: true } });
  if (!existing) return { success: false, error: "ไม่พบรายการยืม" };
  // ยกเลิกได้เฉพาะก่อนรับเครื่องจริง — ไม่งั้นยกเลิกใบที่รับเครื่องไปแล้ว/คืนแล้ว/ยกเลิกไปแล้วซ้ำได้เงียบๆ
  if (status === "cancelled" && !["requested", "approved"].includes(existing.status)) {
    return { success: false, error: "ยกเลิกได้เฉพาะรายการที่ยังไม่ได้รับเครื่อง" };
  }
  // เขียนแบบมีเงื่อนไขสถานะเดิม (เช็ค-แล้ว-เขียนในคำสั่งเดียว) — ระหว่างอ่านกับเขียนอาจมีคนส่งมอบ/ยกเลิกไปแล้ว
  const res = await prisma.assetLoan.updateMany({
    where: { id, status: status === "cancelled" ? { in: ["requested", "approved"] } : existing.status },
    data: { status },
  });
  if (res.count === 0) return { success: false, error: "สถานะของใบนี้เพิ่งเปลี่ยน — กรุณารีเฟรชหน้าแล้วลองใหม่" };
  await auditLoan(id, "update", status === "cancelled" ? `ยกเลิกใบยืม (เดิม ${existing.status})` : "อนุมัติคำขอยืม", byEmail);
  revalidateAll();
  return { success: true };
}

export async function approveLoan(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("asset:update");
    const existing = await prisma.assetLoan.findUnique({ where: { id }, select: { id: true, status: true } });
    if (!existing) return { success: false, error: "ไม่พบรายการยืม" };
    // กันอนุมัติซ้ำ — เดิมไม่เช็คสถานะก่อนแตะเลย ถ้าสองคนกดอนุมัติพร้อมกัน (คนละแท็บ) คนหลังจะเขียนทับ
    // ชื่อ/เวลาผู้อนุมัติของคนแรกแบบเงียบๆ โดยไม่มี error เตือนใครเลย (ต่างจาก markLoanPickedUp/markLoanReturned
    // ที่เช็ค status ก่อนอยู่แล้ว จุดนี้หลุดไปจุดเดียว)
    if (existing.status !== "requested") return { success: false, error: "ใบนี้ไม่ได้อยู่ในสถานะรออนุมัติแล้ว — อาจมีคนอนุมัติ/ยกเลิกไปก่อนหน้า" };
    // เดิมเขียนแค่ status ไม่เคยบันทึกว่าใครอนุมัติ — ทำให้พิมพ์ใบยืมไม่มีชื่อผู้อนุมัติให้แสดง
    const approverEmployee = op.email ? await prisma.employee.findUnique({ where: { email: op.email }, select: { id: true } }) : null;
    // where มีสถานะเดิมด้วย — สองคนกดพร้อมกัน คนหลังได้ count 0 แทนการเขียนทับชื่อผู้อนุมัติคนแรก
    const res = await prisma.assetLoan.updateMany({
      where: { id, status: "requested" },
      data: {
        status: "approved",
        approvedByEmployeeId: approverEmployee?.id ?? null,
        approvedByName: op.name ?? null,
        approvedAt: new Date(),
      },
    });
    if (res.count === 0) return { success: false, error: "ใบนี้ไม่ได้อยู่ในสถานะรออนุมัติแล้ว — อาจมีคนอนุมัติ/ยกเลิกไปก่อนหน้า" };
    await auditLoan(id, "update", "อนุมัติคำขอยืม", op.email);
    revalidateAll();
    return { success: true };
  } catch (e) { return { success: false, error: (e as Error).message }; }
}
export async function cancelLoan(id: number): Promise<ActionResult> {
  try { const op = await requireCap("asset:update"); return await setStatus(id, "cancelled", op.email); }
  catch (e) { return { success: false, error: (e as Error).message }; }
}

/** อัปโหลดลายเซ็น (ถ้ามี) แล้วคืน path — ใช้ร่วมกันทั้ง handover/return, คืน null เงียบๆ ถ้าไม่ได้เซ็นหรือฟอร์แมตผิด */
async function uploadCustodySignature(loanId: number, phase: "handover" | "returned", dataUrl: string | null | undefined): Promise<string | null> {
  if (!dataUrl?.startsWith("data:image/png;base64,")) return null;
  const buffer = Buffer.from(dataUrl.split(",")[1], "base64");
  const path = `loans/${loanId}/${phase}-signature-${Date.now()}.png`;
  const admin = createAdminClient();
  const { error } = await admin.storage.from(MEDIA_BUCKET).upload(path, buffer, { contentType: "image/png", upsert: false });
  return error ? null : path;
}

function validateCustodyInput(input: LoanCustodyInput, phase: LoanCustodyPhase): string | null {
  // ใช้คำชุดเดียวกับที่ผู้ใช้เห็นบนฟอร์ม — เดิมเป็นคำควบ "ผู้ส่งมอบ/ผู้รับคืน" ที่ไม่ตรงกับช่องใด ๆ บนจอ
  const L = CUSTODY_LABELS[phase];
  if (!input.by.trim()) return `กรุณาเลือก${L.by}`;
  if (!input.to.trim()) return `กรุณาเลือก${L.to}`;
  const at = new Date(input.at);
  if (Number.isNaN(at.getTime())) return "วันที่ไม่ถูกต้อง";
  return null;
}

/** ขั้น "รับเครื่องแล้ว" (approved → picked_up) พร้อมข้อมูลส่งมอบเต็มชุด */
export async function markLoanPickedUp(id: number, input: LoanCustodyInput): Promise<ActionResult> {
  try {
    const op = await requireCap("asset:update");
    const err = validateCustodyInput(input, "handover");
    if (err) return { success: false, error: err };
    const existing = await prisma.assetLoan.findUnique({ where: { id }, select: { id: true, status: true, assetId: true } });
    if (!existing) return { success: false, error: "ไม่พบรายการยืม" };
    if (existing.status !== "approved") return { success: false, error: "ใบนี้ต้องอนุมัติก่อนถึงจะส่งมอบได้" };
    // ใบที่อนุมัติไว้ก่อนเครื่องถูกจองให้พนักงานใหม่ — ส่งมอบได้เฉพาะให้คนที่จองไว้เอง
    const reserved = await reservationBlockedReason(prisma, existing.assetId, input.toEmployeeId);
    if (reserved) return { success: false, error: reserved };

    const signaturePath = await uploadCustodySignature(id, "handover", input.signatureDataUrl);
    if (input.signatureDataUrl && !signaturePath) {
      return { success: false, error: "อัปโหลดลายเซ็นไม่สำเร็จ กรุณาลองใหม่" };
    }
    try {
      // where มีสถานะเดิม — ระหว่างเช็คกับเขียนอาจมีคนยกเลิก/ส่งมอบไปแล้ว (กันเขียนทับข้อมูลส่งมอบของคนแรก)
      const res = await prisma.assetLoan.updateMany({
        where: { id, status: "approved" },
        data: {
          status: "picked_up",
          handoverAt: new Date(input.at),
          handoverByEmployeeId: input.byEmployeeId, handoverByName: input.by.trim(),
          handoverToEmployeeId: input.toEmployeeId, handoverToName: input.to.trim(),
          handoverCondition: input.condition,
          handoverNote: input.note?.trim() || null,
          handoverAccessories: input.accessories,
          handoverSignaturePath: signaturePath,
        },
      });
      if (res.count === 0) throw new Error("สถานะของใบนี้เพิ่งเปลี่ยน — กรุณารีเฟรชหน้าแล้วลองใหม่");
    } catch (e) {
      if (signaturePath) await purgeMedia([signaturePath]).catch((purgeErr) => console.error("purgeMedia cleanup failed", purgeErr));
      return { success: false, error: (e as Error).message };
    }
    await auditLoan(id, "update", `ส่งมอบเครื่องให้ ${input.to.trim()} สภาพ${LOAN_CONDITION_LABEL[input.condition]}`, op.email);
    revalidateAll();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ขั้น "คืนแล้ว" (picked_up → returned) พร้อมข้อมูลรับคืนเต็มชุด */
export async function markLoanReturned(id: number, input: LoanCustodyInput): Promise<ActionResult> {
  try {
    const op = await requireCap("asset:update");
    const err = validateCustodyInput(input, "returned");
    if (err) return { success: false, error: err };
    // ของที่ไม่ครบตอนคืนต้องมีเหตุผลกำกับเสมอ — เช็คซ้ำฝั่ง server กันเคส client ข้ามการตรวจ
    const missingNoReason = input.accessories.find((a) => !a.included && !a.reason?.trim());
    if (missingNoReason) return { success: false, error: `กรุณาระบุเหตุผลที่ไม่ได้คืน "${missingNoReason.name}"` };
    const existing = await prisma.assetLoan.findUnique({ where: { id }, select: { id: true, status: true } });
    if (!existing) return { success: false, error: "ไม่พบรายการยืม" };
    if (existing.status !== "picked_up") return { success: false, error: "ใบนี้ต้องอยู่ระหว่างยืมก่อนถึงจะรับคืนได้" };

    const signaturePath = await uploadCustodySignature(id, "returned", input.signatureDataUrl);
    if (input.signatureDataUrl && !signaturePath) {
      return { success: false, error: "อัปโหลดลายเซ็นไม่สำเร็จ กรุณาลองใหม่" };
    }
    try {
      // where มีสถานะเดิม — กันรับคืนซ้ำสองแท็บเขียนทับข้อมูลรับคืนของคนแรก
      const res = await prisma.assetLoan.updateMany({
        where: { id, status: "picked_up" },
        data: {
          status: "returned",
          returnedAt: new Date(input.at),
          returnedByEmployeeId: input.byEmployeeId, returnedByName: input.by.trim(),
          returnedToEmployeeId: input.toEmployeeId, returnedToName: input.to.trim(),
          returnedCondition: input.condition,
          returnedNote: input.note?.trim() || null,
          returnedAccessories: input.accessories,
          returnedSignaturePath: signaturePath,
        },
      });
      if (res.count === 0) throw new Error("สถานะของใบนี้เพิ่งเปลี่ยน — กรุณารีเฟรชหน้าแล้วลองใหม่");
    } catch (e) {
      if (signaturePath) await purgeMedia([signaturePath]).catch((purgeErr) => console.error("purgeMedia cleanup failed", purgeErr));
      return { success: false, error: (e as Error).message };
    }
    await auditLoan(id, "update", `รับเครื่องคืนจาก ${input.to.trim()} สภาพ${LOAN_CONDITION_LABEL[input.condition]}`, op.email);
    revalidateAll();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ตั้งค่าว่าเครื่องนี้ให้ยืมชั่วคราวได้ไหม — ใช้ทีละเครื่องหรือ bulk ก็ได้ (ส่ง assetIds หลายตัว) */
export async function setAssetsLoanable(assetIds: number[], isLoanable: boolean): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    if (assetIds.length === 0) return { success: false, error: "ไม่ได้เลือกเครื่อง" };
    // ลง audit เฉพาะเครื่องที่ค่าเปลี่ยนจริง (เลือกหลายเครื่องแล้วบางเครื่องเปิดอยู่แล้ว ไม่นับเป็นการแก้)
    const changed = await prisma.asset.findMany({ where: { id: { in: assetIds }, isLoanable: !isLoanable }, select: { id: true, assetId: true } });
    await prisma.asset.updateMany({ where: { id: { in: assetIds } }, data: { isLoanable } });
    await Promise.all(changed.map((a) => logAudit({ entity: "asset", entityId: a.id, entityRef: a.assetId, action: "update", byEmail: email, summary: isLoanable ? "เปิดให้ยืมได้" : "ปิดไม่ให้ยืม" })));
    revalidateAll();
    revalidatePath("/assets/item/[assetId]", "page");
    // หน้ารายการอุปกรณ์ครอบด้วย unstable_cache — revalidatePath ไม่ล้าง Data Cache ให้
    updateTag(PAGE_CACHE_TAGS.assets);
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** แก้รายการของแถมเริ่มต้นของเครื่อง (ใบยืมที่สร้างไปแล้วเก็บสำเนาของตัวเอง ไม่เปลี่ยนตามอันนี้) */
export async function setAssetLoanAccessories(assetId: number, items: string[]): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    const cleaned = items.map((s) => s.trim()).filter(Boolean);
    const asset = await prisma.asset.update({ where: { id: assetId }, data: { loanAccessories: cleaned }, select: { assetId: true } });
    await logAudit({ entity: "asset", entityId: assetId, entityRef: asset.assetId, action: "update", byEmail: email, summary: cleaned.length > 0 ? `ของที่ส่งไปพร้อมเครื่องตอนให้ยืม: ${cleaned.join(", ").slice(0, 200)}` : "ล้างรายการของที่ส่งไปพร้อมเครื่องตอนให้ยืม" });
    updateTag(LOOKUP_TAGS.loanAccessories);
    revalidatePath("/assets/item/[assetId]", "page");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/**
 * ต่ออายุการยืม — ขยายกำหนดคืนโดยไม่ต้องปิดใบแล้วเปิดใหม่
 *
 * เคสจริง: ยืม 1–2 ส.ค. แล้วงานไม่เสร็จทันวันที่ 2 ของเดิมทำได้อย่างเดียวคือปล่อยให้เลยกำหนด
 * ค้างเป็นรายการแดงไปเรื่อย ๆ ทั้งที่ทุกฝ่ายรู้และตกลงกันแล้ว
 *
 * `endDate` ยังเป็น "กำหนดปัจจุบัน" ที่ทุกหน้าอ่าน (รวมหน้าติดตามสาธารณะและ alert เกินกำหนด)
 * ส่วน `loan_extensions` เก็บว่ามันมาถึงจุดนี้ได้ยังไง — ห้ามแก้ endDate ทับเงียบ ๆ โดยไม่ลงแถว
 */
export async function extendLoan(input: { id: number; newEndDate: string; reason: string }): Promise<ActionResult> {
  try {
    const op = await requireCap("asset:update");
    const reason = input.reason.trim();
    const newEnd = new Date(input.newEndDate);

    try {
    await prisma.$transaction(async (tx) => {
      const loan = await tx.assetLoan.findUniqueOrThrow({
        where: { id: input.id },
        select: { id: true, loanNo: true, assetId: true, status: true, startDate: true, endDate: true },
      });

      const check = validateExtension({ status: loan.status, currentEnd: loan.endDate, newEnd, reason });
      if (!check.ok) throw new Error(check.error);

      // เครื่องอาจถูกคนอื่นจองต่อในช่วงที่จะขยายไป — ต้องเช็คก่อนเสมอ
      // ต้องอยู่ใน Serializable ไม่งั้นสองคำขอพร้อมกันเช็คผ่านทั้งคู่แล้วเขียนทับกัน
      if (await assetHasLoanConflict(tx, loan.assetId, loan.startDate, newEnd, loan.id)) {
        throw new Error("ช่วงที่ขอต่อชนกับการจองอื่นของเครื่องนี้ — เลือกวันที่สั้นลง หรือยกเลิกการจองที่ชนก่อน");
      }

      await tx.assetLoan.update({ where: { id: loan.id }, data: { endDate: newEnd } });
      await tx.loanExtension.create({
        data: { loanId: loan.id, previousEnd: loan.endDate, newEnd, reason, extendedByEmail: op.email },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (e) {
      if ((e as { code?: string }).code === "P2034") return { success: false, error: "มีคนกำลังแก้การยืมหรือจองเครื่องนี้พร้อมกัน กรุณาลองใหม่อีกครั้ง" };
      throw e;
    }

    await auditLoan(input.id, "update", `ต่ออายุการยืมถึง ${input.newEndDate} — ${reason}`, op.email);
    revalidateAll();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** สถานะที่ยังเปลี่ยนวันยืม-คืนในใบได้ตรง ๆ — รับเครื่องไปแล้วต้องใช้ "ต่ออายุ" (extendLoan) ที่เก็บประวัติแยก */
const DATE_EDITABLE_STATUSES = ["requested", "approved"] as const;

/**
 * แก้ไขข้อมูลผู้ยืม/วัตถุประสงค์/หมายเหตุ และวันยืม-คืน — เดิมกรอกได้แค่ตอนสร้างใบยืม (createLoanDirect)
 * แล้วไม่มีที่ไหนแก้ทีหลังได้เลย พิมพ์ชื่อ/เบอร์/วันผิดต้องยกเลิกใบแล้วสร้างใหม่ทั้งใบ
 * วันที่: ส่งมาเฉพาะใบที่รออนุมัติ/อนุมัติแล้วแต่ยังไม่รับเครื่อง (ผู้ใช้สั่ง 2569-10-24) — เช็คชนคิวอื่นของเครื่องเดียวกัน
 * ใน transaction แบบ Serializable เหมือน createLoanDirect · ไม่แตะ assetId/สถานะ
 */
export async function updateLoanBorrower(input: {
  id: number;
  borrowerName: string; borrowerSurname?: string | null; borrowerPhone?: string | null;
  departmentId?: number | null; purpose: string; note?: string | null;
  startDate?: string; endDate?: string;
}): Promise<ActionResult> {
  try {
    const op = await requireCap("asset:update");
    const borrowerName = input.borrowerName.trim();
    if (!borrowerName) return { success: false, error: "กรุณากรอกชื่อผู้ยืม" };
    const purpose = input.purpose.trim();
    if (!purpose) return { success: false, error: "กรุณาระบุงานที่ใช้" };
    const wantsDates = !!(input.startDate || input.endDate);
    const startDate = input.startDate ? new Date(input.startDate) : null;
    const endDate = input.endDate ? new Date(input.endDate) : null;
    if (wantsDates) {
      if (!startDate || !endDate || Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) return { success: false, error: "วันที่ไม่ถูกต้อง" };
      if (endDate < startDate) return { success: false, error: "วันคืนต้องไม่ก่อนวันเริ่มยืม" };
    }
    const iso = (d: Date) => d.toISOString().slice(0, 10);

    let dateNote = "";
    try {
      await prisma.$transaction(async (tx) => {
        const loan = await tx.assetLoan.findUnique({ where: { id: input.id }, select: { assetId: true, status: true, startDate: true, endDate: true } });
        if (!loan) throw new Error("ไม่พบรายการยืม");
        let dates: { startDate: Date; endDate: Date } | undefined;
        if (wantsDates && startDate && endDate && (iso(startDate) !== iso(loan.startDate) || iso(endDate) !== iso(loan.endDate))) {
          if (!(DATE_EDITABLE_STATUSES as readonly string[]).includes(loan.status)) {
            throw new Error(loan.status === "picked_up" ? "รับเครื่องไปแล้ว — เลื่อนกำหนดคืนด้วยปุ่ม \"ต่ออายุการยืม\"" : "ใบนี้ปิดแล้ว แก้วันที่ไม่ได้");
          }
          if (await assetHasLoanConflict(tx, loan.assetId, startDate, endDate, input.id)) {
            throw new Error("ช่วงวันที่ใหม่ชนกับคิวจองอื่นของเครื่องนี้");
          }
          dates = { startDate, endDate };
          dateNote = ` · เปลี่ยนวัน ${iso(loan.startDate)}–${iso(loan.endDate)} → ${iso(startDate)}–${iso(endDate)}`;
        }
        await tx.assetLoan.update({
          where: { id: input.id },
          data: {
            borrowerName,
            borrowerSurname: input.borrowerSurname?.trim() || null,
            borrowerPhone: input.borrowerPhone?.trim() || null,
            departmentId: input.departmentId ?? null,
            purpose,
            note: input.note?.trim() || null,
            ...dates,
          },
        });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (e) {
      if ((e as { code?: string }).code === "P2034") return { success: false, error: "มีคนกำลังจองเครื่องนี้พร้อมกัน กรุณาลองใหม่อีกครั้ง" };
      throw e;
    }
    await auditLoan(input.id, "update", `แก้ไขข้อมูลผู้ยืม/งานที่ใช้ (${borrowerName})${dateNote}`, op.email);
    revalidateAll();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
