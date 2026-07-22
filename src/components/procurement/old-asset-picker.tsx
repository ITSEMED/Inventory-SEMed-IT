"use client";

import { useState, useEffect } from "react";
import { Loader2, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { searchAssetsAny } from "@/lib/actions/lookups";

export type OldAssetHit = { id: number; assetId: string; label: string; category: string; status: string; user: string | null };

/**
 * เลือกอุปกรณ์เดิม (กรณีทดแทนของเสีย) — ค้นด้วย Asset ID / SN / ชื่อผู้ใช้ (สแกนบาร์โค้ดได้)
 * ใช้ searchAssetsAny → ค้นทุกเครื่องที่ยังใช้งาน ไม่ต้องพึ่งว่าผู้ขอมี asset ผูกอยู่หรือไม่
 */
export function OldAssetPicker({
  value, onChange, queryPrefill = "", dispositionLabel,
}: {
  value: OldAssetHit | null;
  onChange: (a: OldAssetHit | null) => void;
  queryPrefill?: string;
  dispositionLabel?: string;
}) {
  const [query, setQuery] = useState(queryPrefill);
  const [results, setResults] = useState<OldAssetHit[]>([]);
  const [loading, setLoading] = useState(false);

  // ค้นเฉพาะเมื่อผู้ใช้พิมพ์ (>=2 ตัว) — ไม่ auto-dump รายการทั้งหมด ให้ IT เลือกเอง
  useEffect(() => {
    if (value) return;
    const term = query.trim();
    if (term.length < 2) { setResults([]); setLoading(false); return; }
    let active = true;
    setLoading(true);
    const t = setTimeout(async () => {
      const r = await searchAssetsAny(term);
      if (active) { setResults(r); setLoading(false); }
    }, 250);
    return () => { active = false; clearTimeout(t); };
  }, [query, value]);

  if (value) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-2.5 py-1.5">
        <span className="min-w-0 flex-1 truncate text-xs"><span className="font-mono text-primary">{value.assetId}</span> <span className="text-muted-foreground">{value.label}</span></span>
        {dispositionLabel && <span className="shrink-0 text-2xs text-amber-600 dark:text-amber-400">→ {dispositionLabel}</span>}
        <button type="button" aria-label="เอาของเก่าออก" onClick={() => onChange(null)} className="shrink-0 text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
      </div>
    );
  }

  return (
    <>
      <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="พิมพ์/สแกนเพื่อค้น: Asset ID, SN, ชื่อผู้ใช้..." autoFocus />
      {query.trim().length >= 2 && (
      <div className="mt-1 max-h-40 overflow-y-auto rounded-lg border border-border bg-card">
        {loading && <div className="flex items-center gap-2 px-2.5 py-1.5 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" /> ค้นหา...</div>}
        {!loading && results.length === 0 && <div className="px-2.5 py-1.5 text-xs text-muted-foreground">ไม่พบอุปกรณ์ — ลองค้นด้วย Asset ID หรือ SN</div>}
        {results.map((r) => (
          <button type="button" key={r.id} onClick={() => onChange(r)} className="flex w-full items-center gap-2 border-b border-border px-2.5 py-1.5 text-left last:border-0 hover:bg-foreground/[0.04]">
            <span className="min-w-0 flex-1 truncate text-xs"><span className="font-mono text-primary">{r.assetId}</span> <span className="text-muted-foreground">{r.label}</span>{r.user ? <span className="text-muted-foreground/70"> · {r.user}</span> : null}</span>
            <span className="shrink-0 text-2xs text-muted-foreground/70">{r.category}</span>
          </button>
        ))}
      </div>
      )}
      {query.trim().length < 2 && <p className="mt-1 text-2xs text-muted-foreground">พิมพ์อย่างน้อย 2 ตัวอักษรเพื่อค้นหา แล้วเลือกจากรายการ</p>}
    </>
  );
}
