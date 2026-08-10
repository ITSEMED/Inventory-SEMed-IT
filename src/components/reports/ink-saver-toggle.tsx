"use client";

import { Palette, Droplet } from "lucide-react";

/** สวิตช์ สี / ประหยัดหมึก ที่ใช้ร่วมกันทุกจุดที่มีปุ่มออก PDF — ทรงเดียวกับ pill ช่วงเวลาใน ReportToolbar */
export function InkSaverToggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center gap-1 rounded-lg border border-border bg-card/50 p-0.5" title="โหมดสีของ PDF">
      <button
        type="button"
        onClick={() => onChange(false)}
        className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-2xs font-medium transition-colors ${!value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
      >
        <Palette className="h-3 w-3" /> สี
      </button>
      <button
        type="button"
        onClick={() => onChange(true)}
        className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-2xs font-medium transition-colors ${value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
      >
        <Droplet className="h-3 w-3" /> ประหยัดหมึก
      </button>
    </div>
  );
}
