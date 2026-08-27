/** asset_id = SSCCNNNN: ตัวเลขล้วน อย่างน้อย 6 หลัก (site 2 + category 2 + sequence ≥2… ใช้ ≥6 รวม) */
export function isValidAssetId(id: string): boolean {
  return /^\d{6,}$/.test(id);
}

/** คืนคำอธิบายปัญหาวันที่ที่ "เป็นไปไม่ได้" (ว่าง = ไม่มีปัญหา). ถ้า dateAdded เป็น null จะตรวจไม่ได้ */
export function dateProblems(a: {
  dateAdded: Date | null;
  warrantyEnd: Date | null;
  assignedDate: Date | null;
}): string[] {
  const out: string[] = [];
  if (!a.dateAdded) return out;
  const added = a.dateAdded.getTime();
  if (a.warrantyEnd && a.warrantyEnd.getTime() < added) {
    out.push("วันหมดประกันอยู่ก่อนวันรับเข้า");
  }
  if (a.assignedDate && a.assignedDate.getTime() < added) {
    out.push("วันจ่าย/มอบอุปกรณ์อยู่ก่อนวันรับเข้า");
  }
  return out;
}

export const normSerial = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

/** จับ serial ที่ซ้ำข้าม asset (ไม่นับ null/ว่าง; ไม่สนตัวพิมพ์/ช่องว่างหัวท้าย) */
export function findDuplicateSerials(
  rows: { assetId: string; serialNo: string | null }[]
): { assetId: string; serialNo: string; others: string[] }[] {
  const groups = new Map<string, { assetId: string; serialNo: string }[]>();
  for (const r of rows) {
    const key = normSerial(r.serialNo);
    if (!key) continue;
    const arr = groups.get(key) ?? [];
    arr.push({ assetId: r.assetId, serialNo: (r.serialNo ?? "").trim() });
    groups.set(key, arr);
  }
  const out: { assetId: string; serialNo: string; others: string[] }[] = [];
  for (const arr of groups.values()) {
    if (arr.length < 2) continue;
    for (const item of arr) {
      out.push({
        assetId: item.assetId,
        serialNo: item.serialNo,
        others: arr.filter((x) => x.assetId !== item.assetId).map((x) => x.assetId),
      });
    }
  }
  return out;
}
