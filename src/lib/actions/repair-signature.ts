"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
import { purgeMedia } from "@/lib/storage-cleanup";

type ActionResult = { success: boolean; error?: string };

export async function saveTechnicianSignature(
  ticketId: number,
  signatureDataUrl: string,
  technicianName: string
): Promise<ActionResult> {
  try {
    await requireCap("repair:write");
    if (!signatureDataUrl.startsWith("data:image/png;base64,")) {
      return { success: false, error: "รูปแบบลายเซ็นไม่ถูกต้อง" };
    }
    // เก็บลายเซ็นเป็นไฟล์ใน Storage (ไม่ยัด base64 ลง DB → ประหยัดพื้นที่ DB/backup)
    const buffer = Buffer.from(signatureDataUrl.split(",")[1], "base64");
    const path = `repairs/${ticketId}/signature-${Date.now()}.png`;
    const admin = createAdminClient();
    const { error: upErr } = await admin.storage.from(MEDIA_BUCKET).upload(path, buffer, {
      contentType: "image/png",
      upsert: false,
    });
    if (upErr) return { success: false, error: upErr.message };

    // ลบลายเซ็นไฟล์เดิม (ถ้าเซ็นซ้ำ) แล้วบันทึก path ใหม่ + เคลียร์ base64 เดิมทิ้ง
    const prev = await prisma.repairTicket.findUnique({ where: { id: ticketId }, select: { signaturePath: true } });
    await prisma.repairTicket.update({
      where: { id: ticketId },
      data: {
        signaturePath: path,
        technicianSignature: null,
        technicianName: technicianName.trim() || null,
      },
    });
    if (prev?.signaturePath) await purgeMedia([prev.signaturePath]);
    revalidatePath("/repairs");
    revalidatePath("/repairs/requests");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
