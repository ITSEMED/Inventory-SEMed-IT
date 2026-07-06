import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

type CookieToSet = { name: string; value: string; options?: CookieOptions };

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return request.cookies.getAll(); },
        setAll(cookiesToSet: CookieToSet[]) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const { data: { user } } = await supabase.auth.getUser();

  // Public routes — no login required (public repair-request intake form + tracking + Vercel Cron)
  const isPublicRoute =
    request.nextUrl.pathname.startsWith("/report-issue") ||
    request.nextUrl.pathname.startsWith("/api/report-issue") ||
    request.nextUrl.pathname.startsWith("/track") ||
    request.nextUrl.pathname.startsWith("/api/track") ||
    request.nextUrl.pathname.startsWith("/api/cron/");

  // ถ้าไม่ได้ login และไม่ได้อยู่ที่หน้า /login หรือ public route → redirect ไป /login
  if (!user && !request.nextUrl.pathname.startsWith("/login") && !isPublicRoute) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  // ถ้า login แล้วแต่อยู่ที่ /login → redirect ไป /dashboard
  if (user && request.nextUrl.pathname.startsWith("/login")) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  return supabaseResponse;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
