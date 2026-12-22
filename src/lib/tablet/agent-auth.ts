import "server-only";
import crypto from "node:crypto";
import type { NextRequest } from "next/server";

/**
 * ยืนยันตัวแอปบนเครื่องแท็บเล็ต (ไม่มี user session) — device key ตัวเดียวทั้งฝูงเครื่อง ตั้งใน env
 *
 *   TABLET_AGENT_KEYS=key1,key2   (คั่นด้วย , เพื่อหมุนคีย์ได้โดยไม่ต้องหยุดเครื่อง)
 *
 * ส่งมาทาง header `x-device-key` หรือ `Authorization: Bearer <key>` · **fail-closed**: ไม่ตั้ง env = ปฏิเสธทุกคำขอ
 * (ต้องคงสัญญา request/response เดิมของแอป แต่เพิ่มการยืนยันตัว — แอปเดิมต้องแก้ให้ส่ง header นี้)
 */
function configuredKeys(): string[] {
  return (process.env.TABLET_AGENT_KEYS ?? "").split(",").map((k) => k.trim()).filter((k) => k.length >= 16);
}

function safeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function verifyTabletAgent(request: NextRequest): boolean {
  const keys = configuredKeys();
  if (keys.length === 0) return false;
  const bearer = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const presented = request.headers.get("x-device-key") ?? bearer;
  if (!presented) return false;
  // เทียบครบทุกคีย์ ไม่ short-circuit — ไม่รั่วว่าตรงคีย์ที่เท่าไร
  let ok = false;
  for (const k of keys) if (safeEqual(presented, k)) ok = true;
  return ok;
}
