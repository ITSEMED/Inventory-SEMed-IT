"use client";

import { useState, useMemo, type ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { Search, ChevronUp, ChevronDown, Inbox } from "lucide-react";
import { cn } from "@/lib/utils";

export type Column<T> = {
  key: string;
  label: string;
  sortable?: boolean;
  /** Value used for sorting when sortable. */
  sortValue?: (row: T) => string | number;
  render: (row: T) => ReactNode;
  className?: string;
  thClassName?: string;
};

export type StatusFilter = { key: string; label: string; count: number };

interface DataTableProps<T> {
  data: T[];
  columns: Column<T>[];
  getRowKey: (row: T) => string | number;
  /** Concatenated searchable text for a row. */
  searchText?: (row: T) => string;
  searchPlaceholder?: string;
  /** Returns the status key of a row (for status filter buttons). */
  statusOf?: (row: T) => string;
  statusFilters?: StatusFilter[];
  /** Extra toolbar content on the right (e.g. add button). */
  toolbar?: ReactNode;
  onRowClick?: (row: T) => void;
  emptyText?: string;
  emptyIcon?: ReactNode;
  perPage?: number;
}

export function DataTable<T>({
  data,
  columns,
  getRowKey,
  searchText,
  searchPlaceholder = "ค้นหา...",
  statusOf,
  statusFilters,
  toolbar,
  onRowClick,
  emptyText = "ไม่พบข้อมูล",
  emptyIcon,
  perPage = 20,
}: DataTableProps<T>) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    let rows = data.filter((r) => {
      if (statusFilter !== "all" && statusOf && statusOf(r) !== statusFilter) return false;
      if (q && searchText) return searchText(r).toLowerCase().includes(q);
      return true;
    });
    if (sortKey) {
      const col = columns.find((c) => c.key === sortKey);
      if (col?.sortValue) {
        rows = [...rows].sort((a, b) => {
          const av = col.sortValue!(a);
          const bv = col.sortValue!(b);
          if (typeof av === "number" && typeof bv === "number") {
            return sortDir === "asc" ? av - bv : bv - av;
          }
          return sortDir === "asc"
            ? String(av).localeCompare(String(bv), "th")
            : String(bv).localeCompare(String(av), "th");
        });
      }
    }
    return rows;
  }, [data, search, statusFilter, statusOf, searchText, sortKey, sortDir, columns]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * perPage, safePage * perPage);

  const toggleSort = (key: string) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortKey(key); setSortDir("asc"); }
    setPage(1);
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {statusFilters?.map((f) => (
            <button
              key={f.key}
              onClick={() => { setStatusFilter(f.key); setPage(1); }}
              className={cn(
                "flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium tracking-tight transition-all",
                statusFilter === f.key
                  ? "border-primary/40 bg-primary/10 text-primary glow-primary-sm"
                  : "border-border bg-card/50 text-muted-foreground hover:border-primary/20 hover:text-foreground"
              )}
            >
              {f.label}
              <span className={cn(
                "rounded-md px-1.5 py-0.5 text-[10px] tabular-nums",
                statusFilter === f.key ? "bg-primary/20" : "bg-muted"
              )}>
                {f.count}
              </span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {searchText && (
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                placeholder={searchPlaceholder}
                className="h-9 w-56 rounded-xl border border-border bg-card/50 pl-9 pr-4 text-xs text-foreground placeholder:text-muted-foreground/70 backdrop-blur-sm transition-all focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15"
              />
            </div>
          )}
          {toolbar}
        </div>
      </div>

      {/* Empty state */}
      {filtered.length === 0 && (
        <Card className="flex flex-col items-center justify-center gap-3 py-16 text-center">
          {emptyIcon ?? <Inbox className="h-10 w-10 text-muted-foreground/30" />}
          <p className="text-sm text-muted-foreground">{emptyText}</p>
        </Card>
      )}

      {/* Table */}
      {filtered.length > 0 && (
        <Card className="hairline-top overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-foreground/[0.03]">
                  {columns.map((col) => (
                    <th
                      key={col.key}
                      onClick={() => col.sortable && toggleSort(col.key)}
                      className={cn(
                        "px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground",
                        col.sortable && "cursor-pointer transition-colors hover:text-foreground",
                        col.thClassName
                      )}
                    >
                      <div className="flex items-center gap-1">
                        {col.label}
                        {col.sortable && (
                          sortKey === col.key
                            ? sortDir === "asc"
                              ? <ChevronUp className="h-3 w-3" />
                              : <ChevronDown className="h-3 w-3" />
                            : <ChevronUp className="h-3 w-3 opacity-20" />
                        )}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {paginated.map((row) => (
                  <tr
                    key={getRowKey(row)}
                    onClick={() => onRowClick?.(row)}
                    className={cn(
                      "group transition-colors hover:bg-foreground/[0.03]",
                      onRowClick && "cursor-pointer"
                    )}
                  >
                    {columns.map((col) => (
                      <td key={col.key} className={cn("px-4 py-3", col.className)}>
                        {col.render(row)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-border px-4 py-3">
              <p className="text-xs text-muted-foreground">
                แสดง {Math.min((safePage - 1) * perPage + 1, filtered.length)}–{Math.min(safePage * perPage, filtered.length)} จาก {filtered.length} รายการ
              </p>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={safePage === 1}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-xs text-muted-foreground transition-colors hover:bg-foreground/[0.06] disabled:opacity-30"
                >
                  ‹
                </button>
                {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                  const p = i + 1;
                  return (
                    <button
                      key={p}
                      onClick={() => setPage(p)}
                      className={cn(
                        "flex h-7 w-7 items-center justify-center rounded-lg text-xs transition-colors",
                        safePage === p
                          ? "bg-primary/10 text-primary ring-1 ring-primary/30"
                          : "text-muted-foreground hover:bg-foreground/[0.06]"
                      )}
                    >
                      {p}
                    </button>
                  );
                })}
                <button
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={safePage === totalPages}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-xs text-muted-foreground transition-colors hover:bg-foreground/[0.06] disabled:opacity-30"
                >
                  ›
                </button>
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
