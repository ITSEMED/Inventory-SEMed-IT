"use client";

import { Select } from "@/components/ui/select";
import { REPORT_FONT_PT_CHOICES } from "@/lib/export/report-font";

/**
 * เลือกขนาดตัวอักษรของ PDF — ใช้ร่วมกันทุกจุดที่มีปุ่มออก PDF (วางคู่กับ InkSaverToggle)
 * ตัวเลข pt ที่เลือกคือขนาดของเนื้อหาในตารางจริง ๆ ส่วนหัวเรื่อง/ท้ายกระดาษขยับตามสัดส่วน
 */
export function FontSizePicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <Select
      className="h-11 rounded-lg border border-border bg-card/50 px-2 text-xs sm:h-7 sm:text-2xs"
      value={String(value)}
      onChange={(e) => onChange(Number(e.target.value))}
      aria-label="ขนาดตัวอักษรใน PDF"
      title="ขนาดตัวอักษรในตารางของ PDF"
    >
      {REPORT_FONT_PT_CHOICES.map((c) => (
        <option key={c.pt} value={String(c.pt)}>{`${c.label} ${c.pt}pt`}</option>
      ))}
    </Select>
  );
}
