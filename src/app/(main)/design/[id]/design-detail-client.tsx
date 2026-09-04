"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { DesignRequestStatus } from "@prisma/client";
import { Pencil, Pause, Play, Send, Ban, UserCog, CalendarClock, Trash2 } from "lucide-react";
import { SectionCard } from "@/components/ui/section-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogHeader, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { useConfirm, usePrompt } from "@/components/ui/use-confirm";
import { formatDate, formatDateTime } from "@/lib/utils";
import { DESIGN_STATUS_META } from "@/lib/design/status";
import {
  acceptDesignRequest, assignDesignRequest, updateDesignRequestStatus, cancelDesignRequest,
  startDesignPause, resumeDesignRequest, deliverDesignRequest, editDesignPause, updateCommittedDueDate,
  deleteDesignRequest,
} from "@/lib/actions/design-requests";

type Attachment = { path: string; url: string | null };
type PauseDto = { id: number; startedAt: Date; endedAt: Date | null; reason: string; note: string; byEmail: string };
export type DesignRequestDto = {
  id: number; requestNo: string; trackToken: string | null;
  requesterName: string; requesterPhone: string | null; department: string | null;
  workType: string; title: string; description: string; sizeSpec: string | null; quantity: number | null; channel: string | null;
  requestedDueDate: Date; committedDueDate: Date | null;
  status: DesignRequestStatus; assignedToEmail: string | null;
  acceptedAt: Date | null; deliveredAt: Date | null; closedAt: Date | null;
  attachments: Attachment[]; deliverables: string[];
  createdAt: Date;
  pauses: PauseDto[];
};

const PAUSE_REASONS = ["รอข้อมูล/ไฟล์จากผู้ขอ", "รออนุมัติเนื้อหา", "รอคิวเครื่องพิมพ์/ผู้ผลิต", "อื่นๆ"];

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function toISO(d: Date | null): string {
  if (!d) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function toLocalDT(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function DesignDetailClient({ request, currentEmail, staff }: { request: DesignRequestDto; currentEmail: string | null; staff: { email: string; fullName: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const { prompt, dialog: promptDialog } = usePrompt();
  const { confirm, dialog: confirmDialog } = useConfirm();

  const [acceptOpen, setAcceptOpen] = useState(false);
  const [pauseOpen, setPauseOpen] = useState(false);
  const [deliverOpen, setDeliverOpen] = useState(false);
  const [dueDateOpen, setDueDateOpen] = useState(false);
  const [editPauseId, setEditPauseId] = useState<number | null>(null);

  function run(fn: () => Promise<{ ok: boolean; error?: string }>, onOk?: () => void) {
    setError("");
    start(async () => {
      const res = await fn();
      if (!res.ok) { setError(res.error ?? "เกิดข้อผิดพลาด"); return; }
      onOk?.();
      router.refresh();
    });
  }

  const meta = DESIGN_STATUS_META[request.status];
  const terminal = request.status === "delivered" || request.status === "cancelled";
  const hasOpenPause = request.pauses.some((p) => p.endedAt === null);

  async function onCancel() {
    const reason = await prompt({ title: "ยกเลิกงาน", label: "เหตุผลที่ยกเลิก", placeholder: "เช่น ผู้ขอยกเลิกเอง" });
    if (reason == null) return;
    run(() => cancelDesignRequest(request.id, reason));
  }

  async function onDelete() {
    const ok = await confirm({
      title: "ลบคำร้องนี้?",
      description: `"${request.title}" จะถูกย้ายไปถังขยะ (กู้คืนได้จาก /settings/trash) — ใช้สำหรับคำร้องที่คีย์ผิด/ทดสอบระบบเท่านั้น`,
      confirmLabel: "ลบ", tone: "destructive",
    });
    if (!ok) return;
    setError("");
    start(async () => {
      const res = await deleteDesignRequest(request.id);
      if (!res.ok) { setError(res.error ?? "เกิดข้อผิดพลาด"); return; }
      router.push("/design");
    });
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-1 lg:order-2">
        <SectionCard title="สถานะ & การดำเนินการ" icon={<UserCog className="h-4 w-4" />}>
          <div className="flex items-center gap-2">
            <Badge variant={meta.badge}>{meta.label}</Badge>
            {hasOpenPause && <span className="text-xs text-warm">⏸ กำลังหยุดนาฬิกา</span>}
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <div className="flex flex-wrap gap-2 pt-1">
            {request.status === "new" && (
              <Button size="sm" disabled={pending} onClick={() => setAcceptOpen(true)}>รับงาน</Button>
            )}
            {request.status === "accepted" && (
              <Button size="sm" disabled={pending} onClick={() => run(() => updateDesignRequestStatus(request.id, "in_progress"))}>เริ่มทำงาน</Button>
            )}
            {request.status === "in_progress" && (
              <Button size="sm" disabled={pending} onClick={() => run(() => updateDesignRequestStatus(request.id, "review"))}>ส่งตรวจ</Button>
            )}
            {request.status === "review" && (
              <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => updateDesignRequestStatus(request.id, "in_progress"))}>กลับไปทำต่อ</Button>
            )}
            {(request.status === "accepted" || request.status === "in_progress" || request.status === "review") && (
              <>
                <Button size="sm" variant="outline" disabled={pending} onClick={() => setPauseOpen(true)}><Pause className="h-3.5 w-3.5" />หยุดนาฬิกา</Button>
                <Button size="sm" variant="outline" disabled={pending} onClick={() => setDeliverOpen(true)}><Send className="h-3.5 w-3.5" />ส่งงาน</Button>
                <Button size="sm" variant="outline" disabled={pending} onClick={() => setDueDateOpen(true)}><CalendarClock className="h-3.5 w-3.5" />แก้วันส่ง</Button>
              </>
            )}
            {request.status === "waiting_info" && (
              <Button size="sm" disabled={pending} onClick={() => run(() => resumeDesignRequest(request.id))}><Play className="h-3.5 w-3.5" />ทำงานต่อ</Button>
            )}
            {!terminal && (
              <Button size="sm" variant="ghost" className="text-destructive" disabled={pending} onClick={onCancel}><Ban className="h-3.5 w-3.5" />ยกเลิกงาน</Button>
            )}
            <Button size="sm" variant="ghost" className="text-destructive" disabled={pending} onClick={onDelete}><Trash2 className="h-3.5 w-3.5" />ลบ (คีย์ผิด/ทดสอบ)</Button>
          </div>

          <Field label="ผู้รับผิดชอบ" className="pt-2">
            <Select
              value={request.assignedToEmail ?? ""}
              onChange={(e) => run(() => assignDesignRequest(request.id, e.target.value || null))}
              disabled={pending}
            >
              <option value="">— ยังไม่มอบหมาย —</option>
              {staff.map((s) => <option key={s.email} value={s.email}>{s.fullName}</option>)}
            </Select>
          </Field>
        </SectionCard>

        <SectionCard title="ข้อมูลผู้ขอ">
          <dl className="space-y-2 text-sm">
            <div><dt className="text-xs text-muted-foreground">ชื่อ-นามสกุล</dt><dd>{request.requesterName}</dd></div>
            {request.requesterPhone && <div><dt className="text-xs text-muted-foreground">เบอร์โทร</dt><dd>{request.requesterPhone}</dd></div>}
            {request.department && <div><dt className="text-xs text-muted-foreground">แผนก</dt><dd>{request.department}</dd></div>}
            <div><dt className="text-xs text-muted-foreground">แจ้งเมื่อ</dt><dd>{formatDateTime(request.createdAt)}</dd></div>
            {request.trackToken && <div><dt className="text-xs text-muted-foreground">รหัสติดตาม</dt><dd className="font-mono">{request.trackToken}</dd></div>}
          </dl>
        </SectionCard>
      </div>

      <div className="space-y-4 lg:col-span-2 lg:order-1">
        <SectionCard title="รายละเอียดงาน">
          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <div><dt className="text-xs text-muted-foreground">ลักษณะงาน</dt><dd>{request.workType}</dd></div>
            {request.sizeSpec && <div><dt className="text-xs text-muted-foreground">ขนาด/สเปค</dt><dd>{request.sizeSpec}</dd></div>}
            {request.quantity != null && <div><dt className="text-xs text-muted-foreground">จำนวน</dt><dd>{request.quantity}</dd></div>}
            {request.channel && <div><dt className="text-xs text-muted-foreground">ช่องทางที่ใช้</dt><dd>{request.channel}</dd></div>}
            <div><dt className="text-xs text-muted-foreground">วันที่ขอ (เบื้องต้น)</dt><dd>{formatDate(request.requestedDueDate)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">วันที่ยืนยันส่ง</dt><dd>{request.committedDueDate ? formatDate(request.committedDueDate) : <span className="text-muted-foreground">ยังไม่ยืนยัน</span>}</dd></div>
          </dl>
          <div className="mt-3 space-y-1">
            <p className="text-xs text-muted-foreground">รายละเอียด</p>
            <p className="whitespace-pre-wrap text-sm">{request.description}</p>
          </div>
          {request.attachments.length > 0 && (
            <div className="mt-3 space-y-1.5">
              <p className="text-xs text-muted-foreground">ไฟล์แนบ</p>
              <div className="flex flex-wrap gap-2">
                {request.attachments.map((a) => a.url ? (
                  <a key={a.path} href={a.url} target="_blank" rel="noopener noreferrer" className="block h-20 w-20 overflow-hidden rounded-lg border border-border">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={a.url} alt="ไฟล์แนบ" className="h-full w-full object-cover" />
                  </a>
                ) : null)}
              </div>
            </div>
          )}
          {request.deliverables.length > 0 && (
            <div className="mt-3 space-y-1">
              <p className="text-xs text-muted-foreground">ไฟล์ส่งมอบ</p>
              <ul className="list-inside list-disc text-sm">{request.deliverables.map((d, i) => <li key={i}>{d}</li>)}</ul>
            </div>
          )}
        </SectionCard>

        <SectionCard title="ประวัติหยุด/ต่อนาฬิกา" icon={<Pencil className="h-4 w-4" />}>
          {request.pauses.length === 0 ? (
            <p className="text-sm text-muted-foreground">ยังไม่มีการหยุดนาฬิกา</p>
          ) : (
            <ul className="space-y-2">
              {request.pauses.map((p) => (
                <li key={p.id} className="flex items-start justify-between gap-3 rounded-lg border border-border p-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{p.reason}</p>
                    <p className="text-xs text-muted-foreground">{p.note}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {formatDateTime(p.startedAt)} → {p.endedAt ? formatDateTime(p.endedAt) : <span className="text-warm">ยังไม่ปิด</span>} · {p.byEmail}
                    </p>
                  </div>
                  {p.endedAt && (
                    <Button size="sm" variant="ghost" onClick={() => setEditPauseId(p.id)}><Pencil className="h-3.5 w-3.5" /></Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>

      {/* Accept dialog */}
      <Dialog open={acceptOpen} onOpenChange={setAcceptOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>รับงาน — ยืนยันวันส่ง</DialogTitle></DialogHeader>
          <AcceptForm
            defaultDate={toISO(request.requestedDueDate)}
            defaultAssignee={currentEmail ?? ""}
            staff={staff}
            pending={pending}
            onSubmit={(dueDate, assignee) => run(() => acceptDesignRequest(request.id, { committedDueDate: dueDate, assignedToEmail: assignee || undefined }), () => setAcceptOpen(false))}
          />
        </DialogContent>
      </Dialog>

      {/* Pause dialog */}
      <Dialog open={pauseOpen} onOpenChange={setPauseOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>หยุดนาฬิกา</DialogTitle></DialogHeader>
          <PauseForm pending={pending} onSubmit={(reason, note) => run(() => startDesignPause(request.id, { reason, note }), () => setPauseOpen(false))} />
        </DialogContent>
      </Dialog>

      {/* Deliver dialog */}
      <Dialog open={deliverOpen} onOpenChange={setDeliverOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>ส่งงาน</DialogTitle></DialogHeader>
          <DeliverForm pending={pending} onSubmit={(items) => run(() => deliverDesignRequest(request.id, items), () => setDeliverOpen(false))} />
        </DialogContent>
      </Dialog>

      {/* Due date edit dialog */}
      <Dialog open={dueDateOpen} onOpenChange={setDueDateOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>แก้วันที่ยืนยันส่ง</DialogTitle></DialogHeader>
          <DueDateForm defaultDate={toISO(request.committedDueDate)} pending={pending} onSubmit={(v) => run(() => updateCommittedDueDate(request.id, v), () => setDueDateOpen(false))} />
        </DialogContent>
      </Dialog>

      {/* Edit pause dialog */}
      <Dialog open={editPauseId != null} onOpenChange={(v) => { if (!v) setEditPauseId(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>แก้ไขช่วงหยุดย้อนหลัง</DialogTitle></DialogHeader>
          {editPauseId != null && (
            <EditPauseForm
              pause={request.pauses.find((p) => p.id === editPauseId)!}
              pending={pending}
              onSubmit={(startedAt, endedAt, note) => run(() => editDesignPause(editPauseId, { startedAt, endedAt, note }), () => setEditPauseId(null))}
            />
          )}
        </DialogContent>
      </Dialog>

      {promptDialog}
      {confirmDialog}
    </div>
  );
}

function AcceptForm({ defaultDate, defaultAssignee, staff, pending, onSubmit }: { defaultDate: string; defaultAssignee: string; staff: { email: string; fullName: string }[]; pending: boolean; onSubmit: (dueDate: string, assignee: string) => void }) {
  const [date, setDate] = useState(defaultDate || todayISO());
  const [assignee, setAssignee] = useState(defaultAssignee);
  return (
    <div className="space-y-4">
      <Field label="วันที่ยืนยันส่งงาน"><DatePicker value={date} onChange={setDate} min={todayISO()} /></Field>
      <Field label="ผู้รับผิดชอบ">
        <Select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
          <option value="">— ยังไม่มอบหมาย —</option>
          {staff.map((s) => <option key={s.email} value={s.email}>{s.fullName}</option>)}
        </Select>
      </Field>
      <DialogFooter><Button disabled={pending || !date} onClick={() => onSubmit(date, assignee)}>ยืนยันรับงาน</Button></DialogFooter>
    </div>
  );
}

function PauseForm({ pending, onSubmit }: { pending: boolean; onSubmit: (reason: string, note: string) => void }) {
  const [reason, setReason] = useState(PAUSE_REASONS[0]);
  const [note, setNote] = useState("");
  return (
    <div className="space-y-4">
      <Field label="เหตุผล">
        <Select value={reason} onChange={(e) => setReason(e.target.value)}>
          {PAUSE_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
        </Select>
      </Field>
      <Field label="รายละเอียด"><Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="เช่น รอไฟล์โลโก้ความละเอียดสูงจากผู้ขอ" /></Field>
      <DialogFooter><Button disabled={pending || !note.trim()} onClick={() => onSubmit(reason, note.trim())}>หยุดนาฬิกา</Button></DialogFooter>
    </div>
  );
}

function DeliverForm({ pending, onSubmit }: { pending: boolean; onSubmit: (items: string[]) => void }) {
  const [text, setText] = useState("");
  return (
    <div className="space-y-4">
      <Field label="ไฟล์/รายการที่ส่งมอบ (ไม่บังคับ · บรรทัดละ 1 รายการ)">
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder="เช่น ไฟล์ป้ายไวนิล 3x1.5m.pdf" />
      </Field>
      <DialogFooter><Button disabled={pending} onClick={() => onSubmit(text.split("\n").map((s) => s.trim()).filter(Boolean))}>ยืนยันส่งงาน</Button></DialogFooter>
    </div>
  );
}

function DueDateForm({ defaultDate, pending, onSubmit }: { defaultDate: string; pending: boolean; onSubmit: (v: string) => void }) {
  const [date, setDate] = useState(defaultDate || todayISO());
  return (
    <div className="space-y-4">
      <Field label="วันที่ยืนยันส่งงาน"><DatePicker value={date} onChange={setDate} /></Field>
      <DialogFooter><Button disabled={pending || !date} onClick={() => onSubmit(date)}>บันทึก</Button></DialogFooter>
    </div>
  );
}

function EditPauseForm({ pause, pending, onSubmit }: { pause: PauseDto; pending: boolean; onSubmit: (startedAt: string, endedAt: string | null, note: string) => void }) {
  const [startedAt, setStartedAt] = useState(toLocalDT(pause.startedAt));
  const [endedAt, setEndedAt] = useState(pause.endedAt ? toLocalDT(pause.endedAt) : "");
  const [note, setNote] = useState(pause.note);
  return (
    <div className="space-y-4">
      <Field label="เวลาเริ่มหยุด"><input type="datetime-local" value={startedAt} onChange={(e) => setStartedAt(e.target.value)} className="w-full rounded-xl border border-border bg-background/60 px-3.5 py-2.5 text-sm" /></Field>
      <Field label="เวลาทำงานต่อ"><input type="datetime-local" value={endedAt} onChange={(e) => setEndedAt(e.target.value)} className="w-full rounded-xl border border-border bg-background/60 px-3.5 py-2.5 text-sm" /></Field>
      <Field label="เหตุผลที่แก้ไข"><Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="เช่น พิมพ์เวลาผิด แก้ตามจริง" /></Field>
      <DialogFooter><Button disabled={pending || !note.trim()} onClick={() => onSubmit(new Date(startedAt).toISOString(), endedAt ? new Date(endedAt).toISOString() : null, note.trim())}>บันทึก</Button></DialogFooter>
    </div>
  );
}
