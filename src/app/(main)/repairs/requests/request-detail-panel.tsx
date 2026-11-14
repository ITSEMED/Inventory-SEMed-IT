"use client";

import { ImagePopupLink } from "@/components/ui/image-popup-link";
import { viewerImages } from "@/lib/image-viewer.pure";
import { useEffect, useState, useTransition, type CSSProperties, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/ui/link";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Ban, Check, CirclePause, Printer, QrCode, RotateCcw, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { usePrompt } from "@/components/ui/use-confirm";
import { isDeclinedRequest } from "@/lib/request-declined";
import { cn, formatDate, formatDateTime, TH_TIME_ZONE } from "@/lib/utils";
import {
  updateRequestStatus, setRequestUrgency, setRequestImpact, assignRequest, setRequestResolution,
  deleteRequest, reopenRequest, transferRequestStream, declineRequest,
  setRequestCommittedDueDate,
} from "@/lib/actions/repair-requests";
import { escalateRequestToIncident } from "@/lib/actions/incidents";
import { RepairComments, type RepairCommentItem } from "@/components/repairs/repair-comments";
import { useBusinessHours } from "@/components/business-hours-provider";
import { fmtBusinessMinutes } from "@/lib/business-minutes-format";
import { minutesPerDay } from "@/lib/business-hours";
import { formatTrackToken } from "@/lib/track-token";
import { IMPACT_META, URGENCY_META, computePriority, type PriorityLevel } from "@/lib/request-priority";
import {
  PROGRAMMER_COLUMNS, PROGRAMMER_EDITABLE_STATUSES, PROGRAMMER_WORKFLOW_STEPS,
  isProgrammerStream, programmerStepIndexOf, streamBoardHref,
} from "@/lib/programmer-workflow";
import type { RequestPriority, IncidentCategory } from "@prisma/client";
import {
  COLUMNS, EDITABLE_STATUSES, PRIORITY_META, REPAIR_STATUS, STATUS_META, WORKFLOW_STEPS,
  fmtDue, isOpenish, stepIndexOf, priorityOriginTitle, type EditableStatus, type Row, type Staff,
} from "./shared";
import { ConvertToTicketDialog } from "./convert-to-ticket-dialog";
import { useTicketLabels } from "./ticket-labels";
import { fmtRelDue, slaProgress } from "./list-logic";
import { quickActionsFor, stageVar, type QuickAction } from "./quick-actions";
import { RequestRatingQrDialog, Stars, type RequestRating } from "@/components/service-desk/request-rating-qr-dialog";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";

/** "รวมใช้เวลา" ตั้งแต่แจ้งถึงปิดคำร้อง — ละเอียดถึงชั่วโมง/นาทีเพราะคำร้องส่วนใหญ่ปิดวันเดียวกัน */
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

const KPI_MONTH_FMT = new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, month: "long", year: "numeric" });
const SHORT_DT = new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const ACTION_ICON: Record<QuickAction["kind"], ReactNode> = {
  take: <Check aria-hidden="true" />, status: <ArrowRight aria-hidden="true" />,
  ticket: <Wrench aria-hidden="true" />, decline: <Ban aria-hidden="true" />,
};

/**
 * หน้ารายละเอียดคำร้อง (ธีม nx) — ใช้ร่วมทั้งคำร้อง IT และ HIS/CRM (ขั้นของงาน/สถานะเลือกตาม stream)
 * ลำดับการอ่าน: อาการ → ใครแจ้ง ที่ไหน → อยู่ขั้นไหน + ทำอะไรต่อ → เวลาที่เหลือ → ที่เหลือเป็นแถวคู่สูงเท่ากัน
 * แบบที่อนุมัติ: docs/mockups/requests-board-nx-minimal.html
 */
export function RequestDetailPanel({ request, staff, vendorNames, comments, currentEmail, existingIncidentId, streamOptions, hadPause, rating = null, collectRating = false, onCommentsChanged }: {
  request: Row; staff: Staff[]; vendorNames: string[]; comments: RepairCommentItem[]; currentEmail: string | null;
  /** เคยถูกยกระดับเป็นเหตุขัดข้องระบบ (KPI M3) ไปแล้วหรือยัง — null = ยังไม่เคย */
  existingIncidentId?: number | null;
  /** ประเภทคำร้องที่เปิดใช้งานอยู่ — ใช้ทำเมนู "ย้ายประเภท" (ไม่ส่งมา = ซ่อน) */
  streamOptions?: { code: string; name: string }[];
  /** เคยเข้าขั้น "รออะไหล่" จริงไหม (มีช่วงหยุดนาฬิกา) — ใช้บอกบนรางว่าขั้นนั้นผ่านจริงหรือไม่ได้ใช้ */
  hadPause?: boolean;
  /** คะแนนที่ผู้แจ้งให้ (null = ยังไม่ให้) */
  rating?: (RequestRating & { ratedAt: string | null }) | null;
  /** ช่องรับงานนี้เปิดเก็บคะแนนไหม (RequestStream.collectRating) — ปิด = ไม่มี QR ให้คะแนน */
  collectRating?: boolean;
  onCommentsChanged?: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const { prompt, dialog: promptDialog } = usePrompt();
  const bh = useBusinessHours();
  const [note, setNote] = useState(request.resolutionNote ?? "");
  // ร่างค่า "ผลกระทบ" ที่กำลังจะแก้ — แยกจากค่าจริงเพราะต้องกรอกเหตุผลก่อนถึงจะบันทึกได้
  const [impactDraft, setImpactDraft] = useState<PriorityLevel>((request.impact as PriorityLevel) ?? "medium");
  const [impactReason, setImpactReason] = useState("");
  const [confirmDel, setConfirmDel] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [escalateCategory, setEscalateCategory] = useState<IncidentCategory>("network");
  const [descExpanded, setDescExpanded] = useState(false);
  const [convertOpen, setConvertOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const descIsLong = (request.description ?? "").length > 110 || (request.description ?? "").includes("\n");

  // นาฬิกาสำหรับ SLA — เริ่มที่ null แล้วเซ็ตหลัง mount (Date.now() ฝั่ง server กับ client ไม่ตรงกัน = hydration mismatch)
  const [nowMs, setNowMs] = useState<number | null>(null);
  useEffect(() => {
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const { priority: prioLabels, status: statusLabels } = useTicketLabels();
  const statusLabel = (k: string) => statusLabels[k] ?? STATUS_META[k]?.label ?? k;
  const prioLabel = (k: string) => prioLabels[k] ?? PRIORITY_META[k]?.short ?? k;
  const attachments = request.attachments.filter(Boolean) as string[];
  const extras = request.extraData ? Object.entries(request.extraData) : [];

  // ขั้นของงานต้องตรงกับ workflow ของ stream นั้น (IT กับ HIS/CRM คนละชุด — ดู lib/programmer-workflow.ts)
  const programmer = isProgrammerStream(request.streamCode);
  const steps = programmer ? PROGRAMMER_WORKFLOW_STEPS : WORKFLOW_STEPS;
  const current = programmer ? programmerStepIndexOf(request.status) : stepIndexOf(request.status);
  const closed = request.status === "closed";
  const accent = (programmer ? PROGRAMMER_COLUMNS : COLUMNS).find((c) => c.key === request.status)?.accent ?? "amber";
  const tone = stageVar(accent);
  // เวลาที่ระบบเก็บจริงมีแค่ 3 จุด — ขั้นที่ไม่มีเวลาห้ามเดา
  const timeOf = (key: string) => (key === "new" ? request.createdAt : key === "reviewing" ? request.respondedAt : key === "closed" ? request.closedAt : null);
  const declined = isDeclinedRequest(request);
  const reporterFirstName = request.reporterName.split(" ")[0] || request.reporterName;
  // หลักฐานว่าใบนี้เคยอยู่ขั้นนั้นจริง — เดิมทุกขั้นที่อยู่ก่อนขั้นปัจจุบันขึ้น "ผ่านแล้ว" หมด ใบที่ปิดตรงจากขั้นตรวจสอบจึงดูเหมือน
  // เคยรออะไหล่และส่งซ่อม · null = ระบบไม่ได้เก็บไว้ (ขั้นรอทดสอบของ HIS/CRM) แสดงเป็น "—" ไม่เดา
  const evidenceOf = (key: string): boolean | null =>
    key === "waiting_parts" ? !!hadPause : key === "converted" ? !!request.convertedTicket : key === "testing" ? null : true;

  function apply(fn: () => Promise<{ success: boolean; error?: string }>, ok?: string) {
    start(async () => { const r = await fn(); if (r.success) { if (ok) toast.success(ok); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด"); });
  }
  function onDelete() {
    start(async () => {
      const r = await deleteRequest(request.id);
      if (r.success) { toast.success("ลบแล้ว"); router.push(streamBoardHref(request.streamCode)); }
      else toast.error(r.error ?? "ผิดพลาด");
    });
  }
  function onEscalate() {
    apply(() => escalateRequestToIncident({ requestId: request.id, category: escalateCategory }), "ยกระดับเป็นเหตุขัดข้องระบบแล้ว — แก้เวลา/สาเหตุต่อได้ที่ /incidents");
  }
  async function copyTrackLink() {
    if (!request.trackToken) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/track/${request.trackToken}`);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 1500);
    } catch { /* ignore */ }
  }
  async function onDecline() {
    const reason = await prompt({
      title: `ไม่รับดำเนินการ ${request.requestNo}`,
      label: "เหตุผลที่ไม่รับ",
      description: "ปิดคำร้องนี้ และผู้แจ้งจะเห็นเหตุผลในหน้าติดตาม (เปิดเคสใหม่ภายหลังได้)",
      placeholder: "เช่น ซ้ำกับคำร้องอื่น / ไม่ใช่ปัญหาของระบบ / นอกขอบเขตงาน IT",
      confirmLabel: "ไม่รับและปิดคำร้อง",
    });
    if (reason == null) return;
    apply(() => declineRequest(request.id, reason), `ปิดคำร้อง ${request.requestNo} (ไม่รับดำเนินการ)`);
  }
  // QR ให้คะแนน: เฉพาะช่องที่เปิดเก็บคะแนน มีลิงก์ติดตาม และไม่ใช่ใบที่ไม่รับดำเนินการ (API ปฏิเสธใบพวกนั้นอยู่แล้ว)
  const canRate = collectRating && !!request.trackToken && !declined;
  function runAction(a: QuickAction) {
    if (a.kind === "ticket") { setConvertOpen(true); return; }
    if (a.status === "closed") {
      // ปิดงานสำเร็จ → เปิด QR ให้ผู้แจ้งสแกนทันที (ผู้แจ้งมักยืนอยู่ตรงนั้นตอนแก้เสร็จ)
      start(async () => {
        const r = await updateRequestStatus(request.id, "closed");
        if (!r.success) { toast.error(r.error ?? "ผิดพลาด"); return; }
        toast.success("ปิดงานแล้ว");
        router.refresh();
        if (canRate) setQrOpen(true);
      });
      return;
    }
    if (a.kind === "decline") { void onDecline(); return; }
    if (a.kind === "take") {
      // มอบหมายก่อนเสมอ: ถ้ามอบหมายไม่ผ่านจะไม่เปลี่ยนสถานะ
      apply(async () => {
        if (currentEmail) { const r = await assignRequest(request.id, currentEmail); if (!r.success) return r; }
        return updateRequestStatus(request.id, "reviewing");
      }, "รับเรื่องแล้ว");
      return;
    }
    apply(() => updateRequestStatus(request.id, a.status as EditableStatus), "อัปเดตสถานะแล้ว");
  }

  // ปุ่ม "ทำอะไรต่อ" — เปิดใบซ่อมมีความหมายเฉพาะอุปกรณ์ IT (server ปฏิเสธ stream อื่นอยู่แล้ว)
  const actions = quickActionsFor(programmer ? "programmer" : "it", request.status)
    .filter((a) => a.kind !== "ticket" || request.streamCode === "it_support");

  // เวลาที่เหลือ (ตัวเลขพระเอกของการ์ด SLA)
  const openish = isOpenish(request.status);
  const due = nowMs !== null && openish ? fmtRelDue(request.dueDate, nowMs, false, bh) : null;
  const pct = nowMs !== null && openish ? slaProgress(request.createdAt, request.dueDate, nowMs, bh) : 1;
  const slaTone = !openish ? "var(--nx-soft)" : due?.overdue ? "var(--nx-crit)" : pct >= 0.75 ? "var(--nx-warn)" : "var(--nx-ok)";
  const slaBig = closed ? "ปิดงานแล้ว" : !openish ? "นาฬิกาหยุด" : due ? due.text.replace(/^เหลือ /, "") : "…";

  return (
    <div className="nxr">
      <div className="nxr-wrap nx-enter nxr-detail">
        <div className="nxr-dhead">
          {/* กลับไปกระดานของ stream นั้น ไม่ใช่บอร์ด IT เสมอ (ดู streamBoardHref) */}
          <Link href={streamBoardHref(request.streamCode)} className="nxr-link"><ArrowLeft aria-hidden="true" />กลับกระดาน</Link>
          <span className="no" translate="no">{request.requestNo}</span>
          <Link href={`/repairs/requests/${request.id}/print`} className="nxr-link" aria-label="พิมพ์ใบรับแจ้ง">
            <Printer aria-hidden="true" /><span>พิมพ์ใบรับแจ้ง</span>
          </Link>
        </div>

        {/* อาการเป็นพาดหัว — คนเปิดหน้านี้อยากรู้ก่อนว่า "เรื่องอะไร" ไม่ใช่ "เลขอะไร" */}
        <div className="nxr-title">
          <small>อาการที่แจ้ง</small>
          <h1 className={cn(!descExpanded && descIsLong && "clamp")}>{request.description || "ไม่ได้ระบุอาการ"}</h1>
          {descIsLong && (
            <button type="button" className="more" onClick={() => setDescExpanded((v) => !v)} aria-expanded={descExpanded}>
              {descExpanded ? "ย่อข้อความ" : "แสดงข้อความทั้งหมด"}
            </button>
          )}
          <div>
            <span className="nxr-st" style={{ "--c": tone } as CSSProperties}><span className="nxr-dot" aria-hidden="true" />{statusLabel(request.status)}</span>
            <span className={cn("nxr-pr", request.priority)} title={priorityOriginTitle(request)}>ความสำคัญ {prioLabel(request.priority)}</span>
            {declined && <span className="nxr-tag sig" style={{ "--c": "var(--nx-crit)" } as CSSProperties}>ไม่รับดำเนินการ</span>}
            {request.streamCode !== "it_support" && <span className="nxr-tag strong">{request.streamName}</span>}
            {request.problemTypes.map((pt) => <span key={pt} className="nxr-tag">{pt}</span>)}
            {request.overdue && <span className="nxr-tag sig" style={{ "--c": "var(--nx-crit)" } as CSSProperties}>เกินกำหนดแก้ไข</span>}
            {request.responseOverdue && <span className="nxr-tag sig" style={{ "--c": "var(--nx-warn)" } as CSSProperties}>เกินกำหนดตอบรับ</span>}
            {/* สัญญาณจากผู้แจ้งบนหน้าติดตามสาธารณะ — ไม่เปลี่ยนสถานะเอง (docs/adr/0011) คนที่เปิดใบคือคนที่ต้องกดปิดจริง */}
            {request.reporterConfirmedAt && (
              <span className="nxr-tag sig" style={{ "--c": "var(--nx-ok)" } as CSSProperties}>ผู้แจ้งยืนยันว่าใช้งานได้แล้ว · {formatDateTime(request.reporterConfirmedAt)}</span>
            )}
          </div>
        </div>

        {/* ใครแจ้ง อยู่ที่ไหน ตั้งแต่เมื่อไร — เห็นก่อนลงมือ */}
        <dl className="nxr-info">
          <div><dt>ผู้แจ้ง</dt><dd>{request.reporterName}</dd></div>
          {request.reporterPhone && <div><dt>เบอร์ติดต่อ</dt><dd>{request.reporterPhone}</dd></div>}
          <div><dt>แผนก</dt><dd>{request.departmentName ?? "ไม่ระบุแผนก"}</dd></div>
          {/* HIS/CRM ไม่มีฟิลด์สถานที่ในฟอร์ม — ไม่ขึ้น "ไม่ระบุ" ให้เข้าใจผิดว่าผู้แจ้งลืมกรอก */}
          {(request.location || !programmer) && <div><dt>สถานที่</dt><dd>{request.location || "ไม่ระบุสถานที่"}</dd></div>}
          <div><dt>แจ้งเมื่อ</dt><dd>{formatDateTime(request.createdAt)}</dd></div>
          {request.incidentDate && <div><dt>เริ่มมีปัญหา</dt><dd>{formatDate(request.incidentDate)}</dd></div>}
          {extras.map(([k, v]) => (
            <div key={k}><dt>{v.label}</dt><dd>{Array.isArray(v.value) ? v.value.join(", ") : String(v.value ?? "-")}</dd></div>
          ))}
          {request.trackToken && (
            <div>
              <dt>รหัสติดตามของผู้แจ้ง</dt>
              <dd className="code">
                <span translate="no">{formatTrackToken(request.trackToken)}</span>
                <button type="button" onClick={copyTrackLink}>{linkCopied ? "คัดลอกแล้ว" : "คัดลอกลิงก์"}</button>
              </dd>
            </div>
          )}
        </dl>

        {attachments.length > 0 && (
          <div className="nxr-shots" aria-label="รูปแนบ">
            {attachments.map((url, i) => (
              <ImagePopupLink key={i} href={url} images={viewerImages(attachments)} title="ดูรูปเต็ม">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt={`รูปแนบ ${i + 1}`} />
              </ImagePopupLink>
            ))}
          </div>
        )}

        {/* ── ประเมินความสำคัญ — อยู่บนสุด: IT ต้องตรวจก่อนลงมือว่าระดับที่ผู้แจ้งให้มาตรงจริงไหม (docs/adr/0018)
            "ผลกระทบ" = คำให้การของผู้แจ้ง · "โอกาสลาม" = แกนของ IT · ความสำคัญ = ระบบคำนวณจากสองแกน และใช้กำหนดเวลา SLA ── */}
        <section className={cn("nx-card nxr-assess", !request.urgency && "todo")}>
          <div className="hd">
            <h2>ประเมินความสำคัญ</h2>
            <p>
              {request.urgency
                ? "IT ประเมินแล้ว แก้ได้ถ้าสถานการณ์เปลี่ยน"
                : "IT ยังไม่ได้ประเมิน ตรวจว่าระดับที่ผู้แจ้งให้มาตรงกับของจริงไหม แล้วเลือกโอกาสลาม"}
            </p>
          </div>
          <div className="row">
            <Field label="ผลกระทบ (ผู้แจ้งกรอก)" hint="แก้ได้ แต่ต้องระบุเหตุผล">
              <Select value={impactDraft} onChange={(e) => setImpactDraft(e.target.value as PriorityLevel)}>
                <option value="high">{IMPACT_META.high.label}</option>
                <option value="medium">{IMPACT_META.medium.label}</option>
                <option value="low">{IMPACT_META.low.label}</option>
              </Select>
            </Field>
            <span className="op" aria-hidden="true">×</span>
            <Field label="โอกาสลาม (IT ประเมิน)" hint="ถ้าไม่แตะตอนนี้จะลามต่อ เลยเดดไลน์ หรือเสี่ยงข้อมูลเสียหายไหม">
              <Select
                key={request.urgency ?? ""}
                defaultValue={request.urgency ?? ""}
                onChange={(e) => e.target.value && apply(() => setRequestUrgency(request.id, e.target.value as RequestPriority), "ประเมินแล้ว")}
              >
                {!request.urgency && <option value="">ยังไม่ประเมิน</option>}
                <option value="high">{URGENCY_META.high.label} · ลามต่อ มีเดดไลน์ หรือเสี่ยงข้อมูล</option>
                <option value="medium">{URGENCY_META.medium.label} · ไม่ลาม แต่ต้องทำเร็ว ๆ นี้</option>
                <option value="low">{URGENCY_META.low.label} · รอคิวได้</option>
              </Select>
            </Field>
            <span className="op" aria-hidden="true">=</span>
            <div className="res">
              <span>ความสำคัญ</span>
              <b className={request.priority}>{prioLabel(request.priority)}</b>
              <small>ใช้กำหนดเวลา SLA</small>
            </div>
          </div>
          {impactDraft !== request.impact && (
            <div className="nxr-reason">
              <Field label="เหตุผลที่แก้ผลกระทบ" required hint={`แก้แล้วความสำคัญจะกลายเป็น "${prioLabel(computePriority(impactDraft, (request.urgency as PriorityLevel) ?? null))}"`}>
                <Input value={impactReason} onChange={(e) => setImpactReason(e.target.value)} />
              </Field>
              <Button variant="secondary" loading={pending}
                onClick={() => apply(async () => {
                  const r = await setRequestImpact(request.id, impactDraft as RequestPriority, impactReason);
                  if (r.success) setImpactReason("");
                  return r;
                }, "แก้ผลกระทบแล้ว")}>
                บันทึกการแก้ไข
              </Button>
            </div>
          )}
          {request.urgencyAssessedByEmail && request.urgencyAssessedAt && (
            <p className="nx-note">
              ประเมินโดย {staff.find((x) => x.email === request.urgencyAssessedByEmail)?.fullName ?? request.urgencyAssessedByEmail} เมื่อ {formatDateTime(request.urgencyAssessedAt)}
            </p>
          )}
        </section>

        <div className="nxr-dt">
          {/* ── ขั้นของงาน + ทำอะไรต่อ ── */}
          <section className="nx-card stage">
            <h2>ขั้นของงาน</h2>
            {/* รางแสง (แนว A ที่ผู้ใช้เลือก — docs/mockups/request-steps-nx-variants.html): เส้นเดียว แสงวิ่งจากขั้นแรกมาหยุดที่ขั้นปัจจุบัน
                ขั้นที่ผ่านแล้วเป็นสีกลาง มีสีเฉพาะขั้นปัจจุบัน (สีเดียวกับป้ายสถานะและหัวช่องบนกระดาน) */}
            <div className={cn("nxr-rail", closed && "done")}
              style={{ "--c": declined ? "var(--nx-muted)" : tone, "--n": steps.length, "--f": `${(Math.min(current, steps.length - 1) / (steps.length - 1)) * 100}%` } as CSSProperties}>
              <div className="track" aria-hidden="true"><span className="fill" /></div>
              <ol>
                {steps.map((s, i) => {
                  const at = timeOf(s.key);
                  const ev = i < current ? evidenceOf(s.key) : true;
                  const state = i < current ? (ev === true ? "ok" : "skip") : i === current ? "now" : "";
                  return (
                    <li key={s.key} className={state} aria-current={i === current ? "step" : undefined}>
                      <i aria-hidden="true" />
                      <div className="lab">
                        <b>{s.key === "closed" && declined ? "ไม่รับดำเนินการ" : statusLabel(s.key) === STATUS_META[s.key]?.label ? s.label : statusLabel(s.key)}</b>
                        <span>
                          {at ? SHORT_DT.format(new Date(at))
                            : state === "ok" ? "ผ่านแล้ว"
                            : state === "skip" ? (ev === false ? "ไม่ได้ใช้ขั้นนี้" : "—")
                            : state === "now" ? (closed ? "เสร็จแล้ว" : "ตอนนี้อยู่ขั้นนี้")
                            : "ยังไม่ถึง"}
                        </span>
                        {s.key === "converted" && request.convertedTicket && <span translate="no">{request.convertedTicket.ticketNo}</span>}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>

            <div className={cn("nxr-acts", ((request.status === "converted" && request.convertedTicket) || closed) && "one")}>
              {request.status === "converted" && request.convertedTicket ? (
                <>
                  <p>ส่งซ่อมอยู่ จัดการต่อที่ใบซ่อม ระบบจะปิดคำร้องให้เองเมื่อได้เครื่องคืน</p>
                  <Link href={`/repairs/${request.convertedTicket.ticketNo}`} className="nxr-do pri">
                    <span className="ic"><Wrench aria-hidden="true" /></span>
                    <span><b>ไปที่ใบซ่อม {request.convertedTicket.ticketNo}</b><span className="d">สถานะ {REPAIR_STATUS[request.convertedTicket.status] ?? request.convertedTicket.status}</span></span>
                    <span className="go" aria-hidden="true" />
                  </Link>
                </>
              ) : closed ? (
                <>
                  {canRate && !rating ? (
                    <p className="nxrq-wait"><i aria-hidden="true" />งานนี้ปิดแล้ว · คุณ{reporterFirstName}ยังไม่ได้ให้คะแนน</p>
                  ) : <p>งานนี้ปิดแล้ว</p>}
                  {rating && (
                    <div className="nxrq-rate">
                      <Stars value={rating.value} />
                      <b>คะแนนจากผู้แจ้ง {rating.value}/5{rating.ratedAt && <small>{SHORT_DT.format(new Date(rating.ratedAt))}</small>}</b>
                      {rating.comment && <q>{rating.comment}</q>}
                    </div>
                  )}
                  {canRate && !rating && (
                    <button type="button" className="nxr-do pri" onClick={() => setQrOpen(true)}>
                      <span className="ic"><QrCode aria-hidden="true" /></span>
                      <span><b>แสดง QR ให้ผู้แจ้งให้คะแนน</b><span className="d">ยื่นจอให้สแกนด้วยมือถือ ให้ 1–5 ดาว ใช้ไม่ถึงนาที</span></span>
                      <span className="go" aria-hidden="true" />
                    </button>
                  )}
                  <button type="button" className="nxr-do" disabled={pending} onClick={() => apply(() => reopenRequest(request.id), "เปิดเคสใหม่แล้ว")}>
                    <span className="ic"><RotateCcw aria-hidden="true" /></span>
                    <span><b>เปิดเคสนี้ใหม่</b><span className="d">กลับไปขั้นกำลังตรวจสอบ นาฬิกา SLA เดินต่อ</span></span>
                    <span className="go" aria-hidden="true" />
                  </button>
                </>
              ) : (
                <>
                  <p><b>ขั้นถัดไป</b> กดปุ่มที่ตรงกับสิ่งที่เกิดขึ้นจริง ระบบจะย้ายขั้นของงานให้</p>
                  {actions.map((a, i) => (
                    <button key={a.key} type="button" className={cn("nxr-do", i === 0 && "pri")} disabled={pending} onClick={() => runAction(a)}>
                      <span className="ic">{a.status === "waiting_parts" ? <CirclePause aria-hidden="true" /> : a.status === "closed" ? <Check aria-hidden="true" /> : ACTION_ICON[a.kind]}</span>
                      <span><b>{a.full}</b><span className="d">{a.desc}</span></span>
                      <span className="go" aria-hidden="true" />
                    </button>
                  ))}
                </>
              )}
            </div>
            {canRate && request.trackToken && (
              <RequestRatingQrDialog open={qrOpen} onOpenChange={setQrOpen} requestNo={request.requestNo} trackToken={request.trackToken}
                reporterFirstName={reporterFirstName} rating={rating} />
            )}
            {request.streamCode === "it_support" && !request.convertedTicket && (
              <ConvertToTicketDialog request={{ id: request.id, reporterName: request.reporterName }} vendorNames={vendorNames} open={convertOpen} onOpenChange={setConvertOpen} />
            )}
          </section>

          <div className="nxr-side">
            {/* ── เวลาที่เหลือ ── */}
            <section className="nx-card">
              <h2>เวลาที่เหลือ (SLA แก้ไขเสร็จ)</h2>
              <div className={cn("nxr-slabig", !openish && "quiet")} style={{ "--c": slaTone } as CSSProperties}>{slaBig}</div>
              {openish && (
                <div className="nxr-sla" style={{ "--p": `${pct * 100}%`, "--c": slaTone } as CSSProperties}>
                  <span role="progressbar" aria-label={`SLA แก้ไขเสร็จของคำร้อง ${request.requestNo}`} aria-valuemin={0} aria-valuemax={100}
                    aria-valuenow={Math.round(pct * 100)} aria-valuetext={due?.text ?? ""}><i /></span>
                </div>
              )}
              <dl className="nxr-kv">
                <div><dt>กำหนดแก้ไขเสร็จ</dt><dd className={request.overdue ? "crit" : undefined}>{fmtDue(request.dueDate)}</dd></div>
                <div>
                  <dt>ตอบรับ</dt>
                  {request.respondedAt
                    ? <dd className="ok">ตอบรับแล้ว {SHORT_DT.format(new Date(request.respondedAt))}</dd>
                    : <dd className={request.responseOverdue ? "warn" : undefined}>กำหนด {fmtDue(request.responseDueDate)}</dd>}
                </div>
                {/* เวลาที่นาฬิกาหยุดเพราะรอของ — กำหนดข้างบนรวมค่านี้ไว้แล้ว บอกไว้ให้เห็นว่าทำไมกำหนดถึงเลื่อนออกไป */}
                {(request.pausedMinutes ?? 0) > 0 && (
                  <div><dt>หยุดนาฬิการอของ</dt><dd>{fmtBusinessMinutes(request.pausedMinutes ?? 0, minutesPerDay(bh))}</dd></div>
                )}
                {/* งวด KPI ของใบนี้ + ผลเบื้องต้นตามกฎ 3 กองของ M2 (ตัวเลขจริงคำนวณที่ lib/kpi/compute.ts เท่านั้น) */}
                <div>
                  <dt>KPI เดือน {KPI_MONTH_FMT.format(new Date(request.createdAt))}</dt>
                  {request.closedAt ? (
                    new Date(request.closedAt).getTime() <= new Date(request.dueDate).getTime()
                      ? <dd className="ok">ปิดภายใน SLA</dd>
                      : <dd className="crit">ปิดเกิน SLA</dd>
                  ) : request.overdue ? <dd className="crit">เกิน SLA แล้ว (ยังไม่ปิด)</dd> : <dd className="warn">รอผล ยังไม่เลย SLA</dd>}
                </div>
                {request.closedAt && <div><dt>รวมใช้เวลา</dt><dd>{formatDurationTH(request.createdAt, request.closedAt)}</dd></div>}
              </dl>
              {due?.outsideHours && <p className="nx-note">ตอนนี้นอกเวลาทำการ นาฬิกา SLA ไม่เดิน</p>}
            </section>

            {/* ── สถานะและผู้รับผิดชอบ ── */}
            <section className="nx-card">
              <h2>สถานะและผู้รับผิดชอบ</h2>
              {/* key = ค่าจาก server — ปุ่ม "ขั้นถัดไป" เปลี่ยนสถานะ/ผู้รับผิดชอบโดยไม่ผ่านช่องนี้ ถ้าไม่ remount ช่องจะค้างค่าเก่า (defaultValue อ่านครั้งเดียว) */}
              <div className="nxr-f2">
                <Field label="สถานะ">
                  {closed || request.status === "converted" ? (
                    <p className="nxr-ro">{statusLabel(request.status)}</p>
                  ) : (
                    <Select key={request.status} defaultValue={request.status} onChange={(e) => apply(() => updateRequestStatus(request.id, e.target.value as EditableStatus), "อัปเดตสถานะแล้ว")}>
                      {(programmer ? PROGRAMMER_EDITABLE_STATUSES : EDITABLE_STATUSES).map((k) => <option key={k} value={k}>{statusLabel(k)}</option>)}
                    </Select>
                  )}
                </Field>
                <Field label="ผู้รับผิดชอบ">
                  <Select key={request.assignedToEmail ?? ""} defaultValue={request.assignedToEmail ?? ""} onChange={(e) => apply(() => assignRequest(request.id, e.target.value || null), "มอบหมายแล้ว")}>
                    <option value="">ยังไม่มอบหมาย</option>
                    {staff.map((s) => s.email && (
                      <option key={s.email} value={s.email}>{s.fullName ?? s.email}{(s.team || s.level) ? ` · ${[s.team, s.level].filter(Boolean).join(" ")}` : ""}</option>
                    ))}
                  </Select>
                </Field>
              </div>
              {/* กำหนดส่งคืนแบบประเมินเอง — เฉพาะ HIS/CRM (docs/adr/0012) ผู้แจ้งเห็นค่านี้ที่หน้าติดตาม ไม่บังคับกรอก */}
              {programmer && (
                <Field label="กำหนดส่งคืน (ประเมินเอง ผู้แจ้งเห็นค่านี้)">
                  <DatePicker
                    value={request.committedDueDate ? request.committedDueDate.slice(0, 10) : ""}
                    onChange={(v) => apply(() => setRequestCommittedDueDate(request.id, v || null), v ? "บันทึกกำหนดส่งคืนแล้ว" : "ยกเลิกกำหนดส่งคืนแล้ว")}
                  />
                </Field>
              )}
            </section>
          </div>

          {/* ── ความคิดเห็น | สรุปวิธีแก้ ── */}
          <section className="nx-card">
            <h2>ความคิดเห็น</h2>
            <p className="nx-note">โน้ตคุยกันในทีม ผู้แจ้งไม่เห็น ถ้าต้องการตอบผู้แจ้งให้ติ๊กช่องตอบผู้แจ้งก่อนส่ง</p>
            <RepairComments target={{ repairRequestId: request.id }} comments={comments} currentEmail={currentEmail} onChanged={onCommentsChanged} />
          </section>

          <section className="nx-card fill">
            <h2>สรุปวิธีแก้</h2>
            <Field label="แก้อย่างไร ผลเป็นอย่างไร" hint="เขียนตอนปิดงาน เก็บเป็นประวัติไว้ดูเมื่อเจอปัญหาเดิมอีก (คนละช่องกับความคิดเห็น)">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={4} />
            </Field>
            <div className="nxr-send">
              <span />
              <Button variant="outline" loading={pending} onClick={() => apply(() => setRequestResolution(request.id, note), "บันทึกแล้ว")}>บันทึก</Button>
            </div>
          </section>

        </div>

        {/* ── การจัดการอื่น — ของที่ใช้นาน ๆ ครั้ง พับไว้ท้ายหน้า ── */}
        <details className="nx-card nxr-other">
          <summary><b>การจัดการอื่น</b><span>ย้ายประเภทคำร้อง · ยกระดับเป็นเหตุขัดข้องระบบ · ลบคำร้อง</span></summary>
          {/* แถวละเรื่อง: ชื่อ + คำอธิบายทางซ้าย ตัวควบคุมชิดขวา — โครงเดียวกันทุกแถวให้เสมอกัน */}
          <div className="in">
            {/* ย้ายประเภทคำร้อง (IT ↔ HIS ↔ CRM) — ผู้แจ้งเลือกประเภทเองตั้งแต่ฟอร์ม หลายเคสแยกไม่ออกว่าเป็นงานของใคร
                ซ่อนเมื่อแปลงเป็นใบซ่อมแล้ว (ใบซ่อมผูกกับงาน IT — server ก็ปฏิเสธ) */}
            {streamOptions && streamOptions.length > 1 && !request.convertedTicketId && (
              <div className="nxr-set">
                <div><b>ย้ายประเภทคำร้อง</b><span>เลขที่ใบเดิมไม่เปลี่ยน ผู้รับผิดชอบและสถานะจะถูกตั้งใหม่</span></div>
                <div className="ctl">
                  <Select
                    aria-label="ย้ายประเภทคำร้อง"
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
                </div>
              </div>
            )}
            <div className="nxr-set">
              <div>
                <b>ยกระดับเป็นเหตุขัดข้องระบบ</b>
                <span>ใช้เมื่อเป็นเน็ต เซิร์ฟเวอร์ หรือระบบส่วนกลางล่ม ไม่ใช่เครื่องคนเดียวเสีย (นับใน KPI M3)</span>
              </div>
              <div className="ctl">
                {existingIncidentId ? (
                  <Link href={`/incidents/${existingIncidentId}`} className="nxr-btn">ยกระดับแล้ว ดูเหตุขัดข้อง</Link>
                ) : (
                  <>
                    <Select aria-label="หมวดของเหตุขัดข้อง" value={escalateCategory} onChange={(e) => setEscalateCategory(e.target.value as IncidentCategory)}>
                      <option value="network">Network</option>
                      <option value="server">Server</option>
                      <option value="cloud">Cloud</option>
                    </Select>
                    <Button variant="outline" loading={pending} onClick={onEscalate}>ยกระดับ</Button>
                  </>
                )}
              </div>
            </div>
            <div className="nxr-set">
              <div><b>ลบคำร้อง</b><span>ย้ายไปถังขยะ กู้คืนได้ที่ ตั้งค่า → ถังขยะ</span></div>
              <div className="ctl">
                <Button variant="outline" className="nxr-danger" disabled={pending} onClick={() => setConfirmDel(true)}>ลบคำร้องนี้</Button>
              </div>
            </div>
          </div>
        </details>
      </div>

      {promptDialog}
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
