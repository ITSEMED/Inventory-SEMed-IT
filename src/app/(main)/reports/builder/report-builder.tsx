"use client";

import { useMemo, useState } from "react";
import { Plus, Trash2, Printer, FileSpreadsheet, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn, formatCurrency, formatDate } from "@/lib/utils";

export interface ReportRow {
  assetId: string;
  deviceName: string;
  brand: string;
  series: string;
  serialNo: string;
  category: string;
  department: string;
  site: string;
  location: string;
  assignedTo: string;
  status: string;
  purchasePrice: number | null;
  vendor: string;
  warrantyEnd: string;
  dateAdded: string;
  remark: string;
}

type ColumnKey = keyof ReportRow;

const COLUMN_DEFS: { key: ColumnKey; label: string }[] = [
  { key: "assetId", label: "รหัสทรัพย์สิน" },
  { key: "deviceName", label: "ชื่ออุปกรณ์" },
  { key: "brand", label: "ยี่ห้อ" },
  { key: "series", label: "รุ่น/ซีรีส์" },
  { key: "serialNo", label: "Serial No." },
  { key: "category", label: "ประเภท" },
  { key: "department", label: "แผนก" },
  { key: "site", label: "อาคาร" },
  { key: "location", label: "สถานที่" },
  { key: "assignedTo", label: "ผู้ครอบครอง" },
  { key: "status", label: "สถานะ" },
  { key: "purchasePrice", label: "ราคาซื้อ" },
  { key: "vendor", label: "ผู้ขาย" },
  { key: "warrantyEnd", label: "หมดประกัน" },
  { key: "dateAdded", label: "วันที่รับเข้า" },
  { key: "remark", label: "หมายเหตุ" },
];

const DEFAULT_COLUMNS: ColumnKey[] = [
  "assetId",
  "deviceName",
  "category",
  "department",
  "assignedTo",
  "status",
];

const STATUS_OPTIONS = ["active", "spare", "repair", "retired", "lost"];
const STATUS_LABEL: Record<string, string> = {
  active: "ใช้งานอยู่",
  spare: "สำรอง",
  repair: "ส่งซ่อม",
  retired: "ชำรุด/ยกเลิก",
  lost: "สูญหาย",
};

type Operator = "eq" | "ne" | "contains" | "gt" | "lt";

const OPERATORS: { value: Operator; label: string }[] = [
  { value: "eq", label: "เท่ากับ" },
  { value: "ne", label: "ไม่เท่ากับ" },
  { value: "contains", label: "มีคำว่า" },
  { value: "gt", label: "มากกว่า" },
  { value: "lt", label: "น้อยกว่า" },
];

interface FilterRow {
  id: number;
  field: ColumnKey;
  operator: Operator;
  value: string;
}

const inputCls =
  "h-9 rounded-lg border border-border bg-muted/50 px-3 text-xs focus:border-cyan-500/50 focus:outline-none";

function cellValue(row: ReportRow, key: ColumnKey): string {
  const raw = row[key];
  if (key === "purchasePrice") return raw == null ? "" : formatCurrency(raw as number);
  if (key === "warrantyEnd" || key === "dateAdded")
    return raw ? formatDate(raw as string) : "";
  if (key === "status") return STATUS_LABEL[raw as string] ?? String(raw);
  return raw == null ? "" : String(raw);
}

// value used for filtering / export (raw, unformatted)
function rawValue(row: ReportRow, key: ColumnKey): string | number | null {
  return row[key];
}

interface Props {
  rows: ReportRow[];
  categories: string[];
  departments: string[];
  sites: string[];
}

export function ReportBuilder({ rows, categories, departments, sites }: Props) {
  const [selected, setSelected] = useState<ColumnKey[]>(DEFAULT_COLUMNS);
  const [filters, setFilters] = useState<FilterRow[]>([]);
  const [nextId, setNextId] = useState(1);

  const activeColumns = COLUMN_DEFS.filter((c) => selected.includes(c.key));

  function toggleColumn(key: ColumnKey) {
    setSelected((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  }

  function addFilter() {
    setFilters((prev) => [
      ...prev,
      { id: nextId, field: "status", operator: "eq", value: "" },
    ]);
    setNextId((n) => n + 1);
  }

  function updateFilter(id: number, patch: Partial<FilterRow>) {
    setFilters((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  }

  function removeFilter(id: number) {
    setFilters((prev) => prev.filter((f) => f.id !== id));
  }

  function optionsForField(field: ColumnKey): string[] | null {
    if (field === "status") return STATUS_OPTIONS;
    if (field === "category") return categories;
    if (field === "department") return departments;
    if (field === "site") return sites;
    return null;
  }

  const filteredRows = useMemo(() => {
    return rows.filter((row) =>
      filters.every((f) => {
        if (f.value === "") return true;
        const raw = rawValue(row, f.field);
        const numeric = f.field === "purchasePrice";

        if (numeric) {
          const cell = raw == null ? null : Number(raw);
          const cmp = Number(f.value);
          if (Number.isNaN(cmp)) return true;
          switch (f.operator) {
            case "eq":
              return cell === cmp;
            case "ne":
              return cell !== cmp;
            case "gt":
              return cell != null && cell > cmp;
            case "lt":
              return cell != null && cell < cmp;
            case "contains":
              return cell != null && String(cell).includes(f.value);
          }
        }

        const cell = String(raw ?? "").toLowerCase();
        const val = f.value.toLowerCase();
        switch (f.operator) {
          case "eq":
            return cell === val;
          case "ne":
            return cell !== val;
          case "contains":
            return cell.includes(val);
          case "gt":
            return cell > val;
          case "lt":
            return cell < val;
        }
        return true;
      })
    );
  }, [rows, filters]);

  // ── Export helpers ──
  function exportRows(): Record<string, string>[] {
    return filteredRows.map((row) => {
      const obj: Record<string, string> = {};
      for (const col of activeColumns) {
        obj[col.label] = cellValue(row, col.key);
      }
      return obj;
    });
  }

  function fileStamp() {
    return new Date().toISOString().slice(0, 10);
  }

  function exportCSV() {
    if (activeColumns.length === 0) return;
    const header = activeColumns.map((c) => c.label);
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const lines = [header.map(esc).join(",")];
    for (const row of filteredRows) {
      lines.push(activeColumns.map((c) => esc(cellValue(row, c.key))).join(","));
    }
    const bom = "﻿";
    const blob = new Blob([bom + lines.join("\r\n")], {
      type: "text/csv;charset=utf-8;",
    });
    triggerDownload(blob, `report-${fileStamp()}.csv`);
  }

  async function exportExcel() {
    if (activeColumns.length === 0) return;
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.json_to_sheet(exportRows());
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Report");
    XLSX.writeFile(wb, `report-${fileStamp()}.xlsx`);
  }

  function triggerDownload(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex-1 space-y-6 p-6">
      {/* ── Export toolbar ── */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <p className="text-xs text-muted-foreground">
          แสดง{" "}
          <span className="font-semibold text-foreground tabular-nums">
            {filteredRows.length}
          </span>{" "}
          จาก{" "}
          <span className="font-semibold text-foreground tabular-nums">
            {rows.length}
          </span>{" "}
          รายการ
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={exportCSV} disabled={activeColumns.length === 0}>
            <FileText className="h-3.5 w-3.5" /> ส่งออก CSV
          </Button>
          <Button variant="outline" size="sm" onClick={exportExcel} disabled={activeColumns.length === 0}>
            <FileSpreadsheet className="h-3.5 w-3.5" /> ส่งออก Excel
          </Button>
          <Button variant="primary" size="sm" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" /> พิมพ์ / PDF
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        {/* ── A) Configuration panel ── */}
        <div className="space-y-6 print:hidden">
          {/* Column selector */}
          <div className="rounded-xl border border-border bg-card p-4">
            <h3 className="mb-3 font-manrope text-sm font-semibold text-foreground">
              เลือกคอลัมน์
            </h3>
            <div className="grid grid-cols-1 gap-1.5">
              {COLUMN_DEFS.map((col) => {
                const checked = selected.includes(col.key);
                return (
                  <label
                    key={col.key}
                    className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-xs text-foreground hover:bg-muted/50"
                  >
                    <span
                      className={cn(
                        "flex h-4 w-4 items-center justify-center rounded border transition-colors",
                        checked
                          ? "border-cyan-500 bg-cyan-500 text-background"
                          : "border-border bg-muted/50"
                      )}
                    >
                      {checked && (
                        <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none">
                          <path
                            d="M2.5 6.5L5 9L9.5 3.5"
                            stroke="currentColor"
                            strokeWidth="1.6"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      )}
                    </span>
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={checked}
                      onChange={() => toggleColumn(col.key)}
                    />
                    {col.label}
                  </label>
                );
              })}
            </div>
          </div>

          {/* Filter conditions */}
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-manrope text-sm font-semibold text-foreground">
                เงื่อนไข (AND)
              </h3>
              <Button variant="outline" size="sm" onClick={addFilter}>
                <Plus className="h-3.5 w-3.5" /> เพิ่ม
              </Button>
            </div>

            {filters.length === 0 ? (
              <p className="py-4 text-center text-[11px] text-muted-foreground">
                ยังไม่มีเงื่อนไข — แสดงทุกรายการ
              </p>
            ) : (
              <div className="space-y-3">
                {filters.map((f) => {
                  const opts = optionsForField(f.field);
                  const numeric = f.field === "purchasePrice";
                  return (
                    <div
                      key={f.id}
                      className="space-y-2 rounded-lg border border-border bg-muted/30 p-2.5"
                    >
                      <div className="flex items-center gap-2">
                        <select
                          className={cn(inputCls, "flex-1")}
                          value={f.field}
                          onChange={(e) =>
                            updateFilter(f.id, {
                              field: e.target.value as ColumnKey,
                              value: "",
                            })
                          }
                        >
                          {COLUMN_DEFS.map((c) => (
                            <option key={c.key} value={c.key}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => removeFilter(f.id)}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/50 text-muted-foreground transition-colors hover:border-destructive/50 hover:text-destructive"
                          title="ลบเงื่อนไข"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <select
                          className={cn(inputCls, "w-32 shrink-0")}
                          value={f.operator}
                          onChange={(e) =>
                            updateFilter(f.id, {
                              operator: e.target.value as Operator,
                            })
                          }
                        >
                          {OPERATORS.map((op) => (
                            <option key={op.value} value={op.value}>
                              {op.label}
                            </option>
                          ))}
                        </select>
                        {opts ? (
                          <select
                            className={cn(inputCls, "flex-1")}
                            value={f.value}
                            onChange={(e) =>
                              updateFilter(f.id, { value: e.target.value })
                            }
                          >
                            <option value="">— เลือก —</option>
                            {opts.map((o) => (
                              <option key={o} value={o}>
                                {f.field === "status"
                                  ? STATUS_LABEL[o] ?? o
                                  : o}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type={numeric ? "number" : "text"}
                            className={cn(inputCls, "flex-1")}
                            placeholder="ค่า..."
                            value={f.value}
                            onChange={(e) =>
                              updateFilter(f.id, { value: e.target.value })
                            }
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* ── B) Results preview ── */}
        <div className="min-w-0 rounded-xl border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border px-4 py-3 print:hidden">
            <h3 className="font-manrope text-sm font-semibold text-foreground">
              ตัวอย่างรายงาน
            </h3>
            <span className="text-[11px] text-muted-foreground tabular-nums">
              {filteredRows.length} / {rows.length}
            </span>
          </div>

          {activeColumns.length === 0 ? (
            <p className="py-16 text-center text-xs text-muted-foreground">
              เลือกอย่างน้อยหนึ่งคอลัมน์เพื่อแสดงรายงาน
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-max text-xs">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    {activeColumns.map((c) => (
                      <th
                        key={c.key}
                        className="whitespace-nowrap px-3 py-2.5 font-medium"
                      >
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={activeColumns.length}
                        className="py-12 text-center text-muted-foreground"
                      >
                        ไม่พบรายการที่ตรงกับเงื่อนไข
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map((row) => (
                      <tr
                        key={row.assetId}
                        className="border-b border-border/50 text-foreground hover:bg-muted/30"
                      >
                        {activeColumns.map((c) => (
                          <td
                            key={c.key}
                            className={cn(
                              "whitespace-nowrap px-3 py-2",
                              c.key === "purchasePrice" &&
                                "text-right tabular-nums"
                            )}
                          >
                            {cellValue(row, c.key) || (
                              <span className="text-muted-foreground/50">-</span>
                            )}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
