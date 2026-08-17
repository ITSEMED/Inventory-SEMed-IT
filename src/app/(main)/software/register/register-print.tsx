"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { FormSpec, FormTableRow } from "@/lib/export/form-document";
import type { RegisterRow } from "./register-table";

function buildSpec(rows: RegisterRow[]): FormSpec {
  const tableRows: FormTableRow[] = rows.map((r) => ({
    registrationNo: r.registrationNo,
    name: r.name,
    licenseType: r.licenseType ?? "-",
    expiry: r.isPerpetual ? "ตลอดชีพ" : r.expiryDate ? new Date(r.expiryDate).toLocaleDateString("th-TH") : "-",
    departments: r.departmentNames.join(", ") || "-",
    status: r.status === "active" ? "ใช้งานอยู่" : "ยกเลิกใช้งาน",
  }));

  return {
    org: "บริษัท เซเมด จำกัด",
    subOrg: "SEMed Living Care",
    title: "ทะเบียนซอฟต์แวร์",
    formCode: "FM-IT-14",
    date: new Date().toLocaleDateString("th-TH"),
    logo: true,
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

export function RegisterPrintButton({ rows }: { rows: RegisterRow[] }) {
  const [busy, setBusy] = useState(false);

  async function handlePrint() {
    setBusy(true);
    try {
      const spec = buildSpec(rows);
      const { generateFormPdf } = await import("@/lib/export/form-document");
      const { printPdfBlob } = await import("@/lib/export/csv");
      const blob = await generateFormPdf(spec);
      printPdfBlob(blob);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button variant="outline" disabled={busy || rows.length === 0} onClick={handlePrint}>
      <Printer className="mr-1 h-4 w-4" />
      {busy ? "กำลังสร้าง…" : "พิมพ์ทะเบียน"}
    </Button>
  );
}
