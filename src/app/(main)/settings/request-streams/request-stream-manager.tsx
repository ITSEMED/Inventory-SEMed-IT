"use client";

import * as React from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { SectionCard } from "@/components/ui/section-card";
import { useConfirm } from "@/components/ui/use-confirm";
import { cn } from "@/lib/utils";
import { fmtBusinessMinutes } from "@/lib/business-minutes-format";
import { validateStreamSlaInput } from "@/lib/stream-sla";
import {
  createRequestStream,
  deleteRequestStream,
  updateRequestStream,
  type RequestStreamInput,
} from "@/lib/actions/request-streams";

type Priority = "high" | "medium" | "low";
type Stream = {
  id: number;
  code: string;
  name: string;
  prefix: string;
  accent: string;
  defaultAssigneeEmail: string | null;
  backupAssigneeEmail: string | null;
  slaResolveMinutes: Partial<Record<Priority, number>> | null;
  slaRespondMinutes: Partial<Record<Priority, number>> | null;
  slaDefaultMinutes: number | null;
  collectRating: boolean;
  active: boolean;
  isSystem: boolean;
  sortOrder: number;
};

// คีย์ของ ACCENT ใน requests/shared.ts — ต้องตรงกันเป๊ะ ห้ามเพิ่มค่าที่ไม่มีจริง
const ACCENT_OPTIONS: { key: string; label: string; dot: string }[] = [
  { key: "neutral", label: "เทา", dot: "bg-muted-foreground" },
  { key: "amber", label: "เหลือง", dot: "bg-warm" },
  { key: "violet", label: "ม่วง", dot: "bg-violet" },
  { key: "sky", label: "ฟ้า", dot: "bg-sky" },
  { key: "emerald", label: "เขียว", dot: "bg-primary" },
  { key: "rose", label: "แดง", dot: "bg-destructive" },
];

const PRIORITY_LABELS: Record<Priority, string> = { high: "ด่วนสูง", medium: "ปกติ", low: "ต่ำ" };

/**
 * เส้นตายที่ "มีผลจริง" หลังรวมค่าตั้งทับต่อ stream กับค่ากลางแล้ว — คำนวณฝั่ง server แล้วส่งมาเป็น
 * ข้อความสำเร็จรูป (ดู page.tsx) เพราะเป็นตัวเลขชุดเดียวกับที่ตัดสิน KPI จริง ๆ
 *
 * ทำไมต้องโชว์: ก่อนหน้านี้หน้านี้บอกได้แค่ "เว้นว่าง = สืบทอดค่ากลาง" ทำให้ไม่มีใครรู้ว่าสุดท้าย KPI
 * กำลังตัดสินด้วยกี่นาทีกันแน่ — ต้องไปเปิดอีกหน้าแล้วคูณ 60 เอาเอง (พบตอนตรวจ KPI 2569-09-06 ว่า
 * P1 กำลังวัดด้วยค่ากลางของ IT อยู่โดยไม่มีใครรู้ตัว)
 */
type SlaSummary = { respond: string; resolve: string };
/** บัญชีผู้ใช้ที่เปิดใช้งาน — ตัวเลือกผู้รับเรื่อง (อ้าง AppUser.email) */
export type AssigneeOption = { email: string; fullName: string };
type CentralSla = { resolve: Record<Priority, number>; respond: Record<Priority, number> };

function emptyForm(): RequestStreamInput {
  return {
    code: "",
    name: "",
    prefix: "",
    accent: "neutral",
    defaultAssigneeEmail: "",
    backupAssigneeEmail: "",
    slaResolveMinutes: {},
    slaRespondMinutes: {},
    slaDefaultMinutes: null,
    collectRating: true,
    active: true,
  };
}

export function RequestStreamManager({ streams, slaSummary, perDay, central, assignees, initialEditId = null }: {
  streams: Stream[]; slaSummary: Record<number, SlaSummary>;
  assignees: AssigneeOption[];
  /** นาทีทำการต่อวัน (ตามเวลาทำการที่ตั้งไว้) — ใช้แปลงนาทีเป็น "วันทำการ" ข้างช่องกรอก */
  perDay: number;
  /** ค่าตั้งต้นของระบบ — ที่ประเภทจะได้เมื่อเว้นช่องว่างไว้ */
  central: CentralSla;
  /** เปิดฟอร์มแก้ไขของประเภทนี้ทันที (มาจากปุ่ม "แก้ไข" ในตาราง SLA) */
  initialEditId?: number | null;
}) {
  const { confirm, dialog } = useConfirm();
  const [creating, setCreating] = React.useState(false);
  const [form, setForm] = React.useState<RequestStreamInput>(emptyForm());
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState("");
  const [editingId, setEditingId] = React.useState<number | null>(initialEditId && streams.some((x) => x.id === initialEditId) ? initialEditId : null);

  // มาจากปุ่ม "แก้ไข" ในตาราง SLA → เลื่อนจอไปที่ฟอร์มของประเภทนั้นเลย (ไม่งั้นต้องไล่หาใต้คำอธิบายยาว ๆ โดยเฉพาะบนมือถือ)
  React.useEffect(() => {
    if (initialEditId) document.getElementById(`stream-edit-${initialEditId}`)?.scrollIntoView({ block: "start" });
  }, [initialEditId]);

  async function submitCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const slaError = slaFormError(form);
    if (slaError) { setMsg(slaError); return; }
    setBusy(true);
    setMsg("");
    const res = await createRequestStream(form);
    setBusy(false);
    if (res.ok) {
      setForm(emptyForm());
      setCreating(false);
    } else setMsg(res.error ?? "สร้างไม่สำเร็จ");
  }

  return (
    <>
      {dialog}
      <SectionCard
        title="ประเภทคำร้อง"
        actions={
          !creating ? (
            <Button type="button" size="sm" onClick={() => setCreating(true)}>
              <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden />
              เพิ่มประเภทคำร้อง
            </Button>
          ) : null
        }
      >
        {creating && (
          <form onSubmit={submitCreate} className="mb-4 space-y-3 rounded-lg border border-border p-3">
            <div className="flex flex-wrap gap-3">
              <Field label="code (ภาษาอังกฤษ ห้ามแก้หลังสร้าง)" className="max-w-[12rem]">
                <Input value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))} placeholder="เช่น his" required />
              </Field>
              <Field label="ชื่อที่แสดง" className="min-w-[12rem] flex-1">
                <Input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="เช่น ระบบ HIS" required />
              </Field>
              <Field label="ตัวนำหน้าเลขที่" className="max-w-[8rem]">
                <Input value={form.prefix} onChange={(e) => setForm((f) => ({ ...f, prefix: e.target.value }))} placeholder="HIS" required />
              </Field>
            </div>
            <StreamFieldsBody form={form} setForm={setForm} perDay={perDay} central={central} assignees={assignees} />
            <div className="flex items-center gap-2">
              <Button type="submit" variant="primary" size="sm" disabled={busy}>
                {busy ? "กำลังบันทึก…" : "บันทึก"}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => { setCreating(false); setForm(emptyForm()); setMsg(""); }}>
                ยกเลิก
              </Button>
              {msg && <span className="text-xs text-destructive">{msg}</span>}
            </div>
          </form>
        )}

        <ul className="divide-y divide-border">
          {streams.map((s) => (
            <StreamRow
              key={s.id}
              stream={s}
              sla={slaSummary[s.id]}
              perDay={perDay}
              central={central}
              assignees={assignees}
              editing={editingId === s.id}
              onStartEdit={() => setEditingId(s.id)}
              onCancelEdit={() => setEditingId(null)}
              onSaved={() => setEditingId(null)}
              onDelete={async () => {
                // เดิมปุ่มนี้ชื่อ "ปิดใช้งาน" แต่จริง ๆ คือลบ: แถวหายจากหน้านี้และเปิดกลับไม่ได้ — บอกให้ตรง และชี้ทางปิดชั่วคราว
                const ok = await confirm({
                  title: `ลบประเภทคำร้อง "${s.name}"?`,
                  description: `ประเภทนี้จะหายจากหน้านี้และจากฟอร์มสาธารณะ เปิดกลับจากหน้าจอไม่ได้ และ code "${s.code}" ใช้ตั้งประเภทใหม่ไม่ได้อีก คำร้องเก่ายังอยู่ครบ — ถ้าต้องการแค่ปิดชั่วคราว ให้กดแก้ไขแล้วปิดสวิตช์ "เปิดใช้งาน"`,
                  confirmLabel: "ลบประเภทคำร้อง",
                  tone: "destructive",
                });
                if (!ok) return;
                const res = await deleteRequestStream(s.id);
                if (!res.ok) toast.error(res.error ?? "ลบไม่สำเร็จ");
                else toast.success(`ลบประเภทคำร้อง "${s.name}" แล้ว`);
              }}
            />
          ))}
        </ul>
      </SectionCard>
    </>
  );
}

function AssigneeSelect({ value, onChange, assignees, emptyLabel }: { value: string; onChange: (v: string) => void; assignees: AssigneeOption[]; emptyLabel: string }) {
  // ค่าที่ตั้งไว้เดิมแต่ไม่อยู่ในรายชื่อแล้ว (บัญชีถูกปิด หรือเคยพิมพ์ผิดตอนยังเป็นช่องพิมพ์) — โชว์ให้เห็นว่าใช้ไม่ได้ ไม่ซ่อนเงียบ
  const gone = value !== "" && !assignees.some((a) => a.email.toLowerCase() === value.toLowerCase());
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{emptyLabel}</option>
      {gone && <option value={value}>{value} (ไม่พบบัญชีที่เปิดใช้งาน)</option>}
      {assignees.map((a) => <option key={a.email} value={a.email}>{a.fullName} ({a.email})</option>)}
    </Select>
  );
}

function StreamFieldsBody({
  form,
  setForm,
  perDay,
  central,
  assignees,
}: {
  form: RequestStreamInput;
  setForm: React.Dispatch<React.SetStateAction<RequestStreamInput>>;
  perDay: number;
  central: CentralSla;
  assignees: AssigneeOption[];
}) {
  const goneHint = (v: string | null | undefined) =>
    v && !assignees.some((a) => a.email.toLowerCase() === v.toLowerCase())
      ? "บัญชีนี้ไม่อยู่ในรายชื่อผู้ใช้ที่เปิดใช้งาน คำร้องใหม่จึงยังไม่ถูกมอบหมายให้ใคร — เลือกคนใหม่"
      : undefined;
  return (
    <>
      <div>
        <p className="mb-1.5 text-xs font-medium text-muted-foreground">สีป้าย</p>
        <div className="flex flex-wrap gap-2">
          {ACCENT_OPTIONS.map((a) => (
            <label
              key={a.key}
              className={cn(
                "flex cursor-pointer select-none items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-all",
                form.accent === a.key ? "neb-pill-active" : "neb-pill"
              )}
            >
              <input type="radio" className="sr-only" checked={form.accent === a.key} onChange={() => setForm((f) => ({ ...f, accent: a.key }))} />
              <span className={cn("h-2 w-2 rounded-full", a.dot)} aria-hidden />
              {a.label}
            </label>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-3">
        {/* เลือกจากบัญชีผู้ใช้ที่เปิดใช้งาน — เดิมเป็นช่องพิมพ์อีเมล พิมพ์ผิดแล้วคำร้องใหม่ไม่มีผู้รับโดยไม่มีอะไรเตือน */}
        <Field label="ผู้รับเรื่องเริ่มต้น (ไม่บังคับ)" className="min-w-[14rem] max-w-[22rem] flex-1" error={goneHint(form.defaultAssigneeEmail)}>
          <AssigneeSelect value={form.defaultAssigneeEmail ?? ""} assignees={assignees} emptyLabel="ไม่มอบหมายอัตโนมัติ"
            onChange={(v) => setForm((f) => ({ ...f, defaultAssigneeEmail: v }))} />
        </Field>
        {/* บทบาทคือ "รับเรื่องแทนตอนคนหลักไม่อยู่" ไม่ใช่ "แก้แทน" — ระบบอย่าง HIS มีคนแก้ได้คนเดียวจริง
            ชื่อนี้จะไปโผล่ในแจ้งเตือน "เกิน SLA ตอบรับ ยังไม่มีใครรับ" ให้รู้ว่าต้องไปสะกิดใคร */}
        <Field label="ผู้รับเรื่องสำรอง (ไม่บังคับ)" hint="คนที่กดรับเรื่องแทนได้ตอนคนหลักลา" className="min-w-[14rem] max-w-[22rem] flex-1" error={goneHint(form.backupAssigneeEmail)}>
          <AssigneeSelect value={form.backupAssigneeEmail ?? ""} assignees={assignees} emptyLabel="ไม่มี"
            onChange={(v) => setForm((f) => ({ ...f, backupAssigneeEmail: v }))} />
        </Field>
      </div>
      <div>
        <p className="mb-1.5 text-xs font-medium text-muted-foreground">
          SLA แก้ไขเสร็จ (นาที) — เว้นว่าง = ใช้ค่าตั้งต้นของระบบ
        </p>
        <div className="flex flex-wrap gap-3">
          {(["high", "medium", "low"] as Priority[]).map((p) => (
            <Field key={p} label={PRIORITY_LABELS[p]} className="max-w-[10rem]" hint={minutesHint(form.slaResolveMinutes?.[p], central.resolve[p], perDay)}>
              <Input
                type="number"
                min={1}
                placeholder={String(central.resolve[p])}
                value={form.slaResolveMinutes?.[p] ?? ""}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    slaResolveMinutes: { ...f.slaResolveMinutes, [p]: e.target.value ? Number(e.target.value) : undefined },
                  }))
                }
              />
            </Field>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-1.5 text-xs font-medium text-muted-foreground">
          SLA ตอบรับ (นาที) — เว้นว่าง = ใช้ค่าตั้งต้นของระบบ
        </p>
        <div className="flex flex-wrap gap-3">
          {(["high", "medium", "low"] as Priority[]).map((p) => (
            <Field key={p} label={PRIORITY_LABELS[p]} className="max-w-[10rem]" hint={minutesHint(form.slaRespondMinutes?.[p], central.respond[p], perDay)}>
              <Input
                type="number"
                min={1}
                placeholder={String(central.respond[p])}
                value={form.slaRespondMinutes?.[p] ?? ""}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    slaRespondMinutes: { ...f.slaRespondMinutes, [p]: e.target.value ? Number(e.target.value) : undefined },
                  }))
                }
              />
            </Field>
          ))}
        </div>
      </div>
      <label className="flex items-center gap-1.5 text-sm">
        <input type="checkbox" checked={form.collectRating ?? true} onChange={(e) => setForm((f) => ({ ...f, collectRating: e.target.checked }))} />
        เก็บคะแนนความพึงพอใจจากผู้แจ้ง
      </label>
    </>
  );
}

/** ตรวจค่า SLA ในฟอร์มก่อนยิง server (ข้อความเดียวกับที่ server ตอบ) — ช่องว่างผ่าน, 0/ทศนิยม/เกินเพดานไม่ผ่าน */
function slaFormError(form: RequestStreamInput): string | null {
  return validateStreamSlaInput([
    { label: "แก้ไขเสร็จ", values: form.slaResolveMinutes },
    { label: "ตอบรับ", values: form.slaRespondMinutes },
  ]);
}

/** ข้อความใต้ช่อง SLA: ค่าที่พิมพ์ → กี่ชม./วันทำการ · เว้นว่าง → บอกว่าจะได้ค่าตั้งต้นเท่าไร */
function minutesHint(value: number | null | undefined, fallback: number, perDay: number): string {
  if (value && value > 0) return `= ${fmtBusinessMinutes(value, perDay)}`;
  return `เว้นว่าง = ${fmtBusinessMinutes(fallback, perDay)}`;
}

function StreamRow({
  stream,
  sla,
  perDay,
  central,
  assignees,
  editing,
  onStartEdit,
  onCancelEdit,
  onSaved,
  onDelete,
}: {
  stream: Stream;
  sla?: SlaSummary;
  perDay: number;
  central: CentralSla;
  assignees: AssigneeOption[];
  editing: boolean;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onSaved: () => void;
  onDelete: () => void;
}) {
  const [form, setForm] = React.useState<RequestStreamInput>({
    code: stream.code,
    name: stream.name,
    prefix: stream.prefix,
    accent: stream.accent,
    defaultAssigneeEmail: stream.defaultAssigneeEmail ?? "",
    backupAssigneeEmail: stream.backupAssigneeEmail ?? "",
    slaResolveMinutes: stream.slaResolveMinutes ?? {},
    slaRespondMinutes: stream.slaRespondMinutes ?? {},
    slaDefaultMinutes: stream.slaDefaultMinutes,
    collectRating: stream.collectRating,
    active: stream.active,
  });
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState("");
  const accent = ACCENT_OPTIONS.find((a) => a.key === stream.accent) ?? ACCENT_OPTIONS[0];

  if (!editing) {
    return (
      <li className="flex items-center justify-between gap-2 py-2.5">
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-2">
            <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", accent.dot)} aria-hidden />
            <span className="min-w-0 truncate text-sm font-medium">{stream.name}</span>
            <span className="shrink-0 text-xs text-muted-foreground">({stream.code})</span>
            {!stream.active && <span className="shrink-0 text-xs text-muted-foreground">— ปิดใช้งาน</span>}
          </span>
          {/* เส้นตายที่มีผลจริง — ตัวเลขชุดเดียวกับที่กระดานติดธง "เกินกำหนด" และที่ KPI ใช้ตัดสิน */}
          {sla && (
            <span className="pl-[18px] text-2xs text-muted-foreground">
              ตอบรับ {sla.respond} · แก้เสร็จ {sla.resolve}
            </span>
          )}
        </span>
        <span className="flex shrink-0 items-center gap-1">
          <Button type="button" variant="ghost" size="sm" onClick={onStartEdit}>
            แก้ไข
          </Button>
          {!stream.isSystem && (
            <Button type="button" variant="ghost" size="icon" aria-label={`ลบประเภทคำร้อง ${stream.name}`} title="ลบประเภทคำร้อง" onClick={onDelete}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
            </Button>
          )}
        </span>
      </li>
    );
  }

  return (
    <li id={`stream-edit-${stream.id}`} className="scroll-mt-20 space-y-3 rounded-lg border border-border p-3">
      <div className="flex flex-wrap gap-3">
        <Field label="code (แก้ไม่ได้)" className="max-w-[12rem]">
          <Input value={stream.code} disabled />
        </Field>
        <Field label="ชื่อที่แสดง" className="min-w-[12rem] flex-1">
          <Input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} required />
        </Field>
        <Field label="ตัวนำหน้าเลขที่" className="max-w-[8rem]">
          <Input value={form.prefix} onChange={(e) => setForm((f) => ({ ...f, prefix: e.target.value }))} required />
        </Field>
      </div>
      <StreamFieldsBody form={form} setForm={setForm} perDay={perDay} central={central} assignees={assignees} />
      <label className="flex items-center gap-1.5 text-sm">
        <input type="checkbox" checked={form.active ?? true} onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))} />
        เปิดใช้งาน (โผล่ในฟอร์มสาธารณะ)
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="primary"
          disabled={busy}
          onClick={async () => {
            const slaError = slaFormError(form);
            if (slaError) { setMsg(slaError); return; }
            setBusy(true);
            setMsg("");
            const res = await updateRequestStream(stream.id, form);
            setBusy(false);
            if (res.ok) onSaved();
            else setMsg(res.error ?? "บันทึกไม่สำเร็จ");
          }}
        >
          {busy ? "กำลังบันทึก…" : "บันทึก"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancelEdit}>
          ยกเลิก
        </Button>
        {msg && <span role="alert" className="basis-full text-xs text-destructive">{msg}</span>}
      </div>
    </li>
  );
}
