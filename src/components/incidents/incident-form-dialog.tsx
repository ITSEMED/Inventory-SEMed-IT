"use client";

import { DateTimePicker } from "@/components/ui/time-picker";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { NX_DIALOG } from "@/components/design/design-actions";
import { focusFirstError } from "@/lib/focus-first-error";
import { saveIncident } from "@/lib/actions/incidents";
import { CATEGORY_TH, RESPONSIBILITY_TH, fmtMinutes, type IncidentCategoryKey, type IncidentResponsibilityKey } from "@/lib/incident-report";
import { cn } from "@/lib/utils";
import type { IncidentViewRow } from "@/lib/incidents-view";

const TH_OFFSET_MS = 7 * 60 * 60 * 1000;
/** ISO → ค่าที่ <input type="datetime-local"> รับได้ (เวลาไทย ไม่ใช่ UTC หรือเวลาของเครื่อง) */
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  return new Date(new Date(iso).getTime() + TH_OFFSET_MS).toISOString().slice(0, 16);
}
/** ค่าจาก datetime-local (เวลาไทย) → ms */
function toMs(v: string): number | null {
  if (!v) return null;
  const ms = new Date(`${v}:00Z`).getTime() - TH_OFFSET_MS;
  return Number.isFinite(ms) ? ms : null;
}
const toIso = (v: string) => { const ms = toMs(v); return ms == null ? null : new Date(ms).toISOString(); };
const nowInput = () => new Date(Date.now() + TH_OFFSET_MS).toISOString().slice(0, 16);

type Form = {
  title: string; category: IncidentCategoryKey;
  detectedAt: string; actionStartedAt: string; mitigatedAt: string; restoredAt: string;
  responsibility: IncidentResponsibilityKey; vendorId: string; cause: string; note: string;
};
type TimeKey = "detectedAt" | "actionStartedAt" | "mitigatedAt" | "restoredAt";

function initialForm(row: IncidentViewRow | null): Form {
  return {
    title: row?.title ?? "", category: row?.category ?? "network",
    detectedAt: row ? toLocalInput(row.detIso) : nowInput(),
    actionStartedAt: toLocalInput(row?.actIso ?? null), mitigatedAt: toLocalInput(row?.mitIso ?? null), restoredAt: toLocalInput(row?.resIso ?? null),
    responsibility: row?.responsibility ?? "undetermined", vendorId: row?.vendorId ? String(row.vendorId) : "",
    cause: row?.cause ?? "", note: row?.note ?? "",
  };
}

/**
 * ระยะห่างระหว่างจุดเวลา คำนวณทันทีที่กรอก และข้อความเมื่อลำดับเวลาผิด — กติกาเดียวกับ saveIncident() ฝั่ง server
 * (server ตรวจซ้ำเสมอ ที่นี่มีไว้ให้เห็นก่อนกดบันทึก)
 */
function timeline(f: Form): Record<TimeKey, { hint: string; error?: string }> {
  const det = toMs(f.detectedAt), act = toMs(f.actionStartedAt), mit = toMs(f.mitigatedAt), res = toMs(f.restoredAt);
  const span = (a: number, b: number) => fmtMinutes(Math.max(0, (b - a) / 60000));
  const before = "ต้องไม่ก่อนเวลาที่รู้เหตุ";
  return {
    detectedAt: det == null ? { hint: "", error: "ระบุเวลาที่รู้เหตุ เป็นจุดเริ่มจับเวลา" } : { hint: "จุดเริ่มจับเวลา" },
    actionStartedAt: act == null ? { hint: "ยังไม่ลง ช่วงนี้นับเข้า KPI M3" }
      : det != null && act < det ? { hint: "", error: before } : { hint: det != null ? `เริ่มลงมือใน ${span(det, act)}` : "" },
    mitigatedAt: mit == null ? { hint: "เว้นว่างได้ถ้าไม่มีทางเลี่ยง" }
      : det != null && mit < det ? { hint: "", error: before }
      : res != null && mit > res ? { hint: "", error: "ต้องไม่หลังเวลาที่ระบบกลับมาปกติจริง" }
      : { hint: det != null ? `ผู้ใช้เดือดร้อน ${span(det, mit)}` : "" },
    restoredAt: res == null ? { hint: "เว้นว่างได้ถ้ายังไม่จบ" }
      : det != null && res < det ? { hint: "", error: before }
      : { hint: mit != null && mit <= res ? `รอผู้ให้บริการ ${span(mit, res)}` : det != null ? `ผู้ใช้เดือดร้อน ${span(det, res)}` : "" },
  };
}

const TIME_FIELDS: { key: TimeKey; label: string }[] = [
  { key: "detectedAt", label: "รู้เหตุ" },
  { key: "actionStartedAt", label: "เริ่มลงมือ / แจ้งผู้ให้บริการ" },
  { key: "mitigatedAt", label: "ผู้ใช้กลับมาทำงานได้ (รวมทางเลี่ยงชั่วคราว)" },
  { key: "restoredAt", label: "ระบบกลับมาปกติจริง" },
];

/**
 * หน้าต่างบันทึก/แก้ไขเหตุขัดข้อง — เรียงตามเวลา 4 จุด (docs/adr/0019) แต่ละจุดมีปุ่ม "ตอนนี้"
 * ผู้เรียกใส่ `key` ตามรายการที่เปิด เพื่อให้ค่าในฟอร์มเริ่มใหม่ทุกครั้ง
 */
export function IncidentFormDialog({ row, vendors, open, onOpenChange }: {
  /** null = บันทึกเหตุใหม่ */
  row: IncidentViewRow | null;
  vendors: { id: number; name: string }[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [initial] = useState(() => initialForm(row));
  const [f, setF] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const summaryRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const isDirty = open && (Object.keys(initial) as (keyof Form)[]).some((k) => f[k] !== initial[k]);
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const tl = timeline(f);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => { setF((s) => ({ ...s, [k]: v })); setErrors((e) => ({ ...e, [k]: "" })); };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!f.title.trim()) errs.title = "กรอกเรื่องก่อนบันทึก เช่น อินเทอร์เน็ตหลักขาด ทั้งอาคาร 115";
    for (const { key } of TIME_FIELDS) { const msg = tl[key].error; if (msg) errs[key] = msg; }
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const res = await saveIncident({
        id: row?.id, category: f.category, title: f.title,
        detectedAt: toIso(f.detectedAt) ?? "", actionStartedAt: toIso(f.actionStartedAt), mitigatedAt: toIso(f.mitigatedAt), restoredAt: toIso(f.restoredAt),
        responsibility: f.responsibility, vendorId: f.vendorId ? Number(f.vendorId) : null,
        cause: f.cause, note: f.note,
      });
      if (!res.success) { toast.error(res.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success(row ? "บันทึกการแก้ไขแล้ว" : "บันทึกเหตุขัดข้องแล้ว");
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <>
      {confirmDialog}
      <Dialog open={open} onOpenChange={(o) => { if (!pending) guardClose(o, onOpenChange); }}>
        <DialogContent className={cn(NX_DIALOG, "max-h-[88dvh] max-w-2xl overflow-y-auto")}>
          <DialogHeader>
            <DialogTitle>{row ? `แก้ไขเหตุขัดข้อง #${row.id}` : "บันทึกเหตุขัดข้อง"}</DialogTitle>
            <DialogDescription>กรอกเท่าที่รู้ตอนนี้ จุดเวลาที่เหลือกลับมาลงทีหลังได้</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="contents" noValidate>
            <div className="grid gap-5">
              <FormErrorSummary ref={summaryRef} errors={errors} />

              <fieldset className="grid min-w-0 gap-3">
                <legend className="mb-2 text-sm font-medium">อะไรใช้งานไม่ได้</legend>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                  <Field label="เรื่อง" required error={errors.title} id="f-title">
                    <Input value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="เช่น อินเทอร์เน็ตหลักขาด ทั้งอาคาร 115" maxLength={200} />
                  </Field>
                  <Field label="ระบบ">
                    <Select value={f.category} onChange={(e) => set("category", e.target.value as IncidentCategoryKey)}>
                      {(Object.keys(CATEGORY_TH) as IncidentCategoryKey[]).map((k) => <option key={k} value={k}>{CATEGORY_TH[k]}</option>)}
                    </Select>
                  </Field>
                </div>
              </fieldset>

              <fieldset className="grid min-w-0">
                <legend className="mb-3 text-sm font-medium">เวลา 4 จุด</legend>
                {TIME_FIELDS.map(({ key, label }, i) => {
                  const filled = f[key] !== "";
                  const error = errors[key] || (filled ? tl[key].error : undefined);
                  return (
                    <div key={key} className={cn("relative grid grid-cols-[20px_minmax(0,1fr)] gap-x-3", i < TIME_FIELDS.length - 1 && "pb-4")}>
                      <span aria-hidden="true" className={cn("mx-[5px] mt-1.5 h-[9px] w-[9px] rounded-full", filled ? "bg-foreground" : "border border-muted-foreground")} />
                      {i < TIME_FIELDS.length - 1 && <span aria-hidden="true" className="absolute bottom-0 left-[9px] top-5 w-px bg-border" />}
                      <Field label={label} required={key === "detectedAt"} error={error} hint={error ? undefined : tl[key].hint || undefined} id={`f-${key}`}>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                          <DateTimePicker value={f[key]} onChange={(nv: string) => set(key, nv)} quick="past" />
                          <Button type="button" variant="outline" onClick={() => set(key, nowInput())} aria-label={`ใส่เวลาตอนนี้ในช่อง ${label}`}>ตอนนี้</Button>
                        </div>
                      </Field>
                    </div>
                  );
                })}
              </fieldset>

              <fieldset className="grid min-w-0 gap-3">
                <legend className="mb-2 text-sm font-medium">ต้นเหตุ</legend>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {/* "สาเหตุอยู่ที่ใคร" แยกจาก "ระบบอะไรล่ม" โดยเจตนา — ระบบรู้ตั้งแต่นาทีแรก ส่วนอันนี้รู้หลังตรวจสอบเสร็จ (docs/adr/0019) */}
                  <Field label="สาเหตุอยู่ที่ใคร" hint="รู้หลังตรวจสอบเสร็จ เลือกยังสรุปไม่ได้ไว้ก่อนได้">
                    <Select value={f.responsibility} onChange={(e) => set("responsibility", e.target.value as IncidentResponsibilityKey)}>
                      {(["undetermined", "internal", "external"] as IncidentResponsibilityKey[]).map((k) => <option key={k} value={k}>{RESPONSIBILITY_TH[k]}</option>)}
                    </Select>
                  </Field>
                  <Field label="ผู้ให้บริการ" hint="ใช้สะสมสถิติเวลารอ ไว้ต่อรอง SLA">
                    <Select value={f.vendorId} onChange={(e) => set("vendorId", e.target.value)}>
                      <option value="">ไม่ระบุ</option>
                      {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                    </Select>
                  </Field>
                </div>
                <Field label="สาเหตุ">
                  <Textarea rows={2} value={f.cause} onChange={(e) => set("cause", e.target.value)} />
                </Field>
                <Field label="การแก้ไข / หมายเหตุ" hint="ระบบอื่นที่ล่มตามสาเหตุเดียวกันให้เขียนไว้ที่นี่ ไม่ต้องบันทึกแยก">
                  <Textarea rows={2} value={f.note} onChange={(e) => set("note", e.target.value)} />
                </Field>
              </fieldset>
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => guardClose(false, onOpenChange)} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>บันทึก</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
