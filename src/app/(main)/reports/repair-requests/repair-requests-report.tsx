"use client";

import { useMemo, useState } from "react";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid,
  Cell, PieChart, Pie, Legend,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn, formatDate } from "@/lib/utils";
import { Download, CalendarRange, Building2, Wrench, FileSpreadsheet, Printer } from "lucide-react";

export interface RepairRequestRow {
  id: number;
  requestNo: string;
  reporterName: string;
  reporterPhone: string | null;
  departmentId: number | null;
  departmentName: string | null;
  problemTypes: string[];
  description: string;
  incidentDate: string | null;
  location: string;
  priority: string;
  status: string;
  createdAt: string; // ISO
  closedAt: string | null; // ISO — เวลาปิดงาน (closed/converted)
}

interface Props {
  requests: RepairRequestRow[];
  departments: { id: number; name: string }[];
}

const PROBLEM_TYPE_LABELS: Record<string, string> = {
  hardware: "Hardware",
  software: "Software",
  network: "Network",
  other: "อื่นๆ",
};

const STATUS_META: Record<string, { label: string; variant: "active" | "spare" | "repair" | "retired" | "lost" }> = {
  new: { label: "ใหม่", variant: "spare" },
  reviewing: { label: "กำลังตรวจสอบ", variant: "repair" },
  converted: { label: "แปลงแล้ว", variant: "active" },
  closed: { label: "ปิดแล้ว", variant: "retired" },
};

const PRIORITY_META: Record<string, { label: string; className: string }> = {
  low: { label: "ต่ำ", className: "border-sky-500/25 bg-sky-500/10 text-sky-600 dark:text-sky-400" },
  medium: { label: "ปานกลาง", className: "border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  high: { label: "สูง", className: "border-red-500/25 bg-red-500/10 text-red-600 dark:text-red-400" },
};

const CYAN = "hsl(185 96% 45%)";
const BLUE = "hsl(210 100% 56%)";
const AMBER = "hsl(38 92% 50%)";
const RED = "hsl(0 84% 60%)";
const VIOLET = "hsl(262 83% 66%)";
const CATEGORY_COLORS = [CYAN, BLUE, AMBER, VIOLET, RED];

type GroupBy = "week" | "month" | "year";

function isoWeekKey(d: Date) {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

function monthKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function yearKey(d: Date) {
  return String(d.getFullYear() + 543); // พ.ศ.
}

function groupKey(d: Date, groupBy: GroupBy) {
  if (groupBy === "week") return isoWeekKey(d);
  if (groupBy === "year") return yearKey(d);
  return monthKey(d);
}

export function RepairRequestsReport({ requests, departments }: Props) {
  const [deptFilter, setDeptFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");
  const [groupBy, setGroupBy] = useState<GroupBy>("month");

  const filtered = useMemo(() => {
    return requests.filter((r) => {
      if (deptFilter !== "all" && String(r.departmentId ?? "none") !== deptFilter) return false;
      if (typeFilter !== "all" && !r.problemTypes.includes(typeFilter)) return false;
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      const created = new Date(r.createdAt);
      if (dateFrom && created < new Date(dateFrom)) return false;
      if (dateTo && created > new Date(dateTo + "T23:59:59")) return false;
      return true;
    });
  }, [requests, deptFilter, typeFilter, statusFilter, dateFrom, dateTo]);

  const stats = useMemo(() => {
    const s = { total: filtered.length, new: 0, reviewing: 0, converted: 0, closed: 0, high: 0 };
    for (const r of filtered) {
      s[r.status as keyof typeof s] = (s[r.status as keyof typeof s] ?? 0) + 1;
      if (r.priority === "high") s.high++;
    }
    return s;
  }, [filtered]);

  // เวลาแก้เฉลี่ย (วัน) จากคำร้องที่ปิดแล้ว (closedAt − createdAt)
  const resolution = useMemo(() => {
    const durs: number[] = [];
    for (const r of filtered) {
      if (!r.closedAt) continue;
      const d = (new Date(r.closedAt).getTime() - new Date(r.createdAt).getTime()) / 86400000;
      if (d >= 0) durs.push(d);
    }
    if (durs.length === 0) return { avg: null as number | null, count: 0 };
    return { avg: durs.reduce((a, b) => a + b, 0) / durs.length, count: durs.length };
  }, [filtered]);

  // แนวโน้ม: เปิด (createdAt) vs ปิด (closedAt) ต่อช่วงเวลา
  const trendData = useMemo(() => {
    const map = new Map<string, { opened: number; closed: number }>();
    const bump = (key: string, f: "opened" | "closed") => {
      const cur = map.get(key) ?? { opened: 0, closed: 0 };
      cur[f]++; map.set(key, cur);
    };
    for (const r of filtered) {
      bump(groupKey(new Date(r.createdAt), groupBy), "opened");
      if (r.closedAt) bump(groupKey(new Date(r.closedAt), groupBy), "closed");
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([period, v]) => ({ period, count: v.opened, closed: v.closed }));
  }, [filtered, groupBy]);

  const byDepartment = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of filtered) {
      const key = r.departmentName ?? "ไม่ระบุ";
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);
  }, [filtered]);

  const byProblemType = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of filtered) {
      for (const pt of r.problemTypes) {
        const label = PROBLEM_TYPE_LABELS[pt] ?? pt;
        map.set(label, (map.get(label) ?? 0) + 1);
      }
    }
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [filtered]);

  function exportCsv() {
    const headers = ["เลขที่คำร้อง", "ผู้แจ้ง", "เบอร์โทร", "แผนก", "ประเภทปัญหา", "รายละเอียด", "สถานที่", "ความเร่งด่วน", "สถานะ", "วันที่แจ้ง"];
    const rows = filtered.map((r) => [
      r.requestNo,
      r.reporterName,
      r.reporterPhone ?? "",
      r.departmentName ?? "",
      r.problemTypes.map((pt) => PROBLEM_TYPE_LABELS[pt] ?? pt).join("; "),
      r.description.replace(/"/g, '""'),
      r.location,
      PRIORITY_META[r.priority]?.label ?? r.priority,
      STATUS_META[r.status]?.label ?? r.status,
      formatDate(r.createdAt),
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => `"${cell}"`).join(","))
      .join("\r\n");
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `repair-requests-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function exportXlsx() {
    const XLSX = await import("xlsx");
    const rows = filtered.map((r) => ({
      "เลขที่คำร้อง": r.requestNo,
      "ผู้แจ้ง": r.reporterName,
      "เบอร์โทร": r.reporterPhone ?? "",
      "แผนก": r.departmentName ?? "",
      "ประเภทปัญหา": r.problemTypes.map((pt) => PROBLEM_TYPE_LABELS[pt] ?? pt).join("; "),
      "รายละเอียด": r.description,
      "สถานที่": r.location,
      "ความเร่งด่วน": PRIORITY_META[r.priority]?.label ?? r.priority,
      "สถานะ": STATUS_META[r.status]?.label ?? r.status,
      "วันที่แจ้ง": formatDate(r.createdAt),
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "requests");
    XLSX.writeFile(wb, `repair-requests-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  return (
    <div className="print-root space-y-6">
      {/* Filters */}
      <Card className="no-print">
        <CardContent className="flex flex-wrap items-end gap-3 p-4">
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-medium text-muted-foreground">แผนก</label>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="h-9 rounded-lg border border-border bg-muted/50 px-3 text-xs focus:border-primary/50 focus:outline-none"
            >
              <option value="all">ทุกแผนก</option>
              {departments.map((d) => (
                <option key={d.id} value={String(d.id)}>{d.name}</option>
              ))}
              <option value="none">ไม่ระบุแผนก</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-medium text-muted-foreground">ประเภทปัญหา</label>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="h-9 rounded-lg border border-border bg-muted/50 px-3 text-xs focus:border-primary/50 focus:outline-none"
            >
              <option value="all">ทุกประเภท</option>
              <option value="hardware">Hardware</option>
              <option value="software">Software</option>
              <option value="network">Network</option>
              <option value="other">อื่นๆ</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-medium text-muted-foreground">สถานะ</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 rounded-lg border border-border bg-muted/50 px-3 text-xs focus:border-primary/50 focus:outline-none"
            >
              <option value="all">ทุกสถานะ</option>
              <option value="new">ใหม่</option>
              <option value="reviewing">กำลังตรวจสอบ</option>
              <option value="converted">แปลงแล้ว</option>
              <option value="closed">ปิดแล้ว</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-medium text-muted-foreground">ตั้งแต่วันที่</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="h-9 rounded-lg border border-border bg-muted/50 px-3 text-xs focus:border-primary/50 focus:outline-none"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-medium text-muted-foreground">ถึงวันที่</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="h-9 rounded-lg border border-border bg-muted/50 px-3 text-xs focus:border-primary/50 focus:outline-none"
            />
          </div>

          <div className="ml-auto flex items-center gap-2">
            <button onClick={exportCsv} className="flex h-9 items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-3 text-xs font-medium transition-colors hover:bg-muted/70">
              <Download className="h-3.5 w-3.5" /> CSV
            </button>
            <button onClick={exportXlsx} className="flex h-9 items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-3 text-xs font-medium transition-colors hover:bg-muted/70">
              <FileSpreadsheet className="h-3.5 w-3.5" /> Excel
            </button>
            <button onClick={() => window.print()} className="flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:brightness-110">
              <Printer className="h-3.5 w-3.5" /> พิมพ์ / PDF
            </button>
          </div>
        </CardContent>
      </Card>

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
        {[
          { label: "ทั้งหมด", value: String(stats.total), color: "text-primary" },
          { label: "ใหม่", value: String(stats.new), color: "text-sky-500" },
          { label: "กำลังตรวจสอบ", value: String(stats.reviewing), color: "text-amber-500" },
          { label: "แปลงแล้ว", value: String(stats.converted), color: "text-emerald-500" },
          { label: "ปิดแล้ว", value: String(stats.closed), color: "text-muted-foreground" },
          { label: "ความเร่งด่วนสูง", value: String(stats.high), color: "text-red-500" },
          { label: "เวลาแก้เฉลี่ย", value: resolution.avg == null ? "—" : `${resolution.avg.toFixed(1)} วัน`, color: "text-violet-500", sub: resolution.count > 0 ? `จาก ${resolution.count} คำร้อง` : undefined },
        ].map((s) => (
          <Card key={s.label}>
            <CardContent className="p-4">
              <p className="text-[11px] text-muted-foreground">{s.label}</p>
              <p className={cn("mt-1 text-2xl font-bold tabular-nums", s.color)}>{s.value}</p>
              {"sub" in s && s.sub && <p className="text-[10px] text-muted-foreground/70">{s.sub}</p>}
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Trend chart */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="flex items-center gap-2 text-sm font-semibold">
            <CalendarRange className="h-4 w-4 text-primary" /> แนวโน้มคำร้องแจ้งปัญหา
          </CardTitle>
          <div className="flex gap-1">
            {(["week", "month", "year"] as GroupBy[]).map((g) => (
              <button
                key={g}
                onClick={() => setGroupBy(g)}
                className={cn(
                  "rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors",
                  groupBy === g ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted/40"
                )}
              >
                {g === "week" ? "รายสัปดาห์" : g === "month" ? "รายเดือน" : "รายปี"}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          {trendData.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">ไม่มีข้อมูลในช่วงที่เลือก</p>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={trendData} margin={{ left: 4, right: 16, top: 8, bottom: 4 }}>
                <defs>
                  <linearGradient id="rrTrend" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={CYAN} stopOpacity={0.98} />
                    <stop offset="100%" stopColor={CYAN} stopOpacity={0.35} />
                  </linearGradient>
                  <linearGradient id="rrClosed" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={VIOLET} stopOpacity={0.95} />
                    <stop offset="100%" stopColor={VIOLET} stopOpacity={0.32} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
                <XAxis dataKey="period" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} stroke="hsl(var(--border))" />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} stroke="hsl(var(--border))" width={32} />
                <Tooltip
                  contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 12, fontSize: 12 }}
                  cursor={{ fill: "hsl(var(--primary) / 0.06)" }}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="count" name="เปิด" radius={[6, 6, 0, 0]} fill="url(#rrTrend)" />
                <Bar dataKey="closed" name="ปิด" radius={[6, 6, 0, 0]} fill="url(#rrClosed)" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* By department */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <Building2 className="h-4 w-4 text-primary" /> แยกตามแผนก (Top 10)
            </CardTitle>
          </CardHeader>
          <CardContent>
            {byDepartment.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">ไม่มีข้อมูล</p>
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={byDepartment} layout="vertical" margin={{ left: 8, right: 24, top: 4, bottom: 4 }}>
                  <defs>
                    <linearGradient id="rrDept" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor={BLUE} stopOpacity={0.95} />
                      <stop offset="100%" stopColor={BLUE} stopOpacity={0.4} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid horizontal={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} stroke="hsl(var(--border))" />
                  <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} stroke="hsl(var(--border))" />
                  <Tooltip
                    contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 12, fontSize: 12 }}
                    cursor={{ fill: "hsl(var(--primary) / 0.06)" }}
                  />
                  <Bar dataKey="count" name="จำนวนคำร้อง" radius={[0, 6, 6, 0]} fill="url(#rrDept)" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* By problem type */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <Wrench className="h-4 w-4 text-primary" /> แยกตามประเภทปัญหา
            </CardTitle>
          </CardHeader>
          <CardContent>
            {byProblemType.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">ไม่มีข้อมูล</p>
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <PieChart>
                  <defs>
                    {CATEGORY_COLORS.map((c, i) => (
                      <linearGradient key={i} id={`rrCat${i}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={c} stopOpacity={1} />
                        <stop offset="100%" stopColor={c} stopOpacity={0.55} />
                      </linearGradient>
                    ))}
                  </defs>
                  <Pie data={byProblemType} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={50} outerRadius={85} paddingAngle={3} cornerRadius={6}>
                    {byProblemType.map((_, i) => (
                      <Cell key={i} fill={`url(#rrCat${i % CATEGORY_COLORS.length})`} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 12, fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Filtered table */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">รายการที่ตรงกับตัวกรอง ({filtered.length})</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-2.5">เลขที่</th>
                <th className="px-4 py-2.5">ผู้แจ้ง</th>
                <th className="px-4 py-2.5">แผนก</th>
                <th className="px-4 py-2.5">ประเภท</th>
                <th className="px-4 py-2.5">ความเร่งด่วน</th>
                <th className="px-4 py-2.5">สถานะ</th>
                <th className="px-4 py-2.5">วันที่แจ้ง</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.slice(0, 100).map((r) => (
                <tr key={r.id} className="hover:bg-muted/20">
                  <td className="px-4 py-2.5 font-mono text-primary">{r.requestNo}</td>
                  <td className="px-4 py-2.5">{r.reporterName}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{r.departmentName ?? "-"}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">
                    {r.problemTypes.map((pt) => PROBLEM_TYPE_LABELS[pt] ?? pt).join(", ")}
                  </td>
                  <td className="px-4 py-2.5">
                    <Badge className={PRIORITY_META[r.priority]?.className}>{PRIORITY_META[r.priority]?.label ?? r.priority}</Badge>
                  </td>
                  <td className="px-4 py-2.5">
                    <Badge variant={STATUS_META[r.status]?.variant ?? "spare"}>{STATUS_META[r.status]?.label ?? r.status}</Badge>
                  </td>
                  <td className="px-4 py-2.5 text-muted-foreground">{formatDate(r.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length > 100 && (
            <p className="px-4 py-3 text-[11px] text-muted-foreground">
              แสดง 100 จาก {filtered.length} รายการ — ใช้ Export CSV เพื่อดูทั้งหมด
            </p>
          )}
          {filtered.length === 0 && (
            <p className="px-4 py-8 text-center text-xs text-muted-foreground">ไม่มีรายการที่ตรงกับตัวกรอง</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
