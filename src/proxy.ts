import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { IDLE_COOKIE, IDLE_COOKIE_OPTIONS, LEGACY_IDLE_COOKIE, REMEMBERED_HEADER, REMEMBERED_IDLE_COOKIE_OPTIONS, REMEMBER_COOKIE, decideIdle, idleCheckEnabled, isRemembered, loginTimeMs, makeIdleCookie, readIdleCookie, sessionIdFromClaims } from "@/lib/idle-cookie";
import { REMEMBER_TIMEOUT_MS } from "@/lib/session-config";
import { USER_EMAIL_HEADER, USER_EMAIL_SIG_HEADER, signUserEmail } from "@/lib/identity-header";

// throttle เดียวกับฝั่ง client (idle-logout.tsx: COOKIE_THROTTLE) — เดิมฝั่งนี้เขียน Set-Cookie
// ใหม่ทุก request ไม่มีการหน่วงเลย (ต่างจาก client ที่หน่วงไว้แล้ว) ทำให้ response ของทุก request
// (รวม RSC prefetch/server action) มี Set-Cookie เปลี่ยนค่าทุกครั้ง ต้องสงสัยว่าเป็นสาเหตุที่ทำให้
// router ของ Next.js เข้าใจผิดว่า response ไม่ cache-able แล้ววน prefetch/refresh ซ้ำไม่หยุด
// (เจอจาก network log จริงบน production: เห็น full RSC page + server action POST ยิงซ้ำทุก ~2-3 วิ
// ทั่วทั้งเว็บเฉพาะตอน login แล้ว — ตรงกับเงื่อนไข authed ของบล็อกนี้พอดี)
const COOKIE_WRITE_THROTTLE_MS = 20 * 1000;

type CookieToSet = { name: string; value: string; options?: CookieOptions };

export async function proxy(request: NextRequest) {
  // กัน client ปลอม header — ลบทิ้งก่อน แล้วค่อยเซ็ตจาก user ที่ตรวจแล้ว (พร้อมลายเซ็น — ดู identity-header.ts)
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete(USER_EMAIL_HEADER);
  requestHeaders.delete(USER_EMAIL_SIG_HEADER);
  requestHeaders.delete(REMEMBERED_HEADER);

  // เก็บ cookie ที่ Supabase สั่ง refresh ไว้ แล้วค่อยแปะให้ response สุดท้ายทีเดียว
  const pendingCookies: CookieToSet[] = [];

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return request.cookies.getAll(); },
        setAll(cookiesToSet: CookieToSet[]) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          pendingCookies.push(...cookiesToSet);
        },
      },
    }
  );

  // ตรวจ JWT ในเครื่อง (getClaims) แทน getUser() ที่ยิงเน็ตไป Auth server ทุก request/prefetch
  // — validates เสมอ (ปลอดภัยเท่าเดิม) และ verify แบบ local ถ้าโปรเจกต์เปิด asymmetric signing keys
  //   ไม่งั้น fallback เป็น network เอง; การ refresh token ยังทำผ่าน cookie adapter ของ @supabase/ssr ตามเดิม
  const { data: claimsData } = await supabase.auth.getClaims();
  const email = (claimsData?.claims?.email as string | undefined) ?? null;
  const authed = !!claimsData?.claims;

  // ส่ง email ที่ตรวจแล้วผ่าน header → หน้าเพจ/action ไม่ต้องตรวจซ้ำ (ลดยิงเน็ต 1 รอบ/คลิก)
  if (email) {
    const sig = await signUserEmail(email);
    if (sig) {
      requestHeaders.set(USER_EMAIL_HEADER, email);
      requestHeaders.set(USER_EMAIL_SIG_HEADER, sig);
    }
  }

  const applyCookies = (res: NextResponse) => {
    pendingCookies.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
    return res;
  };

  // Public routes — no login required (landing portal + public repair-request intake form + tracking + health check + Vercel Cron)
  const isPublicRoute =
    request.nextUrl.pathname === "/" || // landing portal (เลือกระบบ) — ใช้ === กันไป match ทุก route
    // พอร์ทัลพนักงาน (QR) — ทางเข้าหลักที่แปะ QR ไว้ ใช้ === เหมือน "/" เพราะไม่มี subroute
    // ช่องค้นหารหัส (CombinedTrackLookup) เรียก server action ที่ POST กลับมา path เดิม จึงผ่าน gate นี้ด้วยบรรทัดเดียว
    request.nextUrl.pathname === "/service" ||
    request.nextUrl.pathname.startsWith("/report-issue") ||
    request.nextUrl.pathname.startsWith("/api/report-issue") ||
    // ฟอร์มขอเบิกสาธารณะ — ห้ามใช้ startsWith("/procurement") เด็ดขาด จะดึงหน้าเจ้าหน้าที่ /procurement/* เป็นสาธารณะไปด้วย
    // api มีแค่ route เดียว (ไม่มี /upload แบบ report-issue) จึงใช้ === เช่นกัน
    request.nextUrl.pathname === "/procurement-request" ||
    request.nextUrl.pathname === "/api/procurement-request" ||
    // ฟอร์มขอสิทธิ์ใช้งานระบบสาธารณะ — ห้ามใช้ startsWith("/access-request") เด็ดขาด จะดึงหน้า
    // เจ้าหน้าที่ /access-requests/* (พหูพจน์ ต่างกันตัวเดียว) เป็นสาธารณะไปด้วย
    request.nextUrl.pathname === "/access-request" ||
    request.nextUrl.pathname === "/api/access-request" ||
    // webhook จาก LINE Messaging API — ยืนยันตัวตนด้วย X-Line-Signature เอง ไม่ใช่ session cookie
    // (ดู src/app/api/line-webhook/route.ts) เส้นทางเดียว ไม่มี subroute จึงใช้ === เหมือนกัน
    request.nextUrl.pathname === "/api/line-webhook" ||
    // /track-access/[token] เข้าไปแล้วโดย startsWith("/track") ด้านล่างอยู่แล้ว (ไม่ต้องเพิ่มแยก)
    request.nextUrl.pathname.startsWith("/track") ||
    // ลิงก์อนุมัติเฉพาะกิจ (หัวหน้า/กรรมการผู้จัดการที่ไม่มีบัญชี) — โทเคนจาก generateAccessApprovalToken()
    // เป็น base64url ไม่ใช่ Crockford base32 แบบ kb/pm จึงใช้ charset กว้างกว่า แต่ยังปักหัวท้าย+จำกัด
    // ความยาวขั้นต่ำเพื่อไม่ให้จับ path อื่นที่ขึ้นต้น /approve-access โดยไม่ตั้งใจ
    /^\/approve-access\/[A-Za-z0-9_-]{20,}$/.test(request.nextUrl.pathname) ||
    // ลิงก์อนุมัติใบขอเปลี่ยนแปลงระบบ (เจ้าของระบบ/ผู้อำนวยการที่ไม่มีบัญชี) — โทเคนชนิดเดียวกับข้างบน
    /^\/approve-change\/[A-Za-z0-9_-]{20,}$/.test(request.nextUrl.pathname) ||
    request.nextUrl.pathname.startsWith("/api/track") ||
    // คลังความรู้ (KEDB) — เข้าถึงผ่าน QR code ไม่ต้องล็อกอิน แต่จำกัดเฉพาะ path สาธารณะจริงๆ เท่านั้น
    // (/kb/{token} 1 segment และ /kb/category/{code}) — ห้ามใช้ startsWith("/kb/") เฉยๆ เพราะจะดึงหน้าเจ้าหน้าที่
    // ที่อยู่ใต้ /kb/ ด้วยกัน (เช่น /kb/article/[id]) ให้กลายเป็นสาธารณะไปด้วยโดยไม่ตั้งใจ
    // เดิมใช้ [^/]+ (จับทุก path 1 segment) ซึ่งจับ /kb/new กับ /kb/grill-with-docs (หน้าเจ้าหน้าที่ล้วนๆ)
    // ไปด้วยโดยไม่ตั้งใจ — publicToken สร้างจาก generateTrackToken() ตัวเดียวกับ /pm/{token} ด้านล่าง
    // จึงใช้ charset+length เดียวกันเป๊ะ (ไม่ใช่ [^/]+ กว้างๆ) กันคำนี้ซ้ำรอยเดิม
    request.nextUrl.pathname.startsWith("/kb/category/") ||
    /^\/kb\/[0-9A-HJKMNP-TV-Z]{8}$/.test(request.nextUrl.pathname) ||
    // สติ๊กเกอร์ QR ประวัติ PM — เข้าถึงผ่าน QR ไม่ต้องล็อกอิน
    // ใช้ charset+length ของ generateTrackToken() เป๊ะ (ไม่ใช่ [^/]+ แบบ kb) เพราะ /pm/labels
    // เป็น 1 segment เหมือนกัน ถ้าจับหลวมจะทำให้หน้าพิมพ์สติ๊กเกอร์ (ต้องล็อกอิน) กลายเป็นสาธารณะไปด้วย
    /^\/pm\/[0-9A-HJKMNP-TV-Z]{8}$/.test(request.nextUrl.pathname) ||
    request.nextUrl.pathname.startsWith("/loan-request") ||
    request.nextUrl.pathname.startsWith("/api/loan-request") ||
    // ฟอร์มขอสิทธิ์งานกราฟิกสาธารณะ (เฟส 3) — เดิมลืมเพิ่มเข้า allowlist นี้เลย ทำให้หน้า/api ทั้งชุด
    // redirect ไป /login เสมอ ไม่มีทางส่งคำร้องได้จริงจากภายนอก (พบระหว่างทดสอบเบราว์เซอร์จริงครั้งแรก
    // 2569-09-04 — ก่อนหน้านี้ทดสอบผ่านแค่เรียก action ตรง ๆ ไม่เคยเปิดหน้าเว็บแบบไม่ล็อกอิน)
    request.nextUrl.pathname.startsWith("/design-request") ||
    request.nextUrl.pathname.startsWith("/api/design-request") ||
    // ฟอร์มสาธารณะคลังไอเดียปรับปรุงพัฒนาระบบ (T-J/#39) — เรียนจากบั๊กเดียวกับ /design-request ข้างบน
    // เพิ่ม allowlist ตั้งแต่ตอนสร้างฟอร์ม ไม่รอให้เจอ redirect วนไป /login ตอนทดสอบจริง
    request.nextUrl.pathname.startsWith("/improvement-ideas") ||
    request.nextUrl.pathname.startsWith("/api/improvement-ideas") ||

    // ค่าการปรับเส้นลายเซ็น — กล่องเซ็นของฟอร์มสาธารณะ (ยืม/ขอสิทธิ์) ต้องอ่านได้โดยไม่มี session · อ่านอย่างเดียว ค่าไม่ลับ
    request.nextUrl.pathname === "/api/signature-style" ||
    request.nextUrl.pathname.startsWith("/api/health") ||
    request.nextUrl.pathname.startsWith("/api/cron/") ||
    // API ให้ระบบภายนอกดึงข้อมูล (พนักงาน/แผนก/สาขา) — ยืนยันตัวตนด้วย api key ของตัวเอง
    // (verifyExternalApiKey) ไม่ใช่ session cookie เรียนจากบั๊กเดียวกับ /design-request ข้างบน
    // เพิ่ม allowlist ตั้งแต่ตอนสร้าง endpoint ไม่รอให้เจอ redirect วนไป /login ตอนทดสอบจริงอีกรอบ
    request.nextUrl.pathname.startsWith("/api/external/") ||
    // Agent Computers — เครื่องพนักงานยิงเข้ามาแบบไม่มี session, gate ด้วย AGENT_REPORT_SECRET ในตัว route เอง
    request.nextUrl.pathname.startsWith("/api/agent/") ||
    // แอปควบคุมบนเครื่องแท็บเล็ต — ไม่มี session, ยืนยันด้วย device key (TABLET_AGENT_KEYS) ในตัว route · ตรง 2 เส้นเท่านั้น
    /^\/api\/tablet-agent\/(register_token|checkin)$/.test(request.nextUrl.pathname) ||
    // สถานะ NAS — ตัวส่งในวง LAN ยิงเข้ามาแบบไม่มี session, gate ด้วย token ต่อ NAS ในตัว route เอง (เส้นทางเดียว ใช้ ===)
    request.nextUrl.pathname === "/api/nas/report" ||
    // จอประชาสัมพันธ์ (Digital Signage) — ทีวีไม่มี session: หน้าเล่น /tv, ไฟล์แอป /tv.apk, API 3 เส้น
    // ยืนยันตัวด้วย Bearer token ต่อจอในตัว route เอง · ตรงตัวเท่านั้น ห้าม startsWith("/signage") (หลังบ้านต้องล็อกอิน)
    request.nextUrl.pathname === "/tv" ||
    request.nextUrl.pathname === "/tv.apk" ||
    /^\/api\/signage\/(pair|manifest|beat|plays|shot)$/.test(request.nextUrl.pathname) ||
    // ลิงก์ recovery/SSO ต้องเข้าถึงได้ตอนยังไม่ล็อกอิน (ไม่งั้น code หาย)
    request.nextUrl.pathname.startsWith("/auth/callback") ||
    // ปุ่ม "เข้าสู่ระบบด้วย Microsoft 365" ในหน้า /login — คนกดยังไม่ได้ล็อกอินเสมอ (เดิมไม่อยู่ใน allowlist กดแล้วเด้งกลับ /login)
    request.nextUrl.pathname === "/auth/sso" ||
    request.nextUrl.pathname.startsWith("/reset-password") ||
    // หน้าลับสมัครเป็นผู้ใช้ด้วย Key สมัคร (actions/signup-join.ts) — ตรงตัวเท่านั้น server action POST กลับ path เดิม
    request.nextUrl.pathname === "/join";

  // ถ้าไม่ได้ login และไม่ได้อยู่ที่หน้า /login หรือ public route → redirect ไป /login
  if (!authed && !request.nextUrl.pathname.startsWith("/login") && !isPublicRoute) {
    return applyCookies(NextResponse.redirect(new URL("/login", request.url)));
  }

  // ถ้า login แล้วแต่อยู่ที่ /login → redirect ไป /dashboard (คุกกี้ idle จะออกให้ที่คำขอ /dashboard ถัดไป)
  if (authed && request.nextUrl.pathname.startsWith("/login")) {
    return applyCookies(NextResponse.redirect(new URL("/dashboard", request.url)));
  }

  // ── Idle timeout ฝั่ง server (ค่าเวลา IDLE_TIMEOUT_MS · กลไกคุกกี้เซ็นลายเซ็นอยู่ที่ idle-cookie.ts) ──
  // เบราว์เซอร์แก้คุกกี้นี้เองไม่ได้ (httpOnly + HMAC ผูก session_id) — ต่อเวลาได้ด้วยคำขอที่ผ่าน proxy เท่านั้น
  if (authed && idleCheckEnabled() && !isPublicRoute && !request.nextUrl.pathname.startsWith("/login")) {
    const claims = claimsData!.claims as Record<string, unknown>;
    const sessionId = sessionIdFromClaims(claims);
    const now = Date.now();
    const cookieTs = await readIdleCookie(request.cookies.get(IDLE_COOKIE)?.value, sessionId, now);
    const remembered = await isRemembered(request.cookies.get(REMEMBER_COOKIE)?.value, sessionId);
    if (remembered) requestHeaders.set(REMEMBERED_HEADER, "1");
    const decision = decideIdle({ cookieTs, loginAt: loginTimeMs(claims), now, throttleMs: COOKIE_WRITE_THROTTLE_MS, timeoutMs: remembered ? REMEMBER_TIMEOUT_MS : undefined });
    if (decision.kind === "expired") {
      await supabase.auth.signOut();
      // คำขอเบื้องหลัง (ping / server action / RSC) redirect ไปก็ไม่มีใครเห็น — ตอบ 401 ให้ฝั่งเบราว์เซอร์จัดการเอง
      const res = request.nextUrl.pathname === "/api/session/ping"
        ? new NextResponse(null, { status: 401 })
        : NextResponse.redirect(new URL("/login?timeout=1", request.url));
      res.cookies.set(IDLE_COOKIE, "", { path: "/", maxAge: 0 });
      res.cookies.set(REMEMBER_COOKIE, "", { path: "/", maxAge: 0 });
      return applyCookies(res);
    }
    // หน่วงการเขียนใหม่ไว้ที่ COOKIE_WRITE_THROTTLE_MS — ไม่ให้ทุก RSC prefetch/server action มี Set-Cookie เปลี่ยนค่า (ดูหัวไฟล์)
    if (decision.refresh) {
      const value = await makeIdleCookie(sessionId, now);
      if (value) pendingCookies.push({ name: IDLE_COOKIE, value, options: remembered ? REMEMBERED_IDLE_COOKIE_OPTIONS : IDLE_COOKIE_OPTIONS });
    }
    if (request.cookies.has(LEGACY_IDLE_COOKIE)) pendingCookies.push({ name: LEGACY_IDLE_COOKIE, value: "", options: { path: "/", maxAge: 0 } });
  }

  return applyCookies(NextResponse.next({ request: { headers: requestHeaders } }));
}

export const config = {
  // ทุก request ที่ผ่าน matcher นี้จะโดน getClaims() + ตรวจ/เขียนคุกกี้ idle (idle-cookie.ts)
  // ไฟล์สแตติกจึงต้องกันออกให้ครบ — ของเดิมกันแค่รูป ทำให้ฟอนต์ (public/fonts/Sarabun-*.ttf
  // ที่ react-pdf โหลด) วิ่งผ่าน auth check ทุกครั้งโดยไม่จำเป็น · .hdr (ท้องฟ้าโหมด Ultra) / .mjs (pdf.worker 1.2 MB) / .js (sw.js)
  // เพิ่ม 2569-10-20 · path ที่ข้าม proxy ไม่ได้รับ header ตัวตน — getOperator ตรวจลายเซ็นเอง และ (main)/layout ไม่ render ให้คนที่ไม่ล็อกอิน
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|ttf|woff|woff2|otf|mp4|pdf|txt|xml|webmanifest|glb|hdr|mjs|js)$).*)"],
};
