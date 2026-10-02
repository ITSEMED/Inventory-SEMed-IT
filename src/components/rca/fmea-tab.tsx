"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, BarChart3, Grid3x3, Table2, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { SectionCard } from "@/components/ui/section-card";
import { EmptyState } from "@/components/ui/empty-state";
import { DataTable, type Column, type StatusFilter } from "@/components/ui/data-table";
import { cn } from "@/lib/utils";
import { FMEA_SCALE, matrixCounts, matrixLevel, paretoRows, type FmeaLevel } from "@/lib/rca/fmea.pure";
import type { FmeaData, FmeaRow } from "@/lib/fmea-query";
import { FmeaDialog } from "./fmea-dialog";

const LEVEL_LABEL: Record<FmeaLevel, string> = { high: "สูง", medium: "ปานกลาง", low: "ต่ำ" };
const LEVEL_BADGE: Record<FmeaLevel, "cancelled" | "repair" | "active"> = { high: "cancelled", medium: "repair", low: "active" };
const CELL_TONE: Record<FmeaLevel, string> = {
  high: "bg-destructive/20 text-destructive",
  medium: "bg-warm/20 text-warm",
  low: "bg-primary/10 text-primary",
};
const BAR_TONE: Record<FmeaLevel, string> = { high: "bg-destructive", medium: "bg-warm", low: "bg-primary" };

type View = "all" | "needs" | "high";

export function FmeaTab({ data, owners, meEmail, canEdit, canDelete, canCreateRca }: {
  data: FmeaData; owners: { email: string; name: string }[]; meEmail: string | null;
  canEdit: boolean; canDelete: boolean; canCreateRca: boolean;
}) {
  const { rows, threshold } = data;
  const [selected, setSelected] = useState<FmeaRow | null>(null);
  const [cell, setCell] = useState<{ s: number; o: number } | null>(null);
  const [view, setView] = useState<View>("all");

  const counts = useMemo(() => matrixCounts(rows), [rows]);
  const pareto = useMemo(() => paretoRows(rows.map((r) => ({ id: r.id, label: r.failureMode, system: r.system, rpn: r.rpn, level: r.level }))).slice(0, 10), [rows]);
  const maxRpn = Math.max(1, ...pareto.map((p) => p.rpn));

  const shown = useMemo(() => rows.filter((r) => {
    if (cell && !(r.severity === cell.s && r.occurrence === cell.o)) return false;
    if (view === "needs") return r.needsAction;
    if (view === "high") return (r.afterRpn ?? r.rpn) >= threshold;
    return true;
  }), [rows, cell, view, threshold]);

  const filters: StatusFilter[] = useMemo(() => (["high", "medium", "low"] as FmeaLevel[]).map((l) => ({ key: l, label: `ความเสี่ยง${LEVEL_LABEL[l]}`, count: rows.filter((r) => (r.afterLevel ?? r.level) === l).length })), [rows]);

  const columns: Column<FmeaRow>[] = [
    {
      key: "failureMode", label: "โหมดล้มเหลว", sortable: true, sortValue: (r) => r.failureMode, filterText: (r) => `${r.failureMode} ${r.system} ${r.effect}`,
      render: (r) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-foreground">{r.failureMode}</p>
          <p className="truncate text-xs text-muted-foreground">{r.system}</p>
        </div>
      ),
    },
    { key: "sod", label: "S · O · D", render: (r) => <span className="whitespace-nowrap text-xs tabular-nums">{r.severity} · {r.occurrence} · {r.detection}</span> },
    {
      key: "rpn", label: "RPN", sortable: true, sortValue: (r) => r.rpn, filterText: (r) => String(r.rpn),
      render: (r) => <Badge variant={LEVEL_BADGE[r.level]} className="tabular-nums">{r.rpn}</Badge>,
    },
    {
      key: "after", label: "หลังมาตรการ", sortable: true, sortValue: (r) => r.afterRpn ?? -1,
      render: (r) => r.afterRpn == null ? <span className="text-xs text-muted-foreground">-</span>
        : <span className="flex items-center gap-1 text-xs tabular-nums">{r.rpn}<ArrowRight className="h-3 w-3" aria-hidden="true" /><Badge variant={LEVEL_BADGE[r.afterLevel ?? "low"]} className="tabular-nums">{r.afterRpn}</Badge></span>,
    },
    {
      key: "capa", label: "มาตรการ",
      render: (r) => r.rcaCase
        ? <Link href={`/rca/${r.rcaCase.caseNo}`} onClick={(e) => e.stopPropagation()} className="text-xs text-primary hover:underline">{r.rcaCase.caseNo} · ตรวจผล {r.rcaCase.capaVerified}/{r.rcaCase.capaTotal}</Link>
        : r.needsAction
          ? <span className="flex items-center gap-1 text-xs font-medium text-destructive"><TriangleAlert className="h-3 w-3" aria-hidden="true" />ยังไม่มีมาตรการ</span>
          : <span className="text-xs text-muted-foreground">-</span>,
    },
    { key: "owner", label: "ผู้รับผิดชอบ", sortable: true, sortValue: (r) => r.ownerName, filterText: (r) => r.ownerName, render: (r) => <span className="text-xs">{r.ownerName}</span> },
  ];

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={<Grid3x3 className="h-8 w-8" />}
        title="ยังไม่มีรายการ FMEA"
        description="FMEA คือการไล่ถามล่วงหน้าว่าระบบ/พื้นที่ไหนใน IT อาจพังแบบไหน กระทบแค่ไหน แล้วให้คะแนนความเสี่ยง (RPN) เพื่อเลือกทำมาตรการจากจุดที่เสี่ยงที่สุดก่อน"
        action={canEdit ? <FmeaDialog owners={owners} meEmail={meEmail} canEdit canDelete={false} canCreateRca={false} /> : undefined}
      />
    );
  }

  return (
    <>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SectionCard title="ผังความเสี่ยง ความรุนแรง × โอกาสเกิด" icon={<Grid3x3 className="h-4 w-4" />}>
          <div className="overflow-x-auto">
            <div role="group" aria-label="ผังความเสี่ยง ความรุนแรง (แถว) โอกาสเกิด (คอลัมน์)" className="min-w-[22rem]">
              <div className="grid grid-cols-[1.5rem_repeat(10,minmax(0,1fr))] gap-0.5 text-2xs text-muted-foreground">
                <span />
                {Array.from({ length: FMEA_SCALE.max }, (_, i) => <span key={i} className="text-center">O{i + 1}</span>)}
              </div>
              {Array.from({ length: FMEA_SCALE.max }, (_, si) => FMEA_SCALE.max - si).map((s) => (
                <div key={s} className="mt-0.5 grid grid-cols-[1.5rem_repeat(10,minmax(0,1fr))] gap-0.5">
                  <span className="flex items-center text-2xs text-muted-foreground">S{s}</span>
                  {Array.from({ length: FMEA_SCALE.max }, (_, i) => i + 1).map((o) => {
                    const n = counts.get(`${s}-${o}`) ?? 0;
                    const active = cell?.s === s && cell?.o === o;
                    return (
                      <button
                        key={o} type="button" disabled={n === 0}
                        onClick={() => setCell(active ? null : { s, o })}
                        aria-pressed={active}
                        aria-label={`ความรุนแรง ${s} โอกาสเกิด ${o} — ${n} รายการ`}
                        className={cn(
                          "flex aspect-square items-center justify-center rounded-sm text-xs font-semibold tabular-nums transition-colors",
                          CELL_TONE[matrixLevel(s, o)], n === 0 && "opacity-40", n > 0 && "ring-1 ring-inset ring-current/30 hover:ring-2",
                          active && "ring-2 ring-primary",
                        )}
                      >
                        {n > 0 ? n : ""}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">กดช่องที่มีตัวเลขเพื่อกรองตารางด้านล่างเฉพาะช่องนั้น{cell ? ` — กำลังกรอง S${cell.s} × O${cell.o}` : ""}</p>
        </SectionCard>

        <SectionCard title="Pareto — RPN สูงสุด 10 อันดับ" icon={<BarChart3 className="h-4 w-4" />}>
          <ol className="space-y-2">
            {pareto.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => setSelected(rows.find((r) => r.id === p.id) ?? null)} className="block w-full text-left">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="min-w-0 truncate text-foreground">{p.label}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">{p.rpn} · สะสม {p.cumulativePct}%</span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted/40">
                    <div className={cn("h-full rounded-full", BAR_TONE[p.level])} style={{ width: `${(p.rpn / maxRpn) * 100}%` }} />
                  </div>
                </button>
              </li>
            ))}
          </ol>
          <p className="mt-2 text-xs text-muted-foreground">เกณฑ์ความเสี่ยงสูง RPN ≥ {threshold} (ปรับได้ที่ ตั้งค่า → RCA)</p>
        </SectionCard>
      </div>

      <SectionCard title="รายการ FMEA" icon={<Table2 className="h-4 w-4" />}
        actions={canEdit ? <FmeaDialog owners={owners} meEmail={meEmail} canEdit canDelete={false} canCreateRca={false} /> : undefined}>
        <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="กรองรายการ FMEA">
          {([["all", `ทั้งหมด (${rows.length})`], ["high", `RPN ≥ ${threshold} (${data.stats.high})`], ["needs", `ยังไม่มีมาตรการ (${data.stats.needsAction})`]] as const).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)}
              className={cn("min-h-11 rounded-full border px-3 py-1 text-xs transition-colors sm:min-h-0", view === k ? "neb-pill-active" : "neb-pill")}>
              {label}
            </button>
          ))}
          {cell && (
            <button type="button" onClick={() => setCell(null)} className="min-h-11 rounded-full border px-3 py-1 text-xs neb-pill sm:min-h-0">ล้างตัวกรองผัง (S{cell.s} × O{cell.o})</button>
          )}
        </div>
        <DataTable
          data={shown} columns={columns} getRowKey={(r) => r.id}
          searchText={(r) => `${r.failureMode} ${r.system} ${r.effect} ${r.ownerName}`} searchPlaceholder="ค้นหาโหมดล้มเหลว/ระบบ/ผู้รับผิดชอบ…"
          statusOf={(r) => r.afterLevel ?? r.level} statusFilters={filters}
          onRowClick={(r) => setSelected(r)}
          emptyText="ไม่พบรายการในตัวกรองนี้" tableId="rca-fmea"
        />
      </SectionCard>

      {selected && (
        <FmeaDialog
          key={`${selected.id}-${selected.rpn}-${selected.afterRpn ?? "x"}`}
          owners={owners} meEmail={meEmail} row={selected} open onOpenChange={(o) => { if (!o) setSelected(null); }}
          canEdit={canEdit} canDelete={canDelete} canCreateRca={canCreateRca}
        />
      )}
    </>
  );
}
