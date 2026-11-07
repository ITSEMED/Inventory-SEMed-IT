"use server";

import { reservationBlockedReason } from "@/lib/onboarding/reserve-guard";
import { findOrCreateVendorId } from "@/lib/vendor-resolve";
import { revalidatePath, updateTag } from "next/cache";
import { Prisma, type OsLicenseType, type WipeMethod, type RepairOutcome, type ClaimOutcome } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getOperator, requireCap, requireAuth } from "./_session";
import { logAudit, diffFields } from "./audit";
import { encrypt } from "@/lib/crypto";
import { computeNextAssetId, computeNextDeptAssetId, deptAssetIdPrefix, usesDeptAssetId } from "@/lib/asset-id";
import { parseDateInput, thTodayDate, todayISOInThailand } from "@/lib/utils";
import { parsePurchaseYearBE } from "@/lib/lifecycle/purchase-year.pure";
import { ipv4FormatError } from "@/lib/assets/ip-format";
import { assertIpFreeForAsset } from "@/lib/assets/network-identity";
import { validateAndCleanCustomData } from "@/lib/assets/custom-data";
import { normSerial } from "@/lib/data-quality/predicates";
import { findActiveSerialClash } from "@/lib/assets/serial-clash";
import { validateBaseRequired, resolveBaseFieldConfig, type ResolvedFieldConfig } from "./field-defs";
import { listCustomFields, type CustomFieldRow } from "./custom-fields";
import { isLatestLiveMovement, assetStateFromMovement, latestLiveAfterRemoval, MOVEMENT_CORRECTION_WARNING } from "@/lib/movement-correction";
import { STATUS_MOVE, clearsOwner, type StatusValue, type MoveType } from "@/lib/asset-status-rules";
import { blockDeleteReason, type AssetHistoryCounts } from "@/lib/assets/delete-guard";
import { closeRepair } from "./repairs";
import { OPEN_TICKET_WHERE } from "@/lib/repair-status";
import {
  issueBlockedReason, returnBlockedReason, sendToRepairBlockedReason, returnFromRepairBlockedReason, planBulkStatusChange,
} from "@/lib/assets/status-guards";
import { defaultPmRequired } from "@/lib/pm-types";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { relocationMovement } from "@/lib/asset-relocation";

type ActionResult = { ok: boolean; error?: string };

// แปล Prisma error ที่คาดเจอได้ (ชนกันตอนสร้าง asset พร้อมกันหลายคน — เช็ก assetId ซ้ำไว้แล้วข้างบน
// แต่ยังมีช่วงเสี้ยววินาทีระหว่างเช็กกับ insert จริงที่ชนกันได้ P2002/P2003 ดิบมีชื่อ table/constraint
// ภาษาอังกฤษปนมาด้วย ไม่ควรโชว์ผู้ใช้ตรง ๆ) — ใช้เฉพาะจุดสร้าง asset ที่เสี่ยง race นี้
function friendlyCreateAssetError(e: unknown): string {
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (e.code === "P2002") return "รหัสอุปกรณ์นี้ถูกใช้ไปแล้ว (มีคนบันทึกรหัสเดียวกันไปก่อนหน้านี้เสี้ยววินาที) — ลองรหัสอื่น";
    if (e.code === "P2003") return "ข้อมูลที่อ้างอิง (แผนก/ผู้ขาย/หมวดอุปกรณ์) ไม่ถูกต้องหรือถูกลบไปแล้ว";
  }
  return (e as Error).message;
}

/** Revalidate the list page + (optional) detail page. */
function revalidate(paths: (string | undefined)[]) {
  // path ที่เป็น "แพตเทิร์น" (มี [param]) ต้องบอก type เป็น "page" ไม่งั้น Next ตีความเป็น path ตรงตัว
  // แล้วไม่ล้างแคชของหน้าจริงสักหน้า — ผู้เรียกส่วนใหญ่ส่ง path จริง (/assets/item/11001001)
  // แต่บางที่รู้แค่ id ตัวเลข ส่งได้แค่แพตเทิร์น
  for (const p of paths) if (p) (p.includes("[") ? revalidatePath(p, "page") : revalidatePath(p));
  // getCategoryAssets() (assets-query.ts) ครอบทุกหมวดด้วย unstable_cache แท็กเดียวกันหมด
  // (PAGE_CACHE_TAGS.assets) — revalidatePath ข้างบนล้างแค่ Router/Full Route Cache ไม่แตะ Data Cache
  // ของ unstable_cache ต้อง updateTag คู่กันเสมอ ไม่งั้นตารางหมวดอุปกรณ์จะค้างจนกว่า TTL หมดอายุ (60 วิ)
  // เรียกจากที่นี่ที่เดียวเพราะทุกจุดที่แก้ไข asset เรียก revalidate([...]) อยู่แล้ว
  updateTag(PAGE_CACHE_TAGS.assets);
}

// ─── เบิก (issue → assign) ────────────────────────────────────────────────────
export async function issueAsset(input: {
  assetId: number;
  toEmployeeId?: number | null;
  recipientName?: string | null; // ผู้เบิกแบบพิมพ์ชื่อเอง
  toDepartmentId?: number | null;
  toLocation?: string | null;
  documentNo?: string | null;
  movementDate?: string | null; // ISO date
  note?: string | null;
  revalidatePaths?: string[];
  /** ถ้า true และเครื่องมีผู้ถือครองอยู่แล้ว (ข้อมูลเพิ่งเปลี่ยนหลัง cache) → ปฏิเสธแทนที่จะโอนย้ายเงียบๆ (กันแย่งกันมอบหมายจากหน้า /today ที่ข้อมูลอาจ stale) */
  requireUnassigned?: boolean;
}): Promise<ActionResult> {
  try {
    await requireCap("asset:create");
    if (!input.toEmployeeId && !input.recipientName && !input.toDepartmentId) {
      return { ok: false, error: "ต้องระบุผู้เบิกหรือแผนกอย่างน้อยหนึ่งอย่าง" };
    }
    const { email } = await getOperator();
    // สำหรับ audit log หลัง commit (logAudit ใช้ prisma ตรง ๆ ร่วม transaction ไม่ได้)
    let audit: { ref: string; summary: string } | null = null;
    await prisma.$transaction(async (tx) => {
      const asset = await tx.asset.findUniqueOrThrow({ where: { id: input.assetId } });
      if (input.requireUnassigned && asset.assignedTo != null) {
        throw new Error("อุปกรณ์นี้มีผู้ถือครองแล้ว — รีเฟรชหน้าจอแล้วลองใหม่");
      }
      // เครื่องที่อยู่ระหว่างซ่อมเบิกไม่ได้ — ไม่งั้นสถานะกลายเป็น active แล้ว closeRepair ข้าม repair_in (ดู status-guards.ts)
      const blocked = issueBlockedReason(asset.status) ?? await reservationBlockedReason(tx, asset.id, input.toEmployeeId);
      if (blocked) throw new Error(blocked);
      // ถ้าอุปกรณ์มีเจ้าของเดิมอยู่แล้ว และย้ายให้พนักงานคนใหม่ (คนละคน) → เป็น "โอนย้าย" ไม่ใช่ "เบิก"
      const isTransfer =
        asset.assignedTo != null &&
        input.toEmployeeId != null &&
        input.toEmployeeId !== asset.assignedTo;
      const toEmployee = input.toEmployeeId ? await tx.employee.findUnique({ where: { id: input.toEmployeeId }, select: { fullName: true } }) : null;
      const toDept = !input.toEmployeeId && !input.recipientName && input.toDepartmentId
        ? await tx.department.findUnique({ where: { id: input.toDepartmentId }, select: { name: true } }) : null;
      const target = toEmployee?.fullName ?? input.recipientName?.trim() ?? (toDept ? `แผนก${toDept.name}` : "ไม่ระบุผู้รับ");
      audit = { ref: asset.assetId, summary: `${isTransfer ? "โอน" : "เบิก"}ให้ ${target}${input.toLocation?.trim() ? ` · ${input.toLocation.trim()}` : ""}` };
      await tx.assetMovement.create({
        data: {
          assetId: asset.id,
          movementType: isTransfer ? "transfer" : "assign",
          fromEmployeeId: asset.assignedTo,
          toEmployeeId: input.toEmployeeId ?? null,
          recipientName: input.toEmployeeId ? null : input.recipientName ?? null,
          fromDepartmentId: asset.departmentId,
          toDepartmentId: input.toDepartmentId ?? null,
          fromLocation: asset.location,
          toLocation: input.toLocation ?? null,
          movementDate: input.movementDate ? (parseDateInput(input.movementDate) ?? thTodayDate()) : thTodayDate(),
          performedByEmail: email,
          documentNo: input.documentNo ?? null,
          notes: input.note ?? null,
        },
      });
      await tx.asset.update({
        where: { id: asset.id },
        data: {
          status: "active",
          assignedTo: input.toEmployeeId ?? null,
          assignedDate: input.movementDate ? (parseDateInput(input.movementDate) ?? thTodayDate()) : thTodayDate(),
          departmentId: input.toDepartmentId ?? asset.departmentId,
          location: input.toLocation ?? asset.location,
        },
      });
    });
    const a = audit as { ref: string; summary: string } | null;
    if (a) await logAudit({ entity: "asset", entityId: input.assetId, entityRef: a.ref, action: "update", byEmail: email, summary: a.summary });
    revalidate(input.revalidatePaths ?? []);
    updateTag("dashboard-alerts");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

// ─── คืน (return) ─────────────────────────────────────────────────────────────
export async function returnAsset(input: {
  assetId: number;
  toLocation?: string | null; // where it goes back to (คลัง)
  documentNo?: string | null;
  movementDate?: string | null;
  note?: string | null;
  revalidatePaths?: string[];
}): Promise<ActionResult> {
  try {
    // requireCap คืน Operator (มี email อยู่แล้ว) — เดิมเรียก getOperator() ซ้ำทันทีหลังจากนั้น
    // เป็น query ซ้ำที่ไม่จำเป็นทุกครั้งที่บันทึก
    const { email } = await requireCap("asset:update");
    // ปลายทางต้องเป็นค่าเดียวกันทั้งใน movement และในตัว asset
    // เดิม movement เขียน "คลัง IT" เป็นค่า default แต่ asset คงที่เดิมไว้ → ประวัติบอกว่าของกลับเข้าคลัง
    // แต่ทะเบียนยังบอกว่าอยู่โต๊ะเดิม (เจอจริงจากปุ่ม "ยกเลิกถือครอง" ในหน้า settings ที่ไม่ส่ง toLocation)
    const toLocation = input.toLocation?.trim() || "คลัง IT";
    let assetRef: string | null = null;
    await prisma.$transaction(async (tx) => {
      const asset = await tx.asset.findUniqueOrThrow({ where: { id: input.assetId } });
      assetRef = asset.assetId;
      const blocked = returnBlockedReason(asset, toLocation);
      if (blocked) throw new Error(blocked);
      await tx.assetMovement.create({
        data: {
          assetId: asset.id,
          movementType: "return",
          fromEmployeeId: asset.assignedTo,
          fromDepartmentId: asset.departmentId,
          fromLocation: asset.location,
          toLocation,
          movementDate: input.movementDate ? (parseDateInput(input.movementDate) ?? thTodayDate()) : thTodayDate(),
          performedByEmail: email,
          documentNo: input.documentNo ?? null,
          notes: input.note ?? null,
        },
      });
      await tx.asset.update({
        where: { id: asset.id },
        data: {
          status: "spare",
          assignedTo: null,
          assignedDate: null,
          location: toLocation,
        },
      });
    });
    await logAudit({ entity: "asset", entityId: input.assetId, entityRef: assetRef ?? undefined, action: "update", byEmail: email, summary: `คืนเข้า ${toLocation}` });
    revalidate(input.revalidatePaths ?? []);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

// ─── แจ้งสูญหาย (lost) ─────────────────────────────────────────────────────────
export async function markAssetLost(input: {
  assetId: number;
  movementDate?: string | null;
  note?: string | null;
  documentNo?: string | null;
  revalidatePaths?: string[];
}): Promise<ActionResult> {
  try {
    // requireCap คืน Operator (มี email อยู่แล้ว) — เดิมเรียก getOperator() ซ้ำทันทีหลังจากนั้น
    // เป็น query ซ้ำที่ไม่จำเป็นทุกครั้งที่บันทึก
    const { email } = await requireCap("asset:update");
    const assetRef = await prisma.$transaction(async (tx) => {
      const asset = await tx.asset.findUniqueOrThrow({ where: { id: input.assetId } });
      // เดิมไม่เช็คสถานะปัจจุบันเลย — แจ้งสูญหายซ้ำกับเครื่องที่ retired/lost อยู่แล้วได้ไม่จำกัด
      // แต่ละครั้งสร้าง AssetMovement ใหม่ ทำให้ KPI "อุปกรณ์เสีย/สูญหายรวม" ในหน้า Defects
      // (นับจากจำนวนแถว movement ไม่ใช่จำนวนเครื่อง) พองขึ้นจากการกดซ้ำ ไม่ใช่เหตุการณ์จริง
      if (asset.status === "lost") throw new Error("เครื่องนี้ถูกแจ้งสูญหายอยู่แล้ว");
      if (asset.status === "retired") throw new Error("เครื่องนี้ถูกปลดระวางไปแล้ว — แจ้งสูญหายซ้ำไม่ได้");
      await tx.assetMovement.create({
        data: {
          assetId: asset.id,
          movementType: "lost",
          fromEmployeeId: asset.assignedTo,
          fromDepartmentId: asset.departmentId,
          fromLocation: asset.location,
          movementDate: input.movementDate ? (parseDateInput(input.movementDate) ?? thTodayDate()) : thTodayDate(),
          performedByEmail: email,
          documentNo: input.documentNo ?? null,
          notes: input.note ?? "แจ้งสูญหาย",
        },
      });
      await tx.asset.update({
        where: { id: asset.id },
        data: { status: "lost", assignedTo: null, assignedDate: null },
      });
      return asset.assetId;
    });
    await logAudit({ entity: "asset", entityId: input.assetId, entityRef: assetRef, action: "update", byEmail: email, summary: `แจ้งสูญหาย${input.note?.trim() ? `: ${input.note.trim()}` : ""}` });
    revalidate(input.revalidatePaths ?? []);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

// ─── รับเข้าคลัง (receive) ─────────────────────────────────────────────────────
export async function receiveAsset(input: {
  assetId: number;
  documentNo?: string | null;
  movementDate?: string | null;
  note?: string | null;
  revalidatePaths?: string[];
}): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:create");
    const assetRef = await prisma.$transaction(async (tx) => {
      const asset = await tx.asset.findUniqueOrThrow({ where: { id: input.assetId } });
      // รับเข้าคลังเครื่องที่กำลังซ่อม = ตีสถานะกลับ spare ทั้งที่ใบซ่อมยังเปิด (closeRepair จะข้าม repair_in)
      if (asset.status === "repair") throw new Error("เครื่องนี้อยู่ระหว่างซ่อม — ใช้ปุ่ม \"รับกลับ\" จากซ่อมแทน");
      await tx.assetMovement.create({
        data: {
          assetId: asset.id,
          movementType: "receive",
          toLocation: asset.location,
          movementDate: input.movementDate ? (parseDateInput(input.movementDate) ?? thTodayDate()) : thTodayDate(),
          performedByEmail: email,
          documentNo: input.documentNo ?? null,
          notes: input.note ?? null,
        },
      });
      // ต้องล้างผู้ถือครองเหมือน simpleStatusMove/returnAsset ไม่งั้นถ้าถูกเรียกกับเครื่องที่ยังมีคนถือ
      // จะได้สถานะ "สำรอง" ที่ยังผูกกับ assignedTo เดิม (ของค้างจาก legacy import ไม่ควรเกิดกับ path ใหม่)
      await tx.asset.update({ where: { id: asset.id }, data: { status: "spare", assignedTo: null, assignedDate: null } });
      return asset.assetId;
    });
    await logAudit({ entity: "asset", entityId: input.assetId, entityRef: assetRef, action: "update", byEmail: email, summary: "รับเข้าคลัง" });
    revalidate(input.revalidatePaths ?? []);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

// ─── ส่งซ่อม / รับกลับจากซ่อม / จำหน่าย ────────────────────────────────────────
export async function sendToRepair(input: {
  assetId: number; note?: string | null; documentNo?: string | null; revalidatePaths?: string[];
}): Promise<ActionResult> {
  return simpleStatusMove(input, "repair_out", "repair", sendToRepairBlockedReason, "ส่งซ่อม");
}
/**
 * ปุ่ม "รับกลับ" ในหน้ารายการอุปกรณ์ / หน้ารายละเอียด
 *
 * ถ้ามีใบซ่อมเปิดค้างอยู่ ต้องปิดใบนั้นด้วย "ทางเดียวกัน" กับปุ่ม "รับคืน" ที่หน้า /repairs คือ
 * `closeRepair()` — เดิมที่นี่เขียน update เองแค่ `status: returned` + `returnedDate` ทำให้
 * `resolution` / `cost` / `receivedBy` ค้างเป็น null ตลอดกาล (รายงานค่าซ่อมนับขาด) และไม่เรียก
 * `syncRequestFromTicket` คำร้องที่ผูกไว้จึงไม่ปิดตาม — ใบซ่อมใบเดียวกันได้ข้อมูลไม่เท่ากัน
 * ขึ้นกับว่าผู้ใช้กดปุ่มไหน ตอนนี้เหลือทางเดียว (closeRepair คุมวงเงินอนุมัติ + audit + sync ให้ครบ)
 *
 * ใบซ่อมเฉพาะชิ้นส่วน (assetComponentId != null) ไม่แตะ — ต้องรับคืนที่หน้ารายละเอียดเครื่องเท่านั้น
 */
export async function returnFromRepair(input: {
  assetId: number; note?: string | null; documentNo?: string | null; revalidatePaths?: string[];
  /** ฟิลด์ปิดงานซ่อม — ส่งมาเมื่อผู้ใช้กรอกในฟอร์มรับคืน (ไม่ส่ง = ไม่เขียนทับค่าเดิมในใบซ่อม) */
  resolution?: string | null; cost?: number | null; receivedBy?: string | null; returnedDate?: string | null;
  /** ผลการซ่อมเชิงโครงสร้าง + ฟิลด์ที่ผูกกับผลนั้น — ต้องส่งครบเท่ากับปุ่ม "รับคืน" ที่หน้า /repairs
   *  ไม่งั้นใบที่ปิดจากหน้าอุปกรณ์จะไม่มี outcome/S/N ใหม่ แล้วรายงานกับทะเบียนเพี้ยนเงียบ ๆ
   *  (บั๊กจริงที่เจอ 2569-09-15 — ใบปิดแล้ว 3 ใบมี outcome = NULL และใบเคลมปิดจากทางนี้ไม่ได้เลย) */
  outcome?: RepairOutcome | null; claimOutcome?: ClaimOutcome | null; newSerialNo?: string | null;
}): Promise<ActionResult> {
  try {
    await requireCap("asset:update");
    const openTicket = await prisma.repairTicket.findFirst({
      // เดิมขาด `deletedAt: null` — ใบที่ถูก soft-delete ไปแล้วยังถูกหยิบมาปิดซ้ำได้
      where: { assetId: input.assetId, assetComponentId: null, ...OPEN_TICKET_WHERE },
      orderBy: { id: "desc" },
      select: { id: true },
    });
    if (openTicket) {
      await requireCap("repair:update");
      const r = await closeRepair({
        id: openTicket.id,
        resolution: input.resolution ?? input.note ?? null,
        outcome: input.outcome ?? null,
        claimOutcome: input.claimOutcome ?? null,
        newSerialNo: input.newSerialNo ?? null,
        cost: input.cost ?? null,
        receivedBy: input.receivedBy ?? null,
        returnedDate: input.returnedDate ?? null,
      });
      if (!r.ok) return r;
      revalidate(input.revalidatePaths ?? []);
      return { ok: true };
    }
    // ไม่มีใบซ่อมค้าง (เช่นตั้งสถานะ repair ไว้เฉย ๆ) → แค่ย้ายสถานะกลับเข้าคลัง
    return simpleStatusMove(input, "repair_in", "spare", returnFromRepairBlockedReason, "รับกลับจากซ่อม");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
export async function retireAsset(input: {
  assetId: number; note?: string | null; documentNo?: string | null; revalidatePaths?: string[];
  /** บังคับกรอกก่อน retire ถ้าเครื่องนี้เป็นคอม (มี computerSpecs — อาจมีข้อมูลอ่อนไหวติดเครื่อง) */
  disposal?: { wipeMethod: WipeMethod; destination?: string | null; verifiedByEmail?: string | null; notes?: string | null };
}): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    const assetRef = await prisma.$transaction(async (tx) => {
      const asset = await tx.asset.findUniqueOrThrow({
        where: { id: input.assetId },
        include: { computerSpecs: { select: { assetId: true } } },
      });
      // เดิมไม่เช็คสถานะปัจจุบันเลย — ปลดระวางซ้ำกับเครื่องที่ retired อยู่แล้วได้ไม่จำกัด แต่ละครั้ง
      // สร้าง AssetMovement ใหม่ ทำให้ KPI "อุปกรณ์เสีย/สูญหายรวม" ในหน้า Defects พองจากการกดซ้ำ
      if (asset.status === "retired") throw new Error("เครื่องนี้ถูกปลดระวางไปแล้ว");
      const needsDisposal = asset.computerSpecs != null;
      if (needsDisposal && !input.disposal) {
        throw new Error("อุปกรณ์นี้เป็นคอมพิวเตอร์ — กรุณากรอกแบบฟอร์มการปลดระวาง (วิธีล้างข้อมูล) ก่อนปลดระวางเครื่อง");
      }
      await tx.assetMovement.create({
        data: {
          assetId: asset.id,
          movementType: "retire",
          fromEmployeeId: asset.assignedTo,
          fromDepartmentId: asset.departmentId,
          fromLocation: asset.location,
          movementDate: thTodayDate(),
          performedByEmail: email,
          documentNo: input.documentNo ?? null,
          notes: input.note ?? null,
        },
      });
      if (input.disposal) {
        await tx.assetDisposal.create({
          data: {
            assetId: asset.id,
            wipeMethod: input.disposal.wipeMethod,
            destination: input.disposal.destination?.trim() || null,
            performedByEmail: email,
            verifiedByEmail: input.disposal.verifiedByEmail?.trim() || null,
            notes: input.disposal.notes?.trim() || null,
          },
        });
      }
      await tx.asset.update({
        where: { id: asset.id },
        data: { status: "retired", assignedTo: null, assignedDate: null },
      });
      return asset.assetId;
    });
    await logAudit({
      entity: "asset", entityId: input.assetId, entityRef: assetRef, action: "update", byEmail: email,
      summary: `ปลดระวาง${input.disposal ? ` (ล้างข้อมูล: ${input.disposal.wipeMethod})` : ""}${input.note?.trim() ? `: ${input.note.trim()}` : ""}`,
    });
    revalidate(input.revalidatePaths ?? []);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * แก้ไขบันทึกการปลดระวาง (วิธีล้างข้อมูล/ปลายทาง/ผู้ตรวจสอบ/หมายเหตุ) — เดิมกรอกได้แค่ตอนปลดระวางครั้งเดียว
 * (retireAsset) แล้วไม่มีที่ไหนแก้ทีหลังได้เลย เลือกวิธีล้างข้อมูลผิดต้องแก้ตรงฐานข้อมูลเอง
 */
export async function updateDisposal(input: {
  id: number;
  wipeMethod: WipeMethod;
  destination?: string | null;
  verifiedByEmail?: string | null;
  notes?: string | null;
  revalidatePaths?: string[];
}): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    const before = await prisma.assetDisposal.findUnique({ where: { id: input.id } });
    if (!before) return { ok: false, error: "ไม่พบบันทึกการปลดระวาง" };
    await prisma.assetDisposal.update({
      where: { id: input.id },
      data: {
        wipeMethod: input.wipeMethod,
        destination: input.destination?.trim() || null,
        verifiedByEmail: input.verifiedByEmail?.trim() || null,
        notes: input.notes?.trim() || null,
      },
    });
    await logAudit({ entity: "asset", entityId: before.assetId, action: "update", byEmail: email, summary: "แก้ไขบันทึกการปลดระวาง" });
    revalidate(input.revalidatePaths ?? []);
    revalidatePath("/assets/item/[assetId]", "page");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * @deprecated ใช้ `markAssetLost` แทน — เหลือไว้เพื่อไม่ให้ผู้เรียกเดิมพัง
 *
 * เดิมเป็น action คนละตัวที่ทำเรื่องเดียวกันกับ `markAssetLost` แต่รับฟิลด์ไม่เท่ากัน:
 * ตัวนี้ไม่รับ `movementDate` (ตอกวันนี้เสมอ) และไม่มีข้อความ notes ตั้งต้น — ของที่หายไปเมื่อ
 * เดือนก่อนจึงถูกบันทึกว่าหายวันนี้ ตอนนี้ delegate ไปทางเดียวกันแล้ว
 */
export async function markLost(input: {
  assetId: number; note?: string | null; documentNo?: string | null; movementDate?: string | null; revalidatePaths?: string[];
}): Promise<ActionResult> {
  return markAssetLost(input);
}

// ─── โอนออกนอกองค์กร (ยกให้ / ขาย) ─────────────────────────────────────
/**
 * อุปกรณ์ที่ยังใช้งานได้ถูกยกให้หรือขายให้หน่วยงานอื่น — คนละเรื่องกับ retireAsset (ชำรุด/ทำลาย):
 * สถานะเป็น `transferred` ชนิดรายการ `transfer_out` จึงไม่ถูกนับในรายงานชำรุด/สูญหาย (นับจาก retire/lost)
 * และไม่ถูกนับเป็นทรัพย์สินขององค์กร · ใช้ได้กับทุกหมวด · คอมพิวเตอร์บังคับหลักฐานล้างข้อมูลเหมือน retireAsset
 * รายละเอียดของการส่งมอบเก็บใน AssetDisposal (kind = give/sell) แถวเดียวกับหลักฐานล้างข้อมูล
 * ย้อนกลับ: คืนเข้าคลัง (returnAsset) หรือเบิกใหม่ (issueAsset) — ประวัติการโอนออกยังอยู่
 */
export async function transferOutAsset(input: {
  assetId: number;
  kind: "give" | "sell";
  recipientOrg: string;
  recipientPerson?: string | null;
  handoverDate?: string | null; // ISO date
  documentNo?: string | null;
  salePrice?: number | null;
  note?: string | null;
  wipeMethod?: WipeMethod | null;
  verifiedByEmail?: string | null;
  revalidatePaths?: string[];
}): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    const org = input.recipientOrg?.trim();
    if (!org) return { ok: false, error: "กรอกชื่อหน่วยงานที่รับเครื่อง" };
    if (input.kind !== "give" && input.kind !== "sell") return { ok: false, error: "เลือกลักษณะการโอน" };
    const price = input.kind === "sell" && input.salePrice != null ? Number(input.salePrice) : null;
    if (price != null && (!Number.isFinite(price) || price < 0)) return { ok: false, error: "ราคาขายต้องเป็นตัวเลขไม่ติดลบ" };
    const handover = input.handoverDate ? (parseDateInput(input.handoverDate) ?? thTodayDate()) : thTodayDate();
    if (handover.getTime() > thTodayDate().getTime()) return { ok: false, error: "วันที่ส่งมอบต้องไม่เกินวันนี้ — บันทึกเมื่อส่งมอบเครื่องแล้ว" };
    const person = input.recipientPerson?.trim() || null;
    const documentNo = input.documentNo?.trim().slice(0, 50) || null;
    const assetRef = await prisma.$transaction(async (tx) => {
      const asset = await tx.asset.findUniqueOrThrow({
        where: { id: input.assetId },
        include: {
          computerSpecs: { select: { assetId: true } },
          repairTickets: { where: OPEN_TICKET_WHERE, select: { id: true }, take: 1 },
          loans: { where: { status: { in: ["approved", "picked_up"] } }, select: { id: true }, take: 1 },
        },
      });
      if (asset.status === "transferred") throw new Error("เครื่องนี้ถูกโอนออกไปแล้ว");
      if (asset.status === "retired" || asset.status === "lost") throw new Error("เครื่องนี้ถูกยกเลิกหรือสูญหายอยู่ — รับกลับเข้าคลังก่อนจึงจะโอนออกได้");
      if (asset.status === "repair" || asset.repairTickets.length > 0) throw new Error("เครื่องนี้มีใบซ่อมเปิดอยู่ — รับกลับจากซ่อมก่อนจึงจะโอนออกได้");
      if (asset.loans.length > 0) throw new Error("เครื่องนี้มีใบยืมที่ยังไม่คืน — รับคืนก่อนจึงจะโอนออกได้");
      const isComputer = asset.computerSpecs != null;
      if (isComputer && (!input.wipeMethod || input.wipeMethod === "na")) {
        throw new Error("อุปกรณ์นี้เป็นคอมพิวเตอร์ — เลือกวิธีล้างข้อมูลก่อนโอนออก");
      }
      await tx.assetMovement.create({
        data: {
          assetId: asset.id,
          movementType: "transfer_out",
          fromEmployeeId: asset.assignedTo,
          fromDepartmentId: asset.departmentId,
          fromLocation: asset.location,
          toLocation: org.slice(0, 100),
          recipientName: person?.slice(0, 120) ?? null,
          movementDate: handover,
          performedByEmail: email,
          documentNo,
          notes: input.note?.trim() || null,
        },
      });
      await tx.assetDisposal.create({
        data: {
          assetId: asset.id,
          kind: input.kind,
          wipeMethod: isComputer ? (input.wipeMethod as WipeMethod) : "na",
          destination: org.slice(0, 200),
          recipientPerson: person?.slice(0, 160) ?? null,
          handoverDate: handover,
          documentNo: documentNo?.slice(0, 50) ?? null,
          salePrice: price,
          performedByEmail: email,
          verifiedByEmail: input.verifiedByEmail?.trim() || null,
          notes: input.note?.trim() || null,
        },
      });
      await tx.asset.update({
        where: { id: asset.id },
        data: { status: "transferred", assignedTo: null, assignedDate: null },
      });
      return asset.assetId;
    });
    await logAudit({
      entity: "asset", entityId: input.assetId, entityRef: assetRef, action: "update", byEmail: email,
      summary: `โอนออกนอกองค์กร (${input.kind === "sell" ? "ขาย" : "ยกให้"}) ให้ ${org}${documentNo ? ` · เอกสาร ${documentNo}` : ""}`,
    });
    revalidate(input.revalidatePaths ?? []);
    updateTag("dashboard-alerts");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

async function simpleStatusMove(
  input: { assetId: number; note?: string | null; documentNo?: string | null; revalidatePaths?: string[] },
  movementType: "repair_out" | "repair_in" | "retire" | "lost",
  newStatus: "repair" | "spare" | "retired" | "lost",
  /** ด่านสถานะปัจจุบัน (status-guards.ts) — คืนข้อความ error ถ้าย้ายไม่ได้ เดิมไม่มี กดซ้ำได้ movement ซ้อน */
  guard: (status: string) => string | null,
  auditSummary: string,
): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    const assetRef = await prisma.$transaction(async (tx) => {
      const asset = await tx.asset.findUniqueOrThrow({ where: { id: input.assetId } });
      const blocked = guard(asset.status);
      if (blocked) throw new Error(blocked);
      await tx.assetMovement.create({
        data: {
          assetId: asset.id,
          movementType,
          fromEmployeeId: asset.assignedTo,
          fromDepartmentId: asset.departmentId,
          fromLocation: asset.location,
          movementDate: thTodayDate(),
          performedByEmail: email,
          documentNo: input.documentNo ?? null,
          notes: input.note ?? null,
        },
      });
      await tx.asset.update({
        where: { id: asset.id },
        data: {
          status: newStatus,
          // spare/retired/lost = ไม่มีผู้ถือครอง → ล้าง assignedTo (รวมถึงรับกลับจากซ่อม → spare)
          ...(clearsOwner(newStatus) ? { assignedTo: null, assignedDate: null } : {}),
        },
      });
      return asset.assetId;
    });
    // เดิมไม่มี logAudit — ย้ายสถานะผ่านทางนี้แล้วไม่เหลือร่องรอยว่าใครทำ
    await logAudit({ entity: "asset", entityId: input.assetId, entityRef: assetRef, action: "update", byEmail: email, summary: `${auditSummary}${input.note?.trim() ? `: ${input.note.trim().slice(0, 120)}` : ""}` });
    revalidate(input.revalidatePaths ?? []);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

// ─── CREATE ───────────────────────────────────────────────────────────────────
export type AssetCreateData = {
  deviceName?: string | null; itemType?: string | null; brand?: string | null; series?: string | null;
  serialNo?: string | null;
  /** บาร์โค้ดผู้ผลิต (UPC/EAN บนกล่อง) — เก็บอ้างอิงเฉยๆ ไม่ unique ห้ามใช้ค้นหาอุปกรณ์ตัวเจาะจง
   *  (ดูคอมเมนต์เต็มที่ schema.prisma → Asset.manufacturerBarcode) */
  manufacturerBarcode?: string | null;
  location?: string | null; departmentId?: number | null;
  /** ห้องบนผังอาคาร (FloorRoom.id) — คนละมิติกับ location/siteId เพราะอาคาร 111/115/123/PERFECT
   *  ไม่ใช่ "สาขา" อีกต่อไปตั้งแต่ 24 ส.ค. 2569 (ดู listBuildingFloorRoomTree ใน asset-room.ts) */
  floorRoomId?: number | null;
  dateAdded?: string | null; warrantyEnd?: string | null; purchasePrice?: number | null;
  /** ปีที่ซื้อ (พ.ศ.) ตามที่คนพิมพ์ — แปลง/ตรวจด้วย parsePurchaseYearBE เก็บเป็น ค.ศ. ใน Asset.purchaseYear */
  purchaseYearBE?: string | null;
  vendorName?: string | null; status?: "active" | "spare" | "repair" | "retired" | "lost"; remark?: string | null;
  /** เลข Advice/เคลมประกันของร้าน — บางร้านออกเลขอ้างอิงประกันของตัวเอง แยกจาก S/N */
  warrantyAdvice?: string | null;
  screenSize?: string | null;
  color?: string | null;
  labelAttached?: boolean;
  acquisitionSource?: "purchase" | "from_stock" | "donation" | "transfer" | null; // วิธีได้มา (default purchase)
  deviceType?: string | null; // ชนิดคอมพิวเตอร์ (PC/Notebook/AIO/Mini PC/SERVER)
  customData?: Record<string, string> | null;
};

// findActiveSerialClash ย้ายไป @/lib/assets/serial-clash (closeRepair ต้องใช้ด้วยตอนเขียนทับ S/N
// จากการรับคืนแบบ "ได้ของทดแทน" — export จากไฟล์ "use server" นี้ตรงๆ ไม่ได้ จะกลายเป็น RPC ไม่มี guard)

/** fallback เดิม (ก่อนมี dropdown เลือกสาขาตรงๆ) — ใช้เฉพาะตอนผู้เรียกไม่ได้ส่ง siteId มาเอง
 * (เช่น procurement-requests.ts ที่ยังไม่ได้ผูก dropdown)
 * เดิมเดาอาคาร 111/115/123 จากเลข 2 ตัวหน้าของ assetId แต่ตั้งแต่ 2569-08-24 อาคารพวกนี้ไม่ใช่
 * "สาขา" ให้เลือกอีกต่อไป (ย้าย Asset.siteId ไปรวมที่ site "HOSPITAL" หมดแล้ว — ดู SiteKind ใน schema.prisma)
 * เดาแม่นสุดที่ทำได้ตอนนี้คือส่งไป "HOSPITAL" เป็นค่าเริ่มต้น ไม่เดาอาคาร/คลินิกอื่นอีก */
function siteCodeFromAssetId(_assetId: string): string {
  return "HOSPITAL";
}

/** ปีที่ซื้อ พ.ศ. → ค.ศ. (ผู้เรียกตรวจด้วย parsePurchaseYearBE แล้ว — ค่าที่ไม่ผ่านไม่มาถึงที่นี่) */
function purchaseYearCE(be: string | null | undefined): number | null {
  const r = parsePurchaseYearBE(be ?? "", todayISOInThailand());
  return r.ok ? r.yearCE : null;
}

/**
 * เขียนแถวอุปกรณ์ 1 ชิ้นจริง (asset + detail row ต่อหมวด + movement รับเข้า) — ไส้ในที่ createAsset
 * (เพิ่มทีละชิ้น) และ createAssetsBulk (เพิ่มพร้อมกันหลายชิ้น) เรียกร่วมกัน กันสอง code path
 * ดริฟต์จากกัน (เคยเกิดบั๊กแบบนี้มาแล้วตอนแยกฟีเจอร์ import/bulk-import)
 *
 * `db` รับได้ทั้ง prisma ตรง ๆ (createAsset เดี่ยว ไม่ต้องการ transaction ครอบ) หรือ tx จาก
 * $transaction (createAssetsBulk ต้องการ all-or-nothing) — ไม่เรียก logAudit ในนี้ เพราะ
 * logAudit ใช้ prisma ตรง ๆ เสมอ ไม่ร่วม transaction ได้ (ผู้เรียกไป log เองหลัง insert เสร็จ)
 */
async function insertAssetTx(
  db: Prisma.TransactionClient | typeof prisma,
  args: { assetId: string; categoryCode: string; categoryId: number; siteId: number | null; vendorId: number | null; email: string | null; d: AssetCreateData; customData: Record<string, string> },
): Promise<{ id: number; assetId: string }> {
  const { assetId, categoryCode, categoryId, siteId, vendorId, email, d, customData } = args;
  const created = await db.asset.create({
    data: {
      assetId, categoryId, siteId,
      deviceName: d.deviceName || null, itemType: d.itemType || null, brand: d.brand || null,
      series: d.series || null, serialNo: d.serialNo || null,
      manufacturerBarcode: d.manufacturerBarcode || null,
      location: d.location || null,
      departmentId: d.departmentId ?? null,
      floorRoomId: d.floorRoomId ?? null,
      dateAdded: parseDateInput(d.dateAdded),
      warrantyEnd: parseDateInput(d.warrantyEnd),
      warrantyAdvice: d.warrantyAdvice || null,
      purchasePrice: d.purchasePrice ?? null, vendorId,
      purchaseYear: purchaseYearCE(d.purchaseYearBE),
      status: d.status ?? "spare", remark: d.remark || null,
      screenSize: d.screenSize || null,
      color: d.color || null,
      labelAttached: d.labelAttached ?? false,
      // ตั้งอัตโนมัติตามหมวด ไม่รับค่าจากฟอร์มเพิ่มอุปกรณ์เลย (ฟอร์มไม่มีช่องนี้ตอนเพิ่ม — เห็นเฉพาะ
      // ตอนแก้ไข) แก้ทีหลังได้ผ่าน updateAsset ถ้าต้องการยกเว้น/รวมเครื่องพิเศษเป็นรายตัว
      pmRequired: defaultPmRequired(categoryCode),
      acquisitionSource: d.acquisitionSource ?? "purchase", // default: ซื้อ
      customData,
    },
  });
  if (categoryCode === "01") await db.assetComputerSpec.create({ data: { assetId: created.id, deviceType: d.deviceType || null } });
  if (categoryCode === "05") await db.assetUpsDetail.create({ data: { assetId: created.id } });
  await db.assetMovement.create({ data: { assetId: created.id, movementType: "receive", movementDate: thTodayDate(), performedByEmail: email, notes: "เพิ่มอุปกรณ์เข้าระบบ" } });
  return { id: created.id, assetId };
}

export async function createAsset(input: {
  assetId: string;
  categoryCode: string;
  /** สาขาจริงที่เลือกจาก dropdown — ไม่ส่งมา = fallback ไปเดาจาก assetId (ของเดิม รองรับแค่ 111/115/123) */
  siteId?: number | null;
  data: AssetCreateData;
  revalidatePaths?: string[];
}): Promise<ActionResult & { assetId?: string; id?: number }> {
  try {
    await requireCap("asset:create");
    const assetId = input.assetId?.trim();
    if (!assetId) return { ok: false, error: "ต้องระบุ Asset ID" };
    // exists/category/operator ไม่ขึ้นต่อกันเลย (คนละตาราง คนละเงื่อนไข) — เดิมรอทีละตัว 3 round-trip
    // ยิงคู่ขนานแทน แล้วค่อยเช็ค error ตามลำดับเดิม (exists ก่อน category) กันพฤติกรรมเปลี่ยน
    const [exists, category, operator] = await Promise.all([
      prisma.asset.findFirst({ where: { OR: [{ assetId }, { previousAssetIds: { has: assetId } }] }, select: { assetId: true } }),
      prisma.assetCategory.findUnique({ where: { code: input.categoryCode } }),
      getOperator(),
    ]);
    if (exists) return { ok: false, error: exists.assetId === assetId ? `Asset ID ${assetId} มีอยู่แล้ว` : `${assetId} เป็นรหัสเดิมของ ${exists.assetId} (เปลี่ยนรหัสแล้ว) — ห้ามนำมาใช้ซ้ำ` };
    if (!category) return { ok: false, error: "ไม่พบหมวดอุปกรณ์" };
    const { email } = operator;
    const d = input.data;
    // cf/rb เป็นการ validate อิสระต่อกัน (คนละแหล่งข้อมูล) — ยิงคู่ขนาน แล้วเช็ค error ตามลำดับเดิม
    // (cf ก่อน rb) กันข้อความ error ที่โชว์เปลี่ยนไปจากเดิมถ้าทั้งคู่พังพร้อมกัน
    const [cf, rb] = await Promise.all([
      validateAndCleanCustomData(input.categoryCode, d.customData),
      validateBaseRequired(input.categoryCode, d as Record<string, unknown>),
    ]);
    if (!cf.ok) return { ok: false, error: cf.error };
    if (!rb.ok) return { ok: false, error: rb.error };
    const py = parsePurchaseYearBE(d.purchaseYearBE ?? "", todayISOInThailand());
    if (!py.ok) return { ok: false, error: py.error };
    const serialClash = await findActiveSerialClash(d.serialNo);
    if (serialClash) return { ok: false, error: `เลข S/N "${d.serialNo?.trim()}" ซ้ำกับอุปกรณ์ ${serialClash} ที่ใช้งานอยู่แล้ว` };
    // vendor (อาจ create แถวใหม่) กับ site (อ่านอย่างเดียว) ไม่ขึ้นต่อกันเลย — ต้องรอผ่าน validation
    // ก่อนเท่านั้น (ไม่งั้นสร้าง vendor ทิ้งขยะไว้ถ้า validate ล้มเหลวทีหลัง) แต่พอผ่านแล้วยิงคู่ขนานได้
    const [vendorId, resolvedSiteId] = await Promise.all([
      findOrCreateVendorId(prisma, d.vendorName),
      input.siteId != null
        ? Promise.resolve(input.siteId)
        : prisma.site.findUnique({ where: { code: siteCodeFromAssetId(assetId) } }).then((s) => s?.id ?? null),
    ]);

    const created = await insertAssetTx(prisma, {
      assetId, categoryCode: input.categoryCode, categoryId: category.id, siteId: resolvedSiteId,
      vendorId, email, d, customData: cf.data,
    });
    await logAudit({ entity: "asset", entityId: created.id, entityRef: assetId, action: "create", byEmail: email, summary: "เพิ่มอุปกรณ์ใหม่" });
    revalidate(input.revalidatePaths ?? []);
    return { ok: true, assetId, id: created.id };
  } catch (e) {
    return { ok: false, error: friendlyCreateAssetError(e) };
  }
}

/** จำนวนชิ้นสูงสุดต่อการ "เพิ่มพร้อมกันหลายชิ้น" ครั้งเดียว — กันธุรกรรมค้างนานเกินไปที่ตัวเชื่อมต่อ Supabase */
const BULK_CREATE_LIMIT = 20;

/**
 * เพิ่มอุปกรณ์รุ่นเดียวกันหลายชิ้นพร้อมกัน (เช่น barcode scanner 4 ตัว) — ยี่ห้อ/รุ่น/ผู้ขาย/สถานที่ ฯลฯ
 * ใช้ร่วมกันทั้งชุดจาก `data`, ต่างกันแค่ assetId/S-N/หมายเหตุต่อชิ้นใน `items`
 * ทั้งหมดอยู่ใน transaction เดียว — สำเร็จหมดหรือไม่สำเร็จเลย ไม่ทิ้งครึ่ง ๆ กลาง ๆ
 */
export async function createAssetsBulk(input: {
  categoryCode: string;
  /** warrantyAdvice ต่อชิ้น (เลข Advice ของร้านต่างกันทุกเครื่อง) — ไม่ส่งมา = ใช้ค่าเดียวกันทั้งชุดจาก data */
  items: { assetId: string; serialNo?: string | null; warrantyAdvice?: string | null; remark?: string | null }[];
  /** สาขาจริงที่เลือกจาก dropdown — ทั้งชุดอยู่สาขาเดียวกัน (ไม่ส่งมา = fallback ไปเดาจาก assetId ต่อชิ้น) */
  siteId?: number | null;
  data: AssetCreateData;
  revalidatePaths?: string[];
}): Promise<ActionResult & { created?: { id: number; assetId: string }[] }> {
  try {
    await requireCap("asset:create");
    if (!input.items?.length) return { ok: false, error: "ไม่มีรายการที่จะเพิ่ม" };
    if (input.items.length > BULK_CREATE_LIMIT) return { ok: false, error: `เพิ่มพร้อมกันได้สูงสุด ${BULK_CREATE_LIMIT} ชิ้นต่อครั้ง` };

    const ids = input.items.map((it) => it.assetId.trim());
    if (ids.some((id) => !id)) return { ok: false, error: "ต้องระบุรหัสอุปกรณ์ให้ครบทุกแถว" };
    const seen = new Set<string>();
    const dupes = new Set<string>();
    for (const id of ids) { if (seen.has(id)) dupes.add(id); seen.add(id); }
    if (dupes.size > 0) return { ok: false, error: `รหัสซ้ำกันเองในรายการนี้: ${[...dupes].join(", ")}` };

    const category = await prisma.assetCategory.findUnique({ where: { code: input.categoryCode } });
    if (!category) return { ok: false, error: "ไม่พบหมวดอุปกรณ์" };

    const existing = await prisma.asset.findMany({ where: { OR: [{ assetId: { in: ids } }, { previousAssetIds: { hasSome: ids } }] }, select: { assetId: true } });
    if (existing.length > 0) return { ok: false, error: `รหัสถูกใช้ไปแล้ว: ${existing.map((e) => e.assetId).join(", ")}` };

    const { email } = await getOperator();

    // ตรวจ + เตรียมข้อมูลของทุกแถวก่อน ยังไม่เขียนอะไรทั้งสิ้น — SN/หมายเหตุ ต่างกันได้ต่อชิ้น
    // ช่องอื่นใช้ค่าเดียวกันทั้งชุดจาก input.data แต่ต้องตรวจช่องบังคับแยกทุกแถว เพราะ SN อาจเป็น
    // ช่องบังคับของบางหมวด (เช่นคอมพิวเตอร์) และแต่ละแถวมี SN ไม่เหมือนกัน
    const prepared: { assetId: string; d: AssetCreateData; customData: Record<string, string> }[] = [];
    for (const it of input.items) {
      const assetId = it.assetId.trim();
      const d: AssetCreateData = {
        ...input.data, serialNo: it.serialNo?.trim() || null, remark: it.remark?.trim() || null,
        ...(it.warrantyAdvice !== undefined && { warrantyAdvice: it.warrantyAdvice?.trim() || null }),
      };
      const cf = await validateAndCleanCustomData(input.categoryCode, d.customData);
      if (!cf.ok) return { ok: false, error: `${assetId}: ${cf.error}` };
      const rb = await validateBaseRequired(input.categoryCode, d as Record<string, unknown>);
      if (!rb.ok) return { ok: false, error: `${assetId}: ${rb.error}` };
      const py = parsePurchaseYearBE(d.purchaseYearBE ?? "", todayISOInThailand());
      if (!py.ok) return { ok: false, error: `${assetId}: ${py.error}` };
      prepared.push({ assetId, d, customData: cf.data });
    }

    // S/N ซ้ำกันเองในชุดที่กำลังเพิ่ม (ไม่นับช่องว่าง) — เจอก่อนค่อยเช็คกับฐานข้อมูล
    const serialSeen = new Map<string, string>(); // normSerial → assetId แรกที่เจอ
    for (const p of prepared) {
      const key = normSerial(p.d.serialNo);
      if (!key) continue;
      const first = serialSeen.get(key);
      if (first) return { ok: false, error: `เลข S/N "${p.d.serialNo?.trim()}" ซ้ำกันเองในรายการนี้ (${first}, ${p.assetId})` };
      serialSeen.set(key, p.assetId);
    }
    for (const p of prepared) {
      const serialClash = await findActiveSerialClash(p.d.serialNo);
      if (serialClash) return { ok: false, error: `${p.assetId}: เลข S/N "${p.d.serialNo?.trim()}" ซ้ำกับอุปกรณ์ ${serialClash} ที่ใช้งานอยู่แล้ว` };
    }

    const vendorId = await findOrCreateVendorId(prisma, input.data.vendorName);

    // ระบุ siteId ตรงๆ มาแล้ว (ทั้งชุดอยู่สาขาเดียวกัน) ไม่ต้องเดารายชิ้น — เดาได้เฉพาะตอนไม่ส่งมา (ของเดิม)
    const sites = input.siteId != null ? [] : await prisma.site.findMany({ where: { code: { in: [...new Set(ids.map(siteCodeFromAssetId))] } } });
    const siteIdByCode = new Map(sites.map((s) => [s.code, s.id]));

    const created = await prisma.$transaction(async (tx) => {
      const out: { id: number; assetId: string }[] = [];
      for (const p of prepared) {
        const row = await insertAssetTx(tx, {
          assetId: p.assetId, categoryCode: input.categoryCode, categoryId: category.id,
          siteId: input.siteId ?? siteIdByCode.get(siteCodeFromAssetId(p.assetId)) ?? null, vendorId, email,
          d: p.d, customData: p.customData,
        });
        out.push(row);
      }
      return out;
    });

    // logAudit ใช้ prisma ตรง ๆ ไม่ร่วม transaction ได้ — log หลัง commit เสร็จ ทีละชิ้นเหมือน createAsset เดี่ยว
    for (const row of created) {
      await logAudit({ entity: "asset", entityId: row.id, entityRef: row.assetId, action: "create", byEmail: email, summary: "เพิ่มอุปกรณ์ใหม่ (เพิ่มพร้อมกันหลายชิ้น)" });
    }
    revalidate(input.revalidatePaths ?? []);
    return { ok: true, created };
  } catch (e) {
    return { ok: false, error: friendlyCreateAssetError(e) };
  }
}

/**
 * ลบอุปกรณ์ที่คีย์ผิด/ซ้ำ — hard delete จริง (ไม่ใช่ soft-delete) เพราะ Asset ถูกอ่านทั้งตรงและผ่าน
 * relation ซ้อนทั่วระบบ (~150 จุด) เก็บ snapshot ไว้ก่อนลบเพื่อกู้คืนได้จากถังขยะ — ดู delete-guard.ts
 * สำหรับเงื่อนไขว่าลบได้เมื่อไหร่ (ต้องไม่เคยมีประวัติใช้งานจริงเลย)
 *
 * คนละเรื่องกับ retireAsset (ปลดระวาง) ซึ่งเป็น end-of-life ที่ต้องเก็บหลักฐานไว้ตามระบบ ISO
 */
export async function deleteAsset(input: { assetId: number; revalidatePaths?: string[] }): Promise<ActionResult & { snapshotId?: number }> {
  try {
    const { email } = await requireCap("asset:delete");
    const asset = await prisma.asset.findUnique({
      where: { id: input.assetId },
      include: {
        category: { select: { code: true, nameTh: true } },
        movements: { select: { movementType: true, voidedAt: true, _count: { select: { attachments: true } } } },
        computerSpecs: true, upsDetails: true, mobileDetails: true, networkDetails: true,
        phoneDetails: true, tvDetails: true, printerDetails: true,
        _count: {
          select: {
            inspections: true, repairTickets: true, maintenanceVisits: true, loans: true, contracts: true,
            disposals: true, procurementReplacements: true, budgetExpenses: true,
            licenseKeys: true, attachments: true, components: true, problemNotes: true, pmSchedules: true,
            upsBatteries: true, upsBatteryReplacements: true, printerTonerReplacements: true, placements: true,
            rackPlacements: true, switchPorts: true, connectedPorts: true, linkedChildren: true,
          },
        },
        stockOrigin: { select: { id: true } },
      },
    });
    if (!asset) return { ok: false, error: "ไม่พบอุปกรณ์" };

    const counts: AssetHistoryCounts = {
      movements: asset.movements.map((m) => ({ movementType: m.movementType, voidedAt: m.voidedAt, hasAttachments: m._count.attachments > 0 })),
      assignedTo: asset.assignedTo, parentAssetId: asset.parentAssetId, stockOrigin: asset.stockOrigin != null,
      ...asset._count,
    };
    const blocked = blockDeleteReason(counts);
    if (blocked) return { ok: false, error: blocked };

    const detail =
      asset.computerSpecs ? { kind: "computerSpecs", row: asset.computerSpecs } :
      asset.upsDetails ? { kind: "upsDetails", row: asset.upsDetails } :
      asset.mobileDetails ? { kind: "mobileDetails", row: asset.mobileDetails } :
      asset.networkDetails ? { kind: "networkDetails", row: asset.networkDetails } :
      asset.phoneDetails ? { kind: "phoneDetails", row: asset.phoneDetails } :
      asset.tvDetails ? { kind: "tvDetails", row: asset.tvDetails } :
      asset.printerDetails ? { kind: "printerDetails", row: asset.printerDetails } :
      null;

    const snapshot = await prisma.$transaction(async (tx) => {
      const snap = await tx.deletedAssetSnapshot.create({
        data: {
          assetId: asset.assetId, categoryCode: asset.category.code,
          label: [asset.brand, asset.series, asset.deviceName].filter(Boolean).join(" ") || null,
          payload: JSON.parse(JSON.stringify({ asset, detail })),
          deletedByEmail: email,
        },
      });
      // เคลียร์แจ้งเตือนที่ยังผูกอยู่ก่อน (คำนวณใหม่ได้เสมอ ไม่ใช่หลักฐาน) กันเหลือแถวกำพร้า
      await tx.alertNotification.deleteMany({ where: { assetId: asset.id } });
      // ⚠️ ข้อยกเว้นเดียวของกฎ "ห้ามลบ AssetMovement จริง" (DESIGN.md — ระบบนี้เป็นหลักฐาน ISO)
      // ถึงตรงนี้ได้แปลว่า blockDeleteReason ยืนยันแล้วว่ามีแถวเดียวคือ "receive" ที่ createAsset
      // สร้างให้เองตอนคีย์ (ไม่ void ไม่มีไฟล์แนบ) หรือไม่มีเลย — คืออุปกรณ์นี้ "ไม่เคยมีอยู่จริง"
      // ไม่ใช่ audit trail ของเหตุการณ์ใด ถ้าเคยเบิก/ซ่อม/ปลดระวางจะถูกบล็อกไปแล้วต้องใช้ retireAsset
      // แทน (void ไม่ลบ) — snapshot ที่เก็บไว้ข้างบนมีสำเนาทุกอย่างไว้ กู้คืนได้ครบ
      await tx.assetMovement.deleteMany({ where: { assetId: asset.id } });
      await tx.asset.delete({ where: { id: asset.id } }); // detail table ที่เหลือ cascade ตาม schema
      return snap;
    });

    await logAudit({ entity: "asset", entityId: asset.id, entityRef: asset.assetId, action: "delete", byEmail: email, summary: "ลบอุปกรณ์ที่คีย์ผิด/ซ้ำ (กู้คืนได้ที่ถังขยะ)" });
    revalidate(input.revalidatePaths ?? []);
    revalidatePath("/settings/trash");
    updateTag("dashboard-alerts");
    return { ok: true, snapshotId: snapshot.id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** เลข asset_id ถัดไปของหมวด (prefix = code ตัด 0 นำหน้า + maxSeq+1) — ไว้ pre-fill ในฟอร์มเพิ่ม */
/**
 * รหัสนี้ถูกใช้ไปแล้วหรือยัง — ให้ฟอร์มเช็กขณะพิมพ์
 *
 * ของเดิมรู้ว่ารหัสชนตอนกดบันทึก (createAsset เช็กที่เซิร์ฟเวอร์) คือหลังกรอกครบ 30–40 ช่องแล้ว
 * เบา ๆ พอที่จะเรียกแบบ debounce ได้ — select แค่คอลัมน์เดียวจาก unique index
 */
export async function assetIdTaken(assetId: string): Promise<boolean> {
  try {
    await requireAuth();
    const id = assetId.trim();
    if (!id) return false;
    // รหัสเดิมของเครื่องที่เปลี่ยนรหัสแล้วก็นับว่าถูกใช้ — ห้ามออกให้เครื่องอื่น (ค้นป้ายเก่าแล้วจะเจอสองเครื่อง)
    const row = await prisma.asset.findFirst({ where: { OR: [{ assetId: id }, { previousAssetIds: { has: id } }] }, select: { id: true } });
    return row != null;
  } catch {
    // fail-closed: เช็กพังไม่รู้เหตุผล (DB ล่ม/หมด session) ต้องถือว่า "อาจจะซ้ำ" แล้วบล็อกไว้ก่อน —
    // เดิม fail-open (return false = "ยังไม่ถูกใช้") ทำให้ปุ่มบันทึกกดได้ปกติทั้งที่เช็กไม่ผ่านจริง
    // ข้อความที่ผู้ใช้เห็นจะไม่ตรงเป๊ะ (บอกว่า "ถูกใช้แล้ว" ทั้งที่จริงคือเช็กไม่ได้) แต่ปลอดภัยกว่าการปล่อยผ่าน
    return true;
  }
}

/**
 * หมวด 01/02 รหัสผูกแผนก (ดู DEPT_SCHEME_CATEGORIES ใน asset-id.ts) — ไม่ส่งแผนก หรือแผนกไม่เคยมีรหัส 8 หลัก
 * → คืน "" ให้ผู้ใช้เลือกแผนก/พิมพ์เอง (ห้าม fallback ไปแบบเลขหมวดล้วน — นั่นคือบั๊กที่ออก 2018/2019)
 */
export async function nextAssetId(categoryCode: string, departmentId?: number | null): Promise<string> {
  try {
    await requireAuth();
    const category = await prisma.assetCategory.findUnique({ where: { code: categoryCode }, select: { id: true, code: true } });
    if (!category) return "";
    // นับรวมรหัสเดิม (previousAssetIds) — เลขที่ถูกย้ายออกไปแล้วต้องไม่ถูกออกซ้ำ (asset-recode.ts)
    const rows = await prisma.asset.findMany({ where: { categoryId: category.id }, select: { assetId: true, previousAssetIds: true } });
    const codes = rows.flatMap((a) => [a.assetId, ...a.previousAssetIds]);
    if (usesDeptAssetId(category.code)) {
      if (!departmentId) return "";
      const deptRows = await prisma.asset.findMany({ where: { departmentId }, select: { assetId: true } });
      const deptPrefix = deptAssetIdPrefix(deptRows.map((a) => a.assetId));
      return deptPrefix ? computeNextDeptAssetId(category.code, deptPrefix, codes) : "";
    }
    const prefix = String(parseInt(category.code, 10));
    return computeNextAssetId(prefix, codes);
  } catch {
    return "";
  }
}

// ─── EDIT ─────────────────────────────────────────────────────────────────────
export async function updateAsset(input: {
  assetId: number;
  data: {
    deviceName?: string | null;
    brand?: string | null;
    series?: string | null;
    serialNo?: string | null;
    manufacturerBarcode?: string | null;
    itemType?: string | null;
    location?: string | null;
    /** ห้องบนผังอาคาร (FloorRoom.id) — คนละมิติกับ location/siteId (ดู AssetCreateData ด้านบน) */
    floorRoomId?: number | null;
    dateAdded?: string | null;      // ISO
    warrantyEnd?: string | null;    // ISO
    warrantyAdvice?: string | null;
    purchasePrice?: number | null;
    /** ปีที่ซื้อ (พ.ศ.) — undefined = ไม่แตะ · "" = ล้าง */
    purchaseYearBE?: string;
    vendorName?: string | null;
    /** สาขา/อาคาร — เดิมเลือกได้ตอนเพิ่มครั้งเดียวแล้วแก้ไม่ได้อีกเลย (ย้ายสาขา/คีย์ผิดแก้เองไม่ได้) */
    siteId?: number | null;
    screenSize?: string | null;
    color?: string | null;
    labelAttached?: boolean;
    pmRequired?: boolean;
    status?: "active" | "spare" | "repair" | "retired" | "lost";
    acquisitionSource?: "purchase" | "from_stock" | "donation" | "transfer" | null;
    remark?: string | null;
    customData?: Record<string, string> | null;
  };
  revalidatePaths?: string[];
}): Promise<ActionResult> {
  try {
    await requireCap("asset:update");
    const d = input.data;
    // operator ไม่ขึ้นกับ "before" เลย — เดิมรอทีละตัว ยิงคู่ขนานแทน (before เป็น query ที่หนักสุด
    // ของฟังก์ชันนี้ เพราะ include vendor/category/computerSpecs)
    const [{ email }, before] = await Promise.all([
      getOperator(),
      prisma.asset.findUnique({
        where: { id: input.assetId },
        include: { vendor: { select: { name: true } }, site: { select: { name: true } }, category: { select: { code: true } }, computerSpecs: { select: { assetId: true } } },
      }),
    ]);
    if (!before) return { ok: false, error: "ไม่พบอุปกรณ์" };
    // rb กับ cf (ถ้าต้อง validate) ไม่ขึ้นต่อกันเลย ทั้งคู่ต้องรอ before ก่อนเท่านั้น — ยิงคู่ขนาน
    // แล้วเช็ค error ตามลำดับเดิม (rb ก่อน cf) กันพฤติกรรมข้อความ error เปลี่ยน
    const [rb, cf] = await Promise.all([
      // ส่งค่าเดิมเข้าไปด้วย — แถวเก่าที่ช่องบังคับว่างมาแต่ต้นต้องยังแก้ช่องอื่นได้
      validateBaseRequired(before.category.code, d as Record<string, unknown>, before as unknown as Record<string, unknown>),
      d.customData !== undefined
        ? validateAndCleanCustomData(before.category.code, d.customData, before.customData as Record<string, unknown> | null)
        : Promise.resolve(null),
    ]);
    if (!rb.ok) return { ok: false, error: rb.error };
    const py = d.purchaseYearBE === undefined ? null : parsePurchaseYearBE(d.purchaseYearBE, todayISOInThailand());
    if (py && !py.ok) return { ok: false, error: py.error };
    const purchaseYearNext = py && py.ok ? py.yearCE : undefined;
    let customDataToSet: Record<string, string> | undefined;
    if (cf) {
      if (!cf.ok) return { ok: false, error: cf.error };
      customDataToSet = cf.data;
    }
    // undefined = ไม่แตะ · ชื่อว่าง/null = ล้างร้านออก — เดิมล้างชื่อในฟอร์มแล้ว vendorId ยังค้างค่าเก่า
    // เครื่องจึงยังโผล่ใน "ซื้อจากร้านนี้" ของร้านเดิมทั้งที่หน้าจอบอกว่าไม่มีผู้ขาย (ฟอร์มแก้ไขเติมชื่อร้าน
    // ปัจจุบันไว้ให้เสมอ ค่าจะว่างก็ต่อเมื่อผู้ใช้ลบเองจริง ๆ)
    const vendorId: number | null | undefined = d.vendorName === undefined ? undefined : await findOrCreateVendorId(prisma, d.vendorName);
    // สถานะเปลี่ยนผ่านการแก้ไข → ต้องลง movement + คุมกติกาผู้ถือครอง (Rule 2, 3)
    const statusChanged = d.status !== undefined && !!before && d.status !== before.status;
    // type กัน "transferred" ไว้แล้ว แต่ action เรียกตรงได้ — โอนออกต้องผ่าน transferOutAsset เท่านั้น
    if ((d.status as string | undefined) === "transferred") {
      return { ok: false, error: "สถานะ \"โอนออก\" ตั้งได้จากปุ่ม \"โอนออก\" เท่านั้น" };
    }
    if (statusChanged && d.status === "active" && before && !before.assignedTo) {
      return { ok: false, error: "ตั้งเป็น “ใช้งานอยู่” ตรง ๆ ไม่ได้ — ใช้ปุ่ม “เบิก” แทน (เครื่องประจำแผนกเลือกแค่แผนก/สถานที่ ไม่ต้องระบุคนได้)" };
    }
    // เดิมช่องสถานะในฟอร์มแก้ไขปลดระวางคอมพิวเตอร์ได้ตรงๆ โดยไม่ผ่านฟอร์ม disposal (wipe method)
    // ที่ retireAsset()/bulkChangeStatus() บังคับไว้แล้ว — คอมอาจมีข้อมูลผู้ป่วย/รหัสผ่านติดเครื่อง
    // ต้องบังคับกฎเดียวกันทุกทางที่เปลี่ยนเป็น retired ไม่ใช่แค่ปุ่ม "แจ้งชำรุด" ทางเดียว
    if (statusChanged && d.status === "retired" && before?.computerSpecs) {
      return { ok: false, error: "อุปกรณ์นี้เป็นคอมพิวเตอร์ — ปลดระวางผ่านฟอร์มแก้ไขไม่ได้ กรุณาใช้ปุ่ม “แจ้งชำรุด/ปลดระวาง” เพื่อกรอกวิธีล้างข้อมูลก่อน" };
    }
    const ownerReconcile = statusChanged && d.status && clearsOwner(d.status) ? { assignedTo: null, assignedDate: null } : {};
    const ops: Prisma.PrismaPromise<unknown>[] = [
      prisma.asset.update({
        where: { id: input.assetId },
        data: {
          deviceName: d.deviceName,
          brand: d.brand,
          series: d.series,
          serialNo: d.serialNo,
          manufacturerBarcode: d.manufacturerBarcode,
          itemType: d.itemType,
          location: d.location,
          floorRoomId: d.floorRoomId,
          dateAdded: d.dateAdded ? parseDateInput(d.dateAdded) : d.dateAdded === "" ? null : undefined,
          warrantyEnd: d.warrantyEnd ? parseDateInput(d.warrantyEnd) : d.warrantyEnd === "" ? null : undefined,
          warrantyAdvice: d.warrantyAdvice,
          purchasePrice: d.purchasePrice,
          purchaseYear: purchaseYearNext,
          vendorId,
          siteId: d.siteId,
          screenSize: d.screenSize,
          color: d.color,
          labelAttached: d.labelAttached,
          pmRequired: d.pmRequired,
          status: d.status,
          acquisitionSource: d.acquisitionSource ?? undefined,
          remark: d.remark,
          ...(customDataToSet !== undefined ? { customData: customDataToSet } : {}),
          ...ownerReconcile,
        },
      }),
    ];
    if (statusChanged && d.status && before) {
      ops.push(
        prisma.assetMovement.create({
          data: {
            assetId: input.assetId,
            movementType: STATUS_MOVE[d.status],
            fromEmployeeId: before.assignedTo,
            fromDepartmentId: before.departmentId,
            fromLocation: before.location,
            movementDate: thTodayDate(),
            performedByEmail: email,
            notes: `แก้ไขสถานะเป็น ${d.status}`,
          },
        })
      );
    }
    // ย้ายสาขา/จุดติดตั้งผ่านฟอร์มแก้ไข → ลงประวัติเป็น "ย้ายที่ตั้ง" (ไม่เปลี่ยนผู้ถือ — คนละชนิดกับ transfer)
    const afterSiteId = d.siteId !== undefined ? d.siteId : before.siteId;
    const afterSiteName = afterSiteId === before.siteId ? before.site?.name ?? null
      : afterSiteId == null ? null : (await prisma.site.findUnique({ where: { id: afterSiteId }, select: { name: true } }))?.name ?? null;
    const relocation = relocationMovement(
      { siteId: before.siteId, siteName: before.site?.name ?? null, location: before.location },
      { siteId: afterSiteId, siteName: afterSiteName, location: d.location !== undefined ? d.location : before.location },
    );
    if (relocation) {
      ops.push(prisma.assetMovement.create({
        data: {
          assetId: input.assetId, movementType: "relocate",
          fromLocation: relocation.fromLocation, toLocation: relocation.toLocation,
          movementDate: thTodayDate(), performedByEmail: email, notes: relocation.notes,
        },
      }));
    }
    await prisma.$transaction(ops);
    const changes = before ? diffFields(
      {
        deviceName: before.deviceName, brand: before.brand, series: before.series, serialNo: before.serialNo,
        manufacturerBarcode: before.manufacturerBarcode,
        itemType: before.itemType, location: before.location,
        dateAdded: before.dateAdded, warrantyEnd: before.warrantyEnd, warrantyAdvice: before.warrantyAdvice,
        purchasePrice: before.purchasePrice != null ? Number(before.purchasePrice) : null,
        purchaseYear: before.purchaseYear != null ? before.purchaseYear + 543 : null,
        vendorName: before.vendor?.name ?? null, siteName: before.site?.name ?? null, status: before.status, remark: before.remark,
        color: before.color, labelAttached: before.labelAttached, pmRequired: before.pmRequired,
      },
      { ...d, dateAdded: d.dateAdded ? parseDateInput(d.dateAdded) : d.dateAdded === "" ? null : undefined,
        warrantyEnd: d.warrantyEnd ? parseDateInput(d.warrantyEnd) : d.warrantyEnd === "" ? null : undefined,
        siteName: d.siteId !== undefined ? afterSiteName : undefined,
        purchaseYear: purchaseYearNext === undefined ? undefined : purchaseYearNext == null ? null : purchaseYearNext + 543 },
      {
        deviceName: "ชื่ออุปกรณ์", brand: "ยี่ห้อ", series: "รุ่น", serialNo: "S/N",
        manufacturerBarcode: "บาร์โค้ดผู้ผลิต", itemType: "ชนิด",
        location: "ที่ตั้ง", dateAdded: "วันที่ได้มา", warrantyEnd: "หมดประกัน", warrantyAdvice: "หมายเหตุประกัน",
        purchasePrice: "ราคา", purchaseYear: "ปีที่ซื้อ", vendorName: "ผู้ขาย", siteName: "สาขา", status: "สถานะ", remark: "หมายเหตุ",
        color: "สี", labelAttached: "ติด Label แล้ว", pmRequired: "อยู่ในแผน PM ประจำปี",
      },
    ) : "";
    await logAudit({ entity: "asset", entityId: input.assetId, entityRef: before?.assetId, action: "update", byEmail: email, summary: changes ? `แก้ไข: ${changes}` : "แก้ไขข้อมูลอุปกรณ์" });
    revalidate(input.revalidatePaths ?? []);
    revalidatePath("/assets/item/[assetId]", "page");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** เปลี่ยนสถานะหลายเครื่องพร้อมกัน — ลง movement ต่อเครื่อง + คุมกติกาผู้ถือครอง */
export async function bulkChangeStatus(input: {
  assetIds: number[];
  status: StatusValue;
  revalidatePaths?: string[];
}): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    // Rule 2: ตั้ง active เป็นกลุ่มไม่ได้ (การเป็น active = การเบิกให้บุคคล ต้องทำทีละเครื่อง)
    // transferred ตั้งได้จาก transferOutAsset เท่านั้น (ต้องมีบันทึกผู้รับ/หลักฐานล้างข้อมูล) — planBulkStatusChange กันทั้งสองข้อ
    if (input.status === "active" || input.status === "transferred") {
      return { ok: false, error: planBulkStatusChange([], input.status).error ?? "สถานะนี้ตั้งเป็นกลุ่มไม่ได้" };
    }
    // ปลดระวางคอมเป็นกลุ่มไม่ได้ — `retireAsset` บังคับให้กรอกแบบฟอร์มล้างข้อมูล (AssetDisposal)
    // ก่อนปลดระวางเครื่องที่มี computerSpecs เสมอ ถ้าปล่อยให้ bulk ตั้ง retired ตรง ๆ ได้
    // การเลือกคอมในตารางแล้วเปลี่ยนสถานะรวดเดียวจะข้ามด่าน PDPA นี้ไปเงียบ ๆ
    // ปฏิเสธทั้งชุด (ไม่ทำครึ่ง ๆ) เพื่อให้ผู้ใช้เห็นชัดว่าไม่มีเครื่องไหนถูกเปลี่ยนโดยไม่ตั้งใจ
    if (input.status === "retired") {
      const computers = await prisma.asset.findMany({
        where: { id: { in: input.assetIds }, computerSpecs: { isNot: null } },
        select: { assetId: true },
        orderBy: { assetId: "asc" },
      });
      if (computers.length > 0) {
        const list = computers.slice(0, 5).map((a) => a.assetId).join(", ");
        const more = computers.length > 5 ? ` และอีก ${computers.length - 5} เครื่อง` : "";
        return {
          ok: false,
          error: `มีคอมพิวเตอร์ ${computers.length} เครื่องอยู่ในรายการที่เลือก (${list}${more}) — ต้องปลดระวางทีละเครื่องพร้อมกรอกแบบฟอร์มล้างข้อมูล ไม่ได้เปลี่ยนสถานะเครื่องใดเลย`,
        };
      }
    }
    const rows = await prisma.asset.findMany({
      where: { id: { in: input.assetIds } },
      select: {
        id: true, assetId: true, status: true, assignedTo: true, departmentId: true, location: true,
        repairTickets: { where: OPEN_TICKET_WHERE, select: { id: true }, take: 1 },
      },
    });
    // เครื่องที่มีใบซ่อมเปิดอยู่ → ปฏิเสธทั้งชุด (สถานะต้องเปลี่ยนผ่านใบซ่อม ไม่งั้นใบกับเครื่องขัดกัน)
    // เครื่องที่อยู่สถานะนั้นอยู่แล้ว → ข้าม (เดิมลง movement ซ้ำทุกครั้ง retire/lost ซ้ำทำ /defects พอง)
    const plan = planBulkStatusChange(rows.map((a) => ({ id: a.id, assetId: a.assetId, status: a.status, hasOpenTicket: a.repairTickets.length > 0 })), input.status);
    if (plan.error) return { ok: false, error: plan.error };
    const targetIds = new Set(plan.targets);
    const assets = rows.filter((a) => targetIds.has(a.id));
    if (assets.length === 0) return { ok: true };
    await prisma.$transaction([
      prisma.asset.updateMany({
        where: { id: { in: [...targetIds] } },
        data: { status: input.status, ...(clearsOwner(input.status) ? { assignedTo: null, assignedDate: null } : {}) },
      }),
      ...assets.map((a) =>
        prisma.assetMovement.create({
          data: {
            assetId: a.id,
            movementType: STATUS_MOVE[input.status],
            fromEmployeeId: a.assignedTo,
            fromDepartmentId: a.departmentId,
            fromLocation: a.location,
            movementDate: thTodayDate(),
            performedByEmail: email,
            notes: `เปลี่ยนสถานะเป็น ${input.status} (กลุ่ม)`,
          },
        })
      ),
    ]);
    await logAudit({ entity: "asset", action: "update", byEmail: email, summary: `เปลี่ยนสถานะ ${assets.length} เครื่อง → ${input.status}${rows.length > assets.length ? ` (ข้าม ${rows.length - assets.length} เครื่องที่อยู่สถานะนี้อยู่แล้ว)` : ""}` });
    revalidate(input.revalidatePaths ?? []);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** บันทึกตรวจ PM หลายเครื่องพร้อมกัน */
export async function bulkInspect(input: { assetIds: number[]; fiscalYear: number; revalidatePaths?: string[] }): Promise<ActionResult> {
  try {
    // requireCap คืน Operator (มี email อยู่แล้ว) — เดิมเรียก getOperator() ซ้ำทันทีหลังจากนั้น
    // เป็น query ซ้ำที่ไม่จำเป็นทุกครั้งที่บันทึก
    const { email } = await requireCap("asset:update");
    await prisma.$transaction(
      input.assetIds.map((id) =>
        prisma.assetInspection.upsert({
          where: { assetId_fiscalYear: { assetId: id, fiscalYear: input.fiscalYear } },
          create: { assetId: id, fiscalYear: input.fiscalYear, inspectionDate: thTodayDate(), result: "ผ่าน" },
          update: { inspectionDate: thTodayDate(), result: "ผ่าน" },
        })
      )
    );
    await logAudit({ entity: "asset", action: "update", byEmail: email, summary: `บันทึกตรวจ PM ${input.assetIds.length} เครื่อง ปี ${input.fiscalYear}` });
    revalidate(input.revalidatePaths ?? []);
    // เหมือน markInspection (inspections.ts) — ไม่งั้นการ์ด "ตรวจประจำปี" ในหน้ารายละเอียดเครื่อง
    // ยังขึ้นว่า "ยังไม่ตรวจ" ทั้งที่เพิ่งบันทึกไปเป็นกลุ่ม
    revalidatePath("/assets/item/[assetId]", "page");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** แก้สเปคคอมพิวเตอร์ (ความลับเข้ารหัสก่อนเก็บ) */
export async function updateComputerSpec(input: {
  assetId: number; // Asset.id
  data: {
    deviceType?: string | null; cpu?: string | null; ram?: string | null; vga?: string | null;
    // storage/motherboard/psu/caseChassis/cooler/otherSpec — sync จาก BOM อัตโนมัติถ้ามี component
    // active ของประเภทนั้น (syncComponentSpec) แต่ยังเขียนตรงได้ปกติถ้าไม่มี BOM tracking เลย (ฟอร์ม
    // ฝั่ง client ทำเป็น read-only เองแล้วตอนล็อก — ที่นี่ไม่ต้องเช็คซ้ำ ดู docs/adr/0007)
    storage?: string | null; motherboard?: string | null; psu?: string | null; caseChassis?: string | null;
    cooler?: string | null; otherSpec?: string | null;
    monitorInfo?: string | null; osLicenseType?: OsLicenseType | null; edrInstalled?: boolean; anyDeskId?: string | null;
    ubuntuId?: string | null;
    // ผลตรวจสอบประจำปีงบ 2567/2568 + หมายเหตุอื่น ๆ — นำเข้าจาก Excel ตอนแรกแต่แก้ผ่านเว็บไม่ได้มาก่อน
    // (2569-09-17 — ดูกลุ่ม C ใน vectorized-marinating-thimble.md)
    inspection2567?: string | null; inspection2568?: string | null; etcNote?: string | null;
    osProductKey?: string | null; msProductKey?: string | null; anyDeskPass?: string | null;
    ubuntuPass?: string | null; omId?: string | null; omPass?: string | null;
  };
}): Promise<ActionResult> {
  try {
    // requireCap คืน Operator (มี email อยู่แล้ว) — เดิมเรียก getOperator() ซ้ำทันทีหลังจากนั้น
    // เป็น query ซ้ำที่ไม่จำเป็นทุกครั้งที่บันทึก
    const { email } = await requireCap("asset:update");
    const d = input.data;
    const enc = (v: string | null | undefined) => (v === undefined ? undefined : v ? encrypt(v) : null);
    await prisma.assetComputerSpec.update({
      where: { assetId: input.assetId },
      data: {
        deviceType: d.deviceType, cpu: d.cpu, ram: d.ram, vga: d.vga,
        storage: d.storage, motherboard: d.motherboard, psu: d.psu, caseChassis: d.caseChassis,
        cooler: d.cooler, otherSpec: d.otherSpec,
        monitorInfo: d.monitorInfo, osLicenseType: d.osLicenseType, edrInstalled: d.edrInstalled, anyDeskId: d.anyDeskId,
        ubuntuId: d.ubuntuId,
        inspection2567: d.inspection2567, inspection2568: d.inspection2568, etcNote: d.etcNote,
        osProductKey: enc(d.osProductKey), msProductKey: enc(d.msProductKey),
        anyDeskPass: enc(d.anyDeskPass), ubuntuPass: enc(d.ubuntuPass),
        omId: enc(d.omId), omPass: enc(d.omPass),
      },
    });
    await logAudit({ entity: "asset", entityId: input.assetId, action: "update", byEmail: email, summary: "แก้ไขสเปคเครื่อง" });
    revalidatePath("/assets/item/[assetId]", "page");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** แก้รายละเอียดมือถือ/แท็บเล็ต (ซิม/IMEI) */
export async function updateMobileDetail(input: {
  assetId: number;
  data: {
    phoneNumber?: string | null; imei?: string | null; simPackage?: string | null; simPackagePrice?: number | null;
    simBillingCycle?: string | null; numberLabel?: string | null;
    // นำเข้าจาก Excel ตอนแรกแต่แก้ผ่านเว็บไม่ได้มาก่อน (2569-09-16 — ดู A5 ใน
    // vectorized-marinating-thimble.md) registerOrg = หน่วยงานที่จดทะเบียนซิม
    registerOrg?: string | null; softwareVersion?: string | null; mdmEnrolled?: boolean;
    // วันหมดอายุซิม (ต้นทางแจ้งเตือนกฎข้อ 6) + เครื่องของบริษัท/ส่วนตัว — เดิมกรอกได้เฉพาะหน้าทะเบียนเบอร์โทร (2569-10-26)
    simExpiry?: string | null; // yyyy-mm-dd · "" หรือ null = ล้าง · undefined = ไม่แตะ
    companyOwned?: boolean;
  };
}): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    const { simExpiry, ...rest } = input.data;
    const data = {
      ...rest,
      ...(simExpiry !== undefined ? { simExpiry: simExpiry ? parseDateInput(simExpiry) : null } : {}),
    };
    const before = await prisma.assetMobileDetail.findUnique({ where: { assetId: input.assetId } });
    await prisma.assetMobileDetail.upsert({
      where: { assetId: input.assetId },
      create: { assetId: input.assetId, ...data },
      update: data,
    });
    const changes = diffFields(before ?? {}, data, MOBILE_AUDIT_LABELS);
    if (changes) await logAudit({ entity: "asset", entityId: input.assetId, action: "update", byEmail: email, summary: `แก้ข้อมูลเบอร์/ซิม: ${changes}` });
    revalidatePath("/assets/item/[assetId]", "page");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** ป้ายของช่องในตารางย่อย สำหรับสรุปการเปลี่ยนแปลงใน audit log (ไม่ใส่ช่องรหัสผ่าน — บันทึกแยกว่า "เปลี่ยนรหัส") */
const MOBILE_AUDIT_LABELS: Record<string, string> = {
  phoneNumber: "เบอร์", imei: "IMEI", simPackage: "แพ็กเกจ", simPackagePrice: "ราคาแพ็กเกจ", simBillingCycle: "รอบบิล",
  numberLabel: "NO", registerOrg: "หน่วยงานจดทะเบียน", softwareVersion: "เวอร์ชัน", mdmEnrolled: "MDM",
  simExpiry: "วันหมดอายุซิม", companyOwned: "เครื่องของบริษัท",
};
const NETWORK_AUDIT_LABELS: Record<string, string> = {
  ipAddress: "IP", port: "พอร์ต", deviceNumber: "Device No.", label: "ป้าย", macAddress: "MAC", firmwareVersion: "Firmware",
  loginUser: "Username", publicIp: "Public IP", dhcpRange: "DHCP", simNumber: "เบอร์ซิม", simRenewalDate: "วันต่ออายุซิม",
  ispProvider: "ค่าย", ispPackage: "แพ็กเกจ", ispMonthlyPrice: "ราคา/เดือน", ispContractMonths: "สัญญา (เดือน)",
  ispContractEnd: "หมดสัญญา", ispSpeedDown: "ความเร็ว Download", ispSpeedUp: "ความเร็ว Upload",
};

/** แก้เบอร์โทรศัพท์ตั้งโต๊ะ (หมวด 06) */
export async function updatePhoneDetail(input: { assetId: number; phoneNumber: string | null }): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    const phoneNumber = input.phoneNumber?.trim() || null;
    const before = await prisma.assetPhoneDetail.findUnique({ where: { assetId: input.assetId }, select: { phoneNumber: true } });
    await prisma.assetPhoneDetail.upsert({
      where: { assetId: input.assetId },
      create: { assetId: input.assetId, phoneNumber },
      update: { phoneNumber },
    });
    const changes = diffFields(before ?? {}, { phoneNumber }, { phoneNumber: "เบอร์โต๊ะ" });
    if (changes) await logAudit({ entity: "asset", entityId: input.assetId, action: "update", byEmail: email, summary: `แก้ข้อมูลโทรศัพท์: ${changes}` });
    revalidatePath("/assets/item/[assetId]", "page");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** แก้รายละเอียดเครื่องพิมพ์ (หมวด 14) — printerType = รุ่น/ชนิดเครื่อง (นำเข้าจาก Excel ตอนแรก
 *  แต่แก้ผ่านเว็บไม่ได้มาก่อน — 2569-09-16), tonerCartridges = รุ่นตลับหมึกปัจจุบัน คนละอันกับ
 *  PrinterTonerReplacement ที่เป็นประวัติการเปลี่ยนแต่ละครั้ง อันนี้คือ "รุ่นที่ใช้อยู่" แบบคงที่ */
export async function updatePrinterDetail(input: { assetId: number; printerType?: string | null; tonerCartridges: string | null }): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    const tonerCartridges = input.tonerCartridges?.trim() || null;
    const printerType = input.printerType?.trim() || null;
    const before = await prisma.assetPrinterDetail.findUnique({ where: { assetId: input.assetId }, select: { printerType: true, tonerCartridges: true } });
    await prisma.assetPrinterDetail.upsert({
      where: { assetId: input.assetId },
      create: { assetId: input.assetId, printerType, tonerCartridges },
      update: { printerType, tonerCartridges },
    });
    const changes = diffFields(before ?? {}, { printerType, tonerCartridges }, { printerType: "ชนิดเครื่องพิมพ์", tonerCartridges: "รุ่นตลับหมึก" });
    if (changes) await logAudit({ entity: "asset", entityId: input.assetId, action: "update", byEmail: email, summary: `แก้ข้อมูลเครื่องพิมพ์: ${changes}` });
    revalidatePath("/assets/item/[assetId]", "page");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** แก้รายละเอียดทีวี (หมวด 08) — `locationDesc` คือ "สถานที่" จริงของทีวี **ไม่ใช่** `Asset.location`
 *  (ดู business rule ใน CLAUDE.md + `src/lib/untraceable-asset.ts` ที่ใช้ช่องนี้ตัดสิน "ตามหาตัวได้")
 *  เดิมไม่มีฟังก์ชันนี้เลย — ทีวีที่เพิ่ม/แก้ผ่านเว็บหลังนำเข้า Excel ครั้งแรกจึงไม่มีทางกรอกสถานที่ได้
 *  `sizeInch` (Int) ไม่ได้ต่อสาย — ขนาดหน้าจอทีวีใช้ `Asset.screenSize` (string, generic ร่วมกับจอ) แทน */
export async function updateTvDetail(input: { assetId: number; locationDesc: string | null }): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    const locationDesc = input.locationDesc?.trim() || null;
    const before = await prisma.assetTvDetail.findUnique({ where: { assetId: input.assetId }, select: { locationDesc: true } });
    await prisma.assetTvDetail.upsert({
      where: { assetId: input.assetId },
      create: { assetId: input.assetId, locationDesc },
      update: { locationDesc },
    });
    const changes = diffFields(before ?? {}, { locationDesc }, { locationDesc: "จุดติดตั้ง" });
    if (changes) await logAudit({ entity: "asset", entityId: input.assetId, action: "update", byEmail: email, summary: `แก้ข้อมูลทีวี: ${changes}` });
    revalidatePath("/assets/item/[assetId]", "page");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * เช็ค IP ก่อนกดบันทึกในฟอร์มอุปกรณ์ — รูปแบบ + ซ้ำกับเครื่องอื่น (กติกาเดียวกับ updateNetworkDetail)
 * ให้ฟอร์มเพิ่มเครื่องรู้ก่อนสร้างเครื่อง ไม่งั้นสร้างไปแล้วค่อยล้มที่ IP = บันทึกได้ครึ่งเดียว
 */
export async function checkAssetIp(input: { ipAddress: string; excludeAssetId?: number | null }): Promise<{ ok: boolean; error?: string }> {
  try {
    await requireCap("asset:view");
    const ip = input.ipAddress.trim();
    const fmt = ipv4FormatError(ip);
    if (fmt) return { ok: false, error: fmt };
    if (!ip) return { ok: true };
    const conflict = await prisma.assetNetworkDetail.findFirst({
      where: { ipAddress: ip, ...(input.excludeAssetId != null ? { assetId: { not: input.excludeAssetId } } : {}) },
      select: { asset: { select: { assetId: true, deviceName: true } } },
    });
    if (conflict) return { ok: false, error: `IP ${ip} ถูกใช้อยู่แล้วโดย ${conflict.asset.assetId}${conflict.asset.deviceName ? ` (${conflict.asset.deviceName})` : ""}` };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** แก้รายละเอียดเครือข่าย/Access Control/คลินิก (ip/port/ISP/login) */
export async function updateNetworkDetail(input: {
  assetId: number;
  data: {
    ipAddress?: string | null;
    port?: number | null;
    deviceNumber?: number | null;
    label?: string | null;
    // clinic / network
    publicIp?: string | null;
    dhcpRange?: string | null;
    macAddress?: string | null;
    firmwareVersion?: string | null;
    loginUser?: string | null;
    loginPass?: string | null; // plaintext จากฟอร์ม → เข้ารหัสเป็น loginPassEnc; "" = ไม่แก้
    hikconnectPass?: string | null; // plaintext → hikconnectPassEnc; undefined = ไม่แก้
    // ISP
    ispProvider?: string | null;
    ispPackage?: string | null;
    ispMonthlyPrice?: number | null;
    ispContractMonths?: number | null;
    ispContractEnd?: string | null; // ISO date
    ispSpeedDown?: string | null;
    ispSpeedUp?: string | null;
    // เบอร์ซิม (Router 4G / Access Point / Access Control ที่มีซิมในตัว)
    simNumber?: string | null;
    simRenewalDate?: string | null; // ISO date
  };
}): Promise<ActionResult & { warning?: string }> {
  try {
    const { email } = await requireCap("asset:update");
    const { loginPass, hikconnectPass, ispContractEnd, simRenewalDate, ...rest } = input.data;

    // เข้ารหัสรหัส — undefined = ไม่แตะของเดิม; "" = ล้างรหัส
    const passField: { loginPassEnc?: string | null; hikconnectPassEnc?: string | null } = {};
    if (loginPass !== undefined) passField.loginPassEnc = loginPass ? encrypt(loginPass) : null;
    if (hikconnectPass !== undefined) passField.hikconnectPassEnc = hikconnectPass ? encrypt(hikconnectPass) : null;
    const contractEnd = ispContractEnd ? parseDateInput(ispContractEnd) : ispContractEnd === "" ? null : undefined;
    const simRenewal = simRenewalDate ? parseDateInput(simRenewalDate) : simRenewalDate === "" ? null : undefined;

    const data = {
      ...rest,
      ...passField,
      ...(contractEnd !== undefined ? { ispContractEnd: contractEnd } : {}),
      ...(simRenewal !== undefined ? { simRenewalDate: simRenewal } : {}),
    };

    // เตือน (ไม่บล็อก) ถ้าเบอร์ซิมซ้ำกับอุปกรณ์อื่น — ต่างจากการชน IP ด้านล่างซึ่งบล็อกจริง
    // เพราะเบอร์ซิมซ้ำมักเป็นการคีย์ผิด ไม่ใช่ปัญหาระบบเหมือน IP ชนกัน ผู้ใช้ควรแก้เองได้โดยไม่ถูกบังคับ
    let warning: string | undefined;
    if (rest.simNumber) {
      const dupes = await findDuplicatePhoneNumbers(rest.simNumber, input.assetId);
      if (dupes.length > 0) {
        warning = `เบอร์ซิม ${rest.simNumber} ซ้ำกับ ${dupes.map((d) => d.assetId).join(", ")}`;
      }
    }

    // รูปแบบ IPv4 เท่านั้น — เดิมรับข้อความอะไรก็ได้ (ไม่ใช่แค่ไม่กันชน แต่หน้า IPAM
    // (src/app/(main)/network/ipam/page.tsx) กรอง IP รูปแบบผิดทิ้งเงียบๆ ไม่โผล่ในผังเลย
    // ทำให้อุปกรณ์ที่กรอกผิดหายไปจากผังทั้งที่ต่อเครือข่ายจริงอยู่ — ต้องกันตั้งแต่ต้นทาง)
    const ipErr = ipv4FormatError(rest.ipAddress);
    if (ipErr) return { ok: false, error: ipErr };

    // กัน IP ชนกัน — เดิมไม่เช็คเลย ทำให้ 2 เครื่องได้ IP เดียวกันได้เงียบๆ (สาเหตุ network outage จริง)
    // ช่องว่าง/null ข้ามได้ (ไม่ใช่ IP จริง ไม่มีอะไรให้ชน) เทียบเฉพาะเครื่องอื่นที่ไม่ใช่ตัวเอง
    //
    // เดิม check (findFirst) กับ write (upsert) เป็นคนละ query แยกกัน ไม่มี transaction ป้องกัน —
    // สองคนบันทึก IP เดียวกันพร้อมกันผ่าน check ทั้งคู่แล้วชนกันได้จริง (TOCTOU) ทั้งที่ไฟล์นี้เอง
    // (racks.ts: addRackDevice/moveRackDevice) มี pattern Serializable transaction ป้องกันเรื่อง
    // เดียวกันอยู่แล้ว — ใช้ pattern เดียวกันตรงนี้ด้วยเพราะผลของ IP ชนกันจริงคือ network outage
    // ค่าก่อนแก้ — ไว้สรุปการเปลี่ยนแปลงลง audit (เดิมไม่บันทึกเลย IP ที่ถูกล้างไปจึงย้อนดูไม่ได้ — 2569-10-26)
    const before = await prisma.assetNetworkDetail.findUnique({ where: { assetId: input.assetId } });
    try {
      await prisma.$transaction(async (tx) => {
        await assertIpFreeForAsset(tx, rest.ipAddress, input.assetId);
        await tx.assetNetworkDetail.upsert({
          where: { assetId: input.assetId },
          create: { assetId: input.assetId, ...data },
          update: data,
        });
      }, { isolationLevel: "Serializable" });
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
    const changes = [
      diffFields(before ?? {}, data, NETWORK_AUDIT_LABELS),
      loginPass !== undefined ? (loginPass ? "เปลี่ยนรหัสล็อกอิน" : "ล้างรหัสล็อกอิน") : "",
      hikconnectPass !== undefined ? (hikconnectPass ? "เปลี่ยนรหัส Hik-Connect" : "ล้างรหัส Hik-Connect") : "",
    ].filter(Boolean).join(" · ");
    if (changes) await logAudit({ entity: "asset", entityId: input.assetId, action: "update", byEmail: email, summary: `แก้ข้อมูลเครือข่าย: ${changes}` });
    revalidatePath("/assets/item/[assetId]", "page");
    return { ok: true, warning };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * หาอุปกรณ์อื่นที่ใช้เบอร์เดียวกัน — ค้นข้าม 3 แหล่ง (โทรตั้งโต๊ะ/มือถือ/ซิมเราเตอร์)
 * ใช้เตือนแบบ soft (ไม่บล็อกการบันทึก) เพราะเบอร์ซ้ำในระบบนี้มักเป็นการคีย์ผิด ไม่ใช่ข้อผิดพลาดร้ายแรงแบบ IP ชนกัน
 *
 * ⚠️ ต้องมี requireAuth() แม้จะถูกเรียกจาก action อื่นที่ตรวจสิทธิ์แล้วก็ตาม — ทุก export ในไฟล์
 * "use server" คือ RPC endpoint ที่เบราว์เซอร์ยิงตรงได้ ถ้าไม่ตรวจ จะกลายเป็น oracle ให้ไล่เบอร์โทร
 * ทีละเบอร์เพื่อ map ว่าเบอร์ไหนอยู่กับเครื่องไหนได้โดยไม่ต้องล็อกอิน
 * (กฎนี้บังคับด้วยเทสต์ ui-conventions.test.ts อยู่แล้ว — ฟังก์ชันนี้เคยหลุดกฎมาก่อน)
 */
export async function findDuplicatePhoneNumbers(
  number: string,
  excludeAssetId?: number
): Promise<{ assetId: string; deviceName: string | null }[]> {
  await requireAuth();
  const [phone, mobile, network] = await Promise.all([
    prisma.assetPhoneDetail.findMany({
      where: { phoneNumber: number, assetId: excludeAssetId != null ? { not: excludeAssetId } : undefined },
      select: { asset: { select: { assetId: true, deviceName: true } } },
    }),
    prisma.assetMobileDetail.findMany({
      where: { phoneNumber: number, assetId: excludeAssetId != null ? { not: excludeAssetId } : undefined },
      select: { asset: { select: { assetId: true, deviceName: true } } },
    }),
    prisma.assetNetworkDetail.findMany({
      where: { simNumber: number, assetId: excludeAssetId != null ? { not: excludeAssetId } : undefined },
      select: { asset: { select: { assetId: true, deviceName: true } } },
    }),
  ]);
  return [...phone, ...mobile, ...network].map((r) => r.asset);
}

/** ยี่ห้อ/รุ่นที่เคยบันทึกไว้จริง แยกตาม "ประเภท" (itemType) ภายในหมวดเดียวกัน — ให้ Combobox
 * ยี่ห้อ/รุ่นกรองเหลือเฉพาะของประเภทที่เลือกไว้ (เช่นเลือก "Adapter to LAN" ไม่เอายี่ห้อของ "EXT.HDD"
 * มาปนในลิสต์) คีย์ normalize ด้วย normSerial (trim+lowercase) กันเคส "Adapter"/"adapter " ไม่ match กัน
 * ไม่กรองที่ query เพราะจำนวนแถวต่อหมวดน้อย (หลักร้อย) ดึงมาครั้งเดียวกรองฝั่ง client เร็วกว่าและไม่ต้อง
 * ยิง query ใหม่ทุกครั้งที่ผู้ใช้เปลี่ยนประเภทในฟอร์ม */
async function getBrandSeriesByType(categoryCode: string): Promise<{ brandsByType: Record<string, string[]>; seriesByType: Record<string, string[]> }> {
  const rows = await prisma.asset.findMany({
    where: { category: { code: categoryCode }, itemType: { not: null } },
    select: { itemType: true, brand: true, series: true },
  });
  const brandsByType = new Map<string, Set<string>>();
  const seriesByType = new Map<string, Set<string>>();
  for (const r of rows) {
    const key = normSerial(r.itemType);
    if (!key) continue;
    const b = (r.brand ?? "").trim();
    if (b) (brandsByType.get(key) ?? brandsByType.set(key, new Set()).get(key)!).add(b);
    const s = (r.series ?? "").trim();
    if (s) (seriesByType.get(key) ?? seriesByType.set(key, new Set()).get(key)!).add(s);
  }
  const toSorted = (m: Map<string, Set<string>>) =>
    Object.fromEntries([...m.entries()].map(([k, v]) => [k, [...v].sort((a, b) => a.localeCompare(b))]));
  return { brandsByType: toSorted(brandsByType), seriesByType: toSorted(seriesByType) };
}

/** ค่าที่มีอยู่จริงต่อหมวด สำหรับ Combobox (ประเภท/ยี่ห้อ/รุ่น) + รายชื่อผู้ขายทั้งหมด + สถานที่ + ผู้ให้บริการเน็ต + สาขา */
export async function getAssetFieldOptions(categoryCode: string): Promise<{
  types: string[]; brands: string[]; series: string[]; vendors: string[]; locations: string[]; ispProviders: string[];
  sites: { id: number; code: string; name: string }[];
  brandsByType: Record<string, string[]>; seriesByType: Record<string, string[]>;
}> {
  await requireAuth();
  const where = { category: { code: categoryCode } };
  // แยก query ทีละตัวด้วย allSettled — เดิมใช้ Promise.all() รวมเดียว พอ query ใดพังตัวเดียว
  // (เช่น schema/client ไม่ตรงกันชั่วคราวหลัง migration) ดรอปดาวน์ทุกช่องพร้อมกันจะว่างเปล่าไปหมด
  const [types, brands, series, vendors, locations, ispProviders, sites, byType] = await Promise.allSettled([
    prisma.asset.findMany({ where: { ...where, itemType: { not: null } }, distinct: ["itemType"], select: { itemType: true }, orderBy: { itemType: "asc" } }),
    prisma.asset.findMany({ where: { ...where, brand: { not: null } }, distinct: ["brand"], select: { brand: true }, orderBy: { brand: "asc" } }),
    prisma.asset.findMany({ where: { ...where, series: { not: null } }, distinct: ["series"], select: { series: true }, orderBy: { series: "asc" } }),
    prisma.vendor.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
    // สถานที่ (Asset.location — ข้อความอิสระ) ดึงข้ามทุกหมวดโดยตั้งใจ ไม่กรองตาม categoryCode แบบ 3 ตัวบน
    // เพราะค่าอย่าง "อาคาร Perfect"/"ออกหน่วย" ใช้ร่วมกันได้ทุกหมวด และหมวดที่เพิ่งเปิดใหม่จะได้ไม่ขึ้นดรอปดาวน์ว่าง
    // ⚠️ คนละช่องกับ Asset.siteId ซึ่งตอนนี้เลือกตรงๆ จาก dropdown "สาขา" ในฟอร์มเพิ่มอุปกรณ์แล้ว (ดู add-asset-dialog.tsx)
    // ไม่ได้ถอดจาก assetId อัตโนมัติเหมือนเดิมอีกต่อไป (เดิมรองรับได้แค่ 111/115/123 พอมี 8 สาขาจริงเดาไม่ได้แล้ว)
    // location ยังเป็นข้อความอิสระเหมือนเดิม อย่าสับสนว่าเป็นช่องเดียวกับ siteId
    prisma.asset.findMany({ where: { location: { not: null } }, distinct: ["location"], select: { location: true }, orderBy: { location: "asc" } }),
    // ผู้ให้บริการเน็ต (AssetNetworkDetail.ispProvider) — ดึงข้ามทุกหมวดเหมือน location เพราะค่ายซ้ำกันได้ทุกหมวดเครือข่าย
    prisma.assetNetworkDetail.findMany({ where: { ispProvider: { not: null } }, distinct: ["ispProvider"], select: { ispProvider: true }, orderBy: { ispProvider: "asc" } }),
    // ไม่รวม site ที่เป็น "อาคาร" ล้วนๆ — ใช้เฉพาะผังชั้น/IPAM ไม่ใช่สาขาให้เลือก (ดู SiteKind ใน schema.prisma)
    prisma.site.findMany({ where: { kind: "branch" }, select: { id: true, code: true, name: true }, orderBy: { name: "asc" } }),
    getBrandSeriesByType(categoryCode),
  ]);
  const ok = <T,>(r: PromiseSettledResult<T[]>): T[] => (r.status === "fulfilled" ? r.value : []);
  const clean = (arr: (string | null)[]) => arr.map((v) => (v ?? "").trim()).filter(Boolean);
  return {
    types: dedupeCaseInsensitive(clean(ok(types).map((t) => t.itemType))),
    brands: dedupeCaseInsensitive(clean(ok(brands).map((b) => b.brand))),
    series: dedupeCaseInsensitive(clean(ok(series).map((s) => s.series))),
    vendors: dedupeCaseInsensitive(clean(ok(vendors).map((v) => v.name))),
    locations: dedupeCaseInsensitive(clean(ok(locations).map((l) => l.location))),
    ispProviders: dedupeCaseInsensitive(clean(ok(ispProviders).map((i) => i.ispProvider))),
    sites: ok(sites),
    brandsByType: byType.status === "fulfilled" ? byType.value.brandsByType : {},
    seriesByType: byType.status === "fulfilled" ? byType.value.seriesByType : {},
  };
}

/**
 * รวม 4 อย่างที่ฟอร์มเพิ่มอุปกรณ์ต้องใช้ตอนเปิด (เลข asset_id ถัดไป/ตัวเลือก dropdown/custom fields/
 * field config) ไว้ใน server action เดียว — เดิมยิงแยก 4 รอบพร้อมกันจาก client (นับเป็น 4 HTTP request/
 * 4 รอบเช็กสิทธิ์แยกกัน) แต่ละ request ผ่าน proxy+DB pooler มี overhead คงที่ต่อรอบ รวมกันแล้วรู้สึกช้า
 * มาก โดยเฉพาะผ่าน PgBouncer transaction pooler ที่ยิ่งมี request ย่อยเยอะยิ่งสะสม — ยุบเหลือ request
 * เดียว ค่าใช้จ่ายคงที่นั้นจ่ายแค่ครั้งเดียว ส่วน query ข้างในยังขนานกันเหมือนเดิมด้วย Promise.all
 */
export async function getAddAssetFormData(categoryCode: string): Promise<{
  nextId: string;
  options: Awaited<ReturnType<typeof getAssetFieldOptions>>;
  customFields: CustomFieldRow[];
  fieldConfig: ResolvedFieldConfig;
}> {
  const [nextId, options, customFields, fieldConfig] = await Promise.all([
    nextAssetId(categoryCode),
    getAssetFieldOptions(categoryCode),
    listCustomFields(categoryCode),
    resolveBaseFieldConfig(categoryCode),
  ]);
  return { nextId, options, customFields, fieldConfig };
}

/**
 * เหมือน getAddAssetFormData แต่ตัด nextAssetId ออก (ไดอะล็อกแก้ไขไม่ต้องเดาเลข asset_id ใหม่)
 * ใช้ตอนเปิดไดอะล็อกแก้ไขอุปกรณ์ — เดิมยิงแยก 3 รอบจาก client (getAssetFieldOptions/listCustomFields/
 * resolveBaseFieldConfig) เหมือนฟอร์มเพิ่มอุปกรณ์ก่อนแก้ ปัญหาเดียวกัน แก้เหมือนกัน
 */
export async function getEditAssetFormData(categoryCode: string): Promise<{
  options: Awaited<ReturnType<typeof getAssetFieldOptions>>;
  customFields: CustomFieldRow[];
  fieldConfig: ResolvedFieldConfig;
}> {
  const [options, customFields, fieldConfig] = await Promise.all([
    getAssetFieldOptions(categoryCode),
    listCustomFields(categoryCode),
    resolveBaseFieldConfig(categoryCode),
  ]);
  return { options, customFields, fieldConfig };
}

/** รวมตัวพิมพ์เล็ก-ใหญ่ที่ซ้ำกันในดรอปดาวน์ (เช่น "Dell"/"dell") — ไม่แตะข้อมูลที่บันทึกไว้แล้ว
 * แต่ละอุปกรณ์ยังโชว์ตัวพิมพ์เดิมของตัวเองในหน้ารายละเอียด แก้แค่ตัวเลือกในดรอปดาวน์
 * ข้อมูลเข้ามาเรียง asc อยู่แล้ว ตัวที่เจอก่อนคือตัวที่มาก่อนตามตัวอักษร ไม่ต้อง sort ซ้ำ */
function dedupeCaseInsensitive(arr: string[]): string[] {
  const seen = new Map<string, string>();
  for (const v of arr) {
    const k = v.toLowerCase();
    if (!seen.has(k)) seen.set(k, v);
  }
  return [...seen.values()];
}

// ─── แก้รายการเคลื่อนย้ายที่คีย์ผิด (ยกเลิก + ลงใหม่) ─────────────────────────
/**
 * ห้ามแก้ทับและห้ามลบแถวจริง — ระบบนี้เป็นหลักฐาน ISO (ดู src/lib/movement-correction.ts)
 * หนึ่ง transaction: void ของเดิม → insert แถวใหม่ที่ชี้กลับไปหาของเดิม → (ถ้าเป็นรายการล่าสุด) คำนวณสถานะใหม่
 */
export async function correctMovement(input: {
  movementId: number;
  reason: string;
  movementType: MoveType | "transfer";
  toEmployeeId?: number | null;
  recipientName?: string | null;
  toDepartmentId?: number | null;
  toLocation?: string | null;
  movementDate?: string | null;
  documentNo?: string | null;
  note?: string | null;
  revalidatePaths?: string[];
}): Promise<ActionResult & { warning?: string }> {
  try {
    await requireCap("asset:update");
    const reason = input.reason.trim();
    if (!reason) return { ok: false, error: "ต้องระบุเหตุผลที่แก้ไข" };
    const { email } = await getOperator();

    let warning: string | undefined;
    let assetRef = "";
    let summary = "";

    await prisma.$transaction(async (tx) => {
      const old = await tx.assetMovement.findUniqueOrThrow({ where: { id: input.movementId } });
      if (old.voidedAt) throw new Error("รายการนี้ถูกยกเลิกไปแล้ว");

      const siblings = await tx.assetMovement.findMany({
        where: { assetId: old.assetId },
        select: { id: true, movementDate: true, voidedAt: true, movementType: true },
      });
      const restate = isLatestLiveMovement(old.id, siblings);

      const movementDate = input.movementDate ? (parseDateInput(input.movementDate) ?? old.movementDate) : old.movementDate;
      await tx.assetMovement.update({
        where: { id: old.id },
        data: { voidedAt: new Date(), voidedByEmail: email, voidReason: reason },
      });
      const fresh = await tx.assetMovement.create({
        data: {
          assetId: old.assetId,
          movementType: input.movementType,
          // ต้นทางคัดลอกจากแถวเดิม — สิ่งที่คนคีย์ผิดคือ "ปลายทาง" ไม่ใช่ "ของเดิมมาจากไหน"
          fromEmployeeId: old.fromEmployeeId,
          fromDepartmentId: old.fromDepartmentId,
          fromLocation: old.fromLocation,
          toEmployeeId: input.toEmployeeId ?? null,
          recipientName: input.toEmployeeId ? null : input.recipientName ?? null,
          toDepartmentId: input.toDepartmentId ?? null,
          toLocation: input.toLocation ?? null,
          movementDate,
          performedByEmail: email,
          documentNo: input.documentNo ?? old.documentNo,
          notes: input.note ?? old.notes,
          correctsMovementId: old.id,
        },
      });

      const asset = await tx.asset.findUniqueOrThrow({ where: { id: old.assetId }, select: { assetId: true } });
      assetRef = asset.assetId;
      summary = `แก้รายการเคลื่อนย้าย #${old.id} → #${fresh.id} · ${reason}`;

      if (restate) {
        const patch = assetStateFromMovement({
          movementType: input.movementType,
          toEmployeeId: input.toEmployeeId,
          toDepartmentId: input.toDepartmentId,
          toLocation: input.toLocation,
        });
        // แก้ย้อนหลังจนเครื่องไปอยู่กับคนอื่น = ตั้งผู้ถือครองใหม่ ต้องผ่านด่านจองพนักงานใหม่เหมือน issueAsset
        if (patch.assignedTo != null) {
          const reserved = await reservationBlockedReason(tx, old.assetId, patch.assignedTo);
          if (reserved) throw new Error(reserved);
        }
        await tx.asset.update({
          where: { id: old.assetId },
          data: {
            status: patch.status,
            assignedTo: patch.assignedTo,
            // แผนก/สถานที่ที่ปล่อยว่างไว้ในฟอร์ม = "ไม่ได้เปลี่ยน" ไม่ใช่ "ล้างทิ้ง"
            departmentId: patch.departmentId ?? undefined,
            location: patch.location ?? undefined,
            assignedDate: patch.assignedTo != null ? movementDate : null,
          },
        });
      } else {
        warning = MOVEMENT_CORRECTION_WARNING;
      }
    });

    await logAudit({ entity: "asset_movement", entityId: input.movementId, entityRef: assetRef, action: "update", summary, byEmail: email });
    revalidate([...(input.revalidatePaths ?? []), "/movements", "/defects", "/reports/compliance"]);
    revalidatePath("/assets/item/[assetId]", "page");
    updateTag("dashboard-alerts");
    return { ok: true, warning };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * ลบรายการเคลื่อนย้าย **ถาวร** — สำหรับข้อมูลที่แอดมินคีย์ตอนทดสอบระบบเท่านั้น
 *
 * ⚠️ นี่คือข้อยกเว้นของกฎ "ห้ามลบแถว movement จริง" (DESIGN.md §15) ที่ผู้ใช้อนุมัติเป็นกรณีพิเศษ
 * ทางปกติของการคีย์ผิดยังคงเป็น `correctMovement` (void + ลงรายการใหม่) ซึ่งเก็บหลักฐานไว้ครบ
 * ตัวนี้มีไว้ล้างข้อมูลทดสอบที่ไม่ควรอยู่ในประวัติตั้งแต่แรก จึงจำกัดที่ `asset:delete`
 * (adminDefault: true → เท่ากับ admin เท่านั้นโดยค่าเริ่มต้น)
 *
 * สองเรื่องที่ต้องทำให้ถูก ไม่งั้นข้อมูลเพี้ยนแบบตามไม่เจอ:
 * 1. เขียน audit log **ก่อน** ลบ พร้อม snapshot ของทั้งแถว — ลบแล้วไม่เหลืออะไรให้สืบ
 * 2. ถ้าแถวที่ลบเป็นตัวที่กำหนดสถานะปัจจุบัน ต้องคำนวณสถานะใหม่จากรายการที่เหลือ
 *    ไม่งั้นเครื่องค้างสถานะที่ไม่มีที่มา (เช่น ลบ assign ทิ้งแต่เครื่องยังขึ้นว่ามีผู้ถือครอง)
 */
export async function deleteMovementHard(input: {
  movementId: number;
  reason: string;
  revalidatePaths?: string[];
}): Promise<ActionResult> {
  try {
    await requireCap("asset:delete");
    const reason = input.reason.trim();
    if (!reason) return { ok: false, error: "ต้องระบุเหตุผลที่ลบ" };
    const { email } = await getOperator();

    let assetRef = "";
    let snapshot = "";

    await prisma.$transaction(async (tx) => {
      const target = await tx.assetMovement.findUniqueOrThrow({ where: { id: input.movementId } });
      const asset = await tx.asset.findUniqueOrThrow({ where: { id: target.assetId }, select: { assetId: true } });
      assetRef = asset.assetId;
      snapshot = JSON.stringify(target);

      const siblings = await tx.assetMovement.findMany({
        where: { assetId: target.assetId },
        select: { id: true, movementDate: true, voidedAt: true, movementType: true, toEmployeeId: true, toDepartmentId: true, toLocation: true },
      });

      // แถวที่ "แก้" แถวนี้อยู่ (correctsMovementId) ต้องเคลียร์ FK ก่อน ไม่งั้นลบไม่ผ่าน
      await tx.assetMovement.updateMany({
        where: { correctsMovementId: target.id },
        data: { correctsMovementId: null },
      });
      await tx.movementAttachment.deleteMany({ where: { movementId: target.id } });
      await tx.assetMovement.delete({ where: { id: target.id } });

      // สถานะปัจจุบันมาจากแถวนี้หรือเปล่า — ถ้าใช่ ต้องย้อนตามรายการที่เหลือ
      if (isLatestLiveMovement(target.id, siblings)) {
        const next = latestLiveAfterRemoval(target.id, siblings);
        if (next) {
          const patch = assetStateFromMovement(next);
          await tx.asset.update({
            where: { id: target.assetId },
            data: {
              status: patch.status,
              assignedTo: patch.assignedTo,
              departmentId: patch.departmentId ?? undefined,
              location: patch.location ?? undefined,
              assignedDate: patch.assignedTo != null ? next.movementDate : null,
            },
          });
        } else {
          // ไม่เหลือประวัติเลย — กลับเป็น "สำรอง ไม่มีเจ้าของ" ซึ่งเป็นสถานะตั้งต้นของเครื่องที่เพิ่งรับเข้า
          await tx.asset.update({
            where: { id: target.assetId },
            data: { status: "spare", assignedTo: null, assignedDate: null },
          });
        }
      }
    });

    await logAudit({
      entity: "asset_movement", entityId: input.movementId, entityRef: assetRef, action: "delete",
      summary: `ลบรายการเคลื่อนย้าย #${input.movementId} ถาวร · ${reason} · snapshot: ${snapshot}`,
      byEmail: email,
    });
    revalidate([...(input.revalidatePaths ?? []), "/movements", "/defects", "/reports/compliance"]);
    revalidatePath("/assets/item/[assetId]", "page");
    updateTag("dashboard-alerts");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
