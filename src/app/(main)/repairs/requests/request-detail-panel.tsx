"use client";

import { useEffect, useState, useTransition } from "react";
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
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { cn, formatDate, formatDateTime, TH_TIME_ZONE } from "@/lib/utils";
import {
  updateRequestStatus, setRequestUrgency, setRequestImpact, assignRequest, setRequestResolution,
  convertRequestToTicket, convertRequestAndIssueParts, deleteRequest, reopenRequest, transferRequestStream,
  setRequestCommittedDueDate,
} from "@/lib/actions/repair-requests";
import { AssetPicker, type AssetHit } from "@/components/assets/asset-picker";
import { RepairComments, type RepairCommentItem } from "@/components/repairs/repair-comments";
import { RepairPartsCard, type PendingPart } from "@/components/repairs/repair-parts-card";
import { SignaturePad } from "@/components/repairs/signature-pad";
import { Settings2, Trash2, Wrench, RotateCcw, Phone, MapPin, CalendarDays, Building2, Link2, Check, Timer, Radio, PauseCircle, Printer, MoreHorizontal, ChevronDown } from "lucide-react";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { fmtBusinessMinutes } from "@/lib/business-minutes-format";
import type { RequestPriority, IncidentCategory } from "@prisma/client";
import { EDITABLE_STATUSES, PRIORITY_META, REPAIR_STATUS, STATUS_META, fmtDue, isOpenish, type EditableStatus, type Row, type Staff } from "./shared";
import { PROGRAMMER_EDITABLE_STATUSES, isProgrammerStream, streamBoardHref } from "@/lib/programmer-workflow";
import { StreamBadge } from "./stream-badge";
import { IMPACT_META, URGENCY_META, computePriority, type PriorityLevel } from "@/lib/request-priority";

/** "รวมใช้เวลา" ตั้งแต่แจ้ง (createdAt) ถึงปิดคำร้อง (closedAt) — closedAt เก็บอยู่แล้วในฐานข้อมูล
 *  (ใช้ตัดสิน "ปิดภายใน/เกิน SLA" ด้านล่างอยู่แล้ว) แค่ยังไม่เคยแปลงเป็นระยะเวลาที่อ่านง่ายให้เห็นตรงนี้
 *  (ผู้ใช้ถาม 2569-09-03) ไม่ปัดเป็นวันอย่างเดียวเพราะคำร้องส่วนใหญ่ปิดวันเดียวกัน ต้องละเอียดถึงชั่วโมง/นาที */
function formatDurationTH(fromIso: string, toIso: string): string {
  const ms = new Date(toIso).getTime() - new Date(fromIso).getTime();
  const totalMinutes = Math.max(0, Math.round(ms / 60000));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days} วัน`);
  if (hours > 0) parts.push(`${hours} ชม.`);
  if (days === 0 && minutes > 0) parts.push(`${minutes} นาที`);
  return parts.length ? parts.join(" ") : "ไม่ถึง 1 นาที";
}
import { RequestTracker } from "@/components/repairs/request-tracker";
import { useTicketLabels } from "./ticket-labels";
import { SlaBar } from "./sla-bar";
import { formatTrackToken } from "@/lib/track-token";
import { escalateRequestToIncident } from "@/lib/actions/incidents";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { searchItTechnicians } from "@/lib/actions/lookups";

const KPI_MONTH_FMT = new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, month: "long", year: "numeric" });

export function RequestDetailPanel({ request, staff, vendorNames, comments, currentEmail, existingIncidentId, streamOptions, onCommentsChanged }: {
  request: Row; staff: Staff[]; vendorNames: string[]; comments: RepairCommentItem[]; currentEmail: string | null;
  /** เคยถูกยกระดับเป็นเหตุขัดข้องระบบ (KPI M3) ไปแล้วหรือยัง — null = ยังไม่เคย */
  existingIncidentId?: number | null;
  /** ประเภทคำร้องที่เปิดใช้งานอยู่ — ใช้ทำเมนู "ย้ายประเภท" (ไม่ส่งมา = ซ่อนปุ่มนั้นทั้งอัน) */
  streamOptions?: { code: string; name: string }[];
  // เดิมมี prop variant: "panel" | "full" — พาเนลขวาถูกตัดออกไปแล้ว เหลือแต่หน้าเต็ม
  // สาขา "panel" จึงกลายเป็นโค้ดตายทั้งชุด (ตรวจแล้วไม่มีใครเรียก) ตัดทิ้งพร้อม prop
  /** "panel" เท่านั้น: comments เป็น client state ใน RequestList — เรียกเพื่อ refetch หลังเพิ่ม/ลบความคิดเห็น */
  onCommentsChanged?: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState(request.resolutionNote ?? "");
  // ร่างค่า "ผลกระทบ" ที่กำลังจะแก้ — แยกจากค่าจริงเพราะต้องกรอกเหตุผลก่อนถึงจะบันทึกได้
  const [impactDraft, setImpactDraft] = useState<PriorityLevel>((request.impact as PriorityLevel) ?? "medium");
  const [impactReason, setImpactReason] = useState("");
  const [confirmDel, setConfirmDel] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [escalateCategory, setEscalateCategory] = useState<IncidentCategory>("network");
  const [descExpanded, setDescExpanded] = useState(false);
  // ฟอร์มแปลงเป็นใบซ่อมพับไว้ก่อน — ใช้เฉพาะตอนถือเครื่องอยู่ตรงหน้า แต่เดิมกางตลอด ~870px บนมือถือ
  const [convertOpen, setConvertOpen] = useState(false);
  // เกณฑ์คร่าว ๆ ว่าข้อความน่าจะเกิน 2 บรรทัดของพาดหัว (มีขึ้นบรรทัดใหม่ หรือยาวเกิน ~70 ตัวอักษร)
  const descIsLong = (request.description ?? "").length > 70 || (request.description ?? "").includes("\n");

  function onEscalate() {
    start(async () => {
      const r = await escalateRequestToIncident({ requestId: request.id, category: escalateCategory });
      if (r.success) { toast.success("ยกระดับเป็นเหตุขัดข้องระบบแล้ว — แก้เวลา/สาเหตุต่อได้ที่ /incidents"); router.refresh(); }
      else toast.error(r.error ?? "ยกระดับไม่สำเร็จ");
    });
  }

  async function copyTrackLink() {
    if (!request.trackToken) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/track/${request.trackToken}`);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 1500);
    } catch { /* ignore */ }
  }

  // convert-to-ticket
  const [picked, setPicked] = useState<AssetHit | null>(null);
  const [rtype, setRtype] = useState<"repair" | "claim" | "internal">("repair");
  // ผู้ซ่อม (IT) — เดิมใช้ prop `staff` (ทุก AppUser ที่ active ไม่กรองแผนก) เปลี่ยนเป็น
  // searchItTechnicians (แผนก IT + มีบัญชีล็อกอิน) ให้ตรงกับ open-repair-dialog.tsx/repair-edit-dialog.tsx
  const [cvTechnicianEmp, setCvTechnicianEmp] = useState<Emp | null>(null);
  const [expected, setExpected] = useState("");
  const [cvVendor, setCvVendor] = useState("");
  const [cvCost, setCvCost] = useState("");
  const [pendingParts, setPendingParts] = useState<PendingPart[]>([]);
  const [intakeSignature, setIntakeSignature] = useState<string | null>(null);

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

  function apply(fn: () => Promise<{ success: boolean; error?: string }>, ok?: string) {
    start(async () => { const r = await fn(); if (r.success) { if (ok) toast.success(ok); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด"); });
  }
  function submitConvert() {
    if (!picked) return;
    // ชื่อ/แผนกผู้ส่งซ่อมดึงจากคำร้องเองอัตโนมัติฝั่ง action (ไม่ต้องกรอกซ้ำ) — ส่งแค่ลายเซ็นออปชัน
    // จับตอนนี้เพราะ IT ถือเครื่องจริงอยู่ตรงหน้าแล้ว (ตอนแจ้งออนไลน์ไม่มีเครื่อง/ไม่มี IT อยู่ด้วย เซ็นตอนนั้นไม่ได้)
    const base = {
      requestId: request.id, assetId: picked.id, type: rtype, expectedReturn: expected || null,
      vendorName: rtype === "internal" ? null : cvVendor || null,
      technicianName: rtype === "internal" ? cvTechnicianEmp?.fullName || null : null,
      estimatedCost: cvCost ? Number(cvCost) : null, signatureDataUrl: intakeSignature,
    };
    start(async () => {
      const r = pendingParts.length > 0
        ? await convertRequestAndIssueParts({ ...base, parts: pendingParts.map((p) => ({ stockItemId: p.stockItemId, quantity: p.quantity, note: p.note, warrantyEnd: p.warrantyEnd })) })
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
      if (r.success) { toast.success("ลบแล้ว"); router.push(streamBoardHref(request.streamCode)); }
      else toast.error(r.error ?? "ผิดพลาด");
    });
  }
  // ก่อนหน้านี้หน้านี้มีข้อความยืนยันลบของตัวเอง ("กู้คืนไม่ได้") ที่เขียนไว้ตั้งแต่ก่อนมีระบบถังขยะ
  // ไม่ได้อัปเดตตอน deleteRequest เปลี่ยนเป็น soft-delete (deletedAt) แล้ว — ขัดกับข้อความที่ถูกต้อง
  // ในหน้ารายการ (requests-inbox.tsx) ที่บอกว่ากู้คืนได้จากถังขยะ ผู้ใช้จะได้ข้อมูลไม่ตรงกันขึ้นกับว่า
  // ลบจากหน้าไหน ตอนนี้ใช้ <ConfirmDialog> เดียวกับหน้ารายการเป๊ะ (ทั้งข้อความและ dialog semantics/focus trap)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* กลับไปกระดานของ stream นั้น ไม่ใช่บอร์ด IT เสมอ (ดู streamBoardHref) */}
        <BackLink href={streamBoardHref(request.streamCode)} label="กลับ" className="w-fit" />
        {/* ปุ่มลบเคยวางโล่ง ๆ ข้างปุ่มกลับ — บนมือถือแถวบนคือที่นิ้วโป้งกดบ่อยที่สุด เลยย้ายเข้าเมนู ⋯
            (ยังอยู่แถบบนขวาเหมือนเดิม หาเจอ แต่ต้องกด 2 ครั้ง + ConfirmDialog อีกชั้น) — 2569-09-26 */}
        <div className="flex items-center gap-2">
          {/* มือถือ: ปุ่มพิมพ์ย้ายเข้าเมนู ⋯ (พิมพ์จากมือถือแทบไม่มีใครใช้ แต่กินแถวบนสุด) — 2569-09-29 */}
          <Link href={`/repairs/requests/${request.id}/print`} className="hidden h-11 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-foreground/[0.04] sm:inline-flex sm:h-8">
            <Printer className="h-3.5 w-3.5" aria-hidden /> พิมพ์ใบรับแจ้ง
          </Link>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="ตัวเลือกเพิ่มเติม" disabled={pending}>
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild className="min-h-11 text-sm sm:hidden">
                <Link href={`/repairs/requests/${request.id}/print`}><Printer className="h-4 w-4 text-muted-foreground" aria-hidden /> พิมพ์ใบรับแจ้ง</Link>
              </DropdownMenuItem>
              <DropdownMenuItem className="min-h-11 text-sm text-destructive focus:bg-destructive/10 focus:text-destructive sm:min-h-0 sm:text-xs" onSelect={() => setConfirmDel(true)}>
                <Trash2 className="h-3.5 w-3.5" /> ลบคำร้อง
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* คนเปิดพาเนลอยากรู้ก่อนว่า "เรื่องอะไร" ไม่ใช่ "เลขอะไร" — อาการจึงเป็นพาดหัว
          ส่วนเลขคำร้องลดเป็นบรรทัดกำกับด้านบน (เดิมกลับกัน อาการไปอยู่ล่างสุดเป็นตัวจาง)
          (เดิมกลับกัน อาการไปอยู่ล่างสุดเป็นตัวจาง) */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <Settings2 className="h-4 w-4 shrink-0 text-primary" />
          <span className="font-mono text-sm text-primary" translate="no">{request.requestNo}</span>
          <StreamBadge code={request.streamCode} name={request.streamName} accent={request.streamAccent} />
          {/* HIS/CRM ไม่มีฟิลด์ "ประเภทปัญหา"/"สถานที่" ให้กรอกตั้งแต่ในฟอร์มแล้ว (TicketField.streamCode
              = it_support เท่านั้น) การขึ้นว่า "ไม่ระบุ…" จึงเป็น noise ที่อ่านแล้วเข้าใจผิดว่าผู้แจ้งลืมกรอก */}
          {(request.problemTypes.length > 0 || !isProgrammerStream(request.streamCode)) && (
            <span className="min-w-0 truncate text-xs text-muted-foreground">
              {request.problemTypes.join(" · ") || "ไม่ระบุประเภทปัญหา"}
            </span>
          )}
        </div>
        {/* ป้ายกำกับเล็กบอกว่าข้อความด้านล่างคือ "สิ่งที่ผู้แจ้งพิมพ์มา" ไม่ใช่หัวข้อของระบบ — จำเป็น
            เมื่ออาการยาว เพราะ h2 ตัวใหญ่+หนาเพียงอย่างเดียวอาจดูเหมือนพาดหัวที่ระบบตั้งเอง
            (ตกลงกับผู้ใช้ 2569-09-02) */}
        <p className="text-2xs font-medium uppercase tracking-wide text-muted-foreground">อาการที่แจ้ง</p>
        {/* อาการโชว์ที่นี่ที่เดียวแล้ว (เดิมซ้ำกับการ์ด "รายละเอียด / อาการ" ด้านล่าง — บนมือถือเปลืองจอ
            ไปทั้งการ์ด) ข้อความยาวพับไว้ 2 บรรทัด กด "แสดงทั้งหมด" เพื่อกางเต็ม — 2569-09-26 */}
        <h2 className={cn("whitespace-pre-wrap font-manrope text-xl font-bold leading-snug tracking-tight text-foreground", !descExpanded && "line-clamp-2")}>
          {request.description || "ไม่ได้ระบุอาการ"}
        </h2>
        {descIsLong && (
          <button type="button" onClick={() => setDescExpanded((v) => !v)} aria-expanded={descExpanded}
            className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline sm:min-h-0">
            {descExpanded ? "ย่อข้อความ" : "แสดงข้อความทั้งหมด"}
            <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", descExpanded && "rotate-180")} aria-hidden />
          </button>
        )}
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant={sm.variant}>{statusLabel(request.status)}</Badge>
          <Badge className={pm.className}>{prioLabel(request.priority)}</Badge>
          {request.overdue && <Badge className="border-destructive/30 bg-destructive/10 text-destructive">เกินกำหนดแก้ไข</Badge>}
          {request.responseOverdue && <Badge className="border-warm/30 bg-warm/10 text-warm">เกินกำหนดตอบรับ</Badge>}
          {/* สัญญาณจากผู้แจ้งบนหน้าติดตามสาธารณะ — ไม่เปลี่ยนสถานะเอง (ดู docs/adr/0011)
              ต้องเห็นตรงนี้ด้วย ไม่ใช่แค่บนกระดาน เพราะคนที่เปิดใบมาจัดการคือคนที่ต้องกดปิดจริง */}
          {request.reporterConfirmedAt && (
            <Badge variant="active">ผู้แจ้งยืนยันว่าใช้งานได้แล้ว · {formatDateTime(request.reporterConfirmedAt)}</Badge>
          )}
        </div>
      </div>

      {/* หน้าเต็มได้ความกว้างทั้งหน้า จึงเปิด 2 คอลัมน์ที่ lg ได้
          breakpoint ผิดจนยุบเป็นคอลัมน์เดียวเงียบๆ (ดูเหมือนตั้งใจ 2 คอลัมน์แต่ไม่เคยเห็นจริง) */}
      {/* ลำดับบนมือถือ ≠ ลำดับบนจอคอม: จอเล็กยุบเป็นคอลัมน์เดียว ถ้าปล่อยตาม DOM คอลัมน์ขวา (สถานะ/SLA)
          จะไปต่อท้ายคอลัมน์ซ้ายทั้งหมด = ตัวควบคุมที่ใช้บ่อยสุดตกไปอยู่ ~2,200px ลงมา (วัดจริง 2569-09-26)
          วิธีแก้: ต่ำกว่า lg ทั้งสองคอลัมน์เป็น `contents` ให้การ์ดทุกใบเป็นลูกของ flex ตัวนอกโดยตรง
          แล้วจัดลำดับด้วย order-* — ที่ lg ขึ้นไปคอลัมน์กลับเป็น block ปกติ order ไม่มีผล (lg:order-none)
          ⚠️ เพิ่มการ์ดใหม่ในไฟล์นี้ต้องใส่ order-* ด้วยเสมอ ไม่งั้นบนมือถือจะไปโผล่บนสุด (order ค่าเริ่มต้น = 0) */}
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        {/* ── ซ้าย ── */}
        <div className="contents lg:block lg:space-y-5">
          {/* ข้อมูลผู้แจ้งมาก่อน stepper โดยตั้งใจ — คนเปิดหน้านี้ต้องรู้ว่าใครแจ้ง ที่ไหน ก่อนจะสนใจ
              ว่าตอนนี้อยู่ขั้นไหนของกระบวนการ (h2 ด้านบนบอก "ปัญหาอะไร" แล้ว การ์ดนี้ต่อเนื่องด้วย
              "ใครแจ้ง/แผนกไหน/ที่ไหน/เมื่อไร")

              รวมการ์ด "ข้อมูลงาน" (แผนก/สถานที่) เข้ามาในนี้แล้ว — ทั้งสองเป็นข้อมูลฝั่งผู้แจ้ง/จุด
              เกิดเหตุเหมือนกัน ไม่ใช่ข้อมูลปฏิบัติการของ IT (ตกลงกับผู้ใช้ 2569-09-02) ส่วน
              "ผู้รับผิดชอบงาน"/"ความสำคัญ" ที่เคยอยู่ในการ์ดเดิม **ตัดออกจากตรงนี้ไปเลย** ไม่ใช่ลืม —
              สองค่านี้เป็นข้อมูลฝั่งปฏิบัติการ IT (คนละบทบาทกับผู้แจ้ง) และตอนนี้เห็นค่าปัจจุบันชัดอยู่
              แล้วในกล่อง dropdown ของการ์ด "สถานะ & มอบหมาย" ที่ย้ายขึ้นไปอยู่บนสุดของคอลัมน์ขวา
              โชว์ซ้ำอีกรอบทางนี้จะกลายเป็นข้อมูลเดียวกันปรากฏ 2 จุดโดยไม่จำเป็น */}
          <Card className="order-3 space-y-3 p-5 lg:order-none">
            <CardTitle className="text-sm">ข้อมูลผู้แจ้ง</CardTitle>
            <div className="grid grid-cols-1 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-2">
              <Info icon={<Building2 className="h-3.5 w-3.5" />} label="ผู้แจ้ง" value={request.reporterName} />
              {request.reporterPhone && <Info icon={<Phone className="h-3.5 w-3.5" />} label="เบอร์ติดต่อ" value={request.reporterPhone} />}
              <Info icon={<Building2 className="h-3.5 w-3.5" />} label="แผนก" value={request.departmentName ?? "ไม่ระบุแผนก"} />
              {(request.location || !isProgrammerStream(request.streamCode)) && (
                <Info icon={<MapPin className="h-3.5 w-3.5" />} label="สถานที่" value={request.location || "ไม่ระบุสถานที่"} />
              )}
              {/* วันที่+เวลาที่แจ้ง (เดิมโชว์แค่วันที่ — ผู้ใช้ขอเพิ่มเวลา 2569-09-26) */}
              <Info icon={<CalendarDays className="h-3.5 w-3.5" />} label="แจ้งเมื่อ" value={formatDateTime(request.createdAt)} />
              {request.incidentDate && <Info icon={<CalendarDays className="h-3.5 w-3.5" />} label="เริ่มมีปัญหา" value={formatDate(request.incidentDate)} />}
            </div>
            {request.trackToken && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-2 border-t border-border/70 pt-2.5">
                <span className="text-sm text-muted-foreground">รหัสติดตามของผู้แจ้ง</span>
                <span className="whitespace-nowrap font-mono text-sm font-semibold tracking-widest text-primary">{formatTrackToken(request.trackToken)}</span>
                <Button variant="outline" size="sm" className="w-full sm:ml-auto sm:w-auto" onClick={copyTrackLink}>
                  {linkCopied ? <Check className="h-3.5 w-3.5 text-primary" /> : <Link2 className="h-3.5 w-3.5" />}
                  {linkCopied ? "คัดลอกแล้ว" : "คัดลอกลิงก์ติดตาม"}
                </Button>
              </div>
            )}
            {extras.length > 0 && (
              <div className="space-y-0.5 border-t border-border/70 pt-2 text-sm">
                {extras.map(([k, v]) => (
                  <p key={k}><span className="text-muted-foreground">{v.label}:</span> <span className="text-foreground">{Array.isArray(v.value) ? v.value.join(", ") : String(v.value ?? "-")}</span></p>
                ))}
              </div>
            )}
          </Card>

          {/* stepper กลางตัวเดียวกับใบยืม/คำขอเบิก/ใบซ่อม — เดิมหน้านี้เขียน stepper ของตัวเอง */}
          <div className="order-4 lg:order-none">
            <RequestTracker
              request={request}
              ticketNo={request.convertedTicket?.ticketNo ?? null}
            />
          </div>

          {/* การ์ด "รายละเอียด / อาการ" ถูกตัดออก — อาการเต็มอยู่ที่พาดหัวด้านบนแล้ว (กางได้) */}

          {attachments.length > 0 && (
            <Card className="order-5 space-y-2.5 p-5 lg:order-none">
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

          {/* แปลงเป็นใบซ่อมมีความหมายเฉพาะอุปกรณ์ IT เท่านั้น — server (convertRequestToTicket) reject
              คำร้อง non-IT stream มาตั้งแต่เฟส 2 ของ 2569-09-04 แล้ว แต่การ์ดนี้ยังโผล่ให้กดจนเจอ error
              อยู่ก่อนหน้านี้ ซ่อนไปเลยแทน (เผื่อกรณี legacy ที่ถูกแปลงไปแล้วก่อนมี guard ยังต้องเห็นสถานะได้) */}
          {(request.streamCode === "it_support" || request.convertedTicket) && (
          <Card className="order-6 space-y-3 p-5 lg:order-none">
            <CardTitle className="flex items-center gap-1.5 text-sm"><Wrench className="h-3.5 w-3.5 text-primary" /> แปลงเป็นใบซ่อม</CardTitle>
            {request.convertedTicket ? (
              <>
                <p className="text-xs text-primary">
                  แปลงแล้ว → ใบซ่อม <Link href={`/repairs/${request.convertedTicket.ticketNo}`} className="underline">{request.convertedTicket.ticketNo}</Link> · สถานะ {REPAIR_STATUS[request.convertedTicket.status] ?? request.convertedTicket.status}
                </p>
              </>
            ) : !convertOpen ? (
              /* พับไว้ก่อน — ฟอร์มเต็ม (ค้นหาอุปกรณ์/อะไหล่/ลายเซ็น) ใช้เฉพาะตอนรับเครื่องจริง */
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">ใช้เมื่อรับเครื่องมาซ่อมแล้ว — เลือกอุปกรณ์ เบิกอะไหล่ และให้ผู้แจ้งเซ็นส่งเครื่อง</p>
                <Button variant="outline" size="sm" className="w-full" onClick={() => setConvertOpen(true)} aria-expanded={false}>
                  <Wrench className="h-3.5 w-3.5" /> เปิดใบซ่อมจากคำร้องนี้
                </Button>
              </div>
            ) : (
              <div className="space-y-2">
                {picked ? (
                  <div className="flex items-center justify-between rounded-lg border border-primary/30 bg-primary/5 px-2.5 py-1.5 text-xs"><span><span className="font-mono text-primary">{picked.assetId}</span> {picked.label}</span><button onClick={() => setPicked(null)} className="text-muted-foreground hover:text-foreground">เปลี่ยน</button></div>
                ) : (
                  <AssetPicker placeholder="ค้นหาอุปกรณ์ที่จะซ่อม: Asset ID/ชื่อ/SN… (≥2 ตัว)" onPick={setPicked} />
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {/* เดิมมีแค่ 2 ตัวเลือก (repair/claim) ไม่มี "ซ่อมภายใน" ทำให้เลือก "ซ่อมเอง" แล้ว
                      ออกมาเป็น "ส่งซ่อมภายนอก" เสมอ เพราะ value="repair" หมายถึงซ่อมนอกในระบบ
                      (ผู้ใช้แจ้ง 2569-09-03) — เรียงลำดับ/ป้ายชื่อให้ตรงกับ open-repair-dialog.tsx เป๊ะ */}
                  <Select value={rtype} onChange={(e) => setRtype(e.target.value as "repair" | "claim" | "internal")}>
                    <option value="internal">ซ่อมภายใน (ทีม IT ทำเอง)</option>
                    <option value="repair">ส่งซ่อมภายนอก</option>
                    <option value="claim">เคลมประกัน</option>
                  </Select>
                  <DatePicker value={expected} onChange={setExpected} title="คาดว่าจะได้คืน" placeholder="คาดว่าจะได้คืน" />
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {rtype === "internal" ? (
                    <div className="grid content-start gap-1">
                      <label className="text-xs text-muted-foreground">ผู้ซ่อม (IT)</label>
                      <EmployeeCombobox value={cvTechnicianEmp} onChange={setCvTechnicianEmp} search={searchItTechnicians} allowCustom={false} placeholder="เลือกเจ้าหน้าที่ IT..." />
                    </div>
                  ) : (
                    <div className="grid content-start gap-1">
                      <label className="text-xs text-muted-foreground">ร้าน / ศูนย์ซ่อม</label>
                      <Combobox value={cvVendor} onChange={setCvVendor} options={vendorNames} allowCreate />
                    </div>
                  )}
                  <div className="grid content-start gap-1">
                    <label className="text-xs text-muted-foreground">ค่าซ่อม (ประมาณ)</label>
                    <Input type="number" value={cvCost} onChange={(e) => setCvCost(e.target.value)} />
                  </div>
                </div>

                <div className="rounded-lg border border-border p-2.5">
                  <p className="mb-2 text-xs font-medium text-foreground">อะไหล่ที่เบิก</p>
                  <RepairPartsCard mode="pending" pending={pendingParts} onPendingChange={setPendingParts} />
                </div>

                {/* หลักฐาน ISO ว่าผู้แจ้ง ({request.reporterName}) ส่งเครื่องมาให้ IT จริง — ออปชัน ไม่บังคับ
                    จับตอนนี้เพราะ IT ถือเครื่องอยู่ตรงหน้าแล้ว ชื่อ/แผนกดึงจากคำร้องอัตโนมัติฝั่ง action ไม่ต้องกรอกซ้ำ */}
                <div className="grid content-start gap-1">
                  <label className="text-xs text-muted-foreground">ลายเซ็นผู้ส่งซ่อม ({request.reporterName}) — ถ้ามี</label>
                  <SignaturePad onSave={setIntakeSignature} />
                  {intakeSignature && <p className="text-2xs text-primary">บันทึกลายเซ็นแล้ว</p>}
                </div>

                <Button size="sm" className="w-full" loading={pending} disabled={!picked} onClick={submitConvert}>เปิดใบซ่อม (อุปกรณ์ → ส่งซ่อม)</Button>
                <Button variant="ghost" size="sm" className="w-full" onClick={() => setConvertOpen(false)} disabled={pending}>ยกเลิก / พับฟอร์ม</Button>
              </div>
            )}
          </Card>
          )}

          <Card className="order-7 space-y-3 p-5 lg:order-none">
            <CardTitle className="text-sm">ความคิดเห็น</CardTitle>
            <RepairComments target={{ repairRequestId: request.id }} comments={comments} currentEmail={currentEmail} onChanged={onCommentsChanged} />
          </Card>
        </div>

        {/* ── ขวา ── */}
        <div className="contents lg:block lg:space-y-5">
          {/* ตัวควบคุมสถานะ/มอบหมายจริง (ต่างจาก badge อ่านอย่างเดียวที่หัวเรื่องด้านบน) ย้ายมาไว้
              การ์ดแรกของคอลัมน์ขวา — เดิมอยู่ล่างสุด บนมือถือต้องเลื่อนเกือบทั้งหน้าถึงจะเจอปุ่ม
              เปลี่ยนสถานะ (ตกลงกับผู้ใช้ 2569-09-02 — ตามแพทเทิร์นเดียวกับหน้าใบซ่อม [ticketNo] ที่
              เอาตัวควบคุม RepairActions ไว้ในแถบหัวเรื่องเลย ไม่ฝังไว้ล่างสุด) */}
          <Card className="order-1 space-y-3 p-5 lg:order-none">
            <CardTitle className="text-sm">สถานะ &amp; มอบหมาย</CardTitle>
            <Field label="สถานะ">
              {request.status === "closed" ? (
                <Button variant="outline" size="sm" className="w-full" loading={pending} onClick={() => apply(() => reopenRequest(request.id), "เปิดเคสใหม่แล้ว")}><RotateCcw className="h-3.5 w-3.5" /> เปิดเคสใหม่</Button>
              ) : request.status === "converted" ? (
                <p className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">ส่งซ่อมอยู่ — จัดการจากใบซ่อม ระบบจะปิดคำร้องให้เองเมื่อได้เครื่องคืน</p>
              ) : (
                /* ชุดสถานะต้องตรงกับ workflow ของ stream นั้น — หน้านี้ใช้ร่วมกันทั้งคำร้อง IT และ HIS/CRM
                   เดิมใช้ EDITABLE_STATUSES ของ IT กับทุกใบ ทำให้ (ก) คำร้อง HIS ที่อยู่สถานะ "รอทดสอบ"
                   แสดง dropdown ว่างเปล่า เพราะไม่มี <option> ที่ตรงกับค่าปัจจุบัน และ (ข) เสนอ "รออะไหล่"
                   ให้คำร้อง HIS/CRM ทั้งที่ server reject ทิ้งเสมอ (เจอตอนทดสอบ mockup จริง 2569-09-05) */
                <Select defaultValue={request.status} onChange={(e) => apply(() => updateRequestStatus(request.id, e.target.value as EditableStatus), "อัปเดตสถานะแล้ว")}>
                  {(isProgrammerStream(request.streamCode) ? PROGRAMMER_EDITABLE_STATUSES : EDITABLE_STATUSES)
                    .map((k) => <option key={k} value={k}>{statusLabel(k)}</option>)}
                </Select>
              )}
            </Field>
            {/* ประเมินร่วมสองแกน (docs/adr/0018) — ช่องนี้เป็น "โอกาสลาม" ซึ่งเป็นแกนของ IT เท่านั้น
                ส่วน "ผลกระทบ" เป็นคำให้การของผู้แจ้ง แก้ได้ที่ปุ่มด้านล่างและต้องกรอกเหตุผล */}
            <Field label="โอกาสลาม (IT ประเมิน)" hint="ถ้าไม่แตะตอนนี้จะลามต่อ / เลยเดดไลน์ / เสี่ยงข้อมูลเสียหายไหม">
              <Select
                defaultValue={request.urgency ?? ""}
                onChange={(e) => e.target.value && apply(() => setRequestUrgency(request.id, e.target.value as RequestPriority), "ประเมินแล้ว")}
              >
                {!request.urgency && <option value="">— ยังไม่ประเมิน —</option>}
                <option value="high">{URGENCY_META.high.label} — ลามต่อ/มีเดดไลน์/เสี่ยงข้อมูล</option>
                <option value="medium">{URGENCY_META.medium.label} — ไม่ลาม แต่ต้องทำเร็ว ๆ นี้</option>
                <option value="low">{URGENCY_META.low.label} — รอคิวได้</option>
              </Select>
            </Field>
            <Field label="ความสำคัญ (ระบบคำนวณ)">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Badge className={pm.className}>{prioLabel(request.priority)}</Badge>
                <span className="text-muted-foreground">
                  ← ผลกระทบ &quot;{IMPACT_META[(request.impact as PriorityLevel) ?? "medium"].label}&quot; (ผู้แจ้ง)
                  {" × "}
                  {request.urgency
                    ? `โอกาสลาม "${URGENCY_META[request.urgency as PriorityLevel].label}" (IT)`
                    : "โอกาสลาม: ยังไม่ประเมิน (ถือเป็นปานกลาง)"}
                </span>
                {request.urgencyAssessedByEmail && request.urgencyAssessedAt && (
                  <span className="text-xs text-muted-foreground">
                    · ประเมินโดย {staff.find((s) => s.email === request.urgencyAssessedByEmail)?.fullName ?? request.urgencyAssessedByEmail} เมื่อ {formatDateTime(request.urgencyAssessedAt)}
                  </span>
                )}
              </div>
            </Field>
            <Field label="ผลกระทบที่ผู้แจ้งกรอก" hint="แก้ได้ แต่เป็นการลบคำให้การของผู้แจ้ง จึงต้องระบุเหตุผล">
              {/* ความกว้างต้องเท่ากับ dropdown อื่นในการ์ดเดียวกัน (สถานะ/โอกาสลาม/มอบหมาย) — ของเดิม
                  บีบไว้ที่ 10rem แล้วแถวดูไม่ตรงกันชัดเจนตอนทดสอบจริง 2569-09-22 */}
              <Select value={impactDraft} onChange={(e) => setImpactDraft(e.target.value as PriorityLevel)}>
                <option value="high">{IMPACT_META.high.label}</option>
                <option value="medium">{IMPACT_META.medium.label}</option>
                <option value="low">{IMPACT_META.low.label}</option>
              </Select>
              {impactDraft !== request.impact && (
                <div className="mt-2 space-y-2">
                  <Input
                    value={impactReason}
                    onChange={(e) => setImpactReason(e.target.value)}
                    placeholder="เหตุผลที่แก้ (บังคับ)"
                  />
                  <Button
                    variant="secondary"
                    className="w-full"
                    onClick={() => apply(async () => {
                      const r = await setRequestImpact(request.id, impactDraft as RequestPriority, impactReason);
                      if (r.success) setImpactReason("");
                      return r;
                    }, "แก้ผลกระทบแล้ว")}
                  >
                    บันทึกการแก้ไข
                  </Button>
                </div>
              )}
              {impactDraft !== request.impact && (
                <p className="mt-1.5 text-xs text-muted-foreground">
                  แก้แล้วความสำคัญจะกลายเป็น &quot;{prioLabel(computePriority(impactDraft, (request.urgency as PriorityLevel) ?? null))}&quot;
                </p>
              )}
            </Field>
            <Field label="มอบหมายผู้รับผิดชอบ">
              <Select defaultValue={request.assignedToEmail ?? ""} onChange={(e) => apply(() => assignRequest(request.id, e.target.value || null), "มอบหมายแล้ว")}>
                <option value="">— ไม่ระบุ —</option>
                {staff.map((s) => s.email && (
                  <option key={s.email} value={s.email}>{s.fullName ?? s.email}{(s.team || s.level) ? ` · ${[s.team, s.level].filter(Boolean).join(" ")}` : ""}</option>
                ))}
              </Select>
            </Field>

            {/* ย้ายประเภทคำร้อง (โอนข้ามระบบ IT ↔ HIS ↔ CRM) — ผู้แจ้งเป็นคนเลือกประเภทเองตั้งแต่ฟอร์ม
                สาธารณะ แต่หลายเคสแยกไม่ออกจริง ๆ ว่าปัญหาเป็นของใคร (เช่น "เข้า HIS ไม่ได้" อาจเป็นเน็ต
                หลุด = งาน IT) ถ้าไม่มีทางโอน ทีมต้องบอกให้ผู้แจ้งไปเปิดใบใหม่ = เสียประวัติทั้งเส้น
                ซ่อนเมื่อแปลงเป็นใบซ่อมแล้ว เพราะใบซ่อมผูกกับงาน IT โดยตรง (server ก็ reject เช่นกัน) */}
            {/* กำหนดส่งคืนแบบประเมินเอง — เฉพาะ HIS/CRM (ดู docs/adr/0012) ผู้แจ้งเห็นค่านี้ที่หน้าติดตาม
                ตั้งใจไม่บังคับกรอก: บั๊กเล็กบางอันจบใน 10 นาที ไม่มีประโยชน์ต้องกดประเมินก่อนทุกครั้ง */}
            {isProgrammerStream(request.streamCode) && (
              <Field label="กำหนดส่งคืน (ประเมินเอง — ผู้แจ้งเห็นค่านี้)">
                <div className="flex items-center gap-2">
                  <DatePicker
                    value={request.committedDueDate ? request.committedDueDate.slice(0, 10) : ""}
                    onChange={(v) => apply(() => setRequestCommittedDueDate(request.id, v || null), v ? "บันทึกกำหนดส่งคืนแล้ว" : "ยกเลิกกำหนดส่งคืนแล้ว")}
                  />
                </div>
              </Field>
            )}

            {streamOptions && streamOptions.length > 1 && !request.convertedTicketId && (
              <Field label="ย้ายประเภทคำร้อง">
                <Select
                  value={request.streamCode}
                  onChange={(e) => {
                    const code = e.target.value;
                    if (code === request.streamCode) return;
                    const to = streamOptions.find((o) => o.code === code)?.name ?? code;
                    apply(() => transferRequestStream(request.id, code), `ย้ายไป ${to} แล้ว`);
                  }}
                >
                  {streamOptions.map((o) => <option key={o.code} value={o.code}>{o.name}</option>)}
                </Select>
                <p className="mt-1 text-2xs text-muted-foreground">
                  เลขที่ใบเดิมไม่เปลี่ยน (ผู้แจ้งใช้ติดตามอยู่) · ผู้รับผิดชอบและสถานะเฉพาะฝั่งจะถูกตั้งใหม่ให้
                </p>
              </Field>
            )}
          </Card>

          <Card className="order-2 space-y-3 p-5 lg:order-none">
            <CardTitle className="flex items-center gap-1.5 text-sm"><Timer className="h-3.5 w-3.5 text-primary" /> SLA</CardTitle>
            <div className="space-y-3.5 text-xs">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="shrink-0 text-muted-foreground">กำหนดตอบรับ</span>
                  {request.respondedAt ? (
                    <span className="truncate text-primary">ตอบรับแล้ว · {formatDateTime(request.respondedAt)}</span>
                  ) : (
                    <span className={cn("truncate", request.responseOverdue ? "font-semibold text-warm" : "text-foreground")}>{fmtDue(request.responseDueDate)}</span>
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
                  <span className={cn("truncate", request.overdue ? "font-semibold text-destructive" : "text-foreground")}>{fmtDue(request.dueDate)}</span>
                </div>
                {nowMs !== null && (
                  <SlaBar startIso={request.createdAt} dueIso={request.dueDate} nowMs={nowMs}
                    closed={!isOpenish(request.status)} label={`SLA แก้ไขเสร็จของคำร้อง ${request.requestNo}`} />
                )}
                {/* เวลาที่นาฬิกาหยุดเพราะรอของ — กำหนดข้างบนรวมค่านี้ไว้แล้ว บอกไว้ให้เห็นว่าทำไมกำหนด
                    ถึงเลื่อนออกไปจากที่คำนวณตรง ๆ จากเวลาแจ้ง (ไม่งั้นดูเหมือนตัวเลขเพี้ยน) */}
                {(request.pausedMinutes ?? 0) > 0 && (
                  <p className="text-2xs text-muted-foreground">
                    <PauseCircle className="mr-1 inline h-3 w-3 text-violet" aria-hidden />
                    หยุดนาฬิการอของ <span className="font-medium text-foreground">{fmtBusinessMinutes(request.pausedMinutes ?? 0)}</span>
                    {" "}(ไม่นับเข้า SLA)
                  </p>
                )}
              </div>

              {/* ป้ายบอกว่าใบนี้ตกในงวด KPI เดือนไหน + ผลตัดสินเบื้องต้นตามกฎ 3 กองของ M2
                  (ประมาณจาก closedAt/dueDate ตรงนี้ — ตัวเลขจริงที่รายงานคำนวณที่ compute.ts เท่านั้น) */}
              <div className="rounded-lg border border-border bg-muted/20 px-3 py-2">
                <p className="text-2xs text-muted-foreground">
                  นับใน KPI เดือน {KPI_MONTH_FMT.format(new Date(request.createdAt))}
                  {" · "}
                  {request.closedAt ? (
                    new Date(request.closedAt).getTime() <= new Date(request.dueDate).getTime()
                      ? <span className="font-medium text-primary">ปิดภายใน SLA</span>
                      : <span className="font-medium text-destructive">ปิดเกิน SLA</span>
                  ) : request.overdue ? (
                    <span className="font-medium text-destructive">เกิน SLA แล้ว (ยังไม่ปิด)</span>
                  ) : (
                    <span className="font-medium text-warm">รอผล — ยังไม่เลย SLA</span>
                  )}
                </p>
                {/* รวมใช้เวลาตั้งแต่แจ้งจนปิดจริง — คนละตัวเลขกับ "ปิดภายใน/เกิน SLA" ด้านบน (นั่นคือ
                    เทียบกับกำหนด ไม่ใช่ระยะเวลาจริง) */}
                {request.closedAt && (
                  <p className="mt-1 text-2xs text-muted-foreground">
                    รวมใช้เวลา <span className="font-medium text-foreground">{formatDurationTH(request.createdAt, request.closedAt)}</span>
                  </p>
                )}
              </div>
            </div>
          </Card>

          <Card className="order-9 space-y-3 p-5 lg:order-none">
            <CardTitle className="flex items-center gap-1.5 text-sm"><Radio className="h-3.5 w-3.5 text-destructive" /> เหตุขัดข้องระบบ</CardTitle>
            {existingIncidentId ? (
              <Link href="/incidents" className="block rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground hover:bg-foreground/[0.04]">
                ยกระดับเป็นเหตุขัดข้องระบบแล้ว (นับใน KPI M3) — ดู/แก้เวลาที่ /incidents
              </Link>
            ) : (
              <>
                <p className="text-2xs text-muted-foreground">
                  ถ้าใบนี้คือเน็ต/เซิร์ฟเวอร์/ระบบส่วนกลางล่ม (ไม่ใช่เครื่องคนเดียวเสีย) ยกระดับเป็นเหตุขัดข้องเพื่อนับใน KPI M3
                </p>
                <div className="flex items-center gap-2">
                  <Select value={escalateCategory} onChange={(e) => setEscalateCategory(e.target.value as IncidentCategory)} className="flex-1">
                    <option value="network">Network</option>
                    <option value="server">Server</option>
                    <option value="cloud">Cloud</option>
                  </Select>
                  <Button variant="outline" size="sm" loading={pending} onClick={onEscalate}>ยกระดับ</Button>
                </div>
              </>
            )}
          </Card>

          <Card className="order-8 space-y-2 p-5 lg:order-none">
            <CardTitle className="text-sm">บันทึกการแก้ไข / ตอบกลับ</CardTitle>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="สรุปวิธีแก้/ผลการดำเนินการ" />
            <Button variant="outline" size="sm" loading={pending} onClick={() => apply(() => setRequestResolution(request.id, note), "บันทึกแล้ว")}>บันทึก</Button>
          </Card>

        </div>
      </div>

      <ConfirmDialog
        open={confirmDel}
        onOpenChange={setConfirmDel}
        title={`ลบคำร้อง ${request.requestNo}?`}
        description={
          <>
            {request.convertedTicketId && (
              <p className="font-medium text-destructive">มีใบซ่อมผูกอยู่ — จะถูกลบไปพร้อมกัน</p>
            )}
            <p className={request.convertedTicketId ? "mt-2 text-xs" : "text-xs"}>คำร้องจะถูกย้ายไปถังขยะ กู้คืนได้ที่ ตั้งค่า → ถังขยะ</p>
          </>
        }
        confirmLabel="ลบคำร้อง"
        pending={pending}
        onConfirm={onDelete}
      />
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
