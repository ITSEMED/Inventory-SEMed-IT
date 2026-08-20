/**
 * ป้าย/ค่าคงที่ที่ใช้ร่วมกันในฟอร์มสาธารณะ (report-issue / procurement-request / loan-request)
 * เดิมแต่ละหน้าประกอบสตริงเอง ทำให้ dropdown แผนกหน้าตาไม่ตรงกัน (คนละข้อความช่องว่าง, บางหน้า
 * ไม่มีรหัสนำหน้า) — รวมไว้ที่เดียวกันหลุด sync กันอีก (ตรวจพบจากที่ผู้ใช้แจ้ง 2569-08-20)
 */

export type DepartmentOption = { id: number; code: string; name: string };
export type EmployeeOption = { id: number; fullName: string; department: string | null };

/**
 * ป้ายแผนกที่ต้องใช้ตรงกันทุก dropdown — Department.code เป็น NOT NULL + unique (schema.prisma)
 *
 * ข้อมูลจริง 64 แถวปนกัน 3 รูปแบบรหัส: เลขแผนกจริง ("10xx"), เลขลำดับเก่า ("1".."23"), และรหัสสุ่มที่ระบบ
 * ปั๊มให้เองตอนสร้างแผนกโดยไม่กรอกรหัส (เช่น "Ak8bap0" — ขึ้นต้นด้วยตัวอักษรเสมอ ต่างจากรหัสจริงที่ขึ้นต้น
 * ด้วยตัวเลขเสมอ) — โชว์รหัสพวกนี้ตรง ๆ ใน dropdown แล้วดูเหมือนข้อมูลพัง (ผู้ใช้แจ้ง 2569-08-20)
 * จึงซ่อนเฉพาะรหัสที่ไม่ขึ้นต้นด้วยตัวเลข เหลือแค่ชื่อแผนกล้วน ๆ — ไม่แตะ/ลบ/รวมข้อมูลจริงในตาราง
 * Department เลย (ยังเป็นงานแยกที่ตกลงไว้แล้วว่ายังไม่ทำตอนนี้)
 */
export function departmentLabel(d: DepartmentOption): string {
  return /^\d/.test(d.code) ? `${d.code} — ${d.name}` : d.name;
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
