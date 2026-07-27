// Pure IT-showback aggregation math — no Prisma/IO here so it stays unit-testable
// (mirrors the shape of vendor-scorecard.ts).

export type ShowbackAssetInput = {
  departmentId: number | null;
  departmentName: string; // "ไม่ระบุแผนก" ถ้า departmentId เป็น null
  assetValue: number;     // purchasePrice ของเครื่องที่ถือครองอยู่ตอนนี้
  repairCost: number;     // ค่าซ่อม + ช่างเข้าหน้างาน (จาก getAssetRepairAggregates)
  consumableCost: number; // แบต UPS/หมึกที่ผูกกับเครื่องนี้โดยตรง (จาก getAssetRepairAggregates)
};

export type ShowbackIssueInput = {
  departmentId: number | null;
  departmentName: string;
  issuedCost: number; // quantity * unitPrice ของวัสดุสิ้นเปลืองที่เบิกให้แผนกนี้ (ไม่ผูกกับเครื่องเฉพาะ)
};

export type ShowbackDeptRow = {
  departmentId: number | null;
  departmentName: string;
  assetValue: number;
  repairCost: number;
  consumableCost: number; // = ผูกกับเครื่อง (asset-level) + เบิกตรงถึงแผนก (stock issue)
  totalCost: number;
};

/** รวมยอดต้นทุน IT ต่อแผนก — มูลค่าเครื่องที่ถือครอง + ค่าซ่อม + มูลค่าวัสดุสิ้นเปลือง (ทั้งที่ผูกเครื่องและเบิกตรง) */
export function buildShowback(assets: ShowbackAssetInput[], issues: ShowbackIssueInput[]): ShowbackDeptRow[] {
  const byDept = new Map<string, ShowbackDeptRow>();
  const keyOf = (id: number | null) => (id != null ? String(id) : "none");

  for (const a of assets) {
    const key = keyOf(a.departmentId);
    const row = byDept.get(key) ?? {
      departmentId: a.departmentId, departmentName: a.departmentName,
      assetValue: 0, repairCost: 0, consumableCost: 0, totalCost: 0,
    };
    row.assetValue += a.assetValue;
    row.repairCost += a.repairCost;
    row.consumableCost += a.consumableCost;
    byDept.set(key, row);
  }
  for (const i of issues) {
    const key = keyOf(i.departmentId);
    const row = byDept.get(key) ?? {
      departmentId: i.departmentId, departmentName: i.departmentName,
      assetValue: 0, repairCost: 0, consumableCost: 0, totalCost: 0,
    };
    row.consumableCost += i.issuedCost;
    byDept.set(key, row);
  }

  const rows = Array.from(byDept.values());
  for (const r of rows) r.totalCost = r.assetValue + r.repairCost + r.consumableCost;
  return rows.sort((a, b) => b.totalCost - a.totalCost);
}
