"use server";

import { reservationBlockedReason } from "@/lib/onboarding/reserve-guard";
import { findOrCreateVendorId } from "@/lib/vendor-resolve";
import { revalidatePath, updateTag } from "next/cache";
import { Prisma, type RepairOutcome, type RepairType, type ClaimOutcome } from "@prisma/client";
import { isClaimOutcomeUnresolved } from "@/lib/claim-outcome";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit, diffFields } from "./audit";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
import { parseDateInput, thTodayDate, todayISOInThailand } from "@/lib/utils";
import { getRepairApprovalThreshold, needsRepairApproval } from "@/lib/repair-approval";
import { sumPartsCost } from "@/lib/repair-parts-cost";
import { findActiveSerialClash } from "@/lib/assets/serial-clash";
import { syncRequestFromTicket, revalidateServiceRequestPages } from "@/lib/request-sync";
import { purgeMedia } from "@/lib/storage-cleanup";
import { OPEN_TICKET_WHERE, REPAIR_STATUS_LABEL, isOpenRepairStatus } from "@/lib/repair-status";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { cancelIssueInTx } from "@/lib/stock/cancel-issue";
import { LOOKUP_TAGS } from "@/lib/lookups";
import { REPAIR_TYPE_LABEL } from "@/lib/repair-type";
import { scheduleRefresh } from "@/lib/realtime/broadcast";
import { openRepairBlockedReason } from "@/lib/assets/status-guards";

type ActionResult = { ok: boolean; error?: string };


function revalidateRepairs() {
  revalidatePath("/repairs");
  revalidatePath("/assets/item/[assetId]", "page");
  revalidatePath("/movements");
  // การ์ด "กำลังซ่อม/เคลม" บน dashboard นับใบซ่อมที่เปิดอยู่ และถูก unstable_cache ครอบไว้ 120 วิ
  // ถ้าไม่ล้างที่นี่ ผู้ใช้ปิดงานซ่อมแล้วกลับไปหน้าแรก จะยังเห็นเลขเดิมค้างอยู่สองนาที
  updateTag("dashboard-counts");
  // รายการอุปกรณ์โชว์ชิป "กำลังซ่อม" ที่อนุมานจากใบซ่อม — ต้องอัปเดตตามด้วย
  revalidatePath("/assets", "layout");
  // /assets/* หมวดต่างๆ (assets-query.ts) และ /repairs (page.tsx) ครอบด้วย unstable_cache — updateTag
  // คู่กันเสมอ (revalidatePath ไม่แตะ Data Cache ของ unstable_cache) กันชิป "กำลังซ่อม"/ตัวเลขค้างเก่า
  updateTag(PAGE_CACHE_TAGS.assets);
  updateTag(PAGE_CACHE_TAGS.repairsDashboard);
  // คำร้องที่เปิดใบซ่อมไว้แสดงสถานะใบ และรับคืนแล้วคำร้องปิดเอง — กระดานคำร้องต้องได้ทั้งแท็กและสัญญาณด้วย
  // (เดิมกระดานคำร้องที่เปิดค้างไว้ไม่รู้ว่าคำร้องถูกปิดไปแล้ว จนกด refresh เอง)
  updateTag(PAGE_CACHE_TAGS.serviceRequests);
  // เตะหน้า /repairs ที่เปิดค้างอยู่บนเครื่องอื่นให้ดึงข้อมูลใหม่เอง (ดู lib/realtime/topics.ts)
  scheduleRefresh(["repair-tickets", "repair-requests"]);
}

/**
 * เลขใบซ่อมถัดไป — อิงเลข "สูงสุด" ที่มีจริงของปีนั้น (ไม่ใช้ count ที่พังเมื่อมีการลบ)
 * รับ tx ได้ เพื่ออ่านค่าภายในทรานแซกชันเดียวกับตอน create → กัน race
 */
async function nextTicketNo(client: Prisma.TransactionClient | typeof prisma = prisma): Promise<string> {
  const year = Number(todayISOInThailand().slice(0, 4)) + 543; // พ.ศ. ตามเวลาไทย (Vercel เป็น UTC — 1 ม.ค. ก่อน 07:00 น. เคยได้ปีเก่า)
  const prefix = `RP-${year}-`;
  const rows = await client.repairTicket.findMany({ where: { ticketNo: { startsWith: prefix } }, select: { ticketNo: true } });
  let max = 0;
  for (const r of rows) {
    const n = parseInt(r.ticketNo.slice(prefix.length), 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `${prefix}${String(max + 1).padStart(4, "0")}`;
}

/** เปิดใบงานซ่อม/เคลม → asset เข้าสถานะ repair + log movement repair_out */
export async function openRepair(input: {
  assetId: number;
  type: "repair" | "claim" | "internal";
  vendorName?: string | null;
  symptom?: string | null;
  /** ค่าประมาณการ — เขียนได้แค่ตอนเปิดใบเท่านั้น ไม่ใช่ค่าใช้จ่ายจริง (ดู CONTEXT.md "Estimated Cost vs Actual Cost") */
  estimatedCost?: number | null;
  claimRef?: string | null;
  claimOutcome?: ClaimOutcome | null;
  replacementSerial?: string | null;
  assetComponentId?: number | null;
  /** ผู้ซ่อมจริง — สำคัญมากตอน type="internal" (ซ่อมภายในทีม IT เอง) เพื่อรู้ว่า IT คนไหนทำ
   *  ใช้ได้กับ type อื่นด้วย (เช่น ช่างร้านที่มาซ่อม) แต่ไม่บังคับ */
  technicianName?: string | null;
  /** ส่งชิ้นส่วนไปพร้อมทั้งเครื่องหรือไม่ — มีผลเฉพาะเมื่อระบุ assetComponentId
   *  false/ไม่ระบุ = เครื่องยังใช้งานได้ อยู่กับผู้ใช้เดิม สถานะไม่เปลี่ยน */
  machineGoesToo?: boolean;
  sentDate?: string | null;
  expectedReturn?: string | null;
  /** ผู้นำเครื่องมาส่งซ่อม — เลือกพนักงานจริงได้ (auto resolve แผนก) หรือพิมพ์ชื่อเอง ก็ได้ ทั้งหมดออปชัน */
  handedOverByName?: string | null;
  handedOverByEmployeeId?: number | null;
  handedOverDepartmentId?: number | null;
  /** ลายเซ็นผู้ส่งซ่อม (data URL PNG) — ออปชัน ไม่บังคับ (กันบล็อกงานด่วน) */
  signatureDataUrl?: string | null;
}): Promise<ActionResult & { ticketNo?: string; id?: number }> {
  try {
    const { email } = await requireCap("repair:create");
    // "อาการ/รายละเอียด" เดิมบังคับกรอกแค่ฝั่ง client (disabled ปุ่มถ้าว่าง) — ตามมาตรฐานฟอร์มใหม่
    // ปุ่มฝั่ง client เปิดไว้เสมอแล้ว (DESIGN.md §7) จึงต้องบังคับที่นี่ก่อนเขียนอะไรทั้งนั้น
    if (!input.symptom?.trim()) {
      return { ok: false, error: "กรุณากรอกอาการ/รายละเอียดปัญหา" };
    }
    let ticketNo = "";
    let ticketId: number | undefined;
    // สร้างเลขภายในทรานแซกชัน + retry ถ้าเลขชนกัน (P2002) จาก race ที่หลงเหลือ
    for (let attempt = 0; ; attempt++) {
      try {
        await prisma.$transaction(async (tx) => {
          const asset = await tx.asset.findUniqueOrThrow({ where: { id: input.assetId } });
          // เครื่องที่ปลดระวาง/สูญหาย/โอนออกไปแล้ว เปิดใบซ่อมไม่ได้ (ใช้กับ convertRequestToTicket ด้วย เพราะเรียกผ่านที่นี่)
          const gone = openRepairBlockedReason(asset.status);
          if (gone) throw new Error(gone);
          // กันเปิดใบซ่อม "ทั้งเครื่อง" ซ้ำ — เครื่องที่สถานะเป็น repair อยู่แล้วแปลว่ามีใบซ่อมทั้งเครื่องเปิดอยู่จริง
          // (asset.status ถูกตั้งเป็น repair เฉพาะตอน machineGoesToo=true เท่านั้น ดูด้านล่าง) เปิดซ้ำจะทำให้
          // นับค่าใช้จ่าย/บอร์ดของค้างที่ร้านผิดเป็น 2 เท่า และไม่รู้ว่าใบไหนคือใบจริง
          // ไม่บล็อกกรณีส่งเฉพาะชิ้นส่วน (machineGoesToo=false) เพราะเครื่องยังอยู่ ส่งเคลมหลายชิ้นพร้อมกันได้จริง
          const machineGoesToo = input.assetComponentId == null || input.machineGoesToo === true;
          if (machineGoesToo && asset.status === "repair") {
            const openTicket = await tx.repairTicket.findFirst({ where: { assetId: input.assetId, ...OPEN_TICKET_WHERE }, select: { ticketNo: true } });
            if (openTicket) throw new Error(`เครื่องนี้มีใบซ่อม ${openTicket.ticketNo} เปิดอยู่แล้ว — รับคืนใบเดิมก่อนเปิดใบใหม่`);
          }
          ticketNo = await nextTicketNo(tx);
          const vendorId = await findOrCreateVendorId(tx, input.vendorName);
          // เลือกพนักงานจริงแต่ไม่ได้ระบุแผนกมา → resolve จากแผนกของพนักงานคนนั้นให้เอง (ฝั่ง server ไม่พึ่ง client)
          let handedOverDeptId = input.handedOverDepartmentId ?? null;
          if (input.handedOverByEmployeeId != null && handedOverDeptId == null) {
            const emp = await tx.employee.findUnique({ where: { id: input.handedOverByEmployeeId }, select: { departmentId: true } });
            handedOverDeptId = emp?.departmentId ?? null;
          }
          const ticket = await tx.repairTicket.create({
            data: {
              ticketNo,
              assetId: input.assetId,
              type: input.type,
              status: "in_progress",
              vendorName: input.vendorName ?? null,
              vendorId,
              symptom: input.symptom ?? null,
              estimatedCost: input.estimatedCost ?? null,
              claimRef: input.claimRef ?? null,
              claimOutcome: input.claimOutcome ?? (input.type === "claim" ? "pending" : null),
              replacementSerial: input.replacementSerial ?? null,
              assetComponentId: input.assetComponentId ?? null,
              sentDate: input.sentDate ? parseDateInput(input.sentDate) ?? thTodayDate() : thTodayDate(),
              expectedReturn: input.expectedReturn ? parseDateInput(input.expectedReturn) : null,
              technicianName: input.technicianName?.trim() || null,
              createdByEmail: email,
              handedOverByName: input.handedOverByName?.trim() || null,
              handedOverByEmployeeId: input.handedOverByEmployeeId ?? null,
              handedOverDepartmentId: handedOverDeptId,
            },
          });
          ticketId = ticket.id;
          // ส่งเฉพาะชิ้นส่วนโดยเครื่องยังอยู่กับผู้ใช้ → ห้ามแตะสถานะเครื่องและห้ามสร้าง movement
          // ไม่งั้นคอมที่ยังตั้งอยู่บนโต๊ะจะกลายเป็น "ส่งซ่อม" ทั้งเครื่อง และตอนรับคืน
          // closeRepair(backToStatus: spare) จะล้างผู้ถือครองทิ้งด้วย (machineGoesToo คำนวณไว้แล้วด้านบน)
          if (machineGoesToo) {
            await tx.assetMovement.create({
              data: {
                assetId: input.assetId,
                movementType: "repair_out",
                fromEmployeeId: asset.assignedTo,
                fromLocation: asset.location,
                movementDate: thTodayDate(),
                performedByEmail: email,
                documentNo: ticketNo,
                notes: input.symptom ?? null,
              },
            });
            await tx.asset.update({ where: { id: input.assetId }, data: { status: "repair" } });
          }
        });
        break; // สำเร็จ
      } catch (e) {
        const dup = e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
        if (dup && attempt < 4) continue; // เลขชน → ลองใหม่ (สูงสุด 5 ครั้ง)
        throw e;
      }
    }
    // อัปโหลดลายเซ็น "หลัง" สร้างใบสำเร็จ (ต้องรู้ ticketId ก่อน) — กัน orphan file ถ้าเลขใบชนแล้ว retry ซ้ำหลายรอบ
    if (ticketId != null && input.signatureDataUrl) {
      const intakeSignaturePath = await uploadRepairSignature(ticketId, input.signatureDataUrl, "intake-signature");
      if (intakeSignaturePath) await prisma.repairTicket.update({ where: { id: ticketId }, data: { intakeSignaturePath } });
    }
    await logAudit({ entity: "repair", entityRef: ticketNo, action: "create", byEmail: email, summary: `เปิดใบงาน${input.type === "claim" ? "เคลม" : "ซ่อม"}` });
    if (input.technicianName?.trim()) updateTag(LOOKUP_TAGS.technicianNames);
    if (input.handedOverByName?.trim() && !input.handedOverByEmployeeId) updateTag(LOOKUP_TAGS.handedOverByNames);
    revalidateRepairs();
    return { ok: true, ticketNo, id: ticketId };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function updateRepair(input: {
  id: number;
  // status จำกัดเฉพาะสถานะที่ "ยังเปิดอยู่" เท่านั้น — ปิดงาน (returned) ต้องผ่าน closeRepair/
  // returnComponentFromRepair และยกเลิกต้องผ่าน cancelRepair เท่านั้น สองตัวนั้นคุมวงเงินอนุมัติ
  // สร้าง movement/คืนสต็อก และ sync คำร้องต้นทางให้ครบ ถ้า type ตรงนี้ยอมรับ returned/cancelled
  // ได้ด้วยจะกลายเป็นทางลัดปิด/ยกเลิกงานที่ข้าม side-effect ทั้งหมดนั้นไปเงียบ ๆ
  data: {
    type?: RepairType; vendorName?: string | null; technicianName?: string | null; symptom?: string | null; resolution?: string | null; outcome?: RepairOutcome | null;
    /** เขียนได้เสมอไม่ว่าใบจะเปิดหรือปิดแล้ว (แก้ประมาณการระหว่างทำงาน) */
    estimatedCost?: number | null;
    /** แก้ค่าใช้จ่ายจริงย้อนหลัง — มีความหมายเฉพาะตอนใบปิดแล้วเท่านั้น (เช่น ได้ใบเสร็จจริงมาทีหลังแล้วตัวเลข
     * ต่างจากตอนปิดงาน) ห้ามเขียนตอนใบยังเปิดอยู่ ไม่งั้นจะเป็นค่าใช้จ่ายจริงทั้งที่ยังไม่ปิดงาน */
    cost?: number | null;
    claimRef?: string | null; claimOutcome?: ClaimOutcome | null; replacementSerial?: string | null; expectedReturn?: string | null; status?: "open" | "in_progress" | "waiting_parts";
  };
}): Promise<ActionResult> {
  try {
    const { email } = await requireCap("repair:update");
    if (input.data.status && !["open", "in_progress", "waiting_parts"].includes(input.data.status)) {
      return { ok: false, error: "เปลี่ยนสถานะเป็นค่านี้ทางนี้ไม่ได้ ใช้ปุ่มรับคืน/ยกเลิกที่หน้ารายละเอียดแทน" };
    }
    const before = await prisma.repairTicket.findUnique({ where: { id: input.id } });
    // ห้ามแก้ "ผลการซ่อม" ย้อนหลังหลังปิดใบแล้ว — returnComponentFromRepair/closeRepair ใช้ outcome
    // ตอนปิดใบไปสร้าง/ลบ/เปลี่ยนสถานะ AssetComponent ไปแล้วจริง (เช่น "เปลี่ยนตัวใหม่" สร้างชิ้นส่วนใหม่
    // + ปิดชิ้นเก่าให้อัตโนมัติ) ถ้าแก้ตรงนี้ทีหลังได้อิสระ ผลลัพธ์ที่โชว์จะไม่ตรงกับสถานะ BOM จริงอีกต่อไป
    // (เจอเคสจริง — ใบซ่อมโชว์ "ซ่อมได้ ใช้ตัวเดิม" ทั้งที่ BOM มีรอยของ "เปลี่ยนตัวใหม่" ครบ)
    if (before?.status === "returned" && "outcome" in input.data && input.data.outcome !== before.outcome) {
      return { ok: false, error: "ใบซ่อมนี้ปิดไปแล้ว แก้ผลการซ่อมย้อนหลังไม่ได้ (กระทบข้อมูล BOM ที่บันทึกไปแล้วตอนรับคืน)" };
    }
    // cost = ค่าใช้จ่ายจริง มีความหมายเฉพาะหลังปิดงานแล้ว (ดู CONTEXT.md "Estimated Cost vs Actual Cost")
    // ใบที่ยังเปิดอยู่แก้ได้แค่ estimatedCost เท่านั้น กันเขียนค่าใช้จ่ายจริงทั้งที่งานยังไม่เสร็จ
    if (before?.status !== "returned" && "cost" in input.data) {
      return { ok: false, error: "ใบซ่อมนี้ยังไม่ปิดงาน — แก้ได้แค่ค่าประมาณการ ค่าใช้จ่ายจริงตั้งได้ตอนรับคืนเท่านั้น" };
    }
    // แก้ชื่อร้าน = ต้อง resolve vendorId ใหม่ด้วย ไม่งั้นใบนี้หลุดจากการจัดกลุ่ม/คะแนนผู้ขาย
    // ทำใน transaction เดียวกับการอัปเดตใบ เพราะเป็นสองการเขียนที่ต้องสำเร็จหรือล้มพร้อมกัน
    const vendorNameChanged = "vendorName" in input.data && input.data.vendorName !== before?.vendorName;
    // เปลี่ยนประเภทเป็น "เคลม" ทีหลัง (ตอนแรกไม่ได้เปิดเป็นเคลม) ต้องมี claimOutcome ตั้งต้นเหมือนตอน
    // openRepair (บรรทัด ~121) ไม่งั้นช่อง "ผลเคลม" จะว่างตลอดโดยไม่มีทางกรอกครั้งแรก
    const becomingClaim = input.data.type === "claim" && before?.type !== "claim";
    await prisma.$transaction(async (tx) => {
      // ต้องผูก vendorId ใหม่ทุกครั้งที่ชื่อร้านเปลี่ยน — เดิมเขียนแค่ vendorName ใบซ่อมหลุดจากคะแนนร้านเงียบ ๆ
      const vendorId = vendorNameChanged ? await findOrCreateVendorId(tx, input.data.vendorName) : undefined;
      await tx.repairTicket.update({
      where: { id: input.id },
      data: {
        // ตั้งใจไม่ล้าง vendorName/vendorId/ฟิลด์เคลมตอนเปลี่ยนประเภท — ใบอาจเคยอยู่ร้านจริงมาก่อน
        // ลบเงียบ ๆ ตรงนี้กู้คืนไม่ได้ ฝั่ง dialog ซ่อนช่องที่ไม่เกี่ยวแทนการล้างค่า
        type: input.data.type,
        vendorName: input.data.vendorName,
        ...(vendorNameChanged ? { vendorId } : {}),
        technicianName: "technicianName" in input.data ? (input.data.technicianName?.trim() || null) : undefined,
        symptom: input.data.symptom,
        resolution: input.data.resolution,
        outcome: input.data.outcome,
        estimatedCost: input.data.estimatedCost,
        cost: input.data.cost,
        claimRef: input.data.claimRef,
        claimOutcome: input.data.claimOutcome ?? (becomingClaim ? "pending" : undefined),
        replacementSerial: input.data.replacementSerial,
        expectedReturn: input.data.expectedReturn ? parseDateInput(input.data.expectedReturn) : undefined,
        status: input.data.status,
        },
      });
    });
    const d = input.data;
    const changes = before ? diffFields(
      { type: REPAIR_TYPE_LABEL[before.type], vendorName: before.vendorName, technicianName: before.technicianName, symptom: before.symptom, resolution: before.resolution, outcome: before.outcome,
        estimatedCost: before.estimatedCost != null ? Number(before.estimatedCost) : null, cost: before.cost != null ? Number(before.cost) : null, claimRef: before.claimRef, status: REPAIR_STATUS_LABEL[before.status] },
      { ...d, type: d.type ? REPAIR_TYPE_LABEL[d.type] : undefined, status: d.status ? REPAIR_STATUS_LABEL[d.status] : undefined, estimatedCost: d.estimatedCost, cost: d.cost },
      { type: "ประเภทงาน", vendorName: "ผู้ให้บริการ", technicianName: "ผู้ซ่อม", symptom: "อาการ", resolution: "ผลซ่อม", outcome: "ผลการซ่อม", estimatedCost: "ค่าประมาณการ", cost: "ค่าใช้จ่ายจริง", claimRef: "เลขเคลม", status: "สถานะ" },
    ) : "";
    await logAudit({ entity: "repair", entityId: input.id, entityRef: before?.ticketNo, action: "update", byEmail: email, summary: changes ? `แก้ไขใบซ่อม: ${changes}` : "แก้ไขใบซ่อม" });
    if (input.data.technicianName?.trim()) updateTag(LOOKUP_TAGS.technicianNames);
    if (input.data.status && input.data.status !== before?.status) await syncRequestFromTicket(input.id, input.data.status);
    revalidateRepairs();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * อัปโหลดลายเซ็นผู้รับคืน (ถ้ามี) แล้วคืน path — รูปแบบเดียวกับ uploadCustodySignature ของใบยืม
 * คืน null เงียบ ๆ เมื่อไม่ได้เซ็นหรือฟอร์แมตผิด (การเซ็นเป็นออปชัน ไม่ควรทำให้ปิดงานไม่ได้)
 */
/** kind = "received-signature" (ตอนรับคืน) | "intake-signature" (ตอนส่งเข้าซ่อม) — คนละไฟล์คนละคอลัมน์ */
async function uploadRepairSignature(ticketId: number, dataUrl: string | null | undefined, kind: "received-signature" | "intake-signature" = "received-signature"): Promise<string | null> {
  if (!dataUrl?.startsWith("data:image/png;base64,")) return null;
  const buffer = Buffer.from(dataUrl.split(",")[1], "base64");
  const path = `repairs/${ticketId}/${kind}-${Date.now()}.png`;
  const admin = createAdminClient();
  const { error } = await admin.storage.from(MEDIA_BUCKET).upload(path, buffer, { contentType: "image/png", upsert: false });
  return error ? null : path;
}

/** รับคืนจากซ่อม → ticket returned + asset กลับ spare + log repair_in */
export async function closeRepair(input: {
  id: number;
  resolution?: string | null;
  /** ผลการซ่อมแบบมีโครงสร้าง — ใช้กรอง/สรุปรายงานได้ (resolution ยังเป็นรายละเอียดข้อความเสริม) */
  outcome?: RepairOutcome | null;
  /** บังคับกรอกก่อนปิดใบที่ type=claim (เช็คในฟังก์ชันนี้) — ใบซ่อม/ซ่อมภายในไม่บังคับ */
  claimOutcome?: ClaimOutcome | null;
  cost?: number | null;
  backToStatus?: "spare" | "active";
  returnedDate?: string | null;   // ISO — วันรับคืนจริง (default วันนี้)
  receivedBy?: string | null;     // ชื่อผู้รับคืน (แสดงผล/พิมพ์ใบซ่อม — เก็บไว้ backward-compat)
  /** ผู้รับคืนแบบมีโครงสร้าง — เลือกพนักงานจริงได้ (auto resolve แผนก) หรือพิมพ์ชื่อเอง (recipientName) ก็ได้ */
  toEmployeeId?: number | null;
  recipientName?: string | null;
  toDepartmentId?: number | null;
  /** ลายเซ็นผู้รับคืน (data URL PNG) — ออปชัน ลงคอลัมน์ signaturePath ที่มีมานานแต่ไม่เคยถูกใช้ */
  signatureDataUrl?: string | null;
  /** เฉพาะ outcome = "replaced" (ได้ของทดแทน S/N ใหม่ทั้งเครื่อง เช่น เคลม EXT.HDD/อุปกรณ์ทั้งชิ้น
   * ไม่ใช่แค่ชิ้นส่วนย่อย — กรณีนั้นใช้ returnComponentFromRepair แทน) — เขียนทับ Asset.serialNo เดิม
   * เดิมไม่มีช่องนี้เลยทั้งที่ label ตัวเลือก "replaced" บอกว่า "(S/N ใหม่)" ตรงๆ (ผู้ใช้แจ้ง 2569-09-15) */
  newSerialNo?: string | null;
}): Promise<ActionResult> {
  try {
    const { email } = await requireCap("repair:update");
    // ใบซ่อมชิ้นส่วนต้องรับคืนที่หน้ารายละเอียดเครื่อง (returnComponentFromRepair)
    // เพราะต้องบันทึกว่าได้ตัวเดิมคืน เปลี่ยนตัวใหม่ หรือเคลมไม่ผ่าน — closeRepair ไม่รู้เรื่องนี้
    // เช็คก่อนเขียนอะไรทั้งนั้น กันไม่ให้มีทางลัดมาปิดใบซ่อมชิ้นส่วนแบบไม่สมบูรณ์
    const preCheck = await prisma.repairTicket.findUnique({ where: { id: input.id }, select: { assetComponentId: true, approvedAt: true, type: true, claimOutcome: true, status: true, deletedAt: true } });
    // ปิดได้เฉพาะใบที่ยังเปิดอยู่ — เดิมไม่เช็ค กดรับคืนซ้ำ/รับคืนใบที่ยกเลิกแล้ว จะเขียน repair_in ซ้ำและตีสถานะเครื่องใหม่
    // (เช็คซ้ำแบบ atomic ในทรานแซกชันด้านล่างอีกชั้น กันกดพร้อมกันสองหน้าต่าง)
    if (!preCheck || preCheck.deletedAt || !isOpenRepairStatus(preCheck.status)) {
      return { ok: false, error: "ใบซ่อมนี้ปิดหรือยกเลิกไปแล้ว" };
    }
    if (preCheck?.assetComponentId != null) {
      return { ok: false, error: "ใบนี้เป็นใบซ่อมชิ้นส่วน ต้องรับคืนจากหน้ารายละเอียดเครื่อง เพื่อบันทึกว่าได้ตัวเดิมคืน เปลี่ยนตัวใหม่ หรือเคลมไม่ผ่าน" };
    }
    // ใบเคลม (type=claim) ต้องรู้ผลเคลมจริงก่อนปิดงาน — ไม่งั้น claimOutcome ค้าง "pending" ตลอดไปได้
    // ทั้งที่ใบปิดไปแล้ว (เจอจาก /grill-with-docs) รับค่าจาก param นี้ได้เลย หรือถ้าเคยตั้งไว้แล้วผ่าน
    // updateRepair ก่อนหน้าก็พอ ไม่ต้องกรอกซ้ำ
    const finalClaimOutcome = input.claimOutcome ?? preCheck?.claimOutcome ?? null;
    if (preCheck?.type === "claim" && isClaimOutcomeUnresolved(finalClaimOutcome)) {
      return { ok: false, error: "ใบนี้เป็นใบเคลม กรุณาระบุผลเคลม (อนุมัติ/ไม่อนุมัติ/เปลี่ยนเครื่อง/ซ่อมให้) ก่อนปิดงาน" };
    }
    // "ได้ของทดแทน" = เครื่องที่ถืออยู่ตอนนี้เป็นคนละตัวกับตอนส่งไป ไม่มี S/N ใหม่ = ทะเบียนจะชี้ไปที่
    // เครื่องที่คืนร้านไปแล้วตลอดไป — บังคับฝั่ง server ไม่พึ่ง UI ฝั่งเดียว (เดียวกับ gate ของ wipeMethod
    // ใน returnComponentFromRepair) เพราะปุ่มยืนยันฝั่ง client เปิดไว้เสมอตามมาตรฐานฟอร์มของระบบ
    const newSerial = input.newSerialNo?.trim() || null;
    if (input.outcome === "replaced" && !newSerial) {
      return { ok: false, error: "ผลการซ่อมเป็น “ได้ของทดแทน (S/N ใหม่)” — ต้องกรอก S/N ของตัวที่ได้มาก่อนปิดงาน" };
    }
    // ค่าใช้จ่ายสุดท้าย — ไม่มีมาก็ default เป็นผลรวมค่าอะไหล่ที่เบิกไปแล้ว (ไม่ใช่ค่าประมาณการเดิมอีกต่อไป
    // ดู CONTEXT.md "Estimated Cost vs Actual Cost") เทียบกับวงเงินก่อนอนุญาตให้ปิดงาน
    const finalCost = input.cost ?? (await sumPartsCost(prisma, input.id));
    const threshold = await getRepairApprovalThreshold();
    if (needsRepairApproval(finalCost, threshold) && !preCheck?.approvedAt) {
      return { ok: false, error: `ค่าซ่อม ${finalCost!.toLocaleString("th-TH")}฿ เกินวงเงินอนุมัติ (${threshold.toLocaleString("th-TH")}฿) — ต้องให้ผู้มีสิทธิ์อนุมัติก่อนจึงจะปิดงานได้` };
    }
    const returned = input.returnedDate ? parseDateInput(input.returnedDate) ?? thTodayDate() : thTodayDate();
    // อัปโหลดก่อนเข้าทรานแซกชัน (storage อยู่นอก DB rollback ไม่ได้อยู่แล้ว) —
    // ถ้า DB ล้มทีหลัง ไฟล์จะถูกลบทิ้งใน catch ด้านล่าง
    const signaturePath = await uploadRepairSignature(input.id, input.signatureDataUrl);
    // เก็บไว้ log audit "asset" แยกต่างหากหลัง transaction จบ (ประวัติ S/N เดิม→ใหม่ ให้ค้นเจอที่ /logs
    // เหมือนแก้ผ่านฟอร์มแก้ไขอุปกรณ์ปกติ — ไม่ใช่แค่โน้ตใน AssetMovement ที่หายไปถ้าไม่มีผู้รับคืนระบุ)
    let serialChangeAudit: { assetDbId: number; assetCode: string | null; oldSerial: string | null; newSerial: string } | null = null;
    try {
    await prisma.$transaction(async (tx) => {
      // ผู้รับคืนแบบมีโครงสร้าง — ถ้าเลือกพนักงานจริงแต่ไม่ได้ระบุแผนกมา resolve แผนกจากพนักงานคนนั้นให้เอง
      // (ฝั่ง server ไม่พึ่ง client ส่งมาตรงๆ ปลอดภัยกว่า — เหมือน issueAsset ที่ resolve จาก asset เดิม)
      let resolvedDeptId = input.toDepartmentId ?? null;
      if (input.toEmployeeId != null && resolvedDeptId == null) {
        const emp = await tx.employee.findUnique({ where: { id: input.toEmployeeId }, select: { departmentId: true } });
        resolvedDeptId = emp?.departmentId ?? null;
      }
      // อัปเดตแบบมีเงื่อนไข "ยังเปิดอยู่" — ใครปิด/ยกเลิกตัดหน้าไปก่อน count = 0 → ยกเลิกทั้งทรานแซกชัน
      const claimed = await tx.repairTicket.updateMany({
        where: { id: input.id, ...OPEN_TICKET_WHERE },
        data: {
          status: "returned",
          returnedDate: returned,
          receivedBy: input.receivedBy?.trim() || undefined,
          resolution: input.resolution ?? undefined,
          outcome: input.outcome ?? undefined,
          claimOutcome: input.claimOutcome ?? undefined,
          cost: finalCost,
          signaturePath: signaturePath ?? undefined,
          // บันทึกที่ระดับใบซ่อมด้วย ไม่ใช่แค่เขียนทับ Asset.serialNo — ฟิลด์นี้ถูกแสดงจริง 2 ที่
          // (หน้ารายละเอียดใบซ่อม "S/N ตัวที่ได้มา" และการ์ดเคลมรายร้านใน /vendors/[id]) ถ้าไม่เขียน
          // ประวัติของใบจะว่างเปล่าทั้งที่เครื่องถูกเปลี่ยนไปแล้วจริง — มิเรอร์ returnComponentFromRepair
          // ที่เขียนฟิลด์นี้เสมอสำหรับใบซ่อมชิ้นส่วน
          replacementSerial: newSerial ?? undefined,
        },
      });
      if (claimed.count === 0) throw new Error("ใบซ่อมนี้ปิดหรือยกเลิกไปแล้ว");
      const ticket = await tx.repairTicket.findUniqueOrThrow({ where: { id: input.id }, select: { assetId: true, ticketNo: true } });
      // ใบซ่อมเฉพาะชิ้นส่วนที่เครื่องไม่ได้ไปด้วย → เครื่องไม่เคยเปลี่ยนสถานะตอนส่ง
      // ตอนรับคืนก็ต้องไม่แตะ ไม่งั้นเครื่องที่ยังใช้งานอยู่จะโดนตีกลับเป็น spare
      // และผู้ถือครองจะถูกล้างทิ้งทั้งที่ของไม่เคยออกจากโต๊ะ
      //
      // ใช้ asset.status === "repair" เป็นสัญญาณเดียว (ไม่เช็ค assetComponentId == null แยกอีกทาง) เพราะ
      // openRepair ตั้ง status เป็น "repair" ก็ต่อเมื่อ machineGoesToo=true เท่านั้น (ทั้งใบทั้งเครื่องและใบ
      // ชิ้นส่วนที่เครื่องไปด้วย) ครอบคลุมทุกเคสที่เครื่องถูกส่งจริงอยู่แล้ว — เดิมเช็ค assetComponentId == null
      // แยกไว้ด้วย ทำให้ใบชิ้นส่วนที่ไม่เคยส่งเครื่องไปแต่ถูก "ยกเลิกผูกชิ้นส่วน" ภายหลัง (linkTicketToComponent
      // ตั้ง assetComponentId เป็น null) กลายเป็น shouldTouchAsset=true ผิดๆ ทั้งที่เครื่องไม่เคยออกจากโต๊ะ
      const assetWasSent = await tx.asset.findUnique({ where: { id: ticket.assetId }, select: { status: true, assetId: true, serialNo: true } });
      const shouldTouchAsset = assetWasSent?.status === "repair";
      // ได้ของทดแทนทั้งเครื่อง (ไม่ใช่แค่ชิ้นส่วนย่อย) → S/N เปลี่ยนจริง ต้องอัปเดต Asset.serialNo เอง
      // ไม่งั้นทะเบียนยังค้าง S/N ตัวเก่าถาวรทั้งที่เครื่องถูกเปลี่ยนไปแล้วจริง (แยกจาก shouldTouchAsset
      // ด้านบนเพราะ S/N ต้องอัปเดตไม่ว่าเครื่องจะเคยอยู่สถานะ "repair" หรือไม่ก็ตาม) — S/N เดิมเก็บไว้เป็น
      // ประวัติทั้งใน AssetMovement.notes (ด้านล่าง) และ audit log (diffFields ท้ายฟังก์ชัน) กันหายเงียบๆ
      const oldSerialNo = assetWasSent?.serialNo ?? null;
      if (newSerial) {
        // กัน S/N ซ้ำกับเครื่องอื่นที่ยังใช้งานอยู่ (เกณฑ์เดียวกับตอนแก้ผ่านฟอร์มอุปกรณ์ปกติ) — ตรวจ
        // ในทรานแซกชันเดียวกับที่เขียน เพื่อไม่ให้มีช่องว่างให้อีกคนแทรกเลขเดียวกันเข้ามาก่อน
        const clash = await findActiveSerialClash(newSerial, assetWasSent?.assetId, tx);
        if (clash) throw new Error(`เลข S/N "${newSerial}" ซ้ำกับอุปกรณ์ ${clash} ที่ใช้งานอยู่แล้ว`);
        await tx.asset.update({ where: { id: ticket.assetId }, data: { serialNo: newSerial } });
        serialChangeAudit = { assetDbId: ticket.assetId, assetCode: assetWasSent?.assetId ?? null, oldSerial: oldSerialNo, newSerial };
      }
      if (shouldTouchAsset) {
        // มีคนรับ หรือระบุแค่แผนก (ของกลางไม่สังกัดใครในแผนก เช่น ปริ้นเตอร์ใช้ร่วมกัน) ก็ถือว่า "มีผู้รับคืน" ทั้งคู่
        const hasRecipient = input.toEmployeeId != null || !!input.recipientName?.trim() || resolvedDeptId != null;
        // เครื่องที่จองไว้ให้พนักงานใหม่คืนให้คนอื่นไม่ได้ (lib/onboarding/reserve-guard.ts)
        if (hasRecipient) { const reserved = await reservationBlockedReason(tx, ticket.assetId, input.toEmployeeId); if (reserved) throw new Error(reserved); }
        await tx.assetMovement.create({
          data: {
            assetId: ticket.assetId,
            movementType: "repair_in",
            movementDate: returned,
            performedByEmail: email,
            documentNo: ticket.ticketNo,
            toEmployeeId: input.toEmployeeId ?? null,
            toDepartmentId: resolvedDeptId,
            recipientName: input.toEmployeeId ? null : input.recipientName?.trim() || null,
            notes: [
              input.resolution,
              input.receivedBy ? `ผู้รับคืน: ${input.receivedBy}` : null,
              input.outcome === "replaced" && input.newSerialNo?.trim()
                ? `เปลี่ยน S/N: ${oldSerialNo ?? "(ไม่มี)"} → ${input.newSerialNo.trim()}`
                : null,
            ].filter(Boolean).join(" · ") || null,
          },
        });
        const back = input.backToStatus ?? "spare";
        // มีผู้รับคืนระบุมา → ตั้งผู้ถือครองเครื่องเป็นผู้รับจริง ไม่ว่า backToStatus จะเป็นอะไร (มิเรอร์ issueAsset)
        // ไม่มีผู้รับคืน → พฤติกรรมเดิม: spare ล้างผู้ถือครอง (Rule 2), active คงค่าเดิมไว้เฉยๆ
        await tx.asset.update({
          where: { id: ticket.assetId },
          data: {
            status: back,
            ...(hasRecipient
              ? { assignedTo: input.toEmployeeId ?? null, assignedDate: returned, departmentId: resolvedDeptId ?? undefined }
              : back === "spare" ? { assignedTo: null, assignedDate: null } : {}),
          },
        });
      }
    });
    } catch (e) {
      // DB ล้มหลังอัปโหลดลายเซ็นไปแล้ว → เก็บกวาดไฟล์ที่ค้าง (แบบเดียวกับ markLoanPickedUp)
      if (signaturePath) await purgeMedia([signaturePath]).catch((purgeErr: unknown) => console.error("purgeMedia cleanup failed", purgeErr));
      throw e;
    }
    await logAudit({ entity: "repair", entityId: input.id, action: "update", byEmail: email, summary: "รับคืนจากซ่อม" });
    // แยก log entity="asset" อีกก้อนสำหรับ S/N เดิม→ใหม่ — ให้ค้นเจอจากประวัติอุปกรณ์ (/logs?entity=asset)
    // เหมือนแก้ S/N ผ่านฟอร์มแก้ไขอุปกรณ์ปกติ (ดู updateAsset) ไม่ใช่แค่ฝังอยู่ในโน้ตของ AssetMovement
    const sc = serialChangeAudit as { assetDbId: number; assetCode: string | null; oldSerial: string | null; newSerial: string } | null;
    if (sc !== null) {
      const diff = diffFields(
        { serialNo: sc.oldSerial },
        { serialNo: sc.newSerial },
        { serialNo: "S/N" },
      );
      await logAudit({
        entity: "asset", entityId: sc.assetDbId, entityRef: sc.assetCode,
        action: "update", byEmail: email, summary: `เปลี่ยน S/N จากใบซ่อม ${input.id}: ${diff}`,
      });
    }
    await syncRequestFromTicket(input.id, "returned");
    revalidateRepairs();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** คืนอะไหล่ที่เบิกไปให้ใบซ่อมนี้กลับเข้าสต็อก โดยลงบรรทัดยกเลิกในสมุด (ไม่ลบแถวเบิกเดิม — cancelIssueInTx) — เรียกจาก "ใน" transaction เดียวกับ
 *  cancelRepair ตั้งสถานะ cancelled (atomic) ไม่งั้นอะไหล่ที่เบิกไปจะหายจากสต็อกถาวรทั้งที่งานถูกยกเลิกไม่ได้ใช้จริง
 *  คืน stockItemId ที่ถูกแก้ ให้ผู้เรียกไป sync low-stock alert/revalidate หน้าคลังต่อ */
async function releaseRepairPartsInTx(tx: Prisma.TransactionClient, repairTicketId: number, byEmail: string | null, reason: string): Promise<number[]> {
  const parts = await tx.stockTransaction.findMany({
    where: { repairTicketId, txnType: "issue" },
    select: { id: true, stockItemId: true, quantity: true },
  });
  for (const p of parts) await cancelIssueInTx(tx, p, byEmail, reason);
  return [...new Set(parts.map((p) => p.stockItemId))];
}

/** เคลียร์ alert "ใกล้หมด" ของรายการที่เพิ่งได้ของคืน (คืนแล้วมีแต่จะเพิ่มขึ้น ไม่มีทางเพิ่งกลายเป็นใกล้หมด
 *  จึงเช็คแค่ทิศทาง "เคยใกล้หมด → ตอนนี้พ้นแล้ว" พอ ไม่ต้อง sync เต็มแบบ syncLowStockAlert ใน stock.ts) */
async function clearLowStockAlertsIfResolved(stockItemIds: number[]) {
  for (const id of stockItemIds) {
    const item = await prisma.stockItem.findUnique({ where: { id }, select: { onHand: true, reorderLevel: true } });
    if (!item) continue;
    const stillLow = item.reorderLevel > 0 && item.onHand <= item.reorderLevel;
    if (!stillLow) await prisma.alertNotification.deleteMany({ where: { stockItemId: id, alertType: "low_stock", isSent: false } });
  }
}

/**
 * ยกเลิกใบงานซ่อม (soft-cancel):
 * - ตั้งสถานะ cancelled + ล้างค่าซ่อม (ไม่ให้ถูกนับเป็นค่าใช้จ่าย)
 * - ลบ movement ที่ผูกกับใบงานนี้ (repair_out/repair_in) เพื่อไม่ให้ค้างในประวัติของเครื่อง
 * - คืนอะไหล่ที่เบิกไปแล้วกลับเข้าสต็อก (งานถูกยกเลิก ไม่ได้ใช้จริง)
 * - คง record ใบงานไว้เพื่อ audit
 */
export async function cancelRepair(input: { id: number; backToStatus?: "spare" | "active" }): Promise<ActionResult> {
  try {
    const { email } = await requireCap("repair:update");
    let releasedStockItemIds: number[] = [];
    await prisma.$transaction(async (tx) => {
      // ยกเลิกได้เฉพาะใบที่ยังเปิดอยู่ (อัปเดตแบบมีเงื่อนไข = atomic) — เดิมยกเลิกใบที่รับคืนแล้วได้
      // ผลคืออะไหล่ที่ใช้ไปจริงถูกคืนเข้าสต็อก ค่าใช้จ่ายจริงหาย และ movement repair_in ถูก void
      const claimed = await tx.repairTicket.updateMany({
        where: { id: input.id, ...OPEN_TICKET_WHERE },
        data: { status: "cancelled", cost: null, estimatedCost: null },
      });
      if (claimed.count === 0) throw new Error("ยกเลิกได้เฉพาะใบซ่อมที่ยังเปิดอยู่ (ใบนี้ปิดหรือยกเลิกไปแล้ว)");
      const ticket = await tx.repairTicket.findUniqueOrThrow({ where: { id: input.id }, select: { assetId: true, ticketNo: true, assetComponentId: true } });
      releasedStockItemIds = await releaseRepairPartsInTx(tx, input.id, email, `ยกเลิกใบซ่อม ${ticket.ticketNo}`);
      // ใบซ่อมเฉพาะชิ้นส่วนที่เครื่องไม่ได้ไปด้วย → เครื่องไม่เคยเปลี่ยนสถานะตอนส่ง
      // ต้องเช็คจาก movement repair_out ของ "ใบนี้โดยเฉพาะ" (ไม่ใช่ asset.status)
      // เพราะเครื่องอาจมีใบซ่อมอื่นเปิดค้างอยู่พร้อมกัน — ต้องเช็คก่อนลบ movement ด้านล่าง
      const sentMachine = await tx.assetMovement.findFirst({
        where: { assetId: ticket.assetId, documentNo: ticket.ticketNo, movementType: "repair_out", voidedAt: null },
        select: { id: true },
      });
      const machineWentToo = ticket.assetComponentId == null || sentMachine !== null;
      // ยกเลิก (ไม่ลบ) ร่องรอยการเคลื่อนไหวของใบงานที่ยกเลิก — ระบบนี้เป็นหลักฐาน ISO
      // ของเดิมลบแถวจริง ประวัติเครื่องจึงหายไปเงียบ ๆ โดยไม่มีร่องรอยว่าเคยมี
      await tx.assetMovement.updateMany({
        where: { documentNo: ticket.ticketNo, voidedAt: null },
        data: { voidedAt: new Date(), voidedByEmail: email, voidReason: `ยกเลิกใบซ่อม ${ticket.ticketNo}` },
      });
      if (machineWentToo) {
        const back = input.backToStatus ?? "spare";
        await tx.asset.update({ where: { id: ticket.assetId }, data: { status: back, ...(back === "spare" ? { assignedTo: null, assignedDate: null } : {}) } });
      }
    });
    await logAudit({
      entity: "repair", entityId: input.id, action: "update", byEmail: email,
      summary: `ยกเลิกใบงานซ่อม (ไม่นับค่าใช้จ่าย)${releasedStockItemIds.length ? ` — คืนอะไหล่ ${releasedStockItemIds.length} รายการเข้าสต็อก` : ""}`,
    });
    if (releasedStockItemIds.length) {
      await clearLowStockAlertsIfResolved(releasedStockItemIds);
      revalidatePath("/stock");
      revalidatePath("/movements");
      releasedStockItemIds.forEach((id) => revalidatePath(`/stock/${id}`));
    }
    await syncRequestFromTicket(input.id, "cancelled");
    revalidateRepairs();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** อนุมัติใบซ่อมที่ค่าใช้จ่ายเกินวงเงิน — ปลดล็อกให้ปิดงานได้ (ดู closeRepair) ไม่ได้บล็อกงานระหว่างซ่อม */
export async function approveRepair(input: { id: number }): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:approve");
    const ticket = await prisma.repairTicket.findUnique({ where: { id: input.id }, select: { ticketNo: true, cost: true, estimatedCost: true, status: true, deletedAt: true, approvedAt: true } });
    if (!ticket || ticket.deletedAt) return { ok: false, error: "ไม่พบใบงานซ่อม" };
    // อนุมัติมีไว้ปลดล็อกการปิดงาน — ใบที่ปิด/ยกเลิกไปแล้ว หรืออนุมัติไปแล้ว ไม่มีอะไรให้อนุมัติ
    // (เดิมกดซ้ำได้ ประทับผู้อนุมัติ/เวลาใหม่ทับของเดิม)
    if (!isOpenRepairStatus(ticket.status)) return { ok: false, error: "อนุมัติได้เฉพาะใบซ่อมที่ยังเปิดอยู่" };
    if (ticket.approvedAt) return { ok: false, error: "ใบซ่อมนี้อนุมัติไปแล้ว" };
    // วงเงินเช็คจากค่าประมาณการระหว่างใบยังเปิด (ค่าจริงยังไม่มี) — log ต้องบันทึกยอดเดียวกับที่ถูกอนุมัติ
    const approvedAmount = ticket.cost ?? ticket.estimatedCost;
    const approverEmployee = op.email ? await prisma.employee.findUnique({ where: { email: op.email }, select: { id: true } }) : null;
    const claimed = await prisma.repairTicket.updateMany({
      where: { id: input.id, ...OPEN_TICKET_WHERE, approvedAt: null },
      data: { approvedBy: approverEmployee?.id ?? null, approvedAt: new Date() },
    });
    if (claimed.count === 0) return { ok: false, error: "ใบซ่อมนี้ถูกปิด/ยกเลิก หรืออนุมัติไปแล้ว" };
    await logAudit({
      entity: "repair", entityId: input.id, entityRef: ticket.ticketNo, action: "update", byEmail: op.email,
      summary: `อนุมัติค่าซ่อมเกินวงเงิน (${approvedAmount != null ? Number(approvedAmount).toLocaleString("th-TH") : "-"}฿)`,
    });
    revalidateRepairs();
    revalidatePath(`/repairs/${ticket.ticketNo}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** ถอนอนุมัติ (แก้ไขผิดพลาด) — กลับไปสถานะรออนุมัติ */
export async function revokeRepairApproval(input: { id: number }): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:approve");
    const ticket = await prisma.repairTicket.update({ where: { id: input.id }, data: { approvedBy: null, approvedAt: null }, select: { ticketNo: true } });
    await logAudit({ entity: "repair", entityId: input.id, entityRef: ticket.ticketNo, action: "update", byEmail: op.email, summary: "ถอนการอนุมัติค่าซ่อม" });
    revalidateRepairs();
    revalidatePath(`/repairs/${ticket.ticketNo}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * เพิ่มความคิดเห็น/บันทึกความคืบหน้า — ใช้ร่วมกันทั้งใบซ่อมและคำร้อง (ระบุมาอย่างใดอย่างหนึ่งเท่านั้น)
 * internal=true = บันทึกภายใน (ผู้แจ้งไม่เห็น) — ตอนนี้หน้า track สาธารณะยังไม่โชว์คอมเมนต์เลยไม่ว่าค่าไหนก็ตาม เก็บไว้เผื่อเปิดทีหลัง
 */
export async function addRepairComment(input: { repairTicketId?: number; repairRequestId?: number; body: string; internal?: boolean }): Promise<ActionResult> {
  try {
    const { email } = await requireCap("repair:create");
    const body = input.body.trim();
    if (!body) return { ok: false, error: "กรอกข้อความก่อน" };
    const hasTicket = input.repairTicketId != null;
    const hasRequest = input.repairRequestId != null;
    if (hasTicket === hasRequest) return { ok: false, error: "ต้องระบุใบซ่อมหรือคำร้องอย่างใดอย่างหนึ่งเท่านั้น" };

    let revalPath: string;
    let entityRef: string;
    if (hasTicket) {
      const ticket = await prisma.repairTicket.findUnique({ where: { id: input.repairTicketId }, select: { ticketNo: true } });
      if (!ticket) return { ok: false, error: "ไม่พบใบงานซ่อม" };
      revalPath = `/repairs/${ticket.ticketNo}`;
      entityRef = ticket.ticketNo;
    } else {
      const req = await prisma.repairRequest.findUnique({ where: { id: input.repairRequestId }, select: { id: true, requestNo: true } });
      if (!req) return { ok: false, error: "ไม่พบคำร้อง" };
      revalPath = `/repairs/requests/${req.id}`;
      entityRef = req.requestNo;
    }

    await prisma.repairComment.create({
      // ค่าเริ่มต้น = บันทึกภายใน (ผู้แจ้งไม่เห็น) ตั้งแต่ 2569-09-06 — กลับด้านจาก ?? false เดิม
      // ตั้งแต่ /track/[token] โชว์คอมเมนต์ที่ internal=false ให้ผู้แจ้งเห็นได้จริง โน้ตที่พิมพ์เร็ว ๆ
      // โดยไม่ติ๊กอะไรต้องไม่กลายเป็นข้อความส่งถึงผู้แจ้งโดยไม่ตั้งใจ (ข้อความที่เห็นแล้วเรียกคืนไม่ได้)
      data: { repairTicketId: input.repairTicketId ?? null, repairRequestId: input.repairRequestId ?? null, body, authorEmail: email, internal: input.internal ?? true },
    });
    // ผูก audit ไว้กับใบซ่อม/คำร้อง (ไม่ใช่ entity "repair_comment" แยก) ให้ตามรอยได้จากไทม์ไลน์เดียวกับ
    // การแก้ไขอื่น ๆ ของใบนั้น — เป็นหลักฐาน ISO เหมือน action อื่นในไฟล์นี้ที่มี logAudit ครบ
    await logAudit({
      entity: hasTicket ? "repair" : "repair_request", entityId: input.repairTicketId ?? input.repairRequestId, entityRef, action: "update", byEmail: email,
      summary: `เพิ่มความคิดเห็น${input.internal ? " (ภายใน)" : ""}: ${body.slice(0, 200)}`,
    });
    revalidatePath(revalPath);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function deleteRepairComment(input: { id: number }): Promise<ActionResult> {
  try {
    const { email } = await requireCap("repair:delete");
    const comment = await prisma.repairComment.delete({
      where: { id: input.id },
      select: {
        body: true, internal: true,
        ticket: { select: { id: true, ticketNo: true } },
        request: { select: { id: true, requestNo: true } },
      },
    });
    revalidatePath(comment.ticket ? `/repairs/${comment.ticket.ticketNo}` : `/repairs/requests/${comment.request!.id}`);
    // เดิมไม่มี audit log ของการลบ comment เลย — ตรวจสอบย้อนหลังไม่ได้ว่าใครลบอะไรไปเมื่อไหร่
    // ต่างจาก action อื่นในไฟล์นี้ที่มี logAudit ครบ (ISO audit trail requirement)
    await logAudit({
      entity: comment.ticket ? "repair" : "repair_request",
      entityId: comment.ticket?.id ?? comment.request?.id,
      entityRef: comment.ticket?.ticketNo ?? comment.request?.requestNo,
      action: "delete", byEmail: email,
      summary: `ลบความคิดเห็น${comment.internal ? " (ภายใน)" : ""}: ${comment.body.slice(0, 200)}`,
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

async function purgeStorage(paths: string[]) {
  const clean = paths.filter(Boolean);
  if (clean.length === 0) return;
  try { await createAdminClient().storage.from(MEDIA_BUCKET).remove(clean); } catch {}
}

/**
 * ปลดคำร้องต้นทาง (RQ) ออกจากใบซ่อมที่กำลังจะถูกลบ — เรียกใน transaction เดียวกับการลบใบ
 * - คำร้องที่ยัง "ส่งซ่อมอยู่" (converted) → กลับเป็น "กำลังตรวจสอบ" ไม่งั้นค้าง converted ทั้งที่ไม่มีใบซ่อม
 * - คำร้องที่ปิดไปแล้ว (ใบซ่อมรับคืน/ยกเลิกแล้ว) → ปลดแค่ FK คงสถานะและ closedAt เดิมไว้
 *   (เดิมรีเซ็ตทุกใบเป็น reviewing + ล้าง closedAt — ลบประวัติซ่อมแล้วงานที่จบไปแล้วกลับมาเปิดใหม่ KPI M2 ขยับ)
 */
async function detachSourceRequestsInTx(tx: Prisma.TransactionClient, ticketIds: number[]): Promise<void> {
  if (ticketIds.length === 0) return;
  await tx.repairRequest.updateMany({
    where: { convertedTicketId: { in: ticketIds }, status: "converted" },
    data: { status: "reviewing", convertedTicketId: null, closedAt: null },
  });
  await tx.repairRequest.updateMany({
    where: { convertedTicketId: { in: ticketIds } },
    data: { convertedTicketId: null },
  });
}

/** ลบใบงานซ่อมถาวร (หายจาก DB จริง) — ลบไฟล์แนบ + ร่องรอย movement + คืนสถานะเครื่อง */
export async function deleteRepairTicket(input: { id: number }): Promise<ActionResult> {
  try {
    // requireCap คืน Operator (มี email อยู่แล้ว) — เดิมเรียก getOperator() ซ้ำทันทีหลังจากนั้น
    const { email } = await requireCap("repair:delete");
    const ticket = await prisma.repairTicket.findUnique({
      where: { id: input.id },
      include: { attachments: { select: { filePath: true } } },
    });
    if (!ticket) return { ok: false, error: "ไม่พบใบงานซ่อม" };
    const paths = [...ticket.attachments.map((a) => a.filePath), ticket.signaturePath].filter((p): p is string => !!p);
    let releasedStockItemIds: number[] = [];
    await prisma.$transaction(async (tx) => {
      // ลบใบทิ้งถาวรก็ต้องคืนอะไหล่ที่เบิกไปเหมือน cancelRepair — ไม่งั้นอะไหล่หายจากสต็อกถาวร
      // (StockTransaction.repairTicketId เป็น onDelete: SetNull เฉย ๆ ไม่คืน on_hand ให้เอง)
      releasedStockItemIds = await releaseRepairPartsInTx(tx, input.id, email, `ลบใบซ่อม ${ticket.ticketNo}`);
      // ต้องเช็คจาก movement repair_out ของ "ใบนี้โดยเฉพาะ" (ไม่ใช่ asset.status)
      // เพราะเครื่องอาจมีใบซ่อมอื่นเปิดค้างอยู่พร้อมกัน ทำให้ asset.status เป็น "repair"
      // จากใบอื่น — ต้องเช็คก่อนลบ movement ด้านล่าง ไม่งั้นจะหาไม่เจอเสมอ
      const sentMachine = await tx.assetMovement.findFirst({
        where: { assetId: ticket.assetId, documentNo: ticket.ticketNo, movementType: "repair_out", voidedAt: null },
        select: { id: true },
      });
      const machineWentToo = ticket.assetComponentId == null || sentMachine !== null;
      await tx.assetMovement.updateMany({
        where: { documentNo: ticket.ticketNo, voidedAt: null },
        data: { voidedAt: new Date(), voidedByEmail: email, voidReason: `ลบใบซ่อม ${ticket.ticketNo}` },
      });
      if (machineWentToo) {
        const asset = await tx.asset.findUnique({ where: { id: ticket.assetId }, select: { status: true } });
        // กลับเป็น spare = คืนเข้าคลัง → ต้องล้างผู้ถือครองด้วย (Rule 2) เหมือน closeRepair/cancelRepair
        // ไม่งั้นเครื่องจะค้างสถานะ "สำรองแต่มีเจ้าของ" ซึ่งผิดกฎเดียวกันที่ 2 ฟังก์ชันนั้นระวังอยู่แล้ว
        if (asset?.status === "repair") await tx.asset.update({ where: { id: ticket.assetId }, data: { status: "spare", assignedTo: null, assignedDate: null } });
      }
      // ถ้าใบซ่อมนี้แปลงมาจากคำร้อง (RQ) → รีเซ็ตคำร้องต้นทางกลับ "กำลังตรวจสอบ" ก่อนลบใบซ่อม
      // เคลียร์ FK เองอย่างชัดเจน แทนที่จะพึ่ง onDelete: SetNull เฉย ๆ ไม่งั้นคำร้องจะค้างสถานะ
      // "แปลงเป็นใบซ่อมแล้ว" (converted) ทั้งที่ใบซ่อมถูกลบไปแล้ว
      await detachSourceRequestsInTx(tx, [input.id]);
      await tx.repairTicket.delete({ where: { id: input.id } }); // cascade แถวไฟล์แนบ + set null คำร้องต้นทาง
    });
    await purgeStorage(paths);
    await logAudit({
      entity: "repair", entityId: input.id, action: "delete", byEmail: email,
      summary: `ลบใบงานซ่อม ${ticket.ticketNo}${releasedStockItemIds.length ? ` — คืนอะไหล่ ${releasedStockItemIds.length} รายการเข้าสต็อก` : ""}`,
    });
    if (releasedStockItemIds.length) {
      await clearLowStockAlertsIfResolved(releasedStockItemIds);
      revalidatePath("/stock");
      revalidatePath("/movements");
      releasedStockItemIds.forEach((id) => revalidatePath(`/stock/${id}`));
    }
    revalidateRepairs();
    revalidateServiceRequestPages();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** ลบประวัติซ่อมทั้งหมดของเครื่อง (ถาวร) */
export async function deleteAssetRepairHistory(assetId: number): Promise<ActionResult & { deleted?: number }> {
  try {
    // requireCap คืน Operator (มี email อยู่แล้ว) — เดิมเรียก getOperator() ซ้ำทันทีหลังจากนั้น
    const { email } = await requireCap("repair:delete");
    const tickets = await prisma.repairTicket.findMany({ where: { assetId }, include: { attachments: { select: { filePath: true } } }, });
    if (tickets.length === 0) return { ok: true, deleted: 0 };
    const paths = tickets.flatMap((t) => [...t.attachments.map((a) => a.filePath), t.signaturePath].filter((p): p is string => !!p));
    const nos = tickets.map((t) => t.ticketNo);
    let releasedStockItemIds: number[] = [];
    await prisma.$transaction(async (tx) => {
      // คืนอะไหล่ + ปลดคำร้องต้นทาง เหมือน deleteRepairTicket ทีละใบ — เดิมไม่ทำ อะไหล่หายจากสต็อกถาวร
      // และคำร้องที่ "ส่งซ่อมอยู่" ค้าง converted ทั้งที่ใบซ่อมถูกลบไปแล้ว
      const released = new Set<number>();
      for (const t of tickets) {
        for (const id of await releaseRepairPartsInTx(tx, t.id, email, `ลบประวัติซ่อมของเครื่อง (ใบ ${t.ticketNo})`)) released.add(id);
      }
      releasedStockItemIds = [...released];
      await detachSourceRequestsInTx(tx, tickets.map((t) => t.id));
      // ที่นี่ asset.status ใช้ตัดสินใจได้ถูกต้อง (ต่างจาก deleteRepairTicket/cancelRepair)
      // เพราะฟังก์ชันนี้ลบ "ทุกใบซ่อมของเครื่องนี้" พร้อมกันในทรานแซกชันเดียว —
      // ใบใดก็ตามที่เคยตั้ง asset.status = "repair" ต้องเป็นใบของ assetId นี้เท่านั้น
      // (ไม่มีใบของเครื่องอื่นมาปนได้) จึงไม่มีปัญหา "ใบอื่นเป็นคนทำให้เครื่องไป" แบบเคสต่อใบเดียว
      // อ่านก่อนลบ movement ด้านล่างไว้เผื่ออนาคต แม้ค่านี้ไม่ได้อิง movement ก็ตาม
      const asset = await tx.asset.findUnique({ where: { id: assetId }, select: { status: true } });
      await tx.assetMovement.updateMany({
        where: { documentNo: { in: nos }, voidedAt: null },
        data: { voidedAt: new Date(), voidedByEmail: email, voidReason: "ลบประวัติซ่อมทั้งหมดของเครื่อง" },
      });
      // Rule 2: กลับเป็น spare ต้องไม่มีเจ้าของค้าง — เหมือน closeRepair/cancelRepair/deleteRepairTicket
      if (asset?.status === "repair") await tx.asset.update({ where: { id: assetId }, data: { status: "spare", assignedTo: null, assignedDate: null } });
      // ลบเฉพาะใบที่อ่านมา (คืนอะไหล่ไปแล้ว) — ใบที่เพิ่งเปิดแทรกเข้ามาระหว่างนี้ไม่ถูกลบโดยไม่คืนอะไหล่
      await tx.repairTicket.deleteMany({ where: { id: { in: tickets.map((t) => t.id) } } });
    }, { timeout: 60_000, maxWait: 15_000 });
    await purgeStorage(paths);
    await logAudit({
      entity: "asset", entityId: assetId, action: "delete", byEmail: email,
      summary: `ลบประวัติซ่อมทั้งหมด (${tickets.length} ใบ)${releasedStockItemIds.length ? ` — คืนอะไหล่ ${releasedStockItemIds.length} รายการเข้าสต็อก` : ""}`,
    });
    if (releasedStockItemIds.length) {
      await clearLowStockAlertsIfResolved(releasedStockItemIds);
      revalidatePath("/stock");
      revalidatePath("/movements");
      releasedStockItemIds.forEach((id) => revalidatePath(`/stock/${id}`));
    }
    revalidateRepairs();
    revalidateServiceRequestPages();
    return { ok: true, deleted: tickets.length };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
