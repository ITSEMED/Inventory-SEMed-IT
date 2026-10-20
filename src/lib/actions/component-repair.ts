"use server";

import { revalidatePath, updateTag } from "next/cache";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { openRepair } from "./repairs";
import { sumPartsCost } from "@/lib/repair-parts-cost";
import { syncRequestFromTicket } from "@/lib/request-sync";
import { scheduleRefresh } from "@/lib/realtime/broadcast";
import { parseDateInput, thTodayDate } from "@/lib/utils";
import { OPEN_TICKET_WHERE, isOpenRepairStatus } from "@/lib/repair-status";
import { syncComponentSpec } from "@/lib/assets/component-spec-sync";
import { getRepairApprovalThreshold, needsRepairApproval } from "@/lib/repair-approval";
import { DATA_BEARING_COMPONENT_TYPES } from "@/lib/wipe-method";
import { isClaimOutcomeUnresolved } from "@/lib/claim-outcome";
import type { ComponentType, WipeMethod, ClaimOutcome } from "@prisma/client";

type ActionResult = { ok: boolean; error?: string };
/** เข้าคู่กับ ActionResult ของ src/lib/actions/asset-components.ts — addComponentAndLinkTicket
 * เรียกจากที่เดียวกับ addComponent/updateComponent ในฟอร์มเดียวกัน ต้องคืนรูปแบบเดียวกัน */
type ComponentActionResult = { success: boolean; error?: string; componentId?: number };

/** ใบซ่อมที่ "ผูกได้" กับชิ้นส่วนใหม่ — ต้องเป็นของเครื่องเดียวกัน ยังเปิดอยู่ และยังไม่มีชิ้นส่วนไหนผูกอยู่ก่อน
 * (กันผูกซ้อน เงื่อนไขเดียวกับ linkTicketToComponent/addComponentAndLinkTicket) ใช้แสดงในดรอปดาวน์
 * "ผูกกับใบซ่อมที่เปิดอยู่" ตอนเพิ่มชิ้นส่วนใหม่จากหน้า BOM */
export async function listLinkableOpenTickets(assetId: number): Promise<{ id: number; ticketNo: string; symptom: string | null }[]> {
  await requireCap("repair:update");
  return prisma.repairTicket.findMany({
    where: { assetId, assetComponentId: null, ...OPEN_TICKET_WHERE },
    select: { id: true, ticketNo: true, symptom: true },
    orderBy: { createdAt: "desc" },
  });
}

/**
 * เพิ่มชิ้นส่วนใหม่ + ผูกกับใบซ่อมที่เปิดค้างอยู่ในทรานแซกชันเดียว — ใช้ตอนของที่เปลี่ยนแทนไม่เคย
 * มีประวัติในระบบมาก่อนเลย (เช่น SSD เสียแล้วเปลี่ยนใหม่ แต่ตัวเดิมไม่เคยถูกบันทึกเป็น AssetComponent)
 * เรียกได้จากทั้งหน้า BOM (เลือกใบซ่อมจากดรอปดาวน์ตอนเพิ่มชิ้นส่วน) และหน้าใบซ่อม (เพิ่มชิ้นส่วนใหม่
 * แล้วผูกกับใบที่เปิดอยู่ทันที) — ไม่ต้องสลับหน้าไปมาเหมือนเดิม (เพิ่มที่ BOM ก่อน ค่อยย้อนมาผูกที่ใบซ่อม)
 *
 * ต้องมีสิทธิ์ทั้ง asset:write (สร้างข้อมูลชิ้นส่วน) และ repair:write (แก้ใบซ่อม) เพราะทำทั้งสองอย่าง
 */
export async function addComponentAndLinkTicket(input: {
  assetId: number;
  ticketId: number;
  componentType: string;
  brand?: string | null;
  model?: string | null;
  serialNo?: string | null;
  spec?: string | null;
  purchaseDate?: string | null;
  warrantyEnd?: string | null;
  warrantyAdvice?: string | null;
  price?: number | null;
  vendorId?: number | null;
  installedDate?: string | null;
  notes?: string | null;
}): Promise<ComponentActionResult> {
  try {
    const { email } = await requireCap("repair:create");
    await requireCap("asset:create");

    const ticket = await prisma.repairTicket.findUnique({
      where: { id: input.ticketId },
      select: { id: true, ticketNo: true, assetId: true, status: true, assetComponentId: true },
    });
    if (!ticket) return { success: false, error: "ไม่พบใบซ่อม" };
    if (ticket.assetId !== input.assetId) return { success: false, error: "ใบซ่อมนี้ไม่ได้อยู่ในเครื่องเดียวกัน" };
    if (!isOpenRepairStatus(ticket.status)) return { success: false, error: "ใบซ่อมนี้ปิดไปแล้ว ผูกชิ้นส่วนใหม่ไม่ได้" };
    if (ticket.assetComponentId != null) return { success: false, error: "ใบซ่อมนี้ผูกกับชิ้นส่วนอื่นอยู่แล้ว" };

    const created = await prisma.$transaction(async (tx) => {
      const c = await tx.assetComponent.create({
        data: {
          assetId: input.assetId,
          componentType: input.componentType as ComponentType,
          brand: input.brand || null,
          model: input.model || null,
          serialNo: input.serialNo || null,
          spec: input.spec || null,
          purchaseDate: input.purchaseDate ? parseDateInput(input.purchaseDate) : null,
          warrantyEnd: input.warrantyEnd ? parseDateInput(input.warrantyEnd) : null,
          warrantyAdvice: input.warrantyAdvice || null,
          price: input.price != null ? input.price : null,
          vendorId: input.vendorId ?? null,
          installedDate: input.installedDate ? parseDateInput(input.installedDate) ?? thTodayDate() : thTodayDate(),
          notes: input.notes || null,
          status: "active",
        },
      });
      await tx.repairTicket.update({ where: { id: ticket.id }, data: { assetComponentId: c.id } });
      await syncComponentSpec(tx, input.assetId, c.componentType);
      return c;
    });

    await logAudit({
      entity: "repair", entityRef: ticket.ticketNo, action: "update", byEmail: email,
      summary: `เพิ่มชิ้นส่วนใหม่และผูกกับใบซ่อมนี้ — ${[input.brand, input.model].filter(Boolean).join(" ") || input.componentType}${input.serialNo ? ` (S/N ${input.serialNo})` : ""}`,
    });
    revalidateComponent(input.assetId);
    revalidatePath(`/repairs/${ticket.ticketNo}`);
    return { success: true, componentId: created.id };
  } catch (e) { return { success: false, error: (e as Error).message }; }
}

/**
 * ผูก/ถอดใบซ่อมที่เปิดไว้แบบ "ทั้งเครื่อง" (ไม่ได้เปิดจากปุ่ม "ส่งซ่อม/เคลม" ที่การ์ด BOM ตั้งแต่แรก)
 * เข้ากับชิ้นส่วนใดชิ้นหนึ่งย้อนหลัง — ใช้ตอนพนักงานเผลอเปิดใบซ่อมทั่วไปทั้งที่ปัญหาจริงมาจาก
 * ชิ้นส่วนเดียว (เช่น SSD เสีย) จะได้ไม่ต้องยกเลิกใบเดิมแล้วเปิดใหม่
 *
 * ผูกได้เฉพาะใบที่ยังไม่ปิด (ปิดไปแล้วแก้ย้อนหลังไม่มีประโยชน์ + closeRepair/returnComponentFromRepair
 * จะสับสนว่าใบไหนต้องรับคืนทางไหน) และชิ้นส่วนต้องเป็นของเครื่องเดียวกับใบซ่อม ยังไม่ถูกถอดออก
 * และไม่มีใบซ่อมอื่นผูกค้างอยู่แล้ว (เงื่อนไขเดียวกับ sendComponentToRepair)
 */
export async function linkTicketToComponent(input: { ticketId: number; componentId: number | null }): Promise<ActionResult> {
  try {
    const { email } = await requireCap("repair:update");
    const ticket = await prisma.repairTicket.findUnique({
      where: { id: input.ticketId },
      select: { id: true, ticketNo: true, assetId: true, status: true },
    });
    if (!ticket) return { ok: false, error: "ไม่พบใบซ่อม" };
    if (!isOpenRepairStatus(ticket.status)) return { ok: false, error: "ใบนี้ปิดไปแล้ว ผูก/ถอดชิ้นส่วนย้อนหลังไม่ได้" };

    if (input.componentId != null) {
      const c = await prisma.assetComponent.findUnique({
        where: { id: input.componentId },
        select: { id: true, assetId: true, status: true },
      });
      if (!c) return { ok: false, error: "ไม่พบชิ้นส่วน" };
      if (c.assetId !== ticket.assetId) return { ok: false, error: "ชิ้นส่วนนี้ไม่ได้อยู่ในเครื่องเดียวกับใบซ่อมนี้" };
      if (c.status !== "active") return { ok: false, error: "ชิ้นส่วนนี้ถูกถอดออกแล้ว" };
      const opened = await prisma.repairTicket.findFirst({
        where: { assetComponentId: c.id, id: { not: ticket.id }, ...OPEN_TICKET_WHERE },
        select: { ticketNo: true },
      });
      if (opened) return { ok: false, error: `ชิ้นส่วนนี้มีใบซ่อม ${opened.ticketNo} ผูกอยู่แล้ว` };
    }

    await prisma.repairTicket.update({ where: { id: ticket.id }, data: { assetComponentId: input.componentId } });
    await logAudit({
      entity: "repair", entityRef: ticket.ticketNo, action: "update", byEmail: email,
      summary: input.componentId != null ? "ผูกใบซ่อมนี้เข้ากับชิ้นส่วน (ย้อนหลัง)" : "ยกเลิกการผูกชิ้นส่วนของใบซ่อมนี้",
    });
    revalidateComponent(ticket.assetId);
    revalidatePath(`/repairs/${ticket.ticketNo}`);
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/**
 * ส่งซ่อม/เคลม "เฉพาะชิ้นส่วน" ในเครื่อง
 *
 * ── ทำไมไม่เพิ่มสถานะ "repair" ใน ComponentStatus ──
 * สถานะกำลังส่งซ่อมถูก "อนุมาน" จากใบซ่อมที่ยังเปิดอยู่ (openComponentTicketIds ด้านล่าง)
 * ไม่เก็บซ้ำใน AssetComponent.status เพราะถ้าเก็บสองที่ ทุก path ที่เปิด/ปิด/ยกเลิก/ลบใบซ่อม
 * ต้องจำอัปเดตให้ตรงกัน พลาดที่เดียวข้อมูลก็เพี้ยน — วิธีนี้ยกเลิกใบซ่อมแล้วชิ้นกลับมาปกติเอง
 */
export async function sendComponentToRepair(input: {
  componentId: number;
  type: "repair" | "claim" | "internal";
  /** เครื่องไปด้วยไหม — ไม่ไป = เครื่องยังใช้งานได้ สถานะและผู้ถือครองไม่เปลี่ยน */
  machineGoesToo: boolean;
  vendorName?: string | null;
  symptom?: string | null;
  expectedReturn?: string | null;
}): Promise<ActionResult & { ticketNo?: string }> {
  try {
    await requireCap("repair:create");
    const c = await prisma.assetComponent.findUnique({
      where: { id: input.componentId },
      select: { id: true, assetId: true, status: true, componentType: true, brand: true, model: true, serialNo: true },
    });
    if (!c) return { ok: false, error: "ไม่พบชิ้นส่วน" };
    // ชิ้นที่ถอดออกจากเครื่องไปแล้ว (removed) ก็เปิดใบซ่อม/เคลม/ภายในได้ — เผื่อกรณีส่งของที่ถอดไปแล้ว
    // กลับไปเคลม/ขอคืนเงินกับร้าน (ไม่เกี่ยวกับเครื่องอีกต่อไป) ส่วนที่บล็อกจริงคือถูกถอดแบบ "แทนที่แล้ว"
    // ไปเป็น "ของอื่น" ไม่ได้ — เอาไว้กันแค่กรณีเดียวคือชิ้นนี้ไม่มีในระบบแล้ว (ไม่มี status นี้จริง ๆ)
    if (c.status !== "active" && c.status !== "removed") return { ok: false, error: "ชิ้นส่วนนี้ไม่อยู่ในสถานะที่เปิดใบได้" };
    // ชิ้นที่ถอดออกไปแล้วไม่ได้อยู่ในเครื่องอีกต่อไป — "เครื่องไปด้วย" ไม่มีความหมาย บังคับ false เสมอ
    const machineGoesToo = c.status === "active" ? input.machineGoesToo : false;

    // กันเปิดใบซ้ำบนชิ้นเดิม — ไม่งั้นจะมีสองใบค้างและอนุมานสถานะไม่ได้ว่าอันไหนจริง
    const opened = await prisma.repairTicket.findFirst({
      where: { assetComponentId: c.id, ...OPEN_TICKET_WHERE },
      select: { ticketNo: true },
    });
    if (opened) return { ok: false, error: `ชิ้นส่วนนี้มีใบซ่อม ${opened.ticketNo} ค้างอยู่แล้ว` };

    const label = [c.brand, c.model].filter(Boolean).join(" ") || c.componentType;
    const r = await openRepair({
      assetId: c.assetId,
      type: input.type,
      assetComponentId: c.id,
      machineGoesToo,
      vendorName: input.vendorName ?? null,
      symptom: [label, c.serialNo ? `S/N ${c.serialNo}` : null, input.symptom].filter(Boolean).join(" — ").slice(0, 500),
      expectedReturn: input.expectedReturn ?? null,
    });
    if (!r.ok) return { ok: false, error: r.error };
    revalidateComponent(c.assetId);
    return { ok: true, ticketNo: r.ticketNo };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** เดียวกับ RepairOutcome เป๊ะ (ดู docs/adr/0006-unify-repair-resolution-vocabulary.md) — ไม่มี
 * enum แยกของตัวเองอีกต่อไป ใช้ชื่อ type เดิมไว้เพื่อไม่ต้องแก้ import ทุกจุดที่เรียก */
export type ComponentReturnOutcome = "repaired" | "replaced" | "unrepairable" | "returned_unfixed";

/**
 * รับคืนชิ้นส่วนจากซ่อม/เคลม — 4 ผลลัพธ์ (Resolution เดียวกับใบทั้งเครื่อง)
 *   repaired        = ได้ตัวเดิมคืน ใช้ต่อได้ → ชิ้นเดิมคงอยู่ ไม่เปลี่ยนอะไร
 *   replaced        = ได้ตัวใหม่ (S/N คนละตัว) → ปิดชิ้นเก่า + สร้างชิ้นใหม่ + โยงถึงกัน
 *   unrepairable    = ซ่อมไม่ได้/เคลมไม่ผ่าน ไม่มีของทดแทน → ปิดชิ้นเก่า ไม่มีตัวใหม่
 *                      (รับ wipeMethod/wipeVerifiedByEmail เป็นหลักฐานทำลาย/ล้างข้อมูลได้ — ดูคอมเมนต์ที่พารามิเตอร์)
 *   returned_unfixed = ได้ตัวเดิมคืนแบบไม่ได้ซ่อม (เช่น ไม่คุ้มค่าซ่อม) → ชิ้นเดิมคงอยู่ ไม่เปลี่ยนอะไร
 *                      (ต่างจาก repaired แค่ทางบันทึกผล ไม่ใช่ทางข้อมูล — ชิ้นยังใช้งานได้เหมือนกัน)
 *
 * NB: ประกันของชิ้นใหม่ให้กรอกเอง ไม่คำนวณให้ เพราะนโยบายต่างกันไปตามผู้ขาย
 * บางเจ้าให้ประกันใหม่เต็ม บางเจ้าให้เท่าที่เหลือของเดิม เดาแทนแล้วจะผิด
 */
export async function returnComponentFromRepair(input: {
  ticketId: number;
  outcome: ComponentReturnOutcome;
  resolution?: string | null;
  cost?: number | null;
  returnedDate?: string | null;
  /** หลักฐานการล้าง/ทำลายข้อมูล — เฉพาะ outcome = unrepairable (ชิ้นถูกถอดทิ้งถาวร ไม่มีของทดแทน)
   * เดียวกับ AssetDisposal.wipeMethod แต่เก็บที่ระดับใบซ่อม เพราะ SSD/ชิ้นส่วนไม่มี asset ID ของตัวเอง
   * ให้ผูก AssetDisposal ไม่ได้ — ค่านี้ไม่ถูกบันทึกถ้า outcome ไม่ใช่ unrepairable (เงียบๆ ไม่ error) */
  wipeMethod?: WipeMethod | null;
  wipeVerifiedByEmail?: string | null;
  /** บังคับกรอกก่อนปิดใบที่ type=claim (เช็คในฟังก์ชันนี้) — เดียวกับ closeRepair ของใบทั้งเครื่อง */
  claimOutcome?: ClaimOutcome | null;
  /** เฉพาะ outcome = replaced */
  replacement?: {
    serialNo?: string | null;
    brand?: string | null;
    model?: string | null;
    spec?: string | null;
    warrantyEnd?: string | null;
    warrantyAdvice?: string | null;
    price?: number | null;
  };
}): Promise<ActionResult & { newComponentId?: number }> {
  try {
    const { email } = await requireCap("repair:update");
    const ticket = await prisma.repairTicket.findUnique({
      where: { id: input.ticketId },
      include: { assetComponent: true },
    });
    if (!ticket) return { ok: false, error: "ไม่พบใบซ่อม" };
    if (!ticket.assetComponentId || !ticket.assetComponent) return { ok: false, error: "ใบนี้ไม่ใช่ใบซ่อมชิ้นส่วน" };
    if (ticket.status === "returned") return { ok: false, error: "ใบนี้รับคืนไปแล้ว" };

    // หลักฐานการล้าง/ทำลายข้อมูล — บังคับจริงฝั่ง server เหมือน retireAsset เช็ค needsDisposal
    // (ไม่พึ่ง UI ฝั่งเดียว เพราะข้อมูลนี้ถูกเอาไปนับ coverage ใน /reports/compliance ต้องเชื่อถือได้ 100%)
    if (input.outcome === "unrepairable" && DATA_BEARING_COMPONENT_TYPES.has(ticket.assetComponent.componentType) && !input.wipeMethod) {
      return { ok: false, error: "ชิ้นส่วนนี้เป็นสื่อเก็บข้อมูล — กรุณาเลือกวิธีล้าง/ทำลายข้อมูลก่อนบันทึก" };
    }

    // "เปลี่ยนตัวใหม่" ต้องมี S/N — ไม่บังคับฝั่งนี้แล้วชิ้นใหม่จะถูกสร้างขึ้นแบบ serialNo=null ทะเบียนจะ
    // ตามหาตัวจริงไม่ได้อีก (เดียวกับ gate ของ closeRepair สำหรับใบซ่อมทั้งเครื่อง — ปุ่มยืนยันฝั่ง client
    // เปิดไว้เสมอตามมาตรฐานฟอร์มของระบบ ต้องกันซ้ำที่นี่เสมอ ไม่พึ่ง disabled ฝั่งเดียว)
    if (input.outcome === "replaced" && !input.replacement?.serialNo?.trim()) {
      return { ok: false, error: "กรุณากรอก S/N ของตัวที่ได้มาใหม่" };
    }

    // ใบเคลม (type=claim) ต้องรู้ผลเคลมจริงก่อนปิดงาน — เดียวกับ closeRepair ของใบทั้งเครื่อง
    const finalClaimOutcome = input.claimOutcome ?? ticket.claimOutcome ?? null;
    if (ticket.type === "claim" && isClaimOutcomeUnresolved(finalClaimOutcome)) {
      return { ok: false, error: "ใบนี้เป็นใบเคลม กรุณาระบุผลเคลม (อนุมัติ/ไม่อนุมัติ/เปลี่ยนเครื่อง/ซ่อมให้) ก่อนปิดงาน" };
    }

    // วงเงินอนุมัติ — closeRepair (ใบทั้งเครื่อง) เช็คจุดนี้อยู่แล้ว ใบซ่อมชิ้นส่วนต้องเช็คเหมือนกัน
    // ไม่งั้นซ่อมชิ้นส่วนราคาแพงเกินวงเงินปิดงานได้โดยไม่ต้องอนุมัติ แค่เพราะ scope เป็น component
    // ไม่มีมาก็ default เป็นผลรวมค่าอะไหล่ที่เบิกเข้าใบซ่อมนี้ (ไม่ใช่ค่าประมาณการเดิมอีกต่อไป — ดู
    // CONTEXT.md "Estimated Cost vs Actual Cost") เหมือนกับ closeRepair ของใบทั้งเครื่อง
    const finalCost = input.cost ?? (await sumPartsCost(prisma, ticket.id));
    const threshold = await getRepairApprovalThreshold();
    if (needsRepairApproval(finalCost, threshold) && !ticket.approvedAt) {
      return { ok: false, error: `ค่าซ่อม ${finalCost!.toLocaleString("th-TH")}฿ เกินวงเงินอนุมัติ (${threshold.toLocaleString("th-TH")}฿) — ต้องให้ผู้มีสิทธิ์อนุมัติก่อนจึงจะปิดงานได้` };
    }

    const old = ticket.assetComponent;
    const returned = input.returnedDate ? parseDateInput(input.returnedDate) ?? thTodayDate() : thTodayDate();
    let newComponentId: number | undefined;
    // ใบนี้เปิดกับชิ้นที่ถูกถอดออกจากเครื่องไปแล้วตั้งแต่ต้น (เช่น ส่งของเก่ากลับไปเคลม/ขอคืนเงินกับร้าน
    // หลังเปลี่ยนของใหม่ผ่านใบอื่นไปแล้ว) — ไม่มี "ช่อง active" ให้แทนที่/ปิดซ้ำอีก ไม่ว่าเลือกผลลัพธ์ไหน
    // ก็ไม่ต้องแตะ AssetComponent เลย แค่บันทึกผลไว้เป็นประวัติของใบซ่อมนี้เฉย ๆ
    const wasAlreadyOut = old.status !== "active";

    await prisma.$transaction(async (tx) => {
      if (wasAlreadyOut) {
        // ไม่ทำอะไรกับ BOM
      } else if (input.outcome === "replaced") {
        const replacementSerial = input.replacement?.serialNo?.trim() || null;
        const replaceNote = `มาแทน ${[old.brand, old.model].filter(Boolean).join(" ")}${old.serialNo ? ` (S/N ${old.serialNo})` : ""} จากใบ ${ticket.ticketNo}`;
        // เครื่องแบบมี agent สแกนวันละครั้งอาจเห็น serial ของแทนก่อนที่คนจะมารับคืนใบนี้เสียอีก
        // (ผู้ใช้แจ้งจริง 2569-08-26) — sync อัตโนมัติจะเพิ่มแถวใหม่ไปแล้วตั้งแต่ก่อนกดปุ่มนี้ ถ้าสร้างแถวใหม่
        // ซ้อนอีกจะได้ของแทนซ้ำ 2 แถวในเครื่องเดียว จึงต้องเช็คก่อนว่ามีแถว active ที่ serial ตรงกับที่กรอกอยู่แล้วไหม
        // (ต้องยังไม่ใช่ตัวเก่าที่กำลังจะปิด — serial คนละตัวกันโดยธรรมชาติของการเปลี่ยนอยู่แล้ว)
        const existingSynced = replacementSerial
          ? await tx.assetComponent.findFirst({
              where: { assetId: old.assetId, componentType: old.componentType, status: "active", serialNo: replacementSerial, id: { not: old.id } },
            })
          : null;

        let newId: number;
        if (existingSynced) {
          // ใช้แถวที่ agent เพิ่มไปแล้วต่อ แทนสร้างซ้ำ — อัปเดตให้ตรงกับที่กรอกในใบซ่อม (ถ้ากรอกมา) และปะ
          // หมายเหตุอ้างอิงใบซ่อมนี้ให้ด้วย (แถวเดิมมีแค่โน้ตทั่วไปจาก sync "เพิ่มอัตโนมัติจากข้อมูล Agent Computers")
          const updated = await tx.assetComponent.update({
            where: { id: existingSynced.id },
            data: {
              brand: input.replacement?.brand?.trim() || existingSynced.brand,
              model: input.replacement?.model?.trim() || existingSynced.model,
              spec: input.replacement?.spec?.trim() || existingSynced.spec,
              warrantyEnd: input.replacement?.warrantyEnd ? parseDateInput(input.replacement.warrantyEnd) : existingSynced.warrantyEnd,
              warrantyAdvice: input.replacement?.warrantyAdvice?.trim() || existingSynced.warrantyAdvice,
              price: input.replacement?.price ?? existingSynced.price,
              vendorId: existingSynced.vendorId ?? old.vendorId,
              installedDate: returned,
              notes: replaceNote,
            },
          });
          newId = updated.id;
        } else {
          const created = await tx.assetComponent.create({
            data: {
              assetId: old.assetId,
              componentType: old.componentType,
              // ไม่ระบุ = ถือว่าเป็นรุ่นเดิม (เคลมมักได้รุ่นเดียวกัน) แต่ S/N ต้องกรอกใหม่เสมอ
              brand: input.replacement?.brand?.trim() || old.brand,
              model: input.replacement?.model?.trim() || old.model,
              serialNo: replacementSerial,
              spec: input.replacement?.spec?.trim() || old.spec,
              purchaseDate: old.purchaseDate,          // วันที่ซื้อของเดิม — ของแทนไม่ได้ซื้อใหม่
              warrantyEnd: input.replacement?.warrantyEnd ? parseDateInput(input.replacement.warrantyEnd) : null,
              warrantyAdvice: input.replacement?.warrantyAdvice?.trim() || null,
              price: input.replacement?.price ?? null,
              vendorId: old.vendorId,
              installedDate: returned,
              notes: replaceNote,
            },
          });
          newId = created.id;
        }
        newComponentId = newId;
        await tx.assetComponent.update({
          where: { id: old.id },
          data: { status: "removed", removedDate: returned, replacedById: newId },
        });
      } else if (input.outcome === "unrepairable") {
        await tx.assetComponent.update({
          where: { id: old.id },
          data: { status: "removed", removedDate: returned },
        });
      }
      // repaired/returned_unfixed → ชิ้นเดิมยังอยู่ ไม่ต้องแตะ (ไม่กระทบชุด active ของประเภทนี้อยู่แล้ว ไม่ต้อง sync ซ้ำ)
      if (!wasAlreadyOut && (input.outcome === "replaced" || input.outcome === "unrepairable")) {
        await syncComponentSpec(tx, old.assetId, old.componentType);
      }

      await tx.repairTicket.update({
        where: { id: ticket.id },
        data: {
          status: "returned",
          returnedDate: returned,
          resolution: input.resolution ?? undefined,
          cost: finalCost,
          outcome: input.outcome,
          // claimOutcome เหลือความหมายแค่ "สถานะอนุมัติเคลม" แล้ว (ดู ADR 0006) — ผลลัพธ์ทางกายภาพ
          // อยู่ใน outcome ด้านบนแล้ว ไม่ต้องเขียนซ้ำที่นี่ ปล่อยให้ผู้เปิดใบเป็นคนกรอกเองถ้าเป็นใบเคลม
          replacementSerial: input.replacement?.serialNo?.trim() || undefined,
          claimOutcome: input.claimOutcome ?? undefined,
          // บันทึกเฉพาะ outcome=unrepairable — ผลลัพธ์อื่นชิ้นเดิมยังใช้งานอยู่ ไม่มีอะไรให้ทำลาย
          wipeMethod: input.outcome === "unrepairable" ? input.wipeMethod ?? undefined : undefined,
          wipeVerifiedByEmail: input.outcome === "unrepairable" ? input.wipeVerifiedByEmail?.trim() || undefined : undefined,
        },
      });

      // เครื่องไปด้วยตอนส่ง → ต้องดึงกลับมาใช้งาน
      // เช็คจาก movement repair_out ของ "ใบนี้โดยเฉพาะ" ห้ามเช็ค asset.status === "repair" เฉยๆ
      // เพราะเครื่องอาจมีใบซ่อม(ทั้งเครื่อง)อีกใบเปิดค้างพร้อมกัน — asset.status บอกได้แค่ภาพรวม
      // ไม่บอกว่าใบนี้เป็นคนพาเครื่องไป ถ้าเช็คผิดจะดึงเครื่องกลับมาทั้งที่ยังอยู่ที่ร้าน
      // และอาจปลุกเครื่องที่ retired/lost กลับมาเป็น spare ทั้งที่ไม่ควร
      const asset = await tx.asset.findUnique({ where: { id: old.assetId }, select: { status: true, assignedTo: true } });
      const sentMachine = await tx.assetMovement.findFirst({
        where: { assetId: old.assetId, documentNo: ticket.ticketNo, movementType: "repair_out", voidedAt: null },
        select: { id: true },
      });
      if (sentMachine !== null) {
        await tx.asset.update({
          where: { id: old.assetId },
          // มีผู้ถือครองอยู่ = กลับไปใช้งานต่อ · ไม่มี = เข้าคลัง
          data: { status: asset?.assignedTo ? "active" : "spare" },
        });
        await tx.assetMovement.create({
          data: {
            assetId: old.assetId,
            movementType: "repair_in",
            movementDate: returned,
            performedByEmail: email,
            documentNo: ticket.ticketNo,
            notes: input.resolution ?? null,
          },
        });
      }
    });

    const outcomeTh = input.outcome === "repaired" ? "ซ่อมได้ ใช้ตัวเดิมต่อ"
      : input.outcome === "replaced" ? `เปลี่ยนตัวใหม่ (S/N ${input.replacement?.serialNo ?? "-"})`
      : "เคลมไม่ผ่าน/ซ่อมไม่ได้ ถอดออก";
    await logAudit({ entity: "repair", entityRef: ticket.ticketNo, action: "update", byEmail: email, summary: `รับคืนชิ้นส่วน — ${outcomeTh}` });
    // ใบซ่อมชิ้นส่วนแทบไม่เคยมาจากคำร้อง แต่เรียกไว้ให้ครบทุกทางที่ปิดใบซ่อมได้ (ไม่มีคำร้องผูก = no-op)
    await syncRequestFromTicket(ticket.id, "returned");
    revalidateComponent(old.assetId);
    return { ok: true, newComponentId };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

function revalidateComponent(assetId: number) {
  revalidatePath(`/assets/item/${assetId}`);
  revalidatePath("/assets", "layout");
  revalidatePath("/repairs");
  revalidatePath("/alerts");
  // /assets/* และ /repairs ครอบด้วย unstable_cache — updateTag คู่กับ revalidatePath เสมอ (ดู
  // revalidateRepairs() ใน actions/repairs.ts สำหรับเหตุผลเต็ม)
  updateTag(PAGE_CACHE_TAGS.assets);
  updateTag(PAGE_CACHE_TAGS.repairsDashboard);
  // การ์ด "กำลังซ่อม/เคลม" บน dashboard นับใบซ่อมที่เปิดอยู่ (เหมือน revalidateRepairs)
  updateTag("dashboard-counts");
  // เตะกระดานใบซ่อมที่เปิดค้างบนเครื่องอื่น — หลัง updateTag เสมอ
  scheduleRefresh("repair-tickets");
}
