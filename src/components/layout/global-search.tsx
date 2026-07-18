"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Search, Loader2 } from "lucide-react";
import { searchAll } from "@/lib/actions/lookups";

type Result = { assetId: string; label: string; category: string };

export function GlobalSearch() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (q.trim().length < 1) { setResults([]); return; }
    let active = true;
    setLoading(true);
    const t = setTimeout(async () => {
      const r = await searchAll(q);
      if (active) { setResults(r); setLoading(false); setOpen(true); }
    }, 220);
    return () => { active = false; clearTimeout(t); };
  }, [q]);

  useEffect(() => {
    function onClick(e: MouseEvent) { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  function go(assetId: string) { setOpen(false); setQ(""); router.push(`/assets/item/${assetId}`); }

  return (
    <div ref={boxRef} className="relative hidden md:block">
      <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onFocus={() => results.length && setOpen(true)}
        onKeyDown={(e) => { if (e.key === "Enter" && results[0]) go(results[0].assetId); }}
        aria-label="ค้นหาอุปกรณ์"
        type="search"
        placeholder="ค้นหาอุปกรณ์ รหัส Asset, serial, ผู้ใช้..."
        className="h-9 w-72 rounded-xl border border-border bg-card/60 pl-9 pr-8 text-xs text-foreground placeholder:text-muted-foreground/70 backdrop-blur-sm transition-all focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15 focus:shadow-[0_0_20px_-6px_hsl(var(--primary)/0.55)]"
      />
      {loading && <Loader2 className="absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-muted-foreground" />}
      {open && results.length > 0 && (
        <div className="surface absolute z-50 mt-1 max-h-80 w-96 overflow-y-auto rounded-xl shadow-[0_20px_60px_-16px_rgba(0,0,0,0.7),0_0_36px_-14px_hsl(var(--primary)/0.4)]">
          {results.map((r) => (
            <button key={r.assetId} onClick={() => go(r.assetId)} className="flex w-full items-center justify-between border-b border-border px-3 py-2 text-left last:border-0 hover:bg-foreground/[0.04]">
              <span><span className="font-mono text-xs text-primary">{r.assetId}</span> <span className="text-[11px] text-muted-foreground">{r.label}</span></span>
              <span className="shrink-0 text-[10px] text-muted-foreground">{r.category}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
