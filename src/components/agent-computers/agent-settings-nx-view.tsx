"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  addBlacklistEntry, addEdrProductName, removeBlacklistEntry, removeEdrProductName, rotateAgentSecretNow,
  saveAgentHealthThresholds, toggleBlacklistEntry, toggleEdrProductName,
} from "@/lib/actions/agent-computers";
import { AGENT_HEALTH_LIMITS, type AgentHealthThresholds } from "@/lib/agent-computers/health-thresholds";
import "@/styles/nx-theme.css";
import "./nx-agent.css";

/**
 * แท็บ "ตั้งค่า" ของหมวด Agent ในธีม nx (docs/mockups/agent-tabs-nx-minimal.html)
 * 4 การ์ด: เกณฑ์สุขภาพเครื่อง · Secret กลาง · Blacklist ซอฟต์แวร์ · รายชื่อ EDR — action เดิมทุกตัว เปลี่ยนเฉพาะหน้าตา
 */
type Result = { ok: boolean; error?: string };
type Keyword = { id: number; keyword: string; category?: string | null; isActive: boolean };

function ThresholdCard({ thresholds }: { thresholds: AgentHealthThresholds }) {
  const [battery, setBattery] = useState(String(thresholds.batteryHealthMinPercent));
  const [ramGb, setRamGb] = useState(String(Math.round(thresholds.ramMinMb / 1024)));
  const [errors, setErrors] = useState<{ battery?: string; ram?: string }>({});
  const [pending, start] = useTransition();

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const pct = Number(battery), gb = Number(ramGb);
    const pl = AGENT_HEALTH_LIMITS.batteryHealthMinPercent, gl = AGENT_HEALTH_LIMITS.ramMinGb;
    const next: { battery?: string; ram?: string } = {};
    if (!Number.isInteger(pct) || pct < pl.min || pct > pl.max) next.battery = `กรอกเป็นจำนวนเต็ม ${pl.min}-${pl.max}`;
    if (!Number.isInteger(gb) || gb < gl.min || gb > gl.max) next.ram = `กรอกเป็นจำนวนเต็ม ${gl.min}-${gl.max} GB`;
    setErrors(next);
    if (next.battery) { document.getElementById("nxag-f-battery")?.focus(); return; }
    if (next.ram) { document.getElementById("nxag-f-ram")?.focus(); return; }
    start(async () => {
      const r = await saveAgentHealthThresholds({ batteryHealthMinPercent: pct, ramMinGb: gb });
      if (!r.ok) { toast.error(r.error ?? "บันทึกเกณฑ์ไม่สำเร็จ"); return; }
      toast.success("บันทึกเกณฑ์แล้ว — การ์ดบนหน้าภาพรวมนับใหม่ตามเกณฑ์นี้ทันที");
    });
  }

  return (
    <section className="nx-card">
      <div className="nxag-ch"><h2>เกณฑ์สุขภาพเครื่อง</h2><span>ใช้กับการ์ดในหน้าภาพรวมเท่านั้น ไม่กระทบใบงาน PM</span></div>
      <form onSubmit={onSubmit} noValidate style={{ display: "grid", gap: 14 }}>
        <div className="nxag-flds">
          <div className="nxag-fld">
            <label htmlFor="nxag-f-battery">สุขภาพแบตเตอรี่ต่ำกว่า (%)</label>
            <input id="nxag-f-battery" className="nxag-in sq" inputMode="numeric" value={battery} onChange={(e) => setBattery(e.target.value)} aria-invalid={!!errors.battery} aria-describedby="nxag-f-battery-h" />
            {errors.battery
              ? <small id="nxag-f-battery-h" className="nxag-err" role="alert">{errors.battery}</small>
              : <small id="nxag-f-battery-h">70% คือเส้นที่ผู้ผลิตส่วนใหญ่แนะนำให้เปลี่ยน</small>}
          </div>
          <div className="nxag-fld">
            <label htmlFor="nxag-f-ram">RAM น้อยกว่า (GB)</label>
            <input id="nxag-f-ram" className="nxag-in sq" inputMode="numeric" value={ramGb} onChange={(e) => setRamGb(e.target.value)} aria-invalid={!!errors.ram} aria-describedby="nxag-f-ram-h" />
            {errors.ram
              ? <small id="nxag-f-ram-h" className="nxag-err" role="alert">{errors.ram}</small>
              : <small id="nxag-f-ram-h">นับทุกเครื่อง ไม่แยกประเภท</small>}
          </div>
        </div>
        <div className="nxag-acts" style={{ justifyContent: "flex-end", margin: 0 }}>
          <button type="submit" className="nxag-btn pri" disabled={pending}>{pending ? "กำลังบันทึก…" : "บันทึกเกณฑ์"}</button>
        </div>
      </form>
    </section>
  );
}

function SecretCard({ createdAtLabel, nextRotationLabel }: { createdAtLabel: string; nextRotationLabel: string }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();

  function onConfirm() {
    start(async () => {
      const r = await rotateAgentSecretNow();
      if (!r.ok) { toast.error(r.error ?? "หมุน secret ไม่สำเร็จ"); return; }
      toast.success("หมุน secret กลางแล้ว — ดาวน์โหลดไฟล์ติดตั้งใหม่ถ้าจะแจกให้เครื่องอื่นต่อ");
      setOpen(false);
    });
  }

  return (
    <section className="nx-card">
      <div className="nxag-ch"><h2>Secret กลางของ Agent</h2><span>หมุนอัตโนมัติทุก 7 วัน</span></div>
      <p className="d">ใช้ยืนยันตัวตนตอนเครื่องติดต่อครั้งแรกหรือถูกรีเซ็ต token เท่านั้น เครื่องที่ติดตั้งแล้วไม่กระทบเมื่อหมุน</p>
      <div className="nxag-kv">
        <div><small>สร้างเมื่อ</small><b>{createdAtLabel}</b></div>
        <div><small>หมุนรอบถัดไป</small><b>{nextRotationLabel}</b></div>
      </div>
      <div className="nxag-acts" style={{ margin: 0 }}>
        <button type="button" className="nxag-btn" onClick={() => setOpen(true)}>หมุนตอนนี้ (เมื่อสงสัยว่า secret หลุด)</button>
      </div>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="หมุน secret กลางทันที?"
        description={
          <>
            <p>ใช้เมื่อสงสัยว่า secret หลุด (เช่น เผลอแชร์ไฟล์ติดตั้งออกไปนอกองค์กร) ไฟล์ติดตั้งที่ดาวน์โหลดไว้ก่อนหน้านี้จะใช้ลงเครื่องใหม่ไม่ได้อีก</p>
            <p className="mt-2 text-xs">เครื่องที่ติดตั้งสำเร็จแล้วไม่กระทบ — กระทบเฉพาะไฟล์ติดตั้งเก่าที่ยังไม่ได้ใช้</p>
          </>
        }
        confirmLabel="หมุนเลย"
        pending={pending}
        onConfirm={onConfirm}
      />
    </section>
  );
}

function KeywordCard({
  title, note, items, withCategory, addLabel, keywordLabel, keywordPlaceholder, onAdd, onToggle, onRemove,
}: {
  title: string; note: string; items: Keyword[]; withCategory?: boolean; addLabel: string; keywordLabel: string; keywordPlaceholder: string;
  onAdd: (keyword: string, category: string) => Promise<Result>;
  onToggle: (id: number, isActive: boolean) => Promise<Result>;
  onRemove: (id: number) => Promise<Result>;
}) {
  const [keyword, setKeyword] = useState("");
  const [category, setCategory] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const fid = `nxag-kw-${withCategory ? "bl" : "edr"}`;

  function add(e: React.FormEvent) {
    e.preventDefault();
    if (!keyword.trim()) { setError(`กรอก${keywordLabel}ก่อน`); document.getElementById(fid)?.focus(); return; }
    start(async () => {
      const r = await onAdd(keyword, category);
      if (!r.ok) { setError(r.error ?? "เพิ่มไม่สำเร็จ"); return; }
      setError(null); setKeyword(""); setCategory("");
    });
  }
  const run = (fn: () => Promise<Result>, fail: string) => start(async () => { const r = await fn(); if (!r.ok) toast.error(r.error ?? fail); });

  return (
    <section className="nx-card">
      <div className="nxag-ch"><h2>{title}</h2><span>{items.length} คำ · {note}</span></div>
      <form className="nxag-add" onSubmit={add} noValidate>
        <div className="nxag-fld">
          <label htmlFor={fid}>{keywordLabel}</label>
          <input id={fid} className="nxag-in sq" value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder={keywordPlaceholder} aria-invalid={!!error} aria-describedby={error ? `${fid}-e` : undefined} />
        </div>
        {withCategory && (
          <div className="nxag-fld">
            <label htmlFor={`${fid}-c`}>หมวด (ไม่บังคับ)</label>
            <input id={`${fid}-c`} className="nxag-in sq" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="crack/kms/torrent" />
          </div>
        )}
        <button type="submit" className="nxag-btn" disabled={pending}>{addLabel}</button>
      </form>
      {error && <p id={`${fid}-e`} className="nxag-err" role="alert">{error}</p>}
      <div>
        {items.map((b) => (
          <div key={b.id} className="nxag-kw">
            <span><b>{b.keyword}</b>{b.category && <small>{b.category}</small>}</span>
            <button
              type="button" className="nxag-sw" role="switch" aria-checked={b.isActive} aria-label={`ใช้คำ ${b.keyword}`} disabled={pending}
              onClick={() => run(() => onToggle(b.id, !b.isActive), "เปลี่ยนสถานะไม่สำเร็จ")}
            >
              <i />{b.isActive ? "ใช้อยู่" : "ปิดไว้"}
            </button>
            <button type="button" className="nxag-del" aria-label={`ลบ ${b.keyword}`} disabled={pending} onClick={() => run(() => onRemove(b.id), "ลบไม่สำเร็จ")}>
              <Trash2 aria-hidden="true" />
            </button>
          </div>
        ))}
        {items.length === 0 && <p className="nxag-none" style={{ paddingInline: 0 }}>ยังไม่มีรายการ</p>}
      </div>
    </section>
  );
}

export function AgentSettingsNxView({
  thresholds, blacklist, edrNames, secretCreatedAtLabel, secretNextRotationLabel,
}: {
  thresholds: AgentHealthThresholds;
  blacklist: Keyword[];
  edrNames: Keyword[];
  /** จัดรูปฝั่ง server ตามเวลาไทยแล้ว */
  secretCreatedAtLabel: string;
  secretNextRotationLabel: string;
}) {
  return (
    <div className="nxag">
      <div className="nxag-wrap nx-enter">
        <div className="nxag-set">
          <ThresholdCard thresholds={thresholds} />
          <SecretCard createdAtLabel={secretCreatedAtLabel} nextRotationLabel={secretNextRotationLabel} />
          <KeywordCard
            title="Blacklist ซอฟต์แวร์" note="พบคำเหล่านี้ในชื่อโปรแกรม = ต้องสงสัย" items={blacklist} withCategory
            addLabel="เพิ่มคำ" keywordLabel="คำค้น" keywordPlaceholder="เช่น kmspico"
            onAdd={(k, c) => addBlacklistEntry(k, c)} onToggle={toggleBlacklistEntry} onRemove={removeBlacklistEntry}
          />
          <KeywordCard
            title="รายชื่อ EDR" note="พบคำเหล่านี้ = เครื่องมี EDR" items={edrNames}
            addLabel="เพิ่มชื่อ" keywordLabel="ชื่อ EDR" keywordPlaceholder="เช่น Sangfor"
            onAdd={(k) => addEdrProductName(k)} onToggle={toggleEdrProductName} onRemove={removeEdrProductName}
          />
        </div>
      </div>
    </div>
  );
}
