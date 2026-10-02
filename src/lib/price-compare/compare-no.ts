/**
 * เลขที่ใบเปรียบเทียบราคา: QC-{ปีพ.ศ.}-{ลำดับ 4 หลัก} — pure ไม่แตะ DB (แบบเดียวกับ src/lib/rca/rca-no.ts)
 * ผู้เรียกต้องส่ง "เลขที่ทุกแถวของปีนั้น **รวมแถวที่ soft-delete**" เข้ามา — unique constraint จองเลขข้ามแถวที่ลบ
 * และใบที่พิมพ์/เซ็นไปแล้วต้องไม่ถูกออกเลขซ้ำ ห้ามใช้ count()
 */
export { thaiYearBE } from "@/lib/rca/rca-no";

export function formatCompareNo(yearBE: number, seq: number): string {
  return `QC-${yearBE}-${String(seq).padStart(4, "0")}`;
}

export function parseCompareSeq(compareNo: string, yearBE: number): number | null {
  const m = new RegExp(`^QC-${yearBE}-(\\d{4,})$`).exec(compareNo);
  return m ? Number(m[1]) : null;
}

export function nextCompareNo(existingNos: string[], yearBE: number): string {
  let max = 0;
  for (const n of existingNos) {
    const seq = parseCompareSeq(n, yearBE);
    if (seq != null && seq > max) max = seq;
  }
  return formatCompareNo(yearBE, max + 1);
}
