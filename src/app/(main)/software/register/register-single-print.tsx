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
/** "6/3/2568" สไตล์ตัวเลข ตรงกับท้ายกระดาษต้นฉบับ — คำนวณจาก effectiveDate เดียวกับที่ใช้ทุกจุด
 *  (ไม่ hardcode ข้อความซ้ำ กัน metadata สองที่เพี้ยนกันเหมือนที่คอมเมนต์บน SOFTWARE_REGISTER_ENTRY_DOC_META เตือนไว้) */
function effectiveDateDMY(): string {
  const d = new Date(`${SOFTWARE_REGISTER_ENTRY_DOC_META.effectiveDate}T00:00:00`);
  return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear() + 543}`;
}

function buildSingleEntrySpec(r: RegisterRow): FormSpec {
  const status = REGISTER_STATUS_LABEL[deriveRegisterStatus(
    { status: r.status, expiryDate: r.expiryDate ? new Date(r.expiryDate) : null, isPerpetual: r.isPerpetual, renewalRequested: r.renewalRequested },
    new Date(),
  )];
  return {
    org: "บริษัท เซเมด จำกัด",
    subOrg: "SEMed Living Care",
    // ชื่อฟอร์มตรงตามหัวกระดาษต้นฉบับเป๊ะ (เดิมใช้ "ใบขึ้นทะเบียนซอฟต์แวร์ · {เลขทะเบียน}" ซึ่งไม่ใช่ชื่อ
    // ที่พิมพ์อยู่บนแบบฟอร์มจริง — เลขทะเบียนอยู่ในตารางแถวแรกอยู่แล้ว ไม่ต้องซ้ำในหัวเรื่อง)
    title: "แบบฟอร์มการจดทะเบียน Software",
    formCode: SOFTWARE_REGISTER_ENTRY_DOC_META.formCode,
    date: formatDate(new Date()),
    // แบบฟอร์มต้นฉบับไม่มีแถบหัวข้อสีคั่นเหนือช่อง "ชื่อโปรแกรม" — ชื่อโปรแกรมเป็นแค่แถวแรกในตารางฟิลด์
    // (เดิมใส่ heading: r.name ซ้อนไว้ด้วย กลายเป็นแถบหัวข้อที่ไม่มีในต้นฉบับ)
    footer: `วันปรกาศใช้ ${effectiveDateDMY()} · ${SOFTWARE_REGISTER_ENTRY_DOC_META.formCode} · บริษัท เซเมด จำกัด`,
    logo: true,
    sections: [
      {
        type: "fields",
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
    // เดิม role เป็นข้อความยาว "แผนก...  · ผู้ตรวจสอบ" บรรทัดเดียว ล้นคอลัมน์แคบจนตัวอักษรตัดคำเพี้ยน
    // (เช่น "ผู้ตรวจสอบ" โดนตัดกลางคำ) ขึ้นบรรทัดใหม่แทน "·" ให้สั้นลงและตรงกับต้นฉบับที่วางเป็น 2 บรรทัดซ้อน
    // (lines ของ SignatureBlockData ไม่เหมาะใช้ตรงนี้ — มันเรนเดอร์เป็น "label: ....dots...." สำหรับช่องกรอก
    // ไม่ใช่ข้อความคำอธิบายเฉย ๆ)
    signatures: [
      { role: "แผนกเทคโนโลยีสารสนเทศ\nผู้ตรวจสอบ", nameValue: "" },
      { role: "ผู้บังคับบัญชา\nผู้ตรวจสอบ", nameValue: "" },
      { role: "กรรมการผู้จัดการ\nผู้อนุมัติ", nameValue: "นายพันธุ์สิทธิ์ ขลิบทอง" },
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
