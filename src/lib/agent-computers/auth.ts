import "server-only";
import crypto from "crypto";
import type { NextRequest } from "next/server";

/** เช็ก Authorization: Bearer &lt;AGENT_REPORT_SECRET&gt; แบบ constant-time — เดิมใช้ `!==` string compare
 *  ตรงๆ เปิดช่องทาง timing attack ทางทฤษฎี effort แก้ต่ำมากเทียบกับ endpoint ที่ secret ตัวเดียว
 *  ถูกแจกจ่ายไปทุกเครื่องในองค์กร (blast radius สูงกว่า secret อื่นที่อยู่ฝั่ง server ล้วน) */
export function verifyAgentSecret(request: NextRequest): boolean {
  const secret = process.env.AGENT_REPORT_SECRET;
  if (!secret) return false; // fail-closed
  const auth = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(auth);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false; // timingSafeEqual ต้องการความยาวเท่ากัน
  return crypto.timingSafeEqual(a, b);
}

function getClientIp(request: NextRequest): string {
  const real = request.headers.get("x-real-ip");
  if (real) return real.trim();
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return "unknown";
}

// กันยิงรัว: จำกัด 30 request/5 นาที ต่อ IP — in-memory ต่ออินสแตนซ์เดียว (ไม่ครอบคลุมหลาย instance
// พร้อมกันบน serverless) แต่กันเคส secret รั่วแล้วมีคนยิงสคริปต์ลูปทดสอบ หรือ agent bug วนรายงานซ้ำได้
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;
const RATE_LIMIT_MAX = 30;
const requestLog = new Map<string, number[]>();

export function isAgentRateLimited(request: NextRequest): boolean {
  const key = getClientIp(request);
  const now = Date.now();
  const recent = (requestLog.get(key) ?? []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  recent.push(now);
  requestLog.set(key, recent);
  return recent.length > RATE_LIMIT_MAX;
}
