"use server";

import { prisma } from "@/lib/prisma";
import { requireAuth } from "./_session";
import { recordError } from "@/lib/error-log";

/** ต่อคนไม่เกินเท่านี้ใน 10 นาที — error boundary ที่วนพังซ้ำต้องไม่ท่วมตาราง/Discord */
const PER_USER_LIMIT = 20;

/**
 * error ที่เกิดฝั่งเบราว์เซอร์ล้วน ๆ (ไม่มี digest — error จาก server มี digest และถูก onRequestError บันทึกแล้ว)
 * เรียกจาก error boundary ของ (main) และ global-error · ต้องล็อกอิน (endpoint นี้เบราว์เซอร์เรียกตรงได้)
 */
export async function reportClientError(input: { message: string; stack?: string | null; path?: string | null }): Promise<void> {
  try {
    const op = await requireAuth();
    const since = new Date(Date.now() - 10 * 60 * 1000);
    const recent = await prisma.errorLog.count({ where: { source: "client", userEmail: op.email, createdAt: { gte: since } } });
    if (recent >= PER_USER_LIMIT) return;
    await recordError({
      source: "client",
      message: String(input.message ?? "").slice(0, 2000),
      stack: input.stack ? String(input.stack).slice(0, 8000) : null,
      path: input.path ? String(input.path).slice(0, 300) : null,
      userEmail: op.email,
    });
  } catch {
    /* ไม่มีสิทธิ์/ไม่ได้ล็อกอิน = ไม่บันทึก · ห้ามโยน error กลับไปที่ error boundary */
  }
}
