"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { focusFirstError } from "@/lib/focus-first-error";
import { NX_DLG } from "@/styles/nx-fonts";
import type { SignageMediaRow, SignagePageData } from "@/lib/signage/signage-load";
import { type FileMeta, MEDIA_MIMES, isHttpsUrl, validateFileMeta, validateMediaInput } from "@/lib/signage/signage-validate";
import {
  type EndChoice, barRange, durationLabel, endFor, gapFill, mbLabel, metaLabel, parseMeta, pct, playCount, shortBranch,
  thDayDate, thShortDate, weekLabels,
} from "@/lib/signage/signage-view.pure";
import { createMediaUploadTicket, createMedia, updateMedia } from "@/lib/actions/signage";
import { NEW_PAIR } from "./signage-shared";
import { mimeOf, readFileMeta, uploadWithProgress } from "./signage-upload";
import { SignagePreview, type PreviewFile } from "./signage-preview";

export type UploadOpen = { mode: "new"; siteId?: number; week?: number } | { mode: "edit"; media: SignageMediaRow };

type SlotKey = "land" | "port";
type Slot = {
  state: "up" | "ok" | "bad"; name: string; pct: number | null; msg?: string;
  meta: FileMeta | null; path: string | null; preview: string | null;
};
type Mode = "all" | "sites" | "screens";
type EndPick = EndChoice | "keep";

const FILE_DUR: [string, string][] = [["10", "10 วิ"], ["15", "15 วิ"], ["30", "30 วิ"], ["hold", "ค้างไว้"]];
const WEB_DUR: [string, string][] = [["30", "30 วิ"], ["60", "1 นาที"], ["hold", "ค้างไว้"]];
const REPEATS: [string, string][] = [["1", "1 รอบ"], ["2", "2 รอบ"], ["3", "3 รอบ"], ["5", "5 รอบ"]];
const ENDS: [EndChoice, string][] = [["1w", "1 สัปดาห์"], ["2w", "2 สัปดาห์"], ["eom", "สิ้นเดือน"], ["none", "ไม่มีวันหมด"]];
const LABEL: Record<SlotKey, string> = { land: "แนวนอน", port: "แนวตั้ง" };

/** ชื่อสื่อจากชื่อไฟล์: ตัดนามสกุลและท้าย 16x9/9x16 · ขีดเป็นช่องว่าง */
function nameFromFile(n: string): string {
  return n.replace(/\.[^.]+$/, "").replace(/[-_ ]?(16x9|9x16)\b.*$/i, "").replace(/[-_]+/g, " ").trim();
}

/**
 * หน้าต่าง "ลงสื่อใหม่" / แก้สื่อ — ฟอร์มซ้าย ผลก่อนกดขวา (จอแคบเรียงลง) แถบปุ่มเกาะขอบล่าง
 * ไฟล์: อ่านขนาด/ความยาวด้วย <img>/<video> ในเบราว์เซอร์ → ตรวจ (ข้อความใต้ช่อง) → ขอตั๋ว → ส่งตรงเข้า Storage พร้อมแถบความคืบหน้า
 * กดบันทึก = createMedia/updateMedia (server ตรวจซ้ำทุกอย่าง)
 */
export function SignageUploadDialog({
  open, data, onClose, onSaved,
}: {
  open: UploadOpen | null;
  data: SignagePageData;
  onClose: () => void;
  onSaved: (id: number, created: boolean) => void;
}) {
  const W = data.weekStarts.length;
  const ws0 = data.weekStarts[0];
  const labels = useMemo(() => weekLabels(data.weekStarts), [data.weekStarts]);
  const editing = open?.mode === "edit" ? open.media : null;

  const [kind, setKind] = useState<"file" | "web">("file");
  const [slots, setSlots] = useState<Record<SlotKey, Slot | null>>({ land: null, port: null });
  const [name, setName] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  const [dur, setDur] = useState("10");
  const [rep, setRep] = useState("1");
  const [url, setUrl] = useState("");
  const [tried, setTried] = useState(false);
  const [mode, setMode] = useState<Mode>("all");
  const [siteIds, setSiteIds] = useState<number[]>([]);
  const [screenIds, setScreenIds] = useState<number[]>([]);
  const [start, setStart] = useState(data.todayISO);
  const [end, setEnd] = useState<EndPick>("2w");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [over, setOver] = useState<SlotKey | null>(null);
  const [lb, setLb] = useState<SlotKey | null>(null);
  const inputs = { land: useRef<HTMLInputElement>(null), port: useRef<HTMLInputElement>(null) };
  const seq = useRef<Record<SlotKey, number>>({ land: 0, port: 0 });
  const aborts = useRef<Record<SlotKey, (() => void) | null>>({ land: null, port: null });
  const urls = useRef<string[]>([]);
  const summaryRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();

  // ── ตั้งค่าเริ่มต้นทุกครั้งที่เปิด (ใหม่ / ใหม่จากช่องว่าง / แก้ไข) — ขึ้นกับ `open` อย่างเดียว:
  // หน้ารีเฟรชเองจากเรียลไทม์ระหว่างกรอก (data ใหม่) ต้องไม่ล้างฟอร์มทิ้ง จึงอ่านวันที่ผ่าน ref
  const dates = useRef({ todayISO: data.todayISO, weekStarts: data.weekStarts });
  useEffect(() => { dates.current = { todayISO: data.todayISO, weekStarts: data.weekStarts }; });
  useEffect(() => {
    if (!open) return;
    const { todayISO, weekStarts } = dates.current;
    setErrors({}); setDirty(false); setSaving(false); setTried(false); setLb(null);
    if (open.mode === "edit") {
      const m = open.media;
      const slotOf = (path: string | null, meta: unknown): Slot | null =>
        path ? { state: "ok", name: "ไฟล์เดิม", pct: null, meta: parseMeta(meta), path, preview: null } : null;
      setKind(m.kind);
      setSlots({ land: slotOf(m.landPath, m.landMeta), port: slotOf(m.portPath, m.portMeta) });
      setName(m.name); setNameTouched(true);
      setDur(m.durationSec ? String(m.durationSec) : "hold");
      setRep(String(m.repeatCount || 1));
      setUrl(m.url ?? "");
      setMode(m.targetMode); setSiteIds(m.siteIds); setScreenIds(m.screenIds);
      setStart(m.startsOn); setEnd("keep");
    } else {
      setKind("file"); setSlots({ land: null, port: null }); setName(""); setNameTouched(false); setDur("10"); setRep("1"); setUrl("");
      const pre = open.siteId !== undefined;
      setMode(pre ? "sites" : "all"); setSiteIds(pre ? [open.siteId!] : []); setScreenIds([]);
      const w = open.week ?? 0;
      setStart(w > 0 && weekStarts[w] ? weekStarts[w] : todayISO);
      setEnd("2w");
    }
  }, [open]);

  // ── เก็บกวาด: ยกเลิกการอัปโหลดที่ค้าง + คืนหน่วยความจำ blob: เมื่อปิด
  useEffect(() => {
    if (open) return;
    (["land", "port"] as const).forEach((k) => { aborts.current[k]?.(); aborts.current[k] = null; seq.current[k]++; });
    urls.current.forEach((u) => URL.revokeObjectURL(u));
    urls.current = [];
  }, [open]);

  const guardClose = useUnsavedChangesGuard(!!open && dirty, confirm);
  const touch = () => setDirty(true);
  const setSlot = (k: SlotKey, s: Slot | null) => setSlots((cur) => ({ ...cur, [k]: s }));
  const clearErr = (...keys: string[]) => setErrors((e) => {
    if (!keys.some((k) => e[k])) return e;
    const n = { ...e }; keys.forEach((k) => delete n[k]); return n;
  });

  async function handleFile(k: SlotKey, file: File) {
    touch(); clearErr("file", "land", "port");
    aborts.current[k]?.();
    const my = ++seq.current[k];
    const alive = () => seq.current[k] === my;
    const preview = URL.createObjectURL(file);
    urls.current.push(preview);
    const base: Slot = { state: "up", name: file.name, pct: 0, meta: null, path: null, preview };
    setSlot(k, base);
    const bad = (msg: string) => { if (alive()) setSlot(k, { ...base, state: "bad", msg, pct: null }); };

    const mime = mimeOf(file);
    if (!(MEDIA_MIMES as readonly string[]).includes(mime)) return bad("รองรับเฉพาะ MP4, JPG, PNG");
    const meta = await readFileMeta(file, preview);
    if (!alive()) return;
    if (!meta) return bad("อ่านไฟล์ไม่ได้ — ไฟล์อาจเสีย หรือเบราว์เซอร์เปิดชนิดนี้ไม่ได้");
    const v = validateFileMeta(meta, k);
    if (v) return bad(v);
    if (!nameTouched) setName((n) => n || nameFromFile(file.name));

    const t = await createMediaUploadTicket(k, file.name, mime);
    if (!alive()) return;
    if (!t.ok) return bad(t.error);
    const up = uploadWithProgress(t.path, t.token, file, (p) => { if (alive()) setSlots((cur) => (cur[k] && cur[k]!.state === "up" ? { ...cur, [k]: { ...cur[k]!, pct: p } } : cur)); });
    aborts.current[k] = up.abort;
    const err = await up.promise;
    aborts.current[k] = null;
    if (!alive()) return;
    if (err) return bad(err);
    setSlot(k, { ...base, state: "ok", pct: null, meta, path: t.path });
  }
  function pick(k: SlotKey) { inputs[k].current?.click(); }
  function removeSlot(k: SlotKey) {
    touch(); aborts.current[k]?.(); seq.current[k]++; setSlot(k, null);
  }

  // ── ค่าที่คิดจากฟอร์ม
  const isFile = kind === "file";
  const lOk = slots.land?.state === "ok", pOk = slots.port?.state === "ok";
  const okMetas = (["land", "port"] as const).map((k) => (slots[k]?.state === "ok" ? slots[k]!.meta : null)).filter((m): m is FileMeta => !!m);
  const isVideo = okMetas.some((m) => m.mime.startsWith("video/"));
  const videoSec = isVideo ? Math.ceil(Math.max(...okMetas.filter((m) => m.mime.startsWith("video/")).map((m) => m.durationSec ?? 0))) : 0;
  const endISO = end === "keep" ? editing?.endsOn ?? null : endFor(start, end);
  const allSiteIds = data.branches.map((b) => b.id);
  const targetSiteIds = mode === "all" ? allSiteIds : mode === "sites" ? siteIds
    : [...new Set(data.screens.filter((s) => screenIds.includes(s.id)).map((s) => s.siteId))];
  const pc = playCount({ kind, hasLand: !isFile || lOk, hasPort: !isFile || pOk, targetMode: mode, siteIds, screenIds }, data.screens);
  const fill = gapFill(data.branches, targetSiteIds, start, endISO, data.weekStarts)
    .map((id) => shortBranch(data.branches.find((b) => b.id === id)?.name ?? ""));
  const bar = barRange(start, endISO, ws0, W);
  const newBytes = (["land", "port"] as const).reduce((s, k) => s + (slots[k]?.state === "ok" && slots[k]!.preview ? slots[k]!.meta?.bytes ?? 0 : 0), 0);
  const future = start > data.todayISO;
  const goLabel = editing ? "บันทึก" : future ? `ตั้งเวลาออกอากาศ ${thShortDate(start)}` : "ลงสื่อและเริ่มเล่นทันที";

  // ตัวเลือกวันเริ่ม: วันนี้ + วันจันทร์ 6 สัปดาห์ถัดไป (+ วันเดิมของสื่อที่แก้ ถ้าไม่อยู่ในรายการ)
  const startOpts = [data.todayISO, ...data.weekStarts.slice(1, 7)];
  if (!startOpts.includes(start)) startOpts.unshift(start);
  const startLabel = (iso: string) => (iso === data.todayISO ? `วันนี้ ${thShortDate(iso)}` : iso < data.todayISO ? `เดิม ${thShortDate(iso)}` : thDayDate(iso));
  const durOpts = isFile ? FILE_DUR : WEB_DUR;
  const durList = durOpts.some(([v]) => v === dur) ? durOpts : [...durOpts, [dur, durationLabel(Number(dur))] as [string, string]];
  const repList = REPEATS.some(([v]) => v === rep) ? REPEATS : [...REPEATS, [rep, `${rep} รอบ`] as [string, string]];
  const repN = Number(rep) || 1;

  function buildInput() {
    const sl = (k: SlotKey) => (isFile && slots[k]?.state === "ok" ? slots[k]! : null);
    return {
      name, kind,
      landPath: sl("land")?.path ?? undefined, portPath: sl("port")?.path ?? undefined,
      landMeta: sl("land")?.meta ?? undefined, portMeta: sl("port")?.meta ?? undefined,
      url: isFile ? undefined : url.trim(),
      durationSec: dur === "hold" ? null : Number(dur),
      repeatCount: isFile && isVideo ? repN : 1,
      startsOn: start, endsOn: endISO,
      targetMode: mode, siteIds: mode === "sites" ? siteIds : [], screenIds: mode === "screens" ? screenIds : [],
    };
  }
  /** รวมข้อความของช่องไฟล์ (file/land/port) ไว้ที่ key เดียวให้ focusFirstError หาเจอ (f-file) */
  function normalize(fe: Record<string, string>): Record<string, string> {
    const out = { ...fe };
    const f = out.file ?? out.land ?? out.port;
    delete out.land; delete out.port;
    if (f) out.file = f;
    return out;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const input = buildInput();
    let fe = normalize(validateMediaInput(input));
    if (isFile && (slots.land?.state === "up" || slots.port?.state === "up")) fe = { ...fe, file: "รอให้อัปโหลดเสร็จก่อน" };
    setErrors(fe);
    if (Object.keys(fe).length) { focusFirstError(fe, { summaryRef }); return; }
    setSaving(true);
    const r = editing ? await updateMedia(editing.id, input) : await createMedia(input);
    setSaving(false);
    if (!r.ok) {
      const se = normalize(r.fieldErrors ?? {});
      if (!Object.keys(se).length) se.form = r.error ?? "บันทึกไม่สำเร็จ";
      setErrors(se);
      focusFirstError(se, { summaryRef });
      return;
    }
    toast.success(editing ? "บันทึกสื่อแล้ว" : future ? `ตั้งเวลาออกอากาศ ${thShortDate(start)} แล้ว` : "ลงสื่อแล้ว — จอจะได้สื่อใหม่ในรอบถัดไป");
    setDirty(false);
    onSaved(r.id ?? editing?.id ?? 0, !editing);
  }

  function tryUrl() {
    const u = url.trim();
    if (!isHttpsUrl(u)) { setErrors((er) => ({ ...er, url: "ลิงก์ต้องขึ้นต้นด้วย https://" })); return; }
    window.open(u, "_blank", "noopener,noreferrer");
    setTried(true);
  }

  const slotView = (k: SlotKey) => {
    const s = slots[k];
    const box = k === "land" ? { width: 112, height: 63 } : { width: 40, height: 71 };
    const drop = {
      onDragOver: (e: React.DragEvent) => { e.preventDefault(); setOver(k); },
      onDragLeave: () => setOver(null),
      onDrop: (e: React.DragEvent) => { e.preventDefault(); setOver(null); const f = e.dataTransfer.files?.[0]; if (f) void handleFile(k, f); },
    };
    if (!s) {
      return (
        <button type="button" className={`nxsn-slot${over === k ? " over" : ""}`} onClick={() => pick(k)} {...drop}>
          <span style={{ fontSize: 22 }} aria-hidden="true">＋</span>
          <b>ไฟล์{LABEL[k]}</b>
          {k === "land" ? <>ลากมาวาง หรือกดเลือก<br />.mp4 / .jpg / .png</> : "ถ้ามี — ไม่มีก็ได้"}
        </button>
      );
    }
    if (s.state === "up") {
      return (
        <div className="nxsn-slot" {...drop}>
          <i style={{ ...box, opacity: 0.5 }} />
          <b>{s.name}</b>
          {s.pct === null || s.pct === 0 ? "กำลังตรวจไฟล์…" : `กำลังอัปโหลด ${s.pct}%`}
          <span className={`nxsn-pbar${s.pct ? "" : " ind"}`} role="progressbar" aria-label={`อัปโหลดไฟล์${LABEL[k]}`} aria-valuenow={s.pct ?? undefined} aria-valuemin={0} aria-valuemax={100}>
            <i style={s.pct ? { width: `${s.pct}%` } : undefined} />
          </span>
          <button type="button" className="nxsn-lnk" onClick={() => removeSlot(k)}>ยกเลิก</button>
        </div>
      );
    }
    if (s.state === "bad") {
      return (
        <div className="nxsn-slot bad" {...drop}>
          <b>{s.name}</b>
          <span className="nxsn-bad" role="alert">{s.msg}</span>
          <button type="button" className="nxsn-pick" onClick={() => pick(k)}>เลือกไฟล์ใหม่</button>
        </div>
      );
    }
    return (
      <div className="nxsn-slot ok" {...drop}>
        <i style={box}>{s.preview && (s.meta?.mime.startsWith("video/")
          ? <video src={s.preview} muted playsInline preload="metadata" />
          // eslint-disable-next-line @next/next/no-img-element -- blob: ของไฟล์ในเครื่อง
          : <img src={s.preview} alt="" />)}</i>
        <b>{s.name}</b>
        {s.meta ? metaLabel(s.meta) : "ไฟล์เดิม"} · ผ่าน
        <span className="nxsn-tgt" style={{ justifyContent: "center" }}>
          <button type="button" className="nxsn-lnk" onClick={() => pick(k)} aria-label={`เปลี่ยนไฟล์${LABEL[k]}`}>เปลี่ยน</button>
          <button type="button" className="nxsn-lnk" onClick={() => removeSlot(k)} aria-label={`เอาไฟล์${LABEL[k]}ออก`}>เอาออก</button>
        </span>
      </div>
    );
  };

  const thumb = (k: SlotKey) => {
    const s = slots[k];
    const land = k === "land";
    const sz = land ? { width: 128, height: 72 } : { width: 41, height: 72 };
    const lbl = land ? "จอแนวนอน" : "จอแนวตั้ง";
    if (!s || s.state !== "ok") return <figure key={k}><i className="miss" style={sz}>ไม่มี</i>{lbl}</figure>;
    const inner = (
      <i style={sz}>
        {s.preview && (s.meta?.mime.startsWith("video/")
          ? <video src={s.preview} muted playsInline preload="metadata" />
          // eslint-disable-next-line @next/next/no-img-element -- blob: ของไฟล์ในเครื่อง
          : <img src={s.preview} alt="" />)}
        {s.meta?.mime.startsWith("video/") && <span className="nxsn-play" aria-hidden="true">▶</span>}
      </i>
    );
    if (!s.preview) return <figure key={k}>{inner}{lbl}</figure>;
    return (
      <button key={k} type="button" className="nxsn-thumb" aria-label={`ขยายดูตัวอย่าง${lbl}`} onClick={() => setLb(k)}>
        {inner}<span>{lbl} <em>⤢ ขยาย</em></span>
      </button>
    );
  };
  const previewFiles: Partial<Record<SlotKey, PreviewFile>> = {};
  (["land", "port"] as const).forEach((k) => {
    const s = slots[k];
    if (s?.state === "ok" && s.preview && s.meta) previewFiles[k] = { url: s.preview, name: s.name, meta: s.meta };
  });

  const seg = (label: string, opts: [string, string][], cur: string, set: (v: string) => void) => (
    <div className="nx-seg" role="group" aria-label={label}>
      {opts.map(([v, l]) => <button key={v} type="button" aria-pressed={cur === v} onClick={() => { touch(); set(v); }}>{l}</button>)}
    </div>
  );
  const toggle = (arr: number[], id: number) => (arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);

  return (
    <>
      <Dialog open={!!open} onOpenChange={(v) => { if (!saving) void guardClose(v, (x) => { if (!x) onClose(); }); }}>
        <DialogContent className={`${NX_DLG} nxsn-dc wide`}>
          <DialogHeader><DialogTitle>{editing ? `แก้สื่อ · ${editing.name}` : "ลงสื่อใหม่"}</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="nxsn-dl" noValidate>
            <FormErrorSummary ref={summaryRef} errors={errors} />
            {errors.form && <p role="alert" className="nxsn-bad">{errors.form}</p>}
            <div className="nxsn-dcols">
              <div className="nxsn-dform">
                <Field id="f-kind" label="ชนิดสื่อ" group error={errors.kind}>
                  {seg("ชนิดสื่อ", [["file", "คลิป / รูป"], ["web", "หน้าเว็บ"]], kind, (v) => { setKind(v as "file" | "web"); setDur(v === "web" ? "60" : "10"); clearErr("file", "url"); })}
                </Field>
                {isFile ? (
                  <>
                    <Field id="f-file" group label="ไฟล์ — ใส่ได้ทั้งสองแนว จอเลือกไฟล์ที่ตรงแนวของตัวเอง" error={errors.file} hint="คลิปไม่เกิน 1080p · รูปไม่จำกัดความละเอียด · ไฟล์ละไม่เกิน 50 MB · คลิปเล่นแบบปิดเสียงเสมอ">
                      <div className="nxsn-drop">{slotView("land")}{slotView("port")}</div>
                    </Field>
                    {(["land", "port"] as const).map((k) => (
                      <input
                        key={k} ref={inputs[k]} type="file" hidden accept=".mp4,.jpg,.jpeg,.png,video/mp4,image/jpeg,image/png"
                        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void handleFile(k, f); }}
                      />
                    ))}
                    {isVideo ? (
                      <>
                        <Field label="ระยะเวลา" group>
                          <span style={{ fontSize: 14 }}>คลิปยาว {durationLabel(videoSec)}</span>
                        </Field>
                        <Field id="f-repeatCount" label="เล่นซ้ำ" group error={errors.repeatCount}
                          hint={`${repN > 1 ? `เล่นติดกัน ${repN} รอบ (รวม ${durationLabel(videoSec * repN)})` : "เล่นรอบเดียว"} แล้วไปสื่อชิ้นถัดไป · ถ้าจอมีคลิปนี้ชิ้นเดียว วนไปเรื่อย ๆ อยู่แล้ว`}>
                          {seg("เล่นซ้ำ", repList, rep, (v) => { setRep(v); clearErr("repeatCount"); })}
                        </Field>
                      </>
                    ) : (
                      <Field id="f-durationSec" label="ถ้าเป็นรูปนิ่ง — แสดงรูปละ" group error={errors.durationSec}
                        hint={dur === "hold" ? "จอค้างอยู่ที่รูปนี้ ไม่สลับไปสื่ออื่นจนกว่าจะหมดอายุ" : "ใช้กับรูปนิ่งเท่านั้น — คลิปเล่นจนจบเอง"}>
                        {seg("ระยะเวลาต่อรูป", durList, dur, setDur)}
                      </Field>
                    )}
                  </>
                ) : (
                  <>
                    <Field id="f-url" label="ลิงก์หน้าเว็บ" error={errors.url}
                      hint={tried
                        ? "เปิดในแท็บใหม่แล้ว — ถ้าหน้าขึ้นปกติโดยไม่ต้องล็อกอิน ใช้กับจอได้ (บางเว็บไม่ยอมให้ฝัง เช่น ClickUp ต้องใช้ลิงก์แชร์สาธารณะ)"
                        : "ต้องเป็นหน้าที่เปิดได้โดยไม่ต้องล็อกอิน · คนที่เดินผ่านจอจะเห็นทุกอย่างในหน้านี้"}>
                      <div className="nxsn-row2">
                        <Input value={url} onChange={(e) => { touch(); setUrl(e.target.value); setTried(false); clearErr("url"); }} placeholder="https://…" inputMode="url" autoComplete="off" spellCheck={false} />
                        <button type="button" className="nxsn-pick" onClick={tryUrl}>ทดลองเปิด</button>
                      </div>
                    </Field>
                    <Field id="f-durationSec" label="แสดงนาน" group error={errors.durationSec}
                      hint={dur === "hold" ? "จอค้างอยู่ที่หน้านี้ ไม่สลับไปสื่ออื่นจนกว่าจะหมดอายุ" : undefined}>{seg("แสดงนาน", durList, dur, setDur)}</Field>
                  </>
                )}
                <Field id="f-name" label={<>ชื่อสื่อ {!nameTouched && name ? <em className="nxsn-auto">ตั้งจากชื่อไฟล์ — แก้ได้</em> : null}</>} error={errors.name}>
                  <Input value={name} onChange={(e) => { touch(); setName(e.target.value); setNameTouched(true); clearErr("name"); }} placeholder="เช่น ลอยกระทง 2569" maxLength={120} />
                </Field>
                <Field id="f-targets" label="ปลายทาง" group error={errors.targets}>
                  {seg("ปลายทาง", [["all", "ทุกจอ"], ["sites", "เลือกสาขา"], ["screens", "เลือกจอ"]], mode, (v) => { setMode(v as Mode); clearErr("targets"); })}
                  {mode === "sites" && (
                    <div className="nxsn-tgt">
                      {data.branches.map((b) => (
                        <button key={b.id} type="button" className="nxsn-pick" aria-pressed={siteIds.includes(b.id)} title={b.name}
                          onClick={() => { touch(); setSiteIds((a) => toggle(a, b.id)); clearErr("targets"); }}>{shortBranch(b.name)}</button>
                      ))}
                    </div>
                  )}
                  {mode === "screens" && (
                    <div className="nxsn-scrs">
                      {data.screens.length === 0 && <span className="nxsn-hint">ยังไม่มีจอ — เพิ่มจอก่อน</span>}
                      {data.branches.filter((b) => data.screens.some((s) => s.siteId === b.id)).map((b) => (
                        <div key={b.id} className="nxsn-scrpick">
                          <span>{shortBranch(b.name)}</span>
                          <div className="nxsn-tgt">
                            {data.screens.filter((s) => s.siteId === b.id).map((s) => (
                              <button key={s.id} type="button" className="nxsn-pick" aria-pressed={screenIds.includes(s.id)}
                                onClick={() => { touch(); setScreenIds((a) => toggle(a, s.id)); clearErr("targets"); }}>
                                {s.name}<em>{s.orientation === "land" ? "นอน" : "ตั้ง"}</em>
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Field>
                <div className="nxsn-two">
                  <Field id="f-startsOn" label="เริ่มฉาย" error={errors.startsOn}>
                    <Select value={start} onChange={(e) => { touch(); setStart(e.target.value); clearErr("startsOn", "endsOn"); }}>
                      {startOpts.map((iso) => <option key={iso} value={iso}>{startLabel(iso)}</option>)}
                    </Select>
                  </Field>
                  <Field id="f-endsOn" label="หมดอายุ" group error={errors.endsOn}>
                    <div className="nxsn-tgt">
                      {editing && (
                        <button type="button" className="nxsn-pick" aria-pressed={end === "keep"} onClick={() => { touch(); setEnd("keep"); clearErr("endsOn"); }}>
                          เดิม{editing.endsOn ? ` ${thShortDate(editing.endsOn)}` : " (ไม่มีวันหมด)"}
                        </button>
                      )}
                      {ENDS.map(([v, l]) => (
                        <button key={v} type="button" className="nxsn-pick" aria-pressed={end === v} onClick={() => { touch(); setEnd(v); clearErr("endsOn"); }}>{l}</button>
                      ))}
                    </div>
                  </Field>
                </div>
              </div>

              <aside className="nxsn-prev" aria-label="ผลก่อนกด">
                <span className="nxsn-pk">ผลก่อนกด</span>
                <div className="nxsn-pv">
                  {isFile ? <>{thumb("land")}{thumb("port")}</> : <figure><i className="web" style={{ width: 128, height: 72 }} />หน้าเว็บทุกแนว</figure>}
                </div>
                {isFile && Object.keys(previewFiles).length > 0 && <small className="nxsn-hint">กดภาพเพื่อขยายดูแบบที่จะขึ้นจอจริง</small>}
                <div className="nxsn-pvw" aria-hidden="true">{labels.map((l, j) => <span key={j}>{l.short}</span>)}</div>
                <div className="nxsn-track" aria-hidden="true">
                  {data.weekStarts.map((_, j) => <i key={j} className="gl" style={{ left: pct(j, W) }} />)}
                  {bar.visible && (
                    <span
                      className={`nxsn-bar${bar.openEnd ? " open-end" : ""}`}
                      style={{ "--c1": NEW_PAIR[0], "--c2": NEW_PAIR[1], left: pct(Math.max(0, bar.a), W), width: `calc(${pct(Math.min(W, bar.b) - Math.max(0, bar.a), W)} - 3px)` } as React.CSSProperties}
                    ><span className="n">{name || "สื่อใหม่"}</span></span>
                  )}
                </div>
                <ul className="nxsn-res">
                  <li><span><b>เล่นบน {pc.plays} จอ</b>{pc.total ? ` จาก ${pc.total} จอในปลายทาง` : ""}</span></li>
                  {isFile && lOk && !pOk && pc.port > 0 && <li className="warn">ข้ามจอแนวตั้ง {pc.port} จอ — ยังไม่มีไฟล์แนวตั้ง</li>}
                  {isFile && pOk && !lOk && pc.land > 0 && <li className="warn">ข้ามจอแนวนอน {pc.land} จอ — ยังไม่มีไฟล์แนวนอน</li>}
                  {fill.length > 0 && <li className="ok">เติมช่วงว่างของ {fill.join(" · ")}</li>}
                  <li>{endISO === null ? "ไม่มีวันหมดอายุ" : `หมดอายุหลัง ${thShortDate(endISO)} แล้วหลุดจากจอเอง และไฟล์ถูกลบ (เหลือแค่ชื่อในประวัติ)`}</li>
                  {isFile && newBytes > 0 && <li>ใช้พื้นที่ {mbLabel(newBytes)}</li>}
                </ul>
              </aside>
            </div>
            <div className="nxsn-dfoot">
              <button type="button" className="nx-chip" onClick={() => void guardClose(false, () => onClose())}>ยกเลิก</button>
              <button type="submit" className="nxsn-go" disabled={saving}>{saving ? "กำลังบันทึก…" : goLabel}</button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <SignagePreview open={lb !== null} initial={lb ?? "land"} files={previewFiles} title={name || "สื่อใหม่"} imageSec={dur === "hold" ? null : Number(dur)} onClose={() => setLb(null)} />
      {confirmDialog}
    </>
  );
}
