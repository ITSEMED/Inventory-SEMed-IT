"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { cn, formatDate } from "@/lib/utils";
import { updateRequestStatus, setRequestPriority, assignRequest, setRequestResolution, convertRequestToTicket, deleteRequest, reopenRequest } from "@/lib/actions/repair-requests";
import { searchAssetsAny } from "@/lib/actions/lookups";
import { Phone, ChevronDown, ChevronUp, Settings2, Trash2, Wrench, Search, Paperclip, Clock, RotateCcw, UserPlus } from "lucide-react";
import type { RequestPriority, RepairStatus } from "@prisma/client";

type Extra = Record<string, { label: string; value: unknown }>;
type Row = {
  id: number; requestNo: string; reporterName: string; reporterPhone: string | null; departmentName: string | null;
  location: string; problemTypes: string[]; description: string; priority: string; status: string;
  incidentDate: string | null; createdAt: string; dueDate: string; overdue: boolean; assignedToEmail: string | null; resolutionNote: string | null;
  extraData: Extra | null; attachments: (string | null)[]; convertedTicket: { ticketNo: string; status: RepairStatus } | null;
};
type Staff = { email: string | null; fullName: string | null };

const PAGE_SIZE = 25;

const STATUS_META: Record<string, { label: string; variant: "active" | "spare" | "repair" | "retired" | "lost" }> = {
  new: { label: "ใหม่", variant: "spare" }, reviewing: { label: "กำลังตรวจสอบ", variant: "repair" },
  on_hold: { label: "รอข้อมูลผู้แจ้ง", variant: "lost" },
  converted: { label: "แปลงเป็นใบซ่อม", variant: "active" }, closed: { label: "ปิดแล้ว", variant: "retired" },
};
const PRIORITY_META: Record<string, { label: string; className: string }> = {
  // แยกสีออกจากแบดจ์สถานะ (reviewing=amber) กันเหลืองชนเหลือง
  low: { label: "ด่วน: ต่ำ", className: "border-slate-500/25 bg-slate-500/10 text-slate-600 dark:text-slate-300" },
  medium: { label: "ด่วน: ปานกลาง", className: "border-sky-500/25 bg-sky-500/10 text-sky-600 dark:text-sky-400" },
  high: { label: "ด่วน: สูง", className: "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400 dark:shadow-[0_0_10px_-3px_rgba(239,68,68,0.6)]" },
};
const PRIORITY_RANK: Record<string, number> = { high: 3, medium: 2, low: 1 };
const REPAIR_STATUS: Record<string, string> = { open: "เปิดใบงาน", in_progress: "กำลังซ่อม", returned: "รับคืนแล้ว", cancelled: "ยกเลิก" };
const FILTERS = [
  { value: "all", label: "ทั้งหมด" }, { value: "new", label: "ใหม่" }, { value: "reviewing", label: "กำลังตรวจสอบ" },
  { value: "on_hold", label: "รอข้อมูล" }, { value: "converted", label: "แปลงแล้ว" }, { value: "closed", label: "ปิดแล้ว" },
] as const;

function fmtDue(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString("th-TH", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function RequestsInbox({ requests, staff }: { requests: Row[]; staff: Staff[] }) {
  const router = useRouter();
  const [rowBusy, startRow] = useTransition();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["value"]>("all");
  const [search, setSearch] = useState("");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [unassignedOnly, setUnassignedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [manage, setManage] = useState<Row | null>(null);

  // อีเมล → ชื่อจริง (กันโชว์อีเมลดิบ/gmail ส่วนตัว)
  const nameByEmail = useMemo(() => {
    const m: Record<string, string> = {};
    for (const s of staff) if (s.email) m[s.email] = s.fullName?.trim() || s.email;
    return m;
  }, [staff]);
  const nameOf = (email: string | null) => (email ? nameByEmail[email] ?? email : null);

  // quick-action บนแถว: ยิง server action ตรง (ไม่เปิด modal) + refresh
  const act = (fn: () => Promise<{ success: boolean; error?: string }>, ok: string) => {
    startRow(async () => {
      const r = await fn();
      if (r.success) { toast.success(ok); router.refresh(); }
      else toast.error(r.error ?? "ผิดพลาด");
    });
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = requests.filter((r) => {
      if (filter !== "all" && r.status !== filter) return false;
      if (overdueOnly && !r.overdue) return false;
      if (unassignedOnly && r.assignedToEmail) return false;
      if (q && ![r.requestNo, r.reporterName, r.departmentName, r.location, r.description].filter(Boolean).join(" ").toLowerCase().includes(q)) return false;
      return true;
    });
    // triage: เกินกำหนด → ด่วนสูง → เก่าสุดขึ้นบน (เฉพาะที่ยังเปิดอยู่); ที่ปิด/แปลงแล้วเรียงใหม่ล่าสุด
    const openish = (r: Row) => r.status === "new" || r.status === "reviewing" || r.status === "on_hold";
    return list.sort((a, b) => {
      if (openish(a) !== openish(b)) return openish(a) ? -1 : 1;
      if (openish(a)) {
        if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
        const pr = (PRIORITY_RANK[b.priority] ?? 0) - (PRIORITY_RANK[a.priority] ?? 0);
        if (pr !== 0) return pr;
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(); // เก่าสุดก่อน
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(); // ปิดแล้ว: ใหม่สุดก่อน
    });
  }, [requests, filter, search, overdueOnly, unassignedOnly]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: requests.length, new: 0, reviewing: 0, on_hold: 0, converted: 0, closed: 0 };
    for (const r of requests) c[r.status] = (c[r.status] ?? 0) + 1;
    return c;
  }, [requests]);
  const overdueCount = useMemo(() => requests.filter((r) => r.overdue).length, [requests]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const curPage = Math.min(page, totalPages);
  const paged = filtered.slice((curPage - 1) * PAGE_SIZE, curPage * PAGE_SIZE);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="ค้นหา: เลขคำร้อง / ชื่อ / แผนก / รายละเอียด…" aria-label="ค้นหาคำร้อง" className="w-full pl-8 sm:w-72" />
        </div>
        <button onClick={() => { setOverdueOnly((v) => !v); setPage(1); }} className={cn("flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40", overdueOnly ? "border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400" : "border-border text-muted-foreground hover:text-foreground")}>
          <Clock className="h-3.5 w-3.5" /> เกินกำหนด ({overdueCount})
        </button>
        <button onClick={() => { setUnassignedOnly((v) => !v); setPage(1); }} className={cn("flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40", unassignedOnly ? "neb-pill-active" : "neb-pill")}>
          <UserPlus className="h-3.5 w-3.5" /> ยังไม่มอบหมาย
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button key={f.value} onClick={() => { setFilter(f.value); setPage(1); }} className={cn("rounded-xl border px-3.5 py-1.5 text-xs font-medium tracking-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40", filter === f.value ? "neb-pill-active" : "neb-pill")}>
            {f.label} <span className="ml-1 opacity-70">({counts[f.value] ?? 0})</span>
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {paged.length === 0 && <Card className="p-8 text-center text-sm text-muted-foreground">ไม่มีรายการ</Card>}
        {paged.map((r) => {
          const expanded = expandedId === r.id;
          const sm = STATUS_META[r.status] ?? STATUS_META.new;
          const pm = PRIORITY_META[r.priority] ?? PRIORITY_META.medium;
          const extras = r.extraData ? Object.entries(r.extraData) : [];
          return (
            <Card key={r.id} className="overflow-hidden rounded-xl">
              <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] text-primary">{r.requestNo}</span>
                    <Badge variant={sm.variant}>{sm.label}</Badge>
                    <Badge className={pm.className}>{pm.label}</Badge>
                    {r.problemTypes.map((pt) => <Badge key={pt} variant="secondary">{pt}</Badge>)}
                    {r.convertedTicket && <Badge variant="active">ใบซ่อม {r.convertedTicket.ticketNo} · {REPAIR_STATUS[r.convertedTicket.status] ?? r.convertedTicket.status}</Badge>}
                    {r.overdue
                      ? <Badge className="border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400"><Clock className="mr-1 inline h-3 w-3" />เกินกำหนด</Badge>
                      : (r.status === "new" || r.status === "reviewing" || r.status === "on_hold") && <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground"><Clock className="h-3 w-3" />ครบกำหนด {fmtDue(r.dueDate)}</span>}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">{r.reporterName}</span>
                    {r.reporterPhone && <span className="flex items-center gap-1"><Phone className="h-3 w-3" /> {r.reporterPhone}</span>}
                    {r.departmentName && <span>แผนก: {r.departmentName}</span>}
                    <span>สถานที่: {r.location}</span>
                    {r.incidentDate && <span>เริ่มมีปัญหา: {formatDate(r.incidentDate)}</span>}
                    <span>แจ้งเมื่อ: {formatDate(r.createdAt)}</span>
                  </div>
                  <p className={cn("text-sm text-foreground", !expanded && "line-clamp-2")}>{r.description}</p>
                  {extras.length > 0 && expanded && (
                    <div className="rounded-lg border border-border bg-muted/20 p-2 text-[11px]">
                      {extras.map(([k, v]) => <p key={k}><span className="text-muted-foreground">{v.label}:</span> <span className="text-foreground">{Array.isArray(v.value) ? v.value.join(", ") : String(v.value ?? "-")}</span></p>)}
                    </div>
                  )}
                  {r.resolutionNote && expanded && <p className="rounded-lg border border-emerald-500/20 bg-emerald-500/[0.06] p-2 text-[11px] text-emerald-700 dark:text-emerald-300"><b>การแก้ไข:</b> {r.resolutionNote}</p>}
                  {/* attachments */}
                  {r.attachments.filter(Boolean).length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {r.attachments.filter(Boolean).map((url, i) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <a key={i} href={url!} target="_blank" rel="noopener noreferrer" className="block h-16 w-16 overflow-hidden rounded-lg border border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40" title="เปิดรูปแนบ">
                          <img src={url!} alt={`รูปแนบ ${i + 1}`} className="h-full w-full object-cover" />
                        </a>
                      ))}
                    </div>
                  )}
                  {(r.description.length > 100 || extras.length > 0 || r.resolutionNote) && (
                    <button onClick={() => setExpandedId(expanded ? null : r.id)} className="flex items-center gap-1 text-[11px] text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                      {expanded ? <>ย่อ <ChevronUp className="h-3 w-3" /></> : <>ดูรายละเอียด{r.attachments.filter(Boolean).length ? " + รูปแนบ" : ""} <ChevronDown className="h-3 w-3" /></>}
                    </button>
                  )}
                </div>
                {/* quick-actions บนแถว — ไม่ต้องเปิด modal สำหรับงานเบสิก */}
                <div className="flex shrink-0 flex-col items-stretch gap-1.5 sm:w-48">
                  <Select
                    value={r.assignedToEmail ?? ""}
                    disabled={rowBusy || r.status === "closed"}
                    onChange={(e) => act(() => assignRequest(r.id, e.target.value || null), "มอบหมายแล้ว")}
                    aria-label={`มอบหมายผู้รับผิดชอบ ${r.requestNo}`}
                    className="h-8 text-xs"
                  >
                    <option value="">— มอบหมายผู้รับผิดชอบ —</option>
                    {staff.map((s) => s.email && <option key={s.email} value={s.email}>{s.fullName ?? s.email}</option>)}
                  </Select>
                  <div className="flex items-center gap-1.5">
                    <Select
                      value={r.priority}
                      disabled={rowBusy}
                      onChange={(e) => act(() => setRequestPriority(r.id, e.target.value as RequestPriority), "อัปเดตความเร่งด่วน")}
                      aria-label={`ความเร่งด่วน ${r.requestNo}`}
                      className="h-8 flex-1 text-xs"
                    >
                      <option value="low">ต่ำ</option><option value="medium">ปานกลาง</option><option value="high">สูง</option>
                    </Select>
                    {r.attachments.filter(Boolean).length > 0 && <span className="flex items-center gap-0.5 text-[11px] text-muted-foreground"><Paperclip className="h-3 w-3" />{r.attachments.filter(Boolean).length}</span>}
                    <Button size="sm" variant="outline" className="h-8" onClick={() => setManage(r)} aria-label={`จัดการคำร้อง ${r.requestNo}`}><Settings2 className="h-3.5 w-3.5" /> จัดการ</Button>
                  </div>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-1 text-xs">
          <Button variant="outline" size="sm" disabled={curPage <= 1} onClick={() => setPage(curPage - 1)}>ก่อนหน้า</Button>
          <span className="tabular-nums text-muted-foreground">หน้า {curPage} / {totalPages} · {filtered.length} รายการ</span>
          <Button variant="outline" size="sm" disabled={curPage >= totalPages} onClick={() => setPage(curPage + 1)}>ถัดไป</Button>
        </div>
      )}

      {manage && <ManageDialog request={manage} staff={staff} onClose={() => setManage(null)} />}
    </div>
  );
}

function ManageDialog({ request, staff, onClose }: { request: Row; staff: Staff[]; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState(request.resolutionNote ?? "");
  const [confirmDel, setConfirmDel] = useState(false);
  // convert
  const [q, setQ] = useState("");
  const [results, setResults] = useState<{ id: number; assetId: string; label: string }[]>([]);
  const [picked, setPicked] = useState<{ id: number; assetId: string; label: string } | null>(null);
  const [rtype, setRtype] = useState<"repair" | "claim">("repair");
  const [expected, setExpected] = useState("");
  const [searching, setSearching] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // แก้ field (สถานะ/ความเร่งด่วน/มอบหมาย/โน้ต) — ไม่ปิด modal (ทำหลายอย่างในรอบเดียวได้)
  function apply(fn: () => Promise<{ success: boolean; error?: string }>, ok?: string) {
    start(async () => { const r = await fn(); if (r.success) { if (ok) toast.success(ok); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด"); });
  }
  // action ที่จบงาน (แปลงใบซ่อม/ลบ) — ปิด modal
  function runClose(fn: () => Promise<{ success: boolean; error?: string }>, ok?: string) {
    start(async () => { const r = await fn(); if (r.success) { if (ok) toast.success(ok); router.refresh(); onClose(); } else toast.error(r.error ?? "ผิดพลาด"); });
  }
  function doSearch(text: string) {
    setQ(text); setActiveIdx(-1);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (text.trim().length < 2) { setResults([]); setSearching(false); return; } // ขั้นต่ำ 2 ตัว กันผลรก
    setSearching(true);
    searchTimer.current = setTimeout(async () => {
      try { const rows = await searchAssetsAny(text); setResults(rows.map((x) => ({ id: x.id, assetId: x.assetId, label: x.label }))); } catch { /* */ }
      setSearching(false);
    }, 250); // debounce
  }
  function onSearchKey(e: React.KeyboardEvent) {
    if (!results.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActiveIdx((i) => Math.min(i + 1, results.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActiveIdx((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Enter" && activeIdx >= 0) { e.preventDefault(); setPicked(results[activeIdx]); setResults([]); }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Settings2 className="h-4 w-4 text-primary" /> จัดการคำร้อง {request.requestNo}</DialogTitle>
          <DialogDescription>{request.reporterName} · {request.problemTypes.join(", ")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="สถานะ">
              {request.status === "closed" ? (
                <Button variant="outline" size="sm" className="w-full" loading={pending} onClick={() => apply(() => reopenRequest(request.id), "เปิดเคสใหม่แล้ว")}><RotateCcw className="h-3.5 w-3.5" /> เปิดเคสใหม่</Button>
              ) : (
                <Select defaultValue={request.status} disabled={request.status === "converted"} onChange={(e) => apply(() => updateRequestStatus(request.id, e.target.value as "new" | "reviewing" | "on_hold" | "closed"), "อัปเดตสถานะแล้ว")}>
                  <option value="new">ใหม่</option><option value="reviewing">กำลังตรวจสอบ</option><option value="on_hold">รอข้อมูลผู้แจ้ง</option><option value="closed">ปิดแล้ว</option>
                  {request.status === "converted" && <option value="converted">แปลงเป็นใบซ่อมแล้ว</option>}
                </Select>
              )}
            </Field>
            <Field label="ความเร่งด่วน">
              <Select defaultValue={request.priority} onChange={(e) => apply(() => setRequestPriority(request.id, e.target.value as RequestPriority), "อัปเดตความเร่งด่วนแล้ว")}>
                <option value="low">ต่ำ</option><option value="medium">ปานกลาง</option><option value="high">สูง</option>
              </Select>
            </Field>
          </div>
          <Field label="มอบหมายผู้รับผิดชอบ">
            <Select defaultValue={request.assignedToEmail ?? ""} onChange={(e) => apply(() => assignRequest(request.id, e.target.value || null), "มอบหมายแล้ว")}>
              <option value="">— ไม่ระบุ —</option>
              {staff.map((s) => s.email && <option key={s.email} value={s.email}>{s.fullName ?? s.email}</option>)}
            </Select>
          </Field>
          <Field label="บันทึกการแก้ไข / ตอบกลับ">
            <div className="flex gap-2">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="สรุปวิธีแก้/ผลการดำเนินการ" />
              <Button variant="outline" size="sm" loading={pending} onClick={() => apply(() => setRequestResolution(request.id, note), "บันทึกแล้ว")}>บันทึก</Button>
            </div>
          </Field>

          {/* convert to repair ticket */}
          <div className="rounded-xl border border-border p-3">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-foreground"><Wrench className="h-3.5 w-3.5 text-primary" /> แปลงเป็นใบซ่อม</p>
            {request.convertedTicket ? (
              <p className="text-[11px] text-emerald-600 dark:text-emerald-400">แปลงแล้ว → ใบซ่อม {request.convertedTicket.ticketNo} · สถานะ {REPAIR_STATUS[request.convertedTicket.status] ?? request.convertedTicket.status}</p>
            ) : (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input value={q} onChange={(e) => doSearch(e.target.value)} onKeyDown={onSearchKey} placeholder="ค้นหาอุปกรณ์ที่จะซ่อม: Asset ID/ชื่อ/SN… (≥2 ตัว)" aria-label="ค้นหาอุปกรณ์ที่จะซ่อม" className="pl-8" />
                </div>
                {picked ? (
                  <div className="flex items-center justify-between rounded-lg border border-primary/30 bg-primary/5 px-2.5 py-1.5 text-xs"><span><span className="font-mono text-primary">{picked.assetId}</span> {picked.label}</span><button onClick={() => setPicked(null)} className="text-muted-foreground hover:text-foreground">เปลี่ยน</button></div>
                ) : q.trim().length >= 2 && (
                  <div className="max-h-36 overflow-y-auto rounded-lg border border-border" role="listbox">
                    {searching && <p className="px-2.5 py-1.5 text-[11px] text-muted-foreground">ค้นหา…</p>}
                    {!searching && results.length === 0 && <p className="px-2.5 py-1.5 text-[11px] text-muted-foreground">ไม่พบ</p>}
                    {results.map((a, i) => <button key={a.id} role="option" aria-selected={i === activeIdx} onMouseEnter={() => setActiveIdx(i)} onClick={() => { setPicked(a); setResults([]); }} className={cn("block w-full border-b border-border px-2.5 py-1.5 text-left text-xs last:border-0", i === activeIdx ? "bg-primary/10" : "hover:bg-foreground/[0.04]")}><span className="font-mono text-primary">{a.assetId}</span> <span className="text-muted-foreground">{a.label}</span></button>)}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <Select value={rtype} onChange={(e) => setRtype(e.target.value as "repair" | "claim")}><option value="repair">ซ่อม</option><option value="claim">เคลมประกัน</option></Select>
                  <DatePicker value={expected} onChange={setExpected} title="คาดว่าจะได้คืน" />
                </div>
                <Button size="sm" className="w-full" loading={pending} disabled={!picked} onClick={() => runClose(() => convertRequestToTicket({ requestId: request.id, assetId: picked!.id, type: rtype, expectedReturn: expected || null }), "เปิดใบซ่อมแล้ว")}>เปิดใบซ่อม (อุปกรณ์ → ส่งซ่อม)</Button>
              </div>
            )}
          </div>
        </div>
        {/* ยืนยันลบ — แสดงแทน footer (ไม่ห้อยใต้ fold) */}
        {confirmDel ? (
          <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-xs">
            <p className="mb-2 text-destructive">ลบคำร้อง {request.requestNo}? กู้คืนไม่ได้ — ไฟล์แนบจะถูกลบด้วย</p>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => setConfirmDel(false)} disabled={pending}>ยกเลิก</Button>
              <Button size="sm" variant="destructive" loading={pending} onClick={() => runClose(() => deleteRequest(request.id), "ลบแล้ว")}>ยืนยันลบ</Button>
            </div>
          </div>
        ) : (
          <DialogFooter className="justify-between">
            <Button variant="ghost" className="text-destructive hover:bg-destructive/10" onClick={() => setConfirmDel(true)} disabled={pending}><Trash2 className="h-3.5 w-3.5" /> ลบคำร้อง</Button>
            <Button variant="outline" onClick={onClose}>ปิด</Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
