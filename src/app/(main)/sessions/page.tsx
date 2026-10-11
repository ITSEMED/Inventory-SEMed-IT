export const dynamic = "force-dynamic";

import { TopBar } from "@/components/layout/topbar";
import { BackButton } from "@/components/assets/back-button";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { requireCap } from "@/lib/actions/_session";
import { SessionsTable } from "./sessions-table";
import type { SessionUser } from "./sessions-table";

const ONLINE_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

export default async function SessionsPage() {
  // หน้านี้ดึงทุกบัญชีด้วย service role — ต้องตรวจสิทธิ์ก่อนเสมอ (เดิมไม่มี ใครล็อกอินได้ก็เปิด URL ดูอีเมลทุกบัญชีได้)
  await requireCap("sessions:manage");
  const admin = createAdminClient();
  const server = await createClient();

  // Current logged-in user (to highlight "this is you")
  const {
    data: { user: currentUser },
  } = await server.auth.getUser();

  // All users via admin API — ค่าเริ่มต้นของ listUsers คืนแค่ 50 บัญชีแรก
  const { data: listData } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const now = Date.now();

  const users: SessionUser[] = (listData?.users ?? []).map((u) => {
    const lastSignInAt = u.last_sign_in_at ?? null;
    const isOnline =
      lastSignInAt != null &&
      now - new Date(lastSignInAt).getTime() <= ONLINE_WINDOW_MS;

    return {
      id: u.id,
      email: u.email ?? "(ไม่มีอีเมล)",
      lastSignInAt,
      createdAt: u.created_at ?? null,
      provider: (u.app_metadata?.provider as string | undefined) ?? "email",
      isOnline,
    };
  });

  // Sort: online first, then most recent sign-in
  users.sort((a, b) => {
    if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
    const at = a.lastSignInAt ? new Date(a.lastSignInAt).getTime() : 0;
    const bt = b.lastSignInAt ? new Date(b.lastSignInAt).getTime() : 0;
    return bt - at;
  });

  return (
    <div className="flex flex-col">
      <TopBar
        title="การจัดการเซสชัน"
        subtitle="Session Management & Device Tracking"
      />
      <div className="px-6 pt-4"><BackButton fallback="/settings" label="กลับหน้าตั้งค่า" /></div>
      <SessionsTable users={users} currentUserId={currentUser?.id ?? ""} />
    </div>
  );
}
