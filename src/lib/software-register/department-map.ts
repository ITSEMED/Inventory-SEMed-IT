// src/lib/software-register/department-map.ts
// Map คอลัมน์แผนก 18 ตัวในไฟล์ FM-IT-14-0 (โปรแกรมภายใน/ภายนอก) → Department จริงในระบบ
// ยืนยันตรงกับ header แถวที่ 4 ของชีทจริง (อ่านตรงจากไฟล์ xlsx ระหว่างวางแผน — ไม่ใช่ 20 คอลัมน์ตามที่เข้าใจผิดไว้ตอนแรก)
// อิงชื่อจากหน้า /settings?tab=dept ของระบบจริง ณ 2026-08-17 (มากกว่ารายชื่อ 21 แผนกใน CLAUDE.md/seed.ts ที่ล้าสมัยแล้ว)
// AS, Hospitel ตัดออกโดยตั้งใจ — ไม่มีแผนกไหนในระบบใกล้เคียงพอที่จะ map แบบไม่เดา
// HR, MED: โผล่ในคอลัมน์ header จริงเช่นกัน แต่ไม่เคยมี mapping ที่ยืนยันจากผู้ใช้ — ตกไปอยู่ในกลุ่ม "ไม่รู้จัก" (null) เหมือนกัน ให้ import script log คำเตือนแทนที่จะเดา

export const EXCEL_DEPT_CODES = [
  "AS", "FIN", "Hospitel", "HP", "HR", "IT", "LAB", "MD", "MED", "MU",
  "Nurse", "PL", "Process", "QA", "Register", "Safety", "SALE", "Xray",
] as const;

const CODE_TO_NAME: Record<string, string> = {
  IT: "เทคโนโลยีสารสนเทศ",
  // ชื่อจริงในระบบคือ "การพยาบาล" (id 12, รหัส legacy 33xx) ไม่ใช่ "พยาบาล" เฉยๆ — แก้หลัง Task 7
  // dry-run เจอว่า Nurse map ไม่ติดเลยสักครั้ง (พบตอนเทียบกับฐานข้อมูลจริงตรงๆ)
  Nurse: "การพยาบาล",
  FIN: "บัญชี",
  PL: "แผนงาน",
  HP: "ส่งเสริมสุขภาพ",
  SALE: "การตลาด",
  QA: "ตรวจสอบและประกันคุณภาพ",
  Xray: "เอ็กซเรย์",
  Process: "ประมวลผลและวิเคราะห์ข้อมูล",
  MU: "หน่วยแพทย์",
  MD: "บริหาร",
  Register: "ทะเบียน",
  Safety: "อาชีวอนามัย",
  LAB: "วิทยาศาสตร์การแพทย์",
  // AS, Hospitel, HR, MED: ตัดออกโดยตั้งใจ — ไม่มี key ในตารางนี้ = mapExcelDeptCode คืน null เสมอ
};

export function mapExcelDeptCode(
  code: string,
  departments: { id: number; name: string }[],
): number | null {
  const name = CODE_TO_NAME[code];
  if (!name) return null;
  return departments.find((d) => d.name === name)?.id ?? null;
}
