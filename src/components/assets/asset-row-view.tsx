"use client";

import Link from "next/link";
import { cn, TH_TIME_ZONE } from "@/lib/utils";
import { Shield, ShieldOff } from "lucide-react";
import { StatusBadge } from "./asset-table-shared";
import { AssetActions } from "./asset-actions";
import type { AssetRow } from "./asset-list-table";
import { isExpired } from "./asset-row-config";
import type { Chip, RowConfig } from "./asset-row-config";
import type { Column, ViewCtx } from "@/components/ui/data-table";

/**
 * คีย์ที่โครง 5 ช่องของแถวแสดงเองอยู่แล้ว — ไม่เอามาทำชิปซ้ำ
 * (`actions` คือปุ่มจัดการ ไม่ใช่ข้อมูล)
 */
const ROW_BASE_KEYS = new Set(["assetId", "brand", "assignedEmployee", "department", "status", "warrantyEnd", "actions"]);

/**
 * แถวนี้มีค่าให้แสดงในคอลัมน์นั้นจริงไหม
 *
 * `render` ของหลายคอลัมน์คืน "-" เมื่อไม่มีข้อมูล ซึ่งพอเอามาทำชิปจะได้ "จอที่ผูก -" โผล่ทุกแถว
 * ใช้ `filterText` ตัดสินแทน (คอลัมน์ที่มีมันคืน "" เมื่อว่าง) — คอลัมน์ที่ไม่มี filterText
 * ให้แสดงเสมอ เพราะ render ของมันสื่อความหมายเองอยู่แล้ว (เช่น "ซ่อม → ยังไม่เคยซ่อม")
 */
export function hasValue(col: Column<AssetRow>, r: AssetRow): boolean {
  if (!col.filterText) return true;
  return col.filterText(r).trim() !== "";
}

export const ASSET_ROW_GRID = "grid grid-cols-[32px_minmax(0,1.5fr)_minmax(0,2.2fr)_minmax(0,1.8fr)_minmax(0,1fr)_minmax(0,1.9fr)] items-center gap-4";

const CHIP_TONE: Record<Chip["tone"], string> = {
  neutral: "border-border bg-muted text-muted-foreground",
  good: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  bad: "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400",
};

/** สีแถบซ้าย = สีสถานะ (ผูกกับ statusConfig เดิม) เรืองแสงด้วย currentColor */
const STATUS_BAR: Record<string, string> = {
  active: "bg-emerald-500 text-emerald-500",
  spare: "bg-sky-500 text-sky-500",
  repair: "bg-amber-500 text-amber-500",
  retired: "bg-zinc-500 text-zinc-500",
  lost: "bg-red-500 text-red-500",
};

interface Props {
  rows: AssetRow[];
  ctx: ViewCtx<AssetRow>;
  config: RowConfig;
  departments: { id: number; name: string }[];
  revalidatePath: string;
  /** ชุดคอลัมน์เดียวกับมุมมองตาราง — คอลัมน์ที่ผู้ใช้เปิดเพิ่มจะโผล่เป็นชิปใต้ชื่ออุปกรณ์ */
  columns: Column<AssetRow>[];
  /** เวลาจาก server — ห้ามเรียก Date.now() ในนี้ (SSR กับ hydrate จะได้คนละค่า → React #418) */
  nowMs: number;
}

const HEAD = ["ASSET ID", "อุปกรณ์", "ผู้ใช้งาน / แผนก", "สถานะ", "ประกัน · จัดการ"];

export function AssetRowView({ rows, ctx, config, departments, revalidatePath, columns, nowMs }: Props) {
  // คอลัมน์ที่ผู้ใช้เปิดไว้แต่โครงแถวยังไม่ได้แสดง — เดิมเมนู "คอลัมน์" ไม่มีผลกับมุมมองนี้เลย
  // (ติ๊กแล้วเงียบ ไม่มีอะไรขึ้น) เพราะแถว hardcode 5 ช่องไว้ตายตัว
  const extraCols = columns.filter(
    (c) => ctx.visibleKeys.has(c.key) && !ROW_BASE_KEYS.has(c.key) && !config.covered.includes(c.key)
  );
  return (
    <div className="hidden min-[1000px]:block">
      <div className={cn(ASSET_ROW_GRID, "px-3 pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground")}>
        <span className="flex items-center">
          <input type="checkbox" checked={ctx.allSelected(rows)} onChange={() => ctx.toggleAll(rows)}
            aria-label="เลือกทุกอุปกรณ์ในหน้านี้"
            className="h-4 w-4 cursor-pointer rounded border-muted-foreground/40 accent-primary" />
        </span>
        {HEAD.map((h) => <span key={h}>{h}</span>)}
      </div>
      <div>
        {rows.map((r) => (
          <AssetRow key={r.id} r={r} ctx={ctx} config={config} departments={departments} revalidatePath={revalidatePath} extraCols={extraCols} nowMs={nowMs} />
        ))}
      </div>
    </div>
  );
}

function AssetRow({ r, ctx, config, departments, revalidatePath, extraCols, nowMs }: { r: AssetRow; ctx: ViewCtx<AssetRow>; config: RowConfig; departments: { id: number; name: string }[]; revalidatePath: string; extraCols: Column<AssetRow>[]; nowMs: number }) {
  const selected = ctx.selected.has(r.id);
  const badge = config.typeBadge?.(r) ?? null;
  const chips = config.chips(r, nowMs);
  const warExpired = isExpired(r.warrantyEnd, nowMs);

  return (
    <div className={cn(ASSET_ROW_GRID, "relative rounded-xl border-b border-border/50 px-3 py-3 transition-colors",
      selected ? "bg-primary/[0.06]" : "hover:bg-muted/40")}>
      {/* ปุ่มโปร่งใสทับทั้งแถว = คลิกที่ไหนก็เปิดหน้ารายละเอียด, Tab เข้าถึงได้ */}
      <Link href={`/assets/item/${r.assetId}`} aria-label={`เปิดรายละเอียด ${r.assetId}`}
        className="absolute inset-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/45" />

      <span className="relative z-10 flex items-center">
        <input type="checkbox" checked={selected} onChange={() => ctx.toggle(r.id)}
          aria-label={`เลือก ${r.assetId}`}
          className="h-4 w-4 cursor-pointer rounded border-muted-foreground/40 accent-primary" />
      </span>

      {/* ASSET ID + badge ชนิด */}
      <div className="pointer-events-none relative flex min-w-0 items-stretch gap-3">
        <span className={cn("w-[3px] shrink-0 rounded-full shadow-[0_0_8px_currentColor]", STATUS_BAR[r.status] ?? STATUS_BAR.spare)} />
        <div className="min-w-0">
          <div className="font-mono text-xs font-medium text-primary">{r.assetId}</div>
          {badge && <span className="mt-0.5 inline-block rounded-md border border-border bg-muted px-1.5 text-2xs text-muted-foreground">{badge}</span>}
        </div>
      </div>

      {/* อุปกรณ์ */}
      <div className="pointer-events-none relative min-w-0">
        <div className="truncate text-xs font-semibold text-foreground">{r.brand ?? "—"} <span className="font-normal text-muted-foreground">{r.series ?? ""}</span></div>
        <div className="mt-1 flex flex-wrap items-center gap-1">
          {chips.map((c, i) => (
            <span key={i} className={cn("inline-flex items-center gap-0.5 rounded-md border px-1.5 text-2xs", CHIP_TONE[c.tone])}>
              {c.label === "EDR" && <Shield className="h-2.5 w-2.5" />}
              {c.label === "ไม่มี EDR" && <ShieldOff className="h-2.5 w-2.5" />}
              {c.label}
            </span>
          ))}
          {/* คอลัมน์ที่เปิดเพิ่มจากเมนู "คอลัมน์" — ใช้ col.render ตัวเดียวกับมุมมองตาราง
              จึงไม่มีทางแสดงคนละค่ากัน และคอลัมน์ที่เพิ่มทีหลังขึ้นเองโดยไม่ต้องแก้ที่นี่ */}
          {extraCols.filter((col) => hasValue(col, r)).map((col) => (
            <span key={col.key} className="inline-flex max-w-full items-center gap-1 rounded-md border border-border bg-muted/60 px-1.5 text-2xs text-muted-foreground">
              <span className="shrink-0 opacity-70">{col.label}</span>
              <span className="min-w-0 truncate text-foreground/90">{col.render(r)}</span>
            </span>
          ))}
        </div>
      </div>

      {/* ผู้ใช้งาน / แผนก */}
      <div className="pointer-events-none relative min-w-0">
        {r.assignedEmployee ? (
          <div className="truncate text-xs text-foreground">{r.assignedEmployee.fullName}</div>
        ) : (
          <div className="truncate text-xs text-muted-foreground/70">— ยังไม่ผูกผู้ใช้</div>
        )}
        <div className="truncate text-2xs text-muted-foreground">{r.department?.name ?? ""}</div>
      </div>

      {/* สถานะ */}
      <div className="pointer-events-none relative"><StatusBadge status={r.status} /></div>

      {/* ประกัน · จัดการ */}
      <div className="relative z-10 flex items-center justify-between gap-2">
        <span className={cn("whitespace-nowrap shrink-0 text-2xs tabular-nums", warExpired ? "font-semibold text-red-600 dark:text-red-400" : r.warrantyEnd ? "text-muted-foreground" : "text-muted-foreground/50")}>
          {r.warrantyEnd ? fmtDate(r.warrantyEnd) : "ไม่มีข้อมูล"}
        </span>
        <AssetActions assetId={r.id} assetIdStr={r.assetId} assetLabel={r.deviceName ?? r.brand ?? ""} status={r.status} hasUser={!!r.assignedEmployee} departments={departments} revalidatePaths={[revalidatePath]} compact />
      </div>
    </div>
  );
}

function fmtDate(d: string | Date): string {
  try { return new Date(d).toLocaleDateString("th-TH", { year: "2-digit", month: "short", day: "numeric", timeZone: TH_TIME_ZONE }); }
  catch { return String(d); }
}
