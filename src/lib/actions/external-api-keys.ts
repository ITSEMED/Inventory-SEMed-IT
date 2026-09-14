"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "./_session";
import { logAudit } from "./audit";
import {
  EXTERNAL_API_SCOPES,
  generateExternalApiKey,
  hashExternalApiKey,
  keyDisplayPrefix,
  type ExternalApiScope,
} from "@/lib/external-api-auth";

type ActionResult = { ok: boolean; error?: string };

/** รายการ api key ทั้งหมด (ไม่คืน hash — ใช้แค่ prefix ให้แยกแถวได้) สำหรับหน้า /settings/api-keys */
export async function listExternalApiKeys() {
  await requireAdmin();
  return prisma.externalApiKey.findMany({
    select: {
      id: true,
      name: true,
      keyPrefix: true,
      scopes: true,
      isActive: true,
      createdByEmail: true,
      createdAt: true,
      lastUsedAt: true,
      revokedAt: true,
    },
    orderBy: { createdAt: "desc" },
  });
}

/** ออก api key ใหม่ — คืน key จริงแค่ครั้งนี้ครั้งเดียว (ไม่มีทางดูซ้ำอีกหลังจากนี้ ต้องออกใหม่แทน) */
export async function createExternalApiKey(input: {
  name: string;
  scopes: ExternalApiScope[];
}): Promise<ActionResult & { id?: number; rawKey?: string }> {
  try {
    const op = await requireAdmin();
    const name = input.name.trim();
    if (!name) return { ok: false, error: "กรุณาระบุชื่อระบบ/พาร์ทเนอร์ที่ถือ key นี้" };
    const scopes = input.scopes.filter((s) => EXTERNAL_API_SCOPES.includes(s));
    if (scopes.length === 0) return { ok: false, error: "เลือกอย่างน้อย 1 ประเภทข้อมูลที่ให้ดึงได้" };

    const rawKey = generateExternalApiKey();
    const row = await prisma.externalApiKey.create({
      data: {
        name,
        keyHash: hashExternalApiKey(rawKey),
        keyPrefix: keyDisplayPrefix(rawKey),
        scopes,
        createdByEmail: op.email,
      },
    });
    await logAudit({
      entity: "external_api_key",
      entityId: row.id,
      entityRef: name,
      action: "create",
      byEmail: op.email,
      summary: `ออก api key ใหม่ (scope: ${scopes.join(", ")})`,
    });
    revalidatePath("/settings/api-keys");
    return { ok: true, id: row.id, rawKey };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** เพิกถอน api key — ห้ามลบแถวทิ้ง (เก็บไว้เป็นประวัติว่าเคยมี key นี้อยู่จริง) */
export async function revokeExternalApiKey(id: number): Promise<ActionResult> {
  try {
    const op = await requireAdmin();
    const row = await prisma.externalApiKey.update({
      where: { id },
      data: { isActive: false, revokedAt: new Date() },
    });
    await logAudit({
      entity: "external_api_key",
      entityId: row.id,
      entityRef: row.name,
      action: "update",
      byEmail: op.email,
      summary: "เพิกถอน api key",
    });
    revalidatePath("/settings/api-keys");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
