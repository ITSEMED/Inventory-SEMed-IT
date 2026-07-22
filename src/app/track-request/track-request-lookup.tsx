"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search, ArrowRight } from "lucide-react";
import { normalizeTrackToken, formatTrackToken, TRACK_TOKEN_LENGTH } from "@/lib/track-token";

/** ค้นรหัสติดตาม "คำขอเบิกอุปกรณ์" — แยกจากระบบแจ้งซ่อม (routes ไป /track-request/[token]) */
export function TrackRequestLookup() {
  const router = useRouter();
  const [raw, setRaw] = useState("");

  const normalized = normalizeTrackToken(raw);
  const ready = normalized.length === TRACK_TOKEN_LENGTH;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    router.push(`/track-request/${normalized}`);
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <label htmlFor="track-code" className="block text-sm font-medium text-foreground">รหัสติดตามคำขอเบิก</label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input
          id="track-code"
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          placeholder="เช่น TDKQ-VW42"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={12}
          aria-describedby="track-code-hint"
          className="w-full rounded-xl border border-border bg-background/60 py-3 pl-10 pr-3.5 text-base font-mono uppercase tracking-widest text-foreground placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-muted-foreground/60 focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/20"
        />
      </div>
      <p id="track-code-hint" className="text-xs text-muted-foreground">
        รหัส 8 ตัวที่ได้ตอนส่งคำขอเบิก · พิมพ์ตัวเล็กหรือไม่ใส่ขีดก็ได้
        {normalized.length > 0 && !ready && <span className="ml-1 text-amber-600 dark:text-amber-400">(ยังไม่ครบ {TRACK_TOKEN_LENGTH} ตัว)</span>}
        {ready && <span className="ml-1 text-emerald-600 dark:text-emerald-400">→ {formatTrackToken(normalized)}</span>}
      </p>
      <button type="submit" disabled={!ready} className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3.5 text-base font-semibold text-primary-foreground transition-[filter] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60 glow-primary">
        ติดตามสถานะ <ArrowRight className="h-4 w-4" aria-hidden />
      </button>
    </form>
  );
}
