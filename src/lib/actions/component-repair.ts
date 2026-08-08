"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { openRepair } from "./repairs";
import { syncRequestFromTicket } from "@/lib/request-sync";
import { parseDateInput } from "@/lib/utils";
import { OPEN_TICKET_WHERE } from "@/lib/repair-status";

type ActionResult = { ok: boolean; error?: string };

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
  type: "repair" | "claim";
  /** เครื่องไปด้วยไหม — ไม่ไป = เครื่องยังใช้งานได้ สถานะและผู้ถือครองไม่เปลี่ยน */
  machineGoesToo: boolean;
  vendorName?: string | null;
  symptom?: string | null;
  expectedReturn?: string | null;
}): Promise<ActionResult & { ticketNo?: string }> {
  try {
    await requireCap("repair:write");
    const c = await prisma.assetComponent.findUnique({
      where: { id: input.componentId },
      select: { id: true, assetId: true, status: true, componentType: true, brand: true, model: true, serialNo: true },
    });
    if (!c) return { ok: false, error: "ไม่พบชิ้นส่วน" };
    if (c.status !== "active") return { ok: false, error: "ชิ้นส่วนนี้ถูกถอดออกแล้ว" };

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
      machineGoesToo: input.machineGoesToo,
      vendorName: input.vendorName ?? null,
      symptom: [label, c.serialNo ? `S/N ${c.serialNo}` : null, input.symptom].filter(Boolean).join(" — ").slice(0, 500),
      expectedReturn: input.expectedReturn ?? null,
    });
    if (!r.ok) return { ok: false, error: r.error };
    revalidateComponent(c.assetId);
    return { ok: true, ticketNo: r.ticketNo };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export type ComponentReturnOutcome = "repaired" | "replaced" | "failed";

/**
 * รับคืนชิ้นส่วนจากซ่อม/เคลม — 3 ผลลัพธ์
 *   repaired = ได้ตัวเดิมคืน ใช้ต่อได้ → ชิ้นเดิมคงอยู่ ไม่เปลี่ยนอะไร
 *   replaced = ได้ตัวใหม่ (S/N คนละตัว) → ปิดชิ้นเก่า + สร้างชิ้นใหม่ + โยงถึงกัน
 *   failed   = เคลมไม่ผ่าน / ซ่อมไม่ได้ → ปิดชิ้นเก่า ไม่มีตัวใหม่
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
    const { email } = await requireCap("repair:write");
    const ticket = await prisma.repairTicket.findUnique({
      where: { id: input.ticketId },
      include: { assetComponent: true },
    });
    if (!ticket) return { ok: false, error: "ไม่พบใบซ่อม" };
    if (!ticket.assetComponentId || !ticket.assetComponent) return { ok: false, error: "ใบนี้ไม่ใช่ใบซ่อมชิ้นส่วน" };
    if (ticket.status === "returned") return { ok: false, error: "ใบนี้รับคืนไปแล้ว" };

    const old = ticket.assetComponent;
    const returned = input.returnedDate ? parseDateInput(input.returnedDate) ?? new Date() : new Date();
    let newComponentId: number | undefined;

    await prisma.$transaction(async (tx) => {
      if (input.outcome === "replaced") {
        const created = await tx.assetComponent.create({
          data: {
            assetId: old.assetId,
            componentType: old.componentType,
            // ไม่ระบุ = ถือว่าเป็นรุ่นเดิม (เคลมมักได้รุ่นเดียวกัน) แต่ S/N ต้องกรอกใหม่เสมอ
            brand: input.replacement?.brand?.trim() || old.brand,
            model: input.replacement?.model?.trim() || old.model,
            serialNo: input.replacement?.serialNo?.trim() || null,
            spec: input.replacement?.spec?.trim() || old.spec,
            purchaseDate: old.purchaseDate,          // วันที่ซื้อของเดิม — ของแทนไม่ได้ซื้อใหม่
            warrantyEnd: input.replacement?.warrantyEnd ? parseDateInput(input.replacement.warrantyEnd) : null,
            warrantyAdvice: input.replacement?.warrantyAdvice?.trim() || null,
            price: input.replacement?.price ?? null,
            vendorId: old.vendorId,
            installedDate: returned,
            notes: `มาแทน ${[old.brand, old.model].filter(Boolean).join(" ")}${old.serialNo ? ` (S/N ${old.serialNo})` : ""} จากใบ ${ticket.ticketNo}`,
          },
        });
        newComponentId = created.id;
        await tx.assetComponent.update({
          where: { id: old.id },
          data: { status: "removed", removedDate: returned, replacedById: created.id },
        });
      } else if (input.outcome === "failed") {
        await tx.assetComponent.update({
          where: { id: old.id },
          data: { status: "removed", removedDate: returned },
        });
      }
      // repaired → ชิ้นเดิมยังอยู่ ไม่ต้องแตะ

      await tx.repairTicket.update({
        where: { id: ticket.id },
        data: {
          status: "returned",
          returnedDate: returned,
          resolution: input.resolution ?? undefined,
          cost: input.cost ?? undefined,
          claimOutcome: input.outcome === "failed" ? "rejected" : input.outcome,
          replacementSerial: input.replacement?.serialNo?.trim() || undefined,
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
}
