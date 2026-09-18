/**
 * รายงานหมวดงบ × โครงการ (R7, wayfinder ticket #44) — pure, ไม่แตะ Prisma โดยตรง
 *
 * เคาะกับผู้ใช้แล้ว 3 อย่าง: (1) ตอบทั้งสองมุมมอง "โครงการนี้กินงบหมวดไหนบ้าง" และ "หมวดนี้ไหลไป
 * โครงการไหนบ้าง" (2) เป็น 2 ตารางแยกมุม ไม่ใช่ matrix เดียว (matrix จะโปร่งเกินไปเพราะโครงการหนึ่ง
 * มักกินงบแค่ 1-2 หมวด ไม่ใช่ทุกหมวด) (3) ต้องมี "ค่าใช้จ่ายที่ไม่ผูกโครงการ" เสมอ (Expense.projectId
 * เป็น nullable — ค่าใช้จ่ายประจำที่ไม่ใช่โครงการเป็นเรื่องปกติของงบ IT)
 *
 * รับ "แถวดิบ" (project/category/net amount ต่อใบเบิกจ่าย) มาจากผู้เรียกเสมอ — คำนวณ net ผ่าน
 * expenseNet() ที่หน้าเรียกทำไว้แล้วอยู่แล้ว ไม่ต้องคำนวณซ้ำที่นี่
 */

export type ExpenseCrossInput = {
  projectId: number | null;
  projectName: string | null;
  categoryId: number;
  categoryNameTh: string;
  net: number;
};

/** แถวเดียวของ "โครงการ → หมวด" หรือ "หมวด → โครงการ" — คีย์หลัก/รอง สลับกันตามมุมมอง */
export type CrossRow = { primaryId: number; primaryName: string; secondaryId: number; secondaryName: string; amount: number };

export type UnlinkedRow = { categoryId: number; categoryNameTh: string; amount: number };

export type ProjectExpenseCross = {
  /** "โครงการ → หมวด" — เรียงตามชื่อโครงการ แล้วยอดมาก→น้อยในแต่ละโครงการ */
  byProject: CrossRow[];
  /** "หมวด → โครงการ" — เรียงตามชื่อหมวด แล้วยอดมาก→น้อยในแต่ละหมวด (ข้อมูลชุดเดียวกับ byProject
   *  สลับ primary/secondary — คนละมุมมองจริง ไม่ใช่ก๊อปซ้ำ เพราะ "จัดกลุ่มตามอะไรก่อน" มีความหมาย
   *  ต่างกันเวลาอ่านตาราง) */
  byCategory: CrossRow[];
  /** ค่าใช้จ่ายที่ไม่ผูกโครงการเลย แยกตามหมวด — เรียงยอดมาก→น้อย (ข้อ 3 ที่ต้องมีเสมอ) */
  unlinked: UnlinkedRow[];
  totals: { linked: number; unlinked: number; grandTotal: number };
};

export function buildProjectExpenseCross(rows: ExpenseCrossInput[]): ProjectExpenseCross {
  const linkedByProjectCat = new Map<string, CrossRow>();
  const unlinkedByCat = new Map<number, UnlinkedRow>();
  let linked = 0;
  let unlinked = 0;

  for (const r of rows) {
    if (r.projectId == null || r.projectName == null) {
      unlinked += r.net;
      const cur = unlinkedByCat.get(r.categoryId);
      if (cur) cur.amount += r.net;
      else unlinkedByCat.set(r.categoryId, { categoryId: r.categoryId, categoryNameTh: r.categoryNameTh, amount: r.net });
      continue;
    }
    linked += r.net;
    const key = `${r.projectId}::${r.categoryId}`;
    const cur = linkedByProjectCat.get(key);
    if (cur) cur.amount += r.net;
    else
      linkedByProjectCat.set(key, {
        primaryId: r.projectId, primaryName: r.projectName,
        secondaryId: r.categoryId, secondaryName: r.categoryNameTh,
        amount: r.net,
      });
  }

  const linkedRows = [...linkedByProjectCat.values()].filter((r) => r.amount !== 0);

  const byProject = [...linkedRows].sort((a, b) => a.primaryName.localeCompare(b.primaryName, "th") || b.amount - a.amount);
  const byCategory = linkedRows
    .map((r) => ({ primaryId: r.secondaryId, primaryName: r.secondaryName, secondaryId: r.primaryId, secondaryName: r.primaryName, amount: r.amount }))
    .sort((a, b) => a.primaryName.localeCompare(b.primaryName, "th") || b.amount - a.amount);

  const unlinkedRows = [...unlinkedByCat.values()].filter((r) => r.amount !== 0).sort((a, b) => b.amount - a.amount);

  return {
    byProject,
    byCategory,
    unlinked: unlinkedRows,
    totals: { linked, unlinked, grandTotal: linked + unlinked },
  };
}

/** สรุปยอดรวมต่อโครงการ (ไม่แยกหมวด) เรียงมาก→น้อย — ใช้ทำกราฟ ranked แบบสั้นในโซนบัญชี/บอร์ด */
export function projectTotals(byProject: CrossRow[]): { name: string; count: number }[] {
  const totals = new Map<number, { name: string; count: number }>();
  for (const r of byProject) {
    const cur = totals.get(r.primaryId);
    if (cur) cur.count += r.amount;
    else totals.set(r.primaryId, { name: r.primaryName, count: r.amount });
  }
  return [...totals.values()].sort((a, b) => b.count - a.count);
}
