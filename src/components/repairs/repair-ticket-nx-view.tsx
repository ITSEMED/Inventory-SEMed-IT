"use client";

import { ImagePopupLink } from "@/components/ui/image-popup-link";
import { viewerImages } from "@/lib/image-viewer.pure";
import { useEffect, useId, useRef, useState, useSyncExternalStore, useTransition, type CSSProperties, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, CalendarDays, Check, CirclePause, CirclePlay, Copy, PackageCheck, Paperclip, Pencil, Phone, Printer, ShieldCheck, XCircle, MapPin } from "lucide-react";
import type { ClaimOutcome, RepairType } from "@prisma/client";
import { cn } from "@/lib/utils";
import { nxFontVars } from "@/styles/nx-fonts";
import { approveRepair, addRepairComment, cancelRepair, deleteRepairComment, revokeRepairApproval, updateRepair } from "@/lib/actions/repairs";
import { uploadRepairAttachment, removeRepairAttachment } from "@/lib/actions/media";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { useConfirm } from "@/components/ui/use-confirm";
import { RepairActions, type RepairActionsApi } from "@/components/repairs/repair-actions";
import { RepairEditDialog, type RepairEditInit } from "@/components/repairs/repair-edit-dialog";
import { RepairPartsCard, type IssuedPart } from "@/components/repairs/repair-parts-card";
import { PrintComponentLabelButton } from "@/components/repairs/print-component-label-button";
import type { RailStep, RepairHero } from "@/lib/repair-ticket-view";
import { ImageLightbox } from "@/components/ui/image-lightbox";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "./nx-repair-ticket.css";

export type TicketFact = { k: string; v: string; sub?: string | null; copy?: boolean; dim?: boolean };
export type TicketComment = { id: number; body: string; who: string; at: string; internal: boolean; mine: boolean };
export type TicketFile = { id: number; name: string; url: string | null; isImage: boolean };
export type TicketLog = { key: string; at: string; text: string; sub: string | null };
export type TicketHistory = { id: number; ticketNo: string; symptom: string; sub: string; costText: string; cost: number; cur: boolean };

export type RepairTicketViewData = {
  id: number;
  ticketNo: string;
  status: "open" | "in_progress" | "waiting_parts" | "returned" | "cancelled";
  statusLabel: string;
  typeLabel: string;
  type: RepairType;
  /** สีของสถานะ/ราง — muted = ไม่มีสี (รอส่ง/ยกเลิก) */
  tone: "info" | "warn" | "ok" | "muted";
  symptom: string | null;
  asset: { dbId: number; assetId: string; name: string; serialNo: string | null; categoryCode: string; /** วางบนผังอาคารแล้ว (มีลิงก์ "ดูตำแหน่งบนผัง") */ onMap?: boolean };
  /** บรรทัดรองใต้ชื่อเครื่อง: ผู้ใช้/แผนก · อยู่ที่ร้านไหน */
  whereLine: string;
  phone: { number: string; name: string | null } | null;
  outcomeLabel: string | null;
  hero: RepairHero;
  rail: { steps: RailStep[]; current: number };
  needsApproval: boolean;
  /** ใบนี้ค่าเกินวงเงิน (จะอนุมัติแล้วหรือยังก็ตาม) */
  overThreshold: boolean;
  thresholdText: string;
  amountText: string | null;
  approved: { by: string | null; at: string } | null;
  canApprove: boolean;
  canEdit: boolean;
  cost: { rows: { k: string; v: string; dim?: boolean }[]; delta: { text: string; tone: "crit" | "ok" } | null };
  facts: TicketFact[];
  request: { id: number; requestNo: string; who: string; trackPath: string | null } | null;
  parts: IssuedPart[];
  partsTotalText: string | null;
  comments: TicketComment[];
  files: TicketFile[];
  log: TicketLog[];
  /** ใบซ่อมของเครื่องเดียวกัน (รวมใบนี้) — ว่าง = ไม่เคยมีใบอื่น */
  history: TicketHistory[];
  result: { text: string | null; by: string | null; at: string | null; signatureUrl: string | null; wipe: string | null } | null;
  /** ผลที่จะเกิดเมื่อยกเลิกใบ — สร้างจากสถานะจริงของใบ (ดู cancelRepair) */
  cancelLines: string[];
  expectedReturnISO: string | null;
  bindHint: boolean;
  editInit: RepairEditInit;
  actions: {
    estimatedCost: number | null; partsTotal: number; receiverNames: string[]; departments: { id: number; name: string }[];
    isComponentTicket: boolean; componentLabel: string | null; componentSerialNo: string | null; componentType: string | null;
    componentAlreadyOut: boolean; operatorEmail: string | null; initialClaimOutcome: ClaimOutcome | null;
  };
  label: { componentTypeLabel: string; sentDateLabel: string } | null;
  hasRca: boolean;
};

const COMMENT_CAP = 3, LOG_CAP = 5;
const noopSub = () => () => {};
/** true หลัง hydrate เท่านั้น (portal ไป document.body ทำตอน SSR ไม่ได้) — ไม่ต้อง setState ใน effect */
const useMounted = () => useSyncExternalStore(noopSub, () => true, () => false);
/** จอสัมผัส: Enter ในช่องความคิดเห็น = ขึ้นบรรทัดใหม่ (ส่งด้วยปุ่ม) */
const useCoarse = () => useSyncExternalStore(noopSub, () => window.matchMedia("(pointer: coarse)").matches, () => false);
/** เนื้อหาแคบกว่า px ไหม — null ก่อนวัดได้ (ให้ CSS ตัดสินไปก่อน) */
function useContainerNarrow(ref: RefObject<HTMLElement | null>, px: number): boolean | null {
  return useSyncExternalStore(
    (cb) => { const el = ref.current; if (!el) return () => {}; const ro = new ResizeObserver(cb); ro.observe(el); return () => ro.disconnect(); },
    () => (ref.current ? ref.current.clientWidth <= px : null),
    () => null,
  );
}

function CopyButton({ value, what }: { value: string; what: string }) {
  const [done, setDone] = useState(false);
  return (
    <>
      <button type="button" className={cn("nxvt-copy", done && "ok")} aria-label={done ? "คัดลอกแล้ว" : `คัดลอก${what}`}
        onClick={async (e) => {
          e.stopPropagation();
          try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1400); }
          catch { toast.error("คัดลอกไม่สำเร็จ"); }
        }}>
        {done ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      </button>
      <span className="nx-sr" role="status">{done ? `คัดลอก${what}แล้ว` : ""}</span>
    </>
  );
}

/**
 * ส่วนพับได้ — หัวข้อเป็น <h2> จริง มีปุ่มอยู่ข้างใน (ไม่ใช่ <summary> ที่โปรแกรมอ่านจอบางตัวไม่นับหัวข้อ)
 * ค่าเริ่มต้นแยกตามความกว้าง: wide = กางเมื่อเนื้อหากว้าง · narrow = กางเมื่อเนื้อหาแคบ (≤560px)
 */
function Section({ id, title, sub, count, wide, narrow, isNarrow, children }: {
  id: string; title: string; sub?: string | null; count?: number | null; wide: boolean; narrow: boolean; isNarrow: boolean | null; children: ReactNode;
}) {
  const [choice, setChoice] = useState<boolean | null>(null);
  const bodyId = useId();
  const resolved = choice ?? (isNarrow == null ? null : isNarrow ? narrow : wide);
  return (
    <section className="nx-card nxvt-sec" id={`sec-${id}`} data-state={resolved == null ? "auto" : resolved ? "open" : "closed"} data-wide={wide ? "1" : "0"} data-narrow={narrow ? "1" : "0"}>
      <h2>
        <button type="button" className="nxvt-sech" aria-expanded={resolved ?? wide} aria-controls={bodyId} onClick={() => setChoice(!(resolved ?? wide))}>
          <span className="t">{title}{sub ? <small>{sub}</small> : null}</span>
          {count ? <span className="n">{count}<span className="nx-sr"> รายการ</span></span> : <span />}
          <span className="chev" aria-hidden="true" />
        </button>
      </h2>
      <div className="in" id={bodyId}>{children}</div>
    </section>
  );
}

/**
 * หน้ารายละเอียดใบซ่อม (ธีม nx) — แบบที่อนุมัติ: docs/mockups/repair-ticket-nx-minimal-c.html
 *
 * ข้อมูลทั้งหมดคำนวณฝั่ง server (page.tsx + lib/repair-ticket-view.ts) ส่งมาเป็นข้อความล้วน
 * ไดอะล็อกรับคืน/สลับรออะไหล่ ใช้ <RepairActions renderTrigger> · แก้ไขใช้ <RepairEditDialog renderTrigger>
 * · อะไหล่ใช้ <RepairPartsCard> ตัวเดิม — ไม่เขียนตรรกะซ้ำ
 */
export function RepairTicketNxView({ data: t, rcaSlot }: { data: RepairTicketViewData; rcaSlot?: ReactNode }) {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  const isNarrow = useContainerNarrow(rootRef, 560);
  const mounted = useMounted();
  const coarse = useCoarse();
  const [pending, start] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [msg, setMsg] = useState<{ tone: "ok" | "warn" | "info"; text: string } | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [symOpen, setSymOpen] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const [date, setDate] = useState(t.expectedReturnISO ?? "");
  const [typing, setTyping] = useState(false);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const keepRef = useRef<HTMLButtonElement>(null);

  const isOpen = t.status === "open" || t.status === "in_progress" || t.status === "waiting_parts";
  const still = t.status !== "in_progress";
  const toneVar = t.tone === "muted" ? "var(--nx-muted)" : `var(--nx-${t.tone})`;
  const symptom = t.symptom?.trim() || "ไม่ได้ระบุอาการ";
  const longSym = symptom.length > 140;
  const n = t.rail.steps.length;
  const fill = n > 1 ? (Math.min(t.rail.current, n - 1) / (n - 1)) * 100 : 100;

  // คืนโฟกัสหลัง router.refresh() เปลี่ยนชุดปุ่ม (อนุมัติแล้วปุ่มอนุมัติหายไป โฟกัสจะตกไปที่ body)
  useEffect(() => {
    if (!focusKey) return;
    rootRef.current?.querySelector<HTMLElement>(`[data-k="${focusKey}"]`)?.focus({ preventScroll: true });
  }, [focusKey, t.needsApproval, t.status]);
  useEffect(() => { if (confirmCancel) keepRef.current?.focus(); }, [confirmCancel]);
  useEffect(() => {
    if (!confirmCancel) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setConfirmCancel(false); cancelRef.current?.focus(); } };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [confirmCancel]);

  function approve(fromDock: boolean) {
    start(async () => {
      const r = await approveRepair({ id: t.id });
      if (!r.ok) { setMsg({ tone: "warn", text: r.error ?? "อนุมัติไม่สำเร็จ" }); return; }
      setMsg({ tone: "ok", text: `อนุมัติค่าซ่อม${t.amountText ? ` ${t.amountText}` : ""} แล้ว · ถอนได้ที่การ์ดต้นทุน` });
      setFocusKey(fromDock ? "dock" : "act-return");
      router.refresh();
    });
  }
  async function revoke() {
    if (!(await confirm({ title: "ถอนการอนุมัตินี้?", description: "ใบงานจะกลับไปสถานะรออนุมัติค่าซ่อม" }))) return;
    start(async () => {
      const r = await revokeRepairApproval({ id: t.id });
      if (!r.ok) { setMsg({ tone: "warn", text: r.error ?? "ถอนการอนุมัติไม่สำเร็จ" }); return; }
      setMsg({ tone: "warn", text: "ถอนการอนุมัติแล้ว ใบกลับไปรออนุมัติค่าซ่อม" });
      setFocusKey("act-approve");
      router.refresh();
    });
  }
  function doCancel() {
    start(async () => {
      const r = await cancelRepair({ id: t.id });
      if (!r.ok) { setMsg({ tone: "warn", text: r.error ?? "ยกเลิกไม่สำเร็จ" }); setConfirmCancel(false); return; }
      toast.success(`ยกเลิกใบงาน ${t.ticketNo} แล้ว`);
      router.push("/repairs");
    });
  }
  function saveDate() {
    start(async () => {
      const r = await updateRepair({ id: t.id, data: { expectedReturn: date || null } });
      if (!r.ok) { setMsg({ tone: "warn", text: r.error ?? "บันทึกไม่สำเร็จ" }); return; }
      setDateOpen(false);
      setMsg({ tone: "ok", text: "บันทึกวันคาดว่าจะได้คืนแล้ว" });
      router.refresh();
    });
  }
  /** ปุ่ม "รับคืน": ยังไม่อนุมัติค่าซ่อม = ตอบเหตุผลแทนการเปิดฟอร์มที่บันทึกไม่ผ่านแน่ ๆ (server ยัง guard อยู่ดี) */
  function tryReturn(api: RepairActionsApi) {
    if (t.needsApproval) {
      setMsg({ tone: "warn", text: `ยังปิดงานไม่ได้: ${t.amountText ? `ค่าประมาณการ ${t.amountText} ` : ""}เกินวงเงิน ${t.thresholdText} ${t.canApprove ? "กดอนุมัติค่าซ่อมก่อน" : "ต้องให้ผู้มีสิทธิ์อนุมัติก่อน"}` });
      return;
    }
    api.openReturn();
  }

  type Act = { key: string; icon: ReactNode; title: string; desc: string; pri?: boolean; run: (api: RepairActionsApi) => void };
  const acts: Act[] = [];
  if (isOpen) {
    const ret: Act = { key: "return", icon: <PackageCheck aria-hidden="true" />, title: "รับคืน ปิดงาน", desc: "บันทึกผลการซ่อม ค่าใช้จ่ายจริง และผู้รับคืน", run: tryReturn };
    if (t.needsApproval && t.canApprove) acts.push({ key: "approve", icon: <ShieldCheck aria-hidden="true" />, title: `อนุมัติค่าซ่อม${t.amountText ? ` ${t.amountText}` : ""}`, desc: `วงเงินที่ไม่ต้องอนุมัติคือ ${t.thresholdText}`, pri: true, run: () => approve(false) });
    if (t.status === "waiting_parts") acts.push({ key: "resume", icon: <CirclePlay aria-hidden="true" />, title: "อะไหล่มาแล้ว กลับมาซ่อมต่อ", desc: "ย้ายกลับไปขั้นกำลังซ่อม", pri: !t.needsApproval, run: (api) => api.toggleWaitingParts() });
    else if (!t.needsApproval) acts.push({ ...ret, pri: true });
    if (t.status === "in_progress") acts.push({ key: "wait", icon: <CirclePause aria-hidden="true" />, title: "แจ้งรออะไหล่", desc: "ต้องรอของก่อนซ่อมต่อ ระบบจะเตือนเมื่อรอนานเกินเกณฑ์", run: (api) => api.toggleWaitingParts() });
    if (!t.expectedReturnISO) acts.push({ key: "date", icon: <CalendarDays aria-hidden="true" />, title: "ตั้งวันคาดว่าจะได้คืน", desc: "ยังไม่ได้ระบุ ตั้งไว้แล้วระบบจะเตือนเมื่อเลยกำหนด", run: () => setDateOpen((v) => !v) });
    if (!acts.some((a) => a.key === "return")) acts.push(ret);
  }
  const primary = acts.find((a) => a.pri) ?? null;
  const waitingForApprover = isOpen && t.needsApproval && !t.canApprove;
  const showDock = mounted && isOpen && !confirmCancel && !typing && (waitingForApprover || primary != null);

  const tags: { text: string; tone?: "ok" | "warn" | "crit" }[] = [{ text: t.typeLabel }];
  if (t.needsApproval) tags.push({ text: "เกินวงเงิน รออนุมัติ", tone: "warn" });
  else if (t.approved) tags.push({ text: "อนุมัติค่าซ่อมแล้ว", tone: "ok" });
  if (t.outcomeLabel) tags.push({ text: t.outcomeLabel, tone: t.status === "returned" ? "ok" : undefined });

  const stageBody = (api: RepairActionsApi | null) => (
    <div className="nxr-acts">
      <p><b>ขั้นถัดไป</b> กดปุ่มที่ตรงกับสิ่งที่เกิดขึ้นจริง</p>
      {waitingForApprover && (
        <div className="nxvt-wait">
          <span>รออนุมัติค่าซ่อม{t.amountText ? ` ${t.amountText}` : ""}</span>
          <small>เกินวงเงิน {t.thresholdText} · ต้องให้ผู้มีสิทธิ์อนุมัติค่าซ่อมกดอนุมัติก่อนจึงจะปิดงานได้ ระหว่างนี้ทำงานต่อได้ตามปกติ</small>
        </div>
      )}
      {acts.map((a) => (
        <button key={a.key} type="button" className={cn("nxr-do", a.pri && "pri")} data-k={`act-${a.key}`} disabled={pending || (api?.busy ?? false)}
          aria-expanded={a.key === "date" ? dateOpen : undefined} onClick={() => api && a.run(api)}>
          <span className="ic">{a.icon}</span>
          <span><b>{a.title}</b><span className="d">{a.desc}</span></span>
          <span className="go" aria-hidden="true" />
        </button>
      ))}
      {dateOpen && (
        <div className="nxvt-inline">
          <Field label="วันคาดว่าจะได้คืน"><DatePicker value={date} onChange={setDate} /></Field>
          <button type="button" className="nxvt-btn" disabled={pending || !date} onClick={saveDate}>บันทึกวันที่</button>
        </div>
      )}
      {showDock && api && createPortal(
        <div className={`nxs nxvt-dock ${nxFontVars}`}>
          {msg && primary && <p className="nxvt-msg" style={{ "--c": `var(--nx-${msg.tone})` } as CSSProperties}>{msg.text}</p>}
          <div className="bar">
            {waitingForApprover ? (
              <>
                <span className="state">รออนุมัติค่าซ่อม{t.amountText ? ` ${t.amountText}` : ""}<small>ยังปิดงานไม่ได้จนกว่าจะอนุมัติ</small></span>
                {t.phone && <a className="nxvt-btn" href={`tel:${t.phone.number.replace(/[^0-9+]/g, "")}`} aria-label={`โทรหา ${t.phone.name ?? "ร้าน"} ${t.phone.number}`}><Phone aria-hidden="true" /></a>}
              </>
            ) : primary && (
              <button type="button" className="nxvt-btn pri" data-k="dock" disabled={pending || api.busy} onClick={() => (primary.key === "approve" ? approve(true) : primary.run(api))}>{primary.title}</button>
            )}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );

  return (
    <div className="nxr nxvt" ref={rootRef}
      onFocusCapture={(e) => setTyping(e.target instanceof HTMLTextAreaElement)}
      onBlurCapture={(e) => { if (e.target instanceof HTMLTextAreaElement) setTyping(false); }}>
      {confirmDialog}
      <div className="nxr-wrap nx-enter nxr-detail">
        <div className="nxr-dhead">
          <Link href="/repairs" className="nxr-link" aria-label="กลับหน้างานซ่อม"><ArrowLeft aria-hidden="true" /><span>กลับหน้างานซ่อม</span></Link>
          <span className="nxvt-no"><span className="no" translate="no">{t.ticketNo}</span><CopyButton value={t.ticketNo} what="เลขที่ใบซ่อม" /></span>
          <span className="nxvt-tools">
            <Link href={`/repairs/${t.ticketNo}/print`} className="nxr-link" aria-label="พิมพ์ใบซ่อม"><Printer aria-hidden="true" /><span>พิมพ์ใบซ่อม</span></Link>
            {t.canEdit && (
              <RepairEditDialog init={t.editInit} renderTrigger={(open) => (
                <button type="button" className="nxr-link" aria-label="แก้ไขใบซ่อม" onClick={open}><Pencil aria-hidden="true" /><span>แก้ไข</span></button>
              )} />
            )}
            {isOpen && (
              <button type="button" ref={cancelRef} className="nxr-link nxvt-cancel" aria-expanded={confirmCancel} aria-controls="nxvt-cc"
                onClick={() => setConfirmCancel((v) => !v)}>
                <XCircle aria-hidden="true" /><span>ยกเลิกใบงาน</span>
              </button>
            )}
          </span>
        </div>

        {confirmCancel && isOpen && (
          <div className="nxvt-confirm" id="nxvt-cc" role="group" aria-labelledby="nxvt-cc-t">
            <div>
              <b id="nxvt-cc-t">ยกเลิกใบงาน {t.ticketNo}?</b>
              <span className="sub">ย้อนกลับไม่ได้ และจะเกิดสิ่งต่อไปนี้</span>
              <ul>{t.cancelLines.map((l) => <li key={l}>{l}</li>)}</ul>
            </div>
            <div className="nxvt-btns">
              <button type="button" className="nxvt-btn danger" disabled={pending} onClick={doCancel}>ยืนยันยกเลิกใบงาน</button>
              <button type="button" ref={keepRef} className="nxvt-btn" disabled={pending} onClick={() => { setConfirmCancel(false); cancelRef.current?.focus(); }}>ไม่ยกเลิก</button>
            </div>
          </div>
        )}

        <div className="nxr-title">
          <small>อาการที่แจ้ง</small>
          <h1 className={cn(longSym && !symOpen && "clamp")}>{symptom}</h1>
          {longSym && <button type="button" className="more" aria-expanded={symOpen} onClick={() => setSymOpen((v) => !v)}>{symOpen ? "ย่อข้อความ" : "แสดงข้อความทั้งหมด"}</button>}
          <div className="nxvt-dev">
            <span className="who"><Link href={`/assets/item/${t.asset.assetId}`} translate="no">{t.asset.assetId}</Link> {t.asset.name}</span>
            <span className="sub">
              {t.asset.serialNo && <span className="sn">S/N <span className="nxvt-mono" translate="no">{t.asset.serialNo}</span><CopyButton value={t.asset.serialNo} what=" S/N" /></span>}
              {t.whereLine && <span>{t.whereLine}</span>}
              {t.asset.onMap && <Link className="nxvt-call" href={`/network/floorplan?asset=${encodeURIComponent(t.asset.assetId)}`}><MapPin aria-hidden="true" />ดูตำแหน่งบนผัง</Link>}
              {t.phone && <a className="nxvt-call" href={`tel:${t.phone.number.replace(/[^0-9+]/g, "")}`}><Phone aria-hidden="true" />{t.phone.number}{t.phone.name ? <small>{t.phone.name}</small> : null}</a>}
            </span>
          </div>
          <div>
            <span className={cn("nxr-st", still && "still")} style={{ "--c": toneVar } as CSSProperties}><span className="nxr-dot" aria-hidden="true" />{t.statusLabel}</span>
            {tags.map((g) => g.tone
              ? <span key={g.text} className="nxr-tag sig" style={{ "--c": `var(--nx-${g.tone})` } as CSSProperties}>{g.text}</span>
              : <span key={g.text} className="nxr-tag">{g.text}</span>)}
          </div>
        </div>

        <div className="nxr-dt nxvt-cols">
          <div className="nxvt-col">
            <section className="nx-card stage nxvt-stage" aria-labelledby="nxvt-h-stage">
              <h2 id="nxvt-h-stage">ขั้นของงาน</h2>
              <div className="nxvt-now">
                <div>
                  <div className="big" style={t.hero.tone ? ({ "--c": `var(--nx-${t.hero.tone})` } as CSSProperties) : undefined}>
                    {t.hero.n != null && <b>{t.hero.n}</b>}<span>{t.hero.unit}</span>
                  </div>
                  {t.hero.note && <p>{t.hero.note}</p>}
                </div>
                <dl>{t.hero.kv.map((r) => [<dt key={`${r.k}-k`}>{r.k}</dt>, <dd key={`${r.k}-v`} className={r.tone}>{r.v}</dd>])}</dl>
              </div>
              <div className={cn("nxr-rail", still && "done")} style={{ "--c": toneVar, "--n": n, "--f": `${fill}%` } as CSSProperties}>
                <div className="track" aria-hidden="true"><span className="fill" /></div>
                <ol>
                  {t.rail.steps.map((s, i) => (
                    <li key={s.key} className={cn(s.state, i === n - 1 && "keep")} aria-current={i === t.rail.current ? "step" : undefined}>
                      <i aria-hidden="true" />
                      <div className="lab"><b>{s.label}</b><span>{s.sub}</span></div>
                    </li>
                  ))}
                </ol>
              </div>

              {t.result ? (
                <div className="nxvt-done">
                  <dl className="nxr-kv">
                    {t.outcomeLabel && <div><dt>ผลการซ่อม</dt><dd className="ok">{t.outcomeLabel}</dd></div>}
                    <div><dt>ผู้รับคืน</dt><dd className={t.result.by ? undefined : "dim"}>{t.result.by ?? "ไม่ได้ระบุ"}{t.result.at && <small>{t.result.at}</small>}</dd></div>
                    {t.result.wipe && <div><dt>วิธีล้าง/ทำลายข้อมูล</dt><dd>{t.result.wipe}</dd></div>}
                    {t.result.signatureUrl && (
                      <div><dt>ลายเซ็นผู้รับคืน</dt><dd><ImageLightbox className="nxvt-sign" src={t.result.signatureUrl} alt={`ลายเซ็นของ ${t.result.by ?? "ผู้รับคืน"}`} caption={t.result.at ? `${t.result.by ?? "ผู้รับคืน"} · ${t.result.at}` : undefined} /></dd></div>
                    )}
                  </dl>
                  {t.result.text
                    ? <p className="res">{t.result.text}</p>
                    : <p className="nxvt-empty">รายละเอียดสิ่งที่ทำ: ไม่ได้ระบุ{t.canEdit ? " (เพิ่มได้ที่ปุ่มแก้ไข)" : ""}</p>}
                </div>
              ) : isOpen ? (
                <RepairActions
                  id={t.id} estimatedCost={t.actions.estimatedCost} partsTotal={t.actions.partsTotal} status={t.status as "open" | "in_progress" | "waiting_parts"}
                  receiverNames={t.actions.receiverNames} departments={t.actions.departments}
                  isComponentTicket={t.actions.isComponentTicket} componentLabel={t.actions.componentLabel} componentSerialNo={t.actions.componentSerialNo}
                  componentType={t.actions.componentType} componentAlreadyOut={t.actions.componentAlreadyOut} operatorEmail={t.actions.operatorEmail}
                  repairType={t.type} initialClaimOutcome={t.actions.initialClaimOutcome}
                  assetId={t.asset.assetId} assetDbId={t.asset.dbId} categoryCode={t.asset.categoryCode}
                  renderTrigger={stageBody}
                />
              ) : null}
              {t.bindHint && <p className="nxvt-empty">ใบนี้เป็นใบทั้งเครื่อง ถ้าปัญหามาจากชิ้นส่วนเดียว ผูกกับชิ้นส่วนย้อนหลังได้ที่ปุ่มแก้ไข</p>}
              <p className="nxvt-msg" role="status" aria-live="polite" hidden={!msg} style={{ "--c": `var(--nx-${msg?.tone ?? "warn"})` } as CSSProperties}>{msg?.text}</p>
            </section>

            <Section id="facts" title="ข้อมูลของใบ" sub={t.facts.slice(0, 3).map((f) => f.k).join(" · ")} wide narrow={false} isNarrow={isNarrow}>
              <dl className="nxr-kv">
                {t.facts.map((f) => (
                  <div key={f.k}>
                    <dt>{f.k}</dt>
                    <dd className={f.dim ? "dim" : undefined}>
                      {f.copy ? <><span className="nxvt-mono" translate="no">{f.v}</span><CopyButton value={f.v} what={f.k} /></> : f.v}
                      {f.sub && <small>{f.sub}</small>}
                    </dd>
                  </div>
                ))}
                {t.request && (
                  <div><dt>มาจากคำร้อง</dt><dd><Link href={`/repairs/requests/${t.request.id}`} translate="no">{t.request.requestNo}</Link>{t.request.who && <small>{t.request.who}</small>}</dd></div>
                )}
              </dl>
              {t.request?.trackPath && <div className="nxvt-btns"><TrackLinkButton path={t.request.trackPath} /></div>}
            </Section>

            <Section id="parts" title="อะไหล่ที่เบิก" sub={t.parts.length ? (t.partsTotalText ? `รวม ${t.partsTotalText}` : null) : "ยังไม่ได้เบิก"} count={t.parts.length}
              wide={t.parts.length > 0 || isOpen} narrow={false} isNarrow={isNarrow}>
              <div className="nxvt-parts"><RepairPartsCard mode="ticket" ticketId={t.id} ticketNo={t.ticketNo} issued={t.parts} /></div>
            </Section>
          </div>

          <div className="nxvt-col">
            <section className="nx-card nxvt-cost" aria-labelledby="nxvt-h-cost">
              <h2 id="nxvt-h-cost">ต้นทุนงานซ่อม</h2>
              <dl className="nxr-kv">
                {t.cost.rows.map((r) => <div key={r.k}><dt>{r.k}</dt><dd className={r.dim ? "dim" : undefined}>{r.v}</dd></div>)}
                {t.cost.delta && <div><dt>เทียบกับประมาณการ</dt><dd className={t.cost.delta.tone}>{t.cost.delta.text}</dd></div>}
              </dl>
              {t.approved ? (
                <div className="nxvt-apr">
                  <span>อนุมัติแล้ว<small>{[t.approved.by, t.approved.at].filter(Boolean).join(" · ")}</small></span>
                  {t.canApprove && <button type="button" className="nxvt-btn" disabled={pending} onClick={revoke}>ถอนการอนุมัติ</button>}
                </div>
              ) : t.overThreshold ? (
                <div className="nxvt-apr"><span>เกินวงเงิน {t.thresholdText}<small>ต้องอนุมัติก่อนจึงจะปิดงานได้</small></span></div>
              ) : null}
            </section>

            <Section id="cm" title="ความคิดเห็น" sub={t.comments.length ? null : "ยังไม่มี"} count={t.comments.length} wide narrow isNarrow={isNarrow}>
              <Comments ticketId={t.id} comments={t.comments} hasRequest={t.request != null} coarse={coarse} />
            </Section>

            <Section id="files" title="ไฟล์แนบ" sub={t.files.length ? null : "ยังไม่มี"} count={t.files.length} wide={t.files.length > 0} narrow={false} isNarrow={isNarrow}>
              <Files ticketId={t.id} files={t.files} />
            </Section>

            <Section id="log" title="ประวัติของใบนี้" count={t.log.length} wide narrow={false} isNarrow={isNarrow}>
              <LogList log={t.log} />
            </Section>

            <Section id="hist" title="ประวัติซ่อมของเครื่องนี้" sub={t.history.length > 1 ? "ใบอื่นของเครื่องนี้" : "ไม่เคยมีใบซ่อมอื่น"} count={Math.max(0, t.history.length - 1)}
              wide={t.history.length > 1} narrow={false} isNarrow={isNarrow}>
              {t.history.length > 1 ? (
                <>
                  <ul className="nxvt-list">
                    {t.history.map((h) => {
                      const max = Math.max(1, ...t.history.map((x) => x.cost));
                      return (
                        <li key={h.id} className={h.cur ? "cur" : undefined}>
                          <span>{h.cur ? <span translate="no">{h.ticketNo}</span> : <Link href={`/repairs/${h.ticketNo}`} translate="no">{h.ticketNo}</Link>} · {h.symptom}<small>{h.sub}</small></span>
                          <b>{h.costText}</b>
                          <u aria-hidden="true"><s style={{ width: `${Math.max(3, (h.cost / max) * 100)}%` }} /></u>
                        </li>
                      );
                    })}
                  </ul>
                  <p className="nxvt-empty">แถบเทียบค่าซ่อมของแต่ละใบ{isOpen ? " (ใบนี้ใช้ค่าประมาณการ)" : ""}</p>
                </>
              ) : <p className="nxvt-empty">เครื่องนี้ยังไม่เคยมีใบซ่อมอื่น</p>}
            </Section>
          </div>
        </div>

        {(t.hasRca || t.label) && (
          <details className="nx-card nxr-other">
            <summary><b>การจัดการอื่น</b><span>{[t.hasRca ? "วิเคราะห์สาเหตุราก (RCA)" : "", t.label ? "พิมพ์ป้ายชิ้นส่วนซ้ำ" : ""].filter(Boolean).join(" · ")}</span></summary>
            <div className="in">
              {t.hasRca && (
                <div className="nxr-set">
                  <div><b>วิเคราะห์สาเหตุราก (RCA / CAPA)</b><span>เปิดเรื่องวิเคราะห์จากใบซ่อมนี้ ใช้เมื่ออาการเดิมเกิดซ้ำ · เรื่องที่ผูกกับใบนี้อยู่แล้วจะแสดงทางขวา</span></div>
                  <div className="ctl">{rcaSlot}</div>
                </div>
              )}
              {t.label && (
                <div className="nxr-set">
                  <div><b>พิมพ์ป้ายชิ้นส่วนซ้ำ</b><span>ป้ายติดชิ้นส่วนที่ส่งซ่อม ใช้เมื่อป้ายเดิมหลุดหรือเลือน</span></div>
                  <div className="ctl"><PrintComponentLabelButton ticketNo={t.ticketNo} assetIdStr={t.asset.assetId} componentTypeLabel={t.label.componentTypeLabel} sentDateLabel={t.label.sentDateLabel} label="พิมพ์ป้าย" /></div>
                </div>
              )}
            </div>
          </details>
        )}
        {showDock && <div className="nxvt-dockpad" aria-hidden="true" />}
      </div>
    </div>
  );
}

function TrackLinkButton({ path }: { path: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="nxvt-btn" onClick={async () => {
      try { await navigator.clipboard.writeText(`${window.location.origin}${path}`); setDone(true); setTimeout(() => setDone(false), 1400); }
      catch { toast.error("คัดลอกไม่สำเร็จ"); }
    }}>
      <span role="status">{done ? "คัดลอกแล้ว" : "คัดลอกลิงก์ติดตามของผู้แจ้ง"}</span>
    </button>
  );
}

/** ความคิดเห็น — ค่าเริ่มต้นคือบันทึกภายใน (ดูเหตุผลใน repair-comments.tsx) · ติ๊ก "ตอบผู้แจ้ง" ได้เฉพาะใบที่มาจากคำร้อง */
function Comments({ ticketId, comments, hasRequest, coarse }: { ticketId: number; comments: TicketComment[]; hasRequest: boolean; coarse: boolean }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [pub, setPub] = useState(false);
  const [all, setAll] = useState(false);
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  const shown = all ? comments : comments.slice(0, COMMENT_CAP);

  function send() {
    const text = body.trim();
    if (!text) return;
    start(async () => {
      const r = await addRepairComment({ repairTicketId: ticketId, body: text, internal: !(hasRequest && pub) });
      if (r.ok) { setBody(""); setPub(false); router.refresh(); }
      else toast.error(r.error ?? "บันทึกความคิดเห็นไม่สำเร็จ");
    });
  }
  async function remove(id: number) {
    if (!(await confirm({ title: "ลบความคิดเห็นนี้?", description: "กู้คืนไม่ได้", tone: "destructive" }))) return;
    start(async () => {
      const r = await deleteRepairComment({ id });
      if (r.ok) router.refresh(); else toast.error(r.error ?? "ลบไม่สำเร็จ");
    });
  }

  return (
    <>
      {dialog}
      {comments.length > 0 && (
        <div className="nxvt-cm">
          {shown.map((c) => (
            <div key={c.id} className={c.internal ? undefined : "pub"}>
              <span className="meta">
                <span className="who">{c.who} · {c.at}</span>
                <span className={cn("nxvt-vis", !c.internal && "pub")}>{c.internal ? "ภายใน" : "ผู้แจ้งเห็น"}</span>
                {c.mine && <button type="button" className="nxvt-btn quiet" disabled={pending} aria-label={`ลบความคิดเห็นของคุณ เมื่อ ${c.at}`} onClick={() => remove(c.id)}>ลบ</button>}
              </span>
              {c.body}
            </div>
          ))}
        </div>
      )}
      {comments.length > COMMENT_CAP && (
        <button type="button" className="nxvt-btn quiet" style={{ justifySelf: "start" }} aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? `ย่อ เหลือ ${COMMENT_CAP} ข้อความล่าสุด` : `ดูทั้งหมด ${comments.length} ข้อความ`}
        </button>
      )}
      <form className="nxvt-write" aria-label="เขียนความคิดเห็น" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <textarea rows={2} value={body} aria-label="ความคิดเห็น" onChange={(e) => setBody(e.target.value)}
          placeholder={`จดผลการตามงาน หรือโน้ตในทีม${coarse ? "" : " (Enter ส่ง · Shift+Enter ขึ้นบรรทัด)"}`}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !coarse) { e.preventDefault(); send(); } }} />
        <div className="row">
          {hasRequest
            ? <label><input type="checkbox" checked={pub} onChange={(e) => setPub(e.target.checked)} /> ตอบผู้แจ้ง (ผู้แจ้งเห็นข้อความนี้ในหน้าติดตาม)</label>
            : <span className="hint">ใบนี้ไม่ได้มาจากคำร้อง ทุกข้อความเห็นเฉพาะในทีม</span>}
          <button type="submit" className="nxvt-btn" disabled={pending}>ส่ง</button>
        </div>
      </form>
    </>
  );
}

function Files({ ticketId, files }: { ticketId: number; files: TicketFile[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const { confirm, dialog } = useConfirm();

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    start(async () => {
      const r = await uploadRepairAttachment(ticketId, fd, "receipt");
      if (r.ok) { toast.success("แนบไฟล์เรียบร้อย"); router.refresh(); } else toast.error(r.error ?? "แนบไฟล์ไม่สำเร็จ");
      if (inputRef.current) inputRef.current.value = "";
    });
  }
  async function remove(f: TicketFile) {
    if (!(await confirm({ title: `ลบไฟล์ ${f.name}?`, description: "กู้คืนไม่ได้", tone: "destructive" }))) return;
    start(async () => {
      const r = await removeRepairAttachment(f.id);
      if (r.ok) { toast.success("ลบไฟล์แล้ว"); router.refresh(); } else toast.error(r.error ?? "ลบไม่สำเร็จ");
    });
  }

  return (
    <>
      {dialog}
      {files.length > 0 && (
        <div className="nxvt-files">
          {files.map((f) => (
            <span key={f.id} className="nxvt-file">
              <ImagePopupLink href={f.url} images={viewerImages(files.filter((x) => x.isImage).map((x) => ({ url: x.url, fileName: x.name })))}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {f.isImage && f.url ? <img src={f.url} alt="" /> : <Paperclip aria-hidden="true" />}
                {f.name}
              </ImagePopupLink>
              <button type="button" className="nxvt-btn quiet" disabled={pending} aria-label={`ลบไฟล์ ${f.name}`} onClick={() => remove(f)}>ลบ</button>
            </span>
          ))}
        </div>
      )}
      <div className="nxvt-btns">
        <input ref={inputRef} type="file" accept="image/*,application/pdf" hidden onChange={onPick} />
        <button type="button" className="nxvt-btn" disabled={pending} onClick={() => inputRef.current?.click()}>{pending ? "กำลังอัปโหลด…" : "แนบไฟล์ / ถ่ายรูป"}</button>
        <span className="nxvt-empty">ใบเสร็จ ใบรับเครื่อง หรือรูปอาการ</span>
      </div>
    </>
  );
}

function LogList({ log }: { log: TicketLog[] }) {
  const [all, setAll] = useState(false);
  if (log.length === 0) return <p className="nxvt-empty">ยังไม่มีประวัติการเปลี่ยนแปลง</p>;
  return (
    <>
      <ol className="nxvt-log">
        {(all ? log : log.slice(0, LOG_CAP)).map((l) => (
          <li key={l.key}><time>{l.at}</time><span>{l.text}{l.sub && <small>{l.sub}</small>}</span></li>
        ))}
      </ol>
      {log.length > LOG_CAP && (
        <button type="button" className="nxvt-btn quiet" style={{ justifySelf: "start" }} aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? `ย่อ เหลือ ${LOG_CAP} รายการล่าสุด` : `ดูทั้งหมด ${log.length} รายการ`}
        </button>
      )}
    </>
  );
}
