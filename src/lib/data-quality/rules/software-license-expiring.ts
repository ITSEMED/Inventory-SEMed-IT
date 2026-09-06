import "server-only";
import { prisma } from "@/lib/prisma";
import { formatDate } from "@/lib/utils";
import type { Rule } from "../types";

const WARN_DAYS = 90; // เท่ากับเกณฑ์แจ้งเตือน warranty_end ของอุปกรณ์ (ESCALATION_DAYS สูงสุด)

/** วันคงเหลือ (นับจากเที่ยงคืนวันนี้) — ให้ตรงกับ daysTo ที่ lib/alerts.ts ใช้ */
function daysUntil(d: Date): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((d.getTime() - today.getTime()) / 86400000);
}

/**
 * Software license ที่ใกล้หมดอายุ (expiryDate เหลือ ≤90 วัน รวมที่หมดอายุไปแล้ว) — ข้าม license ที่
 * ยกเลิกใช้งานแล้ว (cancelledAt มีค่า) เพราะไม่มีความหมายที่จะเตือนต่ออายุของสิ่งที่เลิกใช้ไปแล้ว
 */
const rule: Rule = {
  id: "software-license-expiring",
  title: "Software license ใกล้หมดอายุ",
  description: `ลิขสิทธิ์ที่ยังใช้งานอยู่และวันหมดอายุ (expiryDate) เหลือไม่เกิน ${WARN_DAYS} วัน หรือหมดอายุไปแล้ว`,
  severity: "warning",
  scope: "software",
  async run() {
    const licenses = await prisma.softwareLicense.findMany({
      where: { deletedAt: null, cancelledAt: null, expiryDate: { not: null } },
      select: { id: true, softwareName: true, expiryDate: true },
      orderBy: { expiryDate: "asc" },
    });

    const issues: { label: string; detail: string; href: string }[] = [];
    for (const l of licenses) {
      if (!l.expiryDate) continue;
      const remaining = daysUntil(l.expiryDate);
      if (remaining <= WARN_DAYS) {
        issues.push({
          label: l.softwareName ?? `License #${l.id}`,
          detail: remaining < 0
            ? `หมดอายุไปแล้ว ${Math.abs(remaining)} วัน (${formatDate(l.expiryDate)})`
            : `เหลืออีก ${remaining} วันจะหมดอายุ (${formatDate(l.expiryDate)})`,
          href: `/software/${l.id}`,
        });
      }
    }
    return issues;
  },
};
export default rule;
