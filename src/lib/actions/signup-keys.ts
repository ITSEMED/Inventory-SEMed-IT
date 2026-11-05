"use server";

/**
 * จัดการ Key สมัครเป็นผู้ใช้ (หน้าต่าง "Key สมัคร" ในตั้งค่า › ผู้ใช้งาน) — แอดมินทุกคนออก/ยกเลิกได้
 * หน้าสมัครสาธารณะอยู่ที่ actions/signup-join.ts · แบบหน้าจอ docs/mockups/signup-key.html
 */
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "./_session";
import { logAudit } from "./audit";
import { generateSignupKey, hashSignupKey } from "@/lib/signup-key-server";
import { formatSignupKey, SIGNUP_KEY_DAYS, SIGNUP_KEY_DEFAULT_DAYS } from "@/lib/signup-key.pure";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export type SignupKeyRow = {
  id: number;
  prefix: string;
  note: string | null;
  createdAt: string;
  createdBy: string;
  expiresAt: string;
  usedAt: string | null;
  usedByEmail: string | null;
  revokedAt: string | null;
  revokedBy: string | null;
};

/** ชื่อที่โชว์ของผู้ออก/ผู้ยกเลิก (ชื่อจริงถ้ามี ไม่งั้นอีเมล) */
async function nameMap(emails: string[]): Promise<Map<string, string>> {
  const uniq = [...new Set(emails.filter(Boolean).map((e) => e.toLowerCase()))];
  if (!uniq.length) return new Map();
  const users = await prisma.appUser.findMany({ where: { email: { in: uniq, mode: "insensitive" } }, select: { email: true, firstName: true, fullName: true } });
  return new Map(users.map((u) => [u.email.toLowerCase(), u.firstName || u.fullName || u.email]));
}

export async function listSignupKeys(): Promise<Result<{ keys: SignupKeyRow[] }>> {
  try {
    await requireAdmin();
    const rows = await prisma.signupKey.findMany({ orderBy: { createdAt: "desc" }, take: 30 });
    const names = await nameMap(rows.flatMap((r) => [r.createdByEmail, r.revokedByEmail ?? ""]));
    const nm = (e: string | null) => (e ? names.get(e.toLowerCase()) ?? e : null);
    return {
      ok: true,
      keys: rows.map((r) => ({
        id: r.id, prefix: r.keyPrefix, note: r.note,
        createdAt: r.createdAt.toISOString(), createdBy: nm(r.createdByEmail) ?? r.createdByEmail,
        expiresAt: r.expiresAt.toISOString(),
        usedAt: r.usedAt?.toISOString() ?? null, usedByEmail: r.usedByEmail,
        revokedAt: r.revokedAt?.toISOString() ?? null, revokedBy: nm(r.revokedByEmail),
      })),
    };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** ออก key ใหม่ — คืน key เต็มครั้งเดียว (DB เก็บแค่ sha256) */
export async function issueSignupKey(input: { note?: string; days?: number }): Promise<Result<{ key: string; expiresAt: string }>> {
  try {
    const op = await requireAdmin();
    const days = (SIGNUP_KEY_DAYS as readonly number[]).includes(input.days ?? 0) ? input.days! : SIGNUP_KEY_DEFAULT_DAYS;
    const note = input.note?.trim().slice(0, 120) || null;
    const raw = generateSignupKey();
    const expiresAt = new Date(Date.now() + days * 86_400_000);
    const row = await prisma.signupKey.create({
      data: { keyHash: hashSignupKey(raw), keyPrefix: raw.slice(0, 4), note, expiresAt, createdByEmail: op.email ?? "unknown" },
    });
    await logAudit({ entity: "signup_key", entityId: row.id, entityRef: raw.slice(0, 4), action: "create", byEmail: op.email, summary: `ออก key สมัครผู้ใช้ อายุ ${days} วัน${note ? ` · ${note}` : ""}` });
    revalidatePath("/settings");
    return { ok: true, key: formatSignupKey(raw), expiresAt: expiresAt.toISOString() };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function revokeSignupKey(id: number): Promise<Result> {
  try {
    const op = await requireAdmin();
    const r = await prisma.signupKey.updateMany({ where: { id, usedAt: null, revokedAt: null }, data: { revokedAt: new Date(), revokedByEmail: op.email } });
    if (r.count === 0) return { ok: false, error: "key นี้ถูกใช้หรือยกเลิกไปแล้ว" };
    const row = await prisma.signupKey.findUnique({ where: { id }, select: { keyPrefix: true } });
    await logAudit({ entity: "signup_key", entityId: id, entityRef: row?.keyPrefix ?? null, action: "update", byEmail: op.email, summary: "ยกเลิก key สมัครผู้ใช้" });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
