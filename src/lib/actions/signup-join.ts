"use server";

/**
 * สมัครเป็นผู้ใช้ด้วย Key สมัคร — หน้าสาธารณะ /join (ไม่ต้องล็อกอิน · อยู่ใน allowlist ของ proxy.ts)
 * ได้บทบาท "เจ้าหน้าที่ IT" (staff) เท่านั้น · key ใช้ได้ครั้งเดียว · ใส่ผิดเกิน FAIL_MAX ครั้งใน 15 นาทีต่อ IP = พัก
 * ด่านกันยึดบัญชี: อีเมลที่มี AppUser อยู่แล้ว (รวมที่ปิดไว้) หรือมีบัญชี Supabase อยู่แล้ว หรือพนักงานที่ผูกบัญชีอื่นแล้ว = ปฏิเสธ
 */
import { after } from "next/server";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAudit } from "./audit";
import { applyUserRoles, systemRoleId } from "@/lib/roles";
import { ensureEmployeeLink } from "@/lib/employee-link";
import { getClientIp } from "@/lib/client-ip";
import { hashSignupKey } from "@/lib/signup-key-server";
import { isCompanyEmail, normalizeSignupKey, signupKeyStatus, SIGNUP_EMAIL_DOMAIN } from "@/lib/signup-key.pure";
import { postDiscord } from "@/lib/notify";

const FAIL_WINDOW_MS = 15 * 60 * 1000;
const FAIL_MAX = 10;

export type SignupField = "key" | "firstName" | "lastName" | "email" | "password" | "confirm";
export type SignupResult =
  | { ok: true; fullName: string; email: string }
  | { ok: false; error: string; field?: SignupField };

async function recordFail(ip: string, why: string) {
  await logAudit({ entity: "signup_fail", entityRef: ip, action: "view", summary: why });
}

export async function signupWithKey(input: { key: string; firstName: string; lastName: string; email: string; password: string; confirm: string }): Promise<SignupResult> {
  try {
    const ip = getClientIp(await headers());
    const fails = await prisma.auditLog.count({ where: { entity: "signup_fail", entityRef: ip, createdAt: { gte: new Date(Date.now() - FAIL_WINDOW_MS) } } });
    if (fails >= FAIL_MAX) return { ok: false, error: "ลองผิดหลายครั้งเกินไป — รอ 15 นาทีแล้วลองใหม่" };

    // ── ตรวจช่องที่กรอก (ก่อนแตะ key เพื่อไม่ให้ key ถูกนับผิดเพราะกรอกช่องอื่นไม่ครบ) ──
    const firstName = String(input.firstName ?? "").trim().slice(0, 60);
    const lastName = String(input.lastName ?? "").trim().slice(0, 60);
    const email = String(input.email ?? "").trim().toLowerCase();
    const password = String(input.password ?? "");
    if (!firstName) return { ok: false, field: "firstName", error: "กรอกชื่อจริง" };
    if (!lastName) return { ok: false, field: "lastName", error: "กรอกนามสกุล" };
    if (!isCompanyEmail(email) || email.length > 120) return { ok: false, field: "email", error: `ใช้อีเมลบริษัท @${SIGNUP_EMAIL_DOMAIN}` };
    if (password.length < 8) return { ok: false, field: "password", error: "รหัสผ่านต้องมีอย่างน้อย 8 ตัว" };
    if (password.length > 72) return { ok: false, field: "password", error: "รหัสผ่านยาวเกิน 72 ตัว" };
    if (password !== String(input.confirm ?? "")) return { ok: false, field: "confirm", error: "รหัสผ่านทั้งสองช่องไม่ตรงกัน" };

    // ── key ──
    const norm = normalizeSignupKey(String(input.key ?? ""));
    if (!norm) { await recordFail(ip, "รูปแบบ key ไม่ถูกต้อง"); return { ok: false, field: "key", error: "key ไม่ถูกต้อง — มี 12 ตัว เช่น K7QM-4XPA-9TRC" }; }
    const row = await prisma.signupKey.findUnique({ where: { keyHash: hashSignupKey(norm) } });
    if (!row) { await recordFail(ip, "key ไม่มีในระบบ"); return { ok: false, field: "key", error: "key ไม่ถูกต้อง — ตรวจตัวอักษรอีกครั้ง หรือขอ key ใหม่จากผู้ดูแลระบบ" }; }
    const st = signupKeyStatus(row, Date.now());
    if (st !== "waiting") {
      await recordFail(ip, `key ${row.keyPrefix} สถานะ ${st}`);
      const msg = st === "used" ? "key นี้ถูกใช้ไปแล้ว" : st === "revoked" ? "key นี้ถูกยกเลิกแล้ว" : "key นี้หมดอายุแล้ว";
      return { ok: false, field: "key", error: `${msg} — ขอ key ใหม่จากผู้ดูแลระบบ` };
    }

    // ── อีเมลต้องยังไม่มีบัญชี (กันใช้ key ยึดบัญชีคนอื่น) ──
    const existing = await prisma.appUser.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } });
    if (existing) return { ok: false, field: "email", error: "อีเมลนี้มีบัญชีอยู่แล้ว — ติดต่อผู้ดูแลระบบให้เปิดใช้งานแทน" };
    const emp = await prisma.employee.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } });
    if (emp && (await prisma.appUser.count({ where: { employeeId: emp.id } })) > 0) return { ok: false, field: "email", error: "อีเมลนี้ผูกกับบัญชีอื่นแล้ว — ติดต่อผู้ดูแลระบบ" };

    // ── จอง key แบบ atomic (สองคนกดพร้อมกัน ได้คนเดียว) ──
    const claimed = await prisma.signupKey.updateMany({
      where: { id: row.id, usedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
      data: { usedAt: new Date(), usedByEmail: email },
    });
    if (claimed.count === 0) return { ok: false, field: "key", error: "key นี้ถูกใช้ไปแล้ว — ขอ key ใหม่จากผู้ดูแลระบบ" };
    const release = () => prisma.signupKey.update({ where: { id: row.id }, data: { usedAt: null, usedByEmail: null } }).catch(() => {});

    const admin = createAdminClient();
    const { data: authData, error: authErr } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (authErr || !authData.user) {
      await release();
      if (authErr && /already been registered|already exists/i.test(authErr.message)) return { ok: false, field: "email", error: "อีเมลนี้มีบัญชีเข้าสู่ระบบอยู่แล้ว — ติดต่อผู้ดูแลระบบ" };
      return { ok: false, error: `สร้างบัญชีไม่สำเร็จ: ${authErr?.message ?? "ไม่ทราบสาเหตุ"}` };
    }

    const fullName = `${firstName} ${lastName}`;
    let user;
    try {
      const staffRoleId = await systemRoleId(prisma, "staff");
      user = await prisma.$transaction(async (tx) => {
        const u = await tx.appUser.create({ data: { email, firstName, lastName, fullName } });
        await applyUserRoles(tx, u.id, [staffRoleId]);
        return u;
      });
    } catch (e) {
      // ไม่ให้เหลือบัญชี Supabase ที่ไม่มี AppUser คู่ (ล็อกอินได้แต่เข้าอะไรไม่ได้) และคืน key ให้ลองใหม่ได้
      await admin.auth.admin.deleteUser(authData.user.id).catch(() => {});
      await release();
      throw e;
    }
    await ensureEmployeeLink(user.id, { email, fullName, phone: null, jobTitle: null });

    const issuer = await prisma.appUser.findFirst({ where: { email: { equals: row.createdByEmail, mode: "insensitive" } }, select: { firstName: true, fullName: true } });
    const issuerName = issuer?.firstName || issuer?.fullName || row.createdByEmail;
    await logAudit({ entity: "user", entityId: user.id, entityRef: email, action: "create", byEmail: email, summary: `สมัครผ่าน key ${row.keyPrefix} (ออกโดย ${issuerName}) · บทบาทเจ้าหน้าที่ IT` });
    await logAudit({ entity: "signup_key", entityId: row.id, entityRef: row.keyPrefix, action: "update", byEmail: email, summary: `ใช้ key สมัครผู้ใช้ ${email}` });
    after(() => postDiscord({ content: `🔑 มีผู้ใช้ใหม่สมัครผ่าน key สมัคร: **${fullName}** (${email}) · บทบาทเจ้าหน้าที่ IT · key ${row.keyPrefix}-···· ออกโดย ${issuerName}` }).then(() => {}));
    revalidatePath("/settings");
    return { ok: true, fullName, email };
  } catch (e) {
    console.error("signupWithKey", e);
    return { ok: false, error: "สร้างบัญชีไม่สำเร็จ ลองใหม่อีกครั้ง หรือติดต่อผู้ดูแลระบบ" };
  }
}
