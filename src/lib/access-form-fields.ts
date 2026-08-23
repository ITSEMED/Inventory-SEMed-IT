import type { AccessRequest, AccessRequestStep, AccessRequestSystem, AccessSystemOption, AccessRequestAccount, Department } from "@prisma/client";
import { formatDateTime, TH_TIME_ZONE } from "@/lib/utils";

export type OverlayRequest = AccessRequest & {
  department: Pick<Department, "name"> | null;
  systems: (AccessRequestSystem & { option: AccessSystemOption })[];
  steps: AccessRequestStep[];
  accounts: AccessRequestAccount[];
};

export type AccessFormCode = "FM-IT-01" | "FM-IT-09" | "FM-IT-10";

export type FieldKeyDef = { key: string; label: string };

/**
 * ชุดช่องข้อมูลที่วางทับได้ต่อฟอร์ม — คงที่ในโค้ด (ไม่ใช่ master data ที่แอดมินเพิ่มเองได้) เพราะแต่ละ
 * ช่องผูกกับ query จริงใน resolveAccessFormFieldValue() ด้านล่าง เพิ่มช่องใหม่ต้องเพิ่มทั้งสองที่คู่กัน
 *
 * step1Block..step4Block ใช้ได้ทุกฟอร์ม (ใบขอ/แก้ไข = 4 ขั้นเต็มที่ IT→หัวหน้า→HR→MD, ใบยกเลิก = 3 ขั้น
 * หัวหน้า→HR→IT) — เกินจำนวนขั้นจริงของใบจะว่างเปล่า ไม่ error เผื่อแอดมินปรับสายอนุมัติเพิ่มขั้นทีหลัง
 */
const COMMON_STEP_FIELDS: FieldKeyDef[] = [
  { key: "step1Block", label: "ขั้นอนุมัติที่ 1 (ชื่อ/ตำแหน่ง/วันที่)" },
  { key: "step2Block", label: "ขั้นอนุมัติที่ 2 (ชื่อ/ตำแหน่ง/วันที่)" },
  { key: "step3Block", label: "ขั้นอนุมัติที่ 3 (ชื่อ/ตำแหน่ง/วันที่)" },
  { key: "step4Block", label: "ขั้นอนุมัติที่ 4 (ชื่อ/ตำแหน่ง/วันที่)" },
];

export const ACCESS_FORM_FIELDS: Record<AccessFormCode, FieldKeyDef[]> = {
  "FM-IT-01": [
    { key: "requestNo", label: "เลขที่คำขอ" },
    { key: "fullName", label: "คำนำหน้า/ชื่อ-นามสกุล" },
    { key: "jobTitle", label: "ตำแหน่ง" },
    { key: "departmentName", label: "แผนก" },
    { key: "nationalIdMasked", label: "เลขบัตรประชาชน (ปิดบัง)" },
    { key: "systemsBlock", label: "รายการระบบที่ขอ" },
    { key: "requestedUsername", label: "ชื่อผู้ใช้งานที่ขอ" },
    { key: "submittedDateTH", label: "วันที่ยื่นคำขอ" },
    ...COMMON_STEP_FIELDS,
    { key: "outcomeBlock", label: "ผลการพิจารณา (เรียน/อนุมัติ-ไม่อนุมัติ/วันที่แจ้ง)" },
    { key: "issuedAccountsBlock", label: "บัญชีที่ออกให้จริง" },
    { key: "acknowledgedBlock", label: "รับทราบ (ชื่อ/วันที่)" },
  ],
  "FM-IT-09": [
    { key: "requestNo", label: "เลขที่คำขอ" },
    { key: "fullName", label: "คำนำหน้า/ชื่อ-นามสกุล" },
    { key: "jobTitle", label: "ตำแหน่ง" },
    { key: "departmentName", label: "แผนก" },
    { key: "nationalIdMasked", label: "เลขบัตรประชาชน (ปิดบัง)" },
    { key: "systemsBlock", label: "ระบบที่มีสิทธิ์หลังแก้ไข" },
    { key: "reasonBlock", label: "วัตถุประสงค์ของการแก้ไขสิทธิ์" },
    { key: "submittedDateTH", label: "วันที่ยื่นคำขอ" },
    ...COMMON_STEP_FIELDS,
    { key: "outcomeBlock", label: "ผลการพิจารณา (เรียน/อนุมัติ-ไม่อนุมัติ/วันที่แจ้ง)" },
    { key: "acknowledgedBlock", label: "รับทราบ (ชื่อ/วันที่)" },
  ],
  "FM-IT-10": [
    { key: "requestNo", label: "เลขที่คำขอ" },
    { key: "employeeCode", label: "รหัสพนักงาน" },
    { key: "fullName", label: "ชื่อ-สกุล" },
    { key: "jobTitle", label: "ตำแหน่ง" },
    { key: "departmentName", label: "สังกัดหน่วยงาน/แผนก" },
    { key: "systemsBlock", label: "รายการระบบที่ยกเลิก" },
    { key: "submittedDateTH", label: "วันที่ยื่นคำขอ" },
    { key: "step1Block", label: "ขั้นอนุมัติที่ 1 (ชื่อ/ตำแหน่ง/วันที่)" },
    { key: "step2Block", label: "ขั้นอนุมัติที่ 2 (ชื่อ/ตำแหน่ง/วันที่)" },
    { key: "step3Block", label: "ขั้นอนุมัติที่ 3 (ชื่อ/ตำแหน่ง/วันที่)" },
  ],
};

function formatDateTH(iso: string | Date | null): string {
  if (!iso) return "-";
  return new Date(iso).toLocaleDateString("th-TH", { year: "numeric", month: "long", day: "numeric", timeZone: TH_TIME_ZONE });
}

function stepBlock(req: OverlayRequest, stepNo: number): string {
  const step = req.steps.find((s) => s.stepNo === stepNo);
  if (!step) return "";
  const name = step.decidedByName ?? step.printedName ?? "";
  const title = step.decidedByTitle ?? step.printedTitle ?? "";
  const lines = [step.label];
  if (step.decision === "pending") {
    lines.push(name ? `( ${name} )` : "", title, "ยังไม่ลงนาม");
  } else {
    lines.push(name ? `( ${name} )` : "", title, step.decision === "approved" ? "✓ อนุมัติ" : "✗ ไม่อนุมัติ", step.decidedAt ? formatDateTH(step.decidedAt) : "");
  }
  return lines.filter(Boolean).join("\n");
}

/** ค่าจริงของช่องข้อมูลหนึ่งช่อง — คืนสตริงเปล่าถ้าไม่มีข้อมูล (renderer จะข้ามการวาดช่องนั้นไปเฉย ๆ) */
export function resolveAccessFormFieldValue(fieldKey: string, req: OverlayRequest): string {
  switch (fieldKey) {
    case "requestNo": return req.requestNo;
    case "fullName": return `${req.titlePrefix ?? ""} ${req.firstName} ${req.lastName}`.trim();
    case "jobTitle": return req.jobTitle ?? "-";
    case "departmentName": return req.department?.name ?? req.departmentName ?? "-";
    case "employeeCode": return req.employeeCode ?? "-";
    case "nationalIdMasked": return req.nationalIdLast4 ? `x-xxxx-xxxxx-xx-${req.nationalIdLast4}` : "-";
    case "systemsBlock": {
      const lines = req.systems.map((s) => `☑ ${s.variantLabel ? `${s.labelSnapshot} (${s.variantLabel})` : s.labelSnapshot}`);
      if (req.otherSystemText) lines.push(`☑ อื่นๆ ระบุ: ${req.otherSystemText}`);
      return lines.join("\n");
    }
    case "requestedUsername": return req.accounts.find((a) => a.phase === "requested")?.username ?? "-";
    case "submittedDateTH": return formatDateTH(req.submittedAt);
    case "reasonBlock": return req.reason ?? "-";
    case "step1Block": return stepBlock(req, 1);
    case "step2Block": return stepBlock(req, 2);
    case "step3Block": return stepBlock(req, 3);
    case "step4Block": return stepBlock(req, 4);
    case "outcomeBlock": {
      const fullName = `${req.titlePrefix ?? ""} ${req.firstName} ${req.lastName}`.trim();
      if (req.outcomeApproved == null) return `เรียน ${fullName}\nยังไม่แจ้งผล`;
      const lines = [
        `เรียน ${fullName}`,
        req.outcomeApproved ? "ผล: อนุมัติ" : `ผล: ไม่อนุมัติ เพราะ ${req.outcomeReason ?? "-"}`,
        req.noticeIssuedAt ? `แจ้งผลเมื่อ ${formatDateTime(req.noticeIssuedAt)}` : "",
      ];
      return lines.filter(Boolean).join("\n");
    }
    case "issuedAccountsBlock": {
      const issued = req.accounts.filter((a) => a.phase === "issued");
      if (issued.length === 0) return "-";
      return issued.map((a) => `${a.systemLabel ?? "-"}: ${a.username}`).join("\n");
    }
    case "acknowledgedBlock": {
      const fullName = `${req.titlePrefix ?? ""} ${req.firstName} ${req.lastName}`.trim();
      if (!req.acknowledgedAt) return "";
      return `( ${fullName} )\n${formatDateTime(req.acknowledgedAt)}`;
    }
    default: return "";
  }
}
