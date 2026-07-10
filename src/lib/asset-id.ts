/**
 * เลข asset_id ถัดไปของหมวด — คง zero-padding ตามความกว้างของเลขลำดับเดิม
 * เช่น prefix "11", มี "11034" → suffix "034" (กว้าง 3) → คืน "11035" (ไม่ใช่ "1135")
 */
export function computeNextAssetId(prefix: string, assetIds: string[]): string {
  let maxSeq = 0;
  let width = 0;
  for (const id of assetIds) {
    if (!id.startsWith(prefix)) continue;
    const suffix = id.slice(prefix.length);
    if (!/^\d+$/.test(suffix)) continue; // เอาเฉพาะลำดับที่เป็นตัวเลขล้วน
    const n = parseInt(suffix, 10);
    if (n > maxSeq) maxSeq = n;
    if (suffix.length > width) width = suffix.length;
  }
  return `${prefix}${String(maxSeq + 1).padStart(width, "0")}`;
}
