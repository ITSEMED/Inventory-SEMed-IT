/** ความรุนแรงของปัญหาข้อมูล — ใช้ถ่วงน้ำหนัก Health Score */
export type Severity = "critical" | "warning" | "info";

export const SEVERITY_WEIGHT: Record<Severity, number> = { critical: 5, warning: 2, info: 1 };

/** ปัญหา 1 รายการที่กฎเจอ */
export type Issue = {
  assetId?: string;   // ถ้าเป็น record ระดับ asset
  label: string;      // ชื่อที่แสดง เช่น "11001005 · Dell OptiPlex"
  detail: string;     // อธิบายว่าอะไรผิด
  href: string;       // ลิงก์ไปหน้าแก้
};

/** กฎ 1 ข้อ — query เองแบบแคบ แล้วคืนเฉพาะ record ที่ผิด */
export type Rule = {
  id: string;
  title: string;
  description: string;
  severity: Severity;
  scope: string;
  run: () => Promise<Issue[]>;
};

/** ผลของกฎ 1 ข้อ — ok=false เมื่อกฎ throw (ไม่ล้มทั้งหน้า) */
export type RuleResult =
  | { rule: Rule; ok: true; issues: Issue[] }
  | { rule: Rule; ok: false; error: string };
