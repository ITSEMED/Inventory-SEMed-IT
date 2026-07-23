"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { cn, formatDate } from "@/lib/utils";
import { updateRequestStatus, setRequestPriority, assignRequest, setRequestResolution, convertRequestToTicket, deleteRequest, reopenRequest } from "@/lib/actions/repair-requests";
import { searchAssetsAny } from "@/lib/actions/lookups";
import { Settings2, Trash2, Wrench, Search, RotateCcw, Phone, MapPin, CalendarDays, Building2, Link2, Check } from "lucide-react";
import type { RequestPriority } from "@prisma/client";
import { PRIORITY_META, REPAIR_STATUS, STATUS_META, fmtDue, type Row, type Staff } from "./shared";
import { useTicketLabels } from "./ticket-labels";
import { formatTrackToken } from "@/lib/track-token";

export function RequestDetailDialog({ request, staff, vendorNames, onClose }: { request: Row; staff: Staff[]; vendorNames: string[]; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState(request.resolutionNote ?? "");
  const [confirmDel, setConfirmDel] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  // ลิงก์ติดตามสำหรับส่งให้ผู้แจ้งทางไลน์เวลาทำรหัสหาย
  // ใช้ window.location.origin แทน env เพื่อให้ถูกต้องทั้ง localhost และ production
  async function copyTrackLink() {
    if (!request.trackToken) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/track/${request.trackToken}`);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 1500);
    } catch { /* ignore */ }
  }
  // convert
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

  const { priority: prioLabels, status: statusLabels } = useTicketLabels();
  const sm = STATUS_META[request.status] ?? STATUS_META.new;
  const pm = PRIORITY_META[request.priority] ?? PRIORITY_META.medium;
  const statusLabel = (k: string) => statusLabels[k] ?? STATUS_META[k]?.label ?? k;
  const prioLabel = (k: string) => prioLabels[k] ?? PRIORITY_META[k]?.short ?? k;
  const attachments = request.attachments.filter(Boolean) as string[];
  const extras = request.extraData ? Object.entries(request.extraData) : [];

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
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2 pr-8">
            <Settings2 className="h-4 w-4 shrink-0 text-primary" />
            <span className="font-mono text-primary">{request.requestNo}</span>
            <Badge variant={sm.variant}>{statusLabel(request.status)}</Badge>
            <Badge className={pm.className}>{prioLabel(request.priority)}</Badge>
            {request.overdue && <Badge className="border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400">เกินกำหนด</Badge>}
          </DialogTitle>
          <DialogDescription>{request.problemTypes.join(" · ") || "ไม่ระบุประเภทปัญหา"}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-3">
          {/* ---------- ข้อมูลผู้แจ้ง ---------- */}
          <div className="rounded-xl border border-border bg-muted/20 p-3">
            <div className="grid gap-x-4 gap-y-1.5 text-xs sm:grid-cols-2">
              <Info icon={<Building2 className="h-3.5 w-3.5" />} label="ผู้แจ้ง" value={`${request.reporterName}${request.departmentName ? ` · ${request.departmentName}` : ""}`} />
              {request.reporterPhone && <Info icon={<Phone className="h-3.5 w-3.5" />} label="เบอร์ติดต่อ" value={request.reporterPhone} />}
              <Info icon={<MapPin className="h-3.5 w-3.5" />} label="สถานที่" value={request.location} />
              <Info icon={<CalendarDays className="h-3.5 w-3.5" />} label="แจ้งเมื่อ" value={formatDate(request.createdAt)} />
              {request.incidentDate && <Info icon={<CalendarDays className="h-3.5 w-3.5" />} label="เริ่มมีปัญหา" value={formatDate(request.incidentDate)} />}
              <Info icon={<CalendarDays className="h-3.5 w-3.5" />} label="ครบกำหนด SLA" value={fmtDue(request.dueDate)} />
            </div>
            {request.trackToken && (
              <div className="mt-2 flex items-center gap-2 border-t border-border/70 pt-2">
                <span className="text-xs text-muted-foreground">รหัสติดตามของผู้แจ้ง</span>
                <span className="font-mono text-xs font-semibold tracking-widest text-primary">{formatTrackToken(request.trackToken)}</span>
                <Button variant="outline" size="sm" className="ml-auto h-7" onClick={copyTrackLink}>
                  {linkCopied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Link2 className="h-3.5 w-3.5" />}
                  {linkCopied ? "คัดลอกแล้ว" : "คัดลอกลิงก์ติดตาม"}
                </Button>
              </div>
            )}
            <p className="mt-2.5 whitespace-pre-wrap border-t border-border/70 pt-2.5 text-sm text-foreground">{request.description || "—"}</p>
            {extras.length > 0 && (
              <div className="mt-2 space-y-0.5 border-t border-border/70 pt-2 text-xs">
                {extras.map(([k, v]) => (
                  <p key={k}><span className="text-muted-foreground">{v.label}:</span> <span className="text-foreground">{Array.isArray(v.value) ? v.value.join(", ") : String(v.value ?? "-")}</span></p>
                ))}
              </div>
            )}
            {attachments.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-2 border-t border-border/70 pt-2.5">
                {attachments.map((url, i) => (
                  <a key={i} href={url} target="_blank" rel="noopener noreferrer" title="เปิดรูปเต็ม"
                    className="block h-20 w-20 overflow-hidden rounded-lg border border-border transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url} alt={`รูปแนบ ${i + 1}`} className="h-full w-full object-cover" />
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* ---------- จัดการ ---------- */}
          <div className="grid grid-cols-2 gap-3">
            <Field label="สถานะ">
              {request.status === "closed" ? (
                <Button variant="outline" size="sm" className="w-full" loading={pending} onClick={() => apply(() => reopenRequest(request.id), "เปิดเคสใหม่แล้ว")}><RotateCcw className="h-3.5 w-3.5" /> เปิดเคสใหม่</Button>
              ) : (
                <Select defaultValue={request.status} disabled={request.status === "converted"} onChange={(e) => apply(() => updateRequestStatus(request.id, e.target.value as "new" | "reviewing" | "on_hold" | "closed"), "อัปเดตสถานะแล้ว")}>
                  <option value="new">{statusLabel("new")}</option><option value="reviewing">{statusLabel("reviewing")}</option><option value="on_hold">{statusLabel("on_hold")}</option><option value="closed">{statusLabel("closed")}</option>
                  {request.status === "converted" && <option value="converted">{statusLabel("converted")}</option>}
                </Select>
              )}
            </Field>
            <Field label="ความเร่งด่วน">
              <Select defaultValue={request.priority} onChange={(e) => apply(() => setRequestPriority(request.id, e.target.value as RequestPriority), "อัปเดตความเร่งด่วนแล้ว")}>
                <option value="low">{prioLabel("low")}</option><option value="medium">{prioLabel("medium")}</option><option value="high">{prioLabel("high")}</option>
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
              <p className="text-xs text-emerald-600 dark:text-emerald-400">แปลงแล้ว → ใบซ่อม {request.convertedTicket.ticketNo} · สถานะ {REPAIR_STATUS[request.convertedTicket.status] ?? request.convertedTicket.status}</p>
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
                <Button size="sm" className="w-full" loading={pending} disabled={!picked} onClick={() => runClose(() => convertRequestToTicket({ requestId: request.id, assetId: picked!.id, type: rtype, expectedReturn: expected || null, vendorName: cvVendor || null, cost: cvCost ? Number(cvCost) : null }), "เปิดใบซ่อมแล้ว")}>เปิดใบซ่อม (อุปกรณ์ → ส่งซ่อม)</Button>
              </div>
            )}
          </div>
        </div>

        {/* ยืนยันลบ — แสดงแทน footer (ไม่ห้อยใต้ fold) */}
        {confirmDel ? (
          <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-xs">
            <p className="mb-2 text-destructive">
              {request.convertedTicketId
                ? `ลบคำร้อง ${request.requestNo}? มีใบซ่อม ${request.convertedTicket?.ticketNo ?? ""} ผูกอยู่ — ใบซ่อมจะถูกลบไปด้วย (กู้คืนไม่ได้)`
                : `ลบคำร้อง ${request.requestNo}? กู้คืนไม่ได้ — ไฟล์แนบจะถูกลบด้วย`}
            </p>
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

function Info({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <p className="flex items-start gap-1.5">
      <span className="mt-0.5 shrink-0 text-muted-foreground">{icon}</span>
      <span className="text-muted-foreground">{label}:</span>
      <span className="min-w-0 flex-1 text-foreground">{value}</span>
    </p>
  );
}
