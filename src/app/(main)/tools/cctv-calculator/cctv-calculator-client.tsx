"use client";

import { Select } from "@/components/ui/select";
import "@/styles/nx-theme.css";
import "@/components/storage/nx-raid-calculator.css";
import "@/components/storage/nx-backup-calculator.css";
import "@/components/storage/nx-cctv-calculator.css";
import { useState, useTransition, type ReactNode } from "react";
import Link from "@/components/ui/link";
import { toast } from "sonner";
import { CCTV_CODECS, CCTV_FPS, CCTV_RESOLUTIONS, NVR_INCOMING_MBPS, bytesPerDay, cctvTotals, nvrIncomingClass, presetKbps, requiredTb, retentionDays, type CctvCodec, type CctvResolution } from "@/lib/storage-calc/cctv";
import { CCTV_KEEP_UNITS, MAX_CHANNELS, buildCctvShareQuery, type CctvGroupState, type CctvKeepUnit, type CctvMode, type CctvShareState } from "@/lib/storage-calc/cctv-share";
import { getRegistryCameraCounts } from "@/lib/actions/cctv-calculator";

/**
 * เครื่องคำนวณพื้นที่เก็บภาพ CCTV — ธีม nx แบบ B "แถบเล่นภาพย้อนหลัง" (docs/mockups/cctv-calculator-nx-minimal-b.html)
 * บน: คำตอบเป็นประโยคพร้อมวันที่จริง + ช่องกรอกของโหมดนั้น · กลาง: แถบเวลาเหมือนหน้าเล่นภาพย้อนหลังของ NVR
 *   (โหมดแบนด์วิดท์เป็นแถบขาเข้าเทียบรุ่น NVR) · ล่าง: ตารางกลุ่มกล้องแบบเครื่องคำนวณของ Hikvision มีแถวรวม
 * สูตรทั้งหมดอยู่ที่ src/lib/storage-calc/cctv.ts — หน้านี้ไม่คำนวณพื้นที่เอง · ชุดค่าส่งต่อเป็นลิงก์ได้ (cctv-share.ts)
 * แตะข้อมูลในระบบจุดเดียว: ปุ่ม "ดึงจำนวนกล้องจากทะเบียน" อ่านอย่างเดียว (ต้องมีสิทธิ์ดูทะเบียนอุปกรณ์)
 */

type Group = CctvGroupState & { id: number };

const MODES: { key: CctvMode; label: string }[] = [
  { key: "days", label: "เก็บได้นานเท่าไร" },
  { key: "disk", label: "ต้องใช้ดิสก์เท่าไร" },
  { key: "bw", label: "แบนด์วิดท์" },
];
const UNIT_LABEL: Record<CctvKeepUnit, string> = { 1: "วัน", 7: "สัปดาห์", 30: "เดือน" };

const fmt = (n: number, digits = 2) => n.toLocaleString("th-TH", { maximumFractionDigits: digits });
const DEFAULT_GROUP: CctvGroupState = { name: "กลุ่ม 1", channels: 8, codec: "H.265", resolution: "4mp", fps: 25, kbps: presetKbps("4mp", "H.265", 25), manual: false };

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
const IC = { minus: "M5 12h14", plus: "M12 5v14M5 12h14", trash: "M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3", reset: "M4 12a8 8 0 1 0 2.3-5.6M4 4v4h4" };

export function CctvCalculatorClient({ initial, todayIso }: { initial: Partial<CctvShareState>; todayIso: string }) {
  const [mode, setMode] = useState<CctvMode>(initial.mode ?? "days");
  const [disk, setDisk] = useState(String(initial.diskTb ?? 4));
  const [keep, setKeep] = useState(String(initial.keep ?? 30));
  const [keepUnit, setKeepUnit] = useState<CctvKeepUnit>(initial.keepUnit ?? 1);
  const [hours, setHours] = useState(initial.hours ?? 24);
  const [groups, setGroups] = useState<Group[]>(() => (initial.groups ?? [DEFAULT_GROUP]).map((g, i) => ({ ...g, id: i + 1 })));
  const [nextId, setNextId] = useState((initial.groups?.length ?? 1) + 1);
  const [pullNote, setPullNote] = useState<string | null>(null);
  const [pulling, startPull] = useTransition();

  // วันที่บนแถบเวลานับถอยหลังจาก "วันนี้" ตามเวลาไทยที่ server ส่งมา (timeZone UTC กันเลื่อนวันตามเครื่อง)
  const today = new Date(`${todayIso}T00:00:00Z`);
  const dayLabel = (back: number, year = false) =>
    new Date(today.getTime() - back * 864e5).toLocaleDateString("th-TH", { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });

  const totals = cctvTotals(groups, hours);
  const diskTb = Number(disk);
  const keepDays = Math.floor(Number(keep)) * keepUnit;
  const mbps = totals.kbps / 1000;

  function update(id: number, patch: Partial<CctvGroupState>) {
    setGroups((prev) =>
      prev.map((g) => {
        if (g.id !== id) return g;
        const next = { ...g, ...patch };
        // เปลี่ยน codec/ความละเอียด/fps = กลับไปใช้ค่าแนะนำ (แบบเดียวกับ Hikvision)
        if ("codec" in patch || "resolution" in patch || "fps" in patch) Object.assign(next, { manual: false, kbps: presetKbps(next.resolution, next.codec, next.fps) });
        return next;
      }),
    );
  }
  function addGroup(g: Partial<CctvGroupState> = {}) {
    setGroups((prev) => [...prev, { ...DEFAULT_GROUP, name: `กลุ่ม ${nextId}`, ...g, id: nextId }]);
    setNextId((n) => n + 1);
  }
  function pullFromRegistry() {
    startPull(async () => {
      const r = await getRegistryCameraCounts();
      if (!r.ok) return void toast.error(r.error ?? "ดึงข้อมูลจากทะเบียนไม่ได้");
      if (r.sites.length === 0) return void setPullNote("ทะเบียนยังไม่มีกล้องวงจรปิดที่ใช้งานอยู่");
      let id = nextId;
      const added = r.sites.map((s) => ({ ...DEFAULT_GROUP, name: `${s.siteName} (จากทะเบียน)`, channels: Math.min(s.count, MAX_CHANNELS), id: id++ }));
      setGroups((prev) => [...prev, ...added]);
      setNextId(id);
      setPullNote(
        `เพิ่มจากทะเบียน: ${r.sites.map((s) => `${s.siteName} ${s.count} รายการ`).join(" · ")} — ทะเบียนไม่มีความละเอียด/codec ของกล้อง และรายการที่ไม่ได้ระบุชนิดอาจเป็น NVR ปนอยู่ ตั้งเป็น 4MP H.265 ไว้ก่อน แก้ให้ตรงของจริง`,
      );
    });
  }
  async function copyLink() {
    const state: CctvShareState = { mode, diskTb: diskTb > 0 ? diskTb : 4, keep: keepDays > 0 ? Math.floor(Number(keep)) : 30, keepUnit, hours, groups };
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${window.location.pathname}?${buildCctvShareQuery(state)}`);
      toast.success("คัดลอกลิงก์ของชุดนี้แล้ว");
    } catch {
      toast.error("คัดลอกไม่ได้ เบราว์เซอร์ไม่อนุญาตให้เขียนคลิปบอร์ด");
    }
  }

  // ── คำตอบ + แถบเวลา ──
  let say: ReactNode;
  let said: ReactNode = null;
  let playback: { have: number; span: number } | null = null;
  const err = (t: string) => <span className="err">{t}</span>;
  if (totals.channels === 0) {
    say = "ยังไม่มีกล้อง";
    said = "เพิ่มกลุ่มกล้องในตารางด้านล่าง";
  } else if (mode === "bw") {
    const need = nvrIncomingClass(mbps);
    say = need ? <>กล้อง {totals.channels} ตัวส่งภาพเข้า NVR <b>{fmt(mbps, 1)} Mbps</b></> : <><b>{fmt(mbps, 1)} Mbps</b> {err("เกินที่ NVR ตัวเดียวรับได้")}</>;
    said = need ? <>เลือก NVR ที่รับขาเข้าได้อย่างน้อย <b>{need} Mbps</b> · รุ่นทั่วไปมี {NVR_INCOMING_MBPS.join(" / ")}</> : `แบ่งกล้องไปหลาย NVR — ตัวใหญ่สุดทั่วไปรับได้ ${NVR_INCOMING_MBPS[NVR_INCOMING_MBPS.length - 1]} Mbps`;
  } else if (mode === "days") {
    const have = retentionDays(diskTb, groups, hours);
    if (have == null) say = err("ใส่พื้นที่ดิสก์มากกว่า 0 TB");
    else {
      say = <>ดิสก์ {fmt(diskTb)} TB ย้อนดูภาพได้ <b>{fmt(have, 0)} วัน</b></>;
      said = <>ภาพก่อน <b>{dayLabel(have, true)}</b> ถูกเขียนทับแล้ว · ≈ {fmt(Math.floor(have / 7), 0)} สัปดาห์ · ใช้วันละ {fmt(totals.bytesPerDay / 1e12)} TB</>;
      playback = { have, span: Math.max(7, Math.ceil(have * 1.25)) };
    }
  } else if (!(keepDays > 0)) {
    say = err("ใส่ระยะเก็บภาพอย่างน้อย 1 วัน");
  } else {
    say = <>เก็บย้อนหลัง {fmt(keepDays, 0)} วัน ต้องมีพื้นที่ <b>{fmt(requiredTb(keepDays, groups, hours))} TB</b></>;
    said = <>ย้อนดูได้ถึง <b>{dayLabel(keepDays, true)}</b> · กล้อง {totals.channels} ตัว ใช้วันละ {fmt(totals.bytesPerDay / 1e12)} TB</>;
    playback = { have: keepDays, span: Math.max(7, Math.ceil(keepDays * 1.15)) };
  }
  // ปัดลงก่อนส่งไปหน้า RAID — ปัดขึ้นแล้วชุดที่ "พอแบบพอดี" จะขึ้นว่าขาด 0.01 TB ที่หน้าโน้น (แบบเดียวกับหน้า Backup)
  const needTb = mode === "disk" && keepDays > 0 && totals.bytesPerDay > 0 ? Math.floor(requiredTb(keepDays, groups, hours) * 100) / 100 : null;

  return (
    <div className="nxrd">
      <div className="nxcc nx-enter">
        <section className="nxcc-head" aria-labelledby="nxcc-say">
          <div className="nx-seg" role="group" aria-label="คำนวณอะไร">
            {MODES.map((m) => (
              <button key={m.key} type="button" aria-pressed={mode === m.key} onClick={() => setMode(m.key)}>{m.label}</button>
            ))}
          </div>
          <p className="nxcc-say" id="nxcc-say" aria-live="polite">{say}</p>
          {said && <p className="nxcc-said">{said}</p>}
          <div className="nxcc-ctl">
            {mode === "days" && (
              <label className="nxcc-c"><span>พื้นที่ดิสก์ใน NVR</span>
                <span className="nxbk-box"><input type="number" inputMode="decimal" min={0} step={0.5} value={disk} onChange={(e) => setDisk(e.target.value)} aria-invalid={!(diskTb > 0)} /><i>TB</i></span>
              </label>
            )}
            {mode === "disk" && (
              <div className="nxcc-c"><span id="nxcc-keep-l">ต้องเก็บภาพย้อนหลัง</span>
                <div className="nxcc-hrs">
                  <span className="nxbk-box"><input type="number" inputMode="numeric" min={1} value={keep} onChange={(e) => setKeep(e.target.value)} aria-labelledby="nxcc-keep-l" aria-invalid={!(keepDays > 0)} /></span>
                  <div className="nxrd-opts" role="group" aria-label="หน่วยของระยะเก็บ">
                    {CCTV_KEEP_UNITS.map((u) => (
                      <button key={u} type="button" className="nxrd-opt" aria-pressed={keepUnit === u} onClick={() => setKeepUnit(u)}>{UNIT_LABEL[u]}</button>
                    ))}
                  </div>
                </div>
              </div>
            )}
            {mode !== "bw" && (
              <div className="nxcc-c"><span id="nxcc-hrs-l">บันทึกวันละ</span>
                <div className="nxcc-hrs">
                  <input type="range" min={1} max={24} value={hours} onChange={(e) => setHours(Number(e.target.value))} aria-labelledby="nxcc-hrs-l" />
                  <span className="nxbk-box"><input type="number" inputMode="numeric" min={1} max={24} value={hours} onChange={(e) => setHours(Math.max(1, Math.min(24, Math.round(Number(e.target.value) || 1))))} aria-labelledby="nxcc-hrs-l" /><i>ชม.</i></span>
                </div>
              </div>
            )}
            {needTb != null && <Link className="nxbk-go" href={`/tools/raid-calculator?need=${needTb}`}>ดูว่า RAID ชนิดไหนพอ →</Link>}
          </div>
        </section>

        {mode === "bw" && totals.channels > 0 ? <IncomingBar mbps={mbps} /> : playback ? <Playback {...playback} mode={mode} dayLabel={dayLabel} /> : null}

        <section className="nxbk-col" aria-labelledby="nxcc-h-g">
          <div className="nxcc-gh">
            <h2 id="nxcc-h-g">กลุ่มกล้อง</h2>
            <p>กล้องรุ่นเดียวกันตั้งค่าเดียวกัน = 1 แถว · bitrate เติมตามค่าแนะนำของ Hikvision แก้เองได้ (ช่องที่แก้เองมีพื้นเข้มขึ้น กดลูกศรวนเพื่อคืนค่าแนะนำ)</p>
          </div>
          <div className="nxcc-tbl" role="table" aria-label="กลุ่มกล้อง">
            <div className="nxcc-r nxcc-th" role="row">
              {["กลุ่ม", "กล้อง", "codec", "ความละเอียด", "fps", "bitrate (Kbps)"].map((h) => <span key={h} role="columnheader">{h}</span>)}
              <span role="columnheader" className="num">ต่อวัน · ขาเข้า</span>
              <span role="columnheader"><span className="sr-only">ลบ</span></span>
            </div>
            {groups.map((g) => (
              <GroupRow key={g.id} g={g} hours={hours} onChange={(p) => update(g.id, p)} onDelete={() => setGroups((prev) => prev.filter((x) => x.id !== g.id))} />
            ))}
            <div className="nxcc-r nxcc-sum" role="row">
              <span role="cell">รวม</span>
              <span role="cell">{totals.channels} ตัว</span>
              <span /><span /><span /><span />
              <div className="nxcc-out" role="cell"><b>{fmt(totals.bytesPerDay / 1e12)} TB/วัน</b>{fmt(mbps, 1)} Mbps</div>
              <span />
            </div>
          </div>
          <div className="nxcc-acts">
            <button type="button" className="nx-chip" onClick={() => addGroup()}>+ เพิ่มกลุ่มกล้อง</button>
            <button type="button" className="nx-chip" onClick={pullFromRegistry} disabled={pulling}>{pulling ? "กำลังดึง…" : "ดึงจำนวนกล้องจากทะเบียน"}</button>
            <button type="button" className="nx-chip" onClick={copyLink}>คัดลอกลิงก์ของชุดนี้</button>
          </div>
          {pullNote && <p className="nxcc-note" role="status">{pullNote}</p>}
          <div className="nxrd-foot">
            <p>bitrate เริ่มต้นมาจากตารางค่าแนะนำของ Hikvision (สตรีมหลัก ระบบภาพ PAL) เป็นค่าประมาณ กล้องจริงใช้มากหรือน้อยกว่านี้ตามความเคลื่อนไหวในภาพ · คิด 1 Kbps = 1,000 บิต/วินาที และ 1 TB = 10¹² ไบต์ แบบเดียวกับ Hikvision · ยังไม่หักพื้นที่ที่ NVR กันไว้เองและพื้นที่ของ RAID</p>
            <Link href="/tools/raid-calculator">คำนวณ RAID →</Link>
          </div>
        </section>
      </div>
    </div>
  );
}

function GroupRow({ g, hours, onChange, onDelete }: { g: Group; hours: number; onChange: (p: Partial<CctvGroupState>) => void; onDelete: () => void }) {
  const setChannels = (n: number) => onChange({ channels: Math.max(0, Math.min(MAX_CHANNELS, Math.round(n) || 0)) });
  return (
    <div className="nxcc-r" role="row">
      <label className="c-name" role="cell"><span>ชื่อกลุ่ม</span>
        <input value={g.name} maxLength={60} onChange={(e) => onChange({ name: e.target.value })} aria-label="ชื่อกลุ่มกล้อง" />
      </label>
      <div className="c-ch" role="cell"><label htmlFor={`nxcc-ch-${g.id}`}><span>จำนวนกล้อง</span></label>
        <div className="nxcc-step">
          <button type="button" onClick={() => setChannels(Math.max(1, g.channels - 1))} aria-label={`ลดกล้อง ${g.name}`}><Icon d={IC.minus} /></button>
          <input id={`nxcc-ch-${g.id}`} type="number" inputMode="numeric" min={1} max={MAX_CHANNELS} value={g.channels || ""} onChange={(e) => setChannels(Number(e.target.value))} aria-label={`จำนวนกล้อง ${g.name}`} />
          <button type="button" onClick={() => setChannels(g.channels + 1)} aria-label={`เพิ่มกล้อง ${g.name}`}><Icon d={IC.plus} /></button>
        </div>
      </div>
      <label className="c-codec" role="cell"><span>codec</span>
        <Select value={g.codec} onChange={(e) => onChange({ codec: e.target.value as CctvCodec })} aria-label={`codec ${g.name}`}>
          {CCTV_CODECS.map((c) => <option key={c}>{c}</option>)}
        </Select>
      </label>
      <label className="c-res" role="cell"><span>ความละเอียด</span>
        <Select value={g.resolution} onChange={(e) => onChange({ resolution: e.target.value as CctvResolution })} aria-label={`ความละเอียด ${g.name}`}>
          {CCTV_RESOLUTIONS.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
        </Select>
      </label>
      <label className="c-fps" role="cell"><span>fps</span>
        <Select value={g.fps} onChange={(e) => onChange({ fps: Number(e.target.value) })} aria-label={`fps ${g.name}`}>
          {CCTV_FPS.map((f) => <option key={f} value={f}>{f}</option>)}
        </Select>
      </label>
      <label className="c-br nxcc-br" role="cell"><span>bitrate (Kbps)</span>
        <input type="number" inputMode="numeric" min={1} value={g.kbps || ""} className={g.manual ? "man" : undefined} onChange={(e) => onChange({ kbps: Math.max(0, Number(e.target.value) || 0), manual: true })} aria-label={`bitrate ${g.name} Kbps`} />
        {g.manual && (
          <button type="button" className="nxcc-rs" onClick={() => onChange({ manual: false, kbps: presetKbps(g.resolution, g.codec, g.fps) })} aria-label={`คืนค่า bitrate แนะนำของ ${g.name}`}><Icon d={IC.reset} /></button>
        )}
      </label>
      <div className="nxcc-out" role="cell"><b>{fmt(bytesPerDay(g, hours) / 1e9, 0)} GB/วัน</b>{fmt((g.channels * g.kbps) / 1000, 1)} Mbps</div>
      <div className="c-del" role="cell">
        <button type="button" className="nxcc-del" onClick={onDelete} aria-label={`ลบกลุ่ม ${g.name}`}><Icon d={IC.trash} /></button>
      </div>
    </div>
  );
}

function Playback({ have, span, mode, dayLabel }: { have: number; span: number; mode: CctvMode; dayLabel: (back: number) => string }) {
  const pct = (d: number) => Math.min(100, (d / span) * 100);
  const step = span <= 14 ? 2 : span <= 45 ? 7 : span <= 120 ? 14 : 30;
  const ticks: number[] = [];
  for (let d = 0; d <= span; d += step) ticks.push(d);
  return (
    <section className="nxcc-pb" aria-label="ภาพที่ย้อนดูได้">
      <div className="nxcc-pb-h">
        <span className="live"><i />PLAYBACK</span>
        <span>{mode === "days" ? <>ย้อนดูได้ <b>{fmt(have, 0)} วัน</b> จากวันนี้</> : <>ต้องย้อนดูได้ <b>{fmt(have, 0)} วัน</b></>}</span>
      </div>
      <div className="nxcc-track">
        {/* เส้นคั่นรายวัน: ความกว้างของ 1 วันเทียบกับแถบที่มีภาพ */}
        <div className="nxcc-rec" style={{ width: `${pct(have)}%`, ["--day" as string]: `${(100 / pct(have)) * (100 / span)}%` }} />
        {mode === "disk" && <div className="nxcc-need" style={{ left: `calc(${100 - pct(have)}% - 1px)` }} />}
        <div className="nxcc-now" />
      </div>
      <div className="nxcc-ruler" aria-hidden="true">
        {ticks.map((d, i) => {
          const x = 100 - pct(d);
          return <span key={d} className={[d === 0 ? "edge-r" : x < 4 ? "edge-l" : "", i % 2 ? "alt" : ""].join(" ").trim() || undefined} style={{ left: `${x}%` }}>{d === 0 ? "วันนี้" : dayLabel(d)}</span>;
        })}
      </div>
      <ul className="nxcc-key">
        <li><i className="k-rec" />มีภาพให้ย้อนดู</li>
        <li><i className="k-gone" />ถูกเขียนทับแล้ว</li>
        {mode === "disk" && <li><i className="k-need" />ระยะที่ต้องการ</li>}
      </ul>
    </section>
  );
}

function IncomingBar({ mbps }: { mbps: number }) {
  const max = Math.max(NVR_INCOMING_MBPS[NVR_INCOMING_MBPS.length - 1], mbps * 1.1);
  const over = nvrIncomingClass(mbps) == null;
  return (
    <section className="nxcc-pb" aria-label="แบนด์วิดท์ขาเข้าเทียบรุ่น NVR">
      <div className="nxcc-pb-h">
        <span className="live"><i />INCOMING</span>
        <span>ขาเข้ารวม <b>{fmt(mbps, 1)} Mbps</b></span>
      </div>
      <div className="nxcc-pipe">
        <div className={over ? "nxcc-flow over" : "nxcc-flow"} style={{ width: `${Math.min(100, (mbps / max) * 100)}%` }} />
        {NVR_INCOMING_MBPS.map((c) => <div key={c} className="nxcc-cap" style={{ left: `${(c / max) * 100}%` }} />)}
      </div>
      <div className="nxcc-ruler" aria-hidden="true">
        {NVR_INCOMING_MBPS.map((c, i) => <span key={c} className={i === NVR_INCOMING_MBPS.length - 1 && c / max > 0.95 ? "edge-r" : undefined} style={{ left: `${(c / max) * 100}%` }}>{c}</span>)}
      </div>
    </section>
  );
}
