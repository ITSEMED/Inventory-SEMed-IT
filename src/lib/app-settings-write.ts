import { prisma } from "@/lib/prisma";

/**
 * เขียน AppSetting หลายคีย์ในธุรกรรมเดียว (ค่าว่าง = เก็บเป็น null)
 * ไฟล์ธรรมดา ไม่ใช่ "use server" โดยตั้งใจ — ไม่มีการตรวจสิทธิ์ในตัว เรียกได้เฉพาะจาก action ที่ตรวจสิทธิ์
 * และจำกัดคีย์เองแล้วเท่านั้น (ถ้าอยู่ในไฟล์ "use server" จะกลายเป็น endpoint ที่เบราว์เซอร์ยิงเขียนคีย์ใดก็ได้)
 */
export async function writeAppSettings(values: Record<string, string>): Promise<void> {
  await prisma.$transaction(
    Object.entries(values).map(([key, value]) =>
      prisma.appSetting.upsert({ where: { key }, update: { value: value.trim() || null }, create: { key, value: value.trim() || null } })
    )
  );
}

/** ช่องตัวเลขของแท็บ "ทั่วไป" ใน /settings/service-desk — ช่วงเดียวกับที่ ticket-config.ts ใช้ตอนอ่าน */
export const TICKET_NUMBER_RANGE: Record<string, { min: number; max: number; label: string }> = {
  ticket_max_files: { min: 1, max: 10, label: "จำนวนไฟล์สูงสุด" },
  ticket_retention_days: { min: 7, max: 3650, label: "จำนวนวันที่แสดงงานที่ปิดแล้ว" },
  repair_approval_threshold: { min: 0, max: 10_000_000, label: "วงเงินอนุมัติค่าซ่อม" },
};
export const TICKET_LABEL_KEY_RE = /^ticket_(prio_label_(low|medium|high)|status_label_(new|reviewing|waiting_parts|converted|closed|testing))$/;

/** ข้อความบนฟอร์มแจ้งปัญหาและหน้าติดตาม — คีย์ชุดเดียวที่ `setAppSettings` ยอมให้เขียน (หน้า /settings/ticket-form) */
export const TICKET_FORM_TEXT_KEYS = ["form_title", "form_subtitle", "form_footer", "track_title", "track_subtitle", "track_footer"] as const;
