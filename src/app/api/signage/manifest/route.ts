import { NextRequest, NextResponse } from "next/server";
import { buildManifest, screenFromBearer } from "@/lib/signage/signage-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** รายการสื่อของจอ — Bearer token ต่อจอ · If-None-Match → 304 */
export async function GET(request: NextRequest) {
  const screen = await screenFromBearer(request);
  if (!screen) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  const m = await buildManifest(screen.id);
  const etag = `"${m.etag}"`;
  const inm = (request.headers.get("if-none-match") ?? "").replace(/^W\//, "").trim();
  if (inm === etag || inm === m.etag) return new NextResponse(null, { status: 304, headers: { ETag: etag, "Cache-Control": "no-store" } });
  return NextResponse.json(m, { headers: { ETag: etag, "Cache-Control": "no-store" } });
}
