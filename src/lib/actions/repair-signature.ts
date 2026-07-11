"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "./_session";

type ActionResult = { success: boolean; error?: string };

export async function saveTechnicianSignature(
  ticketId: number,
  signatureDataUrl: string,
  technicianName: string
): Promise<ActionResult> {
  try {
    await requireStaff();
    if (!signatureDataUrl.startsWith("data:image/png;base64,")) {
      return { success: false, error: "รูปแบบลายเซ็นไม่ถูกต้อง" };
    }
    await prisma.repairTicket.update({
      where: { id: ticketId },
      data: {
        technicianSignature: signatureDataUrl,
        technicianName: technicianName.trim() || null,
      },
    });
    revalidatePath("/repairs");
    revalidatePath("/repairs/requests");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
