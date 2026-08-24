"use server";

import { prisma } from "@/lib/prisma";
import { decrypt } from "@/lib/crypto";
import { requireCap } from "./_session";
import { logAudit } from "./audit";

type SecretField =
  | "osProductKey"
  | "msProductKey"
  | "anyDeskPass"
  | "ubuntuPass"
  | "omId"
  | "omPass";

const ALLOWED: SecretField[] = [
  "osProductKey", "msProductKey", "anyDeskPass", "ubuntuPass", "omId", "omPass",
];

/**
 * Decrypt and return a single sensitive computer-spec field on demand.
 * Requires an authenticated operator; logs the reveal to the console (audit).
 */
export async function revealSecret(input: {
  assetId: number;
  field: SecretField;
}): Promise<{ ok: boolean; value?: string | null; error?: string }> {
  try {
    if (!ALLOWED.includes(input.field)) {
      return { ok: false, error: "ฟิลด์ไม่ถูกต้อง" };
    }
    const { email } = await requireCap("secret:reveal");

    const spec = await prisma.assetComputerSpec.findUnique({
      where: { assetId: input.assetId },
      select: { [input.field]: true } as Record<SecretField, true>,
    });
    if (!spec) return { ok: false, error: "ไม่พบข้อมูล" };

    const raw = (spec as Record<string, string | null>)[input.field];
    // Audit trail (durable) — บันทึกการเปิดดูความลับลง audit log
    await logAudit({ entity: "asset", entityId: input.assetId, action: "view", summary: `เปิดดูความลับ: ${input.field}`, byEmail: email });
    return { ok: true, value: decrypt(raw) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** เผยรหัสล็อกอินอุปกรณ์เครือข่าย (คลินิก/router/AP) จาก AssetNetworkDetail */
export async function revealNetworkLogin(input: {
  assetId: number;
}): Promise<{ ok: boolean; value?: string | null; error?: string }> {
  try {
    const { email } = await requireCap("secret:reveal");
    const net = await prisma.assetNetworkDetail.findUnique({
      where: { assetId: input.assetId },
      select: { loginPassEnc: true },
    });
    if (!net) return { ok: false, error: "ไม่พบข้อมูล" };
    await logAudit({ entity: "asset", entityId: input.assetId, action: "view", summary: "เปิดดูรหัสล็อกอินอุปกรณ์เครือข่าย", byEmail: email });
    return { ok: true, value: decrypt(net.loginPassEnc) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** เผยรหัส Hikconnect (กล้องวงจรปิด/อุปกรณ์สื่อสาร) จาก AssetNetworkDetail — กรอกได้มาก่อนแล้วแต่ไม่เคยมีที่ดู */
export async function revealHikconnectPass(input: {
  assetId: number;
}): Promise<{ ok: boolean; value?: string | null; error?: string }> {
  try {
    const { email } = await requireCap("secret:reveal");
    const net = await prisma.assetNetworkDetail.findUnique({
      where: { assetId: input.assetId },
      select: { hikconnectPassEnc: true },
    });
    if (!net) return { ok: false, error: "ไม่พบข้อมูล" };
    await logAudit({ entity: "asset", entityId: input.assetId, action: "view", summary: "เปิดดูรหัส Hikconnect", byEmail: email });
    return { ok: true, value: decrypt(net.hikconnectPassEnc) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
