"use client";

import Link from "@/components/ui/link";
import { cn, TH_TIME_ZONE, employeeDisplayName, daysUntil } from "@/lib/utils";
import { Shield, ShieldOff, ChevronUp, ChevronDown, ChevronsUpDown } from "lucide-react";
import { StatusBadge } from "./asset-table-shared";
import { OpenRepairChip } from "./open-repair-chip";
import { AssetActions } from "./asset-actions";
import type { AssetRow } from "./asset-list-table";
import { isExpired, CHIP_TONE, STATUS_BAR } from "./asset-row-config";
import type { RowConfig } from "./asset-row-config";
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
  // ชิป "ยังไม่เคยซ่อม" ไม่ใช่ข้อมูลที่ต้องรู้ทุกแถว (ซ้ำเกือบทุกเครื่อง) — โชว์เฉพาะที่เคยซ่อมแล้ว
  if (col.key === "repairs") return (r.repairCount ?? 0) > 0;
  if (!col.filterText) return true;
  return col.filterText(r).trim() !== "";
}

export const ASSET_ROW_GRID = "grid grid-cols-[32px_minmax(0,1.5fr)_minmax(0,2.2fr)_minmax(0,1.8fr)_minmax(0,1fr)_minmax(0,1.9fr)] items-center gap-4";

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
  /** หมวดคอมพิวเตอร์ — หน้าต่างปลดระวางต้องถามวิธีล้างข้อมูล (server บังคับอยู่แล้ว ไม่ส่ง = ทางตัน) */
  needsDisposal?: boolean;
}

/**
 * หัวคอลัมน์ของมุมมองแถว — `sortKey` ชี้ไปที่ `Column.key` ชุดเดียวกับมุมมองตาราง
 *
 * เดิมเป็นข้อความเปล่ากดไม่ได้ ผู้ใช้ต้องเปิดเมนู "เรียง:" แล้วกดฟิลด์เดิมซ้ำสองครั้งเพื่อสลับทิศ
 * (ครั้งแรกได้ asc เสมอ ซึ่งตรงกับลำดับที่ server ส่งมาอยู่แล้ว เลยดูเหมือนกดแล้วไม่มีอะไรเกิดขึ้น)
 * ช่องที่ไม่มี sortKey หรือหา column ที่ sortable ไม่เจอ จะ render เป็นข้อความเฉย ๆ เหมือนเดิม
 * — ไม่ทำปุ่มหลอกที่กดแล้วเงียบ
 */
const HEAD: { label: string; sortKey?: string }[] = [
  { label: "ASSET ID", sortKey: "assetId" },
  { label: "อุปกรณ์", sortKey: "brand" },
  { label: "ผู้ใช้งาน / แผนก", sortKey: "assignedEmployee" },
  { label: "สถานะ", sortKey: "status" },
  { label: "ประกัน · จัดการ", sortKey: "warrantyEnd" },
];

export function AssetRowView({ rows, ctx, config, departments, revalidatePath, columns, nowMs, needsDisposal = false }: Props) {
  // คอลัมน์ที่ผู้ใช้เปิดไว้แต่โครงแถวยังไม่ได้แสดง — เดิมเมนู "คอลัมน์" ไม่มีผลกับมุมมองนี้เลย
  // (ติ๊กแล้วเงียบ ไม่มีอะไรขึ้น) เพราะแถว hardcode 5 ช่องไว้ตายตัว
  // สาขาเดียวกันทั้งหน้า = ชิปซ้ำทุกแถว ไม่ให้ข้อมูลเพิ่ม (หน้า/ตัวกรองถูกจำกัดสาขาไว้แล้ว)
  const siteUniform = rows.length > 0 && rows.every((r) => (r.siteName ?? "") === (rows[0].siteName ?? ""));
  const extraCols = columns.filter(
    (c) => ctx.visibleKeys.has(c.key) && !ROW_BASE_KEYS.has(c.key) && !config.covered.includes(c.key) && !(c.key === "site" && siteUniform)
  );
  return (
    <div className="hidden min-[1000px]:block">
      <div className={cn(ASSET_ROW_GRID, "px-3 pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground")}>
        <span className="flex items-center">
          <input type="checkbox" checked={ctx.allSelected(rows)} onChange={() => ctx.toggleAll(rows)}
            aria-label="เลือกทุกอุปกรณ์ในหน้านี้"
            className="h-4 w-4 cursor-pointer rounded border-muted-foreground/40 accent-primary" />
        </span>
        {HEAD.map((h) => (
          <HeadCell key={h.label} label={h.label} sortKey={h.sortKey} ctx={ctx} columns={columns} />
        ))}
      </div>
      <div>
        {rows.map((r) => (
          <AssetRow key={r.id} r={r} ctx={ctx} config={config} departments={departments} revalidatePath={revalidatePath} extraCols={extraCols} nowMs={nowMs} needsDisposal={needsDisposal} />
        ))}
      </div>
    </div>
  );
}

/**
 * ช่องหัวคอลัมน์ — กดเรียงได้เมื่อ column นั้นประกาศ `sortable`
 * ไอคอน/ทิศ/คำใน title ลอกจากหัวคอลัมน์ของมุมมองตาราง (data-table.tsx) เพื่อให้สองมุมมองเหมือนกันเป๊ะ
 */
function HeadCell({ label, sortKey, ctx, columns }: {
  label: string; sortKey?: string; ctx: ViewCtx<AssetRow>; columns: Column<AssetRow>[];
}) {
  const col = sortKey ? columns.find((c) => c.key === sortKey) : undefined;
  if (!col?.sortable || !sortKey) return <span>{label}</span>;

  const active = ctx.sortKey === sortKey;
  const asc = ctx.sortDir === "asc";
  // แถวนี้ไม่ใช่ <table>/role=grid จึงใช้ aria-sort ไม่ได้ (มันมีผลเฉพาะบน columnheader)
  // บอกทิศทางผ่าน accessible name ของปุ่มแทน — ลูกศรเป็น aria-hidden ทั้งคู่
  const hint = active
    ? asc ? `${label} — เรียงน้อย→มาก (คลิกเพื่อสลับ)` : `${label} — เรียงมาก→น้อย (คลิกเพื่อสลับ)`
    : `เรียงตาม ${label}`;
  return (
    <span>
      <button
        type="button"
        onClick={() => ctx.toggleSort(sortKey)}
        title={hint}
        aria-label={hint}
        className={cn(
          "group -mx-1.5 flex min-h-[24px] items-center gap-1 rounded px-1.5 uppercase tracking-wide",
          "transition-colors hover:bg-foreground/[0.06] hover:text-foreground",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
          active && "text-foreground",
        )}
      >
        {label}
        {active ? (
          asc
            ? <ChevronUp className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
            : <ChevronDown className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
        ) : (
          <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 opacity-45 transition-opacity group-hover:opacity-100" aria-hidden="true" />
        )}
      </button>
    </span>
  );
}

function AssetRow({ r, ctx, config, departments, revalidatePath, extraCols, nowMs, needsDisposal }: { r: AssetRow; ctx: ViewCtx<AssetRow>; config: RowConfig; departments: { id: number; name: string }[]; revalidatePath: string; extraCols: Column<AssetRow>[]; nowMs: number; needsDisposal: boolean }) {
  const selected = ctx.selected.has(r.id);
  const badge = config.typeBadge?.(r) ?? null;
  const chips = config.chips(r, nowMs);
  const warExpired = isExpired(r.warrantyEnd, nowMs);
  // นับเป็นวันตามปฏิทินไทย (daysUntil) — Math.ceil ของชั่วโมงที่เหลือคลาดได้ 1 วันตามเวลาที่เปิดหน้า
  const warLeft = r.warrantyEnd && !warExpired ? daysUntil(r.warrantyEnd, new Date(nowMs)) : null;

  return (
    // border-border/50 เดิมจาง (~1.05:1 บน light mode — มองไม่เห็นจริง) และ rounded-xl ทุกแถว
    // ทำให้เส้นล่างโค้งขึ้นปลายสองข้าง ไม่วิ่งเต็มความกว้าง — ให้เต็มค่าเหมือน divide-border ของมุมมองตาราง
    // และโค้งมุมเฉพาะแถวแรก/สุดท้ายแทน
    // hover เดิมใช้ bg-muted/40 สีเดียว จางกว่ามุมมองตารางมาก (แยกไม่ออกว่าชี้อยู่แถวไหน) —
    // เปลี่ยนให้ใช้ชุดเดียวกับ <tr> hover ของ data-table.tsx (bg-primary tint + เส้นเรืองซ้าย)
    <div className={cn(ASSET_ROW_GRID, "relative border-b border-border px-3 py-3 transition-colors first:rounded-t-xl last:rounded-b-xl last:border-b-0",
      selected ? "bg-primary/[0.06]" : "hover:bg-primary/[0.06] hover:shadow-[inset_2px_0_0_0_hsl(var(--primary)/0.55)]")}>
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
          <div className="truncate text-xs text-foreground">{employeeDisplayName(r.assignedEmployee.fullName, r.assignedEmployee.nickname)}</div>
        ) : (
          <div className="truncate text-xs text-muted-foreground">— ยังไม่ผูกผู้ใช้</div>
        )}
        <div className="truncate text-2xs text-muted-foreground">{r.department?.name ?? ""}</div>
      </div>

      {/* สถานะ — ชิป "กำลังซ่อม" อยู่ข้างป้าย ไม่แทนที่ (คนละความหมาย ดู open-repair-chip.tsx) */}
      <div className="relative flex flex-wrap items-center gap-1">
        <span className="pointer-events-none"><StatusBadge status={r.status} /></span>
        {r.openRepair && (
          <OpenRepairChip ticketNo={r.openRepair.ticketNo} expectedReturn={r.openRepair.expectedReturn} nowMs={nowMs} className="relative z-10" />
        )}
      </div>

      {/* ประกัน · จัดการ */}
      <div className="relative z-10 flex items-center justify-between gap-2">
        <span className={cn("whitespace-nowrap shrink-0 text-2xs tabular-nums", warExpired ? "font-semibold text-destructive" : r.warrantyEnd ? "text-muted-foreground" : "text-muted-foreground")}>
          {r.warrantyEnd ? warExpired ? `หมด ${fmtDate(r.warrantyEnd)}` : warLeft != null && warLeft <= 30 ? `เหลือ ${warLeft} วัน` : fmtDate(r.warrantyEnd) : <span className="italic">ไม่ระบุประกัน</span>}
        </span>
        <AssetActions assetId={r.id} assetIdStr={r.assetId} assetLabel={r.deviceName ?? r.brand ?? ""} status={r.status} hasUser={!!r.assignedEmployee} departments={departments} revalidatePaths={[revalidatePath]} openRepair={r.openRepair ? { ticketNo: r.openRepair.ticketNo, type: r.openRepair.type } : null} needsDisposal={needsDisposal} compact />
      </div>
    </div>
  );
}

function fmtDate(d: string | Date): string {
  try { return new Date(d).toLocaleDateString("th-TH", { year: "2-digit", month: "short", day: "numeric", timeZone: TH_TIME_ZONE }); }
  catch { return String(d); }
}
