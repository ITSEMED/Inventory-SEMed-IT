"use client";

import { PrintPageButton } from "@/components/ui/print-page-button";
import { Button } from "@/components/ui/button";
import { FileDown } from "lucide-react";
import { downloadCsv } from "@/lib/export/csv";
import type { KpiRecord } from "@/lib/kpi/compute";

export function RecordsToolbar({
  metricName,
  columns,
  periods,
}: {
  metricName: string;
  columns: string[];
  periods: { label: string; records: KpiRecord[] }[];
}) {
  function handleCsv() {
    const headers = ["งวด", "รายการ", "ผล", "นับเข้าช่อง", ...columns];
    const rows = periods.flatMap((p) =>
      p.records.map((r) => [p.label, r.label, r.outcomeLabel, r.countsToward.join("+"), ...r.cells])
    );
    downloadCsv(`${metricName}.csv`, headers, rows);
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="outline" size="sm" className="gap-1 text-xs" onClick={handleCsv}>
        <FileDown className="h-3.5 w-3.5" aria-hidden /> ส่งออก CSV
      </Button>
      <PrintPageButton label="พิมพ์" />
    </div>
  );
}
