"use client";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { LoanAccessoryItem } from "@/lib/actions/loans";

/**
 * เช็คลิสต์ตอนรับคืน — ตั้งต้นจากของที่บันทึกไว้ตอนส่งมอบ (loan.handoverAccessories) ให้ผู้ใช้ติ๊กว่าได้คืนครบไหม
 * ของที่ไม่ติ๊ก (ไม่ได้คืน) ต้องกรอกเหตุผลกำกับ — ต่างจาก LoanAccessoriesEditor ที่ใช้ตอนส่งมอบซึ่งเป็นแค่ลิสต์
 * เพิ่ม/ลบชื่อเฉยๆ ไม่มีแนวคิดเรื่อง "ครบ/ไม่ครบ"
 */
export function LoanReturnChecklist({
  items, onChange,
}: { items: LoanAccessoryItem[]; onChange: (items: LoanAccessoryItem[]) => void }) {
  function toggle(i: number) {
    onChange(items.map((it, idx) => (idx === i ? { ...it, included: !it.included, reason: !it.included ? it.reason : "" } : it)));
  }
  function setReason(i: number, reason: string) {
    onChange(items.map((it, idx) => (idx === i ? { ...it, reason } : it)));
  }

  if (items.length === 0) {
    return <p className="text-xs text-muted-foreground">ไม่มีรายการของแถมที่ต้องตรวจรับคืน</p>;
  }

  return (
    <div className="space-y-1.5">
      {items.map((it, i) => (
        <div key={`${it.name}-${i}`} className={cn("rounded-lg border px-2.5 py-2", it.included ? "border-border" : "border-warm/30 bg-warm/[0.05]")}>
          <label className="flex cursor-pointer items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={it.included}
              onChange={() => toggle(i)}
              className="h-3.5 w-3.5 accent-[hsl(var(--primary))]"
            />
            <span className={cn("flex-1", it.included ? "text-foreground" : "font-medium text-warm")}>{it.name}</span>
            <span className={cn("text-2xs", it.included ? "text-primary" : "text-warm")}>
              {it.included ? "คืนครบ" : "ไม่ได้คืน"}
            </span>
          </label>
          {!it.included && (
            <Input
              value={it.reason ?? ""}
              onChange={(e) => setReason(i, e.target.value)}
              placeholder="เหตุผลที่ไม่ได้คืน เช่น ทำหาย, ชำรุด, ยังไม่ได้ส่งคืน…"
              className="mt-1.5 h-8 text-xs"
            />
          )}
        </div>
      ))}
    </div>
  );
}
