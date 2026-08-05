/**
 * ตัวกั้นก่อนลบอุปกรณ์จริง (hard delete) — โมดูลบริสุทธิ์ ไม่แตะ Prisma เอง เพื่อให้ทดสอบได้ตรงไปตรงมา
 *
 * "ลบ" ในที่นี้แปลว่า "คีย์ผิด/ซ้ำ — อุปกรณ์นี้ไม่เคยมีอยู่จริง" ไม่ใช่ end-of-life (นั่นคือ
 * "ปลดระวาง" ซึ่งมีอยู่แล้วและเก็บประวัติไว้ตามระบบ ISO) — ดังนั้นลบได้ก็ต่อเมื่อยังไม่มีใครแตะ
 * อุปกรณ์นี้เลยนับตั้งแต่คีย์เข้าระบบ: มี movement แค่แถวเดียวคือ "receive" ที่ createAsset สร้าง
 * ให้เองตอนคีย์ (ไม่ void ไม่มีไฟล์แนบ) และไม่มีประวัติอื่นใดผูกอยู่เลย
 */

export type AssetHistoryCounts = {
  movements: { movementType: string; voidedAt: Date | null; hasAttachments: boolean }[];
  assignedTo: number | null;
  parentAssetId: number | null;
  stockOrigin: boolean; // มีที่มาจากการแปลงจากคลัง (StockTransaction.createdAsset) หรือไม่
  inspections: number;
  repairTickets: number;
  maintenanceVisits: number;
  loans: number;
  contracts: number;
  disposals: number;
  procurementReplacements: number;
  budgetExpenses: number;
  licenseInstallations: number;
  licenseKeys: number;
  attachments: number;
  components: number;
  problemNotes: number;
  pmSchedules: number;
  upsBatteries: number;
  upsBatteryReplacements: number;
  printerTonerReplacements: number;
  placements: number;
  rackPlacements: number;
  switchPorts: number;
  connectedPorts: number;
  linkedChildren: number;
};

const RETIRE_HINT = 'ลบไม่ได้ ให้ใช้ "ปลดระวาง" แทน เพื่อรักษาหลักฐานตามระบบ ISO';

/** ฟิลด์ที่เป็นแค่ "มี/ไม่มี" (นับ > 0 = บล็อก) พร้อมข้อความอธิบายเหตุผล */
const COUNT_CHECKS: { key: keyof AssetHistoryCounts; label: string }[] = [
  { key: "inspections", label: "เคยถูกตรวจนับประจำปี (Annual Inspection)" },
  { key: "repairTickets", label: "มีประวัติส่งซ่อม" },
  { key: "maintenanceVisits", label: "มีประวัติเข้าบำรุงรักษา" },
  { key: "loans", label: "มีประวัติการยืม" },
  { key: "contracts", label: "ผูกกับสัญญาอยู่" },
  { key: "disposals", label: "มีบันทึกการปลดระวาง" },
  { key: "procurementReplacements", label: "ถูกอ้างถึงในคำขอเบิกอุปกรณ์ทดแทน" },
  { key: "budgetExpenses", label: "มีค่าใช้จ่ายผูกอยู่" },
  { key: "licenseInstallations", label: "มีการติดตั้ง License ผูกอยู่" },
  { key: "licenseKeys", label: "มี License Key ผูกอยู่" },
  { key: "attachments", label: "มีไฟล์แนบ" },
  { key: "components", label: "มีชิ้นส่วน/อะไหล่ที่บันทึกไว้" },
  { key: "problemNotes", label: "มีบันทึกปัญหา" },
  { key: "pmSchedules", label: "มีตาราง PM ผูกอยู่" },
  { key: "upsBatteries", label: "มีประวัติแบตเตอรี่ UPS" },
  { key: "upsBatteryReplacements", label: "มีประวัติเปลี่ยนแบตเตอรี่" },
  { key: "printerTonerReplacements", label: "มีประวัติเปลี่ยนหมึกพิมพ์" },
  { key: "placements", label: "ถูกปักหมุดบนแผนผังห้อง" },
  { key: "rackPlacements", label: "ติดตั้งอยู่ในแร็ค" },
  { key: "switchPorts", label: "มีพอร์ตเครือข่ายของตัวเอง" },
  { key: "connectedPorts", label: "ถูกเสียบอยู่กับพอร์ตเครือข่ายเครื่องอื่น" },
  { key: "linkedChildren", label: "มีอุปกรณ์อื่นผูกอยู่กับมัน" },
];

/** คืนเหตุผลที่ลบไม่ได้ (string) หรือ null = ลบได้ */
export function blockDeleteReason(c: AssetHistoryCounts): string | null {
  if (c.movements.length > 1) {
    return `อุปกรณ์นี้มีประวัติเคลื่อนย้ายแล้ว ${c.movements.length} รายการ — ${RETIRE_HINT}`;
  }
  if (c.movements.length === 1) {
    const m = c.movements[0];
    if (m.movementType !== "receive" || m.voidedAt != null || m.hasAttachments) {
      return `อุปกรณ์นี้มีประวัติใช้งานแล้ว — ${RETIRE_HINT}`;
    }
  }
  if (c.assignedTo != null) return `อุปกรณ์นี้ยังมีผู้ถือครองอยู่ — ${RETIRE_HINT}`;
  if (c.parentAssetId != null) return `อุปกรณ์นี้ผูกอยู่กับอุปกรณ์หลัก — ปลดการผูกก่อนแล้วค่อยลบ`;
  if (c.stockOrigin) return `อุปกรณ์นี้แปลงมาจากคลังสินค้า — ${RETIRE_HINT}`;

  for (const { key, label } of COUNT_CHECKS) {
    if ((c[key] as number) > 0) return `อุปกรณ์นี้${label} — ${RETIRE_HINT}`;
  }
  return null;
}
