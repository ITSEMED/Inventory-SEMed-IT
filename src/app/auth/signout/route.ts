import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";

export async function POST(request: Request) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  // redirect to /login on the SAME origin as the request (works on localhost + any Vercel URL)
  return NextResponse.redirect(new URL("/login", request.url), { status: 303 });
}
