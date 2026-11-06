"use client";

import { Select } from "@/components/ui/select";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronDown, ChevronUp, ExternalLink, Plus, Trash2 } from "lucide-react";
import { useConfirm } from "@/components/ui/use-confirm";
import { usePageExitGuard } from "@/hooks/use-page-exit-guard";
import { DataPage } from "@/components/settings/nx-data-parts";
import { SaveBar } from "@/components/settings/nx-config-parts";
import "@/components/settings/nx-settings-channels.css";
import { saveDesignDefaultAssignee, saveDesignWorkTypes } from "@/lib/actions/design-work-types";

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/**
 * ตั้งค่างานกราฟิก (แบบ A): ตัวเลือก "ลักษณะงาน" + ผู้รับเรื่องเริ่มต้น ด้านซ้าย · ตัวอย่างช่องเลือกที่ผู้ขอเห็นด้านขวา
 * ทั้งสองส่วนค้างไว้ในหน้าจนกดบันทึกที่แถบล่างครั้งเดียว — เรียก action เฉพาะส่วนที่แก้ (ทั้งรายการเก็บเป็นค่าเดียวใน AppSetting)
 * ผู้รับเรื่องเลือกจากบัญชีที่ทำงานกราฟิกได้เท่านั้น (เหตุผลใน src/lib/design/default-assignee.ts)
 */
export function DesignSettingsView({ workTypes, candidates, assignee }: {
  workTypes: string[]; candidates: { email: string; fullName: string }[]; assignee: string | null;
}) {
  const router = useRouter();
  const { confirm, dialog } = useConfirm();
  const [saving, start] = useTransition();
  const [savedItems, setSavedItems] = useState(workTypes);
  const [items, setItems] = useState(workTypes);
  const [savedEmail, setSavedEmail] = useState(assignee ?? "");
  const [email, setEmail] = useState(assignee ?? "");
  const [draft, setDraft] = useState("");
  const [draftError, setDraftError] = useState("");
  const [error, setError] = useState("");

  const itemsDirty = !sameList(items, savedItems);
  const emailDirty = email !== savedEmail;
  const dirtyCount = (itemsDirty ? 1 : 0) + (emailDirty ? 1 : 0);
  const exitDialog = usePageExitGuard(dirtyCount > 0);
  // คนที่ตั้งไว้ถูกปิดบัญชีหรือถอดสิทธิ์ทีหลัง — งานใหม่จะไม่ถูกมอบหมายให้ใครจนกว่าจะเลือกคนใหม่
  const savedIsGone = savedEmail !== "" && !candidates.some((c) => c.email.toLowerCase() === savedEmail.toLowerCase());
  const who = candidates.find((c) => c.email === email);

  const update = (next: string[]) => { setItems(next); setError(""); };
  function add() {
    const t = draft.trim();
    if (!t) { setDraftError("พิมพ์ชื่อตัวเลือกก่อนเพิ่ม"); return; }
    if (items.some((x) => x.trim() === t)) { setDraftError(`มี “${t}” อยู่แล้ว`); return; }
    setDraftError("");
    update([...items, t]);
    setDraft("");
  }
  function move(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    update(next);
  }
  async function remove(i: number) {
    const ok = await confirm({
      title: `ลบ “${items[i]}” ออกจากตัวเลือก?`,
      description: "คำร้องเก่าที่เคยเลือกค่านี้ยังเก็บข้อความเดิมไว้ครบ จะหายเฉพาะจากตัวเลือกของใบใหม่ มีผลเมื่อกดบันทึก",
      confirmLabel: "ลบตัวเลือก", tone: "destructive",
    });
    if (ok) update(items.filter((_, idx) => idx !== i));
  }
  function save() {
    if (itemsDirty && items.some((x) => !x.trim())) { setError("มีตัวเลือกที่ยังไม่ตั้งชื่อ ตั้งชื่อหรือลบออกก่อนบันทึก"); return; }
    setError("");
    start(async () => {
      if (itemsDirty) {
        const r = await saveDesignWorkTypes(items);
        if (!r.ok) { setError(r.error ?? "บันทึกตัวเลือกไม่สำเร็จ"); return; }
        const clean = [...new Set(items.map((x) => x.trim()).filter(Boolean))];
        setItems(clean); setSavedItems(clean);
      }
      if (emailDirty) {
        const r = await saveDesignDefaultAssignee(email || null);
        if (!r.ok) { setError(r.error ?? "บันทึกผู้รับเรื่องไม่สำเร็จ"); router.refresh(); return; }
        setSavedEmail(email);
      }
      toast.success("บันทึกแล้ว ฟอร์มขอผลิตงานกราฟิกใช้ค่าชุดใหม่ทันที");
      router.refresh();
    });
  }

  return (
    <DataPage className="nxcfg nxfc" title="งานกราฟิก" sub="ตัวเลือกในช่อง “ลักษณะงาน” ของฟอร์มขอผลิตงานกราฟิก และผู้รับเรื่องเริ่มต้น"
      actions={<a className="nxr-btn" href="/design-request" target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" />เปิดฟอร์ม</a>}>
      <div className="nxfc-split">
        <div className="nxfc-col">
          <div className="nxdm-sec">
            <h2><span>ตัวเลือกลักษณะงาน · {items.length} ตัวเลือก</span></h2>
            <section className="nx-card nx-still nxdm-card">
              {items.map((item, i) => (
                <div key={i} className="nxfc-fld">
                  <i>{i + 1}</i>
                  <input className="nxdm-in" value={item} maxLength={60} aria-label={`ชื่อตัวเลือกลำดับที่ ${i + 1}`} onChange={(e) => update(items.map((x, j) => (j === i ? e.target.value : x)))} />
                  <div className="nxfc-acts">
                    <button type="button" className="nxr-btn ico" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`เลื่อน ${item} ขึ้น`}><ChevronUp aria-hidden="true" /></button>
                    <button type="button" className="nxr-btn ico" disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label={`เลื่อน ${item} ลง`}><ChevronDown aria-hidden="true" /></button>
                    <button type="button" className="nxr-btn ico dng" onClick={() => remove(i)} aria-label={`ลบตัวเลือก ${item}`}><Trash2 aria-hidden="true" /></button>
                  </div>
                </div>
              ))}
              <div className="nxcfg-add" style={{ paddingTop: 12, borderTop: items.length ? "1px solid var(--nx-line)" : undefined }}>
                <label className="nxdm-fld">
                  เพิ่มตัวเลือกใหม่
                  <input className="nxdm-in" value={draft} maxLength={60} placeholder="เช่น สติกเกอร์"
                    onChange={(e) => { setDraft(e.target.value); if (draftError) setDraftError(""); }}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
                  {draftError && <span className="nxdm-err" role="alert">{draftError}</span>}
                </label>
                <button type="button" className="nxr-btn" style={{ alignSelf: draftError ? "center" : "end" }} onClick={add}><Plus aria-hidden="true" />เพิ่ม</button>
              </div>
            </section>
            <p className="nxdm-note">คำร้องเก่าเก็บลักษณะงานเป็นข้อความติดใบไว้แล้ว ลบหรือแก้ตัวเลือกที่นี่ไม่ย้อนไปแก้ใบเก่า และไม่กระทบ KPI ของฝ่ายกราฟิก</p>
          </div>

          <div className="nxdm-sec">
            <h2><span>ผู้รับเรื่องเริ่มต้น</span></h2>
            {savedIsGone && !emailDirty && (
              <div className="nxdm-box bad"><b>บัญชีที่ตั้งไว้ใช้ไม่ได้แล้ว</b><span>บัญชีนี้ถูกปิดใช้งานหรือไม่มีสิทธิ์งานกราฟิกแล้ว งานใหม่จึงยังไม่ถูกมอบหมายให้ใคร เลือกคนใหม่แล้วกดบันทึก</span></div>
            )}
            <section className="nx-card nx-still nxdm-card">
              <div className="nxcfg-row">
                <div className="nxcfg-lab">
                  <b>งานใบใหม่มอบหมายให้</b>
                  <small>
                    {who
                      ? `งานที่แจ้งเข้ามาทางฟอร์มถูกมอบหมายให้ ${who.fullName} ทันที และได้รับแจ้งเตือนงานใหม่ ผู้รับเรื่องยังต้องกด “รับงาน” เพื่อยืนยันวันส่ง`
                      : "งานใบใหม่เข้ากองกลาง ไม่มีใครได้รับมอบหมายจนกว่าจะมีคนกดรับเอง"}
                  </small>
                </div>
                <div className="nxcfg-ctl">
                  <Select className="nxdm-in" style={{ width: "auto", maxWidth: "100%" }} aria-label="ผู้รับเรื่องเริ่มต้น" value={email} onChange={(e) => { setEmail(e.target.value); setError(""); }}>
                    <option value="">ไม่มอบหมายอัตโนมัติ</option>
                    {savedIsGone && <option value={savedEmail}>{savedEmail} (ใช้ไม่ได้แล้ว)</option>}
                    {candidates.map((c) => <option key={c.email} value={c.email}>{c.fullName}</option>)}
                  </Select>
                </div>
              </div>
            </section>
            <p className="nxdm-note">มีผลกับงานใบใหม่เท่านั้น · เลือกได้เฉพาะบัญชีที่มีสิทธิ์จัดการงานกราฟิก</p>
          </div>
        </div>

        <section className="nx-card nx-still nxfc-prev" aria-label="ตัวอย่างที่ผู้ขอเห็นในฟอร์ม">
          <h2><span>ที่ผู้ขอเห็นในฟอร์ม</span></h2>
          <div className="nxfc-paper">
            <div className="nxfc-q"><b>ลักษณะงาน <span className="nxfc-req">*</span></b><div className="nxfc-fake"><span>เลือกลักษณะงาน</span><ChevronDown aria-hidden="true" /></div></div>
            <div className="nxfc-opts radio">{items.map((w, i) => <span key={i}><i />{w.trim() || "(ยังไม่ตั้งชื่อ)"}</span>)}</div>
          </div>
          <p className="nxdm-note">ผู้ขอเลือกได้ 1 ค่าต่อคำร้อง เรียงตามลำดับด้านซ้าย</p>
        </section>
      </div>

      {error && <div className="nxdm-box bad" role="alert"><b>บันทึกไม่สำเร็จ</b><span>{error}</span></div>}
      <SaveBar dirtyCount={dirtyCount} saving={saving} onSave={save} onUndo={() => { setItems(savedItems); setEmail(savedEmail); setError(""); }} />
      {dialog}
      {exitDialog}
    </DataPage>
  );
}
