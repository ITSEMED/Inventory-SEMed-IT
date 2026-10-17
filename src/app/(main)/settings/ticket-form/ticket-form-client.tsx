"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Calendar, ChevronDown, ChevronUp, Copy, ExternalLink, Pencil, Plus, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { usePageExitGuard } from "@/hooks/use-page-exit-guard";
import { DataPage, Tag } from "@/components/settings/nx-data-parts";
import { OwnTag, SaveBar, Switch } from "@/components/settings/nx-config-parts";
import "@/components/settings/nx-settings-channels.css";
import { upsertTicketField, deleteTicketField, setTicketFieldActive, reorderTicketFields } from "@/lib/actions/ticket-fields";
import { setAppSettings } from "@/lib/actions/app-settings";
import { lockedTicketFieldOptions } from "@/lib/ticket-config";
import { NON_IT_FORM_TEXTS, TICKET_FORM_TEXT_DEFAULTS, type TicketFormTextKey } from "@/lib/ticket-form-texts";
import type { TicketFieldType } from "@prisma/client";
import { NX_DLG } from "@/styles/nx-fonts";

type Row = { id: number; key: string; label: string; type: TicketFieldType; placeholder: string | null; options: string[]; source: string | null; mapsTo: string | null; required: boolean; active: boolean; system: boolean; streamCode: string | null };
type StreamOption = { code: string; name: string };
type Texts = Record<TicketFormTextKey, string>;

const TYPE_LABEL: Record<TicketFieldType, string> = { text: "ข้อความสั้น", textarea: "ข้อความยาว", tel: "เบอร์โทร", select: "ดรอปดาวน์", checkbox: "เลือกหลายข้อ", radio: "เลือกข้อเดียว", date: "วันที่" };
const SOURCE_TH: Record<string, string> = { department: "แผนก", site: "สถานที่" };
const IT_STREAM = "it_support";
const TEXT_META: { key: TicketFormTextKey; label: string; area?: boolean }[] = [
  { key: "form_title", label: "หัวข้อ" },
  { key: "form_subtitle", label: "คำอธิบายใต้หัวข้อ", area: true },
  { key: "form_footer", label: "ข้อความท้ายฟอร์ม", area: true },
  { key: "track_title", label: "หัวข้อ" },
  { key: "track_subtitle", label: "คำอธิบายใต้หัวข้อ", area: true },
  { key: "track_footer", label: "ข้อความท้ายหน้า", area: true },
];

/**
 * ฟอร์มแจ้งปัญหา (แบบ A "เห็นอย่างที่ปลายทางเห็น"): รายการหัวข้อ + ข้อความ ด้านซ้าย · ตัวอย่างที่พนักงานเห็นด้านขวา
 * เลื่อนลำดับ เปิด/ปิด เพิ่ม แก้ ลบหัวข้อ บันทึกทันทีเหมือนเดิม · ข้อความ 6 ช่องค้างไว้ในหน้าจนกดบันทึกที่แถบล่าง
 * ข้อความที่เท่าค่าเริ่มต้นส่งเป็นค่าว่าง = ไม่เก็บค่าตั้งทับ (หน้าสาธารณะใช้ค่าเริ่มต้นจาก ticket-form-texts.ts เอง)
 */
export function TicketFormClient({ publicUrl, fields, texts, streams, priorityLabels }: {
  publicUrl: string; fields: Row[]; texts: Texts; streams: StreamOption[]; priorityLabels: Record<string, string>;
}) {
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [rows, setRows] = useState<Row[]>(fields);
  const [edit, setEdit] = useState<Row | "new" | null>(null);
  const [saved, setSaved] = useState<Texts>(texts);
  const [vals, setVals] = useState<Texts>(texts);
  const [saving, startSave] = useTransition();
  const [view, setView] = useState<"form" | "track">("form");
  const [streamCode, setStreamCode] = useState(streams.some((s) => s.code === IT_STREAM) ? IT_STREAM : streams[0]?.code ?? IT_STREAM);

  // หลังเพิ่ม/แก้หัวข้อ router.refresh() ส่ง props ชุดใหม่มา — ตามให้ทัน (เลื่อน/เปิดปิด/ลบ ปรับ state เองอยู่แล้ว)
  const [seen, setSeen] = useState(fields);
  if (seen !== fields) { setSeen(fields); setRows(fields); }

  const dirtyKeys = TEXT_META.filter((m) => vals[m.key] !== saved[m.key]);
  const exitDialog = usePageExitGuard(dirtyKeys.length > 0);
  const refresh = () => router.refresh();

  function copyLink() {
    navigator.clipboard.writeText(publicUrl).then(() => toast.success("คัดลอกลิงก์ฟอร์มแล้ว"), () => toast.message("เบราว์เซอร์ไม่ให้คัดลอกอัตโนมัติ เปิดฟอร์มแล้วคัดลอกจากแถบที่อยู่แทน"));
  }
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
    setTicketFieldActive(r.id, !r.active).then((res) => { if (!res.ok) { toast.error(res.error ?? "บันทึกไม่สำเร็จ"); refresh(); } });
  }
  async function remove(r: Row) {
    const ok = await confirm({ title: `ลบหัวข้อ “${r.label}”?`, description: "หัวข้อนี้จะหายจากฟอร์ม คำร้องเก่ายังเก็บคำตอบไว้", confirmLabel: "ลบหัวข้อ", tone: "destructive" });
    if (!ok) return;
    const res = await deleteTicketField(r.id);
    if (res.ok) { setRows((p) => p.filter((x) => x.id !== r.id)); toast.success("ลบแล้ว"); } else toast.error(res.error ?? "ลบไม่สำเร็จ");
  }
  function saveTexts() {
    startSave(async () => {
      // ส่งเฉพาะช่องที่แก้ · ข้อความที่เท่าค่าเริ่มต้น (หรือว่าง) เก็บเป็นค่าว่าง ให้หน้าสาธารณะใช้ค่าเริ่มต้นเอง
      const payload = Object.fromEntries(dirtyKeys.map((m) => [m.key, vals[m.key].trim() === TICKET_FORM_TEXT_DEFAULTS[m.key] ? "" : vals[m.key]]));
      const res = await setAppSettings(payload);
      if (!res.ok) { toast.error(res.error ?? "บันทึกไม่สำเร็จ"); return; }
      const next = { ...vals };
      for (const m of dirtyKeys) next[m.key] = vals[m.key].trim() || TICKET_FORM_TEXT_DEFAULTS[m.key];
      setVals(next); setSaved(next);
      toast.success("บันทึกข้อความแล้ว");
      refresh();
    });
  }

  const shownCount = rows.filter((r) => r.active).length;
  const streamName = (code: string) => streams.find((s) => s.code === code)?.name ?? code;
  const optionLabels = (r: Row) => (lockedTicketFieldOptions(r.mapsTo) ? r.options.map((o) => priorityLabels[o] ?? o) : r.options);

  const textRows = (prefix: "form" | "track") => TEXT_META.filter((m) => m.key.startsWith(prefix)).map((m) => {
    const def = TICKET_FORM_TEXT_DEFAULTS[m.key];
    const own = vals[m.key].trim() !== "" && vals[m.key] !== def;
    const set = (v: string) => setVals((p) => ({ ...p, [m.key]: v }));
    return (
      <div key={m.key} className="nxfc-txt">
        <label>
          <span>{m.label}<OwnTag show={own} /></span>
          {m.area
            ? <textarea className="nxdm-in" rows={2} maxLength={500} value={vals[m.key]} placeholder={def} onChange={(e) => set(e.target.value)} />
            : <input className="nxdm-in" maxLength={500} value={vals[m.key]} placeholder={def} onChange={(e) => set(e.target.value)} />}
        </label>
        {vals[m.key] !== def
          ? <button type="button" className="nxcfg-rst" aria-label={`คืนค่าเริ่มต้นของ ${m.label}`} title="คืนค่าเริ่มต้น" onClick={() => set(def)}><Undo2 aria-hidden="true" /></button>
          : <span className="nxcfg-rst-gap" />}
      </div>
    );
  });

  const isIt = streamCode === IT_STREAM;
  const previewFields = rows.filter((r) => r.active && (!r.streamCode || r.streamCode === streamCode));
  const fake = (r: Row) => {
    if (r.type === "textarea") return <div className="nxfc-fake area">{r.placeholder ?? ""}</div>;
    if (r.type === "select") return <div className="nxfc-fake"><span>{r.source ? `เลือก${SOURCE_TH[r.source] ?? ""}` : "เลือก"}</span><ChevronDown aria-hidden="true" /></div>;
    if (r.type === "date") return <div className="nxfc-fake"><span>วว/ดด/ปปปป</span><Calendar aria-hidden="true" /></div>;
    if (r.type === "checkbox" || r.type === "radio") return <div className={`nxfc-opts${r.type === "radio" ? " radio" : ""}`}>{optionLabels(r).map((o) => <span key={o}><i />{o}</span>)}</div>;
    return <div className="nxfc-fake">{r.placeholder ?? ""}</div>;
  };

  return (
    <DataPage className="nxcfg nxfc" title="ฟอร์มแจ้งปัญหา" sub="หัวข้อที่พนักงานต้องกรอกตอนแจ้งปัญหา และข้อความบนหน้าฟอร์มกับหน้าติดตาม"
      actions={publicUrl ? (
        <>
          <button type="button" className="nxr-btn" onClick={copyLink}><Copy aria-hidden="true" />คัดลอกลิงก์ฟอร์ม</button>
          <a className="nxr-btn" href={publicUrl} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" />เปิดฟอร์ม</a>
        </>
      ) : undefined}>
      {!publicUrl && <div className="nxdm-box warn"><b>ยังไม่ได้ตั้งที่อยู่เว็บของระบบ</b><span>ปุ่มคัดลอกลิงก์และเปิดฟอร์มจึงยังใช้ไม่ได้ ให้ผู้ดูแลระบบตั้งค่า NEXT_PUBLIC_SITE_URL บนเซิร์ฟเวอร์</span></div>}
      <div className="nxfc-split">
        <div className="nxfc-col">
          <div className="nxdm-sec">
            <h2>
              <span>หัวข้อในฟอร์ม · แสดงอยู่ {shownCount} จาก {rows.length}</span>
              <button type="button" className="nxr-btn" onClick={() => setEdit("new")}><Plus aria-hidden="true" />เพิ่มหัวข้อ</button>
            </h2>
            <section className="nx-card nx-still nxdm-card">
              {rows.length === 0 && <div className="nxdm-empty"><b>ยังไม่มีหัวข้อในฟอร์ม</b>กด “เพิ่มหัวข้อ” เพื่อเริ่ม</div>}
              {rows.map((r, i) => (
                <div key={r.id} className={`nxfc-fld${r.active ? "" : " off"}`}>
                  <i>{i + 1}</i>
                  <div className="nxdm-main">
                    <b>{r.label}{r.required && <span className="nxfc-req" title="บังคับกรอก">*</span>}{!r.active && <Tag>ปิดอยู่ ไม่ขึ้นในฟอร์ม</Tag>}</b>
                    <small>
                      <span>{TYPE_LABEL[r.type]}{r.source ? ` · ตัวเลือกมาจากตาราง${SOURCE_TH[r.source] ?? r.source}` : r.options.length > 0 ? ` · ${optionLabels(r).join(", ")}` : ""}</span>
                      {r.streamCode && <span>เฉพาะฟอร์ม{streamName(r.streamCode)}</span>}
                      {r.system && <span>หัวข้อของระบบ ลบไม่ได้</span>}
                    </small>
                  </div>
                  <div className="nxfc-acts">
                    <button type="button" className="nxr-btn ico" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`เลื่อน ${r.label} ขึ้น`}><ChevronUp aria-hidden="true" /></button>
                    <button type="button" className="nxr-btn ico" disabled={i === rows.length - 1} onClick={() => move(i, 1)} aria-label={`เลื่อน ${r.label} ลง`}><ChevronDown aria-hidden="true" /></button>
                    <Switch checked={r.active} onChange={() => toggleActive(r)} label={`แสดง ${r.label} ในฟอร์ม`} />
                    <button type="button" className="nxr-btn ico" onClick={() => setEdit(r)} aria-label={`แก้ ${r.label}`}><Pencil aria-hidden="true" /></button>
                    <button type="button" className="nxr-btn ico dng" disabled={r.system} title={r.system ? "หัวข้อของระบบลบไม่ได้ ปิดการแสดงได้" : undefined} onClick={() => remove(r)} aria-label={`ลบ ${r.label}`}><Trash2 aria-hidden="true" /></button>
                  </div>
                </div>
              ))}
            </section>
            <p className="nxdm-note">เลื่อนลำดับและเปิดปิดแล้วมีผลกับฟอร์มทันที · หัวข้อที่ปิดอยู่ คำร้องเก่ายังเก็บคำตอบไว้ครบ</p>
          </div>
          <div className="nxdm-sec">
            <h2><span>ข้อความบนหน้าฟอร์มแจ้งปัญหา IT</span></h2>
            <section className="nx-card nx-still nxdm-card">{textRows("form")}</section>
          </div>
          <div className="nxdm-sec">
            <h2><span>ข้อความบนหน้าติดตามสถานะ</span></h2>
            <section className="nx-card nx-still nxdm-card">{textRows("track")}</section>
            <p className="nxdm-note">เว้นว่างแล้วบันทึก ระบบใช้ข้อความเริ่มต้น (ตัวอักษรจางในช่อง)</p>
          </div>
        </div>

        <section className="nx-card nx-still nxfc-prev" aria-label="ตัวอย่างที่พนักงานเห็น">
          <h2>
            <span>ที่พนักงานเห็น</span>
            <span className="nx-seg" role="group" aria-label="ดูตัวอย่างหน้า">
              <button type="button" aria-pressed={view === "form"} onClick={() => setView("form")}>ฟอร์ม</button>
              <button type="button" aria-pressed={view === "track"} onClick={() => setView("track")}>หน้าติดตาม</button>
            </span>
          </h2>
          {view === "form" && streams.length > 1 && (
            <div className="nxdm-sum" role="group" aria-label="ประเภทคำร้อง">
              {streams.map((s) => <button key={s.code} type="button" className="nxdm-chip" aria-pressed={streamCode === s.code} onClick={() => setStreamCode(s.code)}>{s.name}</button>)}
            </div>
          )}
          {view === "track" ? (
            <div className="nxfc-paper">
              <h3>{vals.track_title.trim() || TICKET_FORM_TEXT_DEFAULTS.track_title}</h3>
              <p>{vals.track_subtitle.trim() || TICKET_FORM_TEXT_DEFAULTS.track_subtitle}</p>
              <div className="nxfc-q"><b>รหัสติดตาม</b><div className="nxfc-fake">เช่น A1B2C3D4</div></div>
              <small>{vals.track_footer.trim() || TICKET_FORM_TEXT_DEFAULTS.track_footer}</small>
            </div>
          ) : (
            <>
              <div className="nxfc-paper">
                <h3>{isIt ? vals.form_title.trim() || TICKET_FORM_TEXT_DEFAULTS.form_title : NON_IT_FORM_TEXTS.title(streamName(streamCode))}</h3>
                <p>{isIt ? vals.form_subtitle.trim() || TICKET_FORM_TEXT_DEFAULTS.form_subtitle : NON_IT_FORM_TEXTS.subtitle}</p>
                {previewFields.map((r) => (
                  <div key={r.id} className="nxfc-q"><b>{r.label}{r.required && <> <span className="nxfc-req">*</span></>}</b>{fake(r)}</div>
                ))}
                {isIt && <small>{vals.form_footer.trim() || TICKET_FORM_TEXT_DEFAULTS.form_footer}</small>}
              </div>
              <p className="nxdm-note">
                พนักงานเห็น {previewFields.length} หัวข้อ จากทั้งหมด {rows.length}
                {!isIt && " · ข้อความที่ตั้งเองใช้กับฟอร์มแจ้งปัญหา IT เท่านั้น ฟอร์มนี้ใช้ข้อความของระบบ"}
              </p>
            </>
          )}
        </section>
      </div>

      <SaveBar dirtyCount={dirtyKeys.length} saving={saving} onSave={saveTexts} onUndo={() => setVals(saved)} saveLabel="บันทึกข้อความ" />

      {edit && <FieldDialog row={edit === "new" ? null : edit} streams={streams} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); refresh(); }} />}
      {confirmDialog}
      {exitDialog}
    </DataPage>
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
      <DialogContent className={`${NX_DLG} max-w-md`}>
        <DialogHeader><DialogTitle>{row ? "แก้ไขหัวข้อ" : "เพิ่มหัวข้อ"}</DialogTitle><DialogDescription>{isSystem ? "หัวข้อของระบบ แก้ได้เฉพาะชื่อ การบังคับกรอก และตัวเลือก" : "หัวข้อที่พนักงานต้องกรอกในฟอร์มแจ้งปัญหา"}</DialogDescription></DialogHeader>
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
