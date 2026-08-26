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
 * ชื่อ/วันที่ ของแต่ละขั้นอนุมัติแยกเป็นคนละช่องเสมอ (stepNName / stepNDate) — ตรวจกระดาษต้นฉบับจริงแล้ว
 * (FM-IT-01/09) พบว่าช่องเซ็นชื่อ 4 บล็อก (IT/หัวหน้า/HR/MD) **ไม่มีช่องวันที่แยกให้เลย** มีแต่เส้นเซ็น
 * ชื่อ + ป้ายตำแหน่งที่พิมพ์ไว้อยู่แล้ว (ไม่ต้องวางทับซ้ำ) — ต่างจาก FM-IT-10 ที่มีเส้นวันที่แยกให้ทุกบล็อก
 * ("........./........./........." ใต้เส้นลงชื่อ) ชื่อกับวันที่จึงต้องเป็นคนละช่องเสมอเพื่อให้ลากไปวางที่ว่าง
 * ตรงไหนก็ได้ (FM-IT-01/09 อาจไม่มีที่ว่างพอสำหรับวันที่เลยด้วยซ้ำ ปล่อยว่างไว้ได้ ไม่บังคับวาง)
 *
 * ป้ายตำแหน่งของแต่ละขั้น ("ผู้บังคับบัญชา / ผู้ตรวจสอบ" ฯลฯ) เป็นข้อความที่พิมพ์อยู่ในกระดาษต้นฉบับแล้ว
 * — ไม่ต้องมีช่องให้วางทับซ้ำ (จะซ้อนทับข้อความเดิม)
 */
function stepFields(n: number): FieldKeyDef[] {
  return [
    { key: `step${n}Name`, label: `ขั้นอนุมัติที่ ${n} — ชื่อผู้ลงนาม` },
    { key: `step${n}Date`, label: `ขั้นอนุมัติที่ ${n} — วันที่ลงนาม` },
    // เพิ่ม 2569-08-26 ตามคำขอผู้ใช้ — วางทับเส้นปะ (ช่องเซ็นชื่อ) เองได้ ให้เห็นวัน-เวลาที่กดอนุมัติจริง
    // (ต่างจาก stepNDate ที่เป็นวันที่ล้วนไม่มีเวลา ตั้งใจแยกไว้เผื่อ FM-IT-10 ที่มีเส้นวันที่ "..../..../...."
    // ให้อยู่แล้วซึ่งไม่รองรับเวลา — ฟิลด์นี้ไม่บังคับวาง เหมือน stepNDate เดิม)
    { key: `step${n}ApprovedAt`, label: `ขั้นอนุมัติที่ ${n} — วัน-เวลาที่กดอนุมัติจริง` },
  ];
}

// ผลการพิจารณา (หน้า "แจ้งผลอนุมัติ") บนกระดาษจริงแยกเป็นหลายจุดคนละตำแหน่งกัน ไม่ใช่ก้อนเดียว:
// "เรียน...." อยู่บนสุดคนละบรรทัด, checkbox "อนุมัติ" คนละจุดจาก checkbox "ไม่อนุมัติ" (ห่างกันหลายบรรทัด
// คั่นด้วยตารางบัญชีที่ออกให้), และ MD ยังมี checkbox อนุมัติ/ไม่อนุมัติของตัวเองอีกจุดหนึ่งข้างลายเซ็น
// (คนละตำแหน่งกับ checkbox หลักด้านบน) — แยกช่องให้ครบตามจริง ไม่รวมเป็นก้อนเดียวเหมือนเดิม
const OUTCOME_FIELDS: FieldKeyDef[] = [
  { key: "noticeToName", label: "เรียน [ชื่อผู้ขอ]" },
  { key: "outcomeApprovedMark", label: "☑ อนุมัติ (ช่องแรก)" },
  { key: "outcomeRejectedMark", label: "☑ ไม่อนุมัติ (ช่องแรก)" },
  { key: "outcomeRejectReason", label: "เหตุผลที่ไม่อนุมัติ" },
  { key: "outcomeDate", label: "วันที่แจ้งผล" },
];

// checkbox อนุมัติ/ไม่อนุมัติของกรรมการผู้จัดการเอง — อยู่ข้างลายเซ็น MD คนละตำแหน่งกับ checkbox หลัก
// ด้านบน (OUTCOME_FIELDS) มีเฉพาะใบขอสิทธิ์/แก้ไขสิทธิ์เท่านั้น (ใบยกเลิกไม่มี MD เซ็นแบบนี้)
const MD_OWN_MARK_FIELDS: FieldKeyDef[] = [
  { key: "mdApprovedMark", label: "☑ อนุมัติ (ข้างลายเซ็น MD)" },
  { key: "mdRejectedMark", label: "☑ ไม่อนุมัติ (ข้างลายเซ็น MD)" },
];

const ACKNOWLEDGED_FIELDS: FieldKeyDef[] = [
  { key: "acknowledgedName", label: "รับทราบ — ชื่อผู้ขอ" },
  { key: "acknowledgedDate", label: "รับทราบ — วันที่" },
];

export const ACCESS_FORM_FIELDS: Record<AccessFormCode, FieldKeyDef[]> = {
  // FM-IT-01/09 บนกระดาษจริงแยกเป็น 3 ช่องคนละบล็อก: "(นาย/นาง/นางสาว)....นามสกุล....ตำแหน่ง...."
  // (ดูภาพต้นฉบับ — คนละบรรทัด/คนละบล็อกกันชัดเจน ไม่ใช่ช่องเดียว) ต้องแยก titlePrefixFirstName กับ
  // lastName เป็นคนละช่องให้ลากวางคนละตำแหน่งได้ ต่างจาก FM-IT-10 ที่กระดาษเขียน "ชื่อ - สกุล" รวมกันช่องเดียว
  "FM-IT-01": [
    { key: "requestNo", label: "เลขที่คำขอ" },
    { key: "titlePrefixFirstName", label: "คำนำหน้า + ชื่อ (บล็อกแรก)" },
    { key: "lastName", label: "นามสกุล (บล็อกที่สอง)" },
    { key: "jobTitle", label: "ตำแหน่ง" },
    { key: "departmentName", label: "แผนก" },
    { key: "nationalIdMasked", label: "เลขบัตรประชาชน (ปิดบัง)" },
    { key: "systemsBlock", label: "รายการระบบที่ขอ" },
    { key: "requestedUsername", label: "ชื่อผู้ใช้งานที่ขอ" },
    { key: "submittedDateTH", label: "วันที่ยื่นคำขอ" },
    // กระดาษมีบล็อกลายเซ็นของ "ผู้ขออนุมัติ" เอง (คนละจุดจาก 4 ขั้นอนุมัติ) — วงเล็บพิมพ์ไว้แล้วเช่นกัน
    { key: "requesterSignatureName", label: "ลายเซ็นผู้ขอ — ชื่อผู้ขอเอง" },
    ...stepFields(1), ...stepFields(2), ...stepFields(3), ...stepFields(4),
    ...OUTCOME_FIELDS,
    ...MD_OWN_MARK_FIELDS,
    { key: "issuedAccountsBlock", label: "บัญชีที่ออกให้จริง" },
    ...ACKNOWLEDGED_FIELDS,
  ],
  "FM-IT-09": [
    { key: "requestNo", label: "เลขที่คำขอ" },
    { key: "titlePrefixFirstName", label: "คำนำหน้า + ชื่อ (บล็อกแรก)" },
    { key: "lastName", label: "นามสกุล (บล็อกที่สอง)" },
    { key: "jobTitle", label: "ตำแหน่ง" },
    { key: "departmentName", label: "แผนก" },
    { key: "nationalIdMasked", label: "เลขบัตรประชาชน (ปิดบัง)" },
    { key: "systemsBlock", label: "ระบบที่มีสิทธิ์หลังแก้ไข" },
    { key: "reasonBlock", label: "วัตถุประสงค์ของการแก้ไขสิทธิ์" },
    { key: "submittedDateTH", label: "วันที่ยื่นคำขอ" },
    { key: "requesterSignatureName", label: "ลายเซ็นผู้ขอ — ชื่อผู้ขอเอง" },
    ...stepFields(1), ...stepFields(2), ...stepFields(3), ...stepFields(4),
    ...OUTCOME_FIELDS,
    ...MD_OWN_MARK_FIELDS,
    ...ACKNOWLEDGED_FIELDS,
  ],
  // FM-IT-10 เขียน "ชื่อ - สกุล" รวมกันช่องเดียวบนกระดาษจริง (ต่างจาก 01/09) — คงเป็น fullName ช่องเดียวถูกแล้ว
  // และมีเส้นวันที่แยกให้ทุกบล็อกลายเซ็นอยู่แล้ว (stepNDate จึงมีที่วางจริง ไม่เหมือน 01/09)
  "FM-IT-10": [
    { key: "requestNo", label: "เลขที่คำขอ" },
    { key: "employeeCode", label: "รหัสพนักงาน" },
    { key: "fullName", label: "ชื่อ-สกุล" },
    { key: "jobTitle", label: "ตำแหน่ง" },
    { key: "departmentName", label: "สังกัดหน่วยงาน/แผนก" },
    { key: "systemsBlock", label: "รายการระบบที่ยกเลิก" },
    { key: "submittedDateTH", label: "วันที่ยื่นคำขอ" },
    ...stepFields(1), ...stepFields(2), ...stepFields(3),
  ],
};

function formatDateTH(iso: string | Date | null): string {
  if (!iso) return "-";
  return new Date(iso).toLocaleDateString("th-TH", { year: "numeric", month: "long", day: "numeric", timeZone: TH_TIME_ZONE });
}

function stepByNo(req: OverlayRequest, stepNo: number): AccessRequestStep | undefined {
  return req.steps.find((s) => s.stepNo === stepNo);
}

/** ค่าจริงของช่องข้อมูลหนึ่งช่อง — คืนสตริงเปล่าถ้าไม่มีข้อมูล (renderer จะข้ามการวาดช่องนั้นไปเฉย ๆ) */
export function resolveAccessFormFieldValue(fieldKey: string, req: OverlayRequest): string {
  // step1Name/step1Date/step1ApprovedAt .. step4... — แยกจับด้วย pattern เดียวกันทั้ง 4 ขั้น กันโค้ดซ้ำ
  const stepMatch = /^step(\d)(Name|Date|ApprovedAt)$/.exec(fieldKey);
  if (stepMatch) {
    const step = stepByNo(req, Number(stepMatch[1]));
    if (!step || step.decision === "pending") return ""; // ยังไม่ลงนาม — ปล่อยเส้นบนกระดาษว่างไว้ตามจริง
    if (stepMatch[2] === "Name") {
      // กระดาษพิมพ์วงเล็บ "( ... )" ล้อมช่องเซ็นชื่อไว้อยู่แล้วทุกบล็อก — คืนแค่ชื่อเปล่า ๆ ไม่ห่อวงเล็บ
      // ซ้ำ ไม่งั้นพิมพ์ทับแล้วได้ "(( ชื่อ ))" (พบตอนคำนวณพิกัดวางช่องจริงจากกระดาษต้นฉบับ 2569-08-24)
      return step.decidedByName ?? "";
    }
    if (stepMatch[2] === "ApprovedAt") {
      // มีเวลา ต่างจาก Date ด้านล่างที่วันที่ล้วน — ดู stepFields() ว่าทำไมแยกเป็นคนละฟิลด์
      return step.decidedAt ? formatDateTime(step.decidedAt) : "";
    }
    return step.decidedAt ? formatDateTH(step.decidedAt) : "";
  }

  switch (fieldKey) {
    case "requestNo": return req.requestNo;
    case "fullName": return `${req.titlePrefix ?? ""} ${req.firstName} ${req.lastName}`.trim();
    case "titlePrefixFirstName": return `${req.titlePrefix ?? ""} ${req.firstName}`.trim();
    case "lastName": return req.lastName;
    case "jobTitle": return req.jobTitle ?? "-";
    case "departmentName": return req.department?.name ?? req.departmentName ?? "-";
    case "employeeCode": return req.employeeCode ?? "-";
    case "nationalIdMasked": return req.nationalIdLast4 ? `x-xxxx-xxxxx-xx-${req.nationalIdLast4}` : "-";
    case "systemsBlock": {
      // ใช้ "X" แทน "☑" — ฟอนต์ Sarabun ที่ฝังลง PDF ไม่มีกลีฟ checkbox/checkmark เลย (เช็คตรงแล้ว
      // ด้วย fontkit: glyphForCodePoint คืน .notdef ทุกตัว) วาง "☑" ไปจะได้กล่องเถื่อน (tofu) แทนเครื่องหมาย
      const lines = req.systems.map((s) => `X ${s.variantLabel ? `${s.labelSnapshot} (${s.variantLabel})` : s.labelSnapshot}`);
      if (req.otherSystemText) lines.push(`X อื่นๆ ระบุ: ${req.otherSystemText}`);
      return lines.join("\n");
    }
    case "requestedUsername": return req.accounts.find((a) => a.phase === "requested")?.username ?? "-";
    case "submittedDateTH": return formatDateTH(req.submittedAt);
    case "reasonBlock": return req.reason ?? "-";
    // เหมือน stepNName — วงเล็บพิมพ์ไว้แล้วบนกระดาษ ไม่ห่อวงเล็บซ้ำ
    case "requesterSignatureName": return `${req.titlePrefix ?? ""} ${req.firstName} ${req.lastName}`.trim();

    case "noticeToName": {
      if (req.outcomeApproved == null) return "";
      return `${req.titlePrefix ?? ""} ${req.firstName} ${req.lastName}`.trim();
    }
    case "outcomeApprovedMark": return req.outcomeApproved === true ? "X" : "";
    case "outcomeRejectedMark": return req.outcomeApproved === false ? "X" : "";
    case "outcomeRejectReason": return req.outcomeApproved === false ? (req.outcomeReason ?? "") : "";
    case "outcomeDate": return req.noticeIssuedAt ? formatDateTH(req.noticeIssuedAt) : "";
    // MD checkbox ข้างลายเซ็น — สะท้อนผลเดียวกับ outcomeApproved (กระดาษมี 2 จุดให้เห็นผลเดียวกันคนละตำแหน่ง)
    case "mdApprovedMark": return req.outcomeApproved === true ? "X" : "";
    case "mdRejectedMark": return req.outcomeApproved === false ? "X" : "";

    case "issuedAccountsBlock": {
      const issued = req.accounts.filter((a) => a.phase === "issued");
      if (issued.length === 0) return "-";
      return issued.map((a) => `${a.systemLabel ?? "-"}: ${a.username}`).join("\n");
    }
    case "acknowledgedName": {
      // เช่นเดียวกับ stepNName — กระดาษพิมพ์วงเล็บล้อมช่องนี้ไว้แล้ว ไม่ห่อวงเล็บซ้ำ
      if (!req.acknowledgedAt) return "";
      return `${req.titlePrefix ?? ""} ${req.firstName} ${req.lastName}`.trim();
    }
    case "acknowledgedDate": return req.acknowledgedAt ? formatDateTime(req.acknowledgedAt) : "";
    default: return "";
  }
}
