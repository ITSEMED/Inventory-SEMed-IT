"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { searchAssetsAny } from "@/lib/actions/lookups";

export type AssetHit = {
  id: number;
  assetId: string;
  label: string;
  category: string;
  status: string;
  user: string | null;
  needsDisposal: boolean;
};

// เกิน 30 แถวค่อย virtualize — browse-by-category บางหมวด (เช่นคอมพิวเตอร์ ~219 ตัว) เปิดมาแล้ว
// scroll หนักถ้า render ทุก DOM node พร้อมกัน แต่ list สั้นๆ ไม่คุ้มความซับซ้อนของ virtualizer
const VIRTUALIZE_THRESHOLD = 30;
const ROW_HEIGHT = 52;

/**
 * ช่องค้นหา+เลือกอุปกรณ์ ใช้ร่วมกัน 4 จุด (แจ้งชำรุด/นัด PM/รับของเก่าตอนเบิกทดแทน/แปลงคำร้องซ่อมเป็นใบซ่อม)
 * เดิมแต่ละจุด copy fetch+list logic ของตัวเอง และ searchAssetsAny ตัดผลลัพธ์ที่ take:25 เสมอ
 * โดยไม่มีสัญญาณให้ผู้ใช้รู้ — โหมด browse (categoryId + ไม่พิมพ์ query) จึงต้องขอ limit สูงกว่ามาก
 * แล้ว virtualize รายการแทน เพราะปัดข้อมูลออกไม่ได้ (ผู้ใช้ต้องเห็น "ทั้งหมด" ได้จริงตามที่ label สัญญา)
 */
export function AssetPicker({
  categoryId,
  includeInactive = false,
  browseWhenEmpty = false,
  minQueryLength = 2,
  placeholder = "Asset ID, ชื่อ, serial, ผู้ใช้...",
  autoFocus = false,
  onPick,
  renderMeta,
  className,
}: {
  categoryId?: number;
  includeInactive?: boolean;
  /** true = categoryId ตั้งไว้แล้ว query ว่างได้ ("ไม่พิมพ์ = แสดงทั้งหมด") */
  browseWhenEmpty?: boolean;
  minQueryLength?: number;
  placeholder?: string;
  autoFocus?: boolean;
  onPick: (asset: AssetHit) => void;
  /** สรุปข้อมูลเสริมต่อแถว เช่น badge สถานะยกเลิก/ชิปปลายทางทดแทน — ดีฟอลต์โชว์หมวด+ผู้ใช้ */
  renderMeta?: (asset: AssetHit) => React.ReactNode;
  className?: string;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<AssetHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const canBrowseEmpty = browseWhenEmpty && !!categoryId;

  useEffect(() => {
    const term = query.trim();
    if (term.length < minQueryLength && !(canBrowseEmpty && term.length === 0)) {
      setResults([]);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    const t = setTimeout(async () => {
      const r = await searchAssetsAny(term, {
        includeInactive,
        categoryId,
        limit: canBrowseEmpty && term.length === 0 ? 500 : 25,
      });
      if (active) { setResults(r); setLoading(false); setActiveIndex(-1); }
    }, 200);
    return () => { active = false; clearTimeout(t); };
  }, [query, categoryId, includeInactive, canBrowseEmpty, minQueryLength]);

  const listRef = useRef<HTMLDivElement>(null);
  const shouldVirtualize = results.length > VIRTUALIZE_THRESHOLD;
  const virtualizer = useVirtualizer({
    count: results.length,
    getScrollElement: () => listRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 8,
  });

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (results.length === 0) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActiveIndex((i) => (i + 1) % results.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActiveIndex((i) => (i <= 0 ? results.length - 1 : i - 1)); }
    else if (e.key === "Enter" && activeIndex >= 0) { e.preventDefault(); onPick(results[activeIndex]); }
  }

  const showList = query.trim().length >= minQueryLength || canBrowseEmpty;
  const rows = useMemo(() => results, [results]);

  return (
    <div className={className}>
      <Input
        role="combobox"
        aria-expanded={showList}
        aria-autocomplete="list"
        aria-activedescendant={activeIndex >= 0 ? `asset-picker-option-${activeIndex}` : undefined}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        autoFocus={autoFocus}
      />
      {showList && (
        <div ref={listRef} className="mt-1 max-h-56 overflow-y-auto rounded-xl border border-border">
          {loading && (
            <div className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> กำลังค้นหา...
            </div>
          )}
          {!loading && rows.length === 0 && (
            <div className="px-3 py-2 text-xs text-muted-foreground">ไม่พบอุปกรณ์</div>
          )}
          {!loading && rows.length > 0 && (
            <div style={shouldVirtualize ? { height: virtualizer.getTotalSize(), position: "relative" } : undefined}>
              {(shouldVirtualize ? virtualizer.getVirtualItems() : rows.map((_, i) => ({ index: i, key: i, start: i * ROW_HEIGHT }))).map((v) => {
                const r = rows[v.index];
                return (
                  <button
                    key={r.id}
                    id={`asset-picker-option-${v.index}`}
                    type="button"
                    role="option"
                    aria-selected={v.index === activeIndex}
                    onClick={() => onPick(r)}
                    style={shouldVirtualize ? { position: "absolute", top: 0, left: 0, width: "100%", height: ROW_HEIGHT, transform: `translateY(${v.start}px)` } : undefined}
                    className={cn(
                      "flex w-full flex-col items-start gap-0.5 border-b border-border px-3 py-2 text-left last:border-0",
                      v.index === activeIndex ? "bg-foreground/[0.06]" : "hover:bg-foreground/[0.04]"
                    )}
                  >
                    <span><span className="font-mono text-xs text-primary">{r.assetId}</span> <span className="text-xs text-muted-foreground">{r.label}</span></span>
                    <span className="text-2xs text-muted-foreground/80">
                      {renderMeta ? renderMeta(r) : <>{r.category}{r.user ? ` · ${r.user}` : ""}</>}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
