"use client";

import { TimePicker } from "@/components/ui/time-picker";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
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
  targetScreens, thDayDate, thShortDate, weekLabels, WEEK_BUTTONS,
} from "@/lib/signage/signage-view.pure";
import { type CrossFit, isPortrait } from "@/lib/signage/signage.pure";
import { createMediaUploadTicket, createMedia, updateMedia, checkWebEmbeddable } from "@/lib/actions/signage";
import { NEW_PAIR } from "./signage-shared";
import { makeThumb, mimeOf, readFileMeta, uploadWithProgress } from "./signage-upload";
import { type ScheduleRule, dowOf, hm, ruleLabel, toMin } from "@/lib/signage/schedule.pure";
import { SignagePreview, type PreviewFile } from "./signage-preview";
import { type SlideDoc, TEMPLATE_KEYS, docSummary } from "@/lib/signage/slide-doc.pure";
import { TEMPLATES, templateDoc } from "@/lib/signage/slide-templates.pure";
import type { AssetResolver } from "@/lib/signage/slide-render.pure";
import { slideFontClass } from "@/lib/signage/slide-fonts";
import { SlideThumb } from "./slide-canvas";
import { SlideEditor } from "./slide-editor";

/** ใหม่: siteId = ปลายทางเริ่มเป็นสาขานี้ · start = วันเริ่ม (กดช่องวันในผัง) · week = ลำดับสัปดาห์ของ weekStarts (กดช่องความครอบคลุม) */
export type UploadOpen = { mode: "new"; siteId?: number; week?: number; start?: string } | { mode: "edit"; media: SignageMediaRow };

type SlotKey = "land" | "port";
type Slot = {
  state: "up" | "ok" | "bad"; name: string; pct: number | null; msg?: string;
  meta: FileMeta | null; path: string | null; preview: string | null;
  thumb?: string | null; // path ภาพย่อที่อัปโหลดแล้ว (ไม่มี = ใช้สีในหลังบ้าน)
};
/** กฎเวลาฉายระหว่างแก้ในฟอร์ม — เก็บทั้งวันในสัปดาห์และวันที่ไว้ สลับแบบได้โดยไม่เสียค่าที่เลือก */
type RuleDraft = { kind: "week" | "date"; days: number[]; date: string; from: string; to: string };
const toDraft = (r: ScheduleRule): RuleDraft => ({ kind: r.date ? "date" : "week", days: r.days ?? [1, 2, 3, 4, 5], date: r.date ?? "", from: r.from, to: r.to });
const fromDraft = (r: RuleDraft): ScheduleRule => (r.kind === "date" ? { date: r.date, from: r.from, to: r.to } : { days: [...r.days].sort(), from: r.from, to: r.to });
function plusHour(t: string): string {
  const m = Math.min(toMin(t) + 60, 23 * 60 + 59);
  return hm(m);
}
function addDaysISO(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** ไฟล์หนึ่งในโหมดหลายไฟล์ — แต่ละไฟล์เป็นสื่อแยก แนวตรวจจากสัดส่วนไฟล์ */
type BatchItem = Slot & { key: number; title: string; ori: SlotKey | null; error?: string };
type Mode = "all" | "sites" | "screens";
type EndPick = EndChoice | "keep";

const FILE_DUR: [string, string][] = [["10", "10 วิ"], ["15", "15 วิ"], ["30", "30 วิ"], ["hold", "ค้างไว้"]];
const WEB_DUR: [string, string][] = [["30", "30 วิ"], ["60", "1 นาที"], ["hold", "ค้างไว้"]];
/** สไลด์ข้อความ: "ค้างไว้" = จอค้างที่สไลด์นี้เหมือนรูป (นับ 1 ครั้งตอนเริ่มแสดง) */
/** ไฟล์แนวเดียวบนจออีกแนว — 5 แบบ (mockup docs/mockups/signage-crossfit.src.html) · "skip" = letterbox ปิด */
const FIT_OPTS: { f: CrossFit | "skip"; b: string; e: string }[] = [
  { f: "contain", b: "ขอบดำ", e: "ภาพตรง ย่อพอดีจอ" },
  { f: "cw", b: "หมุนขวา 90°", e: "เต็มจอ ภาพตะแคง" },
  { f: "ccw", b: "หมุนซ้าย 90°", e: "เต็มจอ ภาพตะแคง" },
  { f: "cover", b: "เต็มจอ ตัดส่วนเกิน", e: "ภาพตรง เห็นช่วงกลาง" },
  { f: "skip", b: "ไม่ขึ้นจอนี้", e: "" },
];
const TEXT_DUR: [string, string][] = [["10", "10 วิ"], ["15", "15 วิ"], ["30", "30 วิ"], ["60", "1 นาที"], ["hold", "ค้างไว้"]];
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

  const [kind, setKind] = useState<"file" | "web" | "text">("file");
  const [slots, setSlots] = useState<Record<SlotKey, Slot | null>>({ land: null, port: null });
  const [name, setName] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  const [dur, setDur] = useState("10");
  const [rep, setRep] = useState("1");
  /** ไฟล์แนวเดียว → เล่นบนจออีกแนวแบบมีขอบดำ (ผู้ใช้ตกลง 2569-10-28 · ค่าเริ่มต้นของสื่อใหม่ = เปิด) */
  const [letterbox, setLetterbox] = useState(true);
  /** วิธีวาดไฟล์อีกแนวเมื่อ letterbox — ขอบดำ/หมุน/เต็มจอ (ผู้ใช้เลือก "เลือกได้ต่อสื่อ" 2569-10-29) */
  const [crossFit, setCrossFit] = useState<CrossFit>("contain");
  const [url, setUrl] = useState("");
  const [tried, setTried] = useState(false);
  /** ผลตรวจการฝังเว็บ (E2 ข้อ 2) — ผูกกับ url ที่ตรวจ เพื่อไม่โชว์ผลเก่าค้างเมื่อแก้ลิงก์ */
  const [embed, setEmbed] = useState<{ url: string; status: "checking" | "ok" | "blocked" | "unknown"; reason?: string | null } | null>(null);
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
  const [batch, setBatch] = useState<BatchItem[] | null>(null);
  const [schedOn, setSchedOn] = useState(false);
  const [rules, setRules] = useState<RuleDraft[]>([]);
  const [queueNote, setQueueNote] = useState<string | null>(null);
  const [doc, setDoc] = useState<SlideDoc | null>(null);
  const [docUrls, setDocUrls] = useState<Record<string, string>>({});
  const [editorOpen, setEditorOpen] = useState(false);
  const [docEdited, setDocEdited] = useState(false); // แต่งในตัวแก้ไขแล้ว — เปลี่ยนแบบต้องถามก่อน
  const batchSeq = useRef(0);
  const keySeed = useRef(0);
  const batchAborts = useRef(new Map<number, () => void>());
  const multiInput = useRef<HTMLInputElement>(null);
  const inputs = { land: useRef<HTMLInputElement>(null), port: useRef<HTMLInputElement>(null) };
  const seq = useRef<Record<SlotKey, number>>({ land: 0, port: 0 });
  const aborts = useRef<Record<SlotKey, (() => void) | null>>({ land: null, port: null });
  const urls = useRef<string[]>([]);
  const summaryRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const router = useRouter();
  const onSavedPartial = () => router.refresh();

  // ── ตั้งค่าเริ่มต้นทุกครั้งที่เปิด (ใหม่ / ใหม่จากช่องว่าง / แก้ไข) — ขึ้นกับ `open` อย่างเดียว:
  // หน้ารีเฟรชเองจากเรียลไทม์ระหว่างกรอก (data ใหม่) ต้องไม่ล้างฟอร์มทิ้ง จึงอ่านวันที่ผ่าน ref
  const dates = useRef({ todayISO: data.todayISO, weekStarts: data.weekStarts });
  useEffect(() => { dates.current = { todayISO: data.todayISO, weekStarts: data.weekStarts }; });
  useEffect(() => {
    if (!open) return;
    const { todayISO, weekStarts } = dates.current;
    setErrors({}); setDirty(false); setSaving(false); setTried(false); setEmbed(null); setLb(null); setBatch(null); setQueueNote(null); setEditorOpen(false); setDocEdited(open.mode === "edit");
    setDoc(open.mode === "edit" ? open.media.doc : null); setDocUrls(open.mode === "edit" ? open.media.docUrls : {});
    const sch = open.mode === "edit" ? open.media.schedule : null;
    setSchedOn(!!sch);
    setRules(sch ? sch.map(toDraft) : []);
    if (open.mode === "edit") {
      const m = open.media;
      const slotOf = (path: string | null, meta: unknown): Slot | null =>
        path ? { state: "ok", name: "ไฟล์เดิม", pct: null, meta: parseMeta(meta), path, preview: null } : null;
      setKind(m.kind);
      setSlots({ land: slotOf(m.landPath, m.landMeta), port: slotOf(m.portPath, m.portMeta) });
      setName(m.name); setNameTouched(true);
      setDur(m.durationSec ? String(m.durationSec) : "hold");
      setRep(String(m.repeatCount || 1));
      setLetterbox(m.letterbox); setCrossFit(m.crossFit);
      setUrl(m.url ?? "");
      setMode(m.targetMode); setSiteIds(m.siteIds); setScreenIds(m.screenIds);
      setStart(m.startsOn); setEnd("keep");
    } else {
      setKind("file"); setSlots({ land: null, port: null }); setName(""); setNameTouched(false); setDur("10"); setRep("1"); setUrl(""); setLetterbox(true); setCrossFit("contain");
      const pre = open.siteId !== undefined;
      setMode(pre ? "sites" : "all"); setSiteIds(pre ? [open.siteId!] : []); setScreenIds([]);
      const w = open.week ?? 0;
      setStart(open.start && open.start >= todayISO ? open.start : w > 0 && weekStarts[w] ? weekStarts[w] : todayISO);
      setEnd("2w");
    }
  }, [open]);

  // ── เก็บกวาด: ยกเลิกการอัปโหลดที่ค้าง + คืนหน่วยความจำ blob: เมื่อปิด
  useEffect(() => {
    if (open) return;
    (["land", "port"] as const).forEach((k) => { aborts.current[k]?.(); aborts.current[k] = null; seq.current[k]++; });
    batchAborts.current.forEach((a) => a()); batchAborts.current.clear(); batchSeq.current++;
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

  // ── สไลด์ข้อความ
  const resolveDoc: AssetResolver = (src) => ("builtin" in src ? "/semed-logo.png" : docUrls[src.path] ?? null);
  function pickTemplate(k: (typeof TEMPLATE_KEYS)[number]) {
    const d = templateDoc(k);
    setDoc(d);
    if (!nameTouched) setName(docSummary(d));
  }
  async function chooseTemplate(k: (typeof TEMPLATE_KEYS)[number]) {
    if (doc?.tpl === k) { setEditorOpen(true); return; }
    if (doc && docEdited && !(await confirm({ title: `เริ่มใหม่จากแบบ "${TEMPLATES[k].name}"?`, description: "ข้อความและการแต่งของสไลด์ตอนนี้จะถูกแทนด้วยค่าเริ่มต้นของแบบใหม่", confirmLabel: "เริ่มจากแบบนี้" }))) return;
    touch(); clearErr("doc"); setDocEdited(false);
    pickTemplate(k);
  }

  /**
   * ตรวจ + อัปโหลดไฟล์หนึ่ง (ใช้ทั้งช่องเดี่ยวและโหมดหลายไฟล์) — `want` = แนวของช่อง หรือ null ให้ตรวจจากสัดส่วนไฟล์
   * ภาพย่อสร้างและส่งคู่กันไป ล้มก็ไม่เป็นไร (หลังบ้านใช้สีแทน)
   */
  async function uploadFile(
    file: File, want: SlotKey | null, alive: () => boolean,
    set: (s: Slot & { ori?: SlotKey | null }) => void, setAbort: (a: (() => void) | null) => void,
  ): Promise<void> {
    const preview = URL.createObjectURL(file);
    urls.current.push(preview);
    const base: Slot = { state: "up", name: file.name, pct: 0, meta: null, path: null, preview };
    set(base);
    const bad = (msg: string, ori: SlotKey | null = want) => { if (alive()) set({ ...base, state: "bad", msg, pct: null, ori }); };

    const mime = mimeOf(file);
    if (!(MEDIA_MIMES as readonly string[]).includes(mime)) return bad("รองรับเฉพาะ MP4, JPG, PNG");
    const meta = await readFileMeta(file, preview);
    if (!alive()) return;
    if (!meta) return bad("อ่านไฟล์ไม่ได้ — ไฟล์อาจเสีย หรือเบราว์เซอร์เปิดชนิดนี้ไม่ได้");
    const ori: SlotKey = want ?? (meta.width >= meta.height ? "land" : "port");
    const v = validateFileMeta(meta, ori);
    if (v) return bad(v, ori);

    const t = await createMediaUploadTicket(ori, file.name, mime);
    if (!alive()) return;
    if (!t.ok) return bad(t.error, ori);
    const thumbP = (async () => {
      const tf = await makeThumb(preview, mime);
      if (!tf || !alive()) return null;
      const tt = await createMediaUploadTicket(ori, tf.name, tf.type);
      if (!tt.ok) return null;
      return (await uploadWithProgress(tt.path, tt.token, tf, () => {}).promise) ? null : tt.path;
    })().catch(() => null);
    const up = uploadWithProgress(t.path, t.token, file, (p) => { if (alive()) set({ ...base, pct: p, ori }); });
    setAbort(up.abort);
    const err = await up.promise;
    setAbort(null);
    if (!alive()) return;
    if (err) return bad(err, ori);
    const thumb = await thumbP;
    if (!alive()) return;
    set({ ...base, state: "ok", pct: null, meta, path: t.path, thumb, ori });
  }

  async function handleFile(k: SlotKey, file: File) {
    touch(); clearErr("file", "land", "port");
    aborts.current[k]?.();
    const my = ++seq.current[k];
    if (!nameTouched) setName((n) => n || nameFromFile(file.name));
    await uploadFile(file, k, () => seq.current[k] === my, (s) => setSlot(k, s), (a) => { aborts.current[k] = a; });
  }

  /** โหมดหลายไฟล์ (เฉพาะลงสื่อใหม่): ไฟล์ในช่องเดี่ยวที่มีอยู่ย้ายเข้ารายการด้วย ไม่ต้องอัปโหลดซ้ำ */
  function addBatch(files: File[]) {
    if (!files.length) return;
    touch(); clearErr("file", "land", "port", "name");
    const gen = batchSeq.current;
    const carried: BatchItem[] = batch ? [] : (["land", "port"] as const).flatMap((k) => {
      const s = slots[k];
      return s && s.state !== "up" ? [{ ...s, key: --keySeed.current, title: name.trim() || nameFromFile(s.name), ori: k }] : [];
    });
    if (!batch) { (["land", "port"] as const).forEach((k) => { aborts.current[k]?.(); seq.current[k]++; }); setSlots({ land: null, port: null }); }
    const fresh = files.map((f) => ({ f, key: ++keySeed.current }));
    setBatch((cur) => [...(cur ?? carried), ...fresh.map(({ f, key }): BatchItem => (
      { key, title: nameFromFile(f.name), ori: null, state: "up", name: f.name, pct: 0, meta: null, path: null, preview: null }
    ))]);
    for (const { f, key } of fresh) {
      const alive = () => batchSeq.current === gen && batchAborts.current.get(key) !== undefined;
      batchAborts.current.set(key, () => {});
      const patch = (s: Partial<BatchItem>) => setBatch((cur) => cur && cur.map((it) => (it.key === key ? { ...it, ...s } : it)));
      void uploadFile(f, null, alive, (s) => patch(s), (a) => { if (batchAborts.current.has(key)) batchAborts.current.set(key, a ?? (() => {})); })
        .finally(() => { if (batchAborts.current.has(key)) batchAborts.current.set(key, () => {}); });
    }
  }
  function removeBatch(key: number) {
    touch();
    batchAborts.current.get(key)?.();
    batchAborts.current.delete(key);
    setBatch((cur) => {
      const n = (cur ?? []).filter((it) => it.key !== key);
      return n.length ? n : null;
    });
  }
  function onSlotFiles(k: SlotKey, list: FileList | null | undefined) {
    const files = list ? Array.from(list) : [];
    if (files.length > 1 && !editing) addBatch(files);
    else if (files[0]) void handleFile(k, files[0]);
  }
  function pick(k: SlotKey) { inputs[k].current?.click(); }
  function removeSlot(k: SlotKey) {
    touch(); aborts.current[k]?.(); seq.current[k]++; setSlot(k, null);
  }

  // ── ค่าที่คิดจากฟอร์ม
  const isFile = kind === "file";
  const batchOk = (batch ?? []).filter((it) => it.state === "ok");
  const lOk = batch ? batchOk.some((it) => it.ori === "land") : slots.land?.state === "ok";
  const pOk = batch ? batchOk.some((it) => it.ori === "port") : slots.port?.state === "ok";
  const okMetas = batch
    ? batchOk.flatMap((it) => (it.meta ? [it.meta] : []))
    : (["land", "port"] as const).map((k) => (slots[k]?.state === "ok" ? slots[k]!.meta : null)).filter((m): m is FileMeta => !!m);
  const isVideo = okMetas.some((m) => m.mime.startsWith("video/"));
  const hasImage = okMetas.some((m) => !m.mime.startsWith("video/"));
  const videoSec = isVideo ? Math.ceil(Math.max(...okMetas.filter((m) => m.mime.startsWith("video/")).map((m) => m.durationSec ?? 0))) : 0;
  const endISO = end === "keep" ? editing?.endsOn ?? null : endFor(start, end);
  const allSiteIds = data.branches.map((b) => b.id);
  const targetSiteIds = mode === "all" ? allSiteIds : mode === "sites" ? siteIds
    : [...new Set(data.screens.filter((s) => screenIds.includes(s.id)).map((s) => s.siteId))];
  // แนวเดียว = มีไฟล์แค่แนวนอนหรือแค่แนวตั้ง (โหมดหลายไฟล์: ทุกชิ้นเป็นแนวเดียวเสมอ แต่ละชิ้นเป็นสื่อแยก)
  const oneOri = isFile && lOk !== pOk;
  const boxed = oneOri && letterbox;
  const pc = playCount({ kind, hasLand: !isFile || lOk || boxed, hasPort: !isFile || pOk || boxed, targetMode: mode, siteIds, screenIds }, data.screens);
  const otherN = oneOri ? (lOk ? playCount({ kind, hasLand: true, hasPort: false, targetMode: mode, siteIds, screenIds }, data.screens).port
    : playCount({ kind, hasLand: false, hasPort: true, targetMode: mode, siteIds, screenIds }, data.screens).land) : 0;
  const otherLabel = lOk ? "แนวตั้ง" : "แนวนอน";
  const fill = gapFill(data.branches, targetSiteIds, start, endISO, data.weekStarts)
    .map((id) => shortBranch(data.branches.find((b) => b.id === id)?.name ?? ""));
  const bar = barRange(start, endISO, ws0, W);
  const newBytes = batch
    ? batchOk.reduce((s, it) => s + (it.meta?.bytes ?? 0), 0)
    : (["land", "port"] as const).reduce((s, k) => s + (slots[k]?.state === "ok" && slots[k]!.preview ? slots[k]!.meta?.bytes ?? 0 : 0), 0);
  const future = start > data.todayISO;

  // ── เวลาฉาย: จอในปลายทาง (ใช้เตือนเวลาเปิดจอ และหา "ชิ้นก่อนหน้า" ของปุ่มต่อคิว) · วันที่ให้เลือก = ช่วงฉายของสื่อ (สูงสุด 62 วัน)
  const formScreens = targetScreens({ targetMode: mode, siteIds, screenIds }, data.screens);
  const openMin = formScreens.length ? Math.min(...formScreens.map((s) => toMin(s.hours.open))) : null;
  const closeMin = formScreens.length ? Math.max(...formScreens.map((s) => toMin(s.hours.close))) : null;
  const dateOpts = Array.from({ length: 62 }, (_, i) => addDaysISO(start, i)).filter((d) => endISO === null || d <= endISO);
  const dateLabel = (d: string) => `${["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."][dowOf(d)]} ${thShortDate(d)}`;
  const setRule = (i: number, p: Partial<RuleDraft>) => { touch(); clearErr("schedule"); setRules((rs) => rs.map((r, j) => (j === i ? { ...r, ...p } : r))); };
  const newRule = (): RuleDraft => ({ kind: "week", days: [1, 2, 3, 4, 5], date: start, from: "10:00", to: "11:00" });

  /** ต่อคิว: หาช่วงเวลาที่จบช้าสุดของสื่อตั้งเวลาชิ้นอื่นที่ขึ้นจอเดียวกันและช่วงวันทับกัน → เริ่มต่อจากเวลาจบนั้นทันที */
  function queueAfterPrevious() {
    const mine = new Set(formScreens.map((s) => s.id));
    let best: { rule: ScheduleRule; name: string } | null = null;
    for (const m of data.media) {
      if (m.id === editing?.id || !m.schedule) continue;
      if (m.startsOn > (endISO ?? "9999") || (m.endsOn !== null && m.endsOn < start)) continue;
      if (!targetScreens(m, data.screens).some((s) => mine.has(s.id))) continue;
      for (const r of m.schedule) if (!best || toMin(r.to) > toMin(best.rule.to)) best = { rule: r, name: m.name };
    }
    touch(); clearErr("schedule");
    if (!best) { setQueueNote("ยังไม่มีสื่อที่ตั้งเวลาไว้ในจอปลายทางเดียวกัน — กรอกเวลาเองได้เลย"); return; }
    const from = best.rule.to;
    setSchedOn(true);
    setRules([{ ...toDraft(best.rule), date: best.rule.date ?? start, from, to: plusHour(from) }]);
    setQueueNote(`ต่อจาก "${best.name}" (${ruleLabel(best.rule)}) ในจอเดียวกัน — ตั้งเวลาเริ่ม ${from} ให้แล้ว แก้ต่อได้`);
  }
  const nItems = batch ? ` ${batchOk.length} ชิ้น` : "";
  const goLabel = editing ? "บันทึก" : future ? `ตั้งเวลาออกอากาศ${nItems} ${thShortDate(start)}` : `ลงสื่อ${nItems}และเริ่มเล่นทันที`;

  // ตัวเลือกวันเริ่ม: วันนี้ + วันจันทร์ 6 สัปดาห์ถัดไป (+ วันเดิมของสื่อที่แก้ ถ้าไม่อยู่ในรายการ)
  const startOpts = [data.todayISO, ...data.weekStarts.slice(1, 7)];
  if (!startOpts.includes(start)) startOpts.unshift(start);
  const startLabel = (iso: string) => (iso === data.todayISO ? `วันนี้ ${thShortDate(iso)}` : iso < data.todayISO ? `เดิม ${thShortDate(iso)}` : thDayDate(iso));
  const durOpts = kind === "text" ? TEXT_DUR : isFile ? FILE_DUR : WEB_DUR;
  const durList = durOpts.some(([v]) => v === dur) ? durOpts : [...durOpts, [dur, durationLabel(Number(dur))] as [string, string]];
  const repList = REPEATS.some(([v]) => v === rep) ? REPEATS : [...REPEATS, [rep, `${rep} รอบ`] as [string, string]];
  const repN = Number(rep) || 1;

  const shared = () => ({
    schedule: schedOn ? rules.map(fromDraft) : null,
    durationSec: dur === "hold" ? null : Number(dur),
    startsOn: start, endsOn: endISO,
    targetMode: mode, siteIds: mode === "sites" ? siteIds : [], screenIds: mode === "screens" ? screenIds : [],
  });
  function buildInput() {
    const sl = (k: SlotKey) => (isFile && slots[k]?.state === "ok" ? slots[k]! : null);
    // ภาพย่อ: ไฟล์ที่เพิ่งอัปโหลด (แนวนอนก่อน) → ไม่มีก็ใช้ของเดิมถ้ายังมีไฟล์เดิมเหลืออยู่
    const keptOld = (["land", "port"] as const).some((k) => sl(k) && !sl(k)!.preview);
    const thumbPath = sl("land")?.thumb ?? sl("port")?.thumb ?? (editing && keptOld ? editing.thumbPath : null);
    return {
      ...shared(), name, kind,
      landPath: sl("land")?.path ?? undefined, portPath: sl("port")?.path ?? undefined,
      landMeta: sl("land")?.meta ?? undefined, portMeta: sl("port")?.meta ?? undefined,
      url: kind === "web" ? url.trim() : undefined,
      doc: kind === "text" ? doc ?? undefined : undefined,
      repeatCount: isFile && isVideo ? repN : 1,
      thumbPath: isFile ? thumbPath : null,
      letterbox: isFile && letterbox, crossFit,
    };
  }
  function batchInput(it: BatchItem) {
    const video = !!it.meta?.mime.startsWith("video/");
    const land = it.ori === "land";
    return {
      ...shared(), name: it.title, kind: "file" as const,
      landPath: land ? it.path ?? undefined : undefined, portPath: land ? undefined : it.path ?? undefined,
      landMeta: land ? it.meta ?? undefined : undefined, portMeta: land ? undefined : it.meta ?? undefined,
      // มีทั้งไฟล์แนวนอนและแนวตั้งในชุด = แต่ละจอมีไฟล์ตรงแนวอยู่แล้ว ไม่ต้องขอบดำ
      repeatCount: video ? repN : 1, thumbPath: it.thumb ?? null, letterbox: letterbox && lOk !== pOk, crossFit,
    };
  }

  async function submitBatch(items: BatchItem[]) {
    const ready = items.filter((it) => it.state === "ok");
    let fe: Record<string, string> = {};
    if (items.some((it) => it.state === "up")) fe.file = "รอให้อัปโหลดเสร็จก่อน";
    else if (!ready.length) fe.file = "ยังไม่มีไฟล์ที่ใช้ได้ — เอาไฟล์ที่ไม่ผ่านออก หรือเพิ่มไฟล์ใหม่";
    // ช่องที่ใช้ร่วมกัน (ปลายทาง วันที่ ระยะเวลา) ตรวจจากชิ้นแรก · ชื่อของแต่ละไฟล์ตรวจรายแถว
    const perItem = new Map(ready.map((it) => [it.key, validateMediaInput(batchInput(it))]));
    if (ready[0]) {
      const rest = { ...perItem.get(ready[0].key)! };
      for (const k of ["name", "file", "land", "port"]) delete rest[k];
      fe = { ...rest, ...fe };
    }
    const nameErr = ready.filter((it) => perItem.get(it.key)!.name);
    if (nameErr.length) fe.file = fe.file ?? "ตั้งชื่อให้ครบทุกไฟล์";
    setBatch((cur) => cur && cur.map((it) => ({ ...it, error: perItem.get(it.key)?.name })));
    setErrors(fe);
    if (Object.keys(fe).length) { focusFirstError(fe, { summaryRef }); return; }
    setSaving(true);
    let lastId = 0, okCount = 0;
    const failed = new Map<number, string>();
    for (const it of ready) {
      const r = await createMedia(batchInput(it));
      if (r.ok) { okCount++; lastId = r.id ?? lastId; }
      else failed.set(it.key, Object.values(r.fieldErrors ?? {})[0] ?? r.error ?? "บันทึกไม่สำเร็จ");
    }
    setSaving(false);
    if (failed.size) {
      // ชิ้นที่ลงแล้วเอาออกจากรายการ เหลือเฉพาะที่ไม่สำเร็จพร้อมเหตุผล ให้แก้แล้วกดใหม่
      setBatch((cur) => cur && cur.filter((it) => it.state !== "ok" || failed.has(it.key)).map((it) => ({ ...it, error: failed.get(it.key) ?? it.error })));
      setErrors({ form: `ลงสำเร็จ ${okCount} ชิ้น · ไม่สำเร็จ ${failed.size} ชิ้น (ดูเหตุผลที่แต่ละไฟล์)` });
      if (okCount) onSavedPartial();
      return;
    }
    toast.success(future ? `ตั้งเวลาออกอากาศ ${okCount} สื่อ ${thShortDate(start)} แล้ว` : `ลงสื่อ ${okCount} ชิ้นแล้ว — จอจะได้สื่อใหม่ในรอบถัดไป`);
    setDirty(false);
    onSaved(lastId, true);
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
    if (batch) { await submitBatch(batch); return; }
    const input = buildInput();
    let fe = normalize(validateMediaInput(input));
    if (isFile && (slots.land?.state === "up" || slots.port?.state === "up")) fe = { ...fe, file: "รอให้อัปโหลดเสร็จก่อน" };
    setErrors(fe);
    if (Object.keys(fe).length) { focusFirstError(fe, { summaryRef }); return; }
    // ไม่ขึ้นจอไหนเลย (เช่น คลิปแนวตั้งอย่างเดียว ส่งไปจอแนวนอนทั้งหมด แล้วปิดขอบดำ) — ถามก่อน ไม่ปล่อยให้ "ลงแล้วไม่มีอะไรเกิดขึ้น"
    if (pc.total > 0 && pc.plays === 0 && !(await confirm({
      title: "สื่อนี้จะไม่ขึ้นจอไหนเลย",
      description: `จอปลายทางทั้ง ${pc.total} จอเป็น${otherLabel} แต่สื่อนี้ไม่มีไฟล์${otherLabel} และเลือก "ไม่ขึ้นจอนี้" ไว้ — บันทึกต่อหรือกลับไปแก้?`,
      confirmLabel: "บันทึกต่อ", cancelLabel: "กลับไปแก้",
    }))) return;
    // เว็บที่ตรวจแล้วว่าฝังในจอไม่ได้ (X-Frame-Options/CSP) — เตือนก่อนบันทึก ไม่บล็อก (ตรวจอาจพลาด/ผู้ใช้อาจตั้งใจ)
    if (kind === "web" && embed?.status === "blocked" && embed.url === url.trim() && !(await confirm({
      title: "เว็บนี้อาจไม่ขึ้นจอ",
      description: `เว็บนี้ไม่อนุญาตให้ฝังในจอ${embed.reason ? ` (${embed.reason})` : ""} — บนจอจะขึ้นเป็น "หน้าเว็บไม่พร้อมใช้งาน" แทน · บันทึกต่อหรือกลับไปแก้ลิงก์?`,
      confirmLabel: "บันทึกต่อ", cancelLabel: "กลับไปแก้",
    }))) return;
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
    void runEmbedCheck();
  }

  /** ตรวจฝั่ง server ว่าเว็บฝังในจอได้ไหม (E2 ข้อ 2) — เรียกตอน blur ช่องลิงก์ และตอนกด "ทดลองเปิด"
   *  ผูกผลกับ url ที่ตรวจ เพื่อกันผลเก่าค้างถ้าผู้ใช้แก้ลิงก์ระหว่างรอ */
  async function runEmbedCheck() {
    const u = url.trim();
    if (kind !== "web" || !isHttpsUrl(u)) { setEmbed(null); return; }
    if (embed && embed.url === u && embed.status !== "checking") return; // ตรวจ url นี้ไปแล้ว
    setEmbed({ url: u, status: "checking" });
    const r = await checkWebEmbeddable(u);
    if (url.trim() !== u) return; // ผู้ใช้แก้ลิงก์ระหว่างรอ — ทิ้งผลนี้
    if (!r.ok || !r.status) setEmbed({ url: u, status: "unknown" });
    else setEmbed({ url: u, status: r.status, reason: r.reason });
  }

  const slotView = (k: SlotKey) => {
    const s = slots[k];
    const box = k === "land" ? { width: 112, height: 63 } : { width: 40, height: 71 };
    const drop = {
      onDragOver: (e: React.DragEvent) => { e.preventDefault(); setOver(k); },
      onDragLeave: () => setOver(null),
      onDrop: (e: React.DragEvent) => { e.preventDefault(); setOver(null); onSlotFiles(k, e.dataTransfer.files); },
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
    // ไฟล์แนวเดียว + เล่นบนจออีกแนว → จอที่ไม่มีไฟล์ของตัวเองวาดไฟล์อีกแนวตามแบบที่เลือก (ตรงกับแผงควบคุม)
    const cross = !(slots[k]?.state === "ok") && boxed;
    const s = cross ? slots[k === "land" ? "port" : "land"] : slots[k];
    const land = k === "land";
    const sz = land ? { width: 128, height: 72 } : { width: 41, height: 72 };
    const lbl = land ? "จอแนวนอน" : "จอแนวตั้ง";
    if (!s || s.state !== "ok") return <figure key={k}><i className="miss" style={sz}>ไม่มี</i>{lbl}</figure>;
    const inner = (
      <i style={sz} className={cross ? "cross" : undefined} data-f={cross ? crossFit : undefined} data-o={cross ? k : undefined}>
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
  // ไฟล์แนวเดียว + เล่นบนจออีกแนว → จออีกแนวในตัวอย่างใช้ไฟล์เดียวกันตามแบบที่เลือก (ขอบดำ/หมุน/เต็มจอ)
  if (oneOri && boxed) {
    const own = lOk ? "land" : "port", other = lOk ? "port" : "land";
    if (previewFiles[own] && !previewFiles[other]) previewFiles[other] = { ...previewFiles[own]!, fit: crossFit };
  }

  const batchView = batch && (
    <ul
      className={`nxsn-bl${over === "land" ? " over" : ""}`} aria-label="ไฟล์ที่จะลง"
      onDragOver={(e) => { e.preventDefault(); setOver("land"); }} onDragLeave={() => setOver(null)}
      onDrop={(e) => { e.preventDefault(); setOver(null); addBatch(Array.from(e.dataTransfer.files ?? [])); }}
    >
      {batch.map((it) => {
        const video = !!it.meta?.mime.startsWith("video/");
        const port = it.ori === "port";
        return (
          <li key={it.key} className={it.state === "bad" ? "bad" : ""}>
            <i className={port ? "p" : "l"}>
              {it.preview && (video
                ? <video src={it.preview} muted playsInline preload="metadata" />
                // eslint-disable-next-line @next/next/no-img-element -- blob: ของไฟล์ในเครื่อง
                : <img src={it.preview} alt="" />)}
            </i>
            <div>
              <Input
                value={it.title} maxLength={120} aria-label={`ชื่อสื่อของไฟล์ ${it.name}`} aria-invalid={!!it.error || undefined}
                onChange={(e) => { touch(); const v = e.target.value; setBatch((cur) => cur && cur.map((x) => (x.key === it.key ? { ...x, title: v, error: undefined } : x))); }}
              />
              {it.state === "up" ? (
                <span className="nxsn-hint">
                  {it.pct ? `กำลังอัปโหลด ${it.pct}%` : "กำลังตรวจไฟล์…"}
                  <span className={`nxsn-pbar${it.pct ? "" : " ind"}`} role="progressbar" aria-label={`อัปโหลด ${it.name}`} aria-valuenow={it.pct ?? undefined} aria-valuemin={0} aria-valuemax={100}>
                    <i style={it.pct ? { width: `${it.pct}%` } : undefined} />
                  </span>
                </span>
              ) : it.state === "bad" ? (
                <span className="nxsn-bad" role="alert">{it.msg} — ไฟล์นี้จะไม่ถูกลง</span>
              ) : (
                <span className="nxsn-hint">{port ? "แนวตั้ง" : "แนวนอน"} · {it.meta ? metaLabel(it.meta) : ""} · ผ่าน</span>
              )}
              {it.error && <span className="nxsn-bad" role="alert">{it.error}</span>}
            </div>
            <button type="button" className="nxsn-lnk" onClick={() => removeBatch(it.key)} aria-label={`เอา ${it.name} ออก`}>เอาออก</button>
          </li>
        );
      })}
    </ul>
  );

  const seg = (label: string, opts: [string, string][], cur: string, set: (v: string) => void) => (
    <div className="nx-seg" role="group" aria-label={label}>
      {opts.map(([v, l]) => <button key={v} type="button" aria-pressed={cur === v} onClick={() => { touch(); set(v); }}>{l}</button>)}
    </div>
  );
  const toggle = (arr: number[], id: number) => (arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);

  return (
    <>
      <Dialog open={!!open && !editorOpen} onOpenChange={(v) => { if (!saving) void guardClose(v, (x) => { if (!x) onClose(); }); }}>
        <DialogContent className={`${NX_DLG} nxsn-dc wide`}>
          <DialogHeader><DialogTitle>{editing ? `แก้สื่อ · ${editing.name}` : "ลงสื่อใหม่"}</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="nxsn-dl" noValidate>
            <FormErrorSummary ref={summaryRef} errors={errors} />
            {errors.form && <p role="alert" className="nxsn-bad">{errors.form}</p>}
            <div className="nxsn-dcols">
              <div className="nxsn-dform">
                <Field id="f-kind" label="ชนิดสื่อ" group error={errors.kind}>
                  {seg("ชนิดสื่อ", [["file", "คลิป / รูป"], ["web", "หน้าเว็บ"], ["text", "ข้อความ"]], kind, (v) => {
                    if (v !== "file" && batch) { batch.forEach((it) => removeBatch(it.key)); }
                    setKind(v as "file" | "web" | "text"); setDur(v === "web" ? "60" : v === "text" ? "15" : "10"); setEmbed(null); clearErr("file", "url", "doc", "durationSec");
                    if (v === "text" && !doc) pickTemplate("notice");
                  })}
                </Field>
                {kind === "text" ? (
                  <>
                    <Field id="f-doc" label="แบบสไลด์ — กดเพื่อเริ่มจากแบบนั้น แล้วแต่งต่อได้ทุกชิ้น" group error={errors.doc}>
                      <div className={`nxsn-tpls ${slideFontClass}`}>
                        {TEMPLATE_KEYS.map((k) => (
                          <button key={k} type="button" className="nxsn-tplb" aria-pressed={doc?.tpl === k} onClick={() => void chooseTemplate(k)}>
                            <span className="th"><SlideThumb doc={templateDoc(k)} ori="land" resolve={resolveDoc} width={120} /></span>{TEMPLATES[k].name}
                          </button>
                        ))}
                      </div>
                      <button type="button" className="nxsn-pick" style={{ justifySelf: "start" }} onClick={() => { if (!doc) pickTemplate("notice"); setEditorOpen(true); }}>
                        ✎ แต่งสไลด์เต็มจอ — ข้อความ ฟอนต์ สี โลโก้ ตำแหน่ง
                      </button>
                    </Field>
                    <Field id="f-durationSec" label="แสดงนาน" group error={errors.durationSec}
                      hint={dur === "hold" ? "จอค้างอยู่ที่สไลด์นี้ ไม่สลับไปสื่ออื่นจนกว่าจะหมดอายุ" : undefined}>{seg("แสดงนาน", durList, dur, (v) => { setDur(v); clearErr("durationSec"); })}</Field>
                  </>
                ) : isFile ? (
                  <>
                    <Field
                      id="f-file" group error={errors.file} hint="ไม่จำกัดความละเอียด · ไฟล์ละไม่เกิน 50 MB · คลิปเล่นแบบปิดเสียงเสมอ"
                      label={batch ? `ไฟล์ ${batch.length} ไฟล์ — แต่ละไฟล์เป็นสื่อแยกกัน แนวตรวจจากขนาดภาพ` : "ไฟล์ — ใส่ได้ทั้งสองแนว จอเลือกไฟล์ที่ตรงแนวของตัวเอง"}
                    >
                      {batch ? batchView : <div className="nxsn-drop">{slotView("land")}{slotView("port")}</div>}
                      {!editing && (
                        <button type="button" className="nxsn-lnk" style={{ justifySelf: "start" }} onClick={() => multiInput.current?.click()}>
                          {batch ? "+ เพิ่มไฟล์" : "ลงหลายไฟล์พร้อมกัน — เลือกได้หลายไฟล์ แต่ละไฟล์เป็นสื่อแยกกัน"}
                        </button>
                      )}
                    </Field>
                    {(["land", "port"] as const).map((k) => (
                      <input
                        key={k} ref={inputs[k]} type="file" hidden multiple={!editing} accept=".mp4,.jpg,.jpeg,.png,video/mp4,image/jpeg,image/png"
                        onChange={(e) => { const fl = e.target.files; onSlotFiles(k, fl); e.target.value = ""; }}
                      />
                    ))}
                    <input
                      ref={multiInput} type="file" hidden multiple accept=".mp4,.jpg,.jpeg,.png,video/mp4,image/jpeg,image/png"
                      onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ""; addBatch(files); }}
                    />
                    {batch ? (
                      <>
                        {hasImage && (
                          <Field id="f-durationSec" label="รูปนิ่ง — แสดงรูปละ" group error={errors.durationSec}>
                            {seg("ระยะเวลาต่อรูป", durList, dur, setDur)}
                          </Field>
                        )}
                        {isVideo && (
                          <Field id="f-repeatCount" label="คลิป — เล่นซ้ำ" group error={errors.repeatCount} hint="ใช้กับคลิปทุกไฟล์ในชุดนี้">
                            {seg("เล่นซ้ำ", repList, rep, (v) => { setRep(v); clearErr("repeatCount"); })}
                          </Field>
                        )}
                      </>
                    ) : isVideo ? (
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
                        <Input value={url} onChange={(e) => { touch(); setUrl(e.target.value); setTried(false); setEmbed(null); clearErr("url"); }} onBlur={() => void runEmbedCheck()} placeholder="https://…" inputMode="url" autoComplete="off" spellCheck={false} />
                        <button type="button" className="nxsn-pick" onClick={tryUrl}>ทดลองเปิด</button>
                      </div>
                      {embed && embed.url === url.trim() && (
                        <p className={`nxsn-emb ${embed.status}`}>
                          {embed.status === "checking" ? "กำลังตรวจว่าเว็บนี้แสดงบนจอได้ไหม…"
                            : embed.status === "ok" ? "✓ เว็บนี้แสดงบนจอได้"
                            : embed.status === "blocked" ? `เว็บนี้ห้ามฝัง${embed.reason ? ` (${embed.reason})` : ""} ขึ้นได้เฉพาะจอที่ใช้แอปทีวีรุ่น 0.3.0 ขึ้นไป — จะขึ้นเป็น “หน้าเว็บไม่พร้อมใช้งาน” บนจอ`
                            : "ตรวจอัตโนมัติไม่ได้ — กด “ทดลองเปิด” ดูเองว่าหน้าขึ้นปกติไหม"}
                        </p>
                      )}
                    </Field>
                    <Field id="f-durationSec" label="แสดงนาน" group error={errors.durationSec}
                      hint={dur === "hold" ? "จอค้างอยู่ที่หน้านี้ ไม่สลับไปสื่ออื่นจนกว่าจะหมดอายุ" : undefined}>{seg("แสดงนาน", durList, dur, setDur)}</Field>
                  </>
                )}
                {!batch && (
                  <Field id="f-name" label={<>ชื่อสื่อ {!nameTouched && name ? <em className="nxsn-auto">{kind === "text" ? "ตั้งจากข้อความในสไลด์ — แก้ได้" : "ตั้งจากชื่อไฟล์ — แก้ได้"}</em> : null}</>} error={errors.name}>
                    <Input value={name} onChange={(e) => { touch(); setName(e.target.value); setNameTouched(true); clearErr("name"); }} placeholder="เช่น ลอยกระทง 2569" maxLength={120} />
                  </Field>
                )}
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
                <Field id="f-schedule" label="เวลาฉาย" group error={errors.schedule}
                  hint={schedOn
                    ? "ในช่วงเวลาที่ตั้ง จอจะเล่นเฉพาะสื่อที่ตั้งเวลาไว้ · นอกช่วงกลับไปเล่นสื่อทั่วไป · คลิปที่เล่นค้างตอนหมดเวลาจะเล่นจนจบชิ้นก่อน"
                    : "เล่นทุกช่วงเวลาที่จอเปิด วนกับสื่ออื่นตามลำดับในผัง"}>
                  {seg("เวลาฉาย", [["all", "ทั้งวัน"], ["rule", "กำหนดเวลา"]], schedOn ? "rule" : "all", (v) => {
                    clearErr("schedule"); setQueueNote(null);
                    setSchedOn(v === "rule");
                    if (v === "rule" && rules.length === 0) setRules([newRule()]);
                  })}
                  {schedOn && (
                    <div className="nxsn-rules">
                      {rules.map((r, i) => {
                        const late = closeMin !== null && toMin(r.to) > closeMin;
                        const early = openMin !== null && toMin(r.from) < openMin;
                        return (
                          <div key={i} className="nxsn-rule">
                            <div className="nxsn-rule-h">
                              <b>ช่วงที่ {i + 1}</b>
                              <div className="nx-seg" role="group" aria-label={`แบบวันของช่วงที่ ${i + 1}`}>
                                <button type="button" aria-pressed={r.kind === "week"} onClick={() => setRule(i, { kind: "week" })}>ทุกสัปดาห์</button>
                                <button type="button" aria-pressed={r.kind === "date"} onClick={() => setRule(i, { kind: "date", date: dateOpts.includes(r.date) ? r.date : dateOpts[0] ?? start })}>เฉพาะวันที่</button>
                              </div>
                              {rules.length > 1 && (
                                <button type="button" className="nxsn-lnk" onClick={() => { touch(); clearErr("schedule"); setRules((rs) => rs.filter((_, j) => j !== i)); }}>เอาออก</button>
                              )}
                            </div>
                            {r.kind === "week" ? (
                              <div className="nxsn-days" role="group" aria-label={`วันในสัปดาห์ของช่วงที่ ${i + 1}`}>
                                {WEEK_BUTTONS.map(({ day, label }) => (
                                  <button key={day} type="button" className="nxsn-pick" aria-pressed={r.days.includes(day)}
                                    onClick={() => setRule(i, { days: r.days.includes(day) ? r.days.filter((d) => d !== day) : [...r.days, day] })}>{label}</button>
                                ))}
                              </div>
                            ) : (
                              <Select value={r.date} aria-label={`วันที่ของช่วงที่ ${i + 1}`} onChange={(e) => setRule(i, { date: e.target.value })}>
                                {!dateOpts.includes(r.date) && r.date && <option value={r.date}>{dateLabel(r.date)} (นอกช่วงฉาย)</option>}
                                {dateOpts.map((d) => <option key={d} value={d}>{dateLabel(d)}</option>)}
                              </Select>
                            )}
                            <div className="nxsn-time">
                              <TimePicker aria-label={`เวลาเริ่มของช่วงที่ ${i + 1}`} value={r.from} onChange={(nv: string) => setRule(i, { from: nv })} />
                              <span>ถึง</span>
                              <TimePicker aria-label={`เวลาจบของช่วงที่ ${i + 1}`} value={r.to} onChange={(nv: string) => setRule(i, { to: nv })} />
                            </div>
                            {(late || early) && (
                              <span className="nxsn-warnl">
                                อยู่นอกเวลาเปิดจอของปลายทาง ({hm(openMin!)}–{hm(closeMin!)}) — จอที่ปิดตามเวลาจะไม่ได้เล่นช่วงนี้
                              </span>
                            )}
                          </div>
                        );
                      })}
                      <div className="nxsn-tgt">
                        <button type="button" className="nx-chip"
                          onClick={() => { touch(); clearErr("schedule"); setRules((rs) => { const l = rs[rs.length - 1]; return [...rs, l ? { ...l, from: l.to, to: plusHour(l.to) } : newRule()]; }); }}>
                          + เพิ่มช่วงเวลา
                        </button>
                        <button type="button" className="nx-chip" onClick={queueAfterPrevious}>ต่อคิวจากชิ้นก่อนหน้า</button>
                      </div>
                    </div>
                  )}
                  {!schedOn && (
                    <div className="nxsn-tgt"><button type="button" className="nx-chip" onClick={queueAfterPrevious}>ต่อคิวจากชิ้นก่อนหน้า</button></div>
                  )}
                  {queueNote && <small className="nxsn-hint">{queueNote}</small>}
                </Field>
              </div>

              <aside className="nxsn-prev" aria-label="ผลก่อนกด">
                <span className="nxsn-pk">ผลก่อนกด</span>
                {batch ? (
                  <p className="nxsn-hint" style={{ margin: 0 }}>
                    <b>{batchOk.length} สื่อพร้อมลง</b> · แนวนอน {batchOk.filter((it) => it.ori === "land").length} · แนวตั้ง {batchOk.filter((it) => it.ori === "port").length}
                    {batch.length > batchOk.length ? ` · รอ/ไม่ผ่าน ${batch.length - batchOk.length}` : ""}
                  </p>
                ) : (
                  <>
                    <div className="nxsn-pv">
                      {kind === "text" && doc ? (
                        <>
                          <figure className={slideFontClass}><SlideThumb doc={doc} ori="land" resolve={resolveDoc} width={128} />แนวนอน</figure>
                          <figure className={slideFontClass}><SlideThumb doc={doc} ori="port" resolve={resolveDoc} width={40} />แนวตั้ง</figure>
                        </>
                      ) : isFile ? <>{thumb("land")}{thumb("port")}</> : <figure><i className="web" style={{ width: 128, height: 72 }} />หน้าเว็บทุกแนว</figure>}
                    </div>
                    {isFile && Object.keys(previewFiles).length > 0 && <small className="nxsn-hint">กดภาพเพื่อขยายดูแบบที่จะขึ้นจอจริง</small>}
                  </>
                )}
                <div className="nxsn-pvw" aria-hidden="true">{labels.map((l, j) => <span key={j}>{l.short}</span>)}</div>
                <div className="nxsn-track" aria-hidden="true">
                  {data.weekStarts.map((_, j) => <i key={j} className="gl" style={{ left: pct(j, W) }} />)}
                  {bar.visible && (
                    <span
                      className={`nxsn-bar${bar.openEnd ? " open-end" : ""}`}
                      style={{ "--c1": NEW_PAIR[0], "--c2": NEW_PAIR[1], left: pct(Math.max(0, bar.a), W), width: `calc(${pct(Math.min(W, bar.b) - Math.max(0, bar.a), W)} - 3px)` } as React.CSSProperties}
                    ><span className="n">{batch ? `${batchOk.length} สื่อใหม่` : name || "สื่อใหม่"}</span></span>
                  )}
                </div>
                {schedOn && rules.length > 0 && (
                  <ul className="nxsn-sched" aria-label="เวลาฉาย">
                    {rules.map((r, i) => <li key={i}><i className="nxsn-clock">⏱ {ruleLabel(fromDraft(r))}</i></li>)}
                  </ul>
                )}
                <ul className="nxsn-res">
                  <li><span><b>เล่นบน {pc.plays} จอ</b>{pc.total ? ` จาก ${pc.total} จอในปลายทาง` : ""}</span></li>
                  {batch && lOk && pOk && <li>ไฟล์แนวนอนขึ้นเฉพาะจอแนวนอน · ไฟล์แนวตั้งขึ้นเฉพาะจอแนวตั้ง</li>}
                  {oneOri && otherN > 0 && (
                    <li className="nxsn-fitli">
                      <fieldset className="nxsn-fit" data-o={lOk ? "port" : "land"}>
                        <legend>บนจอ{otherLabel} {otherN} จอ <span>· ไฟล์นี้มีแค่{lOk ? "แนวนอน" : "แนวตั้ง"}</span></legend>
                        <div className="nxsn-fitg" role="radiogroup" aria-label={`แสดงบนจอ${otherLabel}`}>
                          {FIT_OPTS.map((o) => {
                            const on = (boxed ? crossFit : "skip") === o.f;
                            return (
                              <button key={o.f} type="button" role="radio" aria-checked={on} className="nxsn-fito" data-f={o.f}
                                onClick={() => { touch(); if (o.f === "skip") setLetterbox(false); else { setLetterbox(true); setCrossFit(o.f); } }}>
                                <span className="tv" aria-hidden="true">{o.f === "skip" ? "ไม่ขึ้นจอนี้" : <i />}</span>
                                <b>{o.b}</b><em>{o.f === "skip" ? `ข้ามจอ${otherLabel}` : o.e}</em>
                              </button>
                            );
                          })}
                        </div>
                        <p className={`nxsn-fitn${!boxed ? (pc.plays === 0 ? " crit" : " warn") : crossFit === "contain" ? "" : " warn"}`}>
                          {!boxed
                            ? pc.plays === 0 ? `สื่อนี้จะไม่ขึ้นจอไหนเลย — จอปลายทางทั้ง ${otherN} จอเป็น${otherLabel}` : `ข้ามจอ${otherLabel} ${otherN} จอ — ไม่มีไฟล์${otherLabel}`
                            : crossFit === "contain" ? `จอ${otherLabel} ${otherN} จอเล่นไฟล์นี้แบบมีขอบดำ`
                            : crossFit === "cover" ? `จอ${otherLabel} ${otherN} จอเล่นเต็มจอ — ส่วนที่เกินจอ (${lOk ? "ซ้ายขวา" : "บนล่าง"}) ถูกตัด ตัวหนังสือชิดขอบจะหายไป`
                            : `จอ${otherLabel} ${otherN} จอเล่นแบบหมุน — ภาพจะตะแคง เหมาะกับคลิปที่ถ่ายมาตะแคงอยู่แล้วเท่านั้น`}
                        </p>
                      </fieldset>
                    </li>
                  )}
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
      {editorOpen && doc && (
        <SlideEditor
          title={name || "สไลด์ข้อความ"} initial={doc} initialUrls={docUrls}
          screens={formScreens.map((s) => ({ name: s.name, portrait: isPortrait(s.orientation) }))}
          onCancel={() => setEditorOpen(false)}
          onDone={(d, u) => { touch(); setDocEdited(true); setDoc(d); setDocUrls(u); setEditorOpen(false); clearErr("doc"); if (!nameTouched) setName(docSummary(d)); }}
        />
      )}
      <SignagePreview open={lb !== null} initial={lb ?? "land"} files={previewFiles} title={name || "สื่อใหม่"} imageSec={dur === "hold" ? null : Number(dur)} onClose={() => setLb(null)} />
      {confirmDialog}
    </>
  );
}
