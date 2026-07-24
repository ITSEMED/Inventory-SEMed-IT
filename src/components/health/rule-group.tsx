"use client";

import { useState } from "react";
import { ChevronDown, AlertOctagon, AlertTriangle, Info, Download, ExternalLink } from "lucide-react";
import { downloadCsv } from "@/lib/export/csv";
import { cn } from "@/lib/utils";

export type RuleGroupData = {
  id: string;
  title: string;
  description: string;
  severity: "critical" | "warning" | "info";
  ok: boolean;
  error?: string;
  issues: { assetId?: string; label: string; detail: string; href: string }[];
};

const SEV_ICON = { critical: AlertOctagon, warning: AlertTriangle, info: Info } as const;
const SEV_CLS = { critical: "text-red-400", warning: "text-amber-400", info: "text-sky-400" } as const;

export function RuleGroup({ data }: { data: RuleGroupData }) {
  const [open, setOpen] = useState(false);
  const Icon = SEV_ICON[data.severity];
  const count = data.issues.length;

  function exportCsv() {
    downloadCsv(
      `health-${data.id}`,
      ["asset_id", "รายการ", "รายละเอียด"],
      data.issues.map((i) => [i.assetId ?? "", i.label, i.detail])
    );
  }

  return (
    <div className="surface rounded-[22px] overflow-hidden">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        <Icon className={cn("h-5 w-5 shrink-0", SEV_CLS[data.severity])} aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-foreground">{data.title}</p>
          <p className="truncate text-xs text-muted-foreground">{data.description}</p>
        </div>
        <span className="shrink-0 rounded-md bg-muted px-2 py-0.5 text-sm font-semibold tabular-nums text-foreground">
          {data.ok ? count.toLocaleString() : "!"}
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", open && "rotate-180")} aria-hidden />
      </button>

      {open && (
        <div className="border-t border-border p-4">
          {!data.ok ? (
            <p className="text-sm text-red-400">กฎนี้เช็คไม่สำเร็จ: {data.error}</p>
          ) : count === 0 ? (
            <p className="text-sm text-emerald-400">ข้อมูลสะอาด 🎉</p>
          ) : (
            <>
              <div className="mb-3 flex justify-end">
                <button onClick={exportCsv} className="surface surface-interactive flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium">
                  <Download className="h-3.5 w-3.5" aria-hidden /> Export CSV
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted-foreground">
                      <th className="py-2 pr-3 font-medium">รายการ</th>
                      <th className="py-2 pr-3 font-medium">รายละเอียด</th>
                      <th className="py-2 font-medium"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.issues.map((i, idx) => (
                      <tr key={`${i.assetId ?? i.label}-${idx}`} className="border-b border-border/50">
                        <td className="py-2 pr-3 font-medium text-foreground">{i.label}</td>
                        <td className="py-2 pr-3 text-muted-foreground">{i.detail}</td>
                        <td className="py-2">
                          <a href={i.href} className="inline-flex items-center gap-1 text-primary hover:underline">
                            เปิด <ExternalLink className="h-3 w-3" aria-hidden />
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
