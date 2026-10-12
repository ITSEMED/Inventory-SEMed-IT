"use client";

import { useId, useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { filterVendorSuggestions, type VendorSuggestion } from "@/lib/price-compare/price-compare-view.pure";

const SOURCE_LABEL: Record<VendorSuggestion["source"], string> = { register: "ทะเบียนผู้ขาย", past: "เคยเสนอราคา" };
/** แสดงครั้งละไม่เกินนี้ — พิมพ์เพิ่มเพื่อกรองให้แคบลง */
const MAX_SHOWN = 30;

/**
 * ช่อง "ชื่อร้าน" ที่มีรายการแนะนำจากทะเบียนผู้ขายและร้านที่เคยเสนอราคา — ยังเป็นช่องพิมพ์อิสระ (ADR 0022)
 * เลือกจากรายการ = เติมชื่อให้เท่านั้น ไม่ผูกร้านกับทะเบียน · ร้านใหม่พิมพ์ชื่อแล้วไปต่อได้เลย
 * วางใน <Field> เสมอ (Input รับ id/aria จาก Field เอง) · ลูกศรขึ้นลง + Enter เลือก · Esc ปิดรายการโดยไม่ปิดหน้าต่าง
 */
export function VendorNameField({ value, onChange, suggestions }: {
  value: string;
  onChange: (name: string) => void;
  suggestions: VendorSuggestion[];
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const matches = useMemo(() => filterVendorSuggestions(suggestions, value).slice(0, MAX_SHOWN), [suggestions, value]);
  const showList = open && suggestions.length > 0;

  function pick(s: VendorSuggestion) {
    onChange(s.name);
    setOpen(false);
    setActive(-1);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) { setOpen(true); return; }
      if (!matches.length) return;
      setActive((i) => (e.key === "ArrowDown" ? (i + 1) % matches.length : (i <= 0 ? matches.length : i) - 1));
    } else if (e.key === "Enter" && showList && active >= 0 && matches[active]) {
      e.preventDefault(); // ไม่ส่งฟอร์มทั้งใบ
      pick(matches[active]);
    } else if (e.key === "Escape" && showList) {
      e.preventDefault();
      e.stopPropagation(); // ปิดแค่รายการ ไม่ปิดหน้าต่าง
      setOpen(false);
    }
  }

  return (
    <div className="relative">
      <Input
        value={value} maxLength={200} autoComplete="off" placeholder="พิมพ์เพื่อค้นหา หรือพิมพ์ชื่อร้านใหม่"
        role="combobox" aria-autocomplete="list" aria-expanded={showList} aria-controls={listId}
        aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
        onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(-1); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
      />
      {showList && (
        <ul id={listId} role="listbox" aria-label="ร้านที่แนะนำ"
          className="absolute inset-x-0 top-full z-20 mt-1.5 max-h-64 overflow-y-auto rounded-2xl border border-input bg-card p-1.5 shadow-lg">
          {matches.length === 0 && (
            <li className="px-3 py-2.5 text-xs text-muted-foreground">ไม่มีในรายชื่อ ใช้ “{value.trim()}” เป็นร้านใหม่ได้เลย</li>
          )}
          {matches.map((s, i) => (
            // onMouseDown กัน blur ของช่องกรอก (ไม่งั้นรายการหายก่อน click ทำงาน)
            <li key={s.name} id={`${listId}-${i}`} role="option" aria-selected={i === active}
              className={`flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-1.5 text-sm text-foreground ${i === active ? "bg-muted" : "hover:bg-muted/60"}`}
              onMouseDown={(e) => e.preventDefault()} onClick={() => pick(s)}>
              <span className="min-w-0 break-words">{s.name}</span>
              <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${s.blacklisted ? "border-destructive/50 text-destructive" : "border-border text-muted-foreground"}`}>
                {s.blacklisted ? "บัญชีดำ" : SOURCE_LABEL[s.source]}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
