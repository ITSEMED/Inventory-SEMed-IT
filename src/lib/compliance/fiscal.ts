/** ช่วงวันที่ของปีงบ (พ.ศ.) — ไทยเริ่ม 1 ต.ค.; คืน [start, endExclusive) */
export function fiscalYearRange(fyBE: number): { start: Date; endExclusive: Date } {
  const greg = fyBE - 543; // ปี ค.ศ. ที่ปีงบสิ้นสุด (30 ก.ย. ปีนี้)
  return {
    start: new Date(greg - 1, 9, 1),        // 1 ต.ค. ปีก่อน
    endExclusive: new Date(greg, 9, 1),     // 1 ต.ค. ปีนี้ (ไม่รวม)
  };
}

const SENSITIVE_PREFIXES = ["เปิดดูความลับ", "เปิดดูรหัส"];

/** true ถ้า summary เป็นการเปิดข้อมูลอ่อนไหว (ตาม marker ใน secrets.ts) */
export function isSensitiveViewSummary(summary: string | null): boolean {
  if (!summary) return false;
  return SENSITIVE_PREFIXES.some((p) => summary.startsWith(p));
}

/** ชื่อข้อมูลที่เปิด — ข้อความหลัง ":" ถ้ามี ไม่งั้นคืน summary; null → "—" */
export function sensitiveFieldLabel(summary: string | null): string {
  if (!summary) return "—";
  const idx = summary.indexOf(":");
  return idx >= 0 ? summary.slice(idx + 1).trim() : summary;
}
