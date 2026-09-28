"use client";

import { Palette, Droplet } from "lucide-react";

/** สวิตช์ สี / ประหยัดหมึก ที่ใช้ร่วมกันทุกจุดที่มีปุ่มออก PDF — ทรงเดียวกับ pill ช่วงเวลาใน ReportToolbar
 *  ⚠️ 2569-09-07: เจอจริงที่ /kpi — แถวนี้อยู่ในแถวเดียวกับตัวเลือกอื่น (FontSizePicker/ปุ่มดาวน์โหลด)
 *  ที่บีบพื้นที่กันเองได้ พอ container แคบลง flexbox จะห่อข้อความ "ประหยัดหมึก" เป็น 2 บรรทัดแทนที่จะ
 *  ยอมให้ทั้งก้อนนี้ตกบรรทัดใหม่ (ดีฟอลต์ flex item หด min-width ลงจนถึงคำที่สั้นที่สุดได้ ถ้าข้อความ
 *  ตัดบรรทัดได้) ทำให้ pill สูงเบี้ยวไม่เท่ากับตัวข้างๆ — ใส่ shrink-0/whitespace-nowrap กันไว้ ให้
 *  ก้อนนี้ทั้งก้อนตกบรรทัดใหม่แทน (flex-wrap ของแถวแม่จัดการเอง) ไม่ใช่บีบให้ตัวหนังสือข้างในพัง */
export function InkSaverToggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex shrink-0 items-center gap-1 rounded-lg border border-border bg-card/50 p-0.5" title="โหมดสีของ PDF">
      <button
        type="button"
        onClick={() => onChange(false)}
        className={`tap-target inline-flex min-h-10 items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium sm:min-h-0 sm:px-2 sm:text-2xs transition-colors ${!value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
      >
        <Palette className="h-3 w-3" /> สี
      </button>
      <button
        type="button"
        onClick={() => onChange(true)}
        className={`tap-target inline-flex min-h-10 items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium sm:min-h-0 sm:px-2 sm:text-2xs transition-colors ${value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
      >
        <Droplet className="h-3 w-3" /> ประหยัดหมึก
      </button>
    </div>
  );
}
