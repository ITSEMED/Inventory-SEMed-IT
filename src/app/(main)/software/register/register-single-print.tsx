"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { FormSpec } from "@/lib/export/form-document";
import { formatDate } from "@/lib/utils";
import { deriveRegisterStatus, REGISTER_STATUS_LABEL } from "@/lib/utils/software-register-status";
import { SOFTWARE_REGISTER_DOC_META } from "@/lib/utils/software-register-doc-meta";
import type { RegisterRow } from "./register-table";

function buildSingleEntrySpec(r: RegisterRow): FormSpec {
  const status = REGISTER_STATUS_LABEL[deriveRegisterStatus(
    { status: r.status, expiryDate: r.expiryDate ? new Date(r.expiryDate) : null, isPerpetual: r.isPerpetual, renewalRequested: r.renewalRequested },
    new Date(),
  )];
  return {
    org: "บริษัท เซเมด จำกัด",
    subOrg: "SEMed Living Care",
    title: `ทะเบียนซอฟต์แวร์ · ${r.registrationNo}`,
    formCode: SOFTWARE_REGISTER_DOC_META.formCode,
    date: formatDate(new Date()),
    logo: true,
    sections: [
      {
        type: "fields",
        heading: r.name,
        fields: [
          { label: "เลขทะเบียน", value: r.registrationNo },
          { label: "ประเภท", value: `${r.type === "internal" ? "ภายใน" : "ภายนอก"} · ${r.category}` },
          { label: "สถานะ", value: status },
          { label: "ประเภทสิทธิ์การใช้งาน", value: r.licenseType ?? "-" },
          { label: "วันหมดอายุ", value: r.isPerpetual ? "ตลอดชีพ" : formatDate(r.expiryDate) },
          { label: "แผนกที่ใช้งาน", value: r.departmentNames.join(", ") || "-" },
        ],
      },
    ],
    signatures: [
      { role: "ผู้จัดทำ", nameValue: "" },
      { role: "ผู้อนุมัติ", nameValue: "" },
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
