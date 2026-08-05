"use client";

import { Card } from "@/components/ui/card";
import { ShieldCheck, AlertTriangle, Info, AlertOctagon } from "lucide-react";

const BAND_STYLE: Record<string, string> = {
  good: "text-emerald-400 border-emerald-500/30 bg-emerald-500/10",
  warn: "text-amber-400 border-amber-500/30 bg-amber-500/10",
  bad: "text-red-400 border-red-500/30 bg-red-500/10",
};
const BAND_LABEL: Record<string, string> = { good: "ดี", warn: "ควรปรับปรุง", bad: "ต้องแก้ด่วน" };

export function HealthSummary({
  score, band, counts,
}: {
  score: number;
  band: "good" | "warn" | "bad";
  counts: { critical: number; warning: number; info: number };
}) {
  const chips = [
    { key: "critical", label: "รุนแรง", n: counts.critical, icon: AlertOctagon, cls: "text-red-400" },
    { key: "warning", label: "เตือน", n: counts.warning, icon: AlertTriangle, cls: "text-amber-400" },
    { key: "info", label: "ควรเก็บให้ครบ", n: counts.info, icon: Info, cls: "text-sky-400" },
  ] as const;

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-[auto_minmax(0,1fr)]">
      <Card className={`flex flex-col items-center justify-center rounded-[22px] border p-6 ${BAND_STYLE[band]}`}>
        <ShieldCheck className="mb-1 h-5 w-5" aria-hidden />
        <span className="font-manrope text-4xl font-bold tabular-nums">{score}%</span>
        <span className="mt-1 text-xs font-semibold">สุขภาพข้อมูล · {BAND_LABEL[band]}</span>
      </Card>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {chips.map((c) => (
          <a key={c.key} href={`#sev-${c.key}`} className="surface surface-interactive flex min-w-0 flex-col justify-center rounded-[22px] p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
            <span className={`flex min-w-0 items-center gap-1.5 text-xs font-medium ${c.cls}`}>
              <c.icon className="h-4 w-4 shrink-0" aria-hidden /> <span className="truncate">{c.label}</span>
            </span>
            <span className="mt-1 font-manrope text-2xl font-bold tabular-nums text-foreground">{c.n.toLocaleString()}</span>
          </a>
        ))}
      </div>
    </div>
  );
}
