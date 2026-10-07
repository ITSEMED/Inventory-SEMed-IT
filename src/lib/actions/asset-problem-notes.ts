"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";

type ActionResult = { ok: boolean; error?: string };

/** บันทึกสาเหตุที่แท้จริง (root cause) ของอุปกรณ์ที่เสียซ้ำๆ หรือโน้ตทั่วไปต่อเครื่อง — append-only ไม่ทับของเก่า */
export async function createProblemNote(input: {
  assetId: number;
  assetIdStr: string; // สำหรับ revalidatePath
  kind?: "problem" | "note";
  rootCause: string;
  permanentFix?: string | null;
}): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:create");
    const kind = input.kind ?? "problem";
    const rootCause = input.rootCause.trim();
    if (!rootCause) return { ok: false, error: kind === "note" ? "กรุณากรอกโน้ต" : "กรุณากรอกสาเหตุที่แท้จริง" };
    await prisma.assetProblemNote.create({
      data: {
        assetId: input.assetId,
        kind,
        rootCause,
        permanentFix: input.permanentFix?.trim() || null,
        recordedByEmail: email,
      },
    });
    await logAudit({ entity: "asset", entityId: input.assetId, entityRef: input.assetIdStr, action: "update", byEmail: email, summary: `${kind === "note" ? "เพิ่มโน้ต" : "บันทึกสาเหตุที่แท้จริง"}: ${rootCause.slice(0, 120)}` });
    revalidatePath(`/assets/item/${input.assetIdStr}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** สลับสถานะ "แก้ถาวรแล้ว" ของบันทึก root cause หนึ่งรายการ */
export async function markProblemNoteResolved(input: {
  id: number;
  assetIdStr: string;
  resolved: boolean;
}): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    const note = await prisma.assetProblemNote.update({ where: { id: input.id }, data: { resolved: input.resolved }, select: { assetId: true, rootCause: true } });
    await logAudit({ entity: "asset", entityId: note.assetId, entityRef: input.assetIdStr, action: "update", byEmail: email, summary: `${input.resolved ? "ทำเครื่องหมายแก้ถาวรแล้ว" : "ยกเลิกเครื่องหมายแก้ถาวร"}: ${note.rootCause.slice(0, 120)}` });
    revalidatePath(`/assets/item/${input.assetIdStr}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
