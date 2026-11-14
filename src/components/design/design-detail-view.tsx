"use client";

import { DateTimePicker } from "@/components/ui/time-picker";
import { ImagePopupLink } from "@/components/ui/image-popup-link";
import { viewerImages } from "@/lib/image-viewer.pure";
import { useState, type CSSProperties, type ReactNode } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Check, Play, Eye, Send, CirclePause, RotateCcw, QrCode, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogFooter, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useConfirm, usePrompt } from "@/components/ui/use-confirm";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import { fmtBusinessMinutes } from "@/lib/business-minutes-format";
import { formatTrackToken } from "@/lib/track-token";
import { DESIGN_NEXT, DESIGN_STEPS, DESIGN_TONE, dueInfo, isOpenDesignStatus, type DesignActionKey, type DesignPauseDto, type DesignRow } from "@/lib/design/view";
import { assignDesignRequest, cancelDesignRequest, deleteDesignRequest, editDesignPause } from "@/lib/actions/design-requests";
import { NX_DIALOG, useDesignActions, type DesignStaff } from "./design-actions";
import { StatusBadge } from "./design-list-view";
import { RequestRatingQrDialog, Stars } from "@/components/service-desk/request-rating-qr-dialog";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "./nx-design.css";

export type DesignDetail = DesignRow & {
  trackToken: string | null;
  /** คะแนนจากผู้ขอ (ให้ได้ที่ /track-design หลังส่งงาน) — เดิมเก็บไว้แต่ไม่เคยแสดงฝั่งเจ้าหน้าที่ */
  rating: number | null;
  ratingComment: string | null;
  ratedAt: string | null;
  description: string;
  sizeSpec: string | null;
  quantity: number | null;
  channel: string | null;
  attachments: { path: string; url: string | null }[];
  deliverables: string[];
  pauses: DesignPauseDto[];
};

const ICON: Record<DesignActionKey, ReactNode> = {
  accept: <Check aria-hidden="true" />, start: <Play aria-hidden="true" />, review: <Eye aria-hidden="true" />,
  deliver: <Send aria-hidden="true" />, pause: <CirclePause aria-hidden="true" />, back: <RotateCcw aria-hidden="true" />, resume: <Play aria-hidden="true" />,
};
const TONE_VAR = { crit: "var(--nx-crit)", warn: "var(--nx-warn)", ok: "var(--nx-ok)", "": "var(--nx-text)" } as const;

/** datetime-local ↔ ISO ตามเวลาของเครื่องผู้ใช้ (ช่องนี้กรอกโดยคนที่นั่งอยู่หน้าจอ ไม่ได้เรนเดอร์ฝั่ง server) */
function toLocalInput(iso: string): string {
  const d = new Date(iso), p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function DesignDetailView({ job, staff, currentEmail, serverNow, canEdit, canDelete }: {
  job: DesignDetail; staff: DesignStaff[]; currentEmail: string | null; serverNow: string; canEdit: boolean; canDelete: boolean;
}) {
  const router = useRouter();
  const { run, exec, pending, dialogs } = useDesignActions({ staff, currentEmail });
  const { prompt, dialog: promptDialog } = usePrompt();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [editPause, setEditPause] = useState<DesignPauseDto | null>(null);
  const [copied, setCopied] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);

  const open = isOpenDesignStatus(job.status);
  const paused = job.status === "waiting_info";
  const delivered = job.status === "delivered";
  const di = dueInfo(job);
  const tone = job.status === "cancelled" ? "var(--nx-muted)" : DESIGN_TONE[job.status];
  // หยุดรอข้อมูลไม่ใช่ขั้นบนราง — แสดงที่ขั้น "กำลังทำ" พร้อมคำว่าหยุดรออยู่ (ระบบกลับไปขั้นนี้เมื่อกดทำงานต่อ)
  const railKey = paused ? "in_progress" : job.status === "cancelled" ? "new" : job.status;
  const current = DESIGN_STEPS.findIndex((s) => s.key === railKey);
  const timeOf: Partial<Record<string, string | null>> = { new: job.createdAt, accepted: job.acceptedAt, delivered: job.deliveredAt };
  const actions = canEdit ? DESIGN_NEXT[job.status] : [];

  const big = delivered ? di.text : job.status === "cancelled" ? "ยกเลิกแล้ว" : di.text;
  const quiet = !open || !job.dueKey;

  // แท่งเวลา: แจ้งงาน → (ส่งจริง | กำหนดส่งจริง | ตอนนี้ แล้วแต่อันไหนไกลกว่า)
  const t0 = Date.parse(job.createdAt);
  const nowMs = Date.parse(serverNow);
  const dueMs = job.dueKey ? Date.parse(`${job.dueKey}T10:00:00Z`) : null; // 17:00 น. เวลาไทย
  const t1 = job.deliveredAt ? Date.parse(job.deliveredAt) : Math.max(nowMs, dueMs ?? 0);
  const span = Math.max(1, t1 - t0);
  const pos = (ms: number) => `${Math.max(0, Math.min(100, ((ms - t0) / span) * 100))}%`;
  const doneMs = job.deliveredAt ? Date.parse(job.deliveredAt) : nowMs;

  async function copyTrack() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/track-design/${job.trackToken}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch { toast.error(`คัดลอกไม่ได้ รหัสติดตามคือ ${job.trackToken}`); }
  }
  async function onCancel() {
    const reason = await prompt({ title: "ยกเลิกงาน", label: "เหตุผลที่ยกเลิก", placeholder: "เช่น ผู้ขอยกเลิกเอง" });
    if (reason == null) return;
    exec(job.id, () => cancelDesignRequest(job.id, reason), "ยกเลิกงานแล้ว");
  }
  async function onDelete() {
    const ok = await confirm({
      title: "ลบคำร้องนี้?",
      description: `"${job.title}" จะถูกย้ายไปถังขยะ กู้คืนได้ที่ ตั้งค่า → ถังขยะ ใช้สำหรับใบที่คีย์ผิดหรือใบทดสอบเท่านั้น`,
      confirmLabel: "ลบ", tone: "destructive",
    });
    if (!ok) return;
    exec(job.id, () => deleteDesignRequest(job.id), "ย้ายไปถังขยะแล้ว", () => router.push("/design"));
  }

  return (
    <div className="nxr nxg">
      <div className="nxr-wrap nx-enter nxr-detail">
        <div className="nxr-dhead">
          <Link href="/design" className="nxr-link"><ArrowLeft aria-hidden="true" />กลับรายการงาน</Link>
          <span className="no" translate="no">{job.requestNo}</span>
        </div>

        <div className="nxr-title">
          <small>งานที่ขอ</small>
          <h1>{job.title}</h1>
          <div>
            <StatusBadge status={job.status} />
            <span className="nxr-tag strong">{job.workType}</span>
            {job.late && <span className="nxr-tag sig" style={{ "--c": "var(--nx-crit)" } as CSSProperties}>{di.text}</span>}
            {paused && job.pauses.length > 0 && (
              <span className="nxr-tag sig" style={{ "--c": "var(--nx-warn)" } as CSSProperties}>หยุดนาฬิกาตั้งแต่ {formatDateTime(job.pauses[job.pauses.length - 1].startedAt)}</span>
            )}
          </div>
        </div>

        <dl className="nxr-info">
          <div><dt>ผู้ขอ</dt><dd>{job.requesterName}</dd></div>
          {job.department && <div><dt>แผนก</dt><dd>{job.department}</dd></div>}
          <div><dt>แจ้งเมื่อ</dt><dd>{formatDateTime(job.createdAt)}</dd></div>
          {job.sizeSpec && <div><dt>ขนาด / สเปค</dt><dd>{job.sizeSpec}</dd></div>}
          {job.quantity != null && <div><dt>จำนวน</dt><dd>{job.quantity}</dd></div>}
          {job.channel && <div><dt>ใช้ที่ไหน</dt><dd>{job.channel}</dd></div>}
          {job.trackToken && (
            <div>
              <dt>รหัสติดตามของผู้ขอ</dt>
              <dd className="code"><span translate="no">{formatTrackToken(job.trackToken)}</span><button type="button" onClick={copyTrack}>{copied ? "คัดลอกแล้ว" : "คัดลอกลิงก์"}</button></dd>
            </div>
          )}
        </dl>

        <div className="nxr-dt">
          <section className="nx-card stage">
            <h2>ขั้นของงาน</h2>
            <div className={cn("nxr-rail", delivered && "done")}
              style={{ "--c": tone, "--n": DESIGN_STEPS.length, "--f": `${(Math.max(0, current) / (DESIGN_STEPS.length - 1)) * 100}%` } as CSSProperties}>
              <div className="track" aria-hidden="true"><span className="fill" /></div>
              <ol>
                {DESIGN_STEPS.map((s, i) => {
                  const state = i < current ? "ok" : i === current ? "now" : "";
                  const at = timeOf[s.key];
                  return (
                    <li key={s.key} className={state} aria-current={i === current ? "step" : undefined}>
                      <i aria-hidden="true" />
                      <div className="lab">
                        <b>{s.label}</b>
                        <span>
                          {at ? formatDateTime(at)
                            : state === "ok" ? "ผ่านแล้ว"
                            : state === "now" ? (job.status === "cancelled" ? "ยกเลิกแล้ว" : paused ? "หยุดรอข้อมูลอยู่" : "ตอนนี้อยู่ขั้นนี้")
                            : "ยังไม่ถึง"}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>

            <div className="nxr-acts">
              {actions.length > 0 ? (
                <>
                  <p><b>ขั้นถัดไป</b> กดปุ่มที่ตรงกับสิ่งที่เกิดขึ้นจริง ระบบจะย้ายขั้นของงานให้</p>
                  {actions.map((a, i) => (
                    <button key={a.key} type="button" className={cn("nxr-do", i === 0 && "pri")} disabled={pending} onClick={() => run(a.key, job)}>
                      <span className="ic">{ICON[a.key]}</span>
                      <span><b>{a.full}</b><span className="d">{a.desc}</span></span>
                      <span className="go" aria-hidden="true" />
                    </button>
                  ))}
                </>
              ) : (
                <p>{delivered ? `ส่งงานแล้วเมื่อ ${formatDateTime(job.deliveredAt)}` : job.status === "cancelled" ? "งานนี้ถูกยกเลิก" : "คุณไม่มีสิทธิ์แก้ไขงานนี้"}</p>
              )}
            </div>
          </section>

          <div className={cn("nxr-side nxg-side1", delivered && "nxg-side2")}>
            {/* คะแนนจากผู้ขอ — แบบ A docs/mockups/performance-rating.html · ให้คะแนนได้เฉพาะงานที่ส่งแล้ว (api/track-design/[token]/rate) */}
            {delivered && (
              <section className="nx-card">
                <h2>คะแนนจากผู้ขอ</h2>
                {job.rating != null ? (
                  <div className="nxg-rate">
                    <Stars value={job.rating} size="lg" />
                    <div className="v">{job.rating} / 5{job.ratedAt && ` · ให้คะแนนเมื่อ ${formatDateTime(job.ratedAt)}`}</div>
                    {job.ratingComment ? <q>{job.ratingComment}</q> : <p className="nx-note">ผู้ขอไม่ได้เขียนความเห็น</p>}
                  </div>
                ) : (
                  <div className="nxg-rate">
                    <p className="nx-note">ผู้ขอยังไม่ได้ให้คะแนน · ส่งลิงก์ติดตามงานหรือให้สแกน QR เพื่อให้คะแนนได้</p>
                    {job.trackToken && (
                      <div className="acts">
                        <button type="button" className="nxr-btn" onClick={() => setQrOpen(true)}><QrCode aria-hidden="true" />QR ให้คะแนน</button>
                        <button type="button" className="nxr-btn" onClick={copyTrack}><Copy aria-hidden="true" />{copied ? "คัดลอกแล้ว" : "คัดลอกลิงก์"}</button>
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}
            <section className="nx-card">
              <h2>กำหนดส่งและผู้รับผิดชอบ</h2>
              <div className={cn("nxr-slabig", quiet && "quiet")} style={{ "--c": TONE_VAR[di.tone] } as CSSProperties}>{big}</div>
              <div className="nxg-span" aria-hidden="true">
                <div className="nxg-spanbar">
                  <i className="run" style={{ left: 0, width: pos(doneMs) }} />
                  {job.pauses.map((p) => {
                    const s = Date.parse(p.startedAt), e = p.endedAt ? Date.parse(p.endedAt) : doneMs;
                    return <i key={p.id} className="pau" style={{ left: pos(s), width: `calc(${pos(e)} - ${pos(s)})` }} />;
                  })}
                  {open && <i className="now" style={{ left: pos(nowMs) }} />}
                </div>
                <div className="nxg-spanax">
                  <span>แจ้ง {formatDate(job.createdAt)}</span>
                  <span>{job.deliveredAt ? `ส่ง ${formatDate(job.deliveredAt)}` : dueMs && dueMs > nowMs ? `กำหนด ${formatDate(job.dueKey)}` : "ตอนนี้"}</span>
                </div>
              </div>
              <dl className="nxr-kv">
                <div><dt>ผู้ขออยากได้</dt><dd>{formatDate(job.requestedKey)}</dd></div>
                <div><dt>วันที่ยืนยันส่ง</dt><dd>{job.committedKey ? formatDate(job.committedKey) : <span className="nxg-none">ยังไม่ยืนยัน</span>}</dd></div>
                {job.pausedMinutes > 0 && job.dueKey && (
                  <>
                    <div><dt>หยุดนาฬิการวม</dt><dd>{job.pausedMinutes < 1 ? "น้อยกว่า 1 นาที" : fmtBusinessMinutes(job.pausedMinutes, job.minutesPerDay)}</dd></div>
                    <div><dt>กำหนดส่งจริง</dt><dd className="warn">{formatDate(job.dueKey)}</dd></div>
                  </>
                )}
                {job.deliveredAt && <div><dt>ส่งจริง</dt><dd className={di.tone || undefined}>{formatDateTime(job.deliveredAt)}</dd></div>}
              </dl>
              <div className="nxg-ctl2">
                <Field label="ผู้รับผิดชอบ">
                  <Select key={job.assignedToEmail ?? ""} defaultValue={job.assignedToEmail ?? ""} disabled={pending || !canEdit}
                    onChange={(e) => exec(job.id, () => assignDesignRequest(job.id, e.target.value || null), "เปลี่ยนผู้รับผิดชอบแล้ว")}>
                    <option value="">ยังไม่มอบหมาย</option>
                    {staff.map((s) => <option key={s.email} value={s.email}>{s.fullName}</option>)}
                    {job.assignedToEmail && !staff.some((s) => s.email === job.assignedToEmail) && <option value={job.assignedToEmail}>{job.assigneeName}</option>}
                  </Select>
                </Field>
                {canEdit && open && job.committedKey
                  ? <button type="button" className="nxr-btn nxg-dbtn" disabled={pending} onClick={() => run("due", job)}>แก้วันที่ยืนยันส่ง</button>
                  : <span />}
              </div>
            </section>
          </div>
        </div>

        <div className="nxr-dt">
          <section className="nx-card">
            <h2>รายละเอียดงาน</h2>
            <p className="nxg-desc">{job.description || "ผู้ขอไม่ได้ระบุรายละเอียดเพิ่ม"}</p>
            {job.attachments.some((a) => a.url) && (
              <>
                <h2>ไฟล์อ้างอิงจากผู้ขอ</h2>
                <div className="nxr-shots" aria-label="ไฟล์อ้างอิง">
                  {job.attachments.map((a, i) => a.url && (
                    <ImagePopupLink key={a.path} href={a.url} images={viewerImages(job.attachments)}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={a.url} alt={`ไฟล์อ้างอิง ${i + 1}`} />
                    </ImagePopupLink>
                  ))}
                </div>
              </>
            )}
            {job.deliverables.length > 0 && (
              <>
                <h2>ไฟล์ที่ส่งมอบ</h2>
                <ul className="nxg-files">{job.deliverables.map((f, i) => <li key={i}>{f}</li>)}</ul>
              </>
            )}
          </section>

          <section className="nx-card">
            <h2>ประวัติหยุดนาฬิกา</h2>
            {job.pauses.length > 0 ? (
              <>
                <ul className="nxg-pauses">
                  {job.pauses.map((p) => (
                    <li key={p.id}>
                      <b>{p.reason}</b>
                      <em className={p.endedAt ? undefined : "open"}>{formatDateTime(p.startedAt)} → {p.endedAt ? formatDateTime(p.endedAt) : "ยังหยุดอยู่"}</em>
                      <p>{p.note} · {p.byName}</p>
                      {canEdit && p.endedAt && <button type="button" className="nxr-btn" onClick={() => setEditPause(p)}>แก้เวลา</button>}
                    </li>
                  ))}
                </ul>
                <p className="nx-note">เวลาที่หยุดไม่นับเป็นความล่าช้า กำหนดส่งถูกเลื่อนตามเวลาทำการที่หยุด (นับได้สูงสุด 10 วันทำการต่อครั้ง)</p>
              </>
            ) : (
              <p className="nx-note">ยังไม่เคยหยุดนาฬิกา · ใช้เมื่อทำต่อไม่ได้เพราะรอข้อมูลจากผู้ขอ เวลาที่รอจะไม่นับเป็นความล่าช้า</p>
            )}
          </section>
        </div>

        {(canEdit || canDelete) && (
          <details className="nx-card nxr-other">
            <summary><b>การจัดการอื่น</b><span>ยกเลิกงาน · ลบคำร้อง</span></summary>
            <div className="in">
              {canEdit && open && (
                <div className="nxr-set">
                  <div><b>ยกเลิกงาน</b><span>ใช้เมื่อผู้ขอไม่ต้องการงานนี้แล้ว ต้องระบุเหตุผล งานที่ยกเลิกไม่นับใน KPI</span></div>
                  <div className="ctl"><Button variant="outline" disabled={pending} onClick={onCancel}>ยกเลิกงานนี้</Button></div>
                </div>
              )}
              {canDelete && (
                <div className="nxr-set">
                  <div><b>ลบคำร้อง</b><span>สำหรับใบที่คีย์ผิดหรือใบทดสอบ ย้ายไปถังขยะ กู้คืนได้ที่ ตั้งค่า → ถังขยะ</span></div>
                  <div className="ctl"><Button variant="outline" className="nxr-danger" disabled={pending} onClick={onDelete}>ลบคำร้องนี้</Button></div>
                </div>
              )}
            </div>
          </details>
        )}
      </div>

      {dialogs}
      <Dialog open={editPause != null} onOpenChange={(v) => { if (!v) setEditPause(null); }}>
        <DialogContent className={NX_DIALOG}>
          {editPause && (
            <EditPauseForm key={editPause.id} pause={editPause} pending={pending} onCancel={() => setEditPause(null)}
              onSubmit={(s, e, note) => exec(job.id, () => editDesignPause(editPause.id, { startedAt: s, endedAt: e, note }), "แก้ไขช่วงหยุดแล้ว", () => setEditPause(null))} />
          )}
        </DialogContent>
      </Dialog>
      {job.trackToken && (
        <RequestRatingQrDialog open={qrOpen} onOpenChange={setQrOpen} requestNo={job.requestNo} trackToken={job.trackToken} trackPath="/track-design"
          reporterFirstName={job.requesterName.trim().split(/\s+/)[0] ?? ""}
          rating={job.rating != null ? { value: job.rating, comment: job.ratingComment } : null} />
      )}
      {promptDialog}
      {confirmDialog}
    </div>
  );
}

function EditPauseForm({ pause, pending, onSubmit, onCancel }: {
  pause: DesignPauseDto; pending: boolean; onSubmit: (startedAt: string, endedAt: string | null, note: string) => void; onCancel: () => void;
}) {
  const [startedAt, setStartedAt] = useState(toLocalInput(pause.startedAt));
  const [endedAt, setEndedAt] = useState(pause.endedAt ? toLocalInput(pause.endedAt) : "");
  const [note, setNote] = useState(pause.note);
  const [errors, setErrors] = useState<{ startedAt?: string; note?: string }>({});
  function submit() {
    const e: typeof errors = {};
    if (!startedAt) e.startedAt = "ระบุเวลาเริ่มหยุด";
    if (!note.trim()) e.note = "กรอกรายละเอียดของช่วงหยุด";
    setErrors(e);
    if (e.startedAt || e.note) return;
    onSubmit(new Date(startedAt).toISOString(), endedAt ? new Date(endedAt).toISOString() : null, note.trim());
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>แก้ไขช่วงหยุดนาฬิกา</DialogTitle>
        <DialogDescription>ใช้เมื่อบันทึกเวลาผิด ช่วงเวลาต้องไม่ทับกับช่วงหยุดอื่นของงานเดียวกัน</DialogDescription>
      </DialogHeader>
      <Field label="เริ่มหยุด" required error={errors.startedAt}>
        <DateTimePicker value={startedAt} onChange={(nv: string) => setStartedAt(nv)} quick="past" />
      </Field>
      <Field label="ทำงานต่อ">
        <DateTimePicker value={endedAt} onChange={(nv: string) => setEndedAt(nv)} quick="past" />
      </Field>
      <Field label="รายละเอียดของช่วงหยุด" required error={errors.note} hint="ข้อความนี้แทนของเดิม ถ้าแก้เวลาให้เติมเหตุผลที่แก้ไว้ท้ายข้อความ">
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" className="!h-11 px-5" onClick={onCancel} disabled={pending}>ยกเลิก</Button>
        <Button type="button" className="!h-11 px-5" loading={pending} onClick={submit}>บันทึก</Button>
      </DialogFooter>
    </>
  );
}
