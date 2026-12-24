"use server";

import { revalidatePath, updateTag } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdmin, requireCap } from "./_session";
import { logAudit } from "./audit";
import { nextLoanNo, parseLoanRunning } from "@/lib/utils/loan-no";
import { assetHasLoanConflict, LOANABLE_ASSET_STATUSES } from "@/lib/queries/loan-conflicts";
import { reservationBlockedReason } from "@/lib/onboarding/reserve-guard";
import { generateTrackToken } from "@/lib/track-token-server";
import { thTodayDate } from "@/lib/utils";
import { TABLET_CATEGORY_CODE, provisionTabletAsset } from "@/lib/tablet/provision";
import { buildCommandParams, isTabletCommand, TABLET_COMMANDS } from "@/lib/tablet/commands";
import { isFcmConfigured, sendFcmCommand } from "@/lib/tablet/fcm";
import { effectiveTabletName, tabletNameKey } from "@/lib/tablet/status.pure";
import { isTabletVisionConfigured, prepareVisionImage, readCheckoutPhotos } from "@/lib/tablet/vision";
import type { PhotoReading } from "@/lib/tablet/vision.pure";

export type TabletActionResult = { success: boolean; error?: string };

function revalidateTablets() {
  revalidatePath("/tablets");
  revalidatePath("/loans");
  revalidatePath("/loans/[loanNo]", "page");
  updateTag("dashboard-alerts");
}

const dateOf = (s: string) => new Date(`${s}T00:00:00.000Z`);
const isIsoDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(dateOf(s).getTime());

async function issueLoanNo(db: Prisma.TransactionClient, startDate: Date): Promise<string> {
  const buddhistYear = startDate.getUTCFullYear() + 543;
  for (let attempt = 0; ; attempt++) {
    const latest = await db.assetLoan.findFirst({ where: { loanNo: { startsWith: `LN-${buddhistYear}-` } }, orderBy: { loanNo: "desc" }, select: { loanNo: true } });
    const loanNo = nextLoanNo(startDate.getUTCFullYear(), latest ? parseLoanRunning(latest.loanNo, buddhistYear) : 0);
    const exists = await db.assetLoan.findUnique({ where: { loanNo }, select: { id: true } });
    if (!exists) return loanNo;
    if (attempt >= 4) throw new Error("ออกเลขที่ยืมไม่สำเร็จ กรุณาลองใหม่");
  }
}

async function auditLoanById(id: number, summary: string, email: string | null | undefined) {
  const loan = await prisma.assetLoan.findUnique({ where: { id }, select: { loanNo: true } });
  await logAudit({ entity: "loan", entityId: id, entityRef: loan?.loanNo ?? null, action: "update", summary, byEmail: email ?? null });
}

function opName(op: { name: string | null; email: string | null }): string {
  return op.name ?? op.email ?? "ไม่ระบุ";
}

// ─── 1) เบิก Tablet ──────────────────────────────────────────────────────────────

/**
 * เบิกแท็บเล็ตหลายเครื่องในคำขอเดียว = ใบยืม (AssetLoan) 1 ใบต่อเครื่อง ใช้ requestGroupToken ร่วมกัน
 * ข้ามขั้นอนุมัติ/ส่งมอบแยก — ผู้เบิกคือผู้ล็อกอิน เบิกแล้วถือว่าส่งมอบเลย (สถานะ picked_up) ตามขั้นตอนเดิมของงานแท็บเล็ต
 * ทั้งชุดเป็น transaction เดียว (Serializable) — เครื่องไหนไม่ว่าง/ถูกเบิกซ้อน = ไม่เบิกทั้งชุด
 */
export async function checkoutTablets(input: {
  company: string; assetIds: number[]; chargers: number; startDate: string; endDate: string; notes?: string | null;
}): Promise<TabletActionResult & { groupToken?: string; loanNos?: string[] }> {
  try {
    const op = await requireCap("asset:update");
    const company = input.company?.trim();
    if (!company) return { success: false, error: "กรุณากรอกบริษัท" };
    const assetIds = [...new Set(input.assetIds ?? [])];
    if (assetIds.length === 0) return { success: false, error: "กรุณาเลือกเครื่องอย่างน้อย 1 เครื่อง" };
    if (assetIds.length > 50) return { success: false, error: "เบิกได้ไม่เกิน 50 เครื่องต่อครั้ง" };
    if (!Number.isInteger(input.chargers) || input.chargers < 0 || input.chargers > 999) return { success: false, error: "จำนวนที่ชาร์จต้องเป็นตัวเลข 0 ขึ้นไป" };
    if (!isIsoDate(input.startDate) || !isIsoDate(input.endDate)) return { success: false, error: "วันที่ไม่ถูกต้อง" };
    const startDate = dateOf(input.startDate);
    const endDate = dateOf(input.endDate);
    if (endDate < startDate) return { success: false, error: "วันสิ้นสุดต้องไม่ก่อนวันเริ่ม" };
    const notes = input.notes?.trim() || null;
    const employee = op.email ? await prisma.employee.findUnique({ where: { email: op.email }, select: { id: true } }) : null;
    const groupToken = generateTrackToken();
    const accessories = input.chargers > 0 ? [{ name: `ที่ชาร์จ ${input.chargers} ชุด`, included: true }] : [];

    let created: { id: number; loanNo: string; assetCode: string }[];
    try {
      created = await prisma.$transaction(async (tx) => {
        const assets = await tx.asset.findMany({
          where: { id: { in: assetIds }, category: { code: TABLET_CATEGORY_CODE } },
          select: { id: true, assetId: true, status: true },
        });
        if (assets.length !== assetIds.length) throw new Error("มีเครื่องที่ไม่ใช่แท็บเล็ต หรือไม่พบในระบบ");
        const out: { id: number; loanNo: string; assetCode: string }[] = [];
        for (const a of assets) {
          if (!(LOANABLE_ASSET_STATUSES as readonly string[]).includes(a.status)) throw new Error(`เครื่อง ${a.assetId} ไม่ว่าง (ส่งซ่อม/รอตรวจสอบ/ปลดระวาง)`);
          if (await assetHasLoanConflict(tx, a.id, startDate, endDate)) throw new Error(`เครื่อง ${a.assetId} ถูกเบิกหรือจองในช่วงเวลานี้แล้ว`);
          const reserved = await reservationBlockedReason(tx, a.id, null);
          if (reserved) throw new Error(reserved);
          const loanNo = await issueLoanNo(tx, startDate);
          const row = await tx.assetLoan.create({
            data: {
              loanNo, assetId: a.id, borrowerName: company, purpose: notes ?? "เบิกใช้งาน Tablet", startDate, endDate,
              status: "picked_up", requestGroupToken: groupToken, note: notes, createdByEmail: op.email ?? null,
              approvedByEmployeeId: employee?.id ?? null, approvedByName: opName(op), approvedAt: new Date(),
              handoverAt: thTodayDate(), handoverByEmployeeId: employee?.id ?? null, handoverByName: opName(op),
              handoverToName: company, handoverCondition: "good", handoverNote: input.chargers > 0 ? `ที่ชาร์จ ${input.chargers} ชุด` : null,
              handoverAccessories: accessories,
            },
            select: { id: true },
          });
          out.push({ id: row.id, loanNo, assetCode: a.assetId });
        }
        return out;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 60_000, maxWait: 15_000 });
    } catch (e) {
      if ((e as { code?: string }).code === "P2034") return { success: false, error: "มีคนกำลังเบิกเครื่องพร้อมกัน กรุณาลองใหม่อีกครั้ง" };
      return { success: false, error: (e as Error).message };
    }
    for (const c of created) {
      await logAudit({ entity: "loan", entityId: c.id, entityRef: c.loanNo, action: "create", byEmail: op.email ?? null, summary: `เบิก Tablet ${c.assetCode} ให้ ${company} ${input.startDate}–${input.endDate}` });
    }
    revalidateTablets();
    return { success: true, groupToken, loanNos: created.map((c) => c.loanNo) };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

// ─── 2) คืน Tablet ───────────────────────────────────────────────────────────────

/**
 * คืนทั้งชุดที่เบิก — รายเครื่องบอกได้ว่ามีปัญหาไหม (ต้องมีคำอธิบายปัญหา)
 * เครื่องมีปัญหา: บันทึกลง AssetProblemNote + Asset.status = repair (= "รอตรวจสอบ") · เครื่องปกติกลับไปว่างเอง (ไม่มีใบยืมค้างแล้ว)
 * สถานะรวมของการเบิก (รอคืน/คืนแล้ว/มีปัญหา) คำนวณจากใบยืม ไม่เก็บซ้ำ — ดู rollupCheckout
 */
export async function returnTablets(input: {
  groupToken: string; note?: string | null; items: { loanId: number; hasProblem: boolean; problem?: string | null; solution?: string | null }[];
}): Promise<TabletActionResult> {
  try {
    const op = await requireCap("asset:update");
    const open = await prisma.assetLoan.findMany({
      where: { requestGroupToken: input.groupToken, status: "picked_up" },
      select: { id: true, assetId: true, asset: { select: { assetId: true } } },
    });
    if (open.length === 0) return { success: false, error: "ไม่พบรายการเบิกที่รอคืน (อาจมีคนรับคืนไปแล้ว)" };
    const byLoan = new Map(input.items.map((i) => [i.loanId, i]));
    for (const l of open) {
      const it = byLoan.get(l.id);
      if (!it) return { success: false, error: `ข้อมูลไม่ครบ: ไม่พบเครื่อง ${l.asset.assetId} ในรายการคืน — กรุณารีเฟรชหน้า` };
      if (it.hasProblem && !it.problem?.trim()) return { success: false, error: `กรุณากรอกปัญหาของเครื่อง ${l.asset.assetId}` };
    }
    const note = input.note?.trim() || null;
    const employee = op.email ? await prisma.employee.findUnique({ where: { email: op.email }, select: { id: true } }) : null;
    const who = opName(op);

    try {
      await prisma.$transaction(async (tx) => {
        for (const l of open) {
          const it = byLoan.get(l.id)!;
          const problem = it.hasProblem ? it.problem!.trim() : null;
          const res = await tx.assetLoan.updateMany({
            where: { id: l.id, status: "picked_up" },
            data: {
              status: "returned", returnedAt: thTodayDate(), returnedByName: who, returnedByEmployeeId: employee?.id ?? null,
              returnedToName: who, returnedToEmployeeId: employee?.id ?? null,
              returnedCondition: problem ? "damaged" : "good",
              returnedNote: [note, problem ? `ปัญหา: ${problem}` : null].filter(Boolean).join(" · ") || null,
              returnedAccessories: [],
            },
          });
          if (res.count === 0) throw new Error("สถานะของรายการเพิ่งเปลี่ยน — กรุณารีเฟรชหน้าแล้วลองใหม่");
          if (problem) {
            await tx.assetProblemNote.create({
              data: { assetId: l.assetId, kind: "problem", rootCause: problem, permanentFix: it.solution?.trim() || null, recordedByEmail: op.email ?? null },
            });
            await tx.asset.update({ where: { id: l.assetId }, data: { status: "repair" } });
          }
        }
      }, { timeout: 60_000, maxWait: 15_000 });
    } catch (e) {
      return { success: false, error: (e as Error).message };
    }
    for (const l of open) {
      const it = byLoan.get(l.id)!;
      await auditLoanById(l.id, it.hasProblem ? `รับคืน Tablet ${l.asset.assetId} — มีปัญหา: ${it.problem!.trim().slice(0, 120)}` : `รับคืน Tablet ${l.asset.assetId} สภาพปกติ`, op.email);
    }
    revalidateTablets();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

// ─── 3) แก้ไข/ยกเลิกรายการเบิก (แอดมิน) ───────────────────────────────────────────────

/** แก้บริษัท/ที่ชาร์จ/หมายเหตุ/วันที่ ของรายการเบิกที่ยังไม่คืน — ไม่เปลี่ยนชุดเครื่อง (ถ้าต้องเปลี่ยน ให้ยกเลิกแล้วเบิกใหม่) */
export async function updateTabletCheckout(input: {
  groupToken: string; company: string; chargers: number; startDate: string; endDate: string; notes?: string | null;
}): Promise<TabletActionResult> {
  try {
    const op = await requireAdmin();
    const company = input.company?.trim();
    if (!company) return { success: false, error: "กรุณากรอกบริษัท" };
    if (!Number.isInteger(input.chargers) || input.chargers < 0 || input.chargers > 999) return { success: false, error: "จำนวนที่ชาร์จต้องเป็นตัวเลข 0 ขึ้นไป" };
    if (!isIsoDate(input.startDate) || !isIsoDate(input.endDate)) return { success: false, error: "วันที่ไม่ถูกต้อง" };
    const startDate = dateOf(input.startDate);
    const endDate = dateOf(input.endDate);
    if (endDate < startDate) return { success: false, error: "วันสิ้นสุดต้องไม่ก่อนวันเริ่ม" };
    const notes = input.notes?.trim() || null;
    const accessories = input.chargers > 0 ? [{ name: `ที่ชาร์จ ${input.chargers} ชุด`, included: true }] : [];
    let ids: number[] = [];
    try {
      ids = await prisma.$transaction(async (tx) => {
        const loans = await tx.assetLoan.findMany({ where: { requestGroupToken: input.groupToken, status: "picked_up" }, select: { id: true, assetId: true, asset: { select: { assetId: true } } } });
        if (loans.length === 0) throw new Error("แก้ไขได้เฉพาะรายการที่ยังไม่คืน");
        for (const l of loans) {
          if (await assetHasLoanConflict(tx, l.assetId, startDate, endDate, l.id)) throw new Error(`เครื่อง ${l.asset.assetId} ชนกับการเบิก/จองอื่นในช่วงวันที่นี้`);
        }
        await tx.assetLoan.updateMany({
          where: { id: { in: loans.map((l) => l.id) }, status: "picked_up" },
          data: { borrowerName: company, handoverToName: company, startDate, endDate, purpose: notes ?? "เบิกใช้งาน Tablet", note: notes, handoverNote: input.chargers > 0 ? `ที่ชาร์จ ${input.chargers} ชุด` : null, handoverAccessories: accessories },
        });
        return loans.map((l) => l.id);
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 60_000, maxWait: 15_000 });
    } catch (e) {
      return { success: false, error: (e as Error).message };
    }
    for (const id of ids) await auditLoanById(id, `แก้ไขรายการเบิก Tablet (แอดมิน) บริษัท ${company} ${input.startDate}–${input.endDate}`, op.email);
    revalidateTablets();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/**
 * ยกเลิกรายการเบิกที่ยังไม่คืน (แอดมิน) — ใบยืมเป็นหลักฐาน จึงไม่ลบแถว แต่ตั้งเป็น cancelled
 * เครื่องกลับไปว่างเอง (สถานะคำนวณจากใบยืมที่ยังค้าง) · เครื่องที่คืนไปแล้วในชุดเดียวกันไม่ถูกแตะ
 */
export async function cancelTabletCheckout(groupToken: string): Promise<TabletActionResult> {
  try {
    const op = await requireAdmin();
    const loans = await prisma.assetLoan.findMany({ where: { requestGroupToken: groupToken, status: "picked_up" }, select: { id: true } });
    if (loans.length === 0) return { success: false, error: "ยกเลิกได้เฉพาะรายการที่ยังไม่คืน" };
    const res = await prisma.assetLoan.updateMany({ where: { id: { in: loans.map((l) => l.id) }, status: "picked_up" }, data: { status: "cancelled" } });
    if (res.count === 0) return { success: false, error: "สถานะของรายการเพิ่งเปลี่ยน — กรุณารีเฟรชหน้าแล้วลองใหม่" };
    for (const l of loans) await auditLoanById(l.id, "ยกเลิกรายการเบิก Tablet (แอดมิน)", op.email);
    revalidateTablets();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

// ─── 4) จัดการเครื่อง ────────────────────────────────────────────────────────────────

/** เพิ่มเครื่องใหม่เข้าทะเบียน (สถานะเริ่มต้น ว่าง) */
const TABLET_NAME_MAX = 30;

const PHOTO_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const PHOTO_MAX_COUNT = 6;
const PHOTO_MAX_BYTES = 12 * 1024 * 1024;

/**
 * อ่านรูปถ่ายการเบิก → คืนข้อมูลที่ "เสนอ" ให้หน้าเบิกกรอกฟอร์มให้ตรวจ (ไม่เขียน DB — การเบิกจริงยังผ่าน checkoutTablets เมื่อผู้ใช้กดยืนยัน)
 * ต้องมีสิทธิ์เดียวกับการเบิก · จำกัดจำนวน/ขนาดรูป เพราะทุกครั้งที่เรียกมีค่าใช้จ่ายของ AI
 */
export async function scanTabletPhotos(formData: FormData): Promise<{ success: true; reading: PhotoReading } | { success: false; error: string }> {
  try {
    await requireCap("asset:update");
    if (!isTabletVisionConfigured()) return { success: false, error: "ยังไม่ได้ตั้งค่า ANTHROPIC_API_KEY บนเซิร์ฟเวอร์" };
    const files = formData.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
    if (files.length === 0) return { success: false, error: "กรุณาเลือกรูปอย่างน้อย 1 รูป" };
    if (files.length > PHOTO_MAX_COUNT) return { success: false, error: `อัปโหลดได้ไม่เกิน ${PHOTO_MAX_COUNT} รูปต่อครั้ง` };
    for (const f of files) {
      if (!PHOTO_MIME.has(f.type)) return { success: false, error: "รองรับเฉพาะรูป JPG / PNG / WEBP (ไฟล์ HEIC ให้ส่งออกเป็น JPG ก่อน)" };
      if (f.size > PHOTO_MAX_BYTES) return { success: false, error: "รูปใหญ่เกิน 12MB กรุณาลดขนาดรูป" };
    }
    const images = await Promise.all(files.map(async (f) => prepareVisionImage(Buffer.from(await f.arrayBuffer()))));
    const r = await readCheckoutPhotos(images);
    return r.ok ? { success: true, reading: r.reading } : { success: false, error: r.error };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** Tablet Name ต้องไม่ซ้ำกันในหมวดแท็บเล็ต (ตัวเลขเทียบตามค่า: 1 = 01) — คืนข้อความผิดพลาด หรือ null ถ้าใช้ได้ */
async function tabletNameProblem(name: string, exceptAssetId?: number): Promise<string | null> {
  if (name.length > TABLET_NAME_MAX) return `Tablet Name ยาวเกินไป (ไม่เกิน ${TABLET_NAME_MAX} ตัวอักษร)`;
  const rows = await prisma.asset.findMany({
    where: { category: { code: TABLET_CATEGORY_CODE }, status: { notIn: ["retired", "lost", "transferred"] }, ...(exceptAssetId ? { id: { not: exceptAssetId } } : {}) },
    select: { deviceName: true, assetId: true, mobileDetails: { select: { numberLabel: true } } },
  });
  const key = tabletNameKey(name);
  // เทียบกับชื่อที่แสดงจริง (deviceName หรือ NO จากทะเบียนเดิม) ไม่ใช่แค่ deviceName
  const dup = rows.find((r) => { const n = effectiveTabletName(r.deviceName, r.mobileDetails?.numberLabel); return n && tabletNameKey(n) === key; });
  return dup ? `Tablet Name "${name}" ถูกใช้แล้ว (เครื่อง ${dup.assetId})` : null;
}

export async function addTablet(input: { serialNumber: string; deviceName?: string | null; brand?: string | null }): Promise<TabletActionResult> {
  try {
    const op = await requireCap("asset:create");
    const serialNumber = input.serialNumber?.trim();
    if (!serialNumber) return { success: false, error: "กรุณากรอก Serial Number" };
    if (serialNumber.length > 100) return { success: false, error: "Serial Number ยาวเกินไป" };
    const deviceName = input.deviceName?.trim() || null;
    if (deviceName) {
      const bad = await tabletNameProblem(deviceName);
      if (bad) return { success: false, error: bad };
    }
    const dup = await prisma.asset.findFirst({
      where: { OR: [{ tabletDevice: { serialNumber } }, { serialNo: serialNumber, status: { notIn: ["retired", "lost", "transferred"] } }] },
      select: { assetId: true },
    });
    if (dup) return { success: false, error: `Serial Number นี้มีในระบบแล้ว (เครื่อง ${dup.assetId})` };
    const created = await provisionTabletAsset(prisma, { serialNumber, deviceName, brand: input.brand, email: op.email });
    await logAudit({ entity: "asset", entityId: created.assetId, entityRef: created.assetCode, action: "create", byEmail: op.email ?? null, summary: `เพิ่ม Tablet ใหม่ S/N ${serialNumber}` });
    revalidateTablets();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** แก้ Tablet Name (01 … 30) ของเครื่อง — ไม่ซ้ำกับเครื่องอื่น */
export async function renameTablet(input: { assetId: number; name: string }): Promise<TabletActionResult> {
  try {
    const op = await requireCap("asset:update");
    const name = input.name?.trim();
    if (!name) return { success: false, error: "กรุณากรอก Tablet Name" };
    const asset = await prisma.asset.findFirst({ where: { id: input.assetId, category: { code: TABLET_CATEGORY_CODE } }, select: { id: true, assetId: true, deviceName: true } });
    if (!asset) return { success: false, error: "ไม่พบเครื่องนี้" };
    if (asset.deviceName === name) return { success: true };
    const bad = await tabletNameProblem(name, asset.id);
    if (bad) return { success: false, error: bad };
    await prisma.asset.update({ where: { id: asset.id }, data: { deviceName: name } });
    await logAudit({ entity: "asset", entityId: asset.id, entityRef: asset.assetId, action: "update", byEmail: op.email ?? null, summary: `เปลี่ยน Tablet Name ${asset.deviceName ?? "-"} → ${name}` });
    revalidateTablets();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/**
 * เปลี่ยนสถานะเครื่อง ว่าง ↔ รอตรวจสอบ (เครื่องที่ถูกเบิกอยู่เปลี่ยนเองไม่ได้)
 * รอตรวจสอบ ต้องมีปัญหา → บันทึกลง AssetProblemNote · กลับเป็นว่าง → ปิด (resolve) ปัญหาที่ค้างอยู่
 */
export async function setTabletStatus(input: { assetId: number; status: "AVAILABLE" | "WAIT"; problem?: string | null; solution?: string | null }): Promise<TabletActionResult> {
  try {
    const op = await requireCap("asset:update");
    const asset = await prisma.asset.findFirst({
      where: { id: input.assetId, category: { code: TABLET_CATEGORY_CODE } },
      select: { id: true, assetId: true, status: true, loans: { where: { status: { in: ["requested", "approved", "picked_up"] } }, select: { id: true }, take: 1 } },
    });
    if (!asset) return { success: false, error: "ไม่พบเครื่องนี้" };
    if (asset.loans.length > 0) return { success: false, error: "เครื่องที่ถูกเบิกอยู่เปลี่ยนสถานะเองไม่ได้ — ให้คืนเครื่องก่อน" };
    if (!["active", "spare", "repair"].includes(asset.status)) return { success: false, error: "เครื่องนี้ปลดระวาง/สูญหาย/โอนออกแล้ว เปลี่ยนสถานะที่หน้าทะเบียนอุปกรณ์" };
    if (input.status === "WAIT") {
      const problem = input.problem?.trim();
      if (!problem) return { success: false, error: "กรุณากรอกปัญหาของเครื่อง" };
      await prisma.$transaction([
        prisma.assetProblemNote.create({ data: { assetId: asset.id, kind: "problem", rootCause: problem, permanentFix: input.solution?.trim() || null, recordedByEmail: op.email ?? null } }),
        prisma.asset.update({ where: { id: asset.id }, data: { status: "repair" } }),
      ]);
      await logAudit({ entity: "asset", entityId: asset.id, entityRef: asset.assetId, action: "update", byEmail: op.email ?? null, summary: `ตั้ง Tablet เป็น รอตรวจสอบ: ${problem.slice(0, 120)}` });
    } else {
      await prisma.$transaction([
        prisma.assetProblemNote.updateMany({ where: { assetId: asset.id, kind: "problem", resolved: false }, data: { resolved: true } }),
        prisma.asset.update({ where: { id: asset.id }, data: { status: asset.status === "repair" ? "spare" : asset.status } }),
      ]);
      await logAudit({ entity: "asset", entityId: asset.id, entityRef: asset.assetId, action: "update", byEmail: op.email ?? null, summary: "ตั้ง Tablet เป็น ว่าง (ปิดปัญหาที่ค้าง)" });
    }
    revalidateTablets();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

// ─── 5) คำสั่งควบคุมระยะไกล ──────────────────────────────────────────────────────────

/** ค่านโยบายที่คำสั่งตั้งให้ — บันทึกตอนส่งสำเร็จ (แอปไม่ได้รายงานกลับเป็นฟิลด์) เพื่อให้สวิตช์ในหน้าสะท้อนค่าล่าสุดที่สั่ง */
const POLICY_EFFECT: Partial<Record<string, Prisma.AssetTabletDeviceUpdateInput>> = {
  disable_camera: { cameraDisabled: true }, enable_camera: { cameraDisabled: false },
  disable_wifi: { wifiDisabled: true }, enable_wifi: { wifiDisabled: false },
  disable_bluetooth: { bluetoothDisabled: true }, enable_bluetooth: { bluetoothDisabled: false },
};

export async function sendTabletCommand(input: { assetId: number; command: string; url?: string; packageName?: string }): Promise<TabletActionResult & { awaitsResult?: boolean; sentAt?: string }> {
  try {
    if (!isTabletCommand(input.command)) return { success: false, error: "ไม่รู้จักคำสั่งนี้" };
    const command = input.command;
    const def = TABLET_COMMANDS[command] as { label: string; adminOnly?: boolean; awaitsResult?: boolean };
    // คำสั่งอันตราย (wipe/shutdown/ปลดป้องกันล้างเครื่อง/ติดตั้งแอปจากลิงก์) เฉพาะแอดมิน — ด่านนี้อยู่ฝั่ง server ไม่ใช่แค่ซ่อนปุ่ม
    const op = def.adminOnly ? await requireAdmin() : await requireCap("asset:update");
    const built = buildCommandParams(command, { url: input.url, packageName: input.packageName });
    if (!built.ok) return { success: false, error: built.error };
    if (!isFcmConfigured()) return { success: false, error: "ยังไม่ได้ตั้งค่า FCM บนเซิร์ฟเวอร์ (FIREBASE_SERVICE_ACCOUNT_JSON) จึงยังส่งคำสั่งไปเครื่องไม่ได้" };

    const device = await prisma.assetTabletDevice.findUnique({
      where: { assetId: input.assetId },
      select: { fcmToken: true, asset: { select: { assetId: true } } },
    });
    if (!device) return { success: false, error: "เครื่องนี้ยังไม่ได้ลงทะเบียนกับแอปควบคุม" };
    if (!device.fcmToken) return { success: false, error: "เครื่องนี้ยังไม่เคยส่ง FCM token มา — เปิดแอปบนเครื่องก่อน" };

    const sentAt = new Date();
    const result = await sendFcmCommand(device.fcmToken, { command, ...built.params });
    // บันทึกทุกครั้ง ทั้งสำเร็จและล้มเหลว (ใคร/คำสั่ง/เครื่อง/เวลา/ผล) — ไม่เก็บ URL เต็มของ apk ลง audit ข้อความ แต่เก็บใน params
    await prisma.tabletCommandLog.create({
      data: { assetId: input.assetId, command, params: Object.keys(built.params).length ? built.params : undefined, sentByEmail: op.email ?? null, status: result.ok ? "sent" : "failed", result: result.ok ? null : result.error, createdAt: sentAt },
    });
    await logAudit({ entity: "asset", entityId: input.assetId, entityRef: device.asset.assetId, action: "update", byEmail: op.email ?? null, summary: `สั่ง Tablet: ${def.label} (${command}) ${result.ok ? "ส่งสำเร็จ" : `ส่งไม่สำเร็จ — ${result.error}`}` });
    if (!result.ok) {
      if (result.tokenInvalid) await prisma.assetTabletDevice.update({ where: { assetId: input.assetId }, data: { fcmToken: null } });
      return { success: false, error: result.error };
    }
    const effect = POLICY_EFFECT[command];
    if (effect) await prisma.assetTabletDevice.update({ where: { assetId: input.assetId }, data: effect });
    revalidatePath("/tablets");
    return { success: true, awaitsResult: !!def.awaitsResult, sentAt: sentAt.toISOString() };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export type TabletLiveInfo = { lastCheckinAt: string | null; batteryLevel: number | null; lastLocation: string | null; lastCommandResult: string | null };

/** ข้อมูลล่าสุดของเครื่องหนึ่งเครื่อง — ให้หน้าจอที่รอผลคำสั่ง (ขอตำแหน่ง/สถานะ) เรียกเมื่อได้สัญญาณเรียลไทม์ (ไม่มี polling) */
export async function getTabletLiveInfo(assetId: number): Promise<TabletLiveInfo | null> {
  await requireCap("asset:view");
  const d = await prisma.assetTabletDevice.findUnique({ where: { assetId }, select: { lastCheckinAt: true, batteryLevel: true, lastLocation: true, lastCommandResult: true } });
  if (!d) return null;
  return { lastCheckinAt: d.lastCheckinAt?.toISOString() ?? null, batteryLevel: d.batteryLevel, lastLocation: d.lastLocation, lastCommandResult: d.lastCommandResult };
}
