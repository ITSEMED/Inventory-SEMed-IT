"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { FormSpec } from "@/lib/export/form-document";
import { formatDate } from "@/lib/utils";
import { deriveRegisterStatus, REGISTER_STATUS_LABEL } from "@/lib/utils/software-register-status";
import { SOFTWARE_REGISTER_ENTRY_DOC_META } from "@/lib/utils/software-register-doc-meta";
import type { RegisterRow } from "./register-table";

/** ลำดับ/รายการฟิลด์ตรงกับแบบฟอร์มกระดาษจริง FM-IT-12/0 ทุกช่อง — ห้ามสลับลำดับ
 *  (หมายเลขทะเบียน → ชื่อโปรแกรม → รายละเอียดการใช้งาน → ประเภทสิทธิ์การใช้งาน → วันที่ติดตั้ง →
 *  วันหมดอายุ → หน่วยงานที่ใช้โปรแกรม → สถานะ → หมายเหตุ) */
function buildSingleEntrySpec(r: RegisterRow): FormSpec {
  const status = REGISTER_STATUS_LABEL[deriveRegisterStatus(
    { status: r.status, expiryDate: r.expiryDate ? new Date(r.expiryDate) : null, isPerpetual: r.isPerpetual, renewalRequested: r.renewalRequested },
    new Date(),
  )];
  return {
    org: "บริษัท เซเมด จำกัด",
    subOrg: "SEMed Living Care",
    title: `ใบขึ้นทะเบียนซอฟต์แวร์ · ${r.registrationNo}`,
    formCode: SOFTWARE_REGISTER_ENTRY_DOC_META.formCode,
    date: formatDate(new Date()),
    logo: true,
    sections: [
      {
        type: "fields",
        heading: r.name,
        fields: [
          { label: "หมายเลขทะเบียน", value: r.registrationNo },
          { label: "ชื่อโปรแกรม", value: r.name },
          { label: "รายละเอียดการใช้งาน", value: r.description ?? "-" },
          { label: "ประเภทสิทธิ์การใช้งาน", value: r.licenseType ?? "-" },
          {
            label: "วันที่ติดตั้ง",
            value: r.installedDate ? `${formatDate(r.installedDate)}${r.installedDateApprox ? " (ทราบเฉพาะปี)" : ""}` : "-",
          },
          { label: "วันหมดอายุ", value: r.isPerpetual ? "ตลอดชีพ" : formatDate(r.expiryDate) },
          { label: "หน่วยงานที่ใช้โปรแกรม", value: r.departmentNames.join(", ") || "-" },
          { label: "สถานะ", value: status },
          { label: "หมายเหตุ", value: r.notes ?? "-" },
        ],
      },
    ],
    signatures: [
      { role: "แผนกเทคโนโลยีสารสนเทศ · ผู้ตรวจสอบ", nameValue: "" },
      { role: "ผู้บังคับบัญชา · ผู้ตรวจสอบ", nameValue: "" },
      { role: "กรรมการผู้จัดการ · ผู้อนุมัติ", nameValue: "นายพันธุ์สิทธิ์ ขลิบทอง" },
    ],
  };
}

export function RegisterSinglePrintButton({ row }: { row: RegisterRow }) {
  const [busy, setBusy] = useState(false);
  async function handlePrint() {
    setBusy(true);
    try {
      const spec = buildSingleEntrySpec(row);
      const { generateFormPdf } = await import("@/lib/export/form-document");
      const { printPdfBlob } = await import("@/lib/export/csv");
      const blob = await generateFormPdf(spec);
      printPdfBlob(blob);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button variant="outline" size="sm" disabled={busy} onClick={handlePrint}>
      <Printer className="mr-1 h-3.5 w-3.5" />
      {busy ? "กำลังสร้าง…" : "พิมพ์ใบทะเบียนนี้"}
    </Button>
  );
}
