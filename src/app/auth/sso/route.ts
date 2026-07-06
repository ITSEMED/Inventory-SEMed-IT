import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export async function GET() {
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

  const { data } = await supabase.auth.signInWithOAuth({
    provider: "azure",
    options: {
      redirectTo: process.env.NEXT_PUBLIC_SITE_URL + "/auth/callback",
    },
  });

  if (data.url) return NextResponse.redirect(data.url);

  return NextResponse.redirect(
    new URL("/login?error=sso_failed", process.env.NEXT_PUBLIC_SITE_URL!)
  );
}
