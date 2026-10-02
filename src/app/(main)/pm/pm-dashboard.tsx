"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Plus,
  ListChecks,
  CalendarDays,
  CheckCircle2,
  Clock,
  FileEdit,
  Trash2,
  Building2,
  User,
  Layers,
  Printer,
} from "lucide-react";
import { PM_TYPES, type PmTypeDef } from "@/lib/pm-types";
import type { PmDeviceType } from "@prisma/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { cn, formatDate } from "@/lib/utils";
import { deletePmSchedule, deletePmBatch } from "@/lib/actions/pm";
import { AddPmModal } from "./add-pm-modal";
import { BulkPmModal } from "./bulk-pm-modal";
import { PendingPmCard } from "./pending-pm-card";
import { CopyPmRoundDialog } from "@/components/pm/copy-pm-round-dialog";
import type { PmTemplateOption } from "@/components/pm/template-checklist-box";
import { summarizeProgress, type PmItemKindValue, type PmItemResultValue } from "@/lib/pm-item-result";
import { EventCalendar, type CalendarEvent, type CalendarKindMeta } from "@/components/shared/event-calendar";

/* PM เคยมีปฏิทินของตัวเอง 132 บรรทัด แยกจาก EventCalendar ที่อีก 3 หน้าใช้อยู่
   ยุบมาใช้ตัวกลางแล้วได้มุมมองรายการ/สถานะเลยกำหนด/ไอคอน มาฟรี และเลิก maintain สองตัว
   จัดกลุ่มตามสถานะงาน (ไม่ใช่ชนิดอุปกรณ์) เพราะคำถามบนปฏิทินคือ "อันไหนยังไม่เสร็จ" */
const PM_KIND_META: Record<string, CalendarKindMeta> = {
  overdue: { cls: "border-l-4 border-l-destructive bg-destructive/5 text-destructive", dotCls: "bg-destructive", legendLabel: "ยังไม่เริ่ม", icon: "pm" },
  in_progress: { cls: "border-l-4 border-l-warm bg-warm/5 text-warm", dotCls: "bg-warm", legendLabel: "กำลังตรวจ", icon: "pm" },
  done: { cls: "border-l-4 border-l-primary bg-primary/5 text-primary", dotCls: "bg-primary", legendLabel: "ตรวจแล้ว", icon: "pm" },
};

export type PmDeviceTypeValue = PmDeviceType;
export type PmCategoryOption = { key: PmDeviceTypeValue; categoryCode: string | null; label: string };
export type PmStatusValue = "pending" | "in_progress" | "done";

export type PmChecklistItemRow = {
  id: number;
  label: string;
  checked: boolean;
  sortOrder: number;
  /** null = ไม่มีสัญญาณจาก Agent เลย ต้องติ๊กมือเสมอ (ดู docs/adr/0009-pm-checklist-agent-autocheck.md) */
  ruleKey: string | null;
  /** true = เคยมีคนติ๊ก/ยกเลิกเอง — auto-check จะไม่แตะ checked ของ item นี้อีก */
  manualOverride: boolean;
  /** ชนิดข้อ + ผลรายข้อ (ADR 0024) — ใช้นับความคืบหน้าในตาราง; รายละเอียดเต็มอยู่หน้า /pm/task/[pmNo] */
  kind: PmItemKindValue;
  required: boolean;
  result: PmItemResultValue | null;
  valueText: string | null;
};

/** "ตอบแล้ว/ทั้งหมด" ของงานหนึ่ง — ไม่นับหัวข้อกลุ่ม */
function taskProgress(items: PmChecklistItemRow[]): { done: number; total: number; pct: number } {
  const s = summarizeProgress(items);
  return { done: s.answered, total: s.total, pct: s.total ? Math.round((s.answered / s.total) * 100) : 0 };
}

export type PmScheduleRow = {
  id: number;
  pmNo: string;
  batchId: number | null;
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

export type PmBatchRow = {
  id: number;
  batchNo: string;
  title: string;
  deviceType: PmDeviceTypeValue;
  deptName: string | null;
  assignedToName: string | null;
  scheduledDate: string;
  fiscalYear: number;
  taskTotal: number;
  taskDone: number;
};

export type EmployeeOption = { id: number; fullName: string };
export type DepartmentOption = { id: number; name: string };

export type PmAssetOption = {
  id: number;
  assetId: string;
  deviceName: string;
  location: string | null;
  /** แสดงผล/ค้นหาเท่านั้น — location ด้านบนคือค่าที่บันทึกลงงาน PM (location ?? แผนก) ห้ามเปลี่ยนความหมาย */
  department?: string | null;
  categoryCode: string;
  categoryName: string;
  deviceType: PmDeviceTypeValue;
};

type DeviceTypeMeta = Record<PmDeviceTypeValue, { label: string; icon: PmTypeDef["icon"] }>;

/** label มาจาก DB (pmCategories prop จาก AssetCategory จริง) — ไอคอนมาจาก pm-types.ts
 *  ค่า default กัน key ที่ยังไม่มีใน pmCategories (ไม่ควรเกิดขึ้นแต่กันไว้ไม่ให้หน้าเว็บพัง) */
function buildDeviceTypeMeta(pmCategories: PmCategoryOption[]): DeviceTypeMeta {
  const labelOf = new Map(pmCategories.map((c) => [c.key, c.label]));
  return Object.fromEntries(
    PM_TYPES.map((t) => [t.key, { label: labelOf.get(t.key) ?? t.key, icon: t.icon }])
  ) as DeviceTypeMeta;
}

const STATUS_META: Record<PmStatusValue, { label: string; className: string }> = {
  done: { label: "เสร็จ", className: "border-primary/25 bg-primary/10 text-primary" },
  in_progress: { label: "ดำเนินการ", className: "border-warm/25 bg-warm/10 text-warm" },
  pending: { label: "รอ", className: "border-destructive/25 bg-destructive/10 text-destructive" },
};

function StatCard({ label, value, icon: Icon, tone }: { label: string; value: string; icon: typeof ListChecks; tone: string }) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs text-muted-foreground">{label}</p>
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
  batches = [],
  employees,
  assetOptions = [],
  departments = [],
  pmCategories,
  templates = [],
  stats,
  initialSearch = "",
}: {
  /** ลิงก์จากปฏิทิน (/pm?q=PM-xxxx) — เปิดมาแล้วค้นหาตั้งต้นให้เห็นรายการนั้นทันที */
  initialSearch?: string;
  schedules: PmScheduleRow[];
  batches?: PmBatchRow[];
  employees: EmployeeOption[];
  assetOptions?: PmAssetOption[];
  departments?: DepartmentOption[];
  pmCategories: PmCategoryOption[];
  /** แม่แบบ Checklist ที่ใช้งานอยู่ (ADR 0024) — modal สร้าง PM เลือกจากนี้ */
  templates?: PmTemplateOption[];
  stats: { total: number; completed: number; pending: number; completionRate: number };
}) {
  const DEVICE_TYPE_META = useMemo(() => buildDeviceTypeMeta(pmCategories), [pmCategories]);
  const router = useRouter();
  const [deleting, startDelete] = useTransition();
  const [tab, setTab] = useState<"list" | "calendar">("list");
  const [addOpen, setAddOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [search, setSearch] = useState(initialSearch);
  const [statusFilter, setStatusFilter] = useState<"all" | PmStatusValue>("all");
  const [yearFilter, setYearFilter] = useState<"all" | number>("all");
  const [monthFilter, setMonthFilter] = useState<"all" | number>("all");
  // กดงานไหนก็พาไปหน้าบันทึกผล/ดูผลของงานนั้นเต็มหน้า (ทั้งงานค้างและงานที่ปิดแล้ว)
  const openTask = (t: PmScheduleRow) => router.push(`/pm/task/${encodeURIComponent(t.pmNo)}`);
  const [pendingDelete, setPendingDelete] = useState<{ kind: "task" | "batch"; id: number; label: string; count?: number } | null>(null);

  function confirmDelete() {
    const d = pendingDelete;
    if (!d) return;
    startDelete(async () => {
      const r = d.kind === "task" ? await deletePmSchedule(d.id) : await deletePmBatch(d.id);
      if (r.success) { toast.success(d.kind === "task" ? "ลบแผน PM แล้ว" : "ลบรอบ PM แล้ว"); setPendingDelete(null); router.refresh(); }
      else toast.error(r.error ?? "ลบไม่สำเร็จ");
    });
  }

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

  /* ยังไม่มีแผนเลย (P1): สถิติ 0/0/0/0% + ช่องค้นหา + ตัวกรอง 3 ตัว ไม่มีความหมายอะไร — เหลือ empty state
     เดียวที่บอกขั้นตอนเริ่มต้น + ปุ่มสร้าง · modal ยัง mount ไว้เพื่อให้ปุ่มเปิดได้ */
  if (schedules.length === 0) {
    return (
      <div className="space-y-4">
        <Card className="flex flex-col items-center gap-4 p-8 text-center sm:p-12">
          <ListChecks className="h-10 w-10 text-muted-foreground" aria-hidden />
          <div className="space-y-1">
            <h2 className="font-manrope text-base font-semibold text-foreground">ยังไม่มีแผน PM</h2>
            <p className="mx-auto max-w-md text-sm text-muted-foreground">
              เริ่มจากสร้างแผนบำรุงรักษาเชิงป้องกันให้เครื่อง แล้วระบบจะติดตามกำหนดตรวจและให้ช่างบันทึกผลตามเช็คลิสต์
            </p>
          </div>
          <div className="grid w-full max-w-xl grid-cols-1 gap-3 text-left sm:grid-cols-2">
            <button type="button" onClick={() => setBulkOpen(true)} className="surface rounded-xl p-4 text-left transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
              <span className="flex items-center gap-2 text-sm font-semibold text-foreground"><Layers className="h-4 w-4 text-primary" aria-hidden /> สร้างรอบ PM (โปรเจค)</span>
              <span className="mt-1 block text-xs text-muted-foreground">ตั้งแผนครั้งเดียวให้หลายเครื่องพร้อมกัน เช่น PM คอมพิวเตอร์ทั้งแผนกประจำไตรมาส</span>
            </button>
            <button type="button" onClick={() => setAddOpen(true)} className="surface rounded-xl p-4 text-left transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
              <span className="flex items-center gap-2 text-sm font-semibold text-foreground"><Plus className="h-4 w-4 text-primary" aria-hidden /> PM เดี่ยว</span>
              <span className="mt-1 block text-xs text-muted-foreground">สร้างแผนให้เครื่องเดียว เหมาะกับงานนอกรอบหรือเครื่องที่ต้องดูแลเป็นพิเศษ</span>
            </button>
          </div>
        </Card>
        <AddPmModal open={addOpen} onOpenChange={setAddOpen} employees={employees} pmCategories={pmCategories} templates={templates} />
        <BulkPmModal open={bulkOpen} onOpenChange={setBulkOpen} employees={employees} assetOptions={assetOptions} departments={departments} pmCategories={pmCategories} templates={templates} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="ทั้งหมด" value={String(stats.total)} icon={ListChecks} tone="bg-primary/10 text-primary" />
        <StatCard label="เสร็จสมบูรณ์" value={String(stats.completed)} icon={CheckCircle2} tone="bg-primary/10 text-primary" />
        <StatCard label="รอดำเนินการ" value={String(stats.pending)} icon={Clock} tone="bg-warm/10 text-warm" />
        <StatCard label="อัตราเสร็จสมบูรณ์" value={`${stats.completionRate}%`} icon={CalendarDays} tone="bg-violet/10 text-violet" />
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
          <Button size="sm" onClick={() => setBulkOpen(true)} title="ตั้งแผนครั้งเดียวให้หลายเครื่องพร้อมกัน (เช่น ทั้งแผนกประจำไตรมาส)">
            <Layers className="h-4 w-4" /> สร้างรอบ PM (โปรเจค)
          </Button>
          <Button size="sm" variant="outline" onClick={() => setAddOpen(true)} title="สร้างแผนให้เครื่องเดียว (งานนอกรอบ)">
            <Plus className="h-4 w-4" /> PM เดี่ยว
          </Button>
        </div>
      </div>

      <p className="-mt-2 text-2xs text-muted-foreground sm:text-xs">
        <b className="font-semibold text-foreground">รอบ PM</b> = ตั้งแผนให้หลายเครื่องในครั้งเดียว · <b className="font-semibold text-foreground">PM เดี่ยว</b> = เครื่องเดียว
      </p>

      <PendingPmCard tasks={pendingSchedules} />

      {tab === "list" && (
        <>
          <Card className="flex flex-wrap items-center gap-3 p-4">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหารหัส PM, อุปกรณ์, ผู้รับผิดชอบ..."
              className="w-full sm:w-64"
            />
            <Select aria-label="กรองตามสถานะ" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as "all" | PmStatusValue)} className="w-36">
              <option value="all">ทุกสถานะ</option>
              <option value="pending">รอดำเนินการ</option>
              <option value="in_progress">กำลังดำเนินการ</option>
              <option value="done">เสร็จสมบูรณ์</option>
            </Select>
            <Select aria-label="กรองตามปี" value={String(yearFilter)} onChange={(e) => setYearFilter(e.target.value === "all" ? "all" : Number(e.target.value))} className="w-28">
              <option value="all">ทุกปี</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </Select>
            <Select aria-label="กรองตามเดือน" value={String(monthFilter)} onChange={(e) => setMonthFilter(e.target.value === "all" ? "all" : Number(e.target.value))} className="w-32">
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
              <ListChecks className="h-8 w-8 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                {schedules.length === 0 ? "ยังไม่มีแผน PM — สร้างรอบ PM หรือ PM เดี่ยวจากปุ่มด้านบนเพื่อเริ่มต้น" : "ไม่พบแผน PM ที่ตรงกับตัวกรอง — ลองล้างตัวกรองหรือเปลี่ยนคำค้นหา"}
              </p>
            </Card>
          ) : (
            <div className="space-y-4">
              {/* รอบ/โปรเจค PM (batch) */}
              {batches
                .map((b) => ({ b, tasks: filtered.filter((t) => t.batchId === b.id) }))
                .filter((g) => g.tasks.length > 0)
                .map(({ b, tasks }) => (
                  <BatchCard
                    key={b.id}
                    batch={b}
                    tasks={tasks}
                    onRecord={openTask}
                    onDeleteTask={(t) => setPendingDelete({ kind: "task", id: t.id, label: t.pmNo })}
                    onDeleteBatch={() => setPendingDelete({ kind: "batch", id: b.id, label: b.title, count: b.taskTotal })}
                    deviceTypeMeta={DEVICE_TYPE_META}
                  />
                ))}

              {/* PM เดี่ยว (ไม่อยู่ในรอบ) */}
              {(() => {
                const standalone = filtered.filter((t) => t.batchId == null);
                if (standalone.length === 0) return null;
                return (
                  <Card className="overflow-hidden p-0">
                    <div className="flex items-center gap-2 border-b border-border px-4 py-3">
                      <FileEdit className="h-4 w-4 text-muted-foreground" aria-hidden />
                      <h3 className="font-manrope text-sm font-semibold text-foreground">PM เดี่ยว (ไม่อยู่ในรอบ)</h3>
                      <span className="text-xs text-muted-foreground">· {standalone.length} รายการ</span>
                    </div>
                    <TaskTable
                      tasks={standalone}
                      onRecord={openTask}
                      onDelete={(t) => setPendingDelete({ kind: "task", id: t.id, label: t.pmNo })}
                      deviceTypeMeta={DEVICE_TYPE_META}
                      showCopy
                    />
                  </Card>
                );
              })()}
            </div>
          )}
        </>
      )}

      {tab === "calendar" && (
        <EventCalendar
          events={schedules.map((s): CalendarEvent => ({
            key: String(s.id),
            date: s.dueDate,
            kind: s.status === "done" ? "done" : s.status === "in_progress" ? "in_progress" : "overdue",
            label: `${s.pmNo} · ${s.deviceName}`,
            href: "/pm",
          }))}
          kindMeta={PM_KIND_META}
        />
      )}

      <AddPmModal open={addOpen} onOpenChange={setAddOpen} employees={employees} pmCategories={pmCategories} templates={templates} />
      <BulkPmModal open={bulkOpen} onOpenChange={setBulkOpen} employees={employees} assetOptions={assetOptions} departments={departments} pmCategories={pmCategories} templates={templates} />

      {/* ยืนยันการลบ */}
      <Dialog open={!!pendingDelete} onOpenChange={(v) => !v && setPendingDelete(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive"><Trash2 className="h-4 w-4" /> ยืนยันการลบ</DialogTitle>
            <DialogDescription>
              {pendingDelete?.kind === "batch"
                ? `ลบรอบ PM "${pendingDelete?.label}" และงานทั้งหมด ${pendingDelete?.count ?? 0} เครื่องในรอบนี้? กู้คืนได้ภายหลังจาก ตั้งค่า → ถังขยะ`
                : `ลบแผน PM ${pendingDelete?.label}? กู้คืนได้ภายหลังจาก ตั้งค่า → ถังขยะ`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPendingDelete(null)} disabled={deleting}>ยกเลิก</Button>
            <Button variant="destructive" loading={deleting} onClick={confirmDelete}>ลบ</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** ตารางงาน PM รายเครื่อง (ใช้ทั้งในรอบและ PM เดี่ยว) */
function TaskTable({
  tasks,
  onRecord,
  onDelete,
  deviceTypeMeta,
  showCopy = false,
}: {
  tasks: PmScheduleRow[];
  onRecord: (t: PmScheduleRow) => void;
  onDelete: (t: PmScheduleRow) => void;
  deviceTypeMeta: DeviceTypeMeta;
  /** ปุ่ม "สร้างรอบถัดไป" ต่องานที่ปิดแล้ว — เฉพาะ PM เดี่ยว (งานในรอบใช้ปุ่มของทั้งรอบที่หัวการ์ดรอบ) */
  showCopy?: boolean;
}) {
  return (
    <>
    {/* ตาราง (≥md) — จอแคบสลับไปการ์ดข้างล่างแทน (Group B) */}
    <div className="hidden overflow-x-auto md:block">
      <table className="w-full text-left text-xs">
        <thead className="border-b border-border text-xs text-muted-foreground">
          <tr>
            <th className="px-4 py-3 font-medium">รหัส PM</th>
            <th className="px-4 py-3 font-medium">อุปกรณ์/สถานที่</th>
            <th className="px-4 py-3 font-medium">วันที่กำหนด</th>
            <th className="px-4 py-3 font-medium">วันที่เสร็จ</th>
            <th className="px-4 py-3 font-medium">ผู้รับผิดชอบ</th>
            <th className="px-4 py-3 font-medium">งาน</th>
            <th className="px-4 py-3 font-medium">สถานะ</th>
            <th className="px-4 py-3 font-medium text-right">จัดการ</th>
          </tr>
        </thead>
        <tbody>
          {tasks.map((s) => {
            const Icon = deviceTypeMeta[s.deviceType].icon;
            const { done: doneCount, total: totalCount, pct } = taskProgress(s.checklistItems);
            const clickable = true;
            return (
              <tr
                key={s.id}
                onClick={() => clickable && onRecord(s)}
                // เข้าด้วยคีย์บอร์ดได้ (P7) — แถวที่กดได้ต้อง focus ได้และกด Enter/Space เปิดบันทึกผลเหมือนคลิก
                tabIndex={clickable ? 0 : undefined}
                aria-label={clickable ? `${s.status === "done" ? "ดูผล" : "บันทึกผล"} PM ${s.pmNo} ${s.deviceName}` : undefined}
                onKeyDown={(e) => {
                  if (!clickable || e.target !== e.currentTarget) return;
                  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onRecord(s); }
                }}
                className={cn("border-b border-border/60 last:border-0", clickable && "cursor-pointer hover:bg-foreground/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50")}
              >
                <td className="px-4 py-3 font-mono text-primary">{s.pmNo}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary" title={deviceTypeMeta[s.deviceType].label}>
                      <Icon className="h-3.5 w-3.5" aria-hidden />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-foreground">{s.deviceName}</span>
                      <span className="block text-xs text-muted-foreground">{s.location ?? "-"}</span>
                    </span>
                  </div>
                </td>
                <td className="px-4 py-3 text-muted-foreground">{formatDate(s.dueDate)}</td>
                <td className="px-4 py-3 text-muted-foreground">{s.completedDate ? formatDate(s.completedDate) : "-"}</td>
                <td className="px-4 py-3"><Badge>{s.assignedToName ?? "-"}</Badge></td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className="tabular-nums text-muted-foreground">{doneCount}/{totalCount}</span>
                    <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <Badge variant="outline" className={STATUS_META[s.status].className}>
                    {s.status === "done" ? <CheckCircle2 className="mr-1 inline h-3 w-3" /> : <Clock className="mr-1 inline h-3 w-3" />}
                    {STATUS_META[s.status].label}
                  </Badge>
                </td>
                <td className="px-4 py-3 text-right">
                  {/* พิมพ์ใบบันทึกผล PM — ใช้งานได้ทุกสถานะ (รวมงานที่ปิดแล้ว ต่างจากคลิกแถวที่เปิดได้
                      เฉพาะงานยังไม่เสร็จ) คืน 404 ถ้ายังไม่ได้ตั้งค่าแม่แบบที่ /pm/settings — เปิดแท็บ
                      ใหม่แล้วให้เบราว์เซอร์แสดง error เอง (เหมือนปุ่มพิมพ์ใบ KPI) */}
                  <a
                    href={`/api/pm/${s.id}/overlay-pdf`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    aria-label={`พิมพ์ใบบันทึกผล PM ${s.pmNo}`}
                    title="พิมพ์ใบบันทึกผล PM"
                    className="inline-flex rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  >
                    <Printer className="h-3.5 w-3.5" />
                  </a>
                  {showCopy && s.status === "done" && <CopyPmRoundDialog source={{ kind: "schedule", id: s.id }} subject={s.pmNo} />}
                  <button
                    type="button"
                    aria-label={`ลบแผน PM ${s.pmNo}`}
                    title="ลบแผน PM"
                    onClick={(e) => { e.stopPropagation(); onDelete(s); }}
                    className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>

    {/* การ์ด (<md) — ข้อมูลชุดเดียวกับตาราง */}
    <div className="space-y-2 md:hidden">
      {tasks.map((s) => {
        const Icon = deviceTypeMeta[s.deviceType].icon;
        const { done: doneCount, total: totalCount, pct } = taskProgress(s.checklistItems);
        const clickable = true;
        return (
          <div
            key={s.id}
            onClick={() => clickable && onRecord(s)}
            tabIndex={clickable ? 0 : undefined}
            aria-label={clickable ? `${s.status === "done" ? "ดูผล" : "บันทึกผล"} PM ${s.pmNo} ${s.deviceName}` : undefined}
            onKeyDown={(e) => {
              if (!clickable || e.target !== e.currentTarget) return;
              if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onRecord(s); }
            }}
            className={cn("space-y-2 rounded-xl border border-border p-3.5", clickable && "cursor-pointer active:bg-foreground/[0.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50")}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary" title={deviceTypeMeta[s.deviceType].label}>
                  <Icon className="h-3.5 w-3.5" aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-foreground">{s.deviceName}</span>
                  <span className="block text-2xs text-muted-foreground">{s.location ?? "-"}</span>
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-3 sm:gap-0.5">
                <a
                  href={`/api/pm/${s.id}/overlay-pdf`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  aria-label={`พิมพ์ใบบันทึกผล PM ${s.pmNo}`}
                  title="พิมพ์ใบบันทึกผล PM"
                  className="tap-target inline-flex rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  <Printer className="h-3.5 w-3.5" />
                </a>
                {showCopy && s.status === "done" && <CopyPmRoundDialog source={{ kind: "schedule", id: s.id }} subject={s.pmNo} />}
                <button
                  type="button"
                  aria-label={`ลบแผน PM ${s.pmNo}`}
                  title="ลบแผน PM"
                  onClick={(e) => { e.stopPropagation(); onDelete(s); }}
                  className="tap-target rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <p className="font-mono text-2xs text-primary">{s.pmNo}</p>
            <div className="flex flex-wrap items-center gap-2 text-2xs text-muted-foreground">
              <span>กำหนด {formatDate(s.dueDate)}</span>
              {s.completedDate && <span>· เสร็จ {formatDate(s.completedDate)}</span>}
              <Badge>{s.assignedToName ?? "-"}</Badge>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-2xs tabular-nums text-muted-foreground">{doneCount}/{totalCount}</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
              </div>
              <Badge variant="outline" className={STATUS_META[s.status].className}>
                {s.status === "done" ? <CheckCircle2 className="mr-1 inline h-3 w-3" /> : <Clock className="mr-1 inline h-3 w-3" />}
                {STATUS_META[s.status].label}
              </Badge>
            </div>
          </div>
        );
      })}
    </div>
    </>
  );
}

/** การ์ดรอบ/โปรเจค PM (parent) — หัวรอบ + ตารางงานรายเครื่อง */
function BatchCard({
  batch,
  tasks,
  onRecord,
  onDeleteTask,
  onDeleteBatch,
  deviceTypeMeta,
}: {
  batch: PmBatchRow;
  tasks: PmScheduleRow[];
  onRecord: (t: PmScheduleRow) => void;
  onDeleteTask: (t: PmScheduleRow) => void;
  onDeleteBatch: () => void;
  deviceTypeMeta: DeviceTypeMeta;
}) {
  const Icon = deviceTypeMeta[batch.deviceType].icon;
  const pct = batch.taskTotal ? Math.round((batch.taskDone / batch.taskTotal) * 100) : 0;
  return (
    <Card className="overflow-hidden p-0">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border px-4 py-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary" title={deviceTypeMeta[batch.deviceType].label}>
          <Icon className="h-4 w-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="truncate font-manrope text-sm font-semibold text-foreground">{batch.title}</h3>
            <span className="shrink-0 font-mono text-2xs text-primary/70">{batch.batchNo}</span>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1"><CalendarDays className="h-3 w-3" aria-hidden /> {formatDate(batch.scheduledDate)} · ปีงบ {batch.fiscalYear}</span>
            {batch.deptName && <span className="inline-flex items-center gap-1"><Building2 className="h-3 w-3" aria-hidden /> {batch.deptName}</span>}
            {batch.assignedToName && <span className="inline-flex items-center gap-1"><User className="h-3 w-3" aria-hidden /> {batch.assignedToName}</span>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="tabular-nums text-xs text-muted-foreground">{batch.taskDone}/{batch.taskTotal} เครื่อง</span>
          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
            <div className={cn("h-full rounded-full bg-primary")} style={{ width: `${pct}%` }} />
          </div>
          <CopyPmRoundDialog source={{ kind: "batch", id: batch.id }} subject={`${batch.batchNo} ${batch.title}`} />
          <button
            type="button"
            aria-label={`ลบรอบ PM ${batch.title}`}
            title="ลบทั้งรอบ"
            onClick={onDeleteBatch}
            className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/40"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
      <TaskTable tasks={tasks} onRecord={onRecord} onDelete={onDeleteTask} deviceTypeMeta={deviceTypeMeta} />
    </Card>
  );
}

export { STATUS_META };
