"use client";

import { Card } from "@/components/ui/card";
import { HardDrive, Database } from "lucide-react";
import type { StorageUsage } from "@/lib/storage-usage";
import { CHART_COLOR } from "@/lib/chart-palette";

function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 B";
  const u = ["B", "KB", "MB", "GB"];
  const i = Math.min(u.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${u[i]}`;
}

const BAR = [CHART_COLOR.primary, CHART_COLOR.violet, CHART_COLOR.warm, CHART_COLOR.primarySoft, CHART_COLOR.subtle];

export function StorageUsageView({ usage }: { usage: StorageUsage }) {
  const pct = Math.min(100, (usage.totalBytes / usage.quotaBytes) * 100);
  const near = pct >= 80;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* สรุปรวม */}
      <Card className="p-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary dark:bg-transparent dark:bg-gradient-to-br dark:from-primary/25 dark:to-violet/5 dark:shadow-[0_0_16px_-4px_hsl(var(--primary)/0.5)]">
              <HardDrive className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs uppercase tracking-wider text-muted-foreground">การใช้พื้นที่รวม</p>
              <p className="font-manrope text-2xl font-bold tabular-nums text-foreground">
                {formatBytes(usage.totalBytes)} <span className="text-sm font-normal text-muted-foreground">/ 1 GB</span>
              </p>
            </div>
          </div>
          <span className={`rounded-full border px-3 py-1 text-xs font-semibold tabular-nums ${near ? "border-warm/40 bg-warm/10 text-warm" : "border-primary/30 bg-primary/10 text-primary"}`}>
            {pct.toFixed(1)}%
          </span>
        </div>
        <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-foreground/[0.06]">
          <div
            className="h-full rounded-full transition-all"
            style={{ width: `${pct}%`, background: near ? `linear-gradient(90deg,${CHART_COLOR.warm},${CHART_COLOR.warm})` : `linear-gradient(90deg,${CHART_COLOR.primary},${CHART_COLOR.violet})` }}
          />
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          {usage.totalFiles.toLocaleString("th-TH")} ไฟล์ · เหลือพื้นที่ {formatBytes(usage.quotaBytes - usage.totalBytes)}
          {near && <span className="ml-1 text-warm">— ใกล้เต็ม ควรเก็บกวาด/ลดไฟล์</span>}
        </p>
      </Card>

      {/* แยกตามหมวด */}
      <Card className="hairline-top overflow-hidden">
        <div className="border-b border-border px-5 py-4">
          <p className="font-manrope text-sm font-semibold text-foreground">แยกตามหมวด</p>
          <p className="text-xs text-muted-foreground">ขนาด + จำนวนไฟล์ในแต่ละกลุ่ม</p>
        </div>
        <div className="divide-y divide-border">
          {usage.rows.map((r, i) => {
            const rp = usage.totalBytes > 0 ? (r.bytes / usage.totalBytes) * 100 : 0;
            return (
              <div key={r.key} className="px-5 py-3">
                <div className="mb-1.5 flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 text-sm text-foreground">
                    {r.key === "backups" ? <Database className="h-3.5 w-3.5 text-muted-foreground" /> : <span className="h-2.5 w-2.5 rounded-sm" style={{ background: BAR[i % BAR.length] }} />}
                    {r.label}
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                    <span className="font-semibold text-foreground">{formatBytes(r.bytes)}</span> · {r.files.toLocaleString("th-TH")} ไฟล์
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-foreground/[0.05]">
                  <div className="h-full rounded-full" style={{ width: `${rp}%`, background: BAR[i % BAR.length] }} />
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <p className="text-center text-xs text-muted-foreground">
        รูปถูกบีบอัดอัตโนมัติ (WebP) · ระบบเก็บกวาดไฟล์กำพร้า + จำกัด backup ให้อัตโนมัติทุกสัปดาห์
      </p>
    </div>
  );
}
