"use client";

import { useState, useEffect } from "react";
import { Plus, X } from "lucide-react";
import { Combobox } from "@/components/ui/combobox";
import { listLoanAccessoryNames } from "@/lib/actions/lookups";

/** อุปกรณ์เสริมที่พบบ่อย — ชุดตั้งต้นเผื่อยังไม่เคยมีใครกรอกอะไรไว้ในระบบเลย
 *  ผสานกับของจริงที่เคยกรอกไว้ (ดึงจาก Asset.loanAccessories) ตอน mount — กดเลือกเร็วแทนพิมพ์เอง
 *  ถ้าครั้งไหนไม่มีของชิ้นนั้นจริงๆ ผู้ส่งมอบกด "ลบ" รายการนั้นออกเองได้ */
const COMMON_ACCESSORIES = ["สายชาร์จ", "กระเป๋า", "เมาส์ไร้สาย", "อะแดปเตอร์", "สาย HDMI"];

/**
 * รายการของแถมแบบเพิ่ม/ลบได้อิสระ — ใช้ทั้งตอนตั้งค่าเริ่มต้นที่ตัวเครื่อง (Asset.loanAccessories)
 * และตอนส่งมอบต่อใบ (AssetLoan.handoverAccessories) โดย component นี้ไม่รู้ว่าใครเป็นคนเก็บผล
 */
export function LoanAccessoriesEditor({
  items, onChange, readOnly = false,
}: { items: string[]; onChange: (items: string[]) => void; readOnly?: boolean }) {
  const [knownNames, setKnownNames] = useState<string[]>([]);
  useEffect(() => { listLoanAccessoryNames().then(setKnownNames).catch(() => {}); }, []);
  const options = Array.from(new Set([...COMMON_ACCESSORIES, ...knownNames])).filter((s) => !items.includes(s));
  const suggestions = options.slice(0, 8);

  function add(value: string) {
    const v = value.trim();
    if (!v) return;
    onChange([...items, v]);
  }
  function remove(i: number) {
    onChange(items.filter((_, idx) => idx !== i));
  }

  return (
    <div className="space-y-2">
      {items.length === 0 && (
        <p className="text-xs text-muted-foreground">ยังไม่มีรายการของแถม</p>
      )}
      <div className="flex flex-wrap gap-1.5">
        {items.map((name, i) => (
          <span
            key={`${name}-${i}`}
            className="flex items-center gap-1 rounded-lg border border-border bg-foreground/[0.03] px-2 py-1 text-xs text-foreground"
          >
            {name}
            {!readOnly && (
              <button
                type="button"
                onClick={() => remove(i)}
                aria-label={`ลบ ${name}`}
                className="text-muted-foreground hover:text-destructive"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </span>
        ))}
      </div>
      {!readOnly && suggestions.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => add(s)}
              className="flex items-center gap-1 rounded-lg border border-dashed border-border px-2 py-1 text-2xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
            >
              <Plus className="h-3 w-3" aria-hidden="true" /> {s}
            </button>
          ))}
        </div>
      )}
      {!readOnly && (
        <Combobox
          value=""
          onChange={add}
          options={options}
          placeholder="เลือก/พิมพ์ของแถม เช่น สายชาร์จ, กระเป๋า, เมาส์"
          clearable={false}
          className="h-8 text-xs"
        />
      )}
    </div>
  );
}
