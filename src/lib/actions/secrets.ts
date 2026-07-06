"use server";

import { prisma } from "@/lib/prisma";
import { decrypt } from "@/lib/crypto";
import { getOperator } from "./_session";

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
    const { email } = await getOperator();
    if (!email) return { ok: false, error: "ต้องเข้าสู่ระบบก่อน" };

    const spec = await prisma.assetComputerSpec.findUnique({
      where: { assetId: input.assetId },
      select: { [input.field]: true } as Record<SecretField, true>,
    });
    if (!spec) return { ok: false, error: "ไม่พบข้อมูล" };

    const raw = (spec as Record<string, string | null>)[input.field];
    // Audit trail
    console.info(`[reveal] ${email} viewed ${input.field} of asset ${input.assetId}`);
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
    const { email } = await getOperator();
    if (!email) return { ok: false, error: "ต้องเข้าสู่ระบบก่อน" };
    const net = await prisma.assetNetworkDetail.findUnique({
      where: { assetId: input.assetId },
      select: { loginPassEnc: true },
    });
    if (!net) return { ok: false, error: "ไม่พบข้อมูล" };
    console.info(`[reveal] ${email} viewed network login of asset ${input.assetId}`);
    return { ok: true, value: decrypt(net.loginPassEnc) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
