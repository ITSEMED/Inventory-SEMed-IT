"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Activity } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/utils";

const UsageChart = dynamic(() => import("./external-api-usage-chart").then((m) => m.ExternalApiUsageChart), {
  ssr: false,
  loading: () => <div className="h-56 w-full animate-pulse rounded-xl bg-muted/30" />,
});

export type UsageDay = { day: string; keyId: number | null; ok: number; error: number };
export type UsageCall = { id: number; keyId: number | null; method: string; path: string; status: number; durationMs: number; ip: string | null; createdAt: Date };

/**
 * การใช้งาน API ย้อนหลัง 14 วัน + การเรียกล่าสุด (AK3) — กรองตาม key ได้
 * "สำเร็จ" = status < 400 · "ผิดพลาด" = 4xx/5xx (รวม 401 ที่ไม่มี key) · ข้อมูลเก็บ 90 วัน
 */
export function ExternalApiUsageCard({ days, calls, keyNames }: { days: UsageDay[]; calls: UsageCall[]; keyNames: Record<number, string> }) {
  const [filter, setFilter] = useState<string>("all");

  const match = (keyId: number | null) => filter === "all" || (filter === "none" ? keyId == null : keyId === Number(filter));

  // เติมให้ครบ 14 วันเสมอ (วันที่ไม่มีการเรียกต้องเห็นเป็นแท่งศูนย์ ไม่ใช่หายไปจากแกน)
  const series = useMemo(() => {
    const byDay = new Map<string, { ok: number; error: number }>();
    for (const d of days) {
      if (!match(d.keyId)) continue;
      const cur = byDay.get(d.day) ?? { ok: 0, error: 0 };
      cur.ok += d.ok; cur.error += d.error;
      byDay.set(d.day, cur);
    }
    const out: { day: string; label: string; ok: number; error: number }[] = [];
    const today = new Date(Date.now() + 7 * 3600_000); // วันที่ตามเวลาไทย
    for (let i = 13; i >= 0; i--) {
      const dt = new Date(today.getTime() - i * 86400_000);
      const key = dt.toISOString().slice(0, 10);
      const v = byDay.get(key) ?? { ok: 0, error: 0 };
      out.push({ day: key, label: `${Number(key.slice(8, 10))}/${Number(key.slice(5, 7))}`, ...v });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, filter]);

  const total = series.reduce((n, d) => n + d.ok + d.error, 0);
  const errTotal = series.reduce((n, d) => n + d.error, 0);
  const rows = calls.filter((c) => match(c.keyId)).slice(0, 20);

  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-manrope text-sm font-semibold">
            <Activity className="h-4 w-4 text-primary" aria-hidden="true" /> การใช้งาน API ย้อนหลัง 14 วัน
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {total.toLocaleString()} ครั้ง · ผิดพลาด {errTotal.toLocaleString()} ครั้ง · เก็บประวัติ 90 วัน
          </p>
        </div>
        <Select aria-label="กรองตาม key" value={filter} onChange={(e) => setFilter(e.target.value)} className="w-56">
          <option value="all">ทุก key</option>
          {Object.entries(keyNames).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          <option value="none">ไม่ระบุ key (401)</option>
        </Select>
      </div>

      {total === 0 ? (
        <p className="py-6 text-center text-xs text-muted-foreground">ยังไม่มีการเรียก API ในช่วง 14 วันนี้</p>
      ) : (
        <UsageChart series={series} />
      )}

      <div>
        <p className="mb-2 text-xs font-semibold text-foreground">การเรียกล่าสุด</p>
        {rows.length === 0 ? (
          <p className="text-xs text-muted-foreground">ไม่มีรายการ</p>
        ) : (
          <>
            <ul className="space-y-2 md:hidden">
              {rows.map((c) => (
                <li key={c.id} className="rounded-xl border border-border p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <code className="break-all font-semibold text-foreground">{c.method} {c.path}</code>
                    <StatusBadge status={c.status} />
                  </div>
                  <p className="mt-1 text-muted-foreground">
                    {c.keyId != null ? keyNames[c.keyId] ?? `key #${c.keyId}` : "ไม่ระบุ key"} · {c.durationMs} ms · {formatDateTime(c.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto rounded-xl border border-border md:block">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border bg-foreground/[0.03] text-2xs uppercase tracking-wider text-muted-foreground">
                    <th className="px-3 py-1.5 text-left">เวลา</th>
                    <th className="px-3 py-1.5 text-left">Key</th>
                    <th className="px-3 py-1.5 text-left">คำขอ</th>
                    <th className="px-3 py-1.5 text-left">สถานะ</th>
                    <th className="px-3 py-1.5 text-right">ใช้เวลา</th>
                    <th className="px-3 py-1.5 text-left">IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((c) => (
                    <tr key={c.id}>
                      <td className="px-3 py-2 text-muted-foreground">{formatDateTime(c.createdAt)}</td>
                      <td className="px-3 py-2">{c.keyId != null ? keyNames[c.keyId] ?? `key #${c.keyId}` : <span className="text-muted-foreground">ไม่ระบุ key</span>}</td>
                      <td className="px-3 py-2 font-mono">{c.method} {c.path}</td>
                      <td className="px-3 py-2"><StatusBadge status={c.status} /></td>
                      <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{c.durationMs} ms</td>
                      <td className="px-3 py-2 font-mono text-muted-foreground">{c.ip ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </Card>
  );
}

const STATUS_TEXT: Record<number, string> = { 200: "สำเร็จ", 401: "ไม่ผ่านยืนยันตัวตน", 403: "ไม่มีสิทธิ์", 429: "เรียกถี่เกิน", 500: "ระบบผิดพลาด" };

function StatusBadge({ status }: { status: number }) {
  const ok = status < 400;
  return (
    <Badge variant={ok ? "active" : "outline"} className={ok ? "text-2xs" : "border-destructive/40 text-2xs text-destructive"}>
      {status} {STATUS_TEXT[status] ?? ""}
    </Badge>
  );
}
