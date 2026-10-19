import "server-only";

import { prisma } from "@/lib/prisma";
import { postDiscord } from "@/lib/notify";

/**
 * บันทึก error ตอนรันจริงลงตาราง error_logs + แจ้ง Discord — เดิมระบบไม่มีตัวจับ error เลย (ไม่มี Sentry)
 * production พังเป็นพัก ๆ แล้วไม่มีใครรู้จนผู้ใช้มาแจ้ง (เช่น dashboard ขึ้น React #441 หลัง deploy 2569-10-18)
 *
 * ผู้เรียก: onRequestError (src/instrumentation.ts) · reportClientError (actions/client-errors.ts) · logAudit ที่เขียนไม่สำเร็จ
 * ห้าม throw ออกไปหาผู้เรียกเด็ดขาด — ตัวจับ error ที่พังเองต้องไม่ทำให้งานหลักพังตาม
 */
export type ErrorSource = "server" | "client" | "audit";

/** error ข้อความเดียวกันแจ้ง Discord ซ้ำได้ไม่เกินชั่วโมงละครั้ง (ทุกครั้งยังบันทึกลงตาราง) */
const DISCORD_DEDUPE_MS = 60 * 60 * 1000;

export async function recordError(input: {
  source: ErrorSource;
  message: string;
  digest?: string | null;
  path?: string | null;
  route?: string | null;
  stack?: string | null;
  userEmail?: string | null;
}): Promise<void> {
  try {
    const message = (input.message || "(ไม่มีข้อความ)").slice(0, 2000);
    const since = new Date(Date.now() - DISCORD_DEDUPE_MS);
    const seen = await prisma.errorLog.count({ where: { source: input.source, message, createdAt: { gte: since } } });
    await prisma.errorLog.create({
      data: {
        source: input.source,
        message,
        digest: input.digest?.slice(0, 40) ?? null,
        path: input.path?.slice(0, 300) ?? null,
        route: input.route?.slice(0, 200) ?? null,
        stack: input.stack?.slice(0, 8000) ?? null,
        userEmail: input.userEmail?.slice(0, 120) ?? null,
      },
    });
    if (seen === 0) {
      const where = [input.path, input.route && input.route !== input.path ? `(${input.route})` : null].filter(Boolean).join(" ");
      await postDiscord({
        content: `🔴 Error (${input.source})${where ? ` ที่ ${where}` : ""}\n${message.slice(0, 500)}${input.digest ? `\ndigest: ${input.digest}` : ""}\nข้อความเดียวกันจะไม่แจ้งซ้ำภายใน 1 ชั่วโมง`,
      }, "error");
    }
  } catch (e) {
    console.error("recordError failed:", (e as Error).message, "| original:", input.message);
  }
}
