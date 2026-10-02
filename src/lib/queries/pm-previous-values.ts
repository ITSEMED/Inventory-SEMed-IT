import "server-only";
import { prisma } from "@/lib/prisma";

export type PreviousPmValue = { value: number; unit: string | null; date: string };

/**
 * ค่าที่วัดครั้งก่อนของเครื่องเดียวกัน — ต่อชื่อข้อ (label) จาก PM ล่าสุดที่ "ปิดแล้ว" ของเครื่องนั้น
 * ใช้โชว์ "ครั้งก่อน: 24 °C (29 ส.ค.)" ใต้ช่องตัวเลข ให้เห็นแนวโน้มก่อนจะตัดสินว่านอกเกณฑ์ (ADR 0024)
 * ไม่ผูก asset (งานพื้นที่/กำหนดเอง) = ไม่มีค่าก่อนหน้าให้เทียบ
 */
export async function getPreviousItemValues(assetId: number | null, excludeScheduleId: number): Promise<Record<string, PreviousPmValue>> {
  if (assetId == null) return {};
  const prev = await prisma.pmSchedule.findFirst({
    where: {
      assetId,
      status: "done",
      deletedAt: null,
      id: { not: excludeScheduleId },
      checklistItems: { some: { kind: "number", valueNumber: { not: null } } },
    },
    orderBy: [{ completedDate: "desc" }, { id: "desc" }],
    select: {
      completedDate: true,
      dueDate: true,
      checklistItems: { where: { kind: "number", valueNumber: { not: null } }, select: { label: true, valueNumber: true, unit: true } },
    },
  });
  if (!prev) return {};
  const date = (prev.completedDate ?? prev.dueDate).toISOString();
  const out: Record<string, PreviousPmValue> = {};
  for (const it of prev.checklistItems) {
    if (it.valueNumber != null) out[it.label] = { value: Number(it.valueNumber), unit: it.unit, date };
  }
  return out;
}
