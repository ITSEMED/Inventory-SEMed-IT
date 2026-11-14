"use client";

import { ImagePopupLink } from "@/components/ui/image-popup-link";
import { viewerImages } from "@/lib/image-viewer.pure";
import { useEffect, useRef, useState, useTransition, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronLeft, FileText, Paperclip, Pencil, PenLine, Plus, Receipt, Trash2, X } from "lucide-react";
import { useConfirm } from "@/components/ui/use-confirm";
import { ImageLightbox } from "@/components/ui/image-lightbox";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";
import { VISIT_KIND_LABEL } from "@/lib/maintenance-status";
import { buildMaintenanceSteps, maintenanceHeadline } from "@/lib/maintenance-timeline";
import { computeLineTotal, computePartsCost, computeVisitTotal } from "@/lib/utils/maintenance-cost";
import { formatDuration, roundDurationMinutes, totalOnSiteMinutes } from "@/lib/utils/visit-round";
import { dateKeyOf, dayBar, dowOf, holdText, lateMinutes, roundPhase, shortDateYear, visitWait, type WaitTone } from "@/lib/maintenance/visit-view.pure";
import {
  updateVisitDetails, completeMaintenanceVisit, cancelMaintenanceVisit, deleteMaintenanceVisit, deleteVisitRound, clearVisitRoundSignature,
} from "@/lib/actions/maintenance-visits";
import { uploadMaintenanceAttachment, removeMaintenanceAttachment } from "@/lib/actions/media";
import { CreateExpenseFromVisitButton, type ExpenseCreateContext } from "./create-expense-from-visit-button";
import { RoundDialog, VisitHeaderDialog, VisitStepDialog, type StepRequest } from "./visit-dialogs";
import type { VisitDetailFull, VisitPart } from "./visit-detail-body";
import type { VisitRound } from "./visit-rounds";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "./nx-maintenance.css";

const TONE: Record<WaitTone, string> = { muted: "var(--nx-muted)", warn: "var(--nx-warn)", crit: "var(--nx-crit)", info: "var(--nx-info)", ok: "var(--nx-ok)" };
const STATUS: Record<VisitDetailFull["status"], { label: string; c: string }> = {
  open: { label: "กำลังดำเนินการ", c: "var(--nx-warn)" },
  completed: { label: "เสร็จสิ้น", c: "var(--nx-ok)" },
  cancelled: { label: "ยกเลิก", c: "var(--nx-muted)" },
};
const vars = (v: Record<string, string | number>) => v as CSSProperties;
const num = (s: string | number) => Number(s) || 0;
/** รูปเดียวกับที่ server เก็บ (ตัดช่องว่าง, remark ว่าง = null) — ใช้เทียบว่ามีการแก้ที่ยังไม่บันทึกหรือไม่ */
const normParts = (parts: VisitPart[]) => JSON.stringify(parts.filter((p) => p.name.trim() !== "").map((p) => [p.name.trim(), Math.max(1, Math.floor(num(p.quantity))), Math.max(0, num(p.unitPrice)), p.remark?.trim() || null]));

/**
 * หน้าใบงานช่างเข้าหน้างาน ธีม nx — แบบที่อนุมัติ: docs/mockups/maintenance-nx-minimal.html (แบบ A)
 * บนสุดบอกว่าต้องทำอะไรต่อ (visitWait — ตัวเดียวกับหน้ารายการ) พร้อมปุ่มหลักปุ่มเดียว
 * ซ้าย: รอบที่ช่างเข้า แต่ละรอบมีแถบเวลาของวัน (ขีดประ = นัด, แท่ง = ช่วงที่อยู่หน้างาน) · ขวา: ค่าใช้จ่ายและข้อมูลใบงาน
 * ใบที่ปิดหรือยกเลิกแล้วอ่านอย่างเดียว (เหมือนหน้าเดิม) · หน้าต่างดูเร็วในหน้าอุปกรณ์ยังใช้ VisitDetailBody เดิม
 */
export function VisitDetailNx({ visit, where, assetDbId, vendorNames, expenseContext, todayKey, nowHM }: {
  visit: VisitDetailFull;
  where: string | null;
  /** Asset.id ตัวเลข (คนละตัวกับ visit.assetId ที่เป็นรหัสเครื่อง) — ใช้ตอนสร้างใบเบิกจ่าย */
  assetDbId: number;
  vendorNames: string[];
  expenseContext: ExpenseCreateContext;
  todayKey: string;
  nowHM: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const closed = visit.status !== "open";
  const rounds = visit.rounds;

  const [workSummary, setWorkSummary] = useState(visit.workSummary ?? "");
  const [laborCost, setLaborCost] = useState(visit.laborCost != null ? String(visit.laborCost) : "");
  const [parts, setParts] = useState<VisitPart[]>(visit.parts);
  const [step, setStep] = useState<StepRequest | null>(null);
  const [editRound, setEditRound] = useState<VisitRound | null>(null);
  const [editHeader, setEditHeader] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const wait = visitWait(rounds, todayKey, nowHM);
  const partsCost = computePartsCost(parts.map((p) => ({ quantity: Math.max(1, num(p.quantity)), unitPrice: num(p.unitPrice) })));
  const labor = laborCost.trim() === "" ? 0 : num(laborCost);
  const total = computeVisitTotal(partsCost, labor);
  const onSite = formatDuration(totalOnSiteMinutes(rounds));

  const dirty = !closed && (
    workSummary.trim() !== (visit.workSummary ?? "") ||
    (laborCost.trim() === "" ? null : num(laborCost)) !== visit.laborCost ||
    normParts(parts) !== normParts(visit.parts)
  );
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const payload = () => ({
    workSummary: workSummary || null,
    laborCost: laborCost.trim() === "" ? null : Number(laborCost),
    parts: parts.map((p) => ({ name: p.name, quantity: Math.max(1, num(p.quantity)), unitPrice: num(p.unitPrice), remark: p.remark || null })),
  });
  const setPart = (i: number, patch: Partial<VisitPart>) => setParts((p) => p.map((row, idx) => (idx === i ? { ...row, ...patch } : row)));

  function save() {
    start(async () => {
      const r = await updateVisitDetails(visit.id, payload());
      if (!r.success) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success("บันทึกรายละเอียดแล้ว");
      router.refresh();
    });
  }
  async function complete() {
    const ok = await confirm({
      title: `ปิดงาน ${visit.visitNo}?`,
      description: `บันทึกยอดรวม ${formatCurrency(total)} แล้วเปลี่ยนสถานะเป็นเสร็จสิ้น หลังปิดงานจะแก้รอบ ค่าใช้จ่าย และไฟล์แนบจากหน้านี้ไม่ได้`,
      confirmLabel: "ปิดงาน",
    });
    if (!ok) return;
    start(async () => {
      const s = await updateVisitDetails(visit.id, payload());
      if (!s.success) { toast.error(s.error ?? "บันทึกรายละเอียดไม่สำเร็จ"); return; }
      const r = await completeMaintenanceVisit(visit.id);
      if (!r.success) { toast.error(r.error ?? "ปิดงานไม่สำเร็จ"); return; }
      toast.success("ปิดงานเรียบร้อย");
      router.refresh();
    });
  }
  async function cancel() {
    if (!(await confirm({ title: `ยกเลิกงาน ${visit.visitNo}?`, description: "ใบงานเปลี่ยนเป็นสถานะยกเลิก ไม่นับเป็นครั้งซ่อม และแก้ไขจากหน้านี้ไม่ได้อีก", confirmLabel: "ยกเลิกงาน", tone: "destructive" }))) return;
    start(async () => {
      const r = await cancelMaintenanceVisit(visit.id);
      if (!r.success) { toast.error(r.error ?? "ยกเลิกไม่สำเร็จ"); return; }
      toast.success("ยกเลิกงานแล้ว");
      router.refresh();
    });
  }
  async function remove() {
    if (!(await confirm({ title: `ลบใบงาน ${visit.visitNo}?`, description: "ใบงานถูกย้ายไปถังขยะพร้อมรอบ ลายเซ็น และค่าใช้จ่าย กู้คืนได้ที่ ตั้งค่า → ถังขยะ", confirmLabel: "ลบใบงาน", tone: "destructive" }))) return;
    start(async () => {
      const r = await deleteMaintenanceVisit(visit.id);
      if (!r.success) { toast.error(r.error ?? "ลบไม่สำเร็จ"); return; }
      toast.success(`ลบใบงาน ${visit.visitNo} แล้ว`);
      router.push("/maintenance");
      router.refresh();
    });
  }
  async function removeRound(r: VisitRound) {
    if (!(await confirm({ title: `ลบรอบที่ ${r.roundNo}?`, description: `รอบวันที่ ${shortDateYear(dateKeyOf(r.visitDate))}${r.technicianName ? ` (${r.technicianName})` : ""} จะถูกลบพร้อมลายเซ็นของรอบนี้ กู้คืนไม่ได้`, confirmLabel: "ลบรอบนี้", tone: "destructive" }))) return;
    start(async () => {
      const res = await deleteVisitRound(r.id);
      if (!res.success) { toast.error(res.error ?? "ลบไม่สำเร็จ"); return; }
      toast.success(`ลบรอบที่ ${r.roundNo} แล้ว`);
      router.refresh();
    });
  }
  async function clearSignature(r: VisitRound) {
    if (!(await confirm({ title: `ลบลายเซ็นรอบที่ ${r.roundNo}?`, description: "ไฟล์ลายเซ็นและเวลาที่เซ็นของรอบนี้จะถูกลบ ต้องให้ช่างเซ็นใหม่", confirmLabel: "ลบลายเซ็น", tone: "destructive" }))) return;
    start(async () => {
      const res = await clearVisitRoundSignature(r.id);
      if (!res.success) { toast.error(res.error ?? "ลบไม่สำเร็จ"); return; }
      toast.success("ลบลายเซ็นแล้ว");
      router.refresh();
    });
  }
  function pickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    start(async () => {
      const r = await uploadMaintenanceAttachment(visit.id, fd, "photo");
      if (r.ok) { toast.success("แนบไฟล์แล้ว"); router.refresh(); } else toast.error(r.error ?? "แนบไฟล์ไม่สำเร็จ");
      if (fileRef.current) fileRef.current.value = "";
    });
  }
  function removeFile(id: number) {
    start(async () => {
      const r = await removeMaintenanceAttachment(id);
      if (r.ok) { toast.success("ลบไฟล์แล้ว"); router.refresh(); } else toast.error(r.error ?? "ลบไฟล์ไม่สำเร็จ");
    });
  }
  const openStep = (action: StepRequest["action"]) => setStep({ visitId: visit.id, rounds, action, todayKey });

  // รางขั้นของใบงาน — ตรรกะเดิมจาก lib/maintenance-timeline.ts (เที่ยงวันของ "วันนี้ตามเวลาไทย" กัน server/เบราว์เซอร์เห็นคนละวัน)
  const stepInput = { status: visit.status, createdAt: visit.createdAt, completedDate: visit.completedDate, rounds };
  const steps = buildMaintenanceSteps(stepInput, new Date(`${todayKey}T12:00:00`));
  const activeIdx = steps.findIndex((s) => s.state === "active");
  const lastDone = steps.reduce((n, s, i) => (s.state === "done" ? i : n), 0);
  const at = activeIdx >= 0 ? activeIdx : lastDone;
  const railColor = visit.status === "completed" ? "var(--nx-ok)" : visit.status === "cancelled" ? "var(--nx-muted)" : TONE[wait.tone];
  const stepTime = (s: (typeof steps)[number]) => s.at
    ? (s.key === "created" || s.key === "signed" ? formatDateTime(s.at) : formatDate(s.at))
    : s.state === "done" ? "ไม่ได้บันทึกเวลา" : "รอดำเนินการ";

  return (
    <div className="nxr nxrp nxmv">
      <div className="nxr-wrap">
        <Link href="/maintenance" className="nxmv-back"><ChevronLeft aria-hidden="true" />รายการช่างเข้าซ่อมบำรุง</Link>

        <header className="nxrp-title">
          <div>
            <h1>{visit.assetLabel}</h1>
            <p>
              <b translate="no">{visit.visitNo}</b> · {VISIT_KIND_LABEL[visit.kind]}{visit.vendorName ? ` · ร้าน ${visit.vendorName}` : ""} ·{" "}
              <Link href={`/assets/item/${visit.assetId}`} className="nxmv-lnk" translate="no">{visit.assetId}</Link>{where ? ` ${where}` : ""}
            </p>
          </div>
          <span className="nxr-st" style={vars({ "--c": STATUS[visit.status].c })}>{STATUS[visit.status].label}</span>
        </header>

        <section className="nxmv-panel nxmv-now" aria-label="ตอนนี้ต้องทำอะไร">
          <div className="nxmv-nowt">
            {closed ? <p>{maintenanceHeadline(stepInput)}</p> : (
              <p>
                {wait.title}
                <small>{[wait.note, rounds.length > 0 ? `ช่างเข้ามาแล้ว ${rounds.length} รอบ${onSite ? ` รวม ${onSite}` : ""}` : null].filter(Boolean).join(" · ")}</small>
              </p>
            )}
            {!closed && (wait.action.key === "close"
              ? <button type="button" className="nxr-btn pri" disabled={pending} onClick={complete}>ปิดงาน</button>
              : <button type="button" className="nxr-btn pri" disabled={pending} onClick={() => openStep(wait.action.key as StepRequest["action"])}>{wait.action.label}</button>)}
          </div>
          <div className={`nxr-rail${activeIdx < 0 ? " done" : ""}`} style={vars({ "--n": steps.length, "--f": `${(at / (steps.length - 1)) * 100}%`, "--c": railColor })}>
            <div className="track"><div className="fill" /></div>
            <ol>
              {steps.map((s, i) => (
                <li key={s.key} className={i === at ? "now" : s.state === "done" ? "ok" : undefined}>
                  <i />
                  <div className="lab"><b>{s.label}</b><span>{stepTime(s)}</span></div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <div className="nxmv-cols">
          <div className="nxmv-col">
            <section className="nxmv-panel nxmv-box" aria-label="รอบที่ช่างเข้าหน้างาน">
              <div className="nxmv-boxh">
                <h2>รอบที่ช่างเข้าหน้างาน</h2>
                <p>{rounds.length} รอบ{onSite ? ` · อยู่หน้างานรวม ${onSite}` : ""}</p>
              </div>
              {rounds.length === 0 ? <p className="nxmv-hint">ยังไม่มีรอบเข้างาน</p> : (
                <ol className="nxmv-tl">
                  {rounds.map((r) => {
                    const key = dateKeyOf(r.visitDate);
                    const phase = roundPhase(r);
                    const live = phase === "live" && key === todayKey;
                    const bar = dayBar(r, live ? nowHM : null);
                    const late = lateMinutes(r);
                    const dur = formatDuration(roundDurationMinutes(r));
                    const liveDur = live ? formatDuration(roundDurationMinutes({ startTime: r.startTime, endTime: nowHM })) : null;
                    return (
                      <li key={r.id} className="nxmv-rc">
                        <div className="nxmv-rch">
                          <em>รอบ {r.roundNo}</em>
                          <b>{dowOf(key)} {shortDateYear(key)}</b>
                          {!closed && (
                            <span className="acts">
                              <button type="button" className="nxmv-ic" aria-label={`แก้ไขรอบที่ ${r.roundNo}`} onClick={() => setEditRound(r)}><Pencil aria-hidden="true" /></button>
                              <button type="button" className="nxmv-ic" aria-label={`ลบรอบที่ ${r.roundNo}`} disabled={pending} onClick={() => removeRound(r)}><Trash2 aria-hidden="true" /></button>
                            </span>
                          )}
                        </div>
                        {(r.scheduledTime || r.startTime) && (
                          <div className="nxmv-tb" role="img" aria-label={`นัด ${r.scheduledTime ?? "ไม่ระบุ"} เข้า ${r.startTime ?? "ยังไม่เข้า"} ออก ${r.endTime ?? "ยังไม่ออก"}`}>
                            <span className="ln" />
                            {bar.start != null && bar.end != null && <span className={`on${bar.live ? " live" : ""}`} style={vars({ "--a": `${bar.start}%`, "--b": `${bar.end}%` })} />}
                            {bar.sched != null && <span className="sc" style={vars({ "--a": `${bar.sched}%` })} />}
                            {bar.ticks.map((t, i) => <span key={t.label} className={`hr${i === 0 ? " f" : i === bar.ticks.length - 1 ? " l" : i % 2 ? " m" : ""}`} style={vars({ "--a": `${t.pct}%` })}>{t.label}</span>)}
                          </div>
                        )}
                        <dl className="nxmv-kv">
                          <div><dt>เวลานัด</dt><dd className="mono">{r.scheduledTime ?? "—"}</dd></div>
                          <div><dt>เข้าจริง</dt><dd className="mono">{r.startTime ?? "—"}{late != null && <small>{late > 0 ? `ช้ากว่านัด ${formatDuration(late)}` : "ไม่ช้ากว่านัด"}</small>}</dd></div>
                          <div><dt>ออก</dt><dd className="mono">{r.endTime ?? (phase === "live" ? "ยังไม่ออก" : "—")}</dd></div>
                          <div><dt>อยู่หน้างาน</dt><dd>{dur ?? liveDur ?? "—"}{!dur && liveDur && <small>นับถึงตอนนี้</small>}</dd></div>
                          <div><dt>ช่าง</dt><dd>{r.technicianName ?? "ยังไม่ระบุ"}</dd></div>
                        </dl>
                        {phase === "plan" ? <div className="nxmv-out" style={vars({ "--c": TONE.muted })}>ช่างยังไม่เข้า</div>
                          : phase === "live" ? <div className="nxmv-out" style={vars({ "--c": live ? TONE.info : TONE.warn })}>{live ? "ช่างอยู่หน้างาน ยังไม่ได้บันทึกเวลาออกและผลของรอบนี้" : "มีเวลาเข้าแต่ยังไม่ได้บันทึกเวลาออก"}</div>
                          : r.outcome === "done" ? <div className="nxmv-out" style={vars({ "--c": TONE.ok })}>จบงานในรอบนี้</div>
                          : <div className="nxmv-out" style={vars({ "--c": TONE.warn })}><div>ค้างต่อ เพราะ{holdText(r)}{r.holdReason !== "other" && r.holdNote && <><br />{r.holdNote}</>}</div></div>}
                        {r.note && <p className="nxmv-note">{r.note}</p>}
                        <div className="nxmv-sign">
                          {r.signatureUrl ? (
                            <>
                              <ImageLightbox src={r.signatureUrl} alt={`ลายเซ็น ${r.technicianName ?? ""} รอบ ${r.roundNo}`} className="nxmv-sigimg" />
                              <span className="t">{r.technicianName ?? "ช่าง"} เซ็นเมื่อ {r.signedAt ? formatDateTime(r.signedAt) : "-"}</span>
                              {!closed && <button type="button" className="nxmv-ic" aria-label={`ลบลายเซ็นรอบที่ ${r.roundNo}`} disabled={pending} onClick={() => clearSignature(r)}><X aria-hidden="true" /></button>}
                            </>
                          ) : r.signedAt ? <span className="t">เซ็นเมื่อ {formatDateTime(r.signedAt)} (ไม่มีไฟล์ลายเซ็น)</span> : (
                            <>
                              <span className="t">ยังไม่มีลายเซ็นของรอบนี้</span>
                              {!closed && <button type="button" className="nxr-btn" onClick={() => setStep({ visitId: visit.id, rounds: [r], action: "sign", todayKey })}><PenLine aria-hidden="true" />ให้ช่างเซ็นรับงานรอบนี้</button>}
                            </>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
              {!closed && <button type="button" className="nxr-btn nxmv-add" onClick={() => openStep("add")}><Plus aria-hidden="true" />เพิ่มรอบเข้างาน</button>}
            </section>

            <section className="nxmv-panel nxmv-box" aria-label="สรุปงานและไฟล์แนบ">
              <h2>สรุปงาน</h2>
              <div className="nxmv-fld">
                <label htmlFor="nxmv-sum">อาการและผลการซ่อม</label>
                {closed ? <p className="nxmv-note">{visit.workSummary || "ไม่ได้บันทึก"}</p>
                  : <textarea id="nxmv-sum" className="nxmv-ta" value={workSummary} onChange={(e) => setWorkSummary(e.target.value)} />}
              </div>
              <div className="nxmv-boxh">
                <h2>ไฟล์แนบ (รูปอะไหล่ / บิล) {visit.attachments.length}</h2>
                {!closed && (
                  <>
                    <input ref={fileRef} type="file" accept="image/*,application/pdf" hidden onChange={pickFile} />
                    <button type="button" className="nxr-btn" disabled={pending} onClick={() => fileRef.current?.click()}><Paperclip aria-hidden="true" />แนบไฟล์</button>
                  </>
                )}
              </div>
              {visit.attachments.length === 0 ? <p className="nxmv-hint">ยังไม่มีไฟล์แนบ</p> : (
                <div className="nxmv-files">
                  {visit.attachments.map((a) => {
                    const isPdf = a.contentType === "application/pdf";
                    return (
                      <div key={a.id} className="f">
                        <ImagePopupLink href={a.url} images={viewerImages(visit.attachments)} aria-label={`เปิดไฟล์ ${a.fileName ?? "แนบ"}`}>
                          {isPdf || !a.url
                            ? <><FileText aria-hidden="true" />{isPdf ? "PDF" : "ไฟล์"}</>
                            // eslint-disable-next-line @next/next/no-img-element
                            : <img src={a.url} alt={a.fileName ?? "ไฟล์แนบ"} />}
                        </ImagePopupLink>
                        {!closed && <button type="button" className="x" aria-label={`ลบไฟล์แนบ ${a.fileName ?? ""}`} disabled={pending} onClick={() => removeFile(a.id)}><X aria-hidden="true" /></button>}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          <div className="nxmv-col">
            <section className="nxmv-panel nxmv-box" aria-label="ค่าใช้จ่าย">
              <div className="nxmv-boxh">
                <h2>ค่าใช้จ่ายที่จ่ายร้าน</h2>
                {!closed && <button type="button" className="nxr-btn" onClick={() => setParts((p) => [...p, { name: "", quantity: 1, unitPrice: 0, remark: "" }])}><Plus aria-hidden="true" />เพิ่มอะไหล่</button>}
              </div>
              {parts.length === 0 ? <p className="nxmv-hint">ยังไม่มีรายการอะไหล่</p> : (
                <div className="nxmv-prs">
                  {parts.map((p, i) => {
                    const line = computeLineTotal(Math.max(1, num(p.quantity)), num(p.unitPrice));
                    return closed ? (
                      <div key={i} className="nxmv-pr ro"><span className="n">{p.name}</span><span className="r"><i>จำนวน</i>{p.quantity}</span><span className="r"><i>ราคา/หน่วย</i>{num(p.unitPrice).toLocaleString("th-TH")}</span><span className="r"><i>รวม</i>{line.toLocaleString("th-TH")}</span><span /></div>
                    ) : (
                      <div key={i} className="nxmv-pr">
                        <input className="nxmv-in n" value={p.name} maxLength={200} onChange={(e) => setPart(i, { name: e.target.value })} placeholder="ชื่ออะไหล่" aria-label={`ชื่ออะไหล่ รายการที่ ${i + 1}`} />
                        <label><i>จำนวน</i><input className="nxmv-in r" type="number" inputMode="numeric" min={1} value={p.quantity} onChange={(e) => setPart(i, { quantity: Number(e.target.value) })} aria-label={`จำนวน รายการที่ ${i + 1}`} /></label>
                        <label><i>ราคา/หน่วย</i><input className="nxmv-in r" type="number" inputMode="decimal" min={0} value={p.unitPrice} onChange={(e) => setPart(i, { unitPrice: Number(e.target.value) })} aria-label={`ราคาต่อหน่วย รายการที่ ${i + 1}`} /></label>
                        <span className="r t"><i>รวม</i>{line.toLocaleString("th-TH")}</span>
                        <button type="button" className="nxmv-ic" aria-label={`ลบรายการอะไหล่ที่ ${i + 1}${p.name ? ` ${p.name}` : ""}`} onClick={() => setParts((x) => x.filter((_, idx) => idx !== i))}><Trash2 aria-hidden="true" /></button>
                      </div>
                    );
                  })}
                </div>
              )}
              {!closed && (
                <div className="nxmv-fld">
                  <label htmlFor="nxmv-labor">ค่าแรง (บาท)</label>
                  <input id="nxmv-labor" className="nxmv-in" type="number" inputMode="decimal" min={0} value={laborCost} onChange={(e) => setLaborCost(e.target.value)} />
                </div>
              )}
              <div className="nxmv-tot">
                <div><span>ค่าอะไหล่</span><span>{formatCurrency(partsCost)}</span></div>
                <div><span>ค่าแรง</span><span>{formatCurrency(labor)}</span></div>
                <div className="sum"><span>รวมทั้งหมด</span><b>{formatCurrency(total)}</b></div>
              </div>
              {total > 0 && (
                <div className="nxmv-exp">
                  <span className="nxrp-pill" style={vars({ "--c": expenseContext.existingExpense ? TONE.ok : TONE.warn })}>
                    {expenseContext.existingExpense ? `ออกใบเบิกจ่ายแล้ว ${expenseContext.existingExpense.docNo}` : "ยังไม่ออกใบเบิกจ่าย"}
                  </span>
                  <CreateExpenseFromVisitButton
                    ctx={expenseContext}
                    prefill={{
                      visitId: visit.id, assetId: assetDbId,
                      title: `ค่าซ่อมช่างเข้าซ่อมบำรุง (on-site) ${visit.assetId} · ${visit.visitNo}`,
                      date: visit.completedDate ?? rounds[rounds.length - 1]?.visitDate ?? visit.visitDate,
                      vendorName: visit.vendorName, baseAmount: total,
                    }}
                    renderTrigger={(openDialog) => (
                      <button type="button" className="nxr-btn" onClick={openDialog}><Receipt aria-hidden="true" />{expenseContext.existingExpense ? "สร้างใบเบิกจ่ายเพิ่ม" : "สร้างใบเบิกจ่ายจากใบงานนี้"}</button>
                    )}
                  />
                </div>
              )}
            </section>

            <section className="nxmv-panel nxmv-box" aria-label="ข้อมูลใบงาน">
              <div className="nxmv-boxh">
                <h2>ข้อมูลใบงาน</h2>
                {!closed && <button type="button" className="nxr-btn" onClick={() => setEditHeader(true)}><Pencil aria-hidden="true" />แก้ไข</button>}
              </div>
              <dl className="nxmv-kv">
                <div><dt>ร้าน / บริษัท</dt><dd>{visit.vendorName ?? "ยังไม่ระบุ"}</dd></div>
                <div><dt>ประเภทงาน</dt><dd>{VISIT_KIND_LABEL[visit.kind]}</dd></div>
                <div><dt>วันจบงาน</dt><dd>{visit.completedDate ? shortDateYear(dateKeyOf(visit.completedDate)) : "ยังไม่จบงาน"}</dd></div>
              </dl>
              <p className="nxmv-hint">บันทึกโดย {visit.createdByName ?? visit.createdByEmail ?? "ไม่ทราบ"} · {formatDateTime(visit.createdAt)}</p>
            </section>

            <section className="nxmv-panel nxmv-box" aria-label="การจัดการอื่น">
              <h2>การจัดการอื่น</h2>
              {!closed && wait.action.key !== "close" && (
                <div className="nxmv-set">
                  <span>ปิดงานตอนนี้<small>ปิดได้แม้รอบล่าสุดยังลงไม่ครบ ยอดรวมที่บันทึกคือ {formatCurrency(total)}</small></span>
                  <button type="button" className="nxr-btn" disabled={pending} onClick={complete}>ปิดงาน</button>
                </div>
              )}
              {!closed && (
                <div className="nxmv-set">
                  <span>ยกเลิกงาน<small>ใบงานเปลี่ยนเป็นสถานะยกเลิก ไม่นับเป็นครั้งซ่อม</small></span>
                  <button type="button" className="nxr-btn" disabled={pending} onClick={cancel}>ยกเลิกงาน</button>
                </div>
              )}
              <div className="nxmv-set">
                <span>ลบใบงาน<small>ย้ายไปถังขยะพร้อมรอบ ลายเซ็น และค่าใช้จ่าย กู้คืนได้ที่ตั้งค่า</small></span>
                <button type="button" className="nxr-btn dng" disabled={pending} onClick={remove}><Trash2 aria-hidden="true" />ลบใบงาน</button>
              </div>
            </section>
          </div>
        </div>

        {dirty && (
          <div className="nxmv-save nx-still" role="status">
            <span>มีการแก้ไขสรุปงานหรือค่าใช้จ่ายที่ยังไม่บันทึก</span>
            <button type="button" className="nxr-btn pri" disabled={pending} onClick={save}>{pending ? "กำลังบันทึก…" : "บันทึกรายละเอียด"}</button>
          </div>
        )}
      </div>

      <VisitStepDialog key={step ? `${step.action}-${step.rounds[step.rounds.length - 1]?.id ?? 0}` : "none"} request={step} onClose={() => setStep(null)} />
      {editRound && <RoundDialog key={editRound.id} visitId={visit.id} round={editRound} roundNo={editRound.roundNo} defaultDate={todayKey} onClose={() => setEditRound(null)} />}
      {editHeader && <VisitHeaderDialog visit={visit} vendorNames={vendorNames} onClose={() => setEditHeader(false)} />}
      {confirmDialog}
    </div>
  );
}
