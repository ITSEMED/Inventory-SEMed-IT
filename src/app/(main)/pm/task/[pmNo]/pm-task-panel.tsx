"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, Bot, CheckCircle2, ChevronDown, ChevronRight, ClipboardCheck, Loader2, Printer, Wrench } from "lucide-react";
import { SectionCard } from "@/components/ui/section-card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormPanel } from "@/components/ui/form-panel";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { usePrompt } from "@/components/ui/use-confirm";
import { usePageExitGuard } from "@/hooks/use-page-exit-guard";
import { focusFirstError, focusFieldByKey } from "@/lib/focus-first-error";
import { cn, formatDate } from "@/lib/utils";
import { completePmSchedule, linkPmItemRepair, passPmItems, savePmItemAnswer, savePmProgress } from "@/lib/actions/pm";
import { OpenRepairDialog } from "@/components/repairs/open-repair-dialog";
import { CopyPmRoundDialog } from "@/components/pm/copy-pm-round-dialog";
import {
  evaluateClose,
  isOutOfRange,
  parseNumberInput,
  resolveAnswer,
  summarizeProgress,
  type PmItemKindValue,
  type PmItemResultValue,
} from "@/lib/pm-item-result";
import type { PreviousPmValue } from "@/lib/queries/pm-previous-values";

export type PanelItem = {
  id: number;
  label: string;
  kind: PmItemKindValue;
  required: boolean;
  unit: string | null;
  minValue: number | null;
  maxValue: number | null;
  result: PmItemResultValue | null;
  valueNumber: number | null;
  valueText: string | null;
  note: string | null;
  /** ระบบติ๊กให้จากข้อมูล Agent และยังไม่มีคนแตะ (ADR 0009) */
  autoTicked: boolean;
  repairTicket: { id: number; ticketNo: string } | null;
};

type Schedule = {
  id: number;
  pmNo: string;
  status: "pending" | "in_progress" | "done";
  deviceName: string;
  location: string | null;
  notes: string | null;
  assetId: string | null;
  assetDbId: number | null;
  assignedToName: string | null;
  dueDate: string;
  completedDate: string | null;
  closedByEmail: string | null;
  templateLabel: string | null;
};

type SaveState = { status: "saving" | "saved" | "error"; message?: string; retry?: () => void };

const RESULT_LABEL: Record<PmItemResultValue, string> = { pass: "ผ่าน", fail: "ไม่ผ่าน", na: "N/A" };
const RESULT_STYLE: Record<PmItemResultValue, string> = {
  pass: "border-primary/40 bg-primary/10 text-primary",
  fail: "border-destructive/40 bg-destructive/10 text-destructive",
  na: "border-border bg-muted text-foreground",
};

const missingMsg = (label: string) => `${label} — ยังไม่ได้ตอบ เลือกผลหรือกรอกค่า`;
const noteMsg = (label: string) => `${label} — ไม่ผ่าน ต้องระบุสาเหตุที่พบ`;

function rangeText(it: Pick<PanelItem, "minValue" | "maxValue" | "unit">): string {
  const u = it.unit ? ` ${it.unit}` : "";
  if (it.minValue != null && it.maxValue != null) return `เกณฑ์ ${it.minValue}–${it.maxValue}${u}`;
  if (it.minValue != null) return `เกณฑ์ ไม่ต่ำกว่า ${it.minValue}${u}`;
  if (it.maxValue != null) return `เกณฑ์ ไม่เกิน ${it.maxValue}${u}`;
  return "";
}

export function PmTaskPanel({
  schedule,
  items: initialItems,
  previous,
  canUpdate,
  canOpenRepair,
  canCreate,
}: {
  schedule: Schedule;
  items: PanelItem[];
  previous: Record<string, PreviousPmValue>;
  canUpdate: boolean;
  canOpenRepair: boolean;
  canCreate: boolean;
}) {
  const router = useRouter();
  const editable = canUpdate && schedule.status !== "done";
  const [items, setItems] = useState<PanelItem[]>(initialItems);
  const [drafts, setDrafts] = useState<Record<number, string>>(() =>
    Object.fromEntries(initialItems.filter((i) => i.kind === "number").map((i) => [i.id, i.valueNumber != null ? String(i.valueNumber) : ""]))
  );
  const [noteDrafts, setNoteDrafts] = useState<Record<number, string>>(() => Object.fromEntries(initialItems.map((i) => [i.id, i.note ?? ""])));
  const [textDrafts, setTextDrafts] = useState<Record<number, string>>(() => Object.fromEntries(initialItems.filter((i) => i.kind === "text").map((i) => [i.id, i.valueText ?? ""])));
  const [saves, setSaves] = useState<Record<number, SaveState>>({});
  const [numErrors, setNumErrors] = useState<Record<number, string>>({});
  const [closeErrors, setCloseErrors] = useState<Record<string, string>>({});
  const [noteOpen, setNoteOpen] = useState<Record<number, boolean>>({});
  const [notes, setNotes] = useState(schedule.notes ?? "");
  const [closing, startClose] = useTransition();
  const [savingNotes, startNotes] = useTransition();
  const [passing, startPass] = useTransition();
  const summaryRef = useRef<HTMLDivElement | null>(null);
  const { prompt, dialog: promptDialog } = usePrompt();

  // มีข้อที่บันทึกไม่สำเร็จค้างอยู่ = ข้อมูลบนจอไม่ตรงกับในระบบ ต้องเตือนก่อนออกจากหน้า
  const hasUnsaved = Object.values(saves).some((s) => s.status === "error");
  const exitDialog = usePageExitGuard(hasUnsaved);

  const progress = useMemo(() => summarizeProgress(items), [items]);
  const evaluation = useMemo(
    () => evaluateClose(items.map((i) => ({ id: i.id, label: i.label, kind: i.kind, required: i.required, result: i.result, valueText: i.valueText, note: noteDrafts[i.id] ?? i.note }))),
    [items, noteDrafts]
  );

  function patchItem(id: number, patch: Partial<PanelItem>) {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  }
  function setSave(id: number, s: SaveState | null) {
    setSaves((prev) => {
      const next = { ...prev };
      if (s) next[id] = s;
      else delete next[id];
      return next;
    });
  }
  function clearCloseError(key: string) {
    setCloseErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  /** บันทึกคำตอบหนึ่งข้อแบบ optimistic — ไม่ router.refresh() (โหลดทั้งหน้าใหม่ทุกข้อจะช้า/กระตุก) */
  async function saveAnswer(item: PanelItem, payload: { result?: PmItemResultValue | null; valueNumber?: number | null; valueText?: string | null }) {
    const ans = resolveAnswer(item, payload);
    patchItem(item.id, { result: ans.result, valueNumber: ans.valueNumber, valueText: ans.valueText, autoTicked: false });
    clearCloseError(`item-${item.id}`);
    setSave(item.id, { status: "saving" });
    const r = await savePmItemAnswer(item.id, payload);
    if (r.success) {
      setSave(item.id, { status: "saved" });
      window.setTimeout(() => setSave(item.id, null), 2000);
    } else {
      setSave(item.id, { status: "error", message: r.error ?? "บันทึกไม่สำเร็จ", retry: () => void saveAnswer(item, payload) });
    }
  }

  async function saveNote(item: PanelItem) {
    const value = (noteDrafts[item.id] ?? "").trim();
    if (value === (item.note ?? "")) return;
    patchItem(item.id, { note: value || null });
    clearCloseError(`note-${item.id}`);
    setSave(item.id, { status: "saving" });
    const r = await savePmItemAnswer(item.id, { note: value });
    if (r.success) {
      setSave(item.id, { status: "saved" });
      window.setTimeout(() => setSave(item.id, null), 2000);
    } else {
      setSave(item.id, { status: "error", message: r.error ?? "บันทึกไม่สำเร็จ", retry: () => void saveNote(item) });
    }
  }

  function commitNumber(item: PanelItem) {
    const raw = drafts[item.id] ?? "";
    const parsed = parseNumberInput(raw);
    if (Number.isNaN(parsed)) {
      setNumErrors((p) => ({ ...p, [item.id]: "กรอกเป็นตัวเลขเท่านั้น เช่น 24.5" }));
      return;
    }
    setNumErrors((p) => {
      const n = { ...p };
      delete n[item.id];
      return n;
    });
    if (parsed === item.valueNumber) return;
    void saveAnswer(item, { valueNumber: parsed });
  }

  function passSection(ids: number[]) {
    startPass(async () => {
      const r = await passPmItems(schedule.id, ids);
      if (!r.success) {
        toast.error(r.error ?? "บันทึกไม่สำเร็จ");
        return;
      }
      const done = new Set(r.updatedIds ?? []);
      setItems((prev) => prev.map((i) => (done.has(i.id) ? { ...i, result: "pass", autoTicked: false } : i)));
      done.forEach((id) => clearCloseError(`item-${id}`));
    });
  }

  /** ใบซ่อมที่เปิดจากข้อนี้สำเร็จแล้ว → ผูกกับข้อ (กันเปิดซ้ำ + แสดงลิงก์) */
  async function onRepairCreated(item: PanelItem, t: { id: number; ticketNo: string }) {
    const r = await linkPmItemRepair(item.id, t.id);
    if (r.success) patchItem(item.id, { repairTicket: { id: t.id, ticketNo: t.ticketNo } });
    else toast.error(`เปิดใบซ่อมแล้ว แต่ผูกกับข้อตรวจไม่สำเร็จ: ${r.error ?? ""}`);
  }

  function nextUnanswered() {
    const target = evaluation.missing[0];
    if (target) focusFieldByKey(`item-${target.id}`);
  }

  function runClose(incompleteReason?: string) {
    startClose(async () => {
      const r = await completePmSchedule(schedule.id, notes, incompleteReason ? { incompleteReason } : undefined);
      if (r.success) {
        toast.success(r.overall === "ผ่าน" ? "ปิดงาน PM เรียบร้อย — ผลตรวจ: ผ่าน" : "ปิดงาน PM แล้ว — ผลตรวจ: ไม่ผ่าน (มีข้อที่ต้องติดตาม)");
        router.refresh();
        return;
      }
      const errs: Record<string, string> = {};
      const labelOf = (id: number) => items.find((i) => i.id === id)?.label ?? `ข้อ ${id}`;
      for (const id of r.missingIds ?? []) errs[`item-${id}`] = missingMsg(labelOf(id));
      for (const id of r.noteIds ?? []) errs[`note-${id}`] = noteMsg(labelOf(id));
      if (Object.keys(errs).length) {
        setCloseErrors(errs);
        focusFirstError(errs, { summaryRef });
      } else {
        toast.error(r.error ?? "ปิดงานไม่สำเร็จ");
      }
    });
  }

  /** ตรวจฝั่งหน้าจอก่อนยิง server — บอกข้อที่ติดทันทีใต้ช่อง (server ยังตรวจซ้ำเป็น guard) */
  function tryClose() {
    const errs: Record<string, string> = {};
    for (const m of evaluation.missing) errs[`item-${m.id}`] = missingMsg(m.label);
    for (const f of evaluation.failedWithoutNote) errs[`note-${f.id}`] = noteMsg(f.label);
    if (Object.keys(errs).length) {
      setCloseErrors(errs);
      focusFirstError(errs, { summaryRef });
      return;
    }
    setCloseErrors({});
    runClose();
  }

  async function closeIncomplete() {
    // ข้อไม่ผ่านต้องมีสาเหตุเสมอ แม้ปิดทั้งที่ตรวจไม่ครบ
    const errs: Record<string, string> = {};
    for (const f of evaluation.failedWithoutNote) errs[`note-${f.id}`] = noteMsg(f.label);
    if (Object.keys(errs).length) {
      setCloseErrors(errs);
      focusFirstError(errs, { summaryRef });
      return;
    }
    const reason = await prompt({
      title: "ปิดงานทั้งที่ตรวจไม่ครบ",
      description: `ยังไม่ได้ตอบข้อบังคับ ${evaluation.missing.length} ข้อ — ผลตรวจจะถูกบันทึกเป็น "ไม่ผ่าน" ระบุเหตุผลที่ต้องปิดก่อน`,
      label: "เหตุผล",
      placeholder: "เช่น เครื่องถูกยืมไปใช้ ตรวจไม่ครบ ต้องนัดใหม่…",
    });
    if (reason == null) return;
    setCloseErrors({});
    runClose(reason);
  }

  function saveNotes() {
    startNotes(async () => {
      const r = await savePmProgress(schedule.id, notes);
      if (r.success) toast.success("บันทึกหมายเหตุงานแล้ว");
      else toast.error(r.error ?? "บันทึกไม่สำเร็จ");
    });
  }

  // จัดกลุ่มตามหัวข้อ (section) — ข้อที่อยู่ก่อนหัวข้อแรกอยู่กลุ่มไม่มีชื่อ
  const groups = useMemo(() => {
    const out: { title: string | null; items: PanelItem[] }[] = [];
    for (const it of items) {
      if (it.kind === "section") out.push({ title: it.label, items: [] });
      else {
        if (out.length === 0) out.push({ title: null, items: [] });
        out[out.length - 1].items.push(it);
      }
    }
    return out;
  }, [items]);

  const done = schedule.status === "done";
  const existingTicket = items.find((i) => i.repairTicket)?.repairTicket ?? null;

  return (
    <div className="space-y-4">
      {promptDialog}
      {exitDialog}

      <SectionCard
        title="ข้อมูลงาน"
        icon={<ClipboardCheck className="h-4 w-4 text-primary" aria-hidden />}
        actions={
          done ? (
            <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
              <a href={`/api/pm/${schedule.id}/overlay-pdf`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-xs text-primary hover:underline sm:min-h-0">
                <Printer className="h-3.5 w-3.5" aria-hidden /> พิมพ์ใบบันทึกผล
              </a>
              {canCreate && <CopyPmRoundDialog source={{ kind: "schedule", id: schedule.id }} subject={schedule.pmNo} variant="button" />}
            </div>
          ) : null
        }
      >
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
          <Fact label="อุปกรณ์" wide>
            {schedule.assetId ? (
              <Link href={`/assets/item/${schedule.assetId}`} className="text-primary hover:underline">
                {schedule.deviceName} <span className="font-mono text-xs text-muted-foreground">({schedule.assetId})</span>
              </Link>
            ) : (
              schedule.deviceName
            )}
          </Fact>
          <Fact label="สถานที่">{schedule.location ?? "-"}</Fact>
          <Fact label="ผู้รับผิดชอบ">{schedule.assignedToName ?? "-"}</Fact>
          <Fact label="กำหนดทำ">{formatDate(schedule.dueDate)}</Fact>
          {schedule.templateLabel && <Fact label="แม่แบบ Checklist" wide>{schedule.templateLabel}</Fact>}
          <Fact label="สถานะ">
            {done ? (
              <Badge variant="outline" className="border-primary/25 bg-primary/10 text-primary">
                <CheckCircle2 className="mr-1 inline h-3 w-3" aria-hidden /> ปิดงานแล้ว{schedule.completedDate ? ` · ${formatDate(schedule.completedDate)}` : ""}
              </Badge>
            ) : schedule.status === "in_progress" ? (
              <Badge variant="outline" className="border-warm/25 bg-warm/10 text-warm">กำลังดำเนินการ</Badge>
            ) : (
              <Badge variant="outline" className="border-destructive/25 bg-destructive/10 text-destructive">รอดำเนินการ</Badge>
            )}
          </Fact>
          {done && schedule.closedByEmail && <Fact label="ปิดงานโดย">{schedule.closedByEmail}</Fact>}
        </dl>
        {!canUpdate && !done && <p className="mt-2 text-xs text-muted-foreground">บัญชีนี้ดูผลได้อย่างเดียว — ไม่มีสิทธิ์บันทึกผล PM</p>}
      </SectionCard>

      {/* แถบความคืบหน้าติดบน: top-16 = ใต้ TopBar (h-16 sticky) */}
      <div className="sticky top-16 z-10 -mx-1 rounded-xl border border-border bg-card px-3 py-2 shadow-sm">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
          <span className="font-medium text-foreground tabular-nums">
            ตอบแล้ว {progress.requiredAnswered}/{progress.requiredTotal} ข้อบังคับ
          </span>
          <span className="inline-flex items-center gap-1 text-primary"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> ผ่าน {progress.pass}</span>
          <span className={cn("inline-flex items-center gap-1", progress.fail > 0 ? "font-medium text-destructive" : "text-muted-foreground")}>
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> ไม่ผ่าน {progress.fail}
          </span>
          <span className="text-muted-foreground">N/A {progress.na}</span>
          {editable && evaluation.missing.length > 0 && (
            <button type="button" onClick={nextUnanswered} className="ml-auto inline-flex min-h-11 items-center gap-1 text-primary hover:underline sm:min-h-0">
              ไปข้อถัดไปที่ยังไม่ตอบ <ChevronRight className="h-3.5 w-3.5" aria-hidden />
            </button>
          )}
        </div>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${progress.requiredTotal ? Math.round((progress.requiredAnswered / progress.requiredTotal) * 100) : 0}%` }} />
        </div>
      </div>

      <FormErrorSummary ref={summaryRef} errors={closeErrors} />

      {items.length === 0 && (
        <SectionCard title="รายการตรวจ">
          <p className="text-sm text-muted-foreground">งานนี้ไม่มีรายการตรวจ</p>
        </SectionCard>
      )}

      {groups.map((g, gi) => {
        const unanswered = g.items.filter((i) => i.kind === "passfail" && i.result == null).map((i) => i.id);
        return (
          <SectionCard
            key={gi}
            title={g.title ?? "รายการตรวจ"}
            actions={
              editable && unanswered.length > 0 ? (
                <Button type="button" size="sm" variant="outline" disabled={passing} onClick={() => passSection(unanswered)} title="ตั้ง ผ่าน ให้ข้อที่ยังไม่ตอบในหมวดนี้ (ไม่ทับข้อที่ตอบแล้ว)">
                  {passing && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />} ผ่านทั้งหมวดที่ยังไม่ตอบ ({unanswered.length})
                </Button>
              ) : null
            }
            contentClassName="divide-y divide-border/60"
          >
            {g.items.map((item) => (
              <ItemRow
                key={item.id}
                item={item}
                editable={editable}
                draft={drafts[item.id] ?? ""}
                onDraft={(v) => {
                  setDrafts((p) => ({ ...p, [item.id]: v }));
                  clearCloseError(`item-${item.id}`);
                }}
                onCommitNumber={() => commitNumber(item)}
                numError={numErrors[item.id]}
                closeError={closeErrors[`item-${item.id}`]}
                noteError={closeErrors[`note-${item.id}`]}
                previous={previous[item.label]}
                save={saves[item.id]}
                noteDraft={noteDrafts[item.id] ?? ""}
                onNoteDraft={(v) => setNoteDrafts((p) => ({ ...p, [item.id]: v }))}
                onNoteBlur={() => void saveNote(item)}
                noteOpen={!!noteOpen[item.id] || !!(noteDrafts[item.id] ?? "").trim()}
                onToggleNote={() => setNoteOpen((p) => ({ ...p, [item.id]: !p[item.id] }))}
                textDraft={textDrafts[item.id] ?? ""}
                onTextDraft={(v) => setTextDrafts((p) => ({ ...p, [item.id]: v }))}
                onTextBlur={() => {
                  const v = (textDrafts[item.id] ?? "").trim();
                  if (v !== (item.valueText ?? "")) void saveAnswer(item, { valueText: v });
                }}
                onPick={(r) => void saveAnswer(item, { result: item.result === r ? null : r })}
                repairSlot={
                  editable && canOpenRepair && !item.repairTicket && item.result === "fail" ? (
                    // เครื่องหนึ่งเปิดใบซ่อมค้างได้ใบเดียว — ถ้าข้ออื่นในงาน PM นี้เปิดไว้แล้ว ให้ผูกข้อนี้เข้าใบเดิมแทนเปิดใหม่
                    existingTicket ? (
                      <Button type="button" variant="ghost" className="min-h-11 gap-1.5 text-xs sm:min-h-8" onClick={() => void onRepairCreated(item, existingTicket)}>
                        <Wrench className="h-3.5 w-3.5" aria-hidden /> ผูกกับใบซ่อม {existingTicket.ticketNo} ที่เปิดไว้แล้ว
                      </Button>
                    ) : schedule.assetDbId != null ? (
                      <OpenRepairDialog
                        prefillAsset={{ id: schedule.assetDbId, assetId: schedule.assetId ?? "", label: schedule.deviceName }}
                        defaultType="internal"
                        defaultSymptom={`ตรวจ PM ${schedule.pmNo}: ${item.label}${item.valueNumber != null ? ` = ${item.valueNumber}${item.unit ? ` ${item.unit}` : ""}` : ""} ไม่ผ่าน${(noteDrafts[item.id] ?? item.note ?? "").trim() ? ` — ${(noteDrafts[item.id] ?? item.note ?? "").trim()}` : ""}`}
                        triggerLabel="เปิดใบซ่อมจากข้อนี้"
                        triggerVariant="ghost"
                        triggerClassName="min-h-11 gap-1.5 text-xs sm:min-h-8"
                        onCreated={(t) => void onRepairCreated(item, t)}
                      />
                    ) : (
                      <p className="text-xs text-muted-foreground">งานนี้ไม่ได้ผูกกับอุปกรณ์ในระบบ — เปิดใบซ่อมจากหน้าอุปกรณ์แทน</p>
                    )
                  ) : null
                }
              />
            ))}
          </SectionCard>
        );
      })}

      <SectionCard title={done ? "สรุปผล" : "สรุปและปิดงาน"}>
        <div className="space-y-3">
          <Field label="บันทึกรายละเอียด/อะไหล่ที่ใช้">
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} disabled={!editable} placeholder="รายละเอียดการดำเนินงาน อะไหล่ที่เปลี่ยน…" />
          </Field>

          <p className={cn("text-sm", evaluation.overall === "ผ่าน" ? "text-primary" : "text-foreground")} aria-live="polite">
            ผลรวมจากรายข้อ:{" "}
            <b className={evaluation.overall === "ผ่าน" ? "text-primary" : "text-destructive"}>{evaluation.overall}</b>
            {evaluation.failed.length > 0 && ` — ไม่ผ่าน ${evaluation.failed.length} ข้อ`}
            {evaluation.missing.length > 0 && ` — ยังไม่ตอบข้อบังคับ ${evaluation.missing.length} ข้อ`}
          </p>

          {editable && (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" disabled={savingNotes} onClick={saveNotes}>
                {savingNotes && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} บันทึกหมายเหตุงาน
              </Button>
              <Button type="button" variant="primary" disabled={closing} onClick={tryClose}>
                {closing && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} ปิดงาน PM
              </Button>
              {evaluation.missing.length > 0 && (
                <Button type="button" variant="ghost" disabled={closing} onClick={() => void closeIncomplete()}>
                  ปิดงานทั้งที่ตรวจไม่ครบ
                </Button>
              )}
            </div>
          )}
        </div>
      </SectionCard>
    </div>
  );
}

function Fact({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={cn("min-w-0", wide && "col-span-2")}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-foreground">{children}</dd>
    </div>
  );
}

function ItemRow(props: {
  item: PanelItem;
  editable: boolean;
  draft: string;
  onDraft: (v: string) => void;
  onCommitNumber: () => void;
  numError?: string;
  closeError?: string;
  noteError?: string;
  previous?: PreviousPmValue;
  save?: SaveState;
  noteDraft: string;
  onNoteDraft: (v: string) => void;
  onNoteBlur: () => void;
  noteOpen: boolean;
  onToggleNote: () => void;
  textDraft: string;
  onTextDraft: (v: string) => void;
  onTextBlur: () => void;
  onPick: (r: PmItemResultValue) => void;
  /** ปุ่ม "เปิดใบซ่อมจากข้อนี้" (หรือคำอธิบายถ้าเปิดไม่ได้) — วางในกล่องข้อไม่ผ่าน */
  repairSlot?: React.ReactNode;
}) {
  const { item, editable } = props;
  const fid = `item-${item.id}`;
  const labelNode = (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5">
      <span className="text-sm font-medium text-foreground">{item.label}</span>
      {item.autoTicked && (
        <Badge variant="outline" className="gap-1 text-2xs font-normal text-muted-foreground">
          <Bot className="h-3 w-3 shrink-0" aria-hidden /> ระบบติ๊กให้อัตโนมัติ
        </Badge>
      )}
    </span>
  );
  const outOfRange = item.kind === "number" && item.valueNumber != null && isOutOfRange(item, item.valueNumber);
  const draftNum = item.kind === "number" ? parseNumberInput(props.draft) : null;
  const draftOut = draftNum != null && Number.isFinite(draftNum) && isOutOfRange(item, draftNum);

  return (
    <div className="space-y-2 py-3 first:pt-0 last:pb-0">
      {item.kind === "passfail" && (
        <Field group id={`f-${fid}`} label={labelNode} required={item.required} error={props.closeError}>
          {editable ? (
            <div role="radiogroup" aria-label={item.label} className="grid grid-cols-3 gap-2 sm:flex sm:max-w-md">
              {(["pass", "fail", "na"] as const).map((r) => {
                const on = item.result === r;
                return (
                  <button
                    key={r}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => props.onPick(r)}
                    className={cn(
                      "min-h-11 rounded-xl border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 sm:min-h-9 sm:flex-1",
                      on ? RESULT_STYLE[r] : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"
                    )}
                  >
                    {r === "na" ? "N/A" : RESULT_LABEL[r]}
                  </button>
                );
              })}
            </div>
          ) : (
            <ReadonlyResult result={item.result} />
          )}
        </Field>
      )}

      {item.kind === "number" && (
        <Field
          id={`f-${fid}`}
          label={labelNode}
          required={item.required}
          error={props.numError ?? props.closeError}
          hint={[rangeText(item), props.previous ? `ครั้งก่อน: ${props.previous.value}${props.previous.unit ? ` ${props.previous.unit}` : ""} (${formatDate(props.previous.date)})` : ""].filter(Boolean).join(" · ") || undefined}
        >
          {editable ? (
            <div className="flex max-w-xs items-center gap-2">
              <Input
                inputMode="decimal"
                autoComplete="off"
                spellCheck={false}
                value={props.draft}
                onChange={(e) => props.onDraft(e.target.value)}
                onBlur={props.onCommitNumber}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    (e.target as HTMLInputElement).blur();
                  }
                }}
                placeholder="กรอกค่าที่วัดได้…"
              />
              {item.unit && <span className="shrink-0 text-sm text-muted-foreground">{item.unit}</span>}
            </div>
          ) : (
            <p className="text-sm text-foreground">{item.valueNumber != null ? `${item.valueNumber}${item.unit ? ` ${item.unit}` : ""}` : "-"}</p>
          )}
          {(editable ? draftOut : outOfRange) && (
            <p className="inline-flex items-center gap-1 text-xs font-medium text-destructive">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> นอกเกณฑ์ → นับเป็นไม่ผ่าน
            </p>
          )}
        </Field>
      )}

      {item.kind === "text" && (
        <Field id={`f-${fid}`} label={labelNode} required={item.required} error={props.closeError}>
          {editable ? (
            <Textarea value={props.textDraft} onChange={(e) => props.onTextDraft(e.target.value)} onBlur={props.onTextBlur} rows={2} placeholder="พิมพ์ข้อสังเกต…" />
          ) : (
            <p className="whitespace-pre-wrap text-sm text-foreground">{item.valueText || "-"}</p>
          )}
        </Field>
      )}

      {/* ข้อที่ไม่ผ่าน/นอกเกณฑ์: กางกล่องสาเหตุติดใต้ข้อทันที (progressive disclosure — DESIGN.md §7) */}
      {item.result === "fail" ? (
        <FormPanel tone="destructive" title="ข้อนี้ไม่ผ่าน — ระบุสาเหตุที่พบ">
          <Field id={`f-note-${item.id}`} label="สาเหตุ/หมายเหตุ" required error={props.noteError}>
            {editable ? (
              <Textarea
                value={props.noteDraft}
                onChange={(e) => props.onNoteDraft(e.target.value)}
                onBlur={props.onNoteBlur}
                rows={2}
                placeholder="พบอะไร เช่น พัดลมตัวที่ 2 ไม่หมุน…"
              />
            ) : (
              <p className="whitespace-pre-wrap text-sm text-foreground">{item.note || "-"}</p>
            )}
          </Field>
          {props.repairSlot}
          {item.repairTicket && (
            <Link href={`/repairs/${item.repairTicket.ticketNo}`} className="inline-flex min-h-11 items-center gap-1.5 text-sm text-primary hover:underline sm:min-h-0">
              <Wrench className="h-3.5 w-3.5" aria-hidden /> เปิดใบซ่อมแล้ว {item.repairTicket.ticketNo}
            </Link>
          )}
        </FormPanel>
      ) : (
        editable &&
        item.kind !== "text" && (
          <div>
            <button type="button" onClick={props.onToggleNote} aria-expanded={props.noteOpen} className="inline-flex min-h-11 items-center gap-1 text-xs text-muted-foreground hover:text-foreground sm:min-h-0">
              {props.noteOpen ? <ChevronDown className="h-3.5 w-3.5" aria-hidden /> : <ChevronRight className="h-3.5 w-3.5" aria-hidden />} หมายเหตุ
            </button>
            {props.noteOpen && (
              <Textarea
                aria-label={`หมายเหตุของข้อ ${item.label}`}
                value={props.noteDraft}
                onChange={(e) => props.onNoteDraft(e.target.value)}
                onBlur={props.onNoteBlur}
                rows={2}
                className="mt-1"
                placeholder="หมายเหตุเพิ่มเติม (ไม่บังคับ)…"
              />
            )}
          </div>
        )
      )}
      {!editable && item.result !== "fail" && item.note && <p className="text-xs text-muted-foreground">หมายเหตุ: {item.note}</p>}

      {props.save && <SaveBadge save={props.save} />}
    </div>
  );
}

function ReadonlyResult({ result }: { result: PmItemResultValue | null }) {
  if (!result) return <p className="text-sm text-muted-foreground">ยังไม่ได้ตอบ</p>;
  return (
    <Badge variant="outline" className={RESULT_STYLE[result]}>
      {RESULT_LABEL[result]}
    </Badge>
  );
}

function SaveBadge({ save }: { save: SaveState }) {
  if (save.status === "saving") {
    return (
      <p className="inline-flex items-center gap-1 text-xs text-muted-foreground" aria-live="polite">
        <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> กำลังบันทึก…
      </p>
    );
  }
  if (save.status === "saved") {
    return (
      <p className="inline-flex items-center gap-1 text-xs text-primary" aria-live="polite">
        <CheckCircle2 className="h-3 w-3" aria-hidden /> บันทึกแล้ว
      </p>
    );
  }
  return (
    <p role="alert" className="flex flex-wrap items-center gap-x-2 text-xs text-destructive">
      <span>บันทึกข้อนี้ไม่สำเร็จ — {save.message}</span>
      {save.retry && (
        <button type="button" onClick={save.retry} className="min-h-11 font-medium underline sm:min-h-0">
          ลองอีกครั้ง
        </button>
      )}
    </p>
  );
}
