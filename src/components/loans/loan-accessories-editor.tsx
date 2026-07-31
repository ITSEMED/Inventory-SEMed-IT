"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Input } from "@/components/ui/input";

/**
 * รายการของแถมแบบเพิ่ม/ลบได้อิสระ — ใช้ทั้งตอนตั้งค่าเริ่มต้นที่ตัวเครื่อง (Asset.loanAccessories)
 * และตอนส่งมอบต่อใบ (AssetLoan.handoverAccessories) โดย component นี้ไม่รู้ว่าใครเป็นคนเก็บผล
 */
export function LoanAccessoriesEditor({
  items, onChange, readOnly = false,
}: { items: string[]; onChange: (items: string[]) => void; readOnly?: boolean }) {
  const [draft, setDraft] = useState("");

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
