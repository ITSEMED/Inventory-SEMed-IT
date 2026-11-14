"use client";

import { useMemo, useRef, useState, useTransition, type CSSProperties, type ReactNode } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Bot, Check, ChevronDown, ChevronLeft, ChevronRight, Loader2, Printer, Trash2, Wrench } from "lucide-react";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { useConfirm, usePrompt } from "@/components/ui/use-confirm";
import { usePageExitGuard } from "@/hooks/use-page-exit-guard";
import { focusFirstError, focusFieldByKey } from "@/lib/focus-first-error";
import { cn, formatDate } from "@/lib/utils";
import { completePmSchedule, deletePmSchedule, linkPmItemRepair, passPmItems, savePmItemAnswer, savePmProgress } from "@/lib/actions/pm";
import { OpenRepairDialog } from "@/components/repairs/open-repair-dialog";
import { CopyPmRoundDialog } from "@/components/pm/copy-pm-round-dialog";
import {
  evaluateClose,
  isAnswered,
  isOutOfRange,
  parseNumberInput,
  resolveAnswer,
  summarizeProgress,
  type PmItemKindValue,
  type PmItemResultValue,
} from "@/lib/pm-item-result";
import type { PreviousPmValue } from "@/lib/queries/pm-previous-values";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "@/components/pm/nx-pm.css";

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
  batchNo: string | null;
};

type SaveState = { status: "saving" | "saved" | "error"; message?: string; retry?: () => void };

const RESULT_LABEL: Record<PmItemResultValue, string> = { pass: "ผ่าน", fail: "ไม่ผ่าน", na: "ไม่เกี่ยว" };
const RESULT_COLOR: Record<PmItemResultValue, string> = { pass: "var(--nx-ok)", fail: "var(--nx-crit)", na: "var(--nx-muted)" };
const STATUS: Record<Schedule["status"], { label: string; c: string }> = {
  pending: { label: "รอตรวจ", c: "var(--nx-muted)" },
  in_progress: { label: "กำลังตรวจ", c: "var(--nx-info)" },
  done: { label: "ปิดงานแล้ว", c: "var(--nx-ok)" },
};
const vars = (v: Record<string, string | number>) => v as CSSProperties;

const missingMsg = (label: string) => `${label} — ยังไม่ได้ตอบ เลือกผลหรือกรอกค่า`;
const noteMsg = (label: string) => `${label} — ไม่ผ่าน ต้องระบุสาเหตุที่พบ`;

function rangeText(it: Pick<PanelItem, "minValue" | "maxValue" | "unit">): string {
  const u = it.unit ? ` ${it.unit}` : "";
  if (it.minValue != null && it.maxValue != null) return `เกณฑ์ ${it.minValue}–${it.maxValue}${u}`;
  if (it.minValue != null) return `เกณฑ์ ไม่ต่ำกว่า ${it.minValue}${u}`;
  if (it.maxValue != null) return `เกณฑ์ ไม่เกิน ${it.maxValue}${u}`;
  return "";
}

/**
 * หน้าบันทึกผล/ดูผล PM รายงาน ธีม nx — แบบที่อนุมัติ: docs/mockups/pm-nx-minimal.html (แบบ A มุมมอง "หน้าบันทึกผล")
 * เห็นทุกข้อในหน้าเดียว (ใช้หน้าเครื่องด้วยมือถือ): ความคืบหน้าติดบน → ข้อตรวจเป็นหมวด | สรุปและปิดงาน
 * ทุกคำตอบบันทึกทันทีทีละข้อ · ผลรวมผ่าน/ไม่ผ่านมาจากรายข้อ (evaluateClose) ไม่มีใครเลือกเอง · กติกาปิดงานตรวจซ้ำฝั่ง server
 */
export function PmTaskPanel({
  schedule,
  items: initialItems,
  previous,
  canUpdate,
  canOpenRepair,
  canCreate,
  canDelete,
}: {
  schedule: Schedule;
  items: PanelItem[];
  previous: Record<string, PreviousPmValue>;
  canUpdate: boolean;
  canOpenRepair: boolean;
  canCreate: boolean;
  canDelete: boolean;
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
  const [deleting, startDelete] = useTransition();
  const summaryRef = useRef<HTMLDivElement | null>(null);
  const { prompt, dialog: promptDialog } = usePrompt();
  const { confirm, dialog: confirmDialog } = useConfirm();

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

  async function remove() {
    if (!(await confirm({ title: `ลบแผน PM ${schedule.pmNo}?`, description: "แผนถูกย้ายไปถังขยะพร้อมผลที่บันทึกไว้ กู้คืนได้ที่ ตั้งค่า → ถังขยะ", confirmLabel: "ลบแผน", tone: "destructive" }))) return;
    startDelete(async () => {
      const r = await deletePmSchedule(schedule.id);
      if (!r.success) { toast.error(r.error ?? "ลบไม่สำเร็จ"); return; }
      toast.success(`ลบแผน PM ${schedule.pmNo} แล้ว`);
      router.push("/pm");
      router.refresh();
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
  const counted = items.filter((i) => i.kind !== "section");
  const next = editable ? evaluation.missing[0] : undefined;
  const overallColor = evaluation.overall === "ผ่าน" ? "var(--nx-ok)" : "var(--nx-crit)";
  const cellClass = (i: PanelItem) => (i.result === "pass" ? "ok" : i.result === "fail" ? "bad" : i.result === "na" ? "na" : isAnswered(i) ? "ok" : undefined);
  const why: [string, string][] = [
    ...evaluation.failed.map((f): [string, string] => ["var(--nx-crit)", `ไม่ผ่าน: ${f.label}`]),
    ...(evaluation.missing.length ? [["var(--nx-warn)", `ยังไม่ตอบข้อบังคับ ${evaluation.missing.length} ข้อ`] as [string, string]] : []),
    ...(editable ? evaluation.failedWithoutNote.map((f): [string, string] => ["var(--nx-warn)", `ยังไม่ได้กรอกสาเหตุของข้อ "${f.label}"`]) : []),
  ];
  if (why.length === 0) why.push(["var(--nx-ok)", "ทุกข้อบังคับตอบแล้ว และไม่มีข้อที่ไม่ผ่าน"]);

  return (
    <div className="nxr nxrp nxpm">
      <div className="nxr-wrap">
        {promptDialog}
        {confirmDialog}
        {exitDialog}

        <Link href="/pm" className="nxpm-back"><ChevronLeft aria-hidden="true" />แผนงานบำรุงรักษา (PM)</Link>

        <header className="nxrp-title">
          <div>
            <h1>{schedule.deviceName}</h1>
            <p>
              <b translate="no">{schedule.pmNo}</b>
              {schedule.assetId && <> · <Link href={`/assets/item/${schedule.assetId}`} className="nxpm-mono" translate="no">{schedule.assetId}</Link></>}
              {schedule.location ? ` · ${schedule.location}` : ""}
            </p>
          </div>
          <span className="nxr-st" style={vars({ "--c": STATUS[schedule.status].c })}>{STATUS[schedule.status].label}{done && schedule.completedDate ? ` · ${formatDate(schedule.completedDate)}` : ""}</span>
        </header>

        <section className="nxpm-panel nxpm-now" aria-label="ความคืบหน้าของการตรวจ">
          <div className="nxpm-nowt">
            <p aria-live="polite">
              {done ? `ผลรวม: ${evaluation.overall}` : next ? `ข้อถัดไป: ${next.label}` : counted.length === 0 ? "งานนี้ไม่มีรายการตรวจ" : "ตอบครบทุกข้อบังคับแล้ว"}
              <small>
                ตอบแล้ว {progress.requiredAnswered} จาก {progress.requiredTotal} ข้อบังคับ · ผ่าน {progress.pass} · ไม่ผ่าน {progress.fail} · ไม่เกี่ยว {progress.na}
                {editable ? " · บันทึกให้อัตโนมัติทุกข้อ" : !done ? " · บัญชีนี้ดูผลได้อย่างเดียว ไม่มีสิทธิ์บันทึกผล PM" : ""}
              </small>
            </p>
            {next && <button type="button" className="nxr-btn" onClick={nextUnanswered}>ไปข้อถัดไปที่ยังไม่ตอบ<ChevronDown aria-hidden="true" /></button>}
          </div>
          {counted.length > 0 && (
            <span className="nxpm-cells" role="img" aria-label={`ผลรายข้อ ${counted.length} ข้อ: ผ่าน ${progress.pass} ไม่ผ่าน ${progress.fail} ไม่เกี่ยว ${progress.na} ยังไม่ตอบ ${progress.total - progress.answered}`}>
              {counted.map((i) => <i key={i.id} className={cellClass(i)} />)}
            </span>
          )}
        </section>

        <FormErrorSummary ref={summaryRef} errors={closeErrors} />

        <div className="nxpm-cols">
          <div className="nxpm-col">
            {counted.length === 0 && <section className="nxpm-panel nxpm-box"><h2>รายการตรวจ</h2><p className="nxpm-none" style={{ border: 0, padding: 0, textAlign: "left" }}>งานนี้ไม่มีรายการตรวจ</p></section>}
            {groups.filter((g) => g.items.length > 0 || g.title).map((g, gi) => {
              const unanswered = g.items.filter((i) => i.kind === "passfail" && i.result == null).map((i) => i.id);
              const title = g.title ?? "รายการตรวจ";
              return (
                <section key={gi} className="nxpm-panel nxpm-grp" aria-label={title}>
                  <div className="nxpm-boxh">
                    <h2>{title}</h2>
                    {editable && unanswered.length > 0 ? (
                      <button type="button" className="nxr-btn" disabled={passing} onClick={() => passSection(unanswered)} title="ตั้ง ผ่าน ให้ข้อที่ยังไม่ตอบในหมวดนี้ (ไม่ทับข้อที่ตอบแล้ว)">
                        {passing && <Loader2 className="animate-spin" aria-hidden="true" />}ผ่านทั้งหมวดที่ยังไม่ตอบ ({unanswered.length})
                      </button>
                    ) : <p>{g.items.filter((i) => isAnswered(i)).length} จาก {g.items.length} ข้อ</p>}
                  </div>
                  {g.items.map((item) => (
                    <ItemRow
                      key={item.id}
                      item={item}
                      editable={editable}
                      isNext={next?.id === item.id}
                      draft={drafts[item.id] ?? ""}
                      onDraft={(v) => { setDrafts((p) => ({ ...p, [item.id]: v })); clearCloseError(`item-${item.id}`); }}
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
                            <button type="button" className="nxr-btn" onClick={() => void onRepairCreated(item, existingTicket)}>
                              <Wrench aria-hidden="true" />ผูกกับใบซ่อม {existingTicket.ticketNo} ที่เปิดไว้แล้ว
                            </button>
                          ) : schedule.assetDbId != null ? (
                            <OpenRepairDialog
                              prefillAsset={{ id: schedule.assetDbId, assetId: schedule.assetId ?? "", label: schedule.deviceName }}
                              defaultType="internal"
                              defaultSymptom={`ตรวจ PM ${schedule.pmNo}: ${item.label}${item.valueNumber != null ? ` = ${item.valueNumber}${item.unit ? ` ${item.unit}` : ""}` : ""} ไม่ผ่าน${(noteDrafts[item.id] ?? item.note ?? "").trim() ? ` — ${(noteDrafts[item.id] ?? item.note ?? "").trim()}` : ""}`}
                              triggerLabel="เปิดใบซ่อมจากข้อนี้"
                              triggerVariant="ghost"
                              triggerClassName="nxr-btn"
                              onCreated={(t) => void onRepairCreated(item, t)}
                            />
                          ) : (
                            <span>งานนี้ไม่ได้ผูกกับอุปกรณ์ในระบบ เปิดใบซ่อมจากหน้าอุปกรณ์แทน</span>
                          )
                        ) : null
                      }
                    />
                  ))}
                </section>
              );
            })}
          </div>

          <div className="nxpm-col">
            <section className="nxpm-panel nxpm-box" aria-label={done ? "สรุปผล" : "สรุปและปิดงาน"}>
              <h2>{done ? "สรุปผล" : "สรุปและปิดงาน"}</h2>
              <div className="nxpm-verdict" style={vars({ "--c": overallColor })} aria-live="polite">
                <em>ผลรวมจากรายข้อ (ระบบคิดให้ ไม่มีใครเลือกเอง)</em>
                <b>{evaluation.overall}</b>
              </div>
              <ul className="nxpm-why">{why.map(([c, text]) => <li key={text} style={vars({ "--c": c })}>{text}</li>)}</ul>
              <div className="nxpm-fld">
                <label htmlFor="nxpm-notes">บันทึกรายละเอียด / อะไหล่ที่ใช้</label>
                {editable
                  ? <textarea id="nxpm-notes" className="nxpm-ta" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="รายละเอียดการดำเนินงาน อะไหล่ที่เปลี่ยน" />
                  : <p id="nxpm-notes" className="nxpm-rotext">{schedule.notes || "ไม่ได้บันทึก"}</p>}
              </div>
              {editable && (
                <>
                  <button type="button" className="nxr-btn pri" disabled={closing} onClick={tryClose}>{closing && <Loader2 className="animate-spin" aria-hidden="true" />}ปิดงาน PM</button>
                  <div className="nxpm-set">
                    <span>บันทึกหมายเหตุงานไว้ก่อน<small>ยังไม่ปิดงาน กลับมาตรวจต่อได้</small></span>
                    <button type="button" className="nxr-btn" disabled={savingNotes} onClick={saveNotes}>{savingNotes && <Loader2 className="animate-spin" aria-hidden="true" />}บันทึกหมายเหตุ</button>
                  </div>
                  {evaluation.missing.length > 0 && (
                    <div className="nxpm-set">
                      <span>ปิดงานทั้งที่ตรวจไม่ครบ<small>ต้องกรอกเหตุผล และผลรวมจะบันทึกเป็นไม่ผ่าน</small></span>
                      <button type="button" className="nxr-btn" disabled={closing} onClick={() => void closeIncomplete()}>ปิดแบบไม่ครบ</button>
                    </div>
                  )}
                </>
              )}
            </section>

            <section className="nxpm-panel nxpm-box" aria-label="ข้อมูลงาน">
              <h2>ข้อมูลงาน</h2>
              <dl className="nxpm-kv">
                <div><dt>ผู้รับผิดชอบ</dt><dd>{schedule.assignedToName ?? "ยังไม่ระบุ"}</dd></div>
                <div><dt>กำหนดทำ</dt><dd>{formatDate(schedule.dueDate)}</dd></div>
                {schedule.templateLabel && <div><dt>แม่แบบ Checklist</dt><dd>{schedule.templateLabel}</dd></div>}
                <div><dt>รอบ</dt><dd translate="no">{schedule.batchNo ?? "PM เดี่ยว"}</dd></div>
                {done && <div><dt>ปิดงานเมื่อ</dt><dd>{schedule.completedDate ? formatDate(schedule.completedDate) : "ไม่ได้บันทึก"}</dd></div>}
                {done && schedule.closedByEmail && <div><dt>ปิดงานโดย</dt><dd>{schedule.closedByEmail}</dd></div>}
              </dl>
            </section>

            <section className="nxpm-panel nxpm-box" aria-label="การจัดการอื่น">
              <h2>การจัดการอื่น</h2>
              <div className="nxpm-set">
                <span>พิมพ์ใบบันทึกผล<small>ใช้แบบฟอร์มที่ตั้งค่าไว้ ถ้ายังไม่ตั้งระบบจัดหน้าให้ · ใช้ได้ทุกสถานะ</small></span>
                <Link href={`/pm/task/${encodeURIComponent(schedule.pmNo)}/print`} className="nxr-btn"><Printer aria-hidden="true" />พิมพ์</Link>
              </div>
              {done && canCreate && (
                <div className="nxpm-set">
                  <span>สร้างรอบถัดไป<small>คัดลอกงานนี้เป็นแผนใหม่ด้วยวันที่ใหม่</small></span>
                  <CopyPmRoundDialog source={{ kind: "schedule", id: schedule.id }} subject={schedule.pmNo} variant="button" />
                </div>
              )}
              {canDelete && (
                <div className="nxpm-set">
                  <span>ลบแผน PM นี้<small>ย้ายไปถังขยะ กู้คืนได้ที่ตั้งค่า</small></span>
                  <button type="button" className="nxr-btn dng" disabled={deleting} onClick={remove}><Trash2 aria-hidden="true" />ลบแผน</button>
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

function ItemRow(props: {
  item: PanelItem;
  editable: boolean;
  /** ข้อบังคับข้อแรกที่ยังไม่ตอบ — เน้นให้เห็นว่าทำต่อจากตรงไหน */
  isNext: boolean;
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
  repairSlot?: ReactNode;
}) {
  const { item, editable } = props;
  const fid = `f-item-${item.id}`;
  const error = props.numError ?? props.closeError;
  const draftNum = item.kind === "number" ? parseNumberInput(props.draft) : null;
  // ตอนกรอกดูจากค่าที่พิมพ์อยู่ ตอนอ่านอย่างเดียวดูจากค่าที่บันทึกแล้ว
  const shownNum = editable ? (draftNum != null && Number.isFinite(draftNum) ? draftNum : null) : item.valueNumber;
  const range = rangeText(item);
  // หมายเหตุเสริมของข้อที่ไม่ได้ไม่ผ่าน (ข้อที่ไม่ผ่านมีช่องสาเหตุบังคับของตัวเอง)
  const canNote = editable && item.kind !== "text" && item.result !== "fail";

  return (
    <div className={cn("nxpm-item", props.isNext && "next")}>
      <div className="nxpm-q">
        <b>{item.label}{!item.required && <sup>ไม่บังคับ</sup>}</b>
        {props.previous && <span>รอบก่อน: {props.previous.value}{props.previous.unit ? ` ${props.previous.unit}` : ""} ({formatDate(props.previous.date)})</span>}
        {item.autoTicked && <span className="auto"><Bot aria-hidden="true" />ระบบติ๊กให้อัตโนมัติจากข้อมูล Agent</span>}
        {canNote && (
          <button type="button" className="nxpm-notebtn" aria-expanded={props.noteOpen} onClick={props.onToggleNote}>
            {props.noteOpen ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}หมายเหตุ
          </button>
        )}
      </div>

      {item.kind === "passfail" && (editable ? (
        <div id={fid} tabIndex={-1} role="radiogroup" aria-label={item.label} aria-invalid={error ? true : undefined} className="nxpm-pick">
          {(["pass", "fail", "na"] as const).map((r) => (
            <button key={r} type="button" role="radio" aria-checked={item.result === r} style={vars({ "--c": RESULT_COLOR[r] })} onClick={() => props.onPick(r)}>{RESULT_LABEL[r]}</button>
          ))}
        </div>
      ) : (
        <div className="nxpm-ro">{item.result ? <span className="nxrp-pill" style={vars({ "--c": RESULT_COLOR[item.result] })}>{RESULT_LABEL[item.result]}</span> : <span style={{ color: "var(--nx-muted)" }}>ยังไม่ได้ตอบ</span>}</div>
      ))}

      {item.kind === "number" && (
        <div className="nxpm-num">
          {editable ? (
            <input
              id={fid}
              className="nxpm-in"
              inputMode="decimal"
              autoComplete="off"
              spellCheck={false}
              value={props.draft}
              aria-label={`${item.label}${item.unit ? ` (${item.unit})` : ""}`}
              aria-invalid={error ? true : undefined}
              onChange={(e) => props.onDraft(e.target.value)}
              onBlur={props.onCommitNumber}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLInputElement).blur(); } }}
              placeholder="ค่าที่วัดได้"
            />
          ) : <span className="nxpm-ro" style={{ gridColumn: item.unit ? undefined : "1 / -1" }}>{item.valueNumber != null ? item.valueNumber : "ยังไม่ได้กรอก"}</span>}
          {item.unit && <em>{item.unit}</em>}
          {(range || shownNum != null) && (
            <small>
              {range}{range && shownNum != null ? " · " : ""}
              {shownNum != null && (isOutOfRange(item, shownNum)
                ? <span className="nxrp-pill" style={vars({ "--c": "var(--nx-crit)" })}>นอกเกณฑ์ ไม่ผ่าน</span>
                : <span className="nxrp-pill" style={vars({ "--c": "var(--nx-ok)" })}>อยู่ในเกณฑ์ ผ่าน</span>)}
            </small>
          )}
        </div>
      )}

      {item.kind === "text" && (
        <div className="nxpm-wide">
          {editable
            ? <textarea id={fid} className="nxpm-ta" value={props.textDraft} aria-label={item.label} aria-invalid={error ? true : undefined} onChange={(e) => props.onTextDraft(e.target.value)} onBlur={props.onTextBlur} placeholder="พิมพ์สิ่งที่สังเกตเห็น ถ้ามี" />
            : <p className="nxpm-rotext">{item.valueText || "ไม่ได้บันทึก"}</p>}
        </div>
      )}

      {error && <p className="nxpm-err" role="alert">{error}</p>}

      {/* ข้อที่ไม่ผ่าน/นอกเกณฑ์: กางกล่องสาเหตุติดใต้ข้อทันที (progressive disclosure — DESIGN.md §7) */}
      {item.result === "fail" ? (
        <div className="nxpm-fail">
          <div className="nxpm-fld">
            <label htmlFor={`f-note-${item.id}`}>สาเหตุที่ไม่ผ่าน (ต้องกรอกก่อนปิดงาน)</label>
            {editable
              ? <textarea id={`f-note-${item.id}`} className="nxpm-ta" value={props.noteDraft} aria-invalid={props.noteError ? true : undefined} onChange={(e) => props.onNoteDraft(e.target.value)} onBlur={props.onNoteBlur} placeholder="พบอะไร เช่น พัดลมตัวที่ 2 ไม่หมุน" />
              : <p id={`f-note-${item.id}`} className="nxpm-rotext">{item.note || "ไม่ได้บันทึก"}</p>}
            {props.noteError && <p className="nxpm-err" role="alert">{props.noteError}</p>}
          </div>
          <div className="row">
            <span>{item.repairTicket ? <>ผูกกับใบซ่อม <Link href={`/repairs/${item.repairTicket.ticketNo}`} className="nxpm-mono" translate="no">{item.repairTicket.ticketNo}</Link> แล้ว</> : "ยังไม่ได้เปิดใบซ่อมสำหรับข้อนี้"}</span>
            {props.repairSlot}
          </div>
        </div>
      ) : canNote && props.noteOpen ? (
        <div className="nxpm-wide">
          <textarea className="nxpm-ta" aria-label={`หมายเหตุของข้อ ${item.label}`} value={props.noteDraft} onChange={(e) => props.onNoteDraft(e.target.value)} onBlur={props.onNoteBlur} placeholder="หมายเหตุเพิ่มเติม (ไม่บังคับ)" />
        </div>
      ) : null}
      {!editable && item.result !== "fail" && item.note && <p className="nxpm-rotext nxpm-wide" style={{ color: "var(--nx-muted)" }}>หมายเหตุ: {item.note}</p>}

      {props.save && <SaveBadge save={props.save} />}
    </div>
  );
}

function SaveBadge({ save }: { save: SaveState }) {
  if (save.status === "saving") return <p className="nxpm-savest" aria-live="polite"><Loader2 className="animate-spin" aria-hidden="true" />กำลังบันทึก…</p>;
  if (save.status === "saved") return <p className="nxpm-savest" aria-live="polite"><Check aria-hidden="true" />บันทึกแล้ว</p>;
  return (
    <p role="alert" className="nxpm-savest err">
      <span>บันทึกข้อนี้ไม่สำเร็จ — {save.message}</span>
      {save.retry && <button type="button" onClick={save.retry}>ลองอีกครั้ง</button>}
    </p>
  );
}
