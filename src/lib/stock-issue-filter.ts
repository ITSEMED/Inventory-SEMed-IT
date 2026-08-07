/**
 * ตรรกะกรองธุรกรรมเบิกของสิ้นเปลืองสำหรับรายงาน /stock/report/by-department
 *
 * แยกออกมาจากหน้ารายงานเพราะเดิมฝังอยู่ใน server component จึงเทสต์ไม่ได้เลย และมีบั๊กจริง
 * ซ่อนอยู่: เงื่อนไข `issueType != "customer"` ที่ระดับ DB ตัดแถวที่เป็น null ทิ้ง
 * (นับจาก prod 2026-08-07: ธุรกรรมเบิก 5 แถว รายงานเห็น 3)
 */

/** กลุ่มของธุรกรรมที่ไม่รู้ว่าใครรับ — ต้องคลิกกรองได้เหมือนคนอื่น ไม่ใช่แถวตาย */
export const UNKNOWN_PERSON = "ไม่ระบุผู้รับ";
export const UNKNOWN_DEPT = "ไม่ระบุแผนก";

/** รูปร่างขั้นต่ำที่ต้องใช้ — แถวจาก Prisma เข้ากันได้แบบ structural ไม่ต้อง map */
export type IssueTxnLike = {
  issueType: string | null;
  recipientName: string | null;
  employee: { fullName: string; department: { name: string } | null } | null;
  department: { name: string } | null;
};

// ต้อง trim ให้ตรงกับที่ filterIssueTxns และหน้ารายงาน trim ค่าจาก searchParams
// ไม่งั้นชื่อที่บันทึกมีช่องว่างเกิน (เช่น recipientName พิมพ์เว้นวรรคท้าย) จะกรองไม่เจอเลย
export function personKey(t: IssueTxnLike): string {
  return (t.employee?.fullName ?? t.recipientName ?? UNKNOWN_PERSON).trim();
}

/** แผนกของธุรกรรม: departmentId ที่บันทึกไว้ตอนเบิกชนะ ถ้าไม่มีค่อยใช้แผนกของผู้รับ */
export function departmentKey(t: IssueTxnLike): string {
  return (t.department?.name ?? t.employee?.department?.name ?? UNKNOWN_DEPT).trim();
}

export function filterIssueTxns<T extends IssueTxnLike>(
  rows: T[],
  f: { person?: string; dept?: string }
): T[] {
  const person = f.person?.trim();
  const dept = f.dept?.trim();
  if (!person && !dept) return rows;
  return rows.filter(
    (t) => (!person || personKey(t) === person) && (!dept || departmentKey(t) === dept)
  );
}
