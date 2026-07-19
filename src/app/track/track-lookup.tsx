"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search, ArrowRight } from "lucide-react";

export function TrackLookup() {
  const router = useRouter();
  const [no, setNo] = useState("");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = no.trim();
    if (!v) return;
    router.push(`/track/${encodeURIComponent(v)}`);
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <label htmlFor="track-no" className="block text-sm font-medium text-foreground">เลขที่คำร้อง</label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input
          id="track-no"
          value={no}
          onChange={(e) => setNo(e.target.value)}
          placeholder="เช่น RQ-20260720-1234"
          autoComplete="off"
          spellCheck={false}
          className="w-full rounded-xl border border-border bg-background/60 py-3 pl-10 pr-3.5 text-base font-mono text-foreground placeholder:font-sans placeholder:text-muted-foreground/60 focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/20"
        />
      </div>
      <p className="text-[11px] text-muted-foreground">เลขที่คำร้องอยู่ในข้อความยืนยันตอนแจ้งปัญหา (ขึ้นต้นด้วย RQ-)</p>
      <button type="submit" disabled={!no.trim()} className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3.5 text-base font-semibold text-primary-foreground transition-[filter] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60 glow-primary">
        ติดตามสถานะ <ArrowRight className="h-4 w-4" aria-hidden />
      </button>
    </form>
  );
}
