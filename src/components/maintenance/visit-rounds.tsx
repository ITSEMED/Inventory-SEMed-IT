"use client";

import { TimePicker } from "@/components/ui/time-picker";
import { useState, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2, Clock, PenLine, CircleAlert, CircleCheck, Pencil, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Combobox } from "@/components/ui/combobox";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ImageLightbox } from "@/components/ui/image-lightbox";
import { SignaturePad } from "@/components/repairs/signature-pad";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import {
  HOLD_REASONS, HOLD_REASON_TH, formatDuration, roundDurationMinutes, validateRound,
  type HoldReason, type RoundOutcome,
} from "@/lib/utils/visit-round";
import {
  addVisitRound, updateVisitRound, deleteVisitRound, signVisitRound, clearVisitRoundSignature,
} from "@/lib/actions/maintenance-visits";
import { listTechnicianNames } from "@/lib/actions/lookups";

export type VisitRound = {
  id: number;
  roundNo: number;
  visitDate: string;
  scheduledTime: string | null;
  startTime: string | null;
  endTime: string | null;
  technicianName: string | null;
  outcome: RoundOutcome;
  holdReason: HoldReason | null;
  holdNote: string | null;
  note: string | null;
  signatureUrl: string | null;
  signedAt: string | null;
};

type Draft = {
  visitDate: string;
  scheduledTime: string;
  startTime: string;
  endTime: string;
  technicianName: string;
  outcome: RoundOutcome;
  holdReason: HoldReason | "";
  holdNote: string;
  note: string;
};

const emptyDraft = (visitDate: string): Draft => ({
  visitDate, scheduledTime: "", startTime: "", endTime: "", technicianName: "",
  outcome: "hold", holdReason: "parts", holdNote: "", note: "",
});

const toDraft = (r: VisitRound): Draft => ({
  visitDate: r.visitDate.slice(0, 10),
  scheduledTime: r.scheduledTime ?? "",
  startTime: r.startTime ?? "",
  endTime: r.endTime ?? "",
  technicianName: r.technicianName ?? "",
  outcome: r.outcome,
  holdReason: r.holdReason ?? "parts",
  holdNote: r.holdNote ?? "",
  note: r.note ?? "",
});

const draftToInput = (d: Draft) => ({
  visitDate: d.visitDate,
  scheduledTime: d.scheduledTime || null,
  startTime: d.startTime || null,
  endTime: d.endTime || null,
  technicianName: d.technicianName || null,
  outcome: d.outcome,
  holdReason: d.outcome === "hold" ? (d.holdReason || null) as HoldReason | null : null,
  holdNote: d.holdNote || null,
  note: d.note || null,
});

/**
 * รอบที่ช่างเข้าหน้างาน — 1 ใบงานมีได้หลายรอบ
 *
 * เดิมระบบเก็บแค่ "วันที่เข้า" ช่องเดียวต่อใบงาน + ตารางลายเซ็นที่รู้แค่ว่าใครเซ็นตอนกี่โมง
 * งานที่ช่างมา 3 วันจึงบันทึกไม่ได้ว่าใครมาวันไหน เข้า-ออกกี่โมง และวันนั้นค้างเพราะอะไร
 */
export function VisitRounds({ visitId, rounds, defaultDate, closed }: {
  visitId: number;
  rounds: VisitRound[];
  /** วันตั้งต้นของรอบใหม่ — ใช้วันของรอบล่าสุด คนมักนัดรอบถัดไปใกล้ ๆ กัน */
  defaultDate: string;
  closed: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(defaultDate));
  const [formError, setFormError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<VisitRound | null>(null);
  const [technicianNames, setTechnicianNames] = useState<string[]>([]);
  useEffect(() => { listTechnicianNames().then(setTechnicianNames).catch(() => {}); }, []);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  function openAdd() {
    setDraft(emptyDraft(defaultDate));
    setFormError(null);
    setEditingId(null);
    setAdding(true);
  }
  function openEdit(r: VisitRound) {
    setDraft(toDraft(r));
    setFormError(null);
    setEditingId(r.id);
    setAdding(false);
  }
  function closeForm() {
    setAdding(false);
    setEditingId(null);
    setFormError(null);
  }

  function save() {
    const input = draftToInput(draft);
    // ตรวจฝั่งนี้ก่อนยิง — บอกผิดตรงช่องเร็วกว่ารอ round-trip (server ตรวจซ้ำอยู่ดี)
    // ขึ้นเป็น error ในตัวฟอร์ม ไม่ใช่ toast ลอย (กติกา error-placement — validation ต้องอยู่ติดฟอร์ม)
    const bad = validateRound(input);
    if (bad) { setFormError(bad); return; }
    setFormError(null);
    start(async () => {
      const r = editingId != null ? await updateVisitRound(editingId, input) : await addVisitRound(visitId, input);
      if (r.success) { toast.success(editingId != null ? "บันทึกรอบแล้ว" : "เพิ่มรอบเข้างานแล้ว"); closeForm(); router.refresh(); }
      else toast.error(r.error ?? "บันทึกไม่สำเร็จ");
    });
  }

  function confirmDelete() {
    const target = toDelete;
    if (!target) return;
    start(async () => {
      const r = await deleteVisitRound(target.id);
      if (r.success) { toast.success(`ลบรอบที่ ${target.roundNo} แล้ว`); setToDelete(null); router.refresh(); }
      else toast.error(r.error ?? "ลบไม่สำเร็จ");
    });
  }

  return (
    <div className="overflow-hidden rounded-xl bg-foreground/[0.02] p-3 ring-1 ring-inset ring-border">
      <p className="mb-1 text-xs font-semibold text-foreground">รอบที่ช่างเข้าหน้างาน ({rounds.length})</p>
      <p className="mb-2.5 text-2xs text-muted-foreground">
        งานเดียวเข้าได้หลายวัน/หลายคน — กด &ldquo;เพิ่มรอบเข้างาน&rdquo; ทุกครั้งที่ช่างมาอีกรอบ
        แต่ละรอบเก็บเวลานัด เวลาเข้า-ออก และเหตุผลที่ยังไม่จบ
      </p>

      <ol className="space-y-2">
        {rounds.map((r) => (
          <RoundCard
            key={r.id}
            round={r}
            closed={closed}
            editing={editingId === r.id}
            onEdit={() => openEdit(r)}
            onDelete={() => setToDelete(r)}
            onSign={(sig, name) => start(async () => {
              const res = await signVisitRound(r.id, sig, name);
              if (res.success) { toast.success("เซ็นรับงานแล้ว"); router.refresh(); } else toast.error(res.error ?? "บันทึกไม่สำเร็จ");
            })}
            onClearSignature={() => start(async () => {
              const res = await clearVisitRoundSignature(r.id);
              if (res.success) { toast.success("ลบลายเซ็นแล้ว"); router.refresh(); } else toast.error(res.error ?? "ลบไม่สำเร็จ");
            })}
            pending={pending}
            technicianNames={technicianNames}
            form={editingId === r.id ? <RoundForm draft={draft} set={set} pending={pending} error={formError} onSave={save} onCancel={closeForm} saveLabel="บันทึกรอบ" technicianNames={technicianNames} /> : null}
          />
        ))}
      </ol>

      {rounds.length === 0 && <p className="py-2 text-xs text-muted-foreground">ยังไม่มีรอบเข้างาน</p>}

      {!closed && (
        <div className="mt-2.5">
          {adding ? (
            <div className="overflow-hidden rounded-lg bg-primary/[0.04] p-2.5 ring-1 ring-inset ring-primary/30">
              <p className="mb-2 text-xs font-semibold text-foreground">รอบที่ {rounds.length + 1}</p>
              <RoundForm draft={draft} set={set} pending={pending} error={formError} onSave={save} onCancel={closeForm} saveLabel="เพิ่มรอบ" technicianNames={technicianNames} />
            </div>
          ) : (
            // ปุ่มหลักของหน้างาน — บนมือถือกินเต็มบรรทัดและสูง 44px กดขณะยืนถือของได้
            <Button size="sm" variant="outline" className="min-h-[44px] w-full gap-1.5 text-xs sm:min-h-0 sm:w-auto" onClick={openAdd}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" /> เพิ่มรอบเข้างาน
            </Button>
          )}
        </div>
      )}

      <ConfirmDialog
        open={toDelete != null}
        onOpenChange={(v) => { if (!v) setToDelete(null); }}
        title="ลบรอบเข้างานนี้?"
        description={toDelete ? (
          <>
            รอบที่ {toDelete.roundNo} วันที่ {formatDate(toDelete.visitDate)}
            {toDelete.technicianName ? ` (${toDelete.technicianName})` : ""} จะถูกลบพร้อมลายเซ็นของรอบนี้ — กู้คืนไม่ได้
          </>
        ) : ""}
        confirmLabel="ลบรอบนี้"
        pending={pending}
        onConfirm={confirmDelete}
      />
    </div>
  );
}

function RoundCard({ round: r, closed, editing, onEdit, onDelete, onSign, onClearSignature, pending, form, technicianNames }: {
  round: VisitRound;
  closed: boolean;
  editing: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onSign: (signatureDataUrl: string, technicianName: string) => void;
  onClearSignature: () => void;
  pending: boolean;
  form: React.ReactNode;
  technicianNames: string[];
}) {
  const [signing, setSigning] = useState(false);
  const [signName, setSignName] = useState(r.technicianName ?? "");
  const duration = formatDuration(roundDurationMinutes(r));
  const held = r.outcome === "hold";
  const holdText = r.holdReason === "other" ? r.holdNote?.trim() || "อื่นๆ" : r.holdReason ? HOLD_REASON_TH[r.holdReason] : null;

  return (
    <li className={cn("overflow-hidden rounded-lg px-2.5 py-2 ring-1 ring-inset", held ? "bg-warm/[0.04] ring-warm/30" : "bg-card ring-border")}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="rounded-md bg-foreground/[0.06] px-1.5 py-0.5 text-2xs font-semibold tabular-nums text-muted-foreground">
          รอบ {r.roundNo}
        </span>
        <span className="text-xs font-semibold tabular-nums text-foreground">{formatDate(r.visitDate)}</span>
        {r.scheduledTime && (
          <span className="inline-flex items-center gap-1 text-2xs tabular-nums text-muted-foreground">
            <Clock className="h-3 w-3" aria-hidden="true" /> นัด {r.scheduledTime}
          </span>
        )}
        {/* เวลาเข้า-ออกจริงคือสิ่งที่เอาไปคิดค่าแรง/ดูว่างานหนักแค่ไหน */}
        {r.startTime && (
          <span className="text-2xs tabular-nums text-muted-foreground">
            เข้า {r.startTime}{r.endTime ? ` – ออก ${r.endTime}` : " (ยังไม่ออก)"}
            {duration && <span className="ml-1 font-medium text-foreground">· {duration}</span>}
          </span>
        )}
        <span className={cn(
          "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-2xs font-semibold",
          held ? "border-warm/35 bg-warm/10 text-warm"
            : "border-primary/35 bg-primary/10 text-primary",
        )}>
          {held ? <CircleAlert className="h-3 w-3" aria-hidden="true" /> : <CircleCheck className="h-3 w-3" aria-hidden="true" />}
          {held ? "ค้างต่อ" : "จบงาน"}
        </span>
        {!closed && (
          <span className="ml-auto flex shrink-0 items-center gap-0.5">
            <Button variant="ghost" size="icon" className="h-11 w-11 sm:h-7 sm:w-7" aria-label={`แก้ไขรอบที่ ${r.roundNo}`} onClick={onEdit}>
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <Button variant="ghost" size="icon" className="h-11 w-11 text-muted-foreground hover:bg-destructive/10 hover:text-destructive sm:h-7 sm:w-7"
              aria-label={`ลบรอบที่ ${r.roundNo}`} onClick={onDelete}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </span>
        )}
      </div>

      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-2xs text-muted-foreground">
        <span>ช่าง: <span className="text-foreground">{r.technicianName ?? "ยังไม่ระบุ"}</span></span>
        {held && holdText && <span className="text-warm">ค้างเพราะ {holdText}</span>}
      </div>
      {r.note && <p className="mt-1 whitespace-pre-wrap break-words text-2xs text-muted-foreground">{r.note}</p>}

      {/* ลายเซ็นผูกกับรอบ ไม่ได้ลอยอยู่ที่ใบงาน — จะได้รู้ว่าเป็นลายเซ็นของวันไหน */}
      <div className="mt-2 border-t border-border/50 pt-2">
        {r.signatureUrl ? (
          <div className="flex items-center gap-3">
            <ImageLightbox src={r.signatureUrl} alt={`ลายเซ็น ${r.technicianName ?? ""} รอบ ${r.roundNo}`}
              className="h-12 w-28 shrink-0 rounded-lg border border-border bg-card" />
            <p className="min-w-0 flex-1 text-2xs text-muted-foreground">
              เซ็นเมื่อ {r.signedAt ? formatDateTime(r.signedAt) : "-"}
            </p>
            {!closed && (
              <Button variant="ghost" size="icon" className="h-11 w-11 text-muted-foreground hover:text-destructive sm:h-7 sm:w-7"
                aria-label={`ลบลายเซ็นรอบที่ ${r.roundNo}`} disabled={pending} onClick={onClearSignature}>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            )}
          </div>
        ) : closed ? (
          <p className="text-2xs text-muted-foreground">ไม่มีลายเซ็นของรอบนี้</p>
        ) : signing ? (
          <div className="space-y-2">
            <Field label="ชื่อช่างที่เซ็นรอบนี้">
              <Combobox value={signName} onChange={setSignName} options={technicianNames} placeholder="เลือก/พิมพ์ชื่อช่าง" />
            </Field>
            <SignaturePad onSave={(sig) => {
              if (!signName.trim()) return;
              onSign(sig, signName);
              setSigning(false);
            }} />
            <button type="button" onClick={() => setSigning(false)} className="text-xs text-muted-foreground hover:text-foreground">ยกเลิก</button>
          </div>
        ) : (
          <Button size="sm" variant="ghost" className="min-h-[44px] w-full gap-1.5 text-2xs sm:min-h-0 sm:w-auto" onClick={() => setSigning(true)}>
            <PenLine className="h-3.5 w-3.5" aria-hidden="true" /> ให้ช่างเซ็นรับงานรอบนี้
          </Button>
        )}
      </div>

      {editing && <div className="mt-2 overflow-hidden rounded-lg bg-primary/[0.04] p-2.5 ring-1 ring-inset ring-primary/30">{form}</div>}
    </li>
  );
}

function RoundForm({ draft: d, set, pending, error, onSave, onCancel, saveLabel, technicianNames }: {
  draft: Draft;
  set: <K extends keyof Draft>(k: K, v: Draft[K]) => void;
  pending: boolean;
  error: string | null;
  onSave: () => void;
  onCancel: () => void;
  saveLabel: string;
  technicianNames: string[];
}) {
  return (
    <div className="grid gap-2.5">
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      {/* วันที่กินเต็มบรรทัดเสมอ ส่วนช่องเวลา 3 ช่อง: ทดสอบจริงบนจอ 375px แล้วพบว่า 3 คอลัมน์แคบเกินไป —
          ไอคอนนาฬิกาในตัว <TimePicker  /> ของ Chrome ต้องการความกว้างขั้นต่ำ ไม่งั้นถูกครอบตัดครึ่งไอคอน
          (2 ช่องแรกในบรรดา 3 ช่องโดนตัดจริง เหลือแค่ช่องขวาสุดที่แสดงไอคอนเต็ม)
          จึงสแตกเต็มบรรทัดบนมือถือ แล้วค่อยเรียง 3 คอลัมน์ตอนจอกว้างพอ (sm: ขึ้นไป) */}
      <Field label="วันที่ช่างเข้า" required><DatePicker value={d.visitDate} onChange={(v) => set("visitDate", v)} /></Field>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {/* type="time" ให้คีย์บอร์ดมือถือขึ้นแป้นเวลา — ค่าที่ได้เป็น "HH:mm" ตรงกับที่เก็บใน DB พอดี */}
        <Field label="เวลานัด"><TimePicker value={d.scheduledTime} onChange={(nv: string) => set("scheduledTime", nv)} /></Field>
        <Field label="เข้าจริง"><TimePicker value={d.startTime} onChange={(nv: string) => set("startTime", nv)} /></Field>
        <Field label="ออก"><TimePicker value={d.endTime} onChange={(nv: string) => set("endTime", nv)} /></Field>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <Field label="ชื่อช่างที่มารอบนี้">
          <Combobox value={d.technicianName} onChange={(v) => set("technicianName", v)} options={technicianNames} placeholder="เลือก/พิมพ์ชื่อช่าง — เว้นได้ถ้ายังไม่รู้" />
        </Field>
        <Field label="ผลของรอบนี้">
          <Select value={d.outcome} onChange={(e) => set("outcome", e.target.value as RoundOutcome)}>
            <option value="hold">ค้างต่อ — ต้องมาอีกรอบ</option>
            <option value="done">จบงานในรอบนี้</option>
          </Select>
        </Field>
      </div>

      {/* ถามเหตุผลเฉพาะตอนที่ค้าง — ถามตลอดเวลาจะกลายเป็นช่องที่ทุกคนข้าม */}
      {d.outcome === "hold" && (
        <div className="grid gap-2.5 overflow-hidden rounded-lg bg-warm/[0.05] p-2.5 ring-1 ring-inset ring-warm/30">
          <Field label="ค้างเพราะอะไร" required>
            <Select value={d.holdReason} onChange={(e) => set("holdReason", e.target.value as HoldReason)}>
              {HOLD_REASONS.map((k) => <option key={k} value={k}>{HOLD_REASON_TH[k]}</option>)}
            </Select>
          </Field>
          <Field label="อธิบายเพิ่ม" required={d.holdReason === "other"}>
            <Input value={d.holdNote} onChange={(e) => set("holdNote", e.target.value)}
              placeholder={d.holdReason === "parts" ? "เช่น รอจอ 24 นิ้ว สั่งแล้ว 1 ก.พ." : "รายละเอียด"} />
          </Field>
        </div>
      )}

      <Field label="บันทึกงานที่ทำในรอบนี้">
        <Input value={d.note} onChange={(e) => set("note", e.target.value)} placeholder="เช่น ถอดเครื่องตรวจ พบพัดลมเสีย" />
      </Field>

      {/* มือถือ: ปุ่มหลักกินเต็มบรรทัดและอยู่ล่างสุด — นิ้วโป้งเอื้อมถึงง่ายที่สุด */}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="ghost" className="min-h-[44px] sm:min-h-0" size="sm" onClick={onCancel} disabled={pending}>ยกเลิก</Button>
        <Button variant="primary" className="min-h-[44px] sm:min-h-0" size="sm" loading={pending} onClick={onSave}>{saveLabel}</Button>
      </div>
    </div>
  );
}
