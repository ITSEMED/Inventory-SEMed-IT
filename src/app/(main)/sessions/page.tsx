export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { prisma } from "@/lib/prisma";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { requireCap } from "@/lib/actions/_session";
import { getNameMap } from "@/lib/user-names.server";
import { formatDateTime } from "@/lib/utils";
import { SessionsTable, type SessionUser } from "./sessions-table";

const DAY_MS = 24 * 60 * 60 * 1000;

/** "18 นาทีที่แล้ว" — คิดที่ server แล้วส่งเป็นข้อความ ให้ HTML ฝั่ง server กับเบราว์เซอร์ตรงกัน */
function ago(iso: string | null, now: number): string {
  if (!iso) return "ไม่เคยเข้าสู่ระบบ";
  const min = Math.floor((now - new Date(iso).getTime()) / 60000);
  if (min < 1) return "เมื่อสักครู่";
  if (min < 60) return `${min} นาทีที่แล้ว`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} ชั่วโมงที่แล้ว`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day} วันที่แล้ว`;
  if (day < 365) return `${Math.floor(day / 30)} เดือนที่แล้ว`;
  return `${Math.floor(day / 365)} ปีที่แล้ว`;
}

/**
 * จำนวนเซสชันที่ยังใช้ได้ต่อบัญชี จากตาราง auth.sessions ของ Supabase (ตัวเดียวกับที่ revokeUserSession ลบ)
 * อ่านไม่ได้ (สิทธิ์ของฐานข้อมูล) = คืน null แล้วหน้าจอแสดงแบบไม่มีจำนวน ไม่ทำให้ทั้งหน้าพัง
 */
async function liveSessionCounts(): Promise<Map<string, number> | null> {
  try {
    const rows = await prisma.$queryRaw<{ uid: string; n: number }[]>`
      SELECT user_id::text AS uid, COUNT(*)::int AS n
      FROM auth.sessions
      WHERE not_after IS NULL OR not_after > now()
      GROUP BY 1`;
    return new Map(rows.map((r) => [r.uid, r.n]));
  } catch {
    return null;
  }
}

export default async function SessionsPage() {
  // หน้านี้ดึงทุกบัญชีด้วย service role — ต้องตรวจสิทธิ์ก่อนเสมอ
  await requireCap("sessions:manage");
  const admin = createAdminClient();
  const server = await createClient();

  const [{ data: { user: currentUser } }, { data: listData }, counts] = await Promise.all([
    server.auth.getUser(),
    // ค่าเริ่มต้นของ listUsers คืนแค่ 50 บัญชีแรก
    admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    liveSessionCounts(),
  ]);
  const now = Date.now();
  const authUsers = listData?.users ?? [];
  const nameMap = await getNameMap(authUsers.map((u) => u.email));

  const users: SessionUser[] = authUsers.map((u) => {
    const last = u.last_sign_in_at ?? null;
    const provider = (u.app_metadata?.provider as string | undefined) ?? "email";
    return {
      id: u.id,
      email: u.email ?? "(ไม่มีอีเมล)",
      name: (u.email && nameMap[u.email]) || u.email || "(ไม่มีอีเมล)",
      provider: provider === "azure" || provider === "azuread" ? "Microsoft 365" : provider === "email" ? "อีเมล" : provider,
      lastText: ago(last, now),
      lastExact: last ? formatDateTime(last) : "",
      lastMs: last ? new Date(last).getTime() : 0,
      in24h: last != null && now - new Date(last).getTime() <= DAY_MS,
      never: last == null,
      sessions: counts ? counts.get(u.id) ?? 0 : null,
    };
  });
  // บัญชีที่ยังมีเซสชันขึ้นก่อน แล้วเรียงตามเข้าสู่ระบบล่าสุด
  users.sort((a, b) => (b.sessions ?? 0) - (a.sessions ?? 0) || b.lastMs - a.lastMs);

  return (
    <PageShell title="การจัดการเซสชัน" subtitle="บัญชีไหนยังเข้าระบบค้างอยู่ และตัดออกได้ทันที">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <SessionsTable users={users} currentUserId={currentUser?.id ?? ""} countsKnown={counts != null} />
        </div>
      </div>
    </PageShell>
  );
}
