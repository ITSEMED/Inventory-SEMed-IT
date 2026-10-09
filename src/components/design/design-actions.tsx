"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogHeader, DialogFooter, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { formatDate, todayISOInThailand } from "@/lib/utils";
import { nxFontVars } from "@/styles/nx-fonts";
import { PAUSE_REASONS, type DesignActionKey, type DesignRow } from "@/lib/design/view";
import {
  acceptDesignRequest, updateDesignRequestStatus, startDesignPause, resumeDesignRequest,
  deliverDesignRequest, updateCommittedDueDate,
} from "@/lib/actions/design-requests";

export type DesignStaff = { email: string; fullName: string };
type Target = Pick<DesignRow, "id" | "title" | "requestedKey" | "committedKey" | "assignedToEmail">;
type Result = { ok: boolean; error?: string };

/** คลาสของหน้าต่างในหน้านี้ — ตัวแปรฟอนต์ของธีม + ธงให้ nx-theme.css ใช้ฟอนต์เดียวกับหน้า */
export const NX_DIALOG = `${nxFontVars} nx-dlg`;

const DONE: Record<DesignActionKey | "due", string> = {
  accept: "รับงานแล้ว", start: "เริ่มทำงานแล้ว", review: "ส่งให้ผู้ขอตรวจแล้ว", back: "กลับไปแก้ต่อแล้ว",
  deliver: "ส่งงานแล้ว", pause: "หยุดนาฬิกาแล้ว", resume: "ทำงานต่อแล้ว กำหนดส่งถูกเลื่อนตามเวลาที่หยุด", due: "แก้วันที่ยืนยันส่งแล้ว",
};

/**
 * เจ้าของ "ทำขั้นถัดไป" ของงานกราฟิก — ใช้ทั้งแถวในรายการและหน้ารายละเอียด เพื่อให้ปุ่มเดียวกันทำงานเหมือนกันทุกที่
 * ขั้นที่ไม่ต้องกรอกอะไร (เริ่มทำ / ส่งตรวจ / แก้ต่อ / ทำงานต่อ) ยิง action ทันที ที่เหลือเปิดหน้าต่าง
 * ปุ่มยืนยันเปิดเสมอ — กรอกไม่ครบขึ้น error ใต้ช่อง และ action ฝั่ง server ตรวจซ้ำอีกชั้น (DESIGN.md §7)
 */
export function useDesignActions({ staff, currentEmail }: { staff: DesignStaff[]; currentEmail: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [open, setOpen] = useState<{ kind: "accept" | "pause" | "deliver" | "due"; job: Target } | null>(null);

  function exec(id: number, fn: () => Promise<Result>, done: string, after?: () => void) {
    setBusyId(id);
    start(async () => {
      const res = await fn();
      setBusyId(null);
      if (!res.ok) { toast.error(res.error ?? "ทำรายการไม่สำเร็จ"); return; }
      toast.success(done);
      after?.();
      router.refresh();
    });
  }

  function run(key: DesignActionKey | "due", job: Target) {
    if (key === "start") exec(job.id, () => updateDesignRequestStatus(job.id, "in_progress"), DONE.start);
    else if (key === "review") exec(job.id, () => updateDesignRequestStatus(job.id, "review"), DONE.review);
    else if (key === "back") exec(job.id, () => updateDesignRequestStatus(job.id, "in_progress"), DONE.back);
    else if (key === "resume") exec(job.id, () => resumeDesignRequest(job.id), DONE.resume);
    else setOpen({ kind: key, job });
  }

  const close = () => setOpen(null);
  const job = open?.job;
  const dialogs: ReactNode = (
    <>
      <Dialog open={open?.kind === "accept"} onOpenChange={(v) => { if (!v) close(); }}>
        <DialogContent className={NX_DIALOG}>
          {job && open?.kind === "accept" && (
            <AcceptForm key={job.id} job={job} staff={staff} defaultAssignee={job.assignedToEmail ?? currentEmail ?? ""} pending={pending}
              onSubmit={(date, assignee) => exec(job.id, () => acceptDesignRequest(job.id, { committedDueDate: date, assignedToEmail: assignee || undefined }), DONE.accept, close)} onCancel={close} />
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={open?.kind === "pause"} onOpenChange={(v) => { if (!v) close(); }}>
        <DialogContent className={NX_DIALOG}>
          {job && open?.kind === "pause" && (
            <PauseForm key={job.id} pending={pending} onCancel={close}
              onSubmit={(reason, note) => exec(job.id, () => startDesignPause(job.id, { reason, note }), DONE.pause, close)} />
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={open?.kind === "deliver"} onOpenChange={(v) => { if (!v) close(); }}>
        <DialogContent className={NX_DIALOG}>
          {job && open?.kind === "deliver" && (
            <DeliverForm key={job.id} pending={pending} onCancel={close}
              onSubmit={(items) => exec(job.id, () => deliverDesignRequest(job.id, items), DONE.deliver, close)} />
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={open?.kind === "due"} onOpenChange={(v) => { if (!v) close(); }}>
        <DialogContent className={NX_DIALOG}>
          {job && open?.kind === "due" && (
            <DueForm key={job.id} defaultDate={job.committedKey ?? job.requestedKey} pending={pending} onCancel={close}
              onSubmit={(date) => exec(job.id, () => updateCommittedDueDate(job.id, date), DONE.due, close)} />
          )}
        </DialogContent>
      </Dialog>
    </>
  );

  return { run, exec, pending, busyId, dialogs };
}

function Foot({ pending, label, onCancel, onOk }: { pending: boolean; label: string; onCancel: () => void; onOk: () => void }) {
  return (
    <DialogFooter>
      <Button type="button" variant="outline" className="!h-11 px-5" onClick={onCancel} disabled={pending}>ยกเลิก</Button>
      <Button type="button" className="!h-11 px-5" loading={pending} onClick={onOk}>{label}</Button>
    </DialogFooter>
  );
}

function AcceptForm({ job, staff, defaultAssignee, pending, onSubmit, onCancel }: {
  job: Target; staff: DesignStaff[]; defaultAssignee: string; pending: boolean;
  onSubmit: (date: string, assignee: string) => void; onCancel: () => void;
}) {
  const today = todayISOInThailand();
  const [date, setDate] = useState(job.requestedKey >= today ? job.requestedKey : today);
  const [assignee, setAssignee] = useState(staff.some((s) => s.email === defaultAssignee) ? defaultAssignee : "");
  const [error, setError] = useState<string>();
  return (
    <>
      <DialogHeader>
        <DialogTitle>รับงานและยืนยันวันส่ง</DialogTitle>
        <DialogDescription>ผู้ขออยากได้งานภายใน {formatDate(job.requestedKey)} ถ้าทำไม่ทันให้ใส่วันที่ทำได้จริง ผู้ขอจะเห็นวันนี้ในหน้าติดตาม</DialogDescription>
      </DialogHeader>
      <Field label="วันที่จะส่งงาน" required error={error} hint="วันนี้ใช้วัดผล KPI ส่งงานตรงกำหนด">
        <DatePicker value={date} onChange={(v) => { setDate(v); setError(undefined); }} min={today} clearable={false} />
      </Field>
      <Field label="ผู้รับผิดชอบ">
        <Select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
          <option value="">ยังไม่มอบหมาย</option>
          {staff.map((s) => <option key={s.email} value={s.email}>{s.fullName}</option>)}
        </Select>
      </Field>
      <Foot pending={pending} label="ยืนยันรับงาน" onCancel={onCancel} onOk={() => { if (!date) { setError("เลือกวันที่จะส่งงาน"); return; } onSubmit(date, assignee); }} />
    </>
  );
}

function PauseForm({ pending, onSubmit, onCancel }: { pending: boolean; onSubmit: (reason: string, note: string) => void; onCancel: () => void }) {
  const [reason, setReason] = useState<string>(PAUSE_REASONS[0]);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  return (
    <>
      <DialogHeader>
        <DialogTitle>หยุดนาฬิกา</DialogTitle>
        <DialogDescription>เวลาที่หยุดไม่นับเป็นความล่าช้า และกำหนดส่งจะถูกเลื่อนให้เมื่อกลับมาทำต่อ</DialogDescription>
      </DialogHeader>
      <Field label="รออะไรอยู่">
        <Select value={reason} onChange={(e) => setReason(e.target.value)}>
          {PAUSE_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
        </Select>
      </Field>
      <Field label="รายละเอียด" required error={error}>
        <Textarea value={note} onChange={(e) => { setNote(e.target.value); setError(undefined); }} rows={3} placeholder="เช่น รอไฟล์โลโก้ความละเอียดสูงจากผู้ขอ" />
      </Field>
      <Foot pending={pending} label="หยุดนาฬิกา" onCancel={onCancel} onOk={() => { if (!note.trim()) { setError("บอกสั้น ๆ ว่ารออะไร"); return; } onSubmit(reason, note.trim()); }} />
    </>
  );
}

function DeliverForm({ pending, onSubmit, onCancel }: { pending: boolean; onSubmit: (items: string[]) => void; onCancel: () => void }) {
  const [text, setText] = useState("");
  return (
    <>
      <DialogHeader>
        <DialogTitle>ส่งงาน</DialogTitle>
        <DialogDescription>งานจะถูกปิด และนับเวลาส่งจริงเทียบกับวันที่ยืนยันไว้</DialogDescription>
      </DialogHeader>
      <Field label="ไฟล์หรือรายการที่ส่งมอบ" hint="ไม่บังคับ · บรรทัดละ 1 รายการ">
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder="เช่น ป้ายไวนิล 3x1.5m.pdf" />
      </Field>
      <Foot pending={pending} label="ยืนยันส่งงาน" onCancel={onCancel} onOk={() => onSubmit(text.split("\n").map((s) => s.trim()).filter(Boolean))} />
    </>
  );
}

function DueForm({ defaultDate, pending, onSubmit, onCancel }: { defaultDate: string; pending: boolean; onSubmit: (date: string) => void; onCancel: () => void }) {
  const [date, setDate] = useState(defaultDate);
  const [error, setError] = useState<string>();
  return (
    <>
      <DialogHeader>
        <DialogTitle>แก้วันที่ยืนยันส่ง</DialogTitle>
        <DialogDescription>ใช้เมื่อตกลงวันใหม่กับผู้ขอแล้ว การแก้ไขถูกบันทึกในประวัติ · งวด KPI ที่ล็อกแล้วแก้ไม่ได้</DialogDescription>
      </DialogHeader>
      <Field label="วันที่จะส่งงาน" required error={error}>
        <DatePicker value={date} onChange={(v) => { setDate(v); setError(undefined); }} clearable={false} />
      </Field>
      <Foot pending={pending} label="บันทึก" onCancel={onCancel} onOk={() => { if (!date) { setError("เลือกวันที่จะส่งงาน"); return; } onSubmit(date); }} />
    </>
  );
}
