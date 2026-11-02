import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getOperator } from "@/lib/actions/_session";
import { IDLE_COOKIE, REMEMBER_COOKIE } from "@/lib/idle-cookie";

/**
 * ปลายทางของด่านกลางใน (main)/layout.tsx — session Supabase ยังใช้ได้ แต่ไม่มี AppUser หรือถูกปิดใช้งาน
 * ออกจากระบบให้ แล้วส่งไป /login?inactive=1 (layout ตั้ง cookie ไม่ได้ จึงต้องมี route นี้)
 * ออกจากระบบเฉพาะบัญชีที่ไม่ active จริงเท่านั้น — ลิงก์นี้ถูกเปิดจากเว็บอื่น (GET) ก็ทำให้คนที่ใช้งานปกติหลุดไม่ได้
 */
export async function GET(request: NextRequest) {
  const op = await getOperator();
  if (op.email && op.isActive) return NextResponse.redirect(new URL("/dashboard", request.url));
  if (op.email) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  const res = NextResponse.redirect(new URL("/login?inactive=1", request.url));
  res.cookies.set(IDLE_COOKIE, "", { path: "/", maxAge: 0 });
  res.cookies.set(REMEMBER_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}
