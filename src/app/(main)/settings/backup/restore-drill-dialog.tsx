"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { NX_DLG } from "@/styles/nx-fonts";
import { cn, formatDate, formatDateTime, todayISOInThailand } from "@/lib/utils";
import { recordRestoreDrill } from "@/lib/actions/backup";
import type { BackupFile } from "@/lib/backup";
import {
  DRILL_TARGETS, DRILL_RESULTS, RESTORE_DRILL_CHECKS, DRILL_INTERVAL_MONTHS, addMonthsISO, validateDrill, type DrillErrors,
} from "@/lib/backup-drill.pure";

/**
 * หน้าต่างบันทึกผลซ้อมกู้คืน — บันทึกอย่างเดียว ไม่ได้กู้ข้อมูลในระบบ
 * แบบที่ผู้ใช้เลือก: docs/mockups/it-gaps-5-7.html ส่วนที่ 6 · ตรวจด้วย validateDrill ชุดเดียวกับฝั่ง server
 * ปุ่มบันทึกเปิดเสมอ (DESIGN.md §7) — error ขึ้นใต้ช่อง
 */
export function RestoreDrillDialog({ backups, onClose, onSaved }: {
  backups: BackupFile[];
  onClose: () => void;
  onSaved: (nextDue: string) => void;
}) {
  const today = todayISOInThailand();
  const [drilledOn, setDrilledOn] = useState(today);
  const [backupFile, setBackupFile] = useState(backups[0]?.name ?? "");
  const [target, setTarget] = useState<string>("test_db");
  const [minutes, setMinutes] = useState("");
  const [checks, setChecks] = useState<Set<string>>(new Set());
  const [result, setResult] = useState<string>("pass");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<DrillErrors>({});
  const [pending, start] = useTransition();

  const minutesNum = minutes.trim() === "" ? null : Number(minutes);
  const input = { drilledOn, backupFile, target, durationMin: minutesNum, checks: [...checks], result, note };
  const nextDue = /^\d{4}-\d{2}-\d{2}$/.test(drilledOn) ? addMonthsISO(drilledOn, DRILL_INTERVAL_MONTHS) : null;

  const toggleCheck = (k: string) => setChecks((prev) => { const n = new Set(prev); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  function save() {
    const e = validateDrill(input, today);
    if (minutes.trim() !== "" && !Number.isFinite(minutesNum)) e.durationMin = "ใส่เป็นตัวเลขนาที";
    setErrors(e);
    if (Object.keys(e).length) return;
    start(async () => {
      const r = await recordRestoreDrill(input);
      if (!r.success) { if (r.errors) setErrors(r.errors); toast.error(r.error ?? "บันทึกผลซ้อมไม่สำเร็จ"); return; }
      toast.success(`บันทึกผลซ้อมแล้ว · รอบถัดไป ${formatDate(r.nextDue ?? "")}`);
      onSaved(r.nextDue ?? "");
    });
  }

  const pill = (on: boolean) => cn("inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-3.5 text-sm", on ? "border-foreground bg-muted" : "border-border");

  return (
    <Dialog open onOpenChange={(v) => { if (!v && !pending) onClose(); }}>
      <DialogContent className={cn(NX_DLG, "grid max-h-[calc(100dvh-32px)] max-w-[640px] gap-5 overflow-y-auto")} onInteractOutside={(e) => e.preventDefault()}>
        <div className="grid gap-1.5">
          <DialogTitle className="text-xl font-normal">บันทึกผลซ้อมกู้คืน</DialogTitle>
          <DialogDescription className="text-[13.5px] leading-relaxed text-muted-foreground">บันทึกอย่างเดียว ไม่ได้กู้คืนข้อมูลจริงในระบบ · แก้หรือลบภายหลังไม่ได้ (เก็บเป็นหลักฐาน ISO)</DialogDescription>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="วันที่ซ้อม" required error={errors.drilledOn}>
            <DatePicker value={drilledOn} onChange={setDrilledOn} clearable={false} quick="past" max={today} />
          </Field>
          <Field label="ใช้เวลากู้ (นาที)" hint="ใช้เป็นตัวเลขเวลากู้คืนจริง (RTO)" error={errors.durationMin}>
            <Input inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/[^\d]/g, ""))} placeholder="เช่น 40" />
          </Field>
        </div>

        <Field label="ไฟล์ที่ใช้กู้" required error={errors.backupFile}>
          <Select value={backupFile} onChange={(e) => setBackupFile(e.target.value)}>
            {backups.length === 0 && <option value="">— ไม่มีไฟล์สำรองในระบบ —</option>}
            {backups.map((b, i) => <option key={b.name} value={b.name}>{formatDateTime(b.createdAt)} · {b.name}{i === 0 ? " (ล่าสุด)" : ""}</option>)}
          </Select>
        </Field>

        <Field label="กู้ไปที่" required group error={errors.target}>
          <div className="flex flex-wrap gap-1.5" role="radiogroup">
            {DRILL_TARGETS.map((t) => (
              <label key={t.key} className={pill(target === t.key)}>
                <input type="radio" name="drill-target" checked={target === t.key} onChange={() => setTarget(t.key)} className="h-[18px] w-[18px] accent-foreground" />{t.label}
              </label>
            ))}
          </div>
        </Field>

        <Field label="ตรวจอะไรแล้วบ้าง" group>
          <ul className="overflow-hidden rounded-2xl border border-border">
            {RESTORE_DRILL_CHECKS.map((c) => (
              <li key={c.key} className="border-t border-border first:border-t-0">
                <label className="grid min-h-12 cursor-pointer grid-cols-[22px_minmax(0,1fr)] items-center gap-2.5 px-3.5 py-1 text-sm hover:bg-muted/40">
                  <input type="checkbox" checked={checks.has(c.key)} onChange={() => toggleCheck(c.key)} className="h-[18px] w-[18px] accent-primary" />{c.label}
                </label>
              </li>
            ))}
          </ul>
        </Field>

        <Field label="ผล" required group error={errors.result}>
          <div className="flex flex-wrap gap-1.5" role="radiogroup">
            {DRILL_RESULTS.map((t) => (
              <label key={t.key} className={pill(result === t.key)}>
                <input type="radio" name="drill-result" checked={result === t.key} onChange={() => setResult(t.key)} className="h-[18px] w-[18px] accent-foreground" />{t.label}
              </label>
            ))}
          </div>
        </Field>

        <Field label="หมายเหตุ" hint="ผลไม่ผ่านหรือผ่านบางส่วนต้องกรอก" required={result !== "pass"} error={errors.note}>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={2000} placeholder="ปัญหาที่เจอ สิ่งที่ต้องแก้ก่อนรอบหน้า" />
        </Field>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <p className="m-0 min-w-0 flex-[1_1_240px] text-[13.5px] text-muted-foreground">{nextDue ? <>รอบถัดไป <b className="font-medium text-foreground">{formatDate(nextDue)}</b> · ลงบันทึกการใช้งาน</> : null}</p>
          <div className="flex flex-wrap gap-2.5">
            <Button variant="outline" className="min-h-11 px-[18px]" onClick={onClose} disabled={pending}>ยกเลิก</Button>
            <Button className="min-h-11 px-[18px]" onClick={save} disabled={pending} loading={pending}>บันทึก</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
