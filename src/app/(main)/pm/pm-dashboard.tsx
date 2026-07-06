"use client";

import { useMemo, useState } from "react";
import {
  Plus,
  ListChecks,
  CalendarDays,
  CheckCircle2,
  Clock,
  Monitor,
  Printer,
  Network,
  Camera,
  Server,
  FileEdit,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn, formatDate } from "@/lib/utils";
import { AddPmModal } from "./add-pm-modal";
import { BulkPmModal } from "./bulk-pm-modal";
import { RecordResult } from "./record-result";
import { PmCalendar } from "./pm-calendar";
import { Layers } from "lucide-react";

export type PmDeviceTypeValue = "computer" | "printer" | "network" | "cctv" | "server" | "custom";
export type PmStatusValue = "pending" | "in_progress" | "done";

export type PmChecklistItemRow = {
  id: number;
  label: string;
  checked: boolean;
  sortOrder: number;
};

export type PmScheduleRow = {
  id: number;
  pmNo: string;
  deviceType: PmDeviceTypeValue;
  deviceName: string;
  location: string | null;
  assignedToId: number | null;
  assignedToName: string | null;
  dueDate: string;
  completedDate: string | null;
  status: PmStatusValue;
  notes: string | null;
  checklistItems: PmChecklistItemRow[];
};

export type EmployeeOption = { id: number; fullName: string };

export type PmAssetOption = {
  id: number;
  assetId: string;
  deviceName: string;
  location: string | null;
  categoryCode: string;
  categoryName: string;
  deviceType: PmDeviceTypeValue;
};

const DEVICE_TYPE_META: Record<PmDeviceTypeValue, { label: string; icon: typeof Monitor }> = {
  computer: { label: "คอมพิวเตอร์", icon: Monitor },
  printer: { label: "เครื่องพิมพ์", icon: Printer },
  network: { label: "อุปกรณ์เครือข่าย", icon: Network },
  cctv: { label: "กล้อง CCTV", icon: Camera },
  server: { label: "เซิร์ฟเวอร์", icon: Server },
  custom: { label: "กำหนดเอง", icon: FileEdit },
};

const STATUS_META: Record<PmStatusValue, { label: string; className: string }> = {
  done: { label: "เสร็จ", className: "border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  in_progress: { label: "ดำเนินการ", className: "border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  pending: { label: "รอ", className: "border-red-500/25 bg-red-500/10 text-red-600 dark:text-red-400" },
};

function StatCard({ label, value, icon: Icon, tone }: { label: string; value: string; icon: typeof ListChecks; tone: string }) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[11px] text-muted-foreground">{label}</p>
          <p className="mt-1 font-manrope text-2xl font-semibold text-foreground tabular-nums">{value}</p>
        </div>
        <div className={cn("flex h-9 w-9 items-center justify-center rounded-xl", tone)}>
          <Icon className="h-4.5 w-4.5" />
        </div>
      </div>
    </Card>
  );
}

export function PmDashboard({
  schedules,
  employees,
  assetOptions = [],
  stats,
}: {
  schedules: PmScheduleRow[];
  employees: EmployeeOption[];
  assetOptions?: PmAssetOption[];
  stats: { total: number; completed: number; pending: number; completionRate: number };
}) {
  const [tab, setTab] = useState<"list" | "calendar">("list");
  const [addOpen, setAddOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | PmStatusValue>("all");
  const [yearFilter, setYearFilter] = useState<"all" | number>("all");
  const [monthFilter, setMonthFilter] = useState<"all" | number>("all");
  const [recordTarget, setRecordTarget] = useState<PmScheduleRow | null>(null);

  const years = useMemo(() => {
    const set = new Set<number>();
    schedules.forEach((s) => set.add(new Date(s.dueDate).getFullYear() + 543));
    return Array.from(set).sort((a, b) => b - a);
  }, [schedules]);

  const filtered = useMemo(() => {
    return schedules.filter((s) => {
      if (statusFilter !== "all" && s.status !== statusFilter) return false;
      const d = new Date(s.dueDate);
      if (yearFilter !== "all" && d.getFullYear() + 543 !== yearFilter) return false;
      if (monthFilter !== "all" && d.getMonth() + 1 !== monthFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = [s.pmNo, s.deviceName, s.location, s.assignedToName].filter(Boolean).join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [schedules, statusFilter, yearFilter, monthFilter, search]);

  const pendingSchedules = useMemo(() => schedules.filter((s) => s.status !== "done"), [schedules]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="ทั้งหมด" value={String(stats.total)} icon={ListChecks} tone="bg-primary/10 text-primary" />
        <StatCard label="เสร็จสมบูรณ์" value={String(stats.completed)} icon={CheckCircle2} tone="bg-emerald-500/10 text-emerald-500" />
        <StatCard label="รอดำเนินการ" value={String(stats.pending)} icon={Clock} tone="bg-amber-500/10 text-amber-500" />
        <StatCard label="อัตราเสร็จสมบูรณ์" value={`${stats.completionRate}%`} icon={CalendarDays} tone="bg-sky-500/10 text-sky-500" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 rounded-xl border border-border bg-card/60 p-1">
          <button
            onClick={() => setTab("list")}
            className={cn("rounded-lg px-3 py-1.5 text-xs font-medium transition-all", tab === "list" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground")}
          >
            รายการ
          </button>
          <button
            onClick={() => setTab("calendar")}
            className={cn("rounded-lg px-3 py-1.5 text-xs font-medium transition-all", tab === "calendar" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground")}
          >
            ปฏิทิน
          </button>
        </div>

        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setBulkOpen(true)}>
            <Layers className="h-4 w-4" /> สร้างแผน PM (หลายเครื่อง)
          </Button>
          <Button size="sm" onClick={() => setAddOpen(true)}>
            <Plus className="h-4 w-4" /> เพิ่มแผน PM
          </Button>
        </div>
      </div>

      <RecordResult
        schedules={pendingSchedules}
        preselected={recordTarget}
        onDoneSelect={() => setRecordTarget(null)}
      />

      {tab === "list" && (
        <>
          <Card className="flex flex-wrap items-center gap-3 p-4">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหารหัส PM, อุปกรณ์, ผู้รับผิดชอบ..."
              className="w-full sm:w-64"
            />
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as "all" | PmStatusValue)} className="w-36">
              <option value="all">ทุกสถานะ</option>
              <option value="pending">รอดำเนินการ</option>
              <option value="in_progress">กำลังดำเนินการ</option>
              <option value="done">เสร็จสมบูรณ์</option>
            </Select>
            <Select value={String(yearFilter)} onChange={(e) => setYearFilter(e.target.value === "all" ? "all" : Number(e.target.value))} className="w-28">
              <option value="all">ทุกปี</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </Select>
            <Select value={String(monthFilter)} onChange={(e) => setMonthFilter(e.target.value === "all" ? "all" : Number(e.target.value))} className="w-32">
              <option value="all">ทุกเดือน</option>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <option key={m} value={m}>
                  เดือน {m}
                </option>
              ))}
            </Select>
          </Card>

          {filtered.length === 0 ? (
            <Card className="flex flex-col items-center justify-center gap-2 p-12 text-center">
              <ListChecks className="h-8 w-8 text-muted-foreground/50" />
              <p className="text-sm text-muted-foreground">ยังไม่มีแผน PM ที่ตรงกับเงื่อนไข</p>
            </Card>
          ) : (
            <Card className="overflow-x-auto p-0">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border text-[11px] text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">รหัส PM</th>
                    <th className="px-4 py-3 font-medium">ประเภท</th>
                    <th className="px-4 py-3 font-medium">อุปกรณ์/สถานที่</th>
                    <th className="px-4 py-3 font-medium">วันที่กำหนด</th>
                    <th className="px-4 py-3 font-medium">วันที่เสร็จ</th>
                    <th className="px-4 py-3 font-medium">ผู้รับผิดชอบ</th>
                    <th className="px-4 py-3 font-medium">งาน</th>
                    <th className="px-4 py-3 font-medium">สถานะ</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((s) => {
                    const Icon = DEVICE_TYPE_META[s.deviceType].icon;
                    const doneCount = s.checklistItems.filter((c) => c.checked).length;
                    const totalCount = s.checklistItems.length;
                    const pct = totalCount ? Math.round((doneCount / totalCount) * 100) : 0;
                    const clickable = s.status !== "done";
                    return (
                      <tr
                        key={s.id}
                        onClick={() => clickable && setRecordTarget(s)}
                        className={cn("border-b border-border/60 last:border-0", clickable && "cursor-pointer hover:bg-foreground/[0.03]")}
                      >
                        <td className="px-4 py-3 font-mono text-primary">{s.pmNo}</td>
                        <td className="px-4 py-3">
                          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary" title={DEVICE_TYPE_META[s.deviceType].label}>
                            <Icon className="h-3.5 w-3.5" />
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-foreground">{s.deviceName}</p>
                          <p className="text-[11px] text-muted-foreground">{s.location ?? "-"}</p>
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{formatDate(s.dueDate)}</td>
                        <td className="px-4 py-3 text-muted-foreground">{s.completedDate ? formatDate(s.completedDate) : "-"}</td>
                        <td className="px-4 py-3">
                          <Badge>{s.assignedToName ?? "-"}</Badge>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span className="tabular-nums text-muted-foreground">
                              {doneCount}/{totalCount}
                            </span>
                            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
                              <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant="outline" className={STATUS_META[s.status].className}>
                            {s.status === "done" ? <CheckCircle2 className="mr-1 inline h-3 w-3" /> : <Clock className="mr-1 inline h-3 w-3" />}
                            {STATUS_META[s.status].label}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Card>
          )}
        </>
      )}

      {tab === "calendar" && <PmCalendar schedules={schedules} />}

      <AddPmModal open={addOpen} onOpenChange={setAddOpen} employees={employees} />
      <BulkPmModal open={bulkOpen} onOpenChange={setBulkOpen} employees={employees} assetOptions={assetOptions} />
    </div>
  );
}

export { DEVICE_TYPE_META, STATUS_META };
