"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Input } from "@/components/ui/input";

/** อุปกรณ์เสริมที่พบบ่อย — คงที่ฝั่ง client ไม่ผูก catalog ต่อหมวดอุปกรณ์ (เกินสโคปสำหรับตอนนี้)
 *  แค่ให้กดเพิ่มเร็วแทนพิมพ์เอง ถ้าครั้งไหนไม่มีของชิ้นนั้นจริงๆ ผู้ส่งมอบกด "ลบ" รายการนั้นออกเองได้ */
const COMMON_ACCESSORIES = ["สายชาร์จ", "กระเป๋า", "เมาส์ไร้สาย", "อะแดปเตอร์", "สาย HDMI"];

/**
 * รายการของแถมแบบเพิ่ม/ลบได้อิสระ — ใช้ทั้งตอนตั้งค่าเริ่มต้นที่ตัวเครื่อง (Asset.loanAccessories)
 * และตอนส่งมอบต่อใบ (AssetLoan.handoverAccessories) โดย component นี้ไม่รู้ว่าใครเป็นคนเก็บผล
 */
export function LoanAccessoriesEditor({
  items, onChange, readOnly = false,
}: { items: string[]; onChange: (items: string[]) => void; readOnly?: boolean }) {
  const [draft, setDraft] = useState("");
  const suggestions = COMMON_ACCESSORIES.filter((s) => !items.includes(s));

  function add() {
    const v = draft.trim();
    if (!v) return;
    onChange([...items, v]);
    setDraft("");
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
              onClick={() => onChange([...items, s])}
              className="flex items-center gap-1 rounded-lg border border-dashed border-border px-2 py-1 text-2xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
            >
              <Plus className="h-3 w-3" aria-hidden="true" /> {s}
            </button>
          ))}
        </div>
      )}
      {!readOnly && (
        <div className="flex items-center gap-1.5">
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
            placeholder="เช่น สายชาร์จ, กระเป๋า, เมาส์"
            className="h-8 text-xs"
          />
          <button
            type="button"
            onClick={add}
            disabled={!draft.trim()}
            className="flex h-8 shrink-0 items-center gap-1 rounded-lg border border-border px-2.5 text-xs text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> เพิ่ม
          </button>
        </div>
      )}
    </div>
  );
}
