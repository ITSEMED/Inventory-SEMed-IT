"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
import { purgeMedia } from "@/lib/storage-cleanup";
import { computeLineTotal, computePartsCost, computeVisitTotal } from "@/lib/utils/maintenance-cost";
import { nextVisitNo, parseVisitRunning } from "@/lib/utils/visit-no";

export type ActionResult = { success: boolean; error?: string; id?: number };
export type PartInput = { name: string; quantity: number; unitPrice: number; remark?: string | null };

function revalidateAll(assetId?: number) {
  revalidatePath("/maintenance");
  revalidatePath("/repairs/report");
  revalidatePath("/reports/maintenance");
  if (assetId) revalidatePath(`/assets/item/${assetId}`);
}

export async function createMaintenanceVisit(input: {
  assetId: number;
  visitDate: string;
  kind: "corrective" | "preventive";
  vendorId?: number | null;
  vendorName?: string | null;
}): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:write");
    const asset = await prisma.asset.findUnique({ where: { id: input.assetId }, select: { id: true } });
    if (!asset) return { success: false, error: "ไม่พบอุปกรณ์" };
    const date = new Date(input.visitDate);
    if (Number.isNaN(date.getTime())) return { success: false, error: "วันที่ไม่ถูกต้อง" };

    // running number per พ.ศ. year — recompute from the latest visitNo of that year
    const buddhistYear = date.getFullYear() + 543;
    const latest = await prisma.maintenanceVisit.findFirst({
      where: { visitNo: { startsWith: `MV-${buddhistYear}-` } },
      orderBy: { visitNo: "desc" },
      select: { visitNo: true },
    });
    const lastRunning = latest ? parseVisitRunning(latest.visitNo, buddhistYear) : 0;
    const visitNo = nextVisitNo(date.getFullYear(), lastRunning);

    const created = await prisma.maintenanceVisit.create({
      data: {
        visitNo,
        assetId: input.assetId,
        visitDate: date,
        kind: input.kind,
        vendorId: input.vendorId ?? null,
        vendorName: input.vendorName?.trim() || null,
        createdByEmail: op.email ?? null,
      },
      select: { id: true },
    });
    revalidateAll(input.assetId);
    return { success: true, id: created.id };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function saveVisitSignature(
  visitId: number,
  signatureDataUrl: string,
  technicianName: string,
): Promise<ActionResult> {
  try {
    await requireCap("repair:write");
    if (!signatureDataUrl.startsWith("data:image/png;base64,")) {
      return { success: false, error: "รูปแบบลายเซ็นไม่ถูกต้อง" };
    }
    const prev = await prisma.maintenanceVisit.findUnique({ where: { id: visitId }, select: { signaturePath: true, assetId: true, deletedAt: true } });
    if (!prev || prev.deletedAt) return { success: false, error: "ไม่พบรายการ" };

    const buffer = Buffer.from(signatureDataUrl.split(",")[1], "base64");
    const path = `maintenance/${visitId}/signature-${Date.now()}.png`;
    const admin = createAdminClient();
    const { error: upErr } = await admin.storage.from(MEDIA_BUCKET).upload(path, buffer, {
      contentType: "image/png",
      upsert: false,
    });
    if (upErr) return { success: false, error: upErr.message };

    await prisma.maintenanceVisit.update({
      where: { id: visitId },
      data: { signaturePath: path, signedAt: new Date(), technicianName: technicianName.trim() || null },
    });
    if (prev?.signaturePath) await purgeMedia([prev.signaturePath]);
    revalidateAll(prev?.assetId);
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function updateVisitDetails(
  visitId: number,
  input: { workSummary?: string | null; laborCost?: number | null; parts: PartInput[] },
): Promise<ActionResult> {
  try {
    await requireCap("repair:write");
    const clean = input.parts
      .filter((p) => p.name.trim() !== "")
      .map((p) => ({
        name: p.name.trim(),
        quantity: Math.max(1, Math.floor(p.quantity || 1)),
        unitPrice: Math.max(0, Number(p.unitPrice) || 0),
        remark: p.remark?.trim() || null,
      }));
    const partsCost = computePartsCost(clean);
    const laborCost =
      input.laborCost != null && Number.isFinite(Number(input.laborCost))
        ? Math.max(0, Number(input.laborCost))
        : null;
    const totalCost = computeVisitTotal(partsCost, laborCost);

    const existing = await prisma.maintenanceVisit.findUnique({ where: { id: visitId }, select: { assetId: true, deletedAt: true } });
    if (!existing || existing.deletedAt) return { success: false, error: "ไม่พบรายการ" };

    await prisma.$transaction([
      prisma.maintenancePart.deleteMany({ where: { visitId } }),
      prisma.maintenancePart.createMany({
        data: clean.map((p) => ({
          visitId,
          name: p.name,
          quantity: p.quantity,
          unitPrice: p.unitPrice,
          lineTotal: computeLineTotal(p.quantity, p.unitPrice),
          remark: p.remark,
        })),
      }),
      prisma.maintenanceVisit.update({
        where: { id: visitId },
        data: {
          workSummary: input.workSummary?.trim() || null,
          laborCost,
          partsCost,
          totalCost,
        },
      }),
    ]);
    revalidateAll(existing.assetId);
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

async function setStatus(visitId: number, status: "open" | "completed" | "cancelled"): Promise<ActionResult> {
  const existing = await prisma.maintenanceVisit.findUnique({ where: { id: visitId }, select: { assetId: true, deletedAt: true } });
  if (!existing || existing.deletedAt) return { success: false, error: "ไม่พบรายการ" };
  await prisma.maintenanceVisit.update({ where: { id: visitId }, data: { status } });
  revalidateAll(existing.assetId);
  return { success: true };
}

export async function completeMaintenanceVisit(visitId: number): Promise<ActionResult> {
  try { await requireCap("repair:write"); return await setStatus(visitId, "completed"); }
  catch (e) { return { success: false, error: (e as Error).message }; }
}

export async function cancelMaintenanceVisit(visitId: number): Promise<ActionResult> {
  try { await requireCap("repair:write"); return await setStatus(visitId, "cancelled"); }
  catch (e) { return { success: false, error: (e as Error).message }; }
}

export async function deleteMaintenanceVisit(visitId: number): Promise<ActionResult> {
  try {
    await requireCap("repair:write");
    const existing = await prisma.maintenanceVisit.findUnique({ where: { id: visitId }, select: { assetId: true, signaturePath: true } });
    if (!existing) return { success: false, error: "ไม่พบรายการ" };
    await prisma.maintenanceVisit.update({ where: { id: visitId }, data: { deletedAt: new Date() } });
    if (existing.signaturePath) await purgeMedia([existing.signaturePath]);
    revalidateAll(existing.assetId);
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
