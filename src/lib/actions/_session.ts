import "server-only";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import type { UserRole } from "@prisma/client";

export type Operator = { email: string | null; role: UserRole | null; name: string | null; jobTitle: string | null; photoPath: string | null };

/** Identity + role of the person performing a mutation. */
export async function getOperator(): Promise<Operator> {
  const empty: Operator = { email: null, role: null, name: null, jobTitle: null, photoPath: null };
  try {
    // ใช้ email ที่ middleware ตรวจ+เซ็ตให้แล้ว (เร็ว ไม่ยิงเน็ต) — ถ้าไม่มีค่อย fallback ไป getUser()
    let email: string | null = null;
    try { email = (await headers()).get("x-user-email"); } catch {}
    if (!email) {
      const supabase = await createClient();
      const { data } = await supabase.auth.getUser();
      email = data.user?.email ?? null;
    }
    if (!email) return empty;
    const appUser = await prisma.appUser.findUnique({
      where: { email },
      select: { role: true, isActive: true, fullName: true, firstName: true, lastName: true, jobTitle: true, photoPath: true },
    });
    const name = [appUser?.firstName, appUser?.lastName].filter(Boolean).join(" ").trim() || appUser?.fullName || null;
    return { email, role: appUser?.isActive ? appUser.role : null, name, jobTitle: appUser?.jobTitle ?? null, photoPath: appUser?.photoPath ?? null };
  } catch {
    return empty;
  }
}

class ForbiddenError extends Error {
  constructor() { super("คุณไม่มีสิทธิ์ทำรายการนี้"); this.name = "ForbiddenError"; }
}

/** Throws if the operator is not staff or admin. Returns the operator. */
export async function requireStaff(): Promise<Operator> {
  const op = await getOperator();
  // Default-allow if RBAC not set up yet (no app_users beyond bootstrap) → treat unknown as staff
  if (op.role === "viewer") throw new ForbiddenError();
  return op;
}

export async function requireAdmin(): Promise<Operator> {
  const op = await getOperator();
  if (op.role !== "admin") throw new ForbiddenError();
  return op;
}
