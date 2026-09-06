import "server-only";
import { prisma } from "@/lib/prisma";
import { OPEN_TICKET_WHERE } from "@/lib/repair-status";
import { formatDate } from "@/lib/utils";
import type { Rule } from "../types";

const FALLBACK_DAYS = 30; // ไม่มี expectedReturn — นับจาก sentDate (หรือ createdAt ถ้ายังไม่ส่งเลย)

/** วันคงเหลือ (นับจากเที่ยงคืนวันนี้) — ให้ตรงกับ daysTo ที่ lib/alerts.ts ใช้ */
function daysSince(d: Date): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.floor((today.getTime() - d.getTime()) / 86400000);
}

/**
 * ใบซ่อม (ทั้งเครื่องและเฉพาะชิ้นส่วน) ที่ยังเปิดค้างอยู่นานผิดปกติ — เกิดจากลืมติดตามร้าน/ผู้ให้บริการ
 * แล้วอุปกรณ์ค้างอยู่ที่ร้านโดยไม่มีใครรู้ตัว (คนละเรื่องกับ open-ticket-status-mismatch ซึ่งเช็คว่า
 * สถานะเครื่องตรงกับใบซ่อมไหม กฎนี้เช็คแค่ "นานเกินไปหรือยัง" อย่างเดียว)
 *
 * ลำดับการตัดสิน: มี expectedReturn (วันที่คาดว่าจะได้คืน) → ติดธงทันทีที่เลยวันนั้น (ไม่มี grace period —
 * ร้านนัดวันไว้แล้วยังไม่ผิดปกติที่จะทวงถาม) ไม่มี expectedReturn → fallback เป็นจำนวนวันคงที่นับจาก
 * sentDate (หรือ createdAt ถ้ายังไม่มี sentDate เลย เช่นใบสถานะ "open" ที่ยังไม่ได้ส่งจริง)
 */
const rule: Rule = {
  id: "repair-ticket-stalled",
  title: "ใบซ่อมเปิดค้างนานผิดปกติ",
  description: `ใบซ่อมยังไม่ปิดเกินกำหนด — เลยวันที่คาดว่าจะได้คืน (expectedReturn) หรือเปิดมาเกิน ${FALLBACK_DAYS} วันแล้วยังไม่มีกำหนดคืน`,
  severity: "warning",
  scope: "repair",
  async run() {
    const rows = await prisma.repairTicket.findMany({
      where: OPEN_TICKET_WHERE,
      select: {
        ticketNo: true,
        sentDate: true,
        expectedReturn: true,
        createdAt: true,
        asset: { select: { assetId: true, deviceName: true, brand: true } },
      },
      orderBy: { createdAt: "asc" },
    });

    const issues: { assetId?: string; label: string; detail: string; href: string }[] = [];
    for (const t of rows) {
      const label = `${t.asset.assetId} · ${t.asset.deviceName ?? t.asset.brand ?? "อุปกรณ์"}`;
      const href = `/repairs/${t.ticketNo}`;

      if (t.expectedReturn) {
        const overdueDays = daysSince(t.expectedReturn);
        if (overdueDays > 0) {
          issues.push({
            assetId: t.asset.assetId,
            label,
            detail: `ใบ ${t.ticketNo} เลยวันที่คาดว่าจะได้คืน (${formatDate(t.expectedReturn)}) มาแล้ว ${overdueDays} วัน`,
            href,
          });
        }
        continue;
      }

      const since = t.sentDate ?? t.createdAt;
      const openDays = daysSince(since);
      if (openDays >= FALLBACK_DAYS) {
        issues.push({
          assetId: t.asset.assetId,
          label,
          detail: `ใบ ${t.ticketNo} เปิดมาแล้ว ${openDays} วัน (${t.sentDate ? "ส่งซ่อม" : "เปิดใบ"} ${formatDate(since)}) ยังไม่มีกำหนดวันคืน`,
          href,
        });
      }
    }
    return issues;
  },
};
export default rule;
