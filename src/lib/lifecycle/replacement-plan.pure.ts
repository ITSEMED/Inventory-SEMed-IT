/** จัดเครื่องที่เลือกเป็นแถวงบ "เปลี่ยน{หมวด}" — 1 แถว CAPEX ต่อหมวดอุปกรณ์ (สเปก §4 sendToBudgetPlan ขั้น 4)
 *  ชื่อแถวไม่ใส่จำนวนเครื่อง เพราะส่งเพิ่มทีหลังจะบวกเข้าแถวเดิม แล้วจำนวนในชื่อจะผิดทันที */

export type MonthKey = "m01" | "m02" | "m03" | "m04" | "m05" | "m06" | "m07" | "m08" | "m09" | "m10" | "m11" | "m12";

/** 1–12 (ม.ค.–ธ.ค.) → คอลัมน์ของ BudgetLine */
export function monthKey(month: number): MonthKey {
  if (!Number.isInteger(month) || month < 1 || month > 12) throw new Error("เดือนต้องเป็น 1–12");
  return `m${String(month).padStart(2, "0")}` as MonthKey;
}

export const replacementLineName = (categoryNameTh: string) => `เปลี่ยน${categoryNameTh}`;

export function planReplacementLines(i: {
  items: { assetId: number; categoryCode: string; categoryNameTh: string; price: number }[];
  existingLines: { id: number; name: string; categoryId: number }[];
  budgetCategoryId: number;
}): { lineName: string; existingLineId: number | null; addAmount: number; assetIds: number[] }[] {
  const groups = new Map<string, { name: string; satang: number; assetIds: number[] }>();
  for (const it of i.items) {
    const g = groups.get(it.categoryCode) ?? { name: replacementLineName(it.categoryNameTh), satang: 0, assetIds: [] };
    g.satang += Math.round(it.price * 100); // รวมเป็นสตางค์ กันทศนิยมเพี้ยน
    g.assetIds.push(it.assetId);
    groups.set(it.categoryCode, g);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, g]) => ({
      lineName: g.name,
      existingLineId: i.existingLines.find((l) => l.name === g.name && l.categoryId === i.budgetCategoryId)?.id ?? null,
      addAmount: g.satang / 100,
      assetIds: g.assetIds,
    }));
}

/** เครื่องที่เลือกไว้และยังส่งได้ — ตัดเครื่องที่อยู่ในแผนของปีที่ดูอยู่แล้ว (เปลี่ยนปีหรือคนอื่นส่งไปก่อน)
 *  ไม่งั้นที่เลือกค้างอยู่ทำให้ปุ่มส่งโดนปฏิเสธซ้ำ ๆ และติ๊กออกไม่ได้เพราะช่องถูกปิด */
export function selectedSendable<T extends { id: number; inPlanYear: number | null }>(sel: ReadonlySet<number>, rows: T[]): T[] {
  return rows.filter((r) => sel.has(r.id) && r.inPlanYear == null);
}

/** ?y= ของหน้า → ปี (พ.ศ.) ที่ใช้ได้ · ไม่ระบุ/ไม่ใช่จำนวนเต็ม/ห่างจากปีนี้เกิน 10 ปี → ปีถัดไป (กัน Prisma Int filter โยน 500) */
export function resolveBudgetYear(y: string | undefined, nowYear: number): number {
  const n = Number(y);
  return Number.isInteger(n) && Math.abs(n - nowYear) <= 10 ? n : nowYear + 1;
}
