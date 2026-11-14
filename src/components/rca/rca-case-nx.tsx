"use client";

import { Select } from "@/components/ui/select";
import { ImagePopupLink } from "@/components/ui/image-popup-link";
import { viewerImages } from "@/lib/image-viewer.pure";
import { useMemo, useState, useTransition, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowUpRight, ChevronLeft, CircleCheck, Circle, FileText, Pencil, Plus, Trash2, Undo2, X } from "lucide-react";
import { useConfirm, usePrompt } from "@/components/ui/use-confirm";
import { CapaStepButton, type CapaStepAction } from "@/components/rca/capa-step";
import { CapaFormDialog, type CapaFormValue } from "@/components/rca/capa-form-dialog";
import { CaseTransitionDialog, type CaseTransitionKind } from "@/components/rca/case-transition-dialog";
import { RcaAxis, TONE_COLOR } from "@/components/rca/rca-parts";
import { usePageExitGuard } from "@/hooks/use-page-exit-guard";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import { focusFirstError } from "@/lib/focus-first-error";
import { CAPA_KIND_META, CAPA_STATUS_META, RCA_STATUS_META } from "@/lib/rca/status";
import { RCA_LIMITS, listCauses } from "@/lib/rca/rca.pure";
import { capaDueNote, caseBlocker, caseChecklist, caseStage, daysBetweenKeys, groupActionsByCause, repeatAxisRange } from "@/lib/rca/rca-view.pure";
import { deleteRcaCase, saveRcaAnalysis, transitionCapaAction, transitionRcaCase } from "@/lib/actions/rca";
import { removeCapaAttachment } from "@/lib/actions/media";
import type { RcaCaseDetail } from "@/lib/rca-query";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "./nx-rca.css";

type Props = {
  data: RcaCaseDetail;
  owners: { email: string; name: string }[];
  /** หมวดก้างปลาจากตั้งค่า RCA */
  categories: string[];
  fileUrls: Record<string, string>;
  meEmail: string | null;
  isAdmin: boolean;
  /** ช่วงเฝ้าดูหลังปิดเรื่อง และช่วงที่นับการซ่อมซ้ำ (วัน) จากตั้งค่า RCA */
  watchDays: number;
  repeatWindowDays: number;
};
type Action = RcaCaseDetail["actions"][number];
type Draft = { title: string; problem: string; ownerEmail: string; whys: { question: string; answer: string }[]; fishbone: Record<string, string>; rootCause: string };

const CASE_COLOR: Record<RcaCaseDetail["status"], string> = { analyzing: "var(--nx-warn)", actioning: "var(--nx-info)", closed: "var(--nx-ok)", cancelled: "var(--nx-muted)" };
const linesOf = (text: string) => text.split("\n").map((s) => s.trim()).filter(Boolean);

function toDraft(d: RcaCaseDetail, categories: string[]): Draft {
  const fb: Record<string, string> = {};
  for (const c of categories) fb[c] = (d.fishbone[c] ?? []).join("\n");
  // หมวดที่เคยบันทึกไว้แต่ถูกลบออกจากตั้งค่าแล้ว ยังต้องแสดง (เก็บชื่อหมวด ณ ตอนบันทึก)
  for (const [k, v] of Object.entries(d.fishbone)) if (!(k in fb)) fb[k] = v.join("\n");
  return {
    title: d.title, problem: d.problem, ownerEmail: d.ownerEmail,
    whys: d.whys.length > 0 ? d.whys.map((w) => ({ ...w })) : [{ question: "ทำไมจึงเกิดปัญหานี้?", answer: "" }],
    fishbone: fb, rootCause: d.rootCause ?? "",
  };
}
function capaColor(a: Action): string {
  if (a.status === "verified") return "var(--nx-ok)";
  if (a.status === "done_pending_verify") return "var(--nx-warn)";
  if (a.overdue) return "var(--nx-crit)";
  return a.status === "in_progress" ? "var(--nx-info)" : "var(--nx-muted)";
}

/**
 * หน้าเรื่อง RCA (ธีม nx) — แบบที่อนุมัติ: docs/mockups/rca-nx-minimal-b.html (แท็บ "หน้าเรื่อง")
 * โต๊ะทำงานวิเคราะห์: ขั้นของเรื่อง + สิ่งที่ขั้นถัดไปต้องการ → ปัญหา → สายคำถาม "ทำไม" ที่จบที่สาเหตุราก → ผังก้างปลา
 * คู่กับ สาเหตุ → มาตรการ (เห็นว่าสาเหตุไหนยังไม่มีมาตรการ) · การวิเคราะห์แก้ในที่แล้วกดบันทึกครั้งเดียว (แถบบันทึกลอยเมื่อมีการแก้ไข)
 * กติกาเปลี่ยนขั้นจริงอยู่ฝั่ง server (assessCaseTransition/assessActionTransition) — รายการ "จะ…ได้เมื่อ" อ่านกติกาเดียวกันมาบอกล่วงหน้า
 */
export function RcaCaseNx({ data, owners, categories, fileUrls, meEmail, isAdmin, watchDays, repeatWindowDays }: Props) {
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [transition, setTransition] = useState<CaseTransitionKind | null>(null);
  const [pending, start] = useTransition();
  const [saving, startSave] = useTransition();
  const locked = data.status === "closed" || data.status === "cancelled";

  const [baseline, setBaseline] = useState(() => JSON.stringify(toDraft(data, categories)));
  const [draft, setDraft] = useState<Draft>(() => toDraft(data, categories));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [bone, setBone] = useState<string | null>(null);
  const [editing, setEditing] = useState<CapaFormValue | null>(null);
  const [addFor, setAddFor] = useState<{ cause: string; seq: number } | null>(null);
  const dirty = !locked && JSON.stringify(draft) !== baseline;
  const exitDialog = usePageExitGuard(dirty);

  const fishbone = useMemo(() => Object.fromEntries(Object.entries(draft.fishbone).map(([k, v]) => [k, linesOf(v)])), [draft.fishbone]);
  const causes = useMemo(() => listCauses(draft.whys.map((w) => ({ question: w.question, answer: w.answer.trim() })).filter((w) => w.answer), fishbone), [draft.whys, fishbone]);
  const { groups, uncovered } = useMemo(() => groupActionsByCause(data.actions, causes), [data.actions, causes]);

  const liveActions = data.actions.filter((a) => a.status !== "cancelled");
  const verified = liveActions.filter((a) => a.status === "verified").length;
  const stage = caseStage({ status: data.status, closedDateKey: data.closedDateKey }, data.todayKey, watchDays);
  const blocker = caseBlocker({
    status: data.status, hasRootCause: !!data.rootCause?.trim(), actions: liveActions.map((a) => ({ status: a.status, overdue: a.overdue })),
    closedDateKey: data.closedDateKey, recurred: data.recurredAfterClose || data.recurrences.length > 0,
  }, data.todayKey, watchDays);
  const checklist = caseChecklist({ status: data.status, hasRootCause: !!data.rootCause?.trim(), actionStatuses: data.actions.map((a) => a.status) });

  function save() {
    const errs: Record<string, string> = {};
    if (!draft.title.trim()) errs.title = "กรอกชื่อเรื่อง";
    if (!draft.problem.trim()) errs.problem = "อธิบายปัญหาที่เกิดขึ้น";
    setErrors(errs);
    if (focusFirstError(errs)) return;
    startSave(async () => {
      const r = await saveRcaAnalysis(data.id, {
        title: draft.title, problem: draft.problem, ownerEmail: draft.ownerEmail,
        whys: draft.whys, rootCause: draft.rootCause.trim() || null, fishbone,
      });
      if (!r.ok) { toast.error(r.error); return; }
      toast.success("บันทึกการวิเคราะห์แล้ว");
      setBaseline(JSON.stringify(draft));
      router.refresh();
    });
  }
  function confirmRoot() {
    if (dirty) { toast.error("บันทึกการวิเคราะห์ก่อน แล้วค่อยยืนยันสาเหตุราก"); return; }
    start(async () => {
      const r = await transitionRcaCase(data.id, "actioning", {});
      if (!r.ok) { toast.error(r.error); return; }
      toast.success("ยืนยันสาเหตุรากแล้ว เริ่มดำเนินมาตรการ");
      router.refresh();
    });
  }
  async function remove() {
    const ok = await confirm({ title: "ลบเรื่อง RCA นี้?", description: `"${data.title}" จะถูกย้ายไปถังขยะ (กู้คืนได้จาก /settings/trash)`, confirmLabel: "ลบ", tone: "destructive" });
    if (!ok) return;
    const r = await deleteRcaCase(data.id);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success("ลบเรื่องแล้ว");
    router.push("/rca");
  }
  const setWhy = (i: number, k: "question" | "answer", v: string) => setDraft((d) => ({ ...d, whys: d.whys.map((w, j) => (j === i ? { ...w, [k]: v } : w)) }));

  const links = [
    data.assetKey && { href: `/assets/item/${data.assetKey}`, label: data.assetLabel ?? data.assetKey },
    data.repairTicket && { href: `/repairs/${data.repairTicket.ticketNo}`, label: `ใบซ่อม ${data.repairTicket.ticketNo}` },
    data.repairRequest && { href: `/repairs/requests/${data.repairRequest.id}`, label: `คำร้อง ${data.repairRequest.requestNo}` },
    data.incident && { href: `/incidents/${data.incident.id}`, label: `เหตุขัดข้อง: ${data.incident.title}` },
    data.parentCase && { href: `/rca/${data.parentCase.caseNo}`, label: `เกิดซ้ำหลังเรื่อง ${data.parentCase.caseNo}` },
    ...data.recurrences.map((r) => ({ href: `/rca/${r.caseNo}`, label: `เรื่องที่เกิดซ้ำ ${r.caseNo}` })),
  ].filter(Boolean) as { href: string; label: string }[];

  // ── ขั้นของเรื่อง ──
  const STAGES = ["วิเคราะห์สาเหตุ", "ดำเนินมาตรการ", "ปิดเรื่อง", `เฝ้าดู ${watchDays} วัน`];
  const nowIdx = stage === "analyzing" ? 0 : stage === "actioning" ? 1 : stage === "watch" ? 3 : stage === "settled" ? 4 : -1;
  const stageNote = [
    data.status === "analyzing" ? "ไล่ถามทำไมจนถึงสาเหตุราก" : "ยืนยันสาเหตุรากแล้ว",
    liveActions.length ? `ตรวจผลแล้ว ${verified} จาก ${liveActions.length} ข้อ` : "ยังไม่มีมาตรการ",
    data.closedAt ? `ปิดเมื่อ ${formatDate(data.closedAt)}` : "เฉพาะแอดมิน",
    data.closedDateKey ? (stage === "watch" ? `วันที่ ${Math.max(0, daysBetweenKeys(data.closedDateKey, data.todayKey))} จาก ${watchDays}` : "ไม่เกิดซ้ำ") : "ดูว่าเสียอีกไหม",
  ];

  // ── แกนเวลาการซ่อมของเครื่อง ──
  const range = repeatAxisRange(data.todayKey, repeatWindowDays);
  const repairsInWindow = data.repairs.filter((r) => r.dateKey >= range.fromKey && r.dateKey <= range.toKey);

  // ── ก้างปลา: ก้างบน = ครึ่งแรกของหมวด ก้างล่าง = ที่เหลือ ──
  const cats = Object.keys(draft.fishbone);
  const cols = Math.max(1, Math.ceil(cats.length / 2));
  const HEAD = 22, BODY = 100 - HEAD;
  const ribX = (i: number) => (i * BODY) / cols + 1;
  const boneBody = (cat: string) => {
    const list = fishbone[cat] ?? [];
    return (
      <>
        <b>{cat}<span>{list.length}</span></b>
        {list.length ? <ul>{list.map((x, i) => <li key={i}>{x}</li>)}</ul> : <em>ยังไม่มีสาเหตุในหมวดนี้</em>}
      </>
    );
  };
  const boneCell = (cat: string, cls: "t" | "b") => locked
    ? <div key={cat} className={cn("nxrc-bone", cls)} style={{ cursor: "default" }}>{boneBody(cat)}</div>
    : <button key={cat} type="button" className={cn("nxrc-bone", cls)} aria-pressed={bone === cat} aria-label={`แก้ไขสาเหตุหมวด ${cat}`} onClick={() => setBone(bone === cat ? null : cat)}>{boneBody(cat)}</button>;

  // ── มาตรการหนึ่งข้อ ──
  const actionCard = (a: Action) => {
    const open = a.status === "pending" || a.status === "in_progress";
    const note = capaDueNote({ status: a.status, dueDateKey: a.dueDateKey, caseStatus: data.status }, data.todayKey);
    const step: CapaStepAction = { id: a.id, title: a.title, kind: a.kind, status: a.status, ownerEmail: a.ownerEmail, successCriteria: a.successCriteria, verifyAfterDateKey: a.verifyAfterDateKey, evidenceNote: a.evidenceNote, attachmentCount: a.attachments.length };
    return (
      <article key={a.id} className="nxrc-act">
        <header>
          <span className="nxrp-pill" style={{ "--c": capaColor(a) } as CSSProperties}>{a.overdue ? "เกินกำหนด" : CAPA_STATUS_META[a.status].label}</span>
          <span style={{ fontSize: 13, color: "var(--nx-muted)" }}>{CAPA_KIND_META[a.kind].label}</span>
        </header>
        <b>{a.title}</b>
        <dl>
          <div><dt>ผู้รับผิดชอบ</dt><dd>{a.ownerName}</dd></div>
          <div><dt>กำหนดเสร็จ</dt><dd className={note?.late ? "late" : undefined}>{formatDate(a.dueDateKey)}{note ? ` · ${note.text}` : ""}</dd></div>
          {a.detail && <div className="w"><dt>รายละเอียด</dt><dd style={{ whiteSpace: "pre-wrap" }}>{a.detail}</dd></div>}
          {a.successCriteria && <div className="w"><dt>เกณฑ์ที่ถือว่าได้ผล</dt><dd>{a.successCriteria}</dd></div>}
          {a.verifyAfterDateKey && a.status !== "verified" && <div className="w"><dt>ตรวจผลได้ตั้งแต่</dt><dd>{formatDate(a.verifyAfterDateKey)}</dd></div>}
          {a.dueDateHistory.length > 0 && (
            <div className="w"><dt>เลื่อนกำหนด {a.dueDateHistory.length} ครั้ง</dt><dd>{a.dueDateHistory.map((h) => `${formatDate(h.from)} → ${formatDate(h.to)}${h.reason ? ` (${h.reason})` : ""}`).join(" · ")}</dd></div>
          )}
          {a.evidenceNote && <div className="w"><dt>หลักฐาน</dt><dd style={{ whiteSpace: "pre-wrap" }}>{a.evidenceNote}</dd></div>}
          {a.verifiedAt && <div className="w"><dt>ตรวจผลโดย</dt><dd>{a.verifiedByName ?? "-"} · {formatDate(a.verifiedAt)}{a.verifyNote ? ` · ${a.verifyNote}` : ""}</dd></div>}
          {a.selfVerified && <div className="w"><dt>ข้อสังเกต</dt><dd style={{ color: "var(--nx-warn)" }}>ตรวจผลโดยผู้ดำเนินการเอง</dd></div>}
          {a.cancelReason && <div className="w"><dt>เหตุผลที่ยกเลิก</dt><dd>{a.cancelReason}</dd></div>}
        </dl>
        {a.attachments.length > 0 && (
          <ul className="nxrc-files">
            {a.attachments.map((f) => {
              const url = fileUrls[f.filePath];
              return (
                <li key={f.id}>
                  {url ? <ImagePopupLink href={url} images={viewerImages(a.attachments.map((x) => ({ ...x, url: fileUrls[x.filePath] })))}>{f.fileName ?? "ไฟล์แนบ"}</ImagePopupLink> : <span>{f.fileName ?? "ไฟล์แนบ"}</span>}
                  {!locked && (
                    <button type="button" className="nxrc-ib" aria-label={`ลบไฟล์ ${f.fileName ?? ""}`} onClick={async () => {
                      const ok = await confirm({ title: "ลบไฟล์หลักฐานนี้?", description: f.fileName ?? "", confirmLabel: "ลบ", tone: "destructive" });
                      if (!ok) return;
                      const r = await removeCapaAttachment(f.id);
                      if (!r.ok) { toast.error(r.error); return; }
                      toast.success("ลบไฟล์แล้ว"); router.refresh();
                    }}><X aria-hidden="true" /></button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {!locked && (
          <div className="nxrc-act-a">
            <CapaStepButton action={step} meEmail={meEmail} todayKey={data.todayKey} />
            {(open || a.status === "done_pending_verify") && (
              <>
                <button type="button" className="nxrc-ib" aria-label={`แก้ไขมาตรการ ${a.title}`} title="แก้ไข" onClick={() => setEditing({
                  id: a.id, kind: a.kind, title: a.title, detail: a.detail ?? "", addressesCause: a.addressesCause ?? "", ownerEmail: a.ownerEmail,
                  dueDateKey: a.dueDateKey, successCriteria: a.successCriteria ?? "", verifyAfterDateKey: a.verifyAfterDateKey ?? "",
                })}><Pencil aria-hidden="true" /></button>
                <CapaReasonButton actionId={a.id} mode="cancel" label="ยกเลิกมาตรการ" />
              </>
            )}
            {(a.status === "verified" || a.status === "cancelled") && <CapaReasonButton actionId={a.id} mode="reopen" label="เปิดมาตรการซ้ำ" />}
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="nxr nxrp nxrc">
      <div className="nxr-wrap nx-enter">
        <Link href="/rca" className="nxrc-back"><ChevronLeft aria-hidden="true" />เรื่อง RCA ทั้งหมด</Link>
        <header className="nxrp-title">
          <div>
            <h1>{data.title}</h1>
            <p><b translate="no">{data.caseNo}</b> · {data.ownerName} · เปิดเมื่อ {formatDate(data.createdAt)} · <span className="nxrp-pill" style={{ "--c": CASE_COLOR[data.status] } as CSSProperties}>{RCA_STATUS_META[data.status].label}</span></p>
          </div>
          <div className="nxrc-head-r">
            <Link href={`/rca/${data.caseNo}/print`} className="nxr-btn"><FileText aria-hidden="true" />ใบสรุป PDF</Link>
          </div>
        </header>
        {links.length > 0 && (
          <div className="nxrc-src nx-still">
            {links.map((l) => <Link key={l.href} href={l.href}><span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{l.label}</span><ArrowUpRight aria-hidden="true" /></Link>)}
          </div>
        )}

        <section className="nx-card nxrc-rail" aria-label="ขั้นของเรื่อง">
          <ol className="nxrc-stg">
            {STAGES.map((label, i) => (
              <li key={label} className={nowIdx === i ? "now" : nowIdx > i ? "done" : undefined} aria-current={nowIdx === i ? "step" : undefined}>
                {label}<small>{stageNote[i]}</small>
              </li>
            ))}
          </ol>
          <div className="nxrc-next">
            {checklist ? (
              <>
                <h2>{checklist.heading}</h2>
                <ul className="nxrc-need">
                  {checklist.items.map((it) => (
                    <li key={it.text} className={it.ok ? "ok" : "no"}>
                      {it.ok ? <CircleCheck aria-hidden="true" /> : <Circle aria-hidden="true" />}
                      <span>{it.text}<span className="nx-sr">{it.ok ? " (ครบแล้ว)" : " (ยังไม่ครบ)"}</span>{it.note && <small>{it.note}</small>}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <>
                <h2>{data.status === "closed" ? "ปิดเรื่องแล้ว" : "ยกเลิกเรื่องแล้ว"}</h2>
                <p className="nxrc-blk" style={{ "--c": TONE_COLOR[blocker.tone], border: 0, padding: 0 } as CSSProperties}>{blocker.text}</p>
              </>
            )}
            <div className="nxrc-next-a">
              {data.status === "analyzing" && <button type="button" className={cn("nxr-btn", !dirty && "pri")} disabled={pending} onClick={confirmRoot}>ยืนยันสาเหตุราก</button>}
              {data.status === "actioning" && (
                <>
                  {isAdmin ? <button type="button" className={cn("nxr-btn", !dirty && "pri")} onClick={() => setTransition("close")}>ปิดเรื่อง</button> : <span>ปิดเรื่องได้เฉพาะแอดมิน</span>}
                  <button type="button" className="nxr-btn" onClick={() => setTransition("back")}><Undo2 aria-hidden="true" />ย้อนกลับไปวิเคราะห์</button>
                </>
              )}
              {data.status === "closed" && <button type="button" className="nxr-btn" onClick={() => setTransition("reopen")}>เปิดเรื่องซ้ำ</button>}
              {data.status === "cancelled" && <button type="button" className="nxr-btn" onClick={() => setTransition("restore")}>กู้เรื่อง</button>}
            </div>
          </div>
        </section>

        {data.status === "closed" && data.closeSummary && <p className="nxrc-note"><b>สรุปผลการปิดเรื่อง</b><span style={{ whiteSpace: "pre-wrap" }}>{data.closeSummary}</span><br />ปิดโดย {data.closedByName ?? "-"} · {formatDate(data.closedAt)}</p>}
        {data.status === "cancelled" && data.cancelReason && <p className="nxrc-note"><b>เหตุผลที่ยกเลิก</b><span style={{ whiteSpace: "pre-wrap" }}>{data.cancelReason}</span></p>}

        <div className="nxrc-ws">
          <div className="nxrc-wcol">
            <section className="nx-card nxrc-p">
              <header>
                <h2>ปัญหา</h2>
                {data.repairs.length > 0 && <span>ส่งซ่อม {repairsInWindow.length} ครั้งใน {repeatWindowDays} วัน</span>}
              </header>
              <div>
                <label className="nxrc-lab" htmlFor="f-title">ชื่อเรื่อง</label>
                <input id="f-title" type="text" className="nxrc-in" value={draft.title} disabled={locked} maxLength={200} aria-invalid={errors.title ? true : undefined} aria-describedby={errors.title ? "e-title" : undefined}
                  onChange={(e) => { setDraft((d) => ({ ...d, title: e.target.value })); setErrors((x) => ({ ...x, title: "" })); }} />
                {errors.title && <p className="nxrc-err" id="e-title">{errors.title}</p>}
              </div>
              <div>
                <label className="nxrc-lab" htmlFor="f-problem">ปัญหาที่เกิดขึ้น</label>
                <textarea id="f-problem" className="nxrc-ta" rows={2} value={draft.problem} disabled={locked} aria-invalid={errors.problem ? true : undefined} aria-describedby={errors.problem ? "e-problem" : undefined}
                  onChange={(e) => { setDraft((d) => ({ ...d, problem: e.target.value })); setErrors((x) => ({ ...x, problem: "" })); }} />
                {errors.problem && <p className="nxrc-err" id="e-problem">{errors.problem}</p>}
              </div>
              <div>
                <label className="nxrc-lab" htmlFor="f-owner">ผู้รับผิดชอบเรื่อง</label>
                <Select id="f-owner" className="nxrc-sel2" value={draft.ownerEmail} disabled={locked} onChange={(e) => setDraft((d) => ({ ...d, ownerEmail: e.target.value }))}>
                  {owners.map((o) => <option key={o.email} value={o.email}>{o.name}</option>)}
                  {!owners.some((o) => o.email === draft.ownerEmail) && <option value={draft.ownerEmail}>{data.ownerName}</option>}
                </Select>
              </div>
              {data.repairs.length > 0 && (
                <>
                  <RcaAxis dateKeys={repairsInWindow.map((r) => r.dateKey)} {...range} fromLabel={formatDate(range.fromKey)} toLabel="วันนี้" />
                  <details className="nxrc-det">
                    <summary>ประวัติซ่อมของเครื่องนี้<span>ล่าสุด {data.repairs.length} ใบ</span></summary>
                    <ul className="nxrc-open">
                      {data.repairs.map((r) => (
                        <li key={r.ticketNo}><span><Link href={`/repairs/${r.ticketNo}`} translate="no" style={{ color: "var(--nx-text)" }}>{r.ticketNo}</Link> · {formatDate(r.dateKey)} · {r.symptom}</span></li>
                      ))}
                    </ul>
                  </details>
                </>
              )}
            </section>

            <section className="nx-card nxrc-p">
              <header><h2>ไล่ถามทำไม (5 Why)</h2><span>ถามต่อจากคำตอบข้อก่อนหน้า จนถึงสิ่งที่แก้ได้จริง</span></header>
              <ol className="nxrc-chain">
                {draft.whys.map((w, i) => (
                  <li key={i} style={{ "--d": Math.min(i, 5) } as CSSProperties}>
                    <div className="q">
                      <input type="text" value={w.question} disabled={locked} maxLength={RCA_LIMITS.maxText} aria-label={`คำถามขั้นที่ ${i + 1}`} onChange={(e) => setWhy(i, "question", e.target.value)} />
                      {!locked && draft.whys.length > 1 && (
                        <button type="button" className="nxrc-ib" aria-label={`ลบขั้นที่ ${i + 1}`} title="ลบขั้นนี้" onClick={() => setDraft((d) => ({ ...d, whys: d.whys.filter((_, j) => j !== i) }))}><X aria-hidden="true" /></button>
                      )}
                    </div>
                    <textarea className="nxrc-ta" rows={1} value={w.answer} disabled={locked} placeholder={locked ? undefined : "คำตอบ"} aria-label={`คำตอบขั้นที่ ${i + 1}`} onChange={(e) => setWhy(i, "answer", e.target.value)} />
                  </li>
                ))}
                {!locked && draft.whys.length < RCA_LIMITS.maxWhys && (
                  <li className="add" style={{ "--d": Math.min(draft.whys.length, 5) } as CSSProperties}>
                    <button type="button" className="nxr-btn" onClick={() => setDraft((d) => ({ ...d, whys: [...d.whys, { question: `ทำไม: ${d.whys[d.whys.length - 1]?.answer.slice(0, 80) ?? ""}`.trim(), answer: "" }] }))}>
                      <Plus aria-hidden="true" />ถามทำไมอีกขั้น
                    </button>
                  </li>
                )}
                <li className={cn("root", !draft.rootCause.trim() && "no")} style={{ "--d": Math.min(draft.whys.length, 5) } as CSSProperties}>
                  <label htmlFor="f-rootCause"><b>สาเหตุรากที่สรุปได้</b></label>
                  <textarea id="f-rootCause" className="nxrc-ta" rows={2} value={draft.rootCause} disabled={locked} placeholder={locked ? undefined : "สิ่งที่มาตรการแก้ไขต้องแก้ให้ตรง"} onChange={(e) => setDraft((d) => ({ ...d, rootCause: e.target.value }))} />
                </li>
              </ol>
            </section>

            <section className="nx-card nxrc-p">
              <header><h2>ก้างปลา</h2><span>{locked ? "สาเหตุแยกตามหมวด" : "สาเหตุแยกตามหมวด กดหมวดเพื่อแก้ไข"}</span></header>
              <div className="nxrc-fish" style={{ "--cols": cols } as CSSProperties}>
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                  <line className="sp" x1={0} y1={50} x2={BODY + 1} y2={50} />
                  {Array.from({ length: cols }, (_, i) => (
                    <g key={i}>
                      <line x1={ribX(i)} y1={4} x2={ribX(i) + 7} y2={50} />
                      {cats[cols + i] != null && <line x1={ribX(i)} y1={96} x2={ribX(i) + 7} y2={50} />}
                    </g>
                  ))}
                </svg>
                {cats.slice(0, cols).map((c) => boneCell(c, "t"))}
                <div className="nxrc-fhead">{draft.title || data.title}</div>
                {cats.slice(cols).map((c) => boneCell(c, "b"))}
              </div>
              {bone && !locked && (
                <div className="nxrc-fedit">
                  <label className="nxrc-lab" htmlFor="f-bone">สาเหตุหมวด {bone} · หนึ่งข้อต่อหนึ่งบรรทัด</label>
                  <textarea id="f-bone" className="nxrc-ta" rows={3} autoFocus value={draft.fishbone[bone] ?? ""} onChange={(e) => setDraft((d) => ({ ...d, fishbone: { ...d.fishbone, [bone]: e.target.value } }))} />
                </div>
              )}
            </section>
          </div>

          <div className="nxrc-wcol">
            <section className="nx-card nxrc-p">
              <header>
                <h2>สาเหตุ → มาตรการ</h2>
                {!locked && <CapaFormDialog caseId={data.id} owners={owners} meEmail={meEmail} causes={causes} trigger />}
              </header>
              {data.actions.length === 0 && <p className="nxrc-sub">{data.status === "analyzing" ? "ยังไม่มีมาตรการ ต้องมีอย่างน้อย 1 ข้อก่อนยืนยันสาเหตุราก เพิ่มล่วงหน้าได้ จะเริ่มทำได้หลังยืนยัน" : "ไม่มีมาตรการ"}</p>}
              {groups.length > 0 && (
                <div className="nxrc-map">
                  {groups.map((g) => (
                    <section key={g.cause ?? "-"} className={cn("nxrc-cause", g.cause == null && "free")}>
                      <h3>{g.cause ?? "ไม่ได้ระบุว่าแก้สาเหตุข้อไหน"}</h3>
                      {g.actions.map(actionCard)}
                    </section>
                  ))}
                </div>
              )}
              {uncovered.length > 0 && (
                <details className="nxrc-det">
                  <summary>สาเหตุที่ยังไม่มีมาตรการ<span>{uncovered.length} ข้อ</span></summary>
                  <ul className="nxrc-open">
                    {uncovered.map((c) => (
                      <li key={c}>
                        <span>{c}</span>
                        {!locked && <button type="button" className="nxrc-ib" aria-label={`เพิ่มมาตรการสำหรับสาเหตุ ${c}`} title="เพิ่มมาตรการสำหรับสาเหตุนี้" onClick={() => setAddFor((p) => ({ cause: c, seq: (p?.seq ?? 0) + 1 }))}><Plus aria-hidden="true" /></button>}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </section>

            <section className="nx-card nxrc-p">
              <details className="nxrc-det">
                <summary>ประวัติของเรื่อง<span>{data.audit.length} รายการ</span></summary>
                {data.audit.length > 0
                  ? <ol className="nxrc-log">{data.audit.map((l) => <li key={l.id}><time>{formatDateTime(l.at)}{l.by ? ` · ${l.by}` : ""}</time>{l.summary ?? "-"}</li>)}</ol>
                  : <p className="nxrc-sub">ยังไม่มีประวัติการเปลี่ยนแปลง</p>}
              </details>
            </section>

            <section className="nx-card nxrc-p">
              <details className="nxrc-det">
                <summary>การจัดการอื่น<span>{locked ? "ลบ" : "ยกเลิกเรื่อง · ลบ"}</span></summary>
                <div className="nxrc-oth" style={{ marginTop: 8 }}>
                  {!locked && <button type="button" className="nxr-btn" onClick={() => setTransition("cancel")}>ยกเลิกเรื่อง</button>}
                  <button type="button" className="nxr-btn del" onClick={remove}><Trash2 aria-hidden="true" />ลบเรื่อง</button>
                </div>
              </details>
            </section>
          </div>
        </div>

        {dirty && (
          <div className="nxrc-save nx-still" role="status">
            <span>มีการแก้ไขการวิเคราะห์ที่ยังไม่บันทึก</span>
            <button type="button" className="nxr-btn pri" disabled={saving} onClick={save}>{saving ? "กำลังบันทึก…" : "บันทึกการวิเคราะห์"}</button>
          </div>
        )}
      </div>

      {editing && <CapaFormDialog key={`e${editing.id}`} caseId={data.id} owners={owners} meEmail={meEmail} causes={causes} initial={editing} open onOpenChange={(o) => { if (!o) setEditing(null); }} />}
      {addFor && <CapaFormDialog key={`a${addFor.seq}`} caseId={data.id} owners={owners} meEmail={meEmail} causes={causes} presetCause={addFor.cause} open onOpenChange={(o) => { if (!o) setAddFor(null); }} />}
      <CaseTransitionDialog caseId={data.id} kind={transition} onClose={() => setTransition(null)} />
      {confirmDialog}
      {exitDialog}
    </div>
  );
}

/** ยกเลิก/เปิดมาตรการซ้ำ — ต้องมีเหตุผลเสมอ ถามให้จบก่อนแล้วค่อยเรียก action (กติกาจริงตรวจฝั่ง server) */
function CapaReasonButton({ actionId, mode, label }: { actionId: number; mode: "reopen" | "cancel"; label: string }) {
  const router = useRouter();
  const { prompt, dialog } = usePrompt();
  return (
    <>
      <button type="button" className="nxr-btn" onClick={async () => {
        const reason = await prompt({ title: label, description: "กรอกเหตุผล (บันทึกในประวัติ)", label: "เหตุผล", confirmLabel: label });
        if (!reason) return;
        const r = await transitionCapaAction(actionId, mode === "cancel" ? "cancelled" : "in_progress", { note: reason });
        if (!r.ok) { toast.error(r.error); return; }
        toast.success(mode === "cancel" ? "ยกเลิกมาตรการแล้ว" : "เปิดมาตรการซ้ำแล้ว");
        router.refresh();
      }}>{label}</button>
      {dialog}
    </>
  );
}
