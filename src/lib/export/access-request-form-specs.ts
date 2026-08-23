import "server-only";
import type { FormSpec, FormTableRow } from "@/lib/export/form-document";
import { buildApprovalSignature } from "@/lib/document-signature";
import { maskSecret } from "@/lib/crypto";
import { formatDateTime, TH_TIME_ZONE } from "@/lib/utils";
import { ACCESS_GRANT_DOC_META, ACCESS_MODIFY_DOC_META, ACCESS_REVOKE_DOC_META } from "@/lib/utils/access-request-doc-meta";
import type { AccessRequest, AccessRequestStep, AccessRequestSystem, AccessSystemOption, AccessRequestAccount, Department } from "@prisma/client";

type LoadedRequest = AccessRequest & {
  department: Pick<Department, "name"> | null;
  systems: (AccessRequestSystem & { option: AccessSystemOption })[];
  steps: AccessRequestStep[];
  accounts: AccessRequestAccount[];
};

function today(): string {
  return new Date().toLocaleDateString("th-TH", { year: "numeric", month: "long", day: "numeric", timeZone: TH_TIME_ZONE });
}

/** "2025-03-06" → "6/3/2568" — รูปแบบเดียวกับ "วันที่ประกาศใช้" ที่พิมพ์ไว้ท้ายกระดาษต้นฉบับทุกใบ */
function formatEffectiveDateTH(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear() + 543}`;
}

function footerWithEffectiveDate(formCode: string, effectiveDate: string): string {
  return `${formCode} · ประกาศใช้ ${formatEffectiveDateTH(effectiveDate)} · โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ฝ่าย IT · พิมพ์จากระบบ SEMed IT Inventory`;
}

function systemRows(req: LoadedRequest): FormTableRow[] {
  const rows: FormTableRow[] = req.systems.map((s) => ({ c: "☑", n: s.variantLabel ? `${s.labelSnapshot} (${s.variantLabel})` : s.labelSnapshot }));
  if (req.otherSystemText) rows.push({ c: "☑", n: `อื่นๆ ระบุ: ${req.otherSystemText}` });
  return rows;
}

const OUTCOME_NOTICE_TERMS = [
  "ห้ามนำเปิดเผยข้อมูล Username, Password ให้กับบุคคลอื่นทราบ",
  "ห้ามนำ Username, Password นี้ให้บุคคลอื่นนำไปใช้",
  "การนำ Username, Password นี้ไปใช้ในทางมิชอบ ทางแผนกเทคโนโลยีสารสนเทศ จะดำเนินการยกเลิกทันที โดยไม่ต้องแจ้งให้ทราบ",
];

/**
 * ใบขอสิทธิ์ (FM-IT-01) — 2 หน้าตามกระดาษต้นฉบับ:
 * หน้า 1/2 = คำขอ (ข้อมูลผู้ขอ + ระบบที่ขอ + ชื่อผู้ใช้งานที่เสนอ) + สายอนุมัติทุกขั้นเป็นบล็อกอนุมัติอิเล็กทรอนิกส์
 * หน้า 2/2 = แบบฟอร์มแจ้งผลอนุมัติ (อนุมัติ/ไม่อนุมัติ + บัญชีที่ออกให้จริง) + ข้อปฏิบัติเบื้องต้น + รับทราบ
 */
export async function buildAccessGrantSpec(req: LoadedRequest, trackUrlBase: string): Promise<FormSpec> {
  const nationalId = req.nationalIdLast4 ? `x-xxxx-xxxxx-xx-${req.nationalIdLast4}` : "-";
  const requestedAccount = req.accounts.find((a) => a.phase === "requested");
  const issuedAccounts = req.accounts.filter((a) => a.phase === "issued");

  const stepSignatures = await Promise.all(
    req.steps
      .sort((a, b) => a.stepNo - b.stepNo)
      .map((s) =>
        buildApprovalSignature({
          role: s.label,
          name: s.decidedByName ?? s.printedName,
          jobTitle: s.decidedByTitle ?? s.printedTitle,
          email: s.decidedByEmail,
          approvedAt: s.decidedAt,
          docNo: req.requestNo,
          trackUrl: req.trackToken ? `${trackUrlBase}/track-access/${req.trackToken}` : null,
        }),
      ),
  );

  const fullName = `${req.firstName} ${req.lastName}`.trim();
  const outcomeDecided = req.outcomeApproved != null;
  const outcomeFields = [
    { label: "เรียน", value: fullName },
    ...(outcomeDecided
      ? [
          { label: "ผลการพิจารณา", value: req.outcomeApproved ? "อนุมัติ" : `ไม่อนุมัติ เพราะ ${req.outcomeReason ?? "-"}` },
          { label: "แจ้งผลเมื่อ", value: req.noticeIssuedAt ? formatDateTime(req.noticeIssuedAt) : "-" },
        ]
      : [{ label: "ผลการพิจารณา", value: "ยังไม่แจ้งผล", blank: true }]),
  ];

  return {
    org: "โรงพยาบาลซีเมดลีฟวิ่งแคร์",
    subOrg: "ฝ่ายเทคโนโลยีสารสนเทศ",
    title: "แบบฟอร์มขอสิทธิ์การใช้งานระบบสารสนเทศและแอปพลิเคชัน",
    formCode: ACCESS_GRANT_DOC_META.formCode,
    date: today(),
    logo: true,
    accent: "#1D6FB8",
    sections: [
      // หน้า 1/2 — คำขอ
      {
        type: "fields",
        heading: "ข้อมูลผู้ขอ",
        fields: [
          { label: "คำนำหน้า / ชื่อ - นามสกุล", value: `${req.titlePrefix ?? ""} ${req.firstName} ${req.lastName}`.trim() },
          { label: "ตำแหน่ง", value: req.jobTitle ?? "-" },
          { label: "แผนก", value: req.department?.name ?? req.departmentName ?? "-" },
          { label: "รหัสบัตรประจำตัวประชาชน", value: nationalId },
        ],
      },
      {
        type: "table",
        heading: "ระบบที่ขอใช้งาน (ของระบบเซิร์ฟเวอร์ โรงพยาบาล SEMed Living Care)",
        columns: [{ key: "c", label: "", width: 24, align: "center" }, { key: "n", label: "ระบบ" }],
        rows: systemRows(req),
      },
      {
        type: "fields",
        heading: "ชื่อผู้ใช้งานที่ต้องการ",
        fields: [{ label: "ชื่อผู้ใช้งาน", value: requestedAccount?.username ?? "-", blank: !requestedAccount }],
      },
      {
        type: "terms",
        heading: "หมายเหตุ",
        items: [
          "ชื่อผู้ใช้งาน: ภาษาอังกฤษตามด้วยอักษรตัวแรกของนามสกุล",
          "รหัสผู้ใช้งานจริง (8–12 ตัว ผสมตัวอักษรใหญ่-เล็ก ตัวเลข และอักขระพิเศษ) แผนกเทคโนโลยีสารสนเทศเป็นผู้ออกให้หลังอนุมัติครบ — ดูหน้า 2/2",
        ],
      },
      // หน้า 2/2 — แจ้งผลอนุมัติ
      {
        type: "fields",
        heading: "แบบฟอร์มการแจ้งอนุมัติสิทธิ์การเข้าถึงข้อมูลและแอปพลิเคชัน",
        fields: outcomeFields,
        pageBreakBefore: true,
      },
      {
        type: "table",
        heading: "บัญชีที่ออกให้จริง",
        columns: [
          { key: "sys", label: "ระบบ" },
          { key: "user", label: "ชื่อผู้ใช้งาน" },
          { key: "pass", label: "รหัสผู้ใช้งาน" },
        ],
        rows: issuedAccounts.length > 0
          ? issuedAccounts.map((a) => ({ sys: a.systemLabel ?? "-", user: a.username, pass: maskSecret(a.passwordEnc) }))
          : [{ sys: "-", user: "-", pass: "-" }],
      },
      { type: "terms", heading: "ข้อปฏิบัติเบื้องต้น", items: OUTCOME_NOTICE_TERMS },
    ],
    signatures: [
      {
        role: "ผู้ขออนุมัติ",
        mode: req.submittedAt ? "receipt" : "blank",
        nameValue: fullName,
        signedAt: req.submittedAt ? formatDateTime(req.submittedAt) : undefined,
        docNo: req.requestNo,
        page: 0,
      },
      ...stepSignatures.map((s) => ({ ...s, page: 0 })),
      {
        role: "รับทราบ (ผู้ขอ)",
        mode: req.acknowledgedAt ? "receipt" : "blank",
        nameValue: fullName,
        signedAt: req.acknowledgedAt ? formatDateTime(req.acknowledgedAt) : undefined,
        docNo: req.requestNo,
        page: 1,
      },
    ],
    footer: footerWithEffectiveDate(ACCESS_GRANT_DOC_META.formCode, ACCESS_GRANT_DOC_META.effectiveDate),
  };
}

/**
 * ใบแก้ไขสิทธิ์ (FM-IT-09) — เหมือนโครง FM-IT-01 แต่ไม่มีตารางบัญชี/รหัสผ่านใหม่ (แก้ไขสิทธิ์ที่มีอยู่
 * แล้ว ไม่ได้ออกบัญชีใหม่) แทนที่ด้วยช่อง "วัตถุประสงค์ของการแก้ไขสิทธิ์" (เก็บใน req.reason) checklist
 * ระบบที่ติ๊กในใบนี้คือรายการสุดท้ายที่ควรมีทั้งหมดหลังแก้ไข (ไม่ใช่แค่รายการที่เพิ่ม — ดู CONTEXT.md)
 */
export async function buildAccessModifySpec(req: LoadedRequest, trackUrlBase: string): Promise<FormSpec> {
  const nationalId = req.nationalIdLast4 ? `x-xxxx-xxxxx-xx-${req.nationalIdLast4}` : "-";

  const stepSignatures = await Promise.all(
    req.steps
      .sort((a, b) => a.stepNo - b.stepNo)
      .map((s) =>
        buildApprovalSignature({
          role: s.label,
          name: s.decidedByName ?? s.printedName,
          jobTitle: s.decidedByTitle ?? s.printedTitle,
          email: s.decidedByEmail,
          approvedAt: s.decidedAt,
          docNo: req.requestNo,
          trackUrl: req.trackToken ? `${trackUrlBase}/track-access/${req.trackToken}` : null,
        }),
      ),
  );

  const fullName = `${req.firstName} ${req.lastName}`.trim();
  const outcomeDecided = req.outcomeApproved != null;
  const outcomeFields = [
    { label: "เรียน", value: fullName },
    ...(outcomeDecided
      ? [
          { label: "ผลการพิจารณา", value: req.outcomeApproved ? "อนุมัติ" : `ไม่อนุมัติ เพราะ ${req.outcomeReason ?? "-"}` },
          { label: "แจ้งผลเมื่อ", value: req.noticeIssuedAt ? formatDateTime(req.noticeIssuedAt) : "-" },
        ]
      : [{ label: "ผลการพิจารณา", value: "ยังไม่แจ้งผล", blank: true }]),
  ];

  return {
    org: "โรงพยาบาลซีเมดลีฟวิ่งแคร์",
    subOrg: "ฝ่ายเทคโนโลยีสารสนเทศ",
    title: "แบบฟอร์มขอแก้ไขสิทธิ์การใช้งานระบบสารสนเทศและแอปพลิเคชัน",
    formCode: ACCESS_MODIFY_DOC_META.formCode,
    date: today(),
    logo: true,
    accent: "#6D28D9",
    sections: [
      // หน้า 1/2 — คำขอ
      {
        type: "fields",
        heading: "ข้อมูลผู้ขอ",
        fields: [
          { label: "คำนำหน้า / ชื่อ - นามสกุล", value: `${req.titlePrefix ?? ""} ${req.firstName} ${req.lastName}`.trim() },
          { label: "ตำแหน่ง", value: req.jobTitle ?? "-" },
          { label: "แผนก", value: req.department?.name ?? req.departmentName ?? "-" },
          { label: "รหัสบัตรประจำตัวประชาชน", value: nationalId },
        ],
      },
      {
        type: "table",
        heading: "ระบบที่มีสิทธิ์หลังแก้ไข (ของระบบเซิร์ฟเวอร์ โรงพยาบาล SEMed Living Care)",
        columns: [{ key: "c", label: "", width: 24, align: "center" }, { key: "n", label: "ระบบ" }],
        rows: systemRows(req),
      },
      {
        type: "fields",
        heading: "วัตถุประสงค์ของการแก้ไขสิทธิ์",
        fields: [{ label: "วัตถุประสงค์", value: req.reason ?? "-", blank: !req.reason }],
      },
      // หน้า 2/2 — แจ้งผลอนุมัติ
      {
        type: "fields",
        heading: "แบบฟอร์มการแจ้งอนุมัติการแก้ไขสิทธิ์การเข้าถึงข้อมูลและแอปพลิเคชัน",
        fields: outcomeFields,
        pageBreakBefore: true,
      },
    ],
    signatures: [
      {
        role: "ผู้ขออนุมัติ",
        mode: req.submittedAt ? "receipt" : "blank",
        nameValue: fullName,
        signedAt: req.submittedAt ? formatDateTime(req.submittedAt) : undefined,
        docNo: req.requestNo,
        page: 0,
      },
      ...stepSignatures.map((s) => ({ ...s, page: 0 })),
      {
        role: "รับทราบ (ผู้ขอ)",
        mode: req.acknowledgedAt ? "receipt" : "blank",
        nameValue: fullName,
        signedAt: req.acknowledgedAt ? formatDateTime(req.acknowledgedAt) : undefined,
        docNo: req.requestNo,
        page: 1,
      },
    ],
    footer: footerWithEffectiveDate(ACCESS_MODIFY_DOC_META.formCode, ACCESS_MODIFY_DOC_META.effectiveDate),
  };
}

/** ใบยกเลิกสิทธิ์ (FM-IT-10) — เซ็น = อนุมัติ ไม่มีช่องไม่อนุมัติ (3 ขั้น sign_only) */
export async function buildAccessRevokeSpec(req: LoadedRequest, trackUrlBase: string): Promise<FormSpec> {
  const signatures = await Promise.all(
    req.steps
      .sort((a, b) => a.stepNo - b.stepNo)
      .map((s) =>
        buildApprovalSignature({
          role: s.label,
          name: s.decidedByName ?? s.printedName,
          jobTitle: s.decidedByTitle ?? s.printedTitle,
          email: s.decidedByEmail,
          approvedAt: s.decidedAt,
          docNo: req.requestNo,
          trackUrl: req.trackToken ? `${trackUrlBase}/track-access/${req.trackToken}` : null,
        }),
      ),
  );

  return {
    org: "โรงพยาบาลซีเมดลีฟวิ่งแคร์",
    subOrg: "ฝ่ายเทคโนโลยีสารสนเทศ",
    title: "แบบฟอร์มขอยกเลิกสิทธิ์การใช้งานระบบเทคโนโลยีสารสนเทศ",
    formCode: ACCESS_REVOKE_DOC_META.formCode,
    date: today(),
    logo: true,
    accent: "#B45309",
    sections: [
      {
        type: "fields",
        heading: "ข้อมูลพนักงาน",
        fields: [
          { label: "รหัสพนักงาน", value: req.employeeCode ?? "-" },
          { label: "ชื่อ - สกุล", value: `${req.firstName} ${req.lastName}`.trim() },
          { label: "ตำแหน่ง", value: req.jobTitle ?? "-" },
          { label: "สังกัดหน่วยงาน / แผนก", value: req.department?.name ?? req.departmentName ?? "-" },
        ],
      },
      {
        type: "table",
        heading: "รายละเอียดข้อมูลในระบบสารสนเทศ",
        columns: [{ key: "c", label: "", width: 24, align: "center" }, { key: "n", label: "ระบบ" }],
        rows: systemRows(req),
      },
    ],
    signatures,
    footer: footerWithEffectiveDate(ACCESS_REVOKE_DOC_META.formCode, ACCESS_REVOKE_DOC_META.effectiveDate),
  };
}
