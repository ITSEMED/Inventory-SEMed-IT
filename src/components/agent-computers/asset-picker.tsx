"use client";

import { useState, useEffect, useRef } from "react";
import { Command } from "cmdk";
import { ChevronsUpDown, Loader2 } from "lucide-react";
import { searchAssetsByCategory } from "@/lib/actions/lookups";

export type AssetHit = { id: number; assetId: string; label: string; serialNo: string | null };

/** ตัวเลือก asset หมวด Computer แบบพิมพ์ค้นหา — mirror ของ EmployeeCombobox
 * แยกออกมาจาก device-asset-link.tsx เดิม (2569-08-26) ให้หน้าผูกทีละหลายเครื่อง (bulk-device-link.tsx)
 * ใช้ตัวเดียวกันได้ */
export function AssetPicker({ onPick, placeholder, triggerClassName }: { onPick: (asset: AssetHit) => void; placeholder?: string; /** หน้าในธีม nx ส่งคลาสปุ่มของธีมมาแทน (ปุ่มเดิมถูก reset ของ .nasx ล้างกรอบ) */ triggerClassName?: string }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<AssetHit[]>([]);
  const [loading, setLoading] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const t = setTimeout(async () => {
      if (!active) return;
      setLoading(true);
      try {
        const r = await searchAssetsByCategory("01", query);
        if (active) setResults(r);
      } catch {
        if (active) setResults([]);
      } finally {
        if (active) setLoading(false);
      }
    }, 200);
    return () => { active = false; clearTimeout(t); };
  }, [query, open]);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  return (
    <div ref={boxRef} className="relative" data-picker-open={open ? "" : undefined}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={triggerClassName ?? "flex h-9 w-full items-center justify-between rounded-xl border border-border bg-card/60 px-3 text-sm text-foreground shadow-sm transition-all hover:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15"}
      >
        <span className={triggerClassName ? undefined : "text-muted-foreground"}>{placeholder ?? "พิมพ์เพื่อค้นหา asset_id / ชื่อเครื่อง / serial..."}</span>
        <ChevronsUpDown className="h-3.5 w-3.5 text-muted-foreground" />
      </button>
      {open && (
        <div className="absolute z-50 mt-1 w-full overflow-hidden rounded-xl border border-border bg-card shadow-xl">
          <Command shouldFilter={false}>
            <div className="border-b border-border px-3">
              <Command.Input
                value={query}
                onValueChange={setQuery}
                placeholder="เช่น 11001005 หรือชื่อเครื่อง..."
                className="h-9 w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
              />
            </div>
            <Command.List className="max-h-56 overflow-y-auto p-1">
              {loading && (
                <div className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> กำลังค้นหา...
                </div>
              )}
              {!loading && results.length === 0 && (
                <div className="px-3 py-2 text-xs text-muted-foreground">ไม่พบ asset หมวดคอมพิวเตอร์ที่ตรงกับที่ค้นหา</div>
              )}
              {results.map((a) => (
                <Command.Item
                  key={a.id}
                  value={String(a.id)}
                  onSelect={() => { onPick(a); setOpen(false); setQuery(""); }}
                  className="flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-sm text-foreground data-[selected=true]:bg-primary/10"
                >
                  <div>
                    <p className="font-medium">{a.assetId} <span className="font-normal text-muted-foreground">{a.label}</span></p>
                    {a.serialNo && <p className="font-mono text-xs text-muted-foreground">SN: {a.serialNo}</p>}
                  </div>
                </Command.Item>
              ))}
            </Command.List>
          </Command>
        </div>
      )}
    </div>
  );
}
