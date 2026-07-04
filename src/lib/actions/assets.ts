"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getOperator } from "./_session";

type ActionResult = { ok: boolean; error?: string };

/** Revalidate the list page + (optional) detail page. */
function revalidate(paths: (string | undefined)[]) {
  for (const p of paths) if (p) revalidatePath(p);
}

// ─── เบิก (issue → assign) ────────────────────────────────────────────────────
export async function issueAsset(input: {
  assetId: number;
  toEmployeeId?: number | null;
  toDepartmentId?: number | null;
  toLocation?: string | null;
  documentNo?: string | null;
  movementDate?: string | null; // ISO date
  note?: string | null;
  revalidatePaths?: string[];
}): Promise<ActionResult> {
  try {
    if (!input.toEmployeeId && !input.toDepartmentId) {
      return { ok: false, error: "ต้องระบุผู้เบิกหรือแผนกอย่างน้อยหนึ่งอย่าง" };
    }
    const { email } = await getOperator();
    await prisma.$transaction(async (tx) => {
      const asset = await tx.asset.findUniqueOrThrow({ where: { id: input.assetId } });
      await tx.assetMovement.create({
        data: {
          assetId: asset.id,
          movementType: "assign",
          fromEmployeeId: asset.assignedTo,
          toEmployeeId: input.toEmployeeId ?? null,
          fromDepartmentId: asset.departmentId,
          toDepartmentId: input.toDepartmentId ?? null,
          fromLocation: asset.location,
          toLocation: input.toLocation ?? null,
          movementDate: input.movementDate ? new Date(input.movementDate) : new Date(),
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
          assignedDate: input.movementDate ? new Date(input.movementDate) : new Date(),
          departmentId: input.toDepartmentId ?? asset.departmentId,
          location: input.toLocation ?? asset.location,
        },
      });
    });
    revalidate(input.revalidatePaths ?? []);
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
    const { email } = await getOperator();
    await prisma.$transaction(async (tx) => {
      const asset = await tx.asset.findUniqueOrThrow({ where: { id: input.assetId } });
      await tx.assetMovement.create({
        data: {
          assetId: asset.id,
          movementType: "return",
          fromEmployeeId: asset.assignedTo,
          fromDepartmentId: asset.departmentId,
          fromLocation: asset.location,
          toLocation: input.toLocation ?? "คลัง IT",
          movementDate: input.movementDate ? new Date(input.movementDate) : new Date(),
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
          location: input.toLocation ?? asset.location,
        },
      });
    });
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
    const { email } = await getOperator();
    await prisma.$transaction(async (tx) => {
      const asset = await tx.asset.findUniqueOrThrow({ where: { id: input.assetId } });
      await tx.assetMovement.create({
        data: {
          assetId: asset.id,
          movementType: "receive",
          toLocation: asset.location,
          movementDate: input.movementDate ? new Date(input.movementDate) : new Date(),
          performedByEmail: email,
          documentNo: input.documentNo ?? null,
          notes: input.note ?? null,
        },
      });
      await tx.asset.update({ where: { id: asset.id }, data: { status: "spare" } });
    });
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
  return simpleStatusMove(input, "repair_out", "repair");
}
export async function returnFromRepair(input: {
  assetId: number; note?: string | null; documentNo?: string | null; revalidatePaths?: string[];
}): Promise<ActionResult> {
  return simpleStatusMove(input, "repair_in", "spare");
}
export async function retireAsset(input: {
  assetId: number; note?: string | null; documentNo?: string | null; revalidatePaths?: string[];
}): Promise<ActionResult> {
  return simpleStatusMove(input, "retire", "retired");
}
export async function markLost(input: {
  assetId: number; note?: string | null; documentNo?: string | null; revalidatePaths?: string[];
}): Promise<ActionResult> {
  return simpleStatusMove(input, "lost", "lost");
}

async function simpleStatusMove(
  input: { assetId: number; note?: string | null; documentNo?: string | null; revalidatePaths?: string[] },
  movementType: "repair_out" | "repair_in" | "retire" | "lost",
  newStatus: "repair" | "spare" | "retired" | "lost"
): Promise<ActionResult> {
  try {
    const { email } = await getOperator();
    await prisma.$transaction(async (tx) => {
      const asset = await tx.asset.findUniqueOrThrow({ where: { id: input.assetId } });
      await tx.assetMovement.create({
        data: {
          assetId: asset.id,
          movementType,
          fromEmployeeId: asset.assignedTo,
          fromDepartmentId: asset.departmentId,
          fromLocation: asset.location,
          movementDate: new Date(),
          performedByEmail: email,
          documentNo: input.documentNo ?? null,
          notes: input.note ?? null,
        },
      });
      await tx.asset.update({
        where: { id: asset.id },
        data: {
          status: newStatus,
          ...(newStatus !== "spare" ? {} : {}),
          ...(newStatus === "retired" || newStatus === "lost"
            ? { assignedTo: null, assignedDate: null }
            : {}),
        },
      });
    });
    revalidate(input.revalidatePaths ?? []);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

// ─── CRUD (lightweight) ───────────────────────────────────────────────────────
export async function updateAsset(input: {
  assetId: number;
  data: {
    deviceName?: string | null;
    brand?: string | null;
    series?: string | null;
    serialNo?: string | null;
    location?: string | null;
    warrantyAdvice?: string | null;
    remark?: string | null;
  };
  revalidatePaths?: string[];
}): Promise<ActionResult> {
  try {
    await prisma.asset.update({ where: { id: input.assetId }, data: input.data });
    revalidate(input.revalidatePaths ?? []);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
