"use client";

import type { FormSpec, FormTableRow } from "@/lib/export/form-document";
import { formatDate } from "@/lib/utils";
import { deriveRegisterStatus, REGISTER_STATUS_LABEL } from "@/lib/utils/software-register-status";
import { SOFTWARE_REGISTER_DOC_META } from "@/lib/utils/software-register-doc-meta";
import type { RegisterRow } from "./register-types";
import { ORG_NAME, ORG_UNIT } from "@/lib/export/pdf-theme";

function buildSpec(rows: RegisterRow[]): FormSpec {
  const tableRows: FormTableRow[] = rows.map((r) => ({
    registrationNo: r.registrationNo,
    name: r.name,
    licenseType: r.licenseType ?? "-",
    expiry: r.isPerpetual ? "ตลอดชีพ" : formatDate(r.expiryDate),
    departments: r.departmentNames.join(", ") || "-",
    status: REGISTER_STATUS_LABEL[deriveRegisterStatus({ status: r.status, expiryDate: r.expiryDate ? new Date(r.expiryDate) : null, isPerpetual: r.isPerpetual, renewalRequested: r.renewalRequested }, new Date())],
  }));

  return {
    org: ORG_NAME,
    subOrg: ORG_UNIT,
    title: "ทะเบียนซอฟต์แวร์",
    formCode: SOFTWARE_REGISTER_DOC_META.formCode,
    date: formatDate(new Date()),
    logo: true,
    orientation: "landscape",
    sections: [
      {
        type: "table",
        heading: `รายการทั้งหมด ${rows.length} รายการ`,
        columns: [
          { key: "registrationNo", label: "เลขทะเบียน", width: 90 },
          { key: "name", label: "ชื่อโปรแกรม", width: 140 },
          { key: "licenseType", label: "ประเภทสิทธิ์", width: 80 },
          { key: "expiry", label: "วันหมดอายุ", width: 70, align: "center" },
          { key: "departments", label: "แผนกที่ใช้งาน" },
          { key: "status", label: "สถานะ", width: 70, align: "center" },
        ],
        rows: tableRows,
      },
    ],
    signatures: [
      { role: "ผู้จัดทำ", nameValue: "" },
      { role: "ผู้อนุมัติ", nameValue: "" },
    ],
  };
}

/** พิมพ์ทะเบียน FM-IT-14 ของแถวที่ส่งมา (หน้า list ส่งเฉพาะแถวที่กรองอยู่) */
export async function printSoftwareRegister(rows: RegisterRow[]) {
  const { generateFormPdf } = await import("@/lib/export/form-document");
  const { printPdfBlob } = await import("@/lib/export/csv");
  printPdfBlob(await generateFormPdf(buildSpec(rows)));
}
