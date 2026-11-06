"use client";

import { DateTimePicker } from "@/components/ui/time-picker";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { focusFirstError } from "@/lib/focus-first-error";
import { NX_DLG } from "@/styles/nx-fonts";
import type { SignageBroadcastRow, SignagePageData } from "@/lib/signage/signage-load";
import { type BroadcastWhen, broadcastTargetsScreen, validateBroadcastInput } from "@/lib/signage/broadcast.pure";
import { type SlideDoc, docSummary } from "@/lib/signage/slide-doc.pure";
import { templateDoc } from "@/lib/signage/slide-templates.pure";
import type { AssetResolver } from "@/lib/signage/slide-render.pure";
import { slideFontClass } from "@/lib/signage/slide-fonts";
import { shortBranch } from "@/lib/signage/signage-view.pure";
import { isPortrait } from "@/lib/signage/signage.pure";
import { createBroadcast, updateBroadcast } from "@/lib/actions/signage";
import { SlideThumb } from "./slide-canvas";
import { SlideEditor } from "./slide-editor";

// หน้าต่าง "ประกาศด่วน" — แบบที่ผู้ใช้อนุมัติ docs/mockups/signage-broadcast.src.html (ส่วนที่ 4)
// เนื้อหา: สไลด์ข้อความ (ตัวแก้ไขเดียวกับสื่อข้อความ ค่าเริ่มต้นแบบ "ประกาศด่วน") หรือสื่อที่มีอยู่
// เวลา: เริ่มทันที (30 นาที / 2 ชม. / ถึงสิ้นเวลาทำการ / จนกว่าจะกดปิด) หรือตั้งวันเวลาเอง (ล่วงหน้าได้ เว้นสิ้นสุด = จนกดปิด)

export type BroadcastOpen = { mode: "new" } | { mode: "edit"; row: SignageBroadcastRow };
type Mode = "all" | "sites" | "screens";
const NOW_CHOICES: [BroadcastWhen, string][] = [["now30", "30 นาที"], ["now120", "2 ชั่วโมง"], ["eod", "ถึงสิ้นเวลาทำการ"], ["manual", "จนกว่าจะกดปิด"]];

/** ISO → ค่าของ <input type="datetime-local"> ตามเวลาไทย */
function toLocal(iso: string | null): string {
  if (!iso) return "";
  return new Date(Date.parse(iso) + 7 * 3600_000).toISOString().slice(0, 16);
}
/** ค่าของ datetime-local (เวลาไทย) → ISO */
function fromLocal(v: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null;
  return new Date(Date.parse(`${v}:00+07:00`)).toISOString();
}

export function SignageBroadcastDialog({ open, data, onClose, onDone }: { open: BroadcastOpen | null; data: SignagePageData; onClose: () => void; onDone: () => void }) {
  const editing = open?.mode === "edit" ? open.row : null;
  const [content, setContent] = useState<"doc" | "media">("doc");
  const [doc, setDoc] = useState<SlideDoc>(() => templateDoc("urgent"));
  const [docUrls, setDocUrls] = useState<Record<string, string>>({});
  const [mediaId, setMediaId] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [titleTouched, setTitleTouched] = useState(false);
  const [mode, setMode] = useState<Mode>("all");
  const [siteIds, setSiteIds] = useState<number[]>([]);
  const [screenIds, setScreenIds] = useState<number[]>([]);
  const [whenKind, setWhenKind] = useState<"now" | "set">("now");
  const [nowChoice, setNowChoice] = useState<BroadcastWhen>("manual");
  const [startLocal, setStartLocal] = useState("");
  const [endLocal, setEndLocal] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const summaryRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const nowRef = useRef(data.nowISO);
  useEffect(() => { nowRef.current = data.nowISO; });

  // รีเซ็ตเมื่อเปิดเท่านั้น (หน้ารีเฟรชเองจากเรียลไทม์ระหว่างกรอกต้องไม่ล้างฟอร์ม)
  useEffect(() => {
    if (!open) return;
    setErrors({}); setDirty(false); setBusy(false); setEditorOpen(false);
    if (open.mode === "edit") {
      const r = open.row;
      setContent(r.mediaId ? "media" : "doc");
      setDoc(r.doc ?? templateDoc("urgent")); setDocUrls(r.docUrls); setMediaId(r.mediaId);
      setTitle(r.title); setTitleTouched(true);
      setMode(r.targetMode); setSiteIds(r.siteIds); setScreenIds(r.screenIds);
      setWhenKind("set"); setNowChoice("manual"); setStartLocal(toLocal(r.startsAt)); setEndLocal(toLocal(r.endsAt));
    } else {
      const d = templateDoc("urgent");
      setContent("doc"); setDoc(d); setDocUrls({}); setMediaId(null);
      setTitle(docSummary(d)); setTitleTouched(false);
      setMode("all"); setSiteIds([]); setScreenIds([]);
      setWhenKind("now"); setNowChoice("manual");
      const start = toLocal(nowRef.current);
      setStartLocal(start); setEndLocal("");
    }
  }, [open]);

  const guardClose = useUnsavedChangesGuard(!!open && dirty, confirm);
  const touch = () => setDirty(true);
  const clearErr = (...k: string[]) => setErrors((e) => { if (!k.some((x) => e[x])) return e; const n = { ...e }; k.forEach((x) => delete n[x]); return n; });
  const toggle = (arr: number[], id: number) => (arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);
  const resolve: AssetResolver = (s) => ("builtin" in s ? "/semed-logo.png" : docUrls[s.path] ?? null);

  const liveMedia = data.media.filter((m) => m.startsOn <= data.todayISO && (m.endsOn === null || m.endsOn >= data.todayISO));
  const picked = data.media.find((m) => m.id === mediaId) ?? null;
  const target = { targetMode: mode, siteIds, screenIds };
  const nScreens = data.screens.filter((s) => broadcastTargetsScreen(target, s)).length;
  const input = () => ({
    title, targetMode: mode, siteIds: mode === "sites" ? siteIds : [], screenIds: mode === "screens" ? screenIds : [],
    doc: content === "doc" ? doc : null, mediaId: content === "media" ? mediaId : null,
    when: whenKind === "set" ? ("custom" as const) : nowChoice,
    startsAt: whenKind === "set" ? fromLocal(startLocal) : null, endsAt: whenKind === "set" ? fromLocal(endLocal) : null,
  });
  const future = whenKind === "set" && (fromLocal(startLocal) ?? "") > new Date().toISOString();
  const goLabel = editing ? "บันทึกประกาศ" : future ? `ตั้งเวลาประกาศบน ${nScreens} จอ` : `ประกาศบน ${nScreens} จอทันที`;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const i = input();
    const fe = validateBroadcastInput(i, Date.now());
    if (content === "media" && mediaId === null) fe.content = "เลือกสื่อที่จะประกาศ";
    if (whenKind === "set" && startLocal && !i.startsAt) fe.startsAt = "วันเวลาเริ่มไม่ถูกต้อง";
    setErrors(fe);
    if (Object.keys(fe).length) { focusFirstError(fe, { summaryRef }); return; }
    setBusy(true);
    const r = editing ? await updateBroadcast(editing.id, i) : await createBroadcast(i);
    setBusy(false);
    if (!r.ok) {
      const se = { ...(r.fieldErrors ?? {}) };
      if (!Object.keys(se).length) se.form = r.error ?? "บันทึกไม่สำเร็จ";
      setErrors(se);
      focusFirstError(se, { summaryRef });
      return;
    }
    toast.success(editing ? "บันทึกประกาศแล้ว" : future ? "ตั้งเวลาประกาศด่วนแล้ว — จอเปลี่ยนเองเมื่อถึงเวลา" : "ประกาศด่วนแล้ว — จอเปลี่ยนในไม่กี่วินาที");
    setDirty(false);
    onDone();
  }

  const seg = (label: string, opts: [string, string][], cur: string, set: (v: string) => void) => (
    <div className="nx-seg" role="group" aria-label={label}>
      {opts.map(([v, l]) => <button key={v} type="button" aria-pressed={cur === v} onClick={() => { touch(); set(v); }}>{l}</button>)}
    </div>
  );

  return (
    <>
      <Dialog open={!!open && !editorOpen} onOpenChange={(v) => { if (!busy) void guardClose(v, (x) => { if (!x) onClose(); }); }}>
        <DialogContent className={`${NX_DLG} nxsn-dc wide`}>
          <DialogHeader><DialogTitle>{editing ? `แก้ประกาศด่วน · ${editing.title}` : "ประกาศด่วน"}</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="nxsn-dl" noValidate>
            <FormErrorSummary ref={summaryRef} errors={errors} />
            {errors.form && <p role="alert" className="nxsn-bad">{errors.form}</p>}
            <div className="nxsn-dcols">
              <div className="nxsn-dform">
                <Field id="f-content" label="เนื้อหา" group error={errors.content}>
                  {seg("เนื้อหา", [["doc", "พิมพ์ข้อความ"], ["media", "ใช้สื่อที่มีอยู่"]], content, (v) => { setContent(v as "doc" | "media"); clearErr("content"); })}
                  {content === "doc" ? (
                    <button type="button" className="nxsn-pick" style={{ justifySelf: "start" }} onClick={() => setEditorOpen(true)}>✎ แต่งข้อความประกาศเต็มจอ — ข้อความ ฟอนต์ สี โลโก้</button>
                  ) : (
                    <div className="nxsn-tgt">
                      {liveMedia.length === 0 && <span className="nxsn-hint">ยังไม่มีสื่อที่ออกอากาศอยู่</span>}
                      {liveMedia.map((m) => (
                        <button key={m.id} type="button" className="nxsn-pick" aria-pressed={mediaId === m.id}
                          onClick={() => { touch(); setMediaId(m.id); clearErr("content"); if (!titleTouched) setTitle(m.name); }}>{m.name}</button>
                      ))}
                    </div>
                  )}
                </Field>
                <Field id="f-title" label={<>หัวข้อ (เห็นในหลังบ้านเท่านั้น) {!titleTouched && title ? <em className="nxsn-auto">ตั้งจากเนื้อหา — แก้ได้</em> : null}</>} error={errors.title}>
                  <Input value={title} maxLength={120} onChange={(e) => { touch(); setTitle(e.target.value); setTitleTouched(true); clearErr("title"); }} placeholder="เช่น ไฟฟ้าดับ อาคาร 115" />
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
                    <div className="nxsn-tgt">
                      {data.screens.length === 0 && <span className="nxsn-hint">ยังไม่มีจอ</span>}
                      {data.screens.map((s) => (
                        <button key={s.id} type="button" className="nxsn-pick" aria-pressed={screenIds.includes(s.id)}
                          onClick={() => { touch(); setScreenIds((a) => toggle(a, s.id)); clearErr("targets"); }}>{s.name}<em>{shortBranch(s.siteName)}</em></button>
                      ))}
                    </div>
                  )}
                </Field>
                <Field id="f-when" label="เวลา" group error={errors.when}>
                  {seg("เวลา", [["now", "เริ่มทันที"], ["set", "ตั้งวันเวลา"]], whenKind, (v) => { setWhenKind(v as "now" | "set"); clearErr("when", "startsAt", "endsAt"); })}
                  {whenKind === "now" ? (
                    <div className="nxsn-tgt">
                      {NOW_CHOICES.map(([v, l]) => (
                        <button key={v} type="button" className="nxsn-pick" aria-pressed={nowChoice === v} onClick={() => { touch(); setNowChoice(v); }}>{l}</button>
                      ))}
                    </div>
                  ) : (
                    <div className="nxsn-dt">
                      <Field id="f-startsAt" label="เริ่ม" error={errors.startsAt}>
                        <DateTimePicker value={startLocal} onChange={(nv: string) => { touch(); setStartLocal(nv); clearErr("startsAt", "endsAt"); }} quick="future" />
                      </Field>
                      <Field id="f-endsAt" label="สิ้นสุด (เว้นว่าง = จนกว่าจะกดปิด)" error={errors.endsAt}>
                        <DateTimePicker value={endLocal} onChange={(nv: string) => { touch(); setEndLocal(nv); clearErr("endsAt"); }} quick="future" />
                      </Field>
                    </div>
                  )}
                </Field>
              </div>
              <aside className="nxsn-prev" aria-label="ผลก่อนกด">
                <span className="nxsn-pk">ผลก่อนกด</span>
                <div className={`nxsn-pv ${slideFontClass}`}>
                  {content === "doc" ? (
                    <>
                      <figure><SlideThumb doc={doc} ori="land" width={128} resolve={resolve} />จอแนวนอน</figure>
                      <figure><SlideThumb doc={doc} ori="port" width={40} resolve={resolve} />จอแนวตั้ง</figure>
                    </>
                  ) : (
                    <figure><i className="web" style={{ width: 128, height: 72 }} />{picked ? picked.name : "ยังไม่ได้เลือกสื่อ"}</figure>
                  )}
                </div>
                <ul className="nxsn-res">
                  <li><span><b>ทับทุกอย่างบน {nScreens} จอ</b> รวมโหมดแขกที่เปิดอยู่</span></li>
                  {content === "media" && picked?.kind === "file" && (!picked.landPath || !picked.portPath) && (
                    <li className="warn">สื่อนี้มีไฟล์แนว{picked.landPath ? "นอน" : "ตั้ง"}อย่างเดียว — จอแนว{picked.landPath ? "ตั้ง" : "นอน"}ในปลายทางจะไม่ขึ้นประกาศ</li>
                  )}
                  <li>ปิดประกาศแล้วจอกลับไปทำตามเดิมเอง</li>
                  <li>ขึ้นแม้นอกเวลาเปิดจอ ถ้าทีวียังเปิดอยู่</li>
                </ul>
              </aside>
            </div>
            <div className="nxsn-dfoot">
              <button type="button" className="nx-chip" onClick={() => void guardClose(false, () => onClose())}>ยกเลิก</button>
              <button type="submit" className="nxsn-go crit" disabled={busy}>{busy ? "กำลังบันทึก…" : goLabel}</button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      {editorOpen && (
        <SlideEditor
          title={title || "ประกาศด่วน"} initial={doc} initialUrls={docUrls}
          screens={data.screens.filter((s) => broadcastTargetsScreen(target, s)).map((s) => ({ name: s.name, portrait: isPortrait(s.orientation) }))}
          onCancel={() => setEditorOpen(false)}
          onDone={(d, u) => { touch(); setDoc(d); setDocUrls(u); setEditorOpen(false); clearErr("content"); if (!titleTouched) setTitle(docSummary(d)); }}
        />
      )}
      {confirmDialog}
    </>
  );
}
