import "server-only";
import type { FormSpec, FormTableRow } from "@/lib/export/form-document";
import { buildApprovalSignature } from "@/lib/document-signature";
import { maskSecret } from "@/lib/crypto";
import { formatDateTime, TH_TIME_ZONE } from "@/lib/utils";
import { ACCESS_GRANT_DOC_META, ACCESS_REVOKE_DOC_META } from "@/lib/utils/access-request-doc-meta";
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

function systemRows(req: LoadedRequest): FormTableRow[] {
  const rows: FormTableRow[] = req.systems.map((s) => ({ c: "☑", n: s.labelSnapshot }));
  if (req.otherSystemText) rows.push({ c: "☑", n: `อื่นๆ ระบุ: ${req.otherSystemText}` });
  return rows;
}

/** ใบขอสิทธิ์ (FM-IT-01) — คำขอ + ตารางระบบที่ขอ + บัญชีที่ขอมา + สายอนุมัติทุกขั้นเป็นบล็อกอนุมัติอิเล็กทรอนิกส์ */
export async function buildAccessGrantSpec(req: LoadedRequest, trackUrlBase: string): Promise<FormSpec> {
  const nationalId = req.nationalIdLast4 ? `x-xxxx-xxxxx-xx-${req.nationalIdLast4}` : "-";
  const requestedAccounts = req.accounts.filter((a) => a.phase === "requested");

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
    title: "แบบฟอร์มขอสิทธิ์การใช้งานระบบสารสนเทศและแอปพลิเคชัน",
    formCode: ACCESS_GRANT_DOC_META.formCode,
    date: today(),
    logo: true,
    accent: "#1D6FB8",
    sections: [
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
        heading: "ระบบที่ขอใช้งาน",
        columns: [{ key: "c", label: "", width: 24, align: "center" }, { key: "n", label: "ระบบ" }],
        rows: systemRows(req),
      },
      {
        type: "table",
        heading: "ชื่อผู้ใช้งาน / รหัสผู้ใช้งาน",
        columns: [
          { key: "sys", label: "ระบบ" },
          { key: "user", label: "ชื่อผู้ใช้งาน" },
          { key: "pass", label: "รหัสผู้ใช้งาน" },
        ],
        rows: requestedAccounts.length > 0
          ? requestedAccounts.map((a) => ({ sys: a.systemLabel ?? "-", user: a.username, pass: maskSecret(a.passwordEnc) }))
          : [{ sys: "-", user: "-", pass: "-" }],
      },
      {
        type: "terms",
        heading: "หมายเหตุ",
        items: [
          "ชื่อผู้ใช้งาน: ภาษาอังกฤษตามด้วยอักษรตัวแรกของนามสกุล",
          "รหัสผู้ใช้งาน: 8–12 ตัว ประกอบด้วยตัวอักษรภาษาอังกฤษตัวใหญ่ ตัวเล็ก ตัวเลข และอักขระพิเศษ",
        ],
      },
    ],
    signatures: [
      {
        role: "ผู้ขออนุมัติ",
        mode: req.submittedAt ? "receipt" : "blank",
        nameValue: `${req.firstName} ${req.lastName}`.trim(),
        signedAt: req.submittedAt ? formatDateTime(req.submittedAt) : undefined,
        docNo: req.requestNo,
      },
      ...signatures,
    ],
    footer: `${ACCESS_GRANT_DOC_META.formCode} · โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ฝ่าย IT · พิมพ์จากระบบ SEMed IT Inventory`,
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
    footer: `${ACCESS_REVOKE_DOC_META.formCode} · โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ฝ่าย IT · พิมพ์จากระบบ SEMed IT Inventory`,
  };
}
