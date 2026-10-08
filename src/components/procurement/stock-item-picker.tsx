"use client";

import { useState, useRef, useEffect } from "react";
import { Check, PackageSearch, X, PackagePlus, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export type PickItem = { id: number; name: string; category: string | null; inStock: boolean; onHand?: number; categoryId?: number | null };
export type PickValue = { stockItemId: number | null; itemDescription: string; custom?: boolean };

/**
 * เลือกอุปกรณ์จากคลัง หรือขอเบิกของที่ไม่มีในคลัง (ต้องกดยืนยัน)
 * - เลือกจากรายการ → ผูก stockItemId (ลิงก์ catalog) + โชว์ ✓
 * - ไม่มีในคลัง → พิมพ์ชื่อ แล้วกดแถว "ยืนยันขอเบิก …" → custom=true + โชว์ป้าย "นอกคลัง"
 * ของหมด (inStock=false) ปกติยังเลือกได้ ติดป้าย "หมด" — ยกเว้นตั้ง disallowOutOfStock (ใช้กับฟอร์มสาธารณะ)
 * ที่ปิดไม่ให้กดเลือกของหมดเลย
 */
export function StockItemPicker({
  items, value, onChange, showOnHand = false, inputClassName, disallowOutOfStock = false,
}: {
  items: PickItem[];
  value: PickValue;
  onChange: (v: PickValue) => void;
  showOnHand?: boolean;
  inputClassName?: string;
  /** ปิดไม่ให้กดเลือกรายการที่ของหมด (public form) — รายการยังโชว์ในลิสต์แต่กดไม่ได้ */
  disallowOutOfStock?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const raw = value.itemDescription.trim();
  const q = raw.toLowerCase();
  // ของที่ยังมีขึ้นก่อนของหมดเสมอ — กันของที่ยังมีหลุดคิว 8 อันดับแรกเพราะบังเอิญเรียงตามตัวอักษรมาทีหลัง
  const byStockThenName = (a: PickItem, b: PickItem) => (b.inStock ? 1 : 0) - (a.inStock ? 1 : 0) || a.name.localeCompare(b.name);
  const matches = (q
    ? items.filter((it) => it.name.toLowerCase().includes(q) || (it.category ?? "").toLowerCase().includes(q))
    : items
  ).slice().sort(byStockThenName).slice(0, 8);
  const exact = items.some((it) => it.name.toLowerCase() === q);
  const showConfirm = raw !== "" && !exact;

  const chosen = value.stockItemId != null || value.custom;

  return (
    <div ref={wrapRef} className="relative">
      <div className="relative">
        <PackageSearch className={cn("pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2", value.custom ? "text-warm" : value.stockItemId != null ? "text-primary" : "text-muted-foreground")} />
        <input
          value={value.itemDescription}
          onChange={(e) => { onChange({ stockItemId: null, itemDescription: e.target.value, custom: false }); setOpen(true); }}
          onFocus={() => setOpen(true)}
          placeholder="เลือกจากคลัง หรือพิมพ์ชื่อของที่ต้องการ"
          className={cn(inputClassName, "w-full pl-9 pr-16")}
        />
        <span className="absolute right-2.5 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
          {value.stockItemId != null && <Check className="h-4 w-4 text-primary" />}
          {value.custom && <span className="rounded-md bg-warm/15 px-1.5 py-0.5 text-2xs font-medium text-warm">นอกคลัง</span>}
          {value.itemDescription
            ? <button type="button" aria-label="ล้าง" onClick={() => onChange({ stockItemId: null, itemDescription: "", custom: false })} className="text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
            : <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />}
        </span>
      </div>

      {open && (
        <div className="absolute z-[120] mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-border bg-card p-1 shadow-[0_20px_50px_-15px_rgba(0,0,0,0.4)]">
          {showConfirm && (
            <button
              type="button"
              onClick={() => { onChange({ stockItemId: null, itemDescription: raw, custom: true }); setOpen(false); }}
              className="mb-1 flex w-full items-center gap-2 rounded-lg border border-warm/30 bg-warm/[0.08] px-3 py-2 text-left hover:bg-warm/[0.14]"
            >
              <PackagePlus className="h-4 w-4 shrink-0 text-warm" />
              <span className="min-w-0 flex-1 text-sm text-foreground">
                ยืนยันขอเบิก <b className="text-warm">“{raw}”</b>
                <span className="block text-2xs text-muted-foreground">ไม่มีในคลัง — IT จะจัดหา/รับเข้าก่อนจ่าย</span>
              </span>
            </button>
          )}
          {matches.length === 0 && !showConfirm && (
            <div className="px-3 py-2.5 text-xs text-muted-foreground">พิมพ์เพื่อค้นหาจากคลัง</div>
          )}
          {matches.map((it) => {
            const selected = it.id === value.stockItemId;
            const blocked = disallowOutOfStock && !it.inStock;
            return (
              <button
                type="button"
                key={it.id}
                disabled={blocked}
                aria-disabled={blocked}
                onClick={() => { if (blocked) return; onChange({ stockItemId: it.id, itemDescription: it.name, custom: false }); setOpen(false); }}
                className={cn("flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left hover:bg-foreground/[0.05]",
                  selected && "bg-primary/[0.08]",
                  blocked && "cursor-not-allowed opacity-50 hover:bg-transparent")}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-foreground">{it.name}</span>
                  {it.category && <span className="block truncate text-2xs text-muted-foreground">{it.category}</span>}
                </span>
                {selected && <Check className="h-4 w-4 shrink-0 text-primary" />}
                {showOnHand ? (
                  <span className={cn("shrink-0 rounded-md px-1.5 py-0.5 text-2xs font-medium tabular-nums",
                    !it.inStock ? "bg-destructive/10 text-destructive"
                    : (it.onHand ?? 0) <= 5 ? "bg-warm/10 text-warm"
                    : "bg-primary/10 text-primary")}>
                    คงเหลือ {it.onHand ?? 0}
                  </span>
                ) : it.inStock ? (
                  <span className="shrink-0 rounded-md border border-primary/40 bg-primary/10 px-1.5 py-0.5 text-2xs font-medium text-primary">มีของ</span>
                ) : (
                  <span className="shrink-0 rounded-md bg-destructive/10 px-1.5 py-0.5 text-2xs font-medium text-destructive">หมด</span>
                )}
              </button>
            );
          })}
        </div>
      )}
      {!chosen && value.itemDescription && !open && (
        <p className="mt-1 text-2xs text-warm">ยังไม่ได้เลือก — กดที่ช่องแล้วเลือกจากคลัง หรือยืนยัน “ขอเบิกนอกคลัง”</p>
      )}
    </div>
  );
}

/**
 * ตัวเลือกของจากคลังแบบธีม nx — ใช้ในฟอร์มเบิกสาธารณะ (.nxsf-stock / .nxsf-menu ใน components/public/nx-public.css)
 * พฤติกรรมเดียวกับ StockItemPicker ข้างบน (เลือกจากคลัง หรือพิมพ์ชื่อแล้วกดยืนยันขอของนอกคลัง)
 * ต่างกันที่หน้าตา และตายตัวสำหรับหน้าสาธารณะ: เลือกของหมดไม่ได้ ไม่บอกยอดคงเหลือ
 */
export function NxStockItemPicker({ items, value, onChange, label }: {
  items: PickItem[];
  value: PickValue;
  onChange: (v: PickValue) => void;
  /** ชื่อของช่องสำหรับโปรแกรมอ่านจอ (แต่ละแถวของฟอร์มมีช่องนี้ของตัวเอง) */
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const raw = value.itemDescription.trim();
  const q = raw.toLowerCase();
  const byStockThenName = (a: PickItem, b: PickItem) => (b.inStock ? 1 : 0) - (a.inStock ? 1 : 0) || a.name.localeCompare(b.name);
  // รายการวางแบบ absolute ใต้ช่อง ไม่มีตัวช่วยหลบขอบจอ — ช่องอยู่ค่อนล่างของจอมือถือแล้วแถวท้ายตกขอบ เลื่อนหน้าให้เห็นทั้งรายการ
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) menuRef.current?.scrollIntoView({ block: "nearest" });
  }, [open]);
  // เลือกแล้ว (ชื่อในช่องคือรายการที่เลือก) เปิดรายการอีกครั้งให้เห็นทั้งคลัง ไม่กรองเหลือรายการเดียว
  const filtering = q !== "" && value.stockItemId == null;
  const matches = (filtering
    ? items.filter((it) => it.name.toLowerCase().includes(q) || (it.category ?? "").toLowerCase().includes(q))
    : items
  ).slice().sort(byStockThenName).slice(0, 30);
  const exact = items.some((it) => it.name.toLowerCase() === q);
  const showConfirm = raw !== "" && !exact && !value.custom;
  const chosen = value.stockItemId != null || value.custom;

  return (
    <div ref={wrapRef} className="nxsf-stock">
      <input
        className="nxsf-in" aria-label={label} role="combobox" aria-expanded={open} aria-autocomplete="list" autoComplete="off"
        value={value.itemDescription}
        onChange={(e) => { onChange({ stockItemId: null, itemDescription: e.target.value, custom: false }); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}
        placeholder="เลือกจากคลัง หรือพิมพ์ชื่อของ"
      />
      <span className="end">
        {value.stockItemId != null && <Check className="ok" aria-hidden="true" />}
        {value.custom && <span className="tag">นอกคลัง</span>}
        {value.itemDescription ? (
          <button type="button" aria-label="ล้างช่องนี้" onClick={() => { onChange({ stockItemId: null, itemDescription: "", custom: false }); setOpen(false); }}>
            <X aria-hidden="true" />
          </button>
        ) : (
          <button type="button" tabIndex={-1} aria-hidden="true" onClick={() => setOpen((o) => !o)}>
            <ChevronDown aria-hidden="true" />
          </button>
        )}
      </span>

      {open && (
        <div ref={menuRef} className="nxsf-menu" role="listbox" aria-label="ของในคลัง">
          {showConfirm && (
            <button type="button" className="new" onClick={() => { onChange({ stockItemId: null, itemDescription: raw, custom: true }); setOpen(false); }}>
              <span>
                <b>ขอ “{raw}”</b>
                <small>ไม่มีในคลัง ฝ่าย IT จัดหาหรือรับเข้าก่อนจ่าย</small>
              </span>
              <PackagePlus aria-hidden="true" />
            </button>
          )}
          {matches.length === 0 && !showConfirm && <p>ไม่มีของในคลัง พิมพ์ชื่อของที่ต้องการได้เลย</p>}
          {matches.map((it) => (
            <button
              type="button" key={it.id} role="option" aria-selected={it.id === value.stockItemId} disabled={!it.inStock}
              onClick={() => { onChange({ stockItemId: it.id, itemDescription: it.name, custom: false }); setOpen(false); }}
            >
              <span>
                <b>{it.name}</b>
                {it.category && <small>{it.category}</small>}
              </span>
              {it.id === value.stockItemId ? <Check aria-hidden="true" /> : !it.inStock ? <em>ของหมด</em> : null}
            </button>
          ))}
        </div>
      )}
      {!chosen && value.itemDescription && !open && (
        <p className="nxsf-help">ยังไม่ได้เลือก กดที่ช่องแล้วเลือกจากคลัง หรือกด “ขอ …” ถ้าไม่มีในคลัง</p>
      )}
    </div>
  );
}
