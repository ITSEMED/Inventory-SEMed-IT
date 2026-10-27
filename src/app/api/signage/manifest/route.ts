import { NextRequest, NextResponse } from "next/server";
import { ManifestSigningError, buildManifest, screenFromBearer } from "@/lib/signage/signage-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** รายการสื่อของจอ — Bearer token ต่อจอ · If-None-Match → 304 */
export async function GET(request: NextRequest) {
  const screen = await screenFromBearer(request);
  if (!screen) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  let m;
  try { m = await buildManifest(screen.id); } catch (e) {
    // เซ็น URL ไม่ครบ → 503 ไม่มี ETag: จอเล่นของเดิมต่อ (ไม่ล้างแคช) แล้วลองใหม่รอบหน้า
    if (e instanceof ManifestSigningError) {
      console.error("signage manifest 503:", e.message, e.missing);
      return NextResponse.json({ error: "signing_failed" }, { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "30" } });
    }
    throw e;
  }
  const etag = `"${m.etag}"`;
  const inm = (request.headers.get("if-none-match") ?? "").replace(/^W\//, "").trim();
  if (inm === etag || inm === m.etag) return new NextResponse(null, { status: 304, headers: { ETag: etag, "Cache-Control": "no-store" } });
  return NextResponse.json(m, { headers: { ETag: etag, "Cache-Control": "no-store" } });
}
