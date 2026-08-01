"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { BackLink } from "@/components/ui/back-link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { Card, CardTitle } from "@/components/ui/card";
import { SectionCard } from "@/components/ui/section-card";
import { cn, formatDate } from "@/lib/utils";
import {
  updateRequestStatus, setRequestPriority, assignRequest, setRequestResolution,
  convertRequestToTicket, convertRequestAndIssueParts, deleteRequest, reopenRequest,
} from "@/lib/actions/repair-requests";
import { searchAssetsAny } from "@/lib/actions/lookups";
import { RepairComments, type RepairCommentItem } from "@/components/repairs/repair-comments";
import { RepairPartsCard, type PendingPart } from "@/components/repairs/repair-parts-card";
import { Settings2, Trash2, Wrench, Search, RotateCcw, Phone, MapPin, CalendarDays, Building2, Link2, Check, Timer, UserRound } from "lucide-react";
import type { RequestPriority } from "@prisma/client";
import { EDITABLE_STATUSES, PRIORITY_META, REPAIR_STATUS, STATUS_META, WORKFLOW_STEPS, columnOf, fmtDue, isOpenish, stepIndexOf, type Row, type Staff } from "./shared";
import { useTicketLabels } from "./ticket-labels";
import { SlaBar } from "./sla-bar";
import { formatTrackToken } from "@/lib/track-token";

export function RequestDetailPanel({ request, staff, vendorNames, comments, currentEmail, variant, onCommentsChanged }: {
  request: Row; staff: Staff[]; vendorNames: string[]; comments: RepairCommentItem[]; currentEmail: string | null;
  /** "panel" = ใช้ในมุมมอง "รายการ" (มีปุ่ม "ดูรายละเอียดเต็ม", ไม่มี BackLink) — "full" = หน้าเต็ม /repairs/requests/[id] */
  variant: "panel" | "full";
  /** "panel" เท่านั้น: comments เป็น client state ใน RequestList — เรียกเพื่อ refetch หลังเพิ่ม/ลบความคิดเห็น */
  onCommentsChanged?: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState(request.resolutionNote ?? "");
  const [confirmDel, setConfirmDel] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  async function copyTrackLink() {
    if (!request.trackToken) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/track/${request.trackToken}`);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 1500);
    } catch { /* ignore */ }
  }

  // convert-to-ticket
  const [q, setQ] = useState("");
  const [results, setResults] = useState<{ id: number; assetId: string; label: string }[]>([]);
  const [picked, setPicked] = useState<{ id: number; assetId: string; label: string } | null>(null);
  const [rtype, setRtype] = useState<"repair" | "claim">("repair");
  const [expected, setExpected] = useState("");
  const [cvVendor, setCvVendor] = useState("");
  const [cvCost, setCvCost] = useState("");
  const [searching, setSearching] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pendingParts, setPendingParts] = useState<PendingPart[]>([]);

  const { priority: prioLabels, status: statusLabels } = useTicketLabels();
  const sm = STATUS_META[request.status] ?? STATUS_META.new;
  const pm = PRIORITY_META[request.priority] ?? PRIORITY_META.medium;

  // นาฬิกาสำหรับแถบ SLA — เริ่มที่ null แล้วเซ็ตหลัง mount เพราะ Date.now() ฝั่ง server กับ client
  // ไม่มีวันตรงกัน ถ้า render แถบตั้งแต่รอบแรกจะ hydration mismatch ทันที
  // (หน้ารายการมี nowMs ส่งมาให้อยู่แล้ว แต่ /repairs/requests/[requestId] เป็น server page ไม่มี)
  const [nowMs, setNowMs] = useState<number | null>(null);
  useEffect(() => {
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  const statusLabel = (k: string) => statusLabels[k] ?? STATUS_META[k]?.label ?? k;
  const prioLabel = (k: string) => prioLabels[k] ?? PRIORITY_META[k]?.short ?? k;
  const attachments = request.attachments.filter(Boolean) as string[];
  const extras = request.extraData ? Object.entries(request.extraData) : [];
  const nameOf = (email: string | null) => (email ? staff.find((s) => s.email === email)?.fullName ?? email : null);

  function apply(fn: () => Promise<{ success: boolean; error?: string }>, ok?: string) {
    start(async () => { const r = await fn(); if (r.success) { if (ok) toast.success(ok); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด"); });
  }
  function doSearch(text: string) {
    setQ(text); setActiveIdx(-1);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (text.trim().length < 2) { setResults([]); setSearching(false); return; }
    setSearching(true);
    searchTimer.current = setTimeout(async () => {
      try { const rows = await searchAssetsAny(text); setResults(rows.map((x) => ({ id: x.id, assetId: x.assetId, label: x.label }))); } catch { /* */ }
      setSearching(false);
    }, 250);
  }
  function onSearchKey(e: React.KeyboardEvent) {
    if (!results.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActiveIdx((i) => Math.min(i + 1, results.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActiveIdx((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Enter" && activeIdx >= 0) { e.preventDefault(); setPicked(results[activeIdx]); setResults([]); }
  }

  function submitConvert() {
    if (!picked) return;
    const base = { requestId: request.id, assetId: picked.id, type: rtype, expectedReturn: expected || null, vendorName: cvVendor || null, cost: cvCost ? Number(cvCost) : null };
    start(async () => {
      const r = pendingParts.length > 0
        ? await convertRequestAndIssueParts({ ...base, parts: pendingParts.map((p) => ({ stockItemId: p.stockItemId, quantity: p.quantity, note: p.note })) })
        : await convertRequestToTicket(base);
      if (!r.success) { toast.error(r.error ?? "เปิดใบซ่อมไม่สำเร็จ"); return; }
      if (r.error) toast.error(r.error); // เปิดใบซ่อมสำเร็จแต่เบิกอะไหล่บางรายการพลาด
      else toast.success("เปิดใบซ่อมแล้ว");
      router.refresh();
    });
  }

  function onDelete() {
    start(async () => {
      const r = await deleteRequest(request.id);
      if (r.success) { toast.success("ลบแล้ว"); router.push("/repairs/requests"); }
      else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  const full = variant === "full";

  return (
    <div className="space-y-4">
      {full && <BackLink href="/repairs/requests" label="กลับ" className="w-fit" />}

      {/* คนเปิดพาเนลอยากรู้ก่อนว่า "เรื่องอะไร" ไม่ใช่ "เลขอะไร" — อาการจึงเป็นพาดหัว
          ส่วนเลขคำร้องลดเป็นบรรทัดกำกับด้านบน (เดิมกลับกัน อาการไปอยู่ล่างสุดเป็นตัวจาง)
          ขนาดตัวอักษรผูกกับ variant: "panel" อยู่ในคอลัมน์กว้าง 340px จึงต้องเล็ก
          ส่วน "full" ได้เต็มหน้า ถ้าใช้ขนาดเดียวกันจะเล็กจนอ่านไม่ออกว่าเป็นหัวเรื่อง */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <Settings2 className={cn("shrink-0 text-primary", full ? "h-4 w-4" : "h-3.5 w-3.5")} />
          <span className={cn("font-mono text-primary", full ? "text-sm" : "text-xs")} translate="no">{request.requestNo}</span>
          <span className={cn("min-w-0 truncate text-muted-foreground", full ? "text-xs" : "text-2xs")}>
            {request.problemTypes.join(" · ") || "ไม่ระบุประเภทปัญหา"}
          </span>
          {!full && (
            <Link href={`/repairs/requests/${request.id}`} className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-2xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground">
              ดูรายละเอียดเต็ม →
            </Link>
          )}
        </div>
        <h2 className={cn("font-manrope font-bold leading-snug tracking-tight text-foreground", full ? "text-xl" : "text-base")}>
          {request.description || "ไม่ได้ระบุอาการ"}
        </h2>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant={sm.variant}>{statusLabel(request.status)}</Badge>
          <Badge className={pm.className}>{prioLabel(request.priority)}</Badge>
          {request.overdue && <Badge className="border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400">เกินกำหนดแก้ไข</Badge>}
          {request.responseOverdue && <Badge className="border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400">เกินกำหนดตอบรับ</Badge>}
        </div>
      </div>

      {/* variant="panel" อยู่ในคอลัมน์แคบ (~0.9fr ของ request-list.tsx) ไม่มีวันกว้างถึง lg (1024px)
          จริงๆ — เปิด 2 คอลัมน์เฉพาะ variant="full" ที่ได้ความกว้างเต็มหน้าเท่านั้น กัน layout คำนวณ
          breakpoint ผิดจนยุบเป็นคอลัมน์เดียวเงียบๆ (ดูเหมือนตั้งใจ 2 คอลัมน์แต่ไม่เคยเห็นจริง) */}
      <div className={cn("grid grid-cols-1 gap-5", variant === "full" && "lg:grid-cols-[1.4fr_1fr]")}>
        {/* ── ซ้าย ── */}
        <div className="space-y-5">
          {/* ข้อมูลงาน/ผู้แจ้ง มาก่อน stepper โดยตั้งใจ — คนเปิดหน้านี้ต้องรู้ว่าใครแจ้ง ที่ไหน
              ใครรับผิดชอบ ก่อนจะสนใจว่าตอนนี้อยู่ขั้นไหนของกระบวนการ */}
          <SectionCard title="ข้อมูลงาน" contentClassName="grid grid-cols-2 gap-2.5">
            <InfoBox icon={<Building2 className="h-3.5 w-3.5" />} label="แผนก" value={request.departmentName ?? "ไม่ระบุแผนก"} />
            <InfoBox icon={<MapPin className="h-3.5 w-3.5" />} label="สถานที่" value={request.location} />
            <InfoBox icon={<UserRound className="h-3.5 w-3.5" />} label="ผู้รับผิดชอบงาน" value={nameOf(request.assignedToEmail) ?? "ยังไม่มอบหมาย"} />
            <InfoBox icon={<Timer className="h-3.5 w-3.5" />} label="ความสำคัญ" value={prioLabel(request.priority)} />
          </SectionCard>

          <Card className="space-y-3 p-5">
            <CardTitle className="text-sm">ข้อมูลผู้แจ้ง</CardTitle>
            <div className="grid gap-x-4 gap-y-1.5 text-xs sm:grid-cols-2">
              <Info icon={<Building2 className="h-3.5 w-3.5" />} label="ผู้แจ้ง" value={request.reporterName} />
              {request.reporterPhone && <Info icon={<Phone className="h-3.5 w-3.5" />} label="เบอร์ติดต่อ" value={request.reporterPhone} />}
              <Info icon={<CalendarDays className="h-3.5 w-3.5" />} label="แจ้งเมื่อ" value={formatDate(request.createdAt)} />
              {request.incidentDate && <Info icon={<CalendarDays className="h-3.5 w-3.5" />} label="เริ่มมีปัญหา" value={formatDate(request.incidentDate)} />}
            </div>
            {request.trackToken && (
              <div className="flex items-center gap-2 border-t border-border/70 pt-2.5">
                <span className="text-xs text-muted-foreground">รหัสติดตามของผู้แจ้ง</span>
                <span className="font-mono text-xs font-semibold tracking-widest text-primary">{formatTrackToken(request.trackToken)}</span>
                <Button variant="outline" size="sm" className="ml-auto h-7" onClick={copyTrackLink}>
                  {linkCopied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Link2 className="h-3.5 w-3.5" />}
                  {linkCopied ? "คัดลอกแล้ว" : "คัดลอกลิงก์ติดตาม"}
                </Button>
              </div>
            )}
            {extras.length > 0 && (
              <div className="space-y-0.5 border-t border-border/70 pt-2 text-xs">
                {extras.map(([k, v]) => (
                  <p key={k}><span className="text-muted-foreground">{v.label}:</span> <span className="text-foreground">{Array.isArray(v.value) ? v.value.join(", ") : String(v.value ?? "-")}</span></p>
                ))}
              </div>
            )}
          </Card>

          <Card className="space-y-3 p-5">
            <CardTitle className="text-sm">ขั้นตอนงาน</CardTitle>
            <div className="space-y-1.5">
              {WORKFLOW_STEPS.map((step, i) => {
                const current = stepIndexOf(request.status);
                const state = i < current ? "done" : i === current ? "current" : "future";
                const stateLabel = state === "done" ? "เสร็จแล้ว" : state === "current" ? "กำลังดำเนินการ" : "รอถึงคิว";
                return (
                  <div key={step.key} className={cn(
                    "flex items-center gap-2.5 rounded-xl border px-3 py-2",
                    state === "current" ? "border-primary/40 bg-primary/5" : state === "done" ? "border-emerald-500/30" : "border-border"
                  )}>
                    <span className={cn(
                      "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 text-2xs font-bold",
                      state === "done" ? "border-emerald-500 bg-emerald-500 text-white"
                        : state === "current" ? "border-primary bg-primary/15 text-primary"
                        : "border-border text-muted-foreground"
                    )}>
                      {state === "done" ? "✓" : i + 1}
                    </span>
                    <span className={cn("flex-1 text-xs font-medium", state === "future" ? "text-muted-foreground" : "text-foreground")}>{step.label}</span>
                    <span className={cn(
                      "rounded-full border px-2 py-0.5 text-2xs font-semibold",
                      state === "done" ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                        : state === "current" ? "border-primary/30 bg-primary/10 text-primary"
                        : "border-border bg-muted/50 text-muted-foreground"
                    )}>
                      {stateLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card className="space-y-2.5 p-5">
            <CardTitle className="text-sm">รายละเอียด / อาการ</CardTitle>
            <p className="whitespace-pre-wrap text-sm text-foreground">{request.description || "—"}</p>
          </Card>

          {attachments.length > 0 && (
            <Card className="space-y-2.5 p-5">
              <CardTitle className="text-sm">รูปแนบ</CardTitle>
              <div className="flex flex-wrap gap-2">
                {attachments.map((url, i) => (
                  <a key={i} href={url} target="_blank" rel="noopener noreferrer" title="เปิดรูปเต็ม"
                    className="block h-20 w-20 overflow-hidden rounded-lg border border-border transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url} alt={`รูปแนบ ${i + 1}`} className="h-full w-full object-cover" />
                  </a>
                ))}
              </div>
            </Card>
          )}

          <Card className="space-y-3 p-5">
            <CardTitle className="flex items-center gap-1.5 text-sm"><Wrench className="h-3.5 w-3.5 text-primary" /> แปลงเป็นใบซ่อม</CardTitle>
            {request.convertedTicket ? (
              <>
                <p className="text-xs text-emerald-600 dark:text-emerald-400">
                  แปลงแล้ว → ใบซ่อม <Link href={`/repairs/${request.convertedTicket.ticketNo}`} className="underline">{request.convertedTicket.ticketNo}</Link> · สถานะ {REPAIR_STATUS[request.convertedTicket.status] ?? request.convertedTicket.status}
                </p>
              </>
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
                    {searching && <p className="px-2.5 py-1.5 text-xs text-muted-foreground">ค้นหา…</p>}
                    {!searching && results.length === 0 && <p className="px-2.5 py-1.5 text-xs text-muted-foreground">ไม่พบ</p>}
                    {results.map((a, i) => <button key={a.id} role="option" aria-selected={i === activeIdx} onMouseEnter={() => setActiveIdx(i)} onClick={() => { setPicked(a); setResults([]); }} className={cn("block w-full border-b border-border px-2.5 py-1.5 text-left text-xs last:border-0", i === activeIdx ? "bg-primary/10" : "hover:bg-foreground/[0.04]")}><span className="font-mono text-primary">{a.assetId}</span> <span className="text-muted-foreground">{a.label}</span></button>)}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <Select value={rtype} onChange={(e) => setRtype(e.target.value as "repair" | "claim")}><option value="repair">ซ่อม</option><option value="claim">เคลมประกัน</option></Select>
                  <DatePicker value={expected} onChange={setExpected} title="คาดว่าจะได้คืน" placeholder="คาดว่าจะได้คืน" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="grid gap-1">
                    <label className="text-xs text-muted-foreground">ร้าน / ศูนย์ซ่อม</label>
                    <Combobox value={cvVendor} onChange={setCvVendor} options={vendorNames} allowCreate />
                  </div>
                  <div className="grid gap-1">
                    <label className="text-xs text-muted-foreground">ค่าซ่อม (ประมาณ)</label>
                    <Input type="number" value={cvCost} onChange={(e) => setCvCost(e.target.value)} />
                  </div>
                </div>

                <div className="rounded-lg border border-border p-2.5">
                  <p className="mb-2 text-xs font-medium text-foreground">อะไหล่ที่เบิก</p>
                  <RepairPartsCard mode="pending" pending={pendingParts} onPendingChange={setPendingParts} />
                </div>

                <Button size="sm" className="w-full" loading={pending} disabled={!picked} onClick={submitConvert}>เปิดใบซ่อม (อุปกรณ์ → ส่งซ่อม)</Button>
              </div>
            )}
          </Card>

          <Card className="space-y-3 p-5">
            <CardTitle className="text-sm">ความคิดเห็น</CardTitle>
            <RepairComments target={{ repairRequestId: request.id }} comments={comments} currentEmail={currentEmail} onChanged={onCommentsChanged} />
          </Card>
        </div>

        {/* ── ขวา ── */}
        <div className="space-y-5">
          <Card className="space-y-3 p-5">
            <CardTitle className="flex items-center gap-1.5 text-sm"><Timer className="h-3.5 w-3.5 text-primary" /> SLA</CardTitle>
            <div className="space-y-3.5 text-xs">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="shrink-0 text-muted-foreground">กำหนดตอบรับ</span>
                  {request.respondedAt ? (
                    <span className="truncate text-emerald-600 dark:text-emerald-400">ตอบรับแล้ว · {formatDate(request.respondedAt)}</span>
                  ) : (
                    <span className={cn("truncate", request.responseOverdue ? "font-semibold text-amber-600 dark:text-amber-400" : "text-foreground")}>{fmtDue(request.responseDueDate)}</span>
                  )}
                </div>
                {nowMs !== null && !request.respondedAt && (
                  <SlaBar startIso={request.createdAt} dueIso={request.responseDueDate} nowMs={nowMs}
                    closed={!isOpenish(request.status)} label={`SLA ตอบรับของคำร้อง ${request.requestNo}`} />
                )}
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="shrink-0 text-muted-foreground">กำหนดแก้ไขเสร็จ</span>
                  <span className={cn("truncate", request.overdue ? "font-semibold text-red-600 dark:text-red-400" : "text-foreground")}>{fmtDue(request.dueDate)}</span>
                </div>
                {nowMs !== null && (
                  <SlaBar startIso={request.createdAt} dueIso={request.dueDate} nowMs={nowMs}
                    closed={!isOpenish(request.status)} label={`SLA แก้ไขเสร็จของคำร้อง ${request.requestNo}`} />
                )}
              </div>
            </div>
          </Card>

          <Card className="space-y-3 p-5">
            <CardTitle className="text-sm">สถานะ &amp; มอบหมาย</CardTitle>
            <Field label="สถานะ">
              {request.status === "closed" ? (
                <Button variant="outline" size="sm" className="w-full" loading={pending} onClick={() => apply(() => reopenRequest(request.id), "เปิดเคสใหม่แล้ว")}><RotateCcw className="h-3.5 w-3.5" /> เปิดเคสใหม่</Button>
              ) : columnOf(request) === "repairing" ? (
                <p className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">ส่งซ่อมอยู่ — เปลี่ยนสถานะได้จากหน้าใบซ่อม</p>
              ) : (
                <Select defaultValue={request.status} disabled={request.status === "converted"} onChange={(e) => apply(() => updateRequestStatus(request.id, e.target.value as "new" | "reviewing" | "on_hold" | "closed"), "อัปเดตสถานะแล้ว")}>
                  {EDITABLE_STATUSES.map((k) => <option key={k} value={k}>{statusLabel(k)}</option>)}
                </Select>
              )}
            </Field>
            <Field label="ความเร่งด่วน">
              <Select defaultValue={request.priority} onChange={(e) => apply(() => setRequestPriority(request.id, e.target.value as RequestPriority), "อัปเดตความเร่งด่วนแล้ว")}>
                <option value="low">{prioLabel("low")}</option><option value="medium">{prioLabel("medium")}</option><option value="high">{prioLabel("high")}</option>
              </Select>
            </Field>
            <Field label="มอบหมายผู้รับผิดชอบ">
              <Select defaultValue={request.assignedToEmail ?? ""} onChange={(e) => apply(() => assignRequest(request.id, e.target.value || null), "มอบหมายแล้ว")}>
                <option value="">— ไม่ระบุ —</option>
                {staff.map((s) => s.email && (
                  <option key={s.email} value={s.email}>{s.fullName ?? s.email}{(s.team || s.level) ? ` · ${[s.team, s.level].filter(Boolean).join(" ")}` : ""}</option>
                ))}
              </Select>
            </Field>
          </Card>

          <Card className="space-y-2 p-5">
            <CardTitle className="text-sm">บันทึกการแก้ไข / ตอบกลับ</CardTitle>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="สรุปวิธีแก้/ผลการดำเนินการ" />
            <Button variant="outline" size="sm" loading={pending} onClick={() => apply(() => setRequestResolution(request.id, note), "บันทึกแล้ว")}>บันทึก</Button>
          </Card>

          <Card className="p-5">
            {confirmDel ? (
              <div className="space-y-2 text-xs">
                <p className="text-destructive">
                  {request.convertedTicketId
                    ? `ลบคำร้อง ${request.requestNo}? มีใบซ่อม ${request.convertedTicket?.ticketNo ?? ""} ผูกอยู่ — ใบซ่อมจะถูกลบไปด้วย (กู้คืนไม่ได้)`
                    : `ลบคำร้อง ${request.requestNo}? กู้คืนไม่ได้ — ไฟล์แนบจะถูกลบด้วย`}
                </p>
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setConfirmDel(false)} disabled={pending}>ยกเลิก</Button>
                  <Button size="sm" variant="destructive" loading={pending} onClick={onDelete}>ยืนยันลบ</Button>
                </div>
              </div>
            ) : (
              <Button variant="ghost" className="w-full text-destructive hover:bg-destructive/10" onClick={() => setConfirmDel(true)} disabled={pending}><Trash2 className="h-3.5 w-3.5" /> ลบคำร้อง</Button>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

function Info({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <p className="flex items-start gap-1.5">
      <span className="mt-0.5 shrink-0 text-muted-foreground">{icon}</span>
      <span className="text-muted-foreground">{label}:</span>
      <span className="min-w-0 flex-1 text-foreground">{value}</span>
    </p>
  );
}

function InfoBox({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-start gap-2 rounded-xl border border-border bg-foreground/[0.015] px-3 py-2.5">
      <span className="mt-0.5 shrink-0 text-primary/75">{icon}</span>
      <div className="min-w-0">
        <p className="text-2xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className="truncate text-sm font-semibold text-foreground">{value}</p>
      </div>
    </div>
  );
}
