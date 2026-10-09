"use server";

import { prisma } from "@/lib/prisma";
import { requireAdmin, requireAuth } from "./_session";
import { logAudit } from "./audit";
import { getOrCreateNotifyState } from "@/lib/notify-preference";
import { BELL_SCOPE_KEYS, bellScopeLabel, resolveBellScope, toStoredBellScope, type BellScopeKey } from "@/lib/notify-scope";

export type NotifyScopeRow = {
  email: string;
  /** ชื่อ นามสกุล (ไม่มี = อีเมล) */
  name: string;
  jobTitle: string | null;
  /** ผู้ดูแลระบบเห็นทุกกลุ่มเสมอ แก้ไม่ได้ */
  isAdmin: boolean;
  scope: BellScopeKey[];
};

const ordered = (s: Set<BellScopeKey>) => BELL_SCOPE_KEYS.filter((k) => s.has(k));

/** ตารางของหน้า /settings/notify-scope — ผู้ใช้ที่เปิดใช้งานอยู่ทุกคน กับกลุ่มงานที่มีผลจริงของแต่ละคน */
export async function getNotifyScopeMatrix(): Promise<NotifyScopeRow[]> {
  await requireAdmin();
  const [users, states] = await Promise.all([
    prisma.appUser.findMany({
      where: { isActive: true },
      orderBy: { id: "asc" },
      select: {
        email: true, fullName: true, firstName: true, lastName: true, jobTitle: true,
        roleAssignments: { select: { role: { select: { isSystemAdmin: true } } } },
      },
    }),
    prisma.notifyState.findMany({ select: { userEmail: true, bellScope: true, bellScoped: true } }),
  ]);
  const byEmail = new Map(states.map((s) => [s.userEmail.toLowerCase(), s]));
  const rows = users.map((u) => {
    const st = byEmail.get(u.email.toLowerCase());
    const isAdmin = u.roleAssignments.some((a) => a.role.isSystemAdmin);
    return {
      email: u.email,
      name: [u.firstName, u.lastName].filter(Boolean).join(" ").trim() || u.fullName?.trim() || u.email,
      jobTitle: u.jobTitle,
      isAdmin,
      scope: ordered(resolveBellScope({ isSystemAdmin: isAdmin, scoped: st?.bellScoped ?? false, keys: st?.bellScope ?? [] })),
    };
  });
  // ผู้ดูแลระบบขึ้นก่อน (คอลัมน์ที่แก้ไม่ได้อยู่ด้วยกัน)
  return [...rows.filter((r) => r.isAdmin), ...rows.filter((r) => !r.isAdmin)];
}

/** บันทึกกลุ่มงานของหลายคนพร้อมกัน — เขียนเฉพาะคนที่เปลี่ยนจริง · ผู้ดูแลระบบถูกข้าม (เห็นทุกกลุ่มเสมอ) */
export async function saveNotifyScopes(input: { email: string; scope: string[] }[]): Promise<{ changed: number }> {
  const op = await requireAdmin();
  const current = await getNotifyScopeMatrix();
  let changed = 0;
  for (const row of input) {
    const cur = current.find((c) => c.email.toLowerCase() === String(row.email).toLowerCase());
    if (!cur || cur.isAdmin) continue;
    const next = toStoredBellScope(Array.isArray(row.scope) ? row.scope.map(String) : []);
    const nextKeys = ordered(resolveBellScope({ isSystemAdmin: false, scoped: next.bellScoped, keys: next.bellScope }));
    if (nextKeys.join() === cur.scope.join()) continue;
    await prisma.notifyState.upsert({
      where: { userEmail: cur.email },
      create: { userEmail: cur.email, ...next },
      update: next,
    });
    await logAudit({
      entity: "notify_scope", entityRef: cur.email, action: "update", byEmail: op.email,
      summary: `แจ้งเตือนของ ${cur.name}: ${bellScopeLabel(cur.scope)} → ${bellScopeLabel(nextKeys)}`,
    });
    changed += 1;
  }
  return { changed };
}

/** กลุ่มงานของผู้ใช้ปัจจุบัน — การ์ดใน /profile */
export async function getMyBellScope(): Promise<{ isAdmin: boolean; scope: BellScopeKey[] }> {
  const op = await requireAuth();
  const st = await getOrCreateNotifyState(op.email!);
  return { isAdmin: op.isSystemAdmin, scope: ordered(resolveBellScope({ isSystemAdmin: op.isSystemAdmin, scoped: st.bellScoped, keys: st.bellScope })) };
}

/** เจ้าตัวปรับกลุ่มงานของตัวเอง — ผู้ดูแลระบบเห็นทุกกลุ่มเสมอ จึงไม่มีอะไรให้บันทึก */
export async function saveMyBellScope(scope: string[]): Promise<void> {
  const op = await requireAuth();
  if (op.isSystemAdmin) return;
  const st = await getOrCreateNotifyState(op.email!);
  const before = ordered(resolveBellScope({ isSystemAdmin: false, scoped: st.bellScoped, keys: st.bellScope }));
  const next = toStoredBellScope(Array.isArray(scope) ? scope.map(String) : []);
  const after = ordered(resolveBellScope({ isSystemAdmin: false, scoped: next.bellScoped, keys: next.bellScope }));
  if (before.join() === after.join()) return;
  await prisma.notifyState.update({ where: { userEmail: st.userEmail }, data: next });
  await logAudit({
    entity: "notify_scope", entityRef: op.email, action: "update", byEmail: op.email,
    summary: `แจ้งเตือนของตัวเอง: ${bellScopeLabel(before)} → ${bellScopeLabel(after)}`,
  });
}
