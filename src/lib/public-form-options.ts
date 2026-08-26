/**
 * ป้าย/ค่าคงที่ที่ใช้ร่วมกันในฟอร์มสาธารณะ (report-issue / procurement-request / loan-request)
 * เดิมแต่ละหน้าประกอบสตริงเอง ทำให้ dropdown แผนกหน้าตาไม่ตรงกัน (คนละข้อความช่องว่าง, บางหน้า
 * ไม่มีรหัสนำหน้า) — รวมไว้ที่เดียวกันหลุด sync กันอีก (ตรวจพบจากที่ผู้ใช้แจ้ง 2569-08-20)
 */

export type DepartmentOption = { id: number; code: string; name: string };
export type EmployeeOption = { id: number; fullName: string; department: string | null };

/** คำนำหน้าชื่อของฟอร์มขอสิทธิ์ระบบ — เดิมประกาศซ้ำในทั้งฟอร์มสาธารณะและหน้าแก้ไขของแอดมิน
 *  (แก้ชื่อ-นามสกุลหลังยื่นคำขอ) ย้ายมาไว้ที่เดียวกันกันหลุด sync */
export const TITLE_PREFIXES = ["นาย", "นาง", "นางสาว"] as const;

/**
 * ป้ายแผนกที่ต้องใช้ตรงกันทุก dropdown — เอาแค่ชื่อแผนก ไม่โชว์รหัสนำหน้า (ผู้ใช้แจ้ง 2569-08-26
 * ว่ารหัสแผนก เช่น "50xx —" ที่เคยโชว์นำหน้าชื่อดูรกและไม่มีความหมายกับผู้กรอกฟอร์ม)
 */
export function departmentLabel(d: DepartmentOption): string {
  return d.name;
}

/** ฟอร์มที่บังคับเลือกแผนก (report-issue, procurement-request) */
export const DEPARTMENT_PLACEHOLDER = "— เลือกแผนก —";
/** ฟอร์มที่แผนกไม่บังคับ (loan-request) — บอกให้ชัดว่าไม่เลือกก็ได้ ไม่ใช่ "— เลือกแผนก —" เฉย ๆ ที่ทำให้ดูเหมือนบังคับ */
export const DEPARTMENT_PLACEHOLDER_OPTIONAL = "— ไม่ระบุแผนก —";

/** เลือกพนักงานแล้วหา id แผนกให้อัตโนมัติ — จับคู่ด้วยชื่อแผนก (employee.department เป็นแค่ชื่อ ไม่ใช่ id)
 *  ยกมาจาก procurement-request-form.tsx ของเดิม เพื่อให้ loan-request ใช้ตรรกะเดียวกัน */
export function departmentIdForEmployee(
  emp: EmployeeOption | undefined,
  departments: readonly DepartmentOption[],
): string | null {
  if (!emp?.department) return null;
  return departments.find((d) => d.name === emp.department)?.id.toString() ?? null;
}
