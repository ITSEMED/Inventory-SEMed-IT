"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";

type ActionResult = { success: boolean; error?: string };

type RequestStatusValue = "new" | "reviewing" | "converted" | "closed";

export async function updateRequestStatus(id: number, status: RequestStatusValue): Promise<ActionResult> {
  try {
    await requireCap("repair:write");
    await prisma.repairRequest.update({ where: { id }, data: { status } });
    revalidatePath("/repairs/requests");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function markRequestReviewing(id: number): Promise<ActionResult> {
  return updateRequestStatus(id, "reviewing");
}

export async function closeRequest(id: number): Promise<ActionResult> {
  return updateRequestStatus(id, "closed");
}
