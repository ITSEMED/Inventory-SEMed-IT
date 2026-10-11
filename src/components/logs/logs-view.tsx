"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Select } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { formatDateTime } from "@/lib/utils";
import { cn } from "@/lib/utils";
import { downloadCsv } from "@/lib/export/csv";
import {
  Plus, Pencil, Trash2, Eye, Package, Wrench, User, Boxes, Building2, MapPin,
  AppWindow, Store, ArrowLeftRight, FileText, Filter, X, CalendarDays, Download, History,
  ClipboardList, ShoppingCart, Wallet, Receipt, Map, Bell, Shield, ListChecks, Award, CalendarClock, LogIn, FileSignature, Puzzle, Ticket, KeyRound,
} from "lucide-react";

export type LogRow = {
  id: number;
  entity: string;
  entityId: number | null;
  entityRef: string | null;
  action: "create" | "update" | "delete" | "view";
  summary: string | null;
  byEmail: string | null;
  createdAt: string;
};

const ACTION: Record<string, { label: string; cls: string; dot: string; icon: typeof Plus }> = {
  create: { label: "เพิ่ม", cls: "bg-primary/15 text-primary ring-primary/25", dot: "bg-primary", icon: Plus },
  update: { label: "แก้ไข", cls: "bg-warm/15 text-warm ring-warm/25", dot: "bg-warm", icon: Pencil },
  delete: { label: "ลบ", cls: "bg-destructive/15 text-destructive ring-destructive/25", dot: "bg-destructive", icon: Trash2 },
  view: { label: "เปิดดูความลับ", cls: "bg-violet/15 text-violet ring-violet/25", dot: "bg-violet", icon: Eye },
};

// เดิมมีแค่ 11 คีย์ ทั้งที่ logAudit() ทั่วระบบใช้ entity string ~30 แบบ — ค่าที่ไม่ match
// (budget_line, login_fail, asset_movement ฯลฯ) หลุดเป็น snake_case ดิบใน dropdown ภาษาไทย
const ENTITY: Record<string, { label: string; icon: typeof Package }> = {
  asset: { label: "อุปกรณ์", icon: Package },
  asset_movement: { label: "การเคลื่อนไหวอุปกรณ์", icon: ArrowLeftRight },
  component: { label: "ชิ้นส่วนอุปกรณ์", icon: Puzzle },
  stock_item: { label: "คลังวัสดุ", icon: Boxes },
  stock: { label: "คลังวัสดุ", icon: Boxes },
  repair: { label: "งานซ่อม", icon: Wrench },
  maintenance_visit: { label: "ช่างเข้าหน้างาน", icon: Wrench },
  repair_request: { label: "คำร้องแจ้งซ่อม", icon: Wrench },
  ticket: { label: "ใบซ่อม", icon: Ticket },
  ticket_upload: { label: "ไฟล์แนบใบซ่อม", icon: Ticket },
  request: { label: "คำร้อง", icon: ClipboardList },
  procurement_request: { label: "คำขอเบิก/จัดซื้อ", icon: ShoppingCart },
  loan: { label: "ยืม-คืน", icon: ClipboardList },
  budget_line: { label: "รายการงบ", icon: Wallet },
  budget_plan: { label: "แผนงบ", icon: Wallet },
  budget_project: { label: "โครงการ (งบ)", icon: Wallet },
  expense: { label: "ค่าใช้จ่าย", icon: Receipt },
  contract: { label: "สัญญา", icon: FileSignature },
  user: { label: "ผู้ใช้งาน", icon: User },
  employee: { label: "พนักงาน", icon: User },
  department: { label: "แผนก", icon: Building2 },
  site: { label: "สาขา", icon: MapPin },
  software: { label: "ซอฟต์แวร์", icon: AppWindow },
  vendor: { label: "ผู้ขาย", icon: Store },
  movement: { label: "การเคลื่อนไหว", icon: ArrowLeftRight },
  floorplan: { label: "ผังชั้น", icon: Map },
  rack: { label: "ตู้ Rack", icon: Map },
  network_port: { label: "พอร์ตสวิตช์", icon: Map },
  alert: { label: "การแจ้งเตือน", icon: Bell },
  role: { label: "สิทธิ์ผู้ใช้", icon: Shield },
  pm: { label: "แผน PM", icon: ListChecks },
  stocktake: { label: "ตรวจนับสต็อก", icon: ListChecks },
  performance_skill: { label: "ทักษะ (ผลงาน)", icon: Award },
  employee_skill_level: { label: "ระดับทักษะพนักงาน", icon: Award },
  leave_entry: { label: "วันลา", icon: CalendarClock },
  login_fail: { label: "ล็อกอินไม่สำเร็จ", icon: LogIn },
  access_request: { label: "คำขอสิทธิ์ระบบ", icon: KeyRound },
  access_approval_template: { label: "สายอนุมัติสิทธิ์ระบบ", icon: KeyRound },
  access_system_option: { label: "ระบบที่ขอสิทธิ์ได้", icon: KeyRound },
  access_provision_task_template: { label: "เช็คลิสต์งาน IT (สิทธิ์ระบบ)", icon: KeyRound },
  access_form_template: { label: "แม่แบบฟอร์ม PDF (สิทธิ์ระบบ)", icon: KeyRound },
};
const entityMeta = (e: string) => ENTITY[e] ?? { label: e, icon: FileText };

function relativeTime(iso: string, now: number): string {
  const diff = now - new Date(iso).getTime();
  const s = Math.floor(diff / 1000);
  if (s < 60) return "เมื่อสักครู่";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} นาทีที่แล้ว`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} ชั่วโมงที่แล้ว`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d} วันที่แล้ว`;
  const mo = Math.floor(d / 30);
  if (mo < 12) return `${mo} เดือนที่แล้ว`;
  return `${Math.floor(mo / 12)} ปีที่แล้ว`;
}

/** yyyy-mm-dd ตามเวลาท้องถิ่น (สำหรับเทียบช่วงวันที่) */
function localDay(iso: string): string {
  const d = new Date(iso);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

type DatePreset = "all" | "today" | "7d" | "30d" | "custom";

const CSV_HEADER = ["วันเวลา", "การกระทำ", "หมวด", "อ้างอิง", "รายละเอียด", "ผู้ใช้"];

export function LogsView({ logs, nowMs, monthsBack = 3, action = "all", entity = "all", entityOptions: entityList }: {
  logs: LogRow[]; nowMs: number; monthsBack?: number;
  /** ตัวกรองการกระทำ/ประเภท/ช่วงย้อนหลัง อยู่ใน URL ที่เดียว (server กรองให้แล้ว) — เดิมหน้านี้เก็บ state ของตัวเองซ้อนอีกชั้น
   *  กดการ์ดสรุปแล้วช่องเลือกไม่ขยับตาม ตารางจึงว่างหรือค้างตัวกรองเก่า */
  action?: string; entity?: string;
  /** ทุกประเภทที่มีบันทึกในช่วงเวลาที่โหลด */
  entityOptions: string[];
}) {
  const router = useRouter();
  const go = (next: { months?: number; action?: string; entity?: string }) => {
    const m = next.months ?? monthsBack;
    const a = next.action ?? action;
    const en = next.entity ?? entity;
    const q = new URLSearchParams({ months: String(m) });
    if (a !== "all") q.set("action", a);
    if (en !== "all") q.set("entity", en);
    router.push(`/logs?${q.toString()}`, { scroll: false });
  };
  const setAction = (a: string) => go({ action: a });
  const setEntity = (en: string) => go({ entity: en });
  const [preset, setPreset] = useState<DatePreset>("all");
  const [from, setFrom] = useState<string>("");
  const [to, setTo] = useState<string>("");

  // entity ที่มีจริงในช่วงเวลา → ตัวเลือก dropdown (ค่าที่มากับลิงก์แต่ไม่มีบันทึกเลยยังต้องโชว์ ไม่งั้นช่องเลือกว่าง)
  const entityOptions = useMemo(() => {
    const set = new Set(entityList);
    if (entity !== "all" && !entity.endsWith("*")) set.add(entity);
    return Array.from(set).sort((a, b) => entityMeta(a).label.localeCompare(entityMeta(b).label, "th"));
  }, [entityList, entity]);

  // ช่วงวันที่ที่ใช้จริง (จาก preset หรือ custom)
  const activeRange = useMemo(() => {
    if (preset === "custom") return { from: from || null, to: to || null };
    if (preset === "all") return { from: null, to: null };
    const now = new Date(nowMs);
    const end = localDay(now.toISOString());
    if (preset === "today") return { from: end, to: end };
    const days = preset === "7d" ? 6 : 29;
    const start = new Date(nowMs - days * 86400000);
    return { from: localDay(start.toISOString()), to: end };
  }, [preset, from, to, nowMs]);

  // entity ลงท้ายด้วย "*" = กรองแบบ prefix (ใช้ตอน deep-link จากโมดูลที่มี entity ย่อยหลายแบบ
  // เช่น "budget_project*" ครอบทั้ง budget_project/_activity/_week/_issue/_change_request)
  const entityIsPrefix = entity.endsWith("*");
  const entityPrefix = entityIsPrefix ? entity.slice(0, -1) : entity;

  const filtered = useMemo(() => {
    return logs.filter((l) => {
      if (action !== "all" && l.action !== action) return false;
      if (entity !== "all") {
        if (entityIsPrefix ? !l.entity.startsWith(entityPrefix) : l.entity !== entity) return false;
      }
      if (activeRange.from || activeRange.to) {
        const day = localDay(l.createdAt);
        if (activeRange.from && day < activeRange.from) return false;
        if (activeRange.to && day > activeRange.to) return false;
      }
      return true;
    });
  }, [logs, action, entity, entityIsPrefix, entityPrefix, activeRange]);

  const hasFilter = action !== "all" || entity !== "all" || preset !== "all";
  const clearAll = () => { setPreset("all"); setFrom(""); setTo(""); if (action !== "all" || entity !== "all") go({ action: "all", entity: "all" }); };

  // ส่งออก CSV ของรายการที่กรองอยู่ (สำหรับสรุปให้ผู้บริหาร) — helper กลาง (BOM ให้ Excel อ่านไทยได้)
  const exportCsv = () => {
    const body = filtered.map((r) => [formatDateTime(r.createdAt), ACTION[r.action]?.label ?? r.action, entityMeta(r.entity).label, r.entityRef ?? "", r.summary ?? "", r.byEmail ?? "ระบบ"]);
    downloadCsv(`audit-log-${monthsBack}m-${localDay(new Date(nowMs).toISOString())}`, CSV_HEADER, body);
  };

  const WINDOWS = [1, 3, 6, 12, 24];

  const presets: { key: DatePreset; label: string }[] = [
    { key: "all", label: "ทั้งหมด" },
    { key: "today", label: "วันนี้" },
    { key: "7d", label: "7 วัน" },
    { key: "30d", label: "30 วัน" },
  ];

  const columns: Column<LogRow>[] = [
    {
      key: "createdAt", label: "เวลา", sortable: true, fixed: true,
      sortValue: (r) => new Date(r.createdAt).getTime(),
      exportValue: (r) => formatDateTime(r.createdAt),
      render: (r) => (
        <div className="whitespace-nowrap">
          <p className="text-xs text-foreground">{formatDateTime(r.createdAt)}</p>
          <p className="text-2xs text-muted-foreground">{relativeTime(r.createdAt, nowMs)}</p>
        </div>
      ),
    },
    {
      key: "action", label: "การกระทำ", filterText: (r) => ACTION[r.action]?.label ?? r.action,
      render: (r) => {
        const a = ACTION[r.action];
        const Icon = a?.icon ?? FileText;
        return (
          <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-2xs font-semibold ring-1 ring-inset", a?.cls ?? "bg-muted text-muted-foreground ring-border")}>
            <Icon className="h-3 w-3" /> {a?.label ?? r.action}
          </span>
        );
      },
    },
    {
      key: "entity", label: "ประเภท", filterText: (r) => entityMeta(r.entity).label,
      render: (r) => {
        const m = entityMeta(r.entity);
        const Icon = m.icon;
        return (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card/50 px-2 py-0.5 text-xs text-foreground">
            <Icon className="h-3.5 w-3.5 text-muted-foreground" /> {m.label}
          </span>
        );
      },
    },
    {
      key: "summary", label: "รายละเอียด", filterText: (r) => r.summary ?? "",
      className: "max-w-md",
      render: (r) => <span className="text-xs text-foreground">{r.summary ?? "-"}</span>,
    },
    {
      key: "entityRef", label: "อ้างอิง", filterText: (r) => r.entityRef ?? "",
      render: (r) => {
        if (!r.entityRef) return <span className="text-xs text-muted-foreground">-</span>;
        if (r.entity === "asset") {
          return (
            <Link href={`/assets/item/${r.entityRef}`} className="font-mono text-xs text-primary underline-offset-2 hover:underline" onClick={(e) => e.stopPropagation()}>
              {r.entityRef}
            </Link>
          );
        }
        return <span className="font-mono text-xs text-primary">{r.entityRef}</span>;
      },
    },
    {
      key: "byEmail", label: "ผู้ใช้", sortable: true, sortValue: (r) => r.byEmail ?? "", filterText: (r) => r.byEmail ?? "",
      render: (r) => <span className="text-xs text-muted-foreground">{r.byEmail ?? "ระบบ"}</span>,
    },
  ];

  const selCls = "h-9 rounded-xl border border-border bg-card/50 px-3 text-xs text-foreground backdrop-blur-sm transition-all focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15";

  return (
    <div className="space-y-4">
      {/* แถบตัวกรอง */}
      <div className="surface rounded-2xl p-4">
        <div className="flex flex-wrap items-end gap-4">
          {/* ช่วงวันที่ */}
          <div className="flex flex-col gap-1.5">
            <span className="flex items-center gap-1 text-xs font-medium text-muted-foreground"><CalendarDays className="h-3.5 w-3.5" /> ช่วงเวลา</span>
            {/* จอแคบ: ปุ่มช่วงเวลา 4 อัน + ช่องวันที่ 2 ช่อง เรียงแถวเดียวจนล้นขอบขวา (ช่องท้ายถูกตัด) */}
            <div className="flex flex-wrap items-center gap-1.5">
              {presets.map((p) => (
                <button
                  key={p.key}
                  onClick={() => setPreset(p.key)}
                  // ชิปช่วงเวลา — สูง 44px บนมือถือตาม DESIGN.md §6 (เดิม 37px) sm: ขึ้นไปเท่าเดิม
                  className={cn("inline-flex min-h-11 touch-manipulation items-center rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-all sm:min-h-0",
                    preset === p.key ? "neb-pill-active" : "neb-pill")}
                >
                  {p.label}
                </button>
              ))}
              {/* กลุ่ม 2 DatePicker นี้เองก็ต้อง wrap ได้ ไม่ใช่แค่แถวนอก — ไม่งั้นถูกมองเป็นก้อนเดียวแตกไม่ได้ */}
              <div className="flex flex-wrap items-center gap-1">
                <DatePicker aria-label="ตั้งแต่วันที่" value={from} onChange={(v) => { setFrom(v); setPreset("custom"); }} className={cn(selCls, "px-2")} />
                <span className="text-xs text-muted-foreground">–</span>
                <DatePicker aria-label="ถึงวันที่" value={to} onChange={(v) => { setTo(v); setPreset("custom"); }} className={cn(selCls, "px-2")} />
              </div>
            </div>
          </div>

          {/* ช่วงข้อมูลย้อนหลัง (โหลดจาก server — สำหรับสรุปเดือน/ปี) */}
          <div className="flex flex-col gap-1.5">
            <span className="flex items-center gap-1 text-xs font-medium text-muted-foreground"><History className="h-3.5 w-3.5" /> โหลดย้อนหลัง</span>
            <div className="flex items-center gap-1.5">
              {WINDOWS.map((m) => (
                <button
                  key={m}
                  onClick={() => go({ months: m })}
                  className={cn("rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-all", monthsBack === m ? "neb-pill-active" : "neb-pill")}
                >
                  {m < 12 ? `${m} ด.` : `${m / 12} ปี`}
                </button>
              ))}
            </div>
          </div>

          {/* การกระทำ */}
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">การกระทำ</span>
            <Select aria-label="กรองตามการกระทำ" value={action} onChange={(e) => setAction(e.target.value)} className={selCls}>
              <option value="all">ทั้งหมด</option>
              <option value="create">เพิ่ม</option>
              <option value="update">แก้ไข</option>
              <option value="delete">ลบ</option>
              <option value="view">เปิดดูความลับ</option>
            </Select>
          </div>

          {/* ประเภท */}
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">ประเภท</span>
            <Select aria-label="กรองตามประเภท" value={entity} onChange={(e) => setEntity(e.target.value)} className={selCls}>
              <option value="all">ทั้งหมด</option>
              {entityIsPrefix && <option value={entity}>{entityMeta(entityPrefix).label} (ทุกส่วน)</option>}
              {entityOptions.map((e) => <option key={e} value={e}>{entityMeta(e).label}</option>)}
            </Select>
          </div>

          <div className="ml-auto flex items-center gap-3">
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Filter className="h-3.5 w-3.5" /> พบ <b className="text-foreground tabular-nums">{filtered.length}</b> รายการ
            </span>
            {hasFilter && (
              <button onClick={clearAll} className="flex items-center gap-1 rounded-lg border border-border bg-card/50 px-2.5 py-1.5 text-xs text-muted-foreground transition-all hover:text-foreground">
                <X className="h-3 w-3" /> ล้างตัวกรอง
              </button>
            )}
            <button onClick={exportCsv} disabled={filtered.length === 0} className="neb-toolbar-btn flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs transition-all disabled:opacity-50">
              <Download className="h-3 w-3" /> CSV
            </button>
          </div>
        </div>
      </div>

      <DataTable
        data={filtered}
        columns={columns}
        getRowKey={(r) => r.id}
        tableId="audit-logs"
      urlState
        exportName="audit-logs"
        searchText={(r) => [r.summary, r.entityRef, r.byEmail, entityMeta(r.entity).label].filter(Boolean).join(" ")}
        searchPlaceholder="ค้นหารายละเอียด, อ้างอิง, ผู้ใช้..."
        perPage={30}
        emptyText="ไม่พบบันทึกตามตัวกรองที่เลือก"
      />
    </div>
  );
}
