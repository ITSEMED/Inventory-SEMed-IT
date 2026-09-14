"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Search, ArrowRight, SearchX } from "lucide-react";
import { normalizeTrackToken, formatTrackToken, TRACK_TOKEN_LENGTH } from "@/lib/track-token";
import { resolveTrackToken, type TrackKind } from "@/lib/actions/track-lookup";

const ROUTE_PREFIX: Record<TrackKind, string> = {
  repair: "/track",
  procurement: "/track-request",
  loan: "/track-loan",
  access: "/track-access",
  design: "/track-design",
  idea: "/track-idea",
};

/**
 * ช่องค้นหารหัสติดตามรวม — เดิมผู้แจ้งต้องรู้ก่อนว่าเรื่องของตัวเอง "แจ้งซ่อม/ขอเบิก/ขอยืม" ถึงจะเลือก
 * การ์ดถูก ทั้งที่รหัสหน้าตาเหมือนกันหมด รวมเป็นช่องเดียว ให้ระบบเดาประเภทให้แทน
 */
export function CombinedTrackLookup() {
  const router = useRouter();
  const [raw, setRaw] = useState("");
  const [notFound, setNotFound] = useState(false);
  const [pending, start] = useTransition();

  const normalized = normalizeTrackToken(raw);
  const ready = normalized.length === TRACK_TOKEN_LENGTH;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready || pending) return;
    setNotFound(false);
    start(async () => {
      const result = await resolveTrackToken(normalized);
      if (result.kind) router.push(`${ROUTE_PREFIX[result.kind]}/${normalized}`);
      else setNotFound(true);
    });
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <label htmlFor="track-code" className="block text-sm font-medium text-foreground">รหัสติดตาม</label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input
          id="track-code"
          value={raw}
          onChange={(e) => { setRaw(e.target.value); setNotFound(false); }}
          placeholder="เช่น K7M2-P9X4"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={12}
          aria-describedby="track-code-hint"
          className="w-full rounded-xl border border-border bg-background/60 py-3 pl-10 pr-3.5 text-base font-mono uppercase tracking-widest text-foreground placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-muted-foreground focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/20"
        />
      </div>
      <p id="track-code-hint" className="text-sm text-muted-foreground">
        รหัส 8 ตัวที่ได้ตอนแจ้งซ่อม / แจ้งงานกราฟิก / ขอเบิก / ขอยืม / ขอสิทธิ์ใช้งานระบบ · พิมพ์ตัวเล็กหรือไม่ใส่ขีดก็ได้
        {normalized.length > 0 && !ready && <span className="ml-1 text-warm">(ยังไม่ครบ {TRACK_TOKEN_LENGTH} ตัว)</span>}
        {ready && !notFound && <span className="ml-1 text-primary">→ {formatTrackToken(normalized)}</span>}
      </p>
      {notFound && (
        <p className="flex items-center gap-1.5 rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <SearchX className="h-3.5 w-3.5 shrink-0" aria-hidden /> ไม่พบเรื่องนี้ในระบบ ตรวจสอบรหัสอีกครั้ง
        </p>
      )}
      <button type="submit" disabled={!ready || pending} className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3.5 text-base font-semibold text-primary-foreground transition-[filter] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60 glow-primary">
        {pending ? "กำลังค้นหา…" : <>ติดตามสถานะ <ArrowRight className="h-4 w-4" aria-hidden /></>}
      </button>
    </form>
  );
}
