/**
 * เลขที่เรื่อง RCA: RCA-{ปีพ.ศ.}-{ลำดับ 4 หลัก} — pure ไม่แตะ DB
 * ผู้เรียกต้องส่ง "เลขที่ทุกแถวของปีนั้น **รวมแถวที่ soft-delete**" เข้ามา (unique constraint จองเลขข้ามแถวที่ลบ
 * บทเรียนเดียวกับ email/employeeCode ใน CLAUDE.md) ห้ามใช้ count() เพราะลบแล้วเลขจะชน
 */
export function formatRcaNo(yearBE: number, seq: number): string {
  return `RCA-${yearBE}-${String(seq).padStart(4, "0")}`;
}

export function parseRcaSeq(caseNo: string, yearBE: number): number | null {
  const m = new RegExp(`^RCA-${yearBE}-(\\d{4,})$`).exec(caseNo);
  return m ? Number(m[1]) : null;
}

export function nextRcaNo(existingCaseNos: string[], yearBE: number): string {
  let max = 0;
  for (const n of existingCaseNos) {
    const seq = parseRcaSeq(n, yearBE);
    if (seq != null && seq > max) max = seq;
  }
  return formatRcaNo(yearBE, max + 1);
}

/** ปีพ.ศ. ตามเวลาไทย — Vercel รัน UTC ห้ามใช้ new Date().getFullYear() ตรง ๆ (ช่วง 00:00–07:00 ของวันที่ 1 ม.ค. ผิดปี) */
export function thaiYearBE(now: Date): number {
  const th = new Date(now.getTime() + 7 * 3600_000);
  return th.getUTCFullYear() + 543;
}
