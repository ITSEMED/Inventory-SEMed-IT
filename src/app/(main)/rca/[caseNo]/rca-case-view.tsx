"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, ChevronDown, ExternalLink, FileText, Pencil, Plus, Printer, ShieldAlert, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { FormPanel } from "@/components/ui/form-panel";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { SectionCard } from "@/components/ui/section-card";
import { UrlTabs } from "@/components/ui/url-tabs";
import { FlowTracker, type FlowStep, type FlowTone } from "@/components/ui/flow-tracker";
import { useConfirm, usePrompt } from "@/components/ui/use-confirm";
import { AuditTrailList } from "@/components/audit/audit-trail-list";
import { CapaStepButton, type CapaStepAction } from "@/components/rca/capa-step";
import { CapaFormDialog, type CapaFormValue } from "@/components/rca/capa-form-dialog";
import { CaseTransitionDialog, type CaseTransitionKind } from "@/components/rca/case-transition-dialog";
import { usePageExitGuard } from "@/hooks/use-page-exit-guard";
import { focusFirstError } from "@/lib/focus-first-error";
import { formatDate } from "@/lib/utils";
import { CAPA_KIND_META, CAPA_STATUS_META, RCA_FLOW_ORDER, RCA_STATUS_META } from "@/lib/rca/status";
import { RCA_LIMITS, listCauses } from "@/lib/rca/rca.pure";
import { deleteRcaCase, saveRcaAnalysis, transitionCapaAction, transitionRcaCase } from "@/lib/actions/rca";
import { removeCapaAttachment } from "@/lib/actions/media";
import type { RcaCaseDetail } from "@/lib/rca-query";
import type { AuditAction } from "@prisma/client";

type Props = {
  data: RcaCaseDetail;
  owners: { email: string; name: string }[];
  categories: string[];
  fileUrls: Record<string, string>;
  meEmail: string | null;
  isAdmin: boolean;
};

type Draft = { title: string; problem: string; ownerEmail: string; whys: { question: string; answer: string }[]; fishbone: Record<string, string>; rootCause: string };

function toDraft(d: RcaCaseDetail, categories: string[]): Draft {
  const fb: Record<string, string> = {};
  for (const c of categories) fb[c] = (d.fishbone[c] ?? []).join("\n");
  for (const [k, v] of Object.entries(d.fishbone)) if (!(k in fb)) fb[k] = v.join("\n");
  return {
    title: d.title, problem: d.problem, ownerEmail: d.ownerEmail,
    whys: d.whys.length > 0 ? d.whys.map((w) => ({ ...w })) : [{ question: "ทำไมจึงเกิดปัญหานี้?", answer: "" }],
    fishbone: fb, rootCause: d.rootCause ?? "",
  };
}

export function RcaCaseView({ data, owners, categories, fileUrls, meEmail, isAdmin }: Props) {
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [transition, setTransition] = useState<CaseTransitionKind | null>(null);
  const [pending, start] = useTransition();
  const locked = data.status === "closed" || data.status === "cancelled";

  const [baseline, setBaseline] = useState(() => JSON.stringify(toDraft(data, categories)));
  const [draft, setDraft] = useState<Draft>(() => toDraft(data, categories));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const dirty = !locked && JSON.stringify(draft) !== baseline;
  const exitDialog = usePageExitGuard(dirty);
  const [saving, startSave] = useTransition();
  const [summaryEl, setSummaryEl] = useState<HTMLDivElement | null>(null);

  const causes = useMemo(() => listCauses(
    draft.whys.map((w) => ({ question: w.question, answer: w.answer.trim() })).filter((w) => w.answer),
    Object.fromEntries(Object.entries(draft.fishbone).map(([k, v]) => [k, v.split("\n").map((s) => s.trim()).filter(Boolean)])),
  ), [draft]);

  function save() {
    const errs: Record<string, string> = {};
    if (!draft.title.trim()) errs.title = "กรอกชื่อเรื่อง";
    if (!draft.problem.trim()) errs.problem = "อธิบายปัญหาที่เกิดขึ้น";
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef: { current: summaryEl } }); return; }
    startSave(async () => {
      const r = await saveRcaAnalysis(data.id, {
        title: draft.title, problem: draft.problem, ownerEmail: draft.ownerEmail,
        whys: draft.whys, rootCause: draft.rootCause.trim() || null,
        fishbone: Object.fromEntries(Object.entries(draft.fishbone).map(([k, v]) => [k, v.split("\n").map((s) => s.trim()).filter(Boolean)])),
      });
      if (!r.ok) { toast.error(r.error); return; }
      toast.success("บันทึกการวิเคราะห์แล้ว");
      setBaseline(JSON.stringify(draft));
      router.refresh();
    });
  }

  function confirmRoot() {
    start(async () => {
      if (dirty) { toast.error("บันทึกการวิเคราะห์ก่อน แล้วค่อยยืนยันสาเหตุราก"); return; }
      const r = await transitionRcaCase(data.id, "actioning", {});
      if (!r.ok) { toast.error(r.error); return; }
      toast.success("ยืนยันสาเหตุรากแล้ว — เริ่มดำเนินมาตรการ");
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

  // ── FlowTracker ──
  const flowIdx = data.status === "cancelled" ? -1 : RCA_FLOW_ORDER.indexOf(data.status);
  const anyOverdue = data.actions.some((a) => a.overdue);
  const tone: FlowTone = data.status === "cancelled" ? "dead" : data.status === "closed" ? "done" : anyOverdue ? "overdue" : data.status === "analyzing" ? "pending" : "ok";
  const steps: FlowStep[] = RCA_FLOW_ORDER.map((k, i) => ({
    key: k, label: RCA_STATUS_META[k].label,
    state: data.status === "cancelled" ? "todo" : i < flowIdx ? "done" : i === flowIdx ? (k === "closed" ? "done" : "active") : "todo",
    time: k === "closed" && data.closedAt ? formatDate(data.closedAt) : undefined,
  }));
  const headline = data.status === "cancelled" ? "ยกเลิกเรื่องแล้ว" : data.status === "closed" ? "ปิดเรื่องแล้ว" : anyOverdue ? "มีมาตรการเลยกำหนด" : data.status === "analyzing" ? "กำลังวิเคราะห์สาเหตุราก" : "กำลังดำเนินมาตรการ";

  const settled = data.actions.filter((a) => a.status === "verified" || a.status === "cancelled").length;
  const actionLinks: CapaStepAction[] = data.actions.map((a) => ({
    id: a.id, title: a.title, kind: a.kind, status: a.status, ownerEmail: a.ownerEmail,
    successCriteria: a.successCriteria, verifyAfterDateKey: a.verifyAfterDateKey, evidenceNote: a.evidenceNote, attachmentCount: a.attachments.length,
  }));

  const [editing, setEditing] = useState<CapaFormValue | null>(null);
  const [capaOpen, setCapaOpen] = useState(false);

  const nextButtons = (
    <div className="flex flex-wrap items-center gap-2">
      {data.status === "analyzing" && <Button size="sm" variant="primary" loading={pending} onClick={confirmRoot}>ยืนยันสาเหตุราก → ดำเนินมาตรการ</Button>}
      {data.status === "actioning" && (
        <>
          <Button size="sm" variant="outline" onClick={() => setTransition("back")}>ย้อนกลับไปวิเคราะห์</Button>
          {isAdmin
            ? <Button size="sm" variant="primary" onClick={() => setTransition("close")}>ปิดเรื่อง</Button>
            : <span className="text-2xs text-muted-foreground">ปิดเรื่องได้เฉพาะแอดมิน ({settled}/{data.actions.length} มาตรการจบแล้ว)</span>}
        </>
      )}
      {data.status === "closed" && <Button size="sm" variant="outline" onClick={() => setTransition("reopen")}>เปิดเรื่องซ้ำ</Button>}
      {data.status === "cancelled" && <Button size="sm" variant="outline" onClick={() => setTransition("restore")}>กู้เรื่อง</Button>}
      {(data.status === "analyzing" || data.status === "actioning") && <Button size="sm" variant="ghost" onClick={() => setTransition("cancel")}>ยกเลิกเรื่อง</Button>}
      <Button asChild size="sm" variant="outline"><Link href={`/rca/${data.caseNo}/print`}><Printer className="h-3.5 w-3.5" aria-hidden="true" /> ใบสรุป PDF</Link></Button>
      <Button size="sm" variant="ghost" className="text-destructive" onClick={remove}><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> ลบ</Button>
    </div>
  );

  const links = [
    data.assetKey && { href: `/assets/item/${data.assetKey}`, label: data.assetLabel ?? data.assetKey },
    data.repairTicket && { href: `/repairs/${data.repairTicket.ticketNo}`, label: `ใบซ่อม ${data.repairTicket.ticketNo}` },
    data.repairRequest && { href: `/repairs/requests/${data.repairRequest.id}`, label: `คำร้อง ${data.repairRequest.requestNo}` },
    data.incident && { href: `/incidents/${data.incident.id}`, label: `เหตุขัดข้อง: ${data.incident.title}` },
    data.parentCase && { href: `/rca/${data.parentCase.caseNo}`, label: `เกิดซ้ำหลังเรื่อง ${data.parentCase.caseNo}` },
  ].filter(Boolean) as { href: string; label: string }[];

  // ── แท็บวิเคราะห์ ──
  const setWhy = (i: number, k: "question" | "answer", v: string) => setDraft((d) => ({ ...d, whys: d.whys.map((w, j) => (j === i ? { ...w, [k]: v } : w)) }));
  const analysis = (
    <div className="space-y-4">
      {locked && <p className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">เรื่องนี้{data.status === "closed" ? "ปิดแล้ว" : "ถูกยกเลิก"} — แก้ไขไม่ได้ ({data.status === "closed" ? "เปิดเรื่องซ้ำ" : "กู้เรื่อง"}ก่อนจึงแก้ได้)</p>}
      <SectionCard title="ปัญหา">
        <div className="grid gap-3">
          <FormErrorSummary ref={setSummaryEl} errors={errors} />
          <Field id="f-title" label="ชื่อเรื่อง" required error={errors.title}>
            <Input value={draft.title} disabled={locked} maxLength={200} onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))} />
          </Field>
          <Field id="f-problem" label="ปัญหาที่เกิดขึ้น" required error={errors.problem}>
            <Textarea value={draft.problem} disabled={locked} rows={3} onChange={(e) => setDraft((d) => ({ ...d, problem: e.target.value }))} />
          </Field>
          <Field id="f-ownerEmail" label="ผู้รับผิดชอบเรื่อง" required>
            <Select value={draft.ownerEmail} disabled={locked} onChange={(e) => setDraft((d) => ({ ...d, ownerEmail: e.target.value }))}>
              {owners.map((o) => <option key={o.email} value={o.email}>{o.name}</option>)}
              {!owners.some((o) => o.email === draft.ownerEmail) && <option value={draft.ownerEmail}>{data.ownerName}</option>}
            </Select>
          </Field>
        </div>
      </SectionCard>

      <SectionCard title="5 Why">
        <p className="mb-3 text-xs text-muted-foreground">ถามว่า &quot;ทำไม&quot; ต่อเนื่องจนถึงสาเหตุที่แก้ได้จริง — ไม่จำเป็นต้องครบ 5 ข้อ</p>
        <div className="space-y-3">
          {draft.whys.map((w, i) => (
            <div key={i} className="rounded-xl border border-border p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-muted-foreground">Why {i + 1}</span>
                {!locked && draft.whys.length > 1 && (
                  <Button type="button" size="sm" variant="ghost" className="tap-target h-7 px-2 text-xs" aria-label={`ลบ Why ${i + 1}`}
                    onClick={() => setDraft((d) => ({ ...d, whys: d.whys.filter((_, j) => j !== i) }))}><X className="h-3.5 w-3.5" aria-hidden="true" /></Button>
                )}
              </div>
              <div className="grid gap-2">
                <Field id={`f-why-q-${i}`} label="คำถาม"><Input value={w.question} disabled={locked} maxLength={RCA_LIMITS.maxText} onChange={(e) => setWhy(i, "question", e.target.value)} /></Field>
                <Field id={`f-why-a-${i}`} label="คำตอบ"><Textarea value={w.answer} disabled={locked} rows={2} onChange={(e) => setWhy(i, "answer", e.target.value)} /></Field>
              </div>
            </div>
          ))}
          {!locked && draft.whys.length < RCA_LIMITS.maxWhys && (
            <Button type="button" size="sm" variant="outline" className="gap-1.5 text-xs"
              onClick={() => setDraft((d) => ({ ...d, whys: [...d.whys, { question: `ทำไม: ${d.whys[d.whys.length - 1]?.answer.slice(0, 80) ?? ""}`.trim(), answer: "" }] }))}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" /> เพิ่มข้อ Why
            </Button>
          )}
        </div>
      </SectionCard>

      <SectionCard title="ก้างปลา (สาเหตุแยกตามหมวด)">
        <p className="mb-3 text-xs text-muted-foreground">พิมพ์สาเหตุหนึ่งข้อต่อหนึ่งบรรทัด — เปิดเฉพาะหมวดที่เกี่ยวข้อง</p>
        <div className="space-y-2">
          {Object.keys(draft.fishbone).map((cat) => {
            const n = draft.fishbone[cat].split("\n").filter((s) => s.trim()).length;
            return (
              <details key={cat} className="group rounded-xl border border-border" open={n > 0}>
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-sm font-medium">
                  <span>{cat}{n > 0 && <span className="ml-2 rounded-full bg-muted px-1.5 py-0.5 text-2xs">{n}</span>}</span>
                  <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <div className="px-3 pb-3">
                  <Textarea aria-label={`สาเหตุหมวด ${cat}`} value={draft.fishbone[cat]} disabled={locked} rows={3}
                    onChange={(e) => setDraft((d) => ({ ...d, fishbone: { ...d.fishbone, [cat]: e.target.value } }))} />
                </div>
              </details>
            );
          })}
        </div>
      </SectionCard>

      <SectionCard title="สาเหตุราก">
        <Field id="f-rootCause" label="สาเหตุรากที่สรุปได้" hint="ต้องกรอกก่อนกด &quot;ยืนยันสาเหตุราก&quot; — เป็นสิ่งที่มาตรการแก้ไขต้องแก้ให้ตรง">
          <Textarea value={draft.rootCause} disabled={locked} rows={3} onChange={(e) => setDraft((d) => ({ ...d, rootCause: e.target.value }))} />
        </Field>
      </SectionCard>

      {!locked && (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" loading={saving} onClick={save}>บันทึกการวิเคราะห์</Button>
          {dirty && <span className="text-xs text-warm">มีการแก้ไขที่ยังไม่บันทึก</span>}
        </div>
      )}
      {data.status === "closed" && data.closeSummary && (
        <FormPanel tone="primary">
          <p className="text-xs font-semibold">สรุปผลการปิดเรื่อง</p>
          <p className="whitespace-pre-wrap text-sm">{data.closeSummary}</p>
          <p className="text-2xs text-muted-foreground">ปิดโดย {data.closedByName ?? "-"} · {formatDate(data.closedAt)}</p>
        </FormPanel>
      )}
      {data.status === "cancelled" && data.cancelReason && (
        <FormPanel tone="destructive"><p className="text-xs font-semibold">เหตุผลที่ยกเลิก</p><p className="whitespace-pre-wrap text-sm">{data.cancelReason}</p></FormPanel>
      )}
    </div>
  );

  // ── แท็บมาตรการ ──
  const actions = (
    <div className="space-y-3">
      {!locked && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">{data.status === "analyzing" ? "เพิ่มมาตรการล่วงหน้าได้ — จะเริ่มทำได้หลังยืนยันสาเหตุราก" : `จบแล้ว ${settled}/${data.actions.length} ข้อ`}</p>
          <CapaFormDialog caseId={data.id} owners={owners} meEmail={meEmail} causes={causes} trigger />
        </div>
      )}
      {data.actions.length === 0 && <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">ยังไม่มีมาตรการ — ต้องมีอย่างน้อย 1 ข้อก่อนยืนยันสาเหตุราก</p>}
      {data.actions.map((a, i) => {
        const meta = CAPA_STATUS_META[a.status];
        const open = a.status === "pending" || a.status === "in_progress";
        return (
          <div key={a.id} className="rounded-2xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant={meta.badge}>{meta.label}</Badge>
                  <Badge variant="secondary">{CAPA_KIND_META[a.kind].label}</Badge>
                  {a.overdue && <Badge variant="repair"><AlertTriangle className="mr-1 h-3 w-3" aria-hidden="true" />เลยกำหนด</Badge>}
                  {a.selfVerified && <Badge variant="repair"><ShieldAlert className="mr-1 h-3 w-3" aria-hidden="true" />ตรวจโดยผู้ดำเนินการเอง</Badge>}
                </div>
                <p className="mt-2 text-sm font-semibold">{i + 1}. {a.title}</p>
              </div>
              {!locked && (
                <div className="flex shrink-0 items-center gap-1.5">
                  <CapaStepButton action={actionLinks[i]} meEmail={meEmail ?? null} todayKey={data.todayKey} />
                  {(open || a.status === "done_pending_verify") && (
                    <Button size="sm" variant="ghost" className="tap-target h-8 px-2" aria-label="แก้ไขมาตรการ" onClick={() => {
                      setEditing({ id: a.id, kind: a.kind, title: a.title, detail: a.detail ?? "", addressesCause: a.addressesCause ?? "", ownerEmail: a.ownerEmail, dueDateKey: a.dueDateKey, successCriteria: a.successCriteria ?? "", verifyAfterDateKey: a.verifyAfterDateKey ?? "" });
                      setCapaOpen(true);
                    }}><Pencil className="h-3.5 w-3.5" aria-hidden="true" /></Button>
                  )}
                </div>
              )}
            </div>
            <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-2">
              <div><dt className="inline text-muted-foreground">ผู้รับผิดชอบ: </dt><dd className="inline">{a.ownerName}</dd></div>
              <div><dt className="inline text-muted-foreground">กำหนดเสร็จ: </dt><dd className="inline">{formatDate(a.dueDateKey)}</dd></div>
              {a.addressesCause && <div className="sm:col-span-2"><dt className="inline text-muted-foreground">แก้สาเหตุ: </dt><dd className="inline">{a.addressesCause}</dd></div>}
              {a.detail && <div className="sm:col-span-2 whitespace-pre-wrap">{a.detail}</div>}
              {a.successCriteria && <div className="sm:col-span-2"><dt className="inline text-muted-foreground">เกณฑ์ &quot;ได้ผล&quot;: </dt><dd className="inline">{a.successCriteria}</dd></div>}
              {a.verifyAfterDateKey && <div><dt className="inline text-muted-foreground">ตรวจผลได้ตั้งแต่: </dt><dd className="inline">{formatDate(a.verifyAfterDateKey)}</dd></div>}
              {a.dueDateHistory.length > 0 && (
                <div className="sm:col-span-2 text-muted-foreground">
                  เลื่อนกำหนด {a.dueDateHistory.length} ครั้ง: {a.dueDateHistory.map((h) => `${formatDate(h.from)} → ${formatDate(h.to)}${h.reason ? ` (${h.reason})` : ""}`).join(" · ")}
                </div>
              )}
              {a.evidenceNote && <div className="sm:col-span-2"><dt className="inline text-muted-foreground">หลักฐาน: </dt><dd className="inline whitespace-pre-wrap">{a.evidenceNote}</dd></div>}
              {a.verifiedAt && <div className="sm:col-span-2"><dt className="inline text-muted-foreground">ตรวจผลโดย: </dt><dd className="inline">{a.verifiedByName ?? "-"} · {formatDate(a.verifiedAt)}{a.verifyNote ? ` — ${a.verifyNote}` : ""}</dd></div>}
              {a.cancelReason && <div className="sm:col-span-2"><dt className="inline text-muted-foreground">เหตุผลที่ยกเลิก: </dt><dd className="inline">{a.cancelReason}</dd></div>}
            </dl>
            {a.attachments.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-2">
                {a.attachments.map((f) => {
                  const url = fileUrls[f.filePath];
                  const isImg = f.contentType?.startsWith("image/");
                  return (
                    <li key={f.id} className="flex items-center gap-1 rounded-lg border border-border bg-muted/30 p-1 text-2xs">
                      {url ? (
                        <a href={url} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 px-1">
                          {isImg ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={url} alt={f.fileName ?? ""} className="h-10 w-10 rounded object-contain" /> : <FileText className="h-5 w-5" aria-hidden="true" />}
                          <span className="max-w-[10rem] truncate">{f.fileName}</span><ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      ) : <span className="px-1">{f.fileName}</span>}
                      {!locked && (
                        <button type="button" aria-label={`ลบไฟล์ ${f.fileName}`} className="tap-target rounded p-1 text-muted-foreground hover:text-destructive" onClick={async () => {
                          const ok = await confirm({ title: "ลบไฟล์หลักฐานนี้?", description: f.fileName, confirmLabel: "ลบ", tone: "destructive" });
                          if (!ok) return;
                          const r = await removeCapaAttachment(f.id);
                          if (!r.ok) { toast.error(r.error); return; }
                          toast.success("ลบไฟล์แล้ว"); router.refresh();
                        }}><X className="h-3.5 w-3.5" aria-hidden="true" /></button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {!locked && (a.status === "verified" || a.status === "cancelled") && <div className="mt-3"><ReopenCapa actionId={a.id} /></div>}
            {!locked && (open || a.status === "done_pending_verify") && <div className="mt-3"><CancelCapa actionId={a.id} /></div>}
          </div>
        );
      })}
      {editing && (
        <CapaFormDialog key={editing.id} caseId={data.id} owners={owners} meEmail={meEmail} causes={causes} initial={editing} open={capaOpen}
          onOpenChange={(o) => { setCapaOpen(o); if (!o) setEditing(null); }} />
      )}
    </div>
  );

  const history = (
    <div className="space-y-4">
      {data.repairs.length > 0 && (
        <SectionCard title="ประวัติซ่อมของเครื่องนี้ (ล่าสุด 8 ใบ)">
          <ul className="space-y-1.5 text-xs">
            {data.repairs.map((r) => (
              <li key={r.ticketNo} className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                <Link href={`/repairs/${r.ticketNo}`} className="tap-target font-medium text-primary hover:underline">{r.ticketNo}</Link>
                <span className="text-muted-foreground">{formatDate(r.dateKey)}</span>
                <span className="min-w-0 flex-1 truncate">{r.symptom}</span>
              </li>
            ))}
          </ul>
        </SectionCard>
      )}
      <SectionCard title="ประวัติการแก้ไข">
        <AuditTrailList rows={data.audit.map((l) => ({ id: l.id, action: l.action as AuditAction, summary: l.summary, byEmail: l.by, createdAt: new Date(l.at) }))} />
      </SectionCard>
    </div>
  );

  return (
    <div className="space-y-4">
      <FlowTracker
        tone={tone} headline={headline}
        statusSlot={<div className="flex flex-wrap items-center gap-2"><Badge variant={RCA_STATUS_META[data.status].badge}>{RCA_STATUS_META[data.status].label}</Badge><span className="text-xs text-muted-foreground">{data.caseNo} · ผู้รับผิดชอบ {data.ownerName} · เปิดเมื่อ {formatDate(data.createdAt)}</span></div>}
        metaSlot={nextButtons}
        steps={steps}
      />
      {links.length > 0 && (
        <div className="flex flex-wrap gap-2 text-xs">
          {links.map((l) => <Link key={l.href} href={l.href} className="tap-target inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-primary hover:bg-muted">{l.label}<ExternalLink className="h-3 w-3" aria-hidden="true" /></Link>)}
          {data.recurrences.map((r) => <Link key={r.caseNo} href={`/rca/${r.caseNo}`} className="tap-target inline-flex items-center gap-1 rounded-full border border-warm/40 px-2.5 py-1 text-warm hover:bg-muted">เกิดซ้ำ: {r.caseNo}</Link>)}
        </div>
      )}
      <UrlTabs label="หมวดของเรื่อง RCA" tabs={[
        { key: "analysis", label: "วิเคราะห์", content: analysis },
        { key: "actions", label: "มาตรการ", count: data.actions.length, content: actions },
        { key: "history", label: "ประวัติ", content: history },
      ]} />
      <CaseTransitionDialog caseId={data.id} kind={transition} onClose={() => setTransition(null)} />
      {confirmDialog}
      {exitDialog}
    </div>
  );
}

function ReopenCapa({ actionId }: { actionId: number }) {
  return <CapaStepOnly actionId={actionId} mode="reopen" label="เปิดมาตรการซ้ำ" />;
}
function CancelCapa({ actionId }: { actionId: number }) {
  return <CapaStepOnly actionId={actionId} mode="cancel" label="ยกเลิกมาตรการ" />;
}

/** ปุ่มรองที่ต้องมีเหตุผล (ยกเลิก/เปิดซ้ำ) — ถามด้วย prompt เดียว แล้วส่งให้ transitionCapaAction ตรวจกติกาจริงฝั่ง server */
function CapaStepOnly({ actionId, mode, label }: { actionId: number; mode: "reopen" | "cancel"; label: string }) {
  const router = useRouter();
  const { prompt, dialog } = usePrompt();
  return (
    <>
      <Button size="sm" variant="ghost" className="text-xs" onClick={async () => {
        const reason = await prompt({ title: label, description: "กรอกเหตุผล (บันทึกในประวัติ)", label: "เหตุผล", confirmLabel: label });
        if (!reason) return;
        const r = await transitionCapaAction(actionId, mode === "cancel" ? "cancelled" : "in_progress", { note: reason });
        if (!r.ok) { toast.error(r.error); return; }
        toast.success(mode === "cancel" ? "ยกเลิกมาตรการแล้ว" : "เปิดมาตรการซ้ำแล้ว");
        router.refresh();
      }}>{label}</Button>
      {dialog}
    </>
  );
}

