"use client";

import { Select } from "@/components/ui/select";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Check, ChevronRight, Copy, KeyRound, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Dialog, DialogContent, DialogHeader, DialogFooter, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { createExternalApiKey, revokeExternalApiKey } from "@/lib/actions/external-api-keys";
import type { ExternalApiScope } from "@/lib/external-api-auth";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import { DataPage, Tag } from "./nx-data-parts";
import { NX_DLG } from "@/styles/nx-fonts";

export type KeyRow = {
  id: number; name: string; keyPrefix: string; scopes: string[]; isActive: boolean;
  createdByEmail: string | null; createdAt: Date; lastUsedAt: Date | null; revokedAt: Date | null;
};
export type UsageDay = { day: string; keyId: number | null; ok: number; error: number };
export type UsageCall = { id: number; keyId: number | null; method: string; path: string; status: number; durationMs: number; ip: string | null; createdAt: Date };

const SCOPE_LABEL: Record<ExternalApiScope, string> = { employees: "รายชื่อพนักงาน", departments: "รายชื่อแผนก", sites: "รายชื่อสาขา" };
const SCOPES: ExternalApiScope[] = ["employees", "departments", "sites"];
const scopeName = (s: string) => SCOPE_LABEL[s as ExternalApiScope] ?? s;

/** ปลายทางที่ระบบภายนอกเรียกได้ — ทุกตัวเป็น GET อ่านอย่างเดียว */
const ENDPOINTS: { path: string; scope: ExternalApiScope; desc: string }[] = [
  { path: "/api/external/v1/employees", scope: "employees", desc: "รหัส ชื่อ อีเมล เบอร์ ตำแหน่ง แผนก สถานะ ของพนักงานที่ไม่ถูกลบ (ไม่มีข้อมูลอ่อนไหว) · เพิ่ม ?active=true เพื่อเอาเฉพาะคนที่ยังทำงาน" },
  { path: "/api/external/v1/departments", scope: "departments", desc: "รายชื่อแผนกทั้งหมด พร้อมรหัสแผนก" },
  { path: "/api/external/v1/sites", scope: "sites", desc: "รายชื่อสาขาจริงเท่านั้น ไม่รวมอาคารภายในสาขา HOSPITAL" },
];
const STATUS_TEXT: Record<number, string> = { 200: "สำเร็จ", 401: "ไม่ผ่านยืนยันตัวตน", 403: "ไม่มีสิทธิ์", 429: "เรียกถี่เกิน", 500: "ระบบผิดพลาด" };

/** 14 วันล่าสุดตามปฏิทินไทย (เก่า → ใหม่) จาก "วันนี้" ที่ server ส่งมา */
function last14(todayIso: string): string[] {
  const base = new Date(`${todayIso}T00:00:00Z`).getTime();
  return Array.from({ length: 14 }, (_, i) => new Date(base - (13 - i) * 86400000).toISOString().slice(0, 10));
}
const shortDay = (iso: string) => `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}`;

function copyText(text: string) {
  navigator.clipboard.writeText(text).then(
    () => toast.success("คัดลอกแล้ว"),
    // ไม่ใช่ข้อผิดพลาดของการกรอก — เบราว์เซอร์ไม่ให้เขียนคลิปบอร์ด บอกทางทำต่อแบบข้อความธรรมดา
    () => toast.message("เบราว์เซอร์ไม่ให้คัดลอกอัตโนมัติ เลือกข้อความแล้วคัดลอกเอง"),
  );
}

/**
 * API Key สำหรับระบบภายนอก — ผู้ใช้เลือก 2569-10-11:
 *   ยังไม่มี key  → แบบ A: รายการ (ว่าง) + ฟอร์มออก key ในหน้า + วิธีเรียกกางไว้
 *   มี key แล้ว   → แบบ B: key ละใบมีกราฟ 14 วันของตัวเอง · ออก key ใหม่ในหน้าต่าง · วิธีเรียกเห็นตลอด · การเรียกล่าสุด
 */
export function ExternalApiKeysView({ initialKeys, nameMap, days, calls, baseUrl, todayIso }: {
  initialKeys: KeyRow[]; nameMap: Record<string, string>; days: UsageDay[]; calls: UsageCall[]; baseUrl: string;
  /** วันนี้ตามเวลาไทย (yyyy-mm-dd) จาก server */
  todayIso: string;
}) {
  const [keys, setKeys] = useState(initialKeys);
  const [pending, start] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<ExternalApiScope[]>([]);
  const [errors, setErrors] = useState<{ name?: string; scopes?: string }>({});
  const [formOpen, setFormOpen] = useState(false);
  // key ที่เพิ่งออก — โชว์ครั้งเดียวแล้วทิ้ง
  const [reveal, setReveal] = useState<{ name: string; rawKey: string } | null>(null);
  const [filter, setFilter] = useState("all");

  const dayList = useMemo(() => last14(todayIso), [todayIso]);
  /** ผลรวมต่อวันของ key หนึ่ง (null = การเรียกที่ไม่ระบุ key) หรือ "all" = ทุกการเรียก */
  const seriesOf = (keyId: number | null | "all") => dayList.map((d) => {
    let ok = 0, error = 0;
    for (const r of days) if (r.day === d && (keyId === "all" || r.keyId === keyId)) { ok += r.ok; error += r.error; }
    return { day: d, ok, error };
  });
  const allSeries = seriesOf("all");
  const allTotal = allSeries.reduce((n, d) => n + d.ok + d.error, 0);
  const allErr = allSeries.reduce((n, d) => n + d.error, 0);
  const keyName = (id: number | null) => (id == null ? "ไม่ระบุ key" : keys.find((k) => k.id === id)?.name ?? `key #${id}`);
  const shownCalls = calls.filter((c) => filter === "all" || (filter === "none" ? c.keyId == null : c.keyId === Number(filter))).slice(0, 20);
  const activeCount = keys.filter((k) => k.isActive).length;

  function toggleScope(s: ExternalApiScope) {
    setScopes((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));
    setErrors((e) => ({ ...e, scopes: undefined }));
  }

  function issue() {
    // ปุ่มเปิดเสมอ (DESIGN.md §7) — บอกว่าขาดอะไรใต้ช่องแทนการปิดปุ่มเฉย ๆ
    const errs: typeof errors = {};
    if (!name.trim()) errs.name = "กรอกชื่อระบบหรือพาร์ทเนอร์ที่ถือ key นี้";
    if (scopes.length === 0) errs.scopes = "เลือกข้อมูลที่ดึงได้อย่างน้อย 1 อย่าง";
    setErrors(errs);
    if (errs.name || errs.scopes) {
      document.getElementById(errs.name ? "apikey-name" : "apikey-scope-0")?.focus();
      return;
    }
    const clean = name.trim();
    start(async () => {
      const r = await createExternalApiKey({ name: clean, scopes });
      if (!r.ok || !r.rawKey) { toast.error(r.error ?? "ออก key ไม่สำเร็จ"); return; }
      setKeys((prev) => [{
        id: r.id!, name: clean, keyPrefix: r.rawKey!.slice(0, 12), scopes, isActive: true,
        createdByEmail: null, createdAt: new Date(), lastUsedAt: null, revokedAt: null,
      }, ...prev]);
      setFormOpen(false);
      setReveal({ name: clean, rawKey: r.rawKey });
      setName(""); setScopes([]);
    });
  }

  async function revoke(row: KeyRow) {
    const ok = await confirm({
      title: `เพิกถอน key ของ “${row.name}”?`,
      description: "ระบบที่ถือ key นี้จะเรียกข้อมูลไม่ได้ทันที ย้อนกลับไม่ได้ ต้องออก key ใหม่แทน",
      confirmLabel: "เพิกถอน",
      tone: "destructive",
    });
    if (!ok) return;
    start(async () => {
      const r = await revokeExternalApiKey(row.id);
      if (r.ok) { toast.success("เพิกถอนแล้ว"); setKeys((prev) => prev.map((k) => (k.id === row.id ? { ...k, isActive: false, revokedAt: new Date() } : k))); }
      else toast.error(r.error ?? "เพิกถอนไม่สำเร็จ");
    });
  }

  const endpointRows = ENDPOINTS.map((e) => {
    const curl = `curl -H "Authorization: Bearer <KEY>" ${baseUrl}${e.path}`;
    return (
      <div key={e.path} className="nxdm-row">
        <div className="nxdm-main">
          <b className="mono">GET {e.path}</b>
          <small>ต้องมีสิทธิ์ “{SCOPE_LABEL[e.scope]}” · {e.desc}</small>
        </div>
        <div className="nxdm-acts">
          <button type="button" className="nxr-btn" onClick={() => copyText(curl)} aria-label={`คัดลอกคำสั่ง curl ของ ${e.path}`}><Copy aria-hidden="true" />คัดลอก curl</button>
        </div>
      </div>
    );
  });
  const howNote = (
    <p className="nxdm-note" style={{ padding: "14px 0 4px" }}>
      ส่ง <code>Authorization: Bearer &lt;KEY&gt;</code> ทุกครั้ง · key ต้องมีสิทธิ์ตรงกับปลายทางนั้น · ที่อยู่ฐาน <code>{baseUrl}</code>
    </p>
  );

  const bars = (series: { day: string; ok: number; error: number }[]) => {
    const mx = Math.max(1, ...series.map((d) => d.ok + d.error));
    return (
      <div className="nxdm-days" role="img" aria-label={`จำนวนการเรียกต่อวัน 14 วันล่าสุด รวม ${series.reduce((n, d) => n + d.ok + d.error, 0)} ครั้ง`}>
        {series.map((d) => (
          <div key={d.day} className="nxdm-day" title={`${shortDay(d.day)} · สำเร็จ ${d.ok} ผิดพลาด ${d.error}`}>
            <div>
              {d.error > 0 && <i className="err" style={{ height: `${(d.error / mx) * 100}%` }} />}
              {d.ok > 0 ? <i style={{ height: `${(d.ok / mx) * 100}%` }} /> : d.error === 0 ? <i className="zero" /> : null}
            </div>
            <span>{shortDay(d.day)}</span>
          </div>
        ))}
      </div>
    );
  };
  const legend = (
    <p className="nxdm-note" style={{ paddingBottom: 14 }}>
      <Tag tone="info">สำเร็จ</Tag> &nbsp; <Tag tone="bad">ผิดพลาด (401 ไม่ผ่านยืนยันตัวตน · 403 ไม่มีสิทธิ์ · 429 เรียกถี่เกิน)</Tag> · เก็บประวัติ 90 วัน
    </p>
  );

  const callRows = shownCalls.map((c) => (
    <div key={c.id} className="nxdm-row">
      <div className="nxdm-main">
        <b className="mono">{c.method} {c.path}</b>
        <small>{formatDateTime(c.createdAt)} · {keyName(c.keyId)} · {c.durationMs} ms{c.ip ? ` · ${c.ip}` : ""}</small>
      </div>
      <div className="nxdm-acts"><Tag tone={c.status < 400 ? "ok" : "bad"}>{c.status} {STATUS_TEXT[c.status] ?? ""}</Tag></div>
    </div>
  ));
  const callFilter = (
    <Select className="nxdm-in" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="กรองการเรียกตาม key" style={{ width: "auto", maxWidth: "100%" }}>
      <option value="all">ทุก key</option>
      {keys.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
      <option value="none">ไม่ระบุ key (401)</option>
    </Select>
  );

  const scopeButtons = (inDialog: boolean) => SCOPES.map((s, i) => {
    const on = scopes.includes(s);
    return inDialog ? (
      <button key={s} type="button" id={`apikey-scope-${i}`} aria-pressed={on} onClick={() => toggleScope(s)}
        className={cn("inline-flex min-h-11 items-center gap-1 rounded-lg border px-3 text-sm font-medium transition-all", on ? "neb-pill-active" : "neb-pill")}>
        {on && <Check className="h-3.5 w-3.5" aria-hidden="true" />}{SCOPE_LABEL[s]}
      </button>
    ) : (
      <button key={s} type="button" id={`apikey-scope-${i}`} className="nxdm-scope" aria-pressed={on} onClick={() => toggleScope(s)}>
        {on && <Check aria-hidden="true" />}{SCOPE_LABEL[s]}
      </button>
    );
  });

  const dialogs = (
    <>
      {/* หน้าต่างอยู่นอก .nasx — ใช้ชิ้นส่วนกลาง (สีมาจากกฎท้าย nx-theme.css) ไม่ใช้คลาส nxdm- */}
      <Dialog open={formOpen} onOpenChange={(v) => { if (!pending) setFormOpen(v); }}>
        <DialogContent className={NX_DLG}>
          <DialogHeader>
            <DialogTitle>ออก key ใหม่</DialogTitle>
            <DialogDescription>ตั้งชื่อระบบที่ถือ key และเลือกข้อมูลที่ให้ดึง key เต็มจะแสดงครั้งเดียวหลังออก</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <Field id="apikey-name" required error={errors.name} label="ระบบหรือพาร์ทเนอร์ที่ถือ key">
              <Input value={name} onChange={(e) => { setName(e.target.value); setErrors((er) => ({ ...er, name: undefined })); }} placeholder="เช่น ระบบ HIS โรงพยาบาล" />
            </Field>
            <Field id="apikey-scopes" group required error={errors.scopes} label="ข้อมูลที่ดึงได้">
              <div className="flex flex-wrap gap-2 pt-1">{scopeButtons(true)}</div>
            </Field>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setFormOpen(false)} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" loading={pending} onClick={issue}><KeyRound className="h-4 w-4" aria-hidden="true" /> ออก key</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={reveal != null} onOpenChange={(v) => { if (!v) setReveal(null); }}>
        <DialogContent className={NX_DLG}>
          <DialogHeader>
            <DialogTitle>key ของ “{reveal?.name}”</DialogTitle>
            <DialogDescription>คัดลอกเก็บตอนนี้ ปิดหน้าต่างแล้วดูค่าเต็มอีกไม่ได้ ถ้าทำหายต้องออก key ใหม่แทน</DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-2">
            <Input readOnly value={reveal?.rawKey ?? ""} aria-label="key ที่เพิ่งออก" className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
            <Button type="button" variant="outline" onClick={() => { if (reveal) copyText(reveal.rawKey); }}><Copy className="h-4 w-4" aria-hidden="true" /> คัดลอก</Button>
          </div>
          <DialogFooter><Button onClick={() => setReveal(null)}>เก็บแล้ว ปิด</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );

  const title = "API Key สำหรับระบบภายนอก";
  const sub = "ให้ระบบอื่นดึงข้อมูลแบบอ่านอย่างเดียว · key หนึ่งอันจำกัดได้ว่าดึงข้อมูลอะไร";

  // ───────── ยังไม่มี key: แบบ A ─────────
  if (keys.length === 0) {
    return (
      <DataPage title={title} sub={sub}>
        <div className="nxdm-sec">
          <h2><span>key ที่ออกไว้ · ยังไม่มี</span></h2>
          <section className="nx-card nx-still nxdm-card">
            <div className="nxdm-empty"><b>ยังไม่มี key</b>ระบบภายนอกยังเรียกข้อมูลไม่ได้ ออก key แรกจากแถบด้านล่าง</div>
            <div className="nxdm-issue" style={{ borderTop: "1px solid var(--nx-line)" }}>
              <label className="nxdm-fld">
                ระบบหรือพาร์ทเนอร์ที่ถือ key
                <input id="apikey-name" className="nxdm-in" value={name} placeholder="เช่น ระบบ HIS โรงพยาบาล" aria-invalid={errors.name ? true : undefined}
                  onChange={(e) => { setName(e.target.value); setErrors((er) => ({ ...er, name: undefined })); }} />
                {errors.name && <p className="nxdm-err" role="alert">{errors.name}</p>}
              </label>
              <div className="nxdm-fld">
                <span id="apikey-scope-label">ข้อมูลที่ดึงได้</span>
                <div className="nxdm-scopes" role="group" aria-labelledby="apikey-scope-label">{scopeButtons(false)}</div>
                {errors.scopes && <p className="nxdm-err" role="alert">{errors.scopes}</p>}
              </div>
              <button type="button" className="nxr-btn pri" disabled={pending} onClick={issue}>
                {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <KeyRound aria-hidden="true" />}ออก key ใหม่
              </button>
            </div>
          </section>
        </div>

        <div className="nxdm-sec">
          <h2><span>การใช้งาน 14 วันล่าสุด · {allTotal.toLocaleString("th-TH")} ครั้ง · ผิดพลาด {allErr.toLocaleString("th-TH")} ครั้ง</span></h2>
          <section className="nx-card nx-still nxdm-card">
            {allTotal === 0 ? (
              <div className="nxdm-empty"><b>ยังไม่มีการเรียก API ใน 14 วันนี้</b>เมื่อระบบภายนอกเริ่มเรียก กราฟรายวันและรายการเรียกล่าสุดจะขึ้นตรงนี้</div>
            ) : (
              <>
                {/* ยังไม่มี key แต่มีการเรียก = มีคนลองเรียกโดยไม่มี key (401) — ต้องเห็น */}
                {bars(allSeries)}
                {legend}
                <details><summary>การเรียกล่าสุด {shownCalls.length} ครั้ง<ChevronRight aria-hidden="true" /></summary>{callRows}</details>
              </>
            )}
          </section>
        </div>

        <div className="nxdm-sec">
          <h2><span>วิธีเรียก</span></h2>
          <section className="nx-card nx-still nxdm-card">
            <details open>
              <summary>{ENDPOINTS.length} ปลายทาง · อ่านอย่างเดียว · จำกัด 60 ครั้งต่อนาทีต่อ key<ChevronRight aria-hidden="true" /></summary>
              {howNote}
              {endpointRows}
            </details>
          </section>
        </div>
        {dialogs}
      </DataPage>
    );
  }

  // ───────── มี key แล้ว: แบบ B ─────────
  const unkeyed = seriesOf(null).reduce((n, d) => n + d.ok + d.error, 0);
  return (
    <DataPage title={title} sub={sub}
      actions={<button type="button" className="nxr-btn pri" onClick={() => { setErrors({}); setFormOpen(true); }}><KeyRound aria-hidden="true" />ออก key ใหม่</button>}>
      <div className="nxdm-sec">
        <h2><span>key ที่ออกไว้ · ใช้งานอยู่ {activeCount} จาก {keys.length}</span></h2>
        <div className="nxdm-keys">
          {keys.map((k) => {
            const s = seriesOf(k.id);
            const tot = s.reduce((n, d) => n + d.ok + d.error, 0), err = s.reduce((n, d) => n + d.error, 0);
            const mx = Math.max(1, ...s.map((d) => d.ok + d.error));
            return (
              <section key={k.id} className={`nx-card nx-still nxdm-key${k.isActive ? "" : " off"}`}>
                <h3>
                  <span>{k.name}</span>
                  {k.isActive ? <Tag tone="ok">ใช้งานอยู่</Tag> : <Tag>เพิกถอนแล้ว{k.revokedAt ? ` ${formatDate(k.revokedAt)}` : ""}</Tag>}
                </h3>
                <div className="nxdm-tags">{k.scopes.map((sc) => <span key={sc}>{scopeName(sc)}</span>)}</div>
                <div className="nxdm-spark" role="img" aria-label={`การเรียก 14 วันล่าสุด รวม ${tot} ครั้ง ผิดพลาด ${err} ครั้ง`}>
                  {s.map((d) => (d.error > 0
                    ? <i key={d.day} className="e" style={{ height: `${((d.ok + d.error) / mx) * 100}%` }} />
                    : d.ok > 0 ? <i key={d.day} style={{ height: `${(d.ok / mx) * 100}%` }} /> : <i key={d.day} className="z" />))}
                </div>
                <div className="nxdm-kv">
                  <div>14 วันล่าสุด<b>{tot.toLocaleString("th-TH")} ครั้ง</b></div>
                  <div>ผิดพลาด<b style={err ? { color: "var(--nx-crit)" } : undefined}>{err.toLocaleString("th-TH")} ครั้ง</b></div>
                  <div>ใช้ล่าสุด<b>{k.lastUsedAt ? formatDateTime(k.lastUsedAt) : "ยังไม่เคยเรียก"}</b></div>
                </div>
                <p className="nxdm-note">
                  <code>{k.keyPrefix}…</code> · ออกโดย {k.createdByEmail ? nameMap[k.createdByEmail] ?? k.createdByEmail : "คุณ"} เมื่อ {formatDate(k.createdAt)}
                </p>
                {k.isActive && (
                  <div className="nxdm-acts" style={{ justifyContent: "flex-start" }}>
                    <button type="button" className="nxr-btn dng" disabled={pending} onClick={() => revoke(k)}>เพิกถอน</button>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>

      <div className="nxdm-sec">
        <h2><span>วิธีเรียก · อ่านอย่างเดียว · จำกัด 60 ครั้งต่อนาทีต่อ key · เก็บประวัติการเรียก 90 วัน</span></h2>
        <section className="nx-card nx-still nxdm-card">{howNote}{endpointRows}</section>
      </div>

      <div className="nxdm-sec">
        <h2>
          <span>การเรียกล่าสุด · 14 วันรวม {allTotal.toLocaleString("th-TH")} ครั้ง · ผิดพลาด {allErr.toLocaleString("th-TH")} ครั้ง{unkeyed > 0 ? ` · ไม่ระบุ key ${unkeyed.toLocaleString("th-TH")} ครั้ง` : ""}</span>
          {callFilter}
        </h2>
        <section className="nx-card nx-still nxdm-card">
          {shownCalls.length === 0 ? (
            <div className="nxdm-empty"><b>ยังไม่มีการเรียก</b>{filter === "all" ? "เมื่อระบบภายนอกเริ่มเรียก รายการจะขึ้นตรงนี้" : "ไม่มีการเรียกที่ตรงกับตัวกรองนี้"}</div>
          ) : callRows}
        </section>
      </div>
      {dialogs}
    </DataPage>
  );
}
