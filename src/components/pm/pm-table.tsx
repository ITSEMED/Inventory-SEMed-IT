"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { CheckCircle2, Circle, Loader2 } from "lucide-react";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Select } from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import { markInspection, removeInspection } from "@/lib/actions/inspections";

export type PmRow = {
  id: number;
  assetId: string;
  deviceName: string | null;
  brand: string | null;
  categoryName: string;
  categoryCode: string;
  location: string | null;
  inspectedYears: number[];
};

function InspectCell({ row, year }: { row: PmRow; year: number }) {
  const [pending, start] = useTransition();
  const [done, setDone] = useState(row.inspectedYears.includes(year));
  // keep in sync if year changes
  const actuallyDone = row.inspectedYears.includes(year);
  const shown = pending ? done : actuallyDone;

  return (
    <button
      disabled={pending}
      onClick={(e) => {
        e.stopPropagation();
        start(async () => {
          const willBe = !actuallyDone;
          setDone(willBe);
          const r = willBe ? await markInspection({ assetId: row.id, fiscalYear: year })
                           : await removeInspection({ assetId: row.id, fiscalYear: year });
          if (r.ok) { toast.success(willBe ? `บันทึกตรวจ ${row.assetId} ปี ${year}` : "ยกเลิกแล้ว");
            if (willBe) row.inspectedYears.push(year); else row.inspectedYears = row.inspectedYears.filter((y) => y !== year);
          } else { toast.error(r.error ?? "ผิดพลาด"); setDone(actuallyDone); }
        });
      }}
      className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-all disabled:opacity-50 ${
        shown ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "border-border text-muted-foreground hover:border-primary/30"
      }`}
    >
      {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : shown ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />}
      {shown ? "ตรวจแล้ว" : "บันทึกตรวจ"}
    </button>
  );
}

export function PmTable({ rows, years }: { rows: PmRow[]; years: number[] }) {
  const [year, setYear] = useState(years[0]);
  const [scope, setScope] = useState<"all" | "done" | "todo">("all");

  const filteredByScope = rows.filter((r) => {
    const done = r.inspectedYears.includes(year);
    return scope === "all" || (scope === "done" && done) || (scope === "todo" && !done);
  });

  const doneCount = rows.filter((r) => r.inspectedYears.includes(year)).length;
  const pct = rows.length ? Math.round((doneCount / rows.length) * 100) : 0;

  const columns: Column<PmRow>[] = [
    { key: "assetId", label: "Asset ID", fixed: true, sortable: true, sortValue: (r) => r.assetId, filterText: (r) => r.assetId,
      render: (r) => <span className="font-mono text-xs font-medium text-primary">{r.assetId}</span> },
    { key: "name", label: "อุปกรณ์", filterText: (r) => [r.deviceName, r.brand].filter(Boolean).join(" "),
      render: (r) => <div><p className="text-xs text-foreground">{r.deviceName ?? r.brand ?? "-"}</p><p className="text-xs text-muted-foreground">{r.categoryName}</p></div> },
    { key: "location", label: "สถานที่", filterText: (r) => r.location ?? "",
      render: (r) => <span className="text-xs text-muted-foreground">{r.location ?? "-"}</span> },
    { key: "inspect", label: `ตรวจปี ${year}`, fixed: true, thClassName: "text-right", className: "text-right",
      render: (r) => <div className="flex justify-end"><InspectCell row={r} year={year} /></div> },
  ];

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center gap-4 p-4">
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">ปีงบประมาณ</span>
          <Select value={String(year)} onChange={(e) => setYear(Number(e.target.value))} className="w-28">
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </Select>
        </div>
        <div className="flex items-center gap-1.5">
          {(["all", "todo", "done"] as const).map((s) => (
            <button key={s} onClick={() => setScope(s)}
              className={`rounded-lg border px-3 py-1.5 text-xs transition-all ${scope === s ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}>
              {s === "all" ? "ทั้งหมด" : s === "todo" ? "ยังไม่ตรวจ" : "ตรวจแล้ว"}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-3">
          <div className="h-2 w-40 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
          </div>
          <span className="text-xs font-semibold text-foreground tabular-nums">{doneCount}/{rows.length} ({pct}%)</span>
        </div>
      </Card>

      <DataTable
        data={filteredByScope}
        columns={columns}
        getRowKey={(r) => r.id}
        tableId="pm-table"
      urlState
        searchText={(r) => [r.assetId, r.deviceName, r.brand, r.categoryName, r.location].filter(Boolean).join(" ")}
        searchPlaceholder="ค้นหาอุปกรณ์..."
        perPage={25}
      />
    </div>
  );
}
