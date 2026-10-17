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

/**
 * หมวดที่รหัสผูกกับแผนก: `DDDD` + `C` + `NNN` เช่น 16002014 = แผนก 1600 · หมวด 2 (จอภาพ) · ลำดับ 014
 * (ผู้ใช้แจ้ง 2569-10-17: เพิ่มจอให้แผนกประมวลผลแล้วระบบเสนอ 2018 แทน 16002015 — ตัวออกเลขเดิมใช้แค่เลขหมวด
 * เป็น prefix จึงต่อจากรหัสสั้น 2001–2017 ที่นำเข้ามาเมื่อ ก.ค.) ข้อมูลจริง ณ วันนั้น: รหัส 8 หลักมีเฉพาะ
 * หมวด 01 (เลขหลักที่ 5 = 1 ทั้ง 205 ชิ้น) และ 02 (= 2 ทั้ง 75 ชิ้น) หมวดอื่นใช้รูปแบบเดิมของตัวเอง
 */
export const DEPT_SCHEME_CATEGORIES = ["01", "02"] as const;

export function usesDeptAssetId(categoryCode: string): boolean {
  return (DEPT_SCHEME_CATEGORIES as readonly string[]).includes(categoryCode);
}

/**
 * 4 หลักแรกที่แผนกนี้ใช้ — เอาตัวที่พบบ่อยที่สุดจากรหัส 8 หลักของแผนก (ทุกหมวด) เพราะไม่มีตารางจับคู่
 * แผนก→เลข 4 หลักในฐานข้อมูล (Department.code เป็นค่าปนกันหลายแบบ) · ไม่เคยมีรหัส 8 หลักเลย → null
 * (เดาไม่ได้ ผู้ใช้ต้องพิมพ์เอง) · เสมอกันเลือกเลขน้อยกว่า ให้ผลคงที่
 */
export function deptAssetIdPrefix(deptAssetIds: string[]): string | null {
  const count = new Map<string, number>();
  for (const id of deptAssetIds) {
    if (!/^\d{8}$/.test(id)) continue;
    const p = id.slice(0, 4);
    count.set(p, (count.get(p) ?? 0) + 1);
  }
  let best: string | null = null;
  for (const [p, n] of count) {
    const bn = best ? count.get(best)! : 0;
    if (n > bn || (n === bn && best !== null && p < best)) best = p;
  }
  return best;
}

/** รหัสถัดไปแบบผูกแผนก — ลำดับนับรวมทุกรหัสในหมวดที่ขึ้นต้นด้วย prefix เดียวกัน (บางแผนกใช้ 4 หลักร่วมกัน) */
export function computeNextDeptAssetId(categoryCode: string, deptPrefix: string, categoryAssetIds: string[]): string {
  const prefix = `${deptPrefix}${parseInt(categoryCode, 10)}`;
  const own = categoryAssetIds.filter((id) => /^\d{8}$/.test(id) && id.startsWith(prefix));
  const next = computeNextAssetId(prefix, own);
  // ยังไม่มีรหัสของแผนกนี้ในหมวดนี้เลย → เริ่ม 001 (computeNextAssetId คืน prefix+"1" ไม่ pad)
  return own.length === 0 ? `${prefix}001` : next;
}

/** รหัสถัดไปของแถวเสริมตอนเพิ่มหลายชิ้น — บวกเลขท้ายสุดของรหัส คงความกว้างเดิม · ไม่มีเลขท้าย → "" */
export function incrementAssetId(base: string, by: number): string {
  const m = /^(.*?)(\d+)$/.exec(base.trim());
  if (!m) return "";
  return `${m[1]}${String(parseInt(m[2], 10) + by).padStart(m[2].length, "0")}`;
}
