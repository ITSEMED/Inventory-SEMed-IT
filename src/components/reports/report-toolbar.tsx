"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Printer, Calendar } from "lucide-react";
import { PERIOD_LABEL } from "@/lib/report-range";

/** แถบเลือกช่วงเวลา + ปุ่มพิมพ์/บันทึก PDF (ซ่อนตอนพิมพ์ด้วย .no-print) */
export function ReportToolbar({ basePath, period, from, to }: {
  basePath: string; period: string; from?: string; to?: string;
}) {
  const router = useRouter();
  const [cf, setCf] = useState(from ?? "");
  const [ct, setCt] = useState(to ?? "");
  const go = (p: string, extra = "") => router.push(`${basePath}?period=${p}${extra}`);

  return (
    <div className="no-print flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card/50 p-3">
      <span className="mr-1 text-xs font-medium text-muted-foreground">ช่วงเวลา</span>
      {(["today", "week", "month", "year"] as const).map((p) => (
        <button key={p} onClick={() => go(p)}
          className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${period === p ? "border-primary/40 bg-primary/10 text-primary" : "border-border bg-card/50 text-muted-foreground hover:text-foreground"}`}>
          {PERIOD_LABEL[p]}
        </button>
      ))}
      <div className="flex items-center gap-1.5 rounded-lg border border-border px-2 py-1">
        <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
        <input type="date" value={cf} onChange={(e) => setCf(e.target.value)} className="bg-transparent text-xs text-foreground outline-none" />
        <span className="text-xs text-muted-foreground">–</span>
        <input type="date" value={ct} onChange={(e) => setCt(e.target.value)} className="bg-transparent text-xs text-foreground outline-none" />
        <button onClick={() => cf && ct && go("custom", `&from=${cf}&to=${ct}`)}
          className={`rounded px-2 py-0.5 text-xs font-medium ${period === "custom" ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground"}`}>ใช้</button>
      </div>
      <button onClick={() => window.print()}
        className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:brightness-110">
        <Printer className="h-3.5 w-3.5" /> พิมพ์ / บันทึก PDF
      </button>
    </div>
  );
}
