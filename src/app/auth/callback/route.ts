import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { safeRedirectTarget } from "@/lib/safe-redirect";

import type { EmailOtpType } from "@supabase/supabase-js";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = safeRedirectTarget(searchParams.get("next"), request.url);

  if (code || (tokenHash && type)) {
    const cookieStore = await cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll: () => cookieStore.getAll(),
          setAll: (cs: { name: string; value: string; options?: Parameters<typeof cookieStore.set>[2] }[]) =>
            cs.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            ),
        },
      }
    );
    // PKCE (?code=) หรือ recovery/OTP (?token_hash=&type=) — รองรับทั้งสองแบบ
    const { data } = code
      ? await supabase.auth.exchangeCodeForSession(code)
      : await supabase.auth.verifyOtp({ type: type!, token_hash: tokenHash! });

    // SSO (Azure) รับบัญชี Microsoft ได้ทุกบัญชีที่ Supabase ยอม — ให้เข้าได้เฉพาะคนที่มี AppUser ที่ active เท่านั้น
    // ไม่งั้นคนที่ไม่มีบัญชีในระบบได้ session ไปเปิดหน้าที่ตรวจแค่ "ล็อกอินแล้ว" ได้
    const email = data.user?.email ?? null;
    if (email) {
      const appUser = await prisma.appUser.findUnique({ where: { email }, select: { isActive: true } }).catch(() => null);
      if (!appUser?.isActive) {
        await supabase.auth.signOut();
        return NextResponse.redirect(new URL("/login?inactive=1", request.url));
      }
    }
  }

  return NextResponse.redirect(next);
}
