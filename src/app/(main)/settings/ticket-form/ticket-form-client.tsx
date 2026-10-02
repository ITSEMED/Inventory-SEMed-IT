"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, ChevronUp, ChevronDown, Eye, EyeOff, Copy, Check, ExternalLink, Lock } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { cn } from "@/lib/utils";
import { upsertTicketField, deleteTicketField, setTicketFieldActive, reorderTicketFields } from "@/lib/actions/ticket-fields";
import { setAppSettings } from "@/lib/actions/app-settings";
import { lockedTicketFieldOptions } from "@/lib/ticket-config";
import type { TicketFieldType } from "@prisma/client";

type Row = { id: number; key: string; label: string; type: TicketFieldType; placeholder: string | null; options: string[]; source: string | null; mapsTo: string | null; required: boolean; active: boolean; system: boolean; streamCode: string | null };
type StreamOption = { code: string; name: string };

const TYPE_LABEL: Record<TicketFieldType, string> = { text: "ข้อความสั้น", textarea: "ข้อความยาว", tel: "เบอร์โทร", select: "ดรอปดาวน์", checkbox: "เลือกหลายข้อ", radio: "เลือกข้อเดียว", date: "วันที่" };

export function TicketFormClient({ publicUrl, fields, texts, streams }: { publicUrl: string; fields: Row[]; texts: Record<string, string>; streams: StreamOption[] }) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(fields);
  const [edit, setEdit] = useState<Row | "new" | null>(null);
  const [confirmDel, setConfirmDel] = useState<Row | null>(null);
  const [pending, setPending] = useState(false);
  const [copied, setCopied] = useState(false);

  function refresh() { router.refresh(); }
  function copyLink() { navigator.clipboard.writeText(publicUrl).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => {}); }

  function move(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[i], next[j]] = [next[j], next[i]];
    setRows(next);
    reorderTicketFields(next.map((r) => r.id)).then((res) => { if (!res.ok) { toast.error(res.error ?? "จัดเรียงไม่สำเร็จ"); refresh(); } });
  }
  function toggleActive(r: Row) {
    setRows((p) => p.map((x) => (x.id === r.id ? { ...x, active: !x.active } : x)));
    setTicketFieldActive(r.id, !r.active).then((res) => { if (!res.ok) { toast.error(res.error ?? "ผิดพลาด"); refresh(); } });
  }
  function doDelete(r: Row) {
    setConfirmDel(null); setPending(true);
    deleteTicketField(r.id).then((res) => { setPending(false); if (res.ok) { setRows((p) => p.filter((x) => x.id !== r.id)); toast.success("ลบแล้ว"); } else toast.error(res.error ?? "ลบไม่สำเร็จ"); });
  }

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0">
          <h2 className="font-manrope text-sm font-semibold text-foreground">ลิงก์ฟอร์มสำหรับพนักงาน</h2>
          <p className="truncate text-xs text-muted-foreground">{publicUrl || "— ยังไม่ได้ตั้ง NEXT_PUBLIC_SITE_URL —"}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={copyLink} disabled={!publicUrl}>{copied ? <Check className="h-4 w-4 text-primary" /> : <Copy className="h-4 w-4" />} คัดลอกลิงก์</Button>
          <a href={publicUrl || "#"} target="_blank" rel="noopener noreferrer" className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-medium text-foreground hover:bg-foreground/[0.04] max-sm:h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40", !publicUrl && "pointer-events-none opacity-50")}><ExternalLink className="h-3.5 w-3.5" /> เปิดฟอร์ม</a>
        </div>
      </Card>

      <TextsCard texts={texts} />

      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">{rows.length} หัวข้อ · ลากลำดับด้วยปุ่มลูกศร · ฟิลด์ระบบ <Lock className="inline h-3 w-3" /> ลบไม่ได้แต่ปิดได้</p>
        <Button size="sm" onClick={() => setEdit("new")}><Plus className="h-4 w-4" /> เพิ่มหัวข้อ</Button>
      </div>

      <Card className="overflow-hidden p-0">
        <ul className="divide-y divide-border/60">
          {rows.map((r, i) => (
            <li key={r.id} className={cn("flex items-center gap-3.5 px-4 py-2.5 max-sm:min-h-[5.5rem] sm:gap-3", !r.active && "opacity-55")}>
              {/* มือถือ: ปุ่มขึ้น/ลงซ้อนกันสองชั้น กว้าง 44px ยืดเต็มความสูงแถวครึ่งละปุ่ม — แถวสูงอย่างน้อย 88px
                  บนมือถือ (2569-09-29) ทำให้ได้ปุ่มละ 44px เต็ม (เดิมแถว ~60px ปุ่มละ ~30px กดพลาดบ่อย) */}
              <div className="-my-2.5 flex flex-col self-stretch sm:my-0 sm:self-auto">
                <button type="button" aria-label="เลื่อนขึ้น" disabled={i === 0} onClick={() => move(i, -1)} className="flex w-11 flex-1 items-center justify-center rounded p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-30 sm:block sm:w-auto sm:flex-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"><ChevronUp className="h-3.5 w-3.5" /></button>
                <button type="button" aria-label="เลื่อนลง" disabled={i === rows.length - 1} onClick={() => move(i, 1)} className="flex w-11 flex-1 items-center justify-center rounded p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-30 sm:block sm:w-auto sm:flex-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"><ChevronDown className="h-3.5 w-3.5" /></button>
              </div>
              {/* มือถือ: ชื่อหัวข้ออยู่บรรทัดบนเต็มความกว้าง ปุ่ม 3 ตัวลงบรรทัดล่าง (แถวสูง 88px อยู่แล้ว)
                  — เดิมปุ่มเรียงข้างชื่อ เหลือที่ให้ชื่อแค่ ~110px ถูกตัดเป็น "ประเภทปัญห" / "ราย ละเอีย…" */}
              <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
              <div className="min-w-0 sm:flex-1">
                <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                  <span className="min-w-0 break-words max-sm:line-clamp-2 sm:truncate">{r.label}</span>
                  {r.required && <span className="text-destructive">*</span>}
                  {r.system && <Lock className="h-3 w-3 text-muted-foreground" aria-label="ฟิลด์ระบบ" />}
                </p>
                <p className="text-xs text-muted-foreground max-sm:line-clamp-2 sm:truncate">
                  {TYPE_LABEL[r.type]}
                  {r.source === "department" && " · จากตารางแผนก"}
                  {r.source === "site" && " · จากตารางสถานที่"}
                  {r.options.length > 0 && !r.source && ` · ตัวเลือก: ${r.options.join(", ")}`}
                  {r.streamCode && ` · เฉพาะ ${streams.find((s) => s.code === r.streamCode)?.name ?? r.streamCode}`}
                </p>
              </div>
              {/* gap-4 บนมือถือ: ปุ่มกว้าง 28px + ช่องไฟ 16px = กึ่งกลางห่าง 44px แผ่นกด tap-target ไม่ทับกัน */}
              <div className="flex items-center justify-end gap-4 sm:gap-3">
              <button type="button" aria-label={r.active ? "ปิดใช้งาน" : "เปิดใช้งาน"} title={r.active ? "ปิดใช้งาน" : "เปิดใช้งาน"} onClick={() => toggleActive(r)} className="tap-target rounded-lg p-1.5 text-muted-foreground hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">{r.active ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}</button>
              <button type="button" aria-label={`แก้ ${r.label}`} title="แก้ไข" onClick={() => setEdit(r)} className="tap-target rounded-lg p-1.5 text-muted-foreground hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"><Pencil className="h-4 w-4" /></button>
              <button type="button" aria-label={`ลบ ${r.label}`} title={r.system ? "ฟิลด์ระบบลบไม่ได้" : "ลบ"} disabled={r.system} onClick={() => setConfirmDel(r)} className="tap-target rounded-lg p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/40"><Trash2 className="h-4 w-4" /></button>
              </div>
              </div>
            </li>
          ))}
        </ul>
      </Card>

      {edit && <FieldDialog row={edit === "new" ? null : edit} streams={streams} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); refresh(); }} />}

      <Dialog open={!!confirmDel} onOpenChange={(v) => !v && setConfirmDel(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle className="flex items-center gap-2 text-destructive"><Trash2 className="h-4 w-4" /> ลบหัวข้อ</DialogTitle><DialogDescription>ลบ “{confirmDel?.label}” ออกจากฟอร์ม? คำร้องเก่ายังเก็บคำตอบไว้</DialogDescription></DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmDel(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="destructive" loading={pending} onClick={() => confirmDel && doDelete(confirmDel)}>ลบ</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const TEXT_META: { key: string; label: string; area?: boolean }[] = [
  { key: "form_title", label: "ฟอร์ม — หัวข้อ" },
  { key: "form_subtitle", label: "ฟอร์ม — คำอธิบาย", area: true },
  { key: "form_footer", label: "ฟอร์ม — ข้อความท้าย", area: true },
  { key: "track_title", label: "ติดตาม — หัวข้อ" },
  { key: "track_subtitle", label: "ติดตาม — คำอธิบาย", area: true },
  { key: "track_footer", label: "ติดตาม — ข้อความท้าย", area: true },
];

function TextsCard({ texts }: { texts: Record<string, string> }) {
  const router = useRouter();
  const [vals, setVals] = useState<Record<string, string>>(texts);
  const [saving, setSaving] = useState(false);
  const dirty = TEXT_META.some((m) => (vals[m.key] ?? "") !== (texts[m.key] ?? ""));

  async function save() {
    setSaving(true);
    const res = await setAppSettings(vals);
    setSaving(false);
    if (res.ok) { toast.success("บันทึกข้อความแล้ว"); router.refresh(); } else toast.error(res.error ?? "บันทึกไม่สำเร็จ");
  }

  return (
    <Card className="p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1 basis-56">
          <h2 className="font-manrope text-sm font-semibold text-foreground">ข้อความหน้าฟอร์ม & หน้าติดตาม</h2>
          <p className="text-xs text-muted-foreground">หัวข้อ/คำอธิบาย/ข้อความท้าย ที่พนักงานเห็น (เว้นว่าง = ใช้ค่าเริ่มต้น)</p>
        </div>
        <Button size="sm" loading={saving} disabled={!dirty} onClick={save}>บันทึกข้อความ</Button>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {TEXT_META.map((m) => (
          <Field key={m.key} label={m.label}>
            {m.area
              ? <Textarea value={vals[m.key] ?? ""} onChange={(e) => setVals((p) => ({ ...p, [m.key]: e.target.value }))} rows={2} />
              : <Input value={vals[m.key] ?? ""} onChange={(e) => setVals((p) => ({ ...p, [m.key]: e.target.value }))} />}
          </Field>
        ))}
      </div>
    </Card>
  );
}

function FieldDialog({ row, streams, onClose, onSaved }: { row: Row | null; streams: StreamOption[]; onClose: () => void; onSaved: () => void }) {
  const [label, setLabel] = useState(row?.label ?? "");
  const [type, setType] = useState<TicketFieldType>(row?.type ?? "text");
  const [placeholder, setPlaceholder] = useState(row?.placeholder ?? "");
  const [optionsText, setOptionsText] = useState((row?.options ?? []).join("\n"));
  const [required, setRequired] = useState(row?.required ?? false);
  const [streamCode, setStreamCode] = useState(row?.streamCode ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const isSystem = !!row?.system;
  const sourceDriven = row?.source === "department" || row?.source === "site";
  // priority (และในอนาคตอาจมีตัวอื่น) ผูกค่าตายตัวกับ enum ฝั่ง server — แก้ "ตัวเลือก" ตรงนี้ไม่ได้
  // เพราะแก้แล้วค่าที่ผู้แจ้งเลือกจะไม่ตรงกับที่ API รับ ทำให้ฟอร์มส่งไม่ผ่านแบบเงียบๆ (เคยเกิดจริง)
  const valueLocked = !!lockedTicketFieldOptions(row?.mapsTo ?? null);
  const choice = type === "select" || type === "checkbox" || type === "radio";
  const { confirm, dialog: confirmDialog } = useConfirm();
  const isDirty = label !== (row?.label ?? "") || type !== (row?.type ?? "text") || placeholder !== (row?.placeholder ?? "")
    || optionsText !== (row?.options ?? []).join("\n") || required !== (row?.required ?? false) || streamCode !== (row?.streamCode ?? "");
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!label.trim()) { setError("กรุณาระบุชื่อหัวข้อ"); return; }
    setError(undefined);
    setSaving(true);
    const res = await upsertTicketField({
      id: row?.id, label: label.trim(), type, placeholder: placeholder.trim() || null, required,
      options: choice ? optionsText.split("\n").map((s) => s.trim()).filter(Boolean) : [],
      streamCode: streamCode || null,
    });
    setSaving(false);
    if (res.ok) { toast.success(row ? "บันทึกแล้ว" : "เพิ่มหัวข้อแล้ว"); onSaved(); } else toast.error(res.error ?? "บันทึกไม่สำเร็จ");
  }

  return (
    <>
    <Dialog open onOpenChange={(v) => { if (!saving) guardClose(v, (o) => !o && onClose()); }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{row ? "แก้ไขหัวข้อ" : "เพิ่มหัวข้อ"}</DialogTitle><DialogDescription>{isSystem ? "ฟิลด์ระบบ — แก้ได้เฉพาะชื่อ/บังคับกรอก/ตัวเลือก" : "หัวข้อที่พนักงานต้องกรอกในฟอร์มแจ้งปัญหา"}</DialogDescription></DialogHeader>
        <form onSubmit={submit} className="contents">
        <div className="grid gap-3">
          <Field label="ชื่อหัวข้อ" required error={error}>
            <Input value={label} onChange={(e) => { setLabel(e.target.value); if (error) setError(undefined); }} placeholder="เช่น อาการที่พบ" />
          </Field>
          <Field label="ชนิดข้อมูล">
            <Select value={type} onChange={(e) => setType(e.target.value as TicketFieldType)} disabled={isSystem}>
              {Object.entries(TYPE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          </Field>
          {!sourceDriven && !valueLocked && choice && (
            <Field label="ตัวเลือก (บรรทัดละ 1 รายการ)">
              <Textarea value={optionsText} onChange={(e) => setOptionsText(e.target.value)} rows={4} placeholder={"Hardware\nSoftware\nอื่นๆ"} />
            </Field>
          )}
          {sourceDriven && <p className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">ตัวเลือกดึงจากตาราง{row?.source === "department" ? "แผนก" : "สถานที่"}อัตโนมัติ (จัดการที่หน้าตั้งค่า)</p>}
          {valueLocked && (
            <p className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
              ค่าของตัวเลือกผูกไว้ตายตัวกับระบบ แก้ตรงนี้ไม่ได้ — จะแก้ <strong>ข้อความที่ผู้แจ้งเห็น</strong> ให้ไปที่{" "}
              <a href="/settings/service-desk?tab=general" className="text-primary underline">ตั้งค่า Service Desk (แท็บทั่วไป)</a> แทน
            </p>
          )}
          {(type === "text" || type === "textarea" || type === "tel") && (
            <Field label="ข้อความตัวอย่าง (placeholder)"><Input value={placeholder} onChange={(e) => setPlaceholder(e.target.value)} /></Field>
          )}
          <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
            <input type="checkbox" checked={required} onChange={(e) => setRequired(e.target.checked)} className="h-4 w-4 accent-primary" /> บังคับกรอก
          </label>
          {/* จำกัดให้โผล่เฉพาะ stream นี้ — เช่น "สถานที่"/"ประเภทปัญหา" ใช้เฉพาะ IT support เพราะ HIS/CRM
              เป็นงานซอฟต์แวร์ออนไลน์ ไม่มีสถานที่จริงให้ระบุ (ผู้ใช้ยืนยัน 2569-09-04) เว้นว่าง = โผล่ทุก stream */}
          <Field label="ใช้กับประเภทคำร้อง" hint="เว้นว่าง = โผล่ในทุกประเภทคำร้อง (ค่าเริ่มต้น)">
            <Select value={streamCode} onChange={(e) => setStreamCode(e.target.value)}>
              <option value="">ทุกประเภทคำร้อง</option>
              {streams.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
            </Select>
          </Field>
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => guardClose(false, (o) => !o && onClose())} disabled={saving}>ยกเลิก</Button>
          <Button type="submit" variant="primary" loading={saving}>บันทึก</Button>
        </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}
