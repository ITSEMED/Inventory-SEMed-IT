"use client";

import { useRouter } from "next/navigation";

export function FySelector({ value, years }: { value: number; years: number[] }) {
  const router = useRouter();
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground">ปีงบ</span>
      <select
        value={value}
        onChange={(e) => router.push(`/reports/compliance?fy=${e.target.value}`)}
        className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        {years.map((y) => <option key={y} value={y}>{y}</option>)}
      </select>
    </label>
  );
}
