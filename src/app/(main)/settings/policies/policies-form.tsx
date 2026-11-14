"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/ui/link";
import { toast } from "sonner";
import { Plus, Undo2, X } from "lucide-react";
import { ConfigPage, NumStepper, OwnTag, ResetButton, SaveBar, clampInt } from "@/components/settings/nx-config-parts";
import { savePolicySettings } from "@/lib/actions/policy";
import {
  ALERT_WINDOW_KINDS, POLICY_LIMITS, addMonthsISO, monthsLabel, normalizeEscalationDays,
  type AlertWindowKind, type PolicySettings,
} from "@/lib/policy/policy.pure";
import { formatDate } from "@/lib/utils";
import "@/components/settings/nx-settings-forms.css";
import "@/components/settings/nx-settings-policies.css";

/** แบบที่ผู้ใช้อนุมัติ 2569-11-13: แบบ A "ไม้บรรทัดนับถอยหลัง" รอบ 2 (docs/mockups/settings-policies-nx-a.src.html) */

const KINDS: Record<AlertWindowKind, { label: string; usedIn: string }> = {
  warranty: { label: "ประกันตัวเครื่อง", usedIn: "ศูนย์แจ้งเตือน · แดชบอร์ด · หน้าอุปกรณ์ · ผู้ให้บริการ" },
  component: { label: "ประกันชิ้นส่วน (CPU/RAM/SSD…)", usedIn: "ศูนย์แจ้งเตือน · หน้าอุปกรณ์" },
  ups: { label: "รอบเปลี่ยนแบต UPS", usedIn: "ศูนย์แจ้งเตือน · หน้าอุปกรณ์ UPS" },
  license: { label: "ลิขสิทธิ์ซอฟต์แวร์", usedIn: "ศูนย์แจ้งเตือน · หน้าลิขสิทธิ์ · ทะเบียนซอฟต์แวร์ ISO" },
  contract: { label: "สัญญาบริการ / MA", usedIn: "ศูนย์แจ้งเตือน · ทะเบียนสัญญา · ผู้ให้บริการ" },
  isp: { label: "สัญญา ISP ของ Router", usedIn: "ศูนย์แจ้งเตือน" },
  sim: { label: "SIM มือถือ / Router 4G", usedIn: "ศูนย์แจ้งเตือน · ทะเบียนเบอร์โทร" },
  domain: { label: "โดเมนและใบรับรอง SSL", usedIn: "เฝ้าดูบริการ · ศูนย์แจ้งเตือน" },
  cert: { label: "SSL ที่ต่ออายุเอง (Let's Encrypt ฯลฯ)", usedIn: "เฝ้าดูบริการ — เหลือน้อยกว่านี้แปลว่าต่ออายุเองล้มเหลว" },
};
const GROUPS: [string, AlertWindowKind[]][] = [
  ["อุปกรณ์", ["warranty", "component", "ups"]],
  ["สัญญา ลิขสิทธิ์ และ SIM", ["license", "contract", "isp", "sim"]],
  ["เว็บไซต์และใบรับรอง", ["domain", "cert"]],
];

// ไม้บรรทัด 1 ปี สเกลรากที่สอง: ช่วงใกล้วันหมด (0–30 วัน) กว้างพอให้อ่าน ช่วงไกลบีบลง
const HORIZON = 365;
const pos = (d: number) => (1 - Math.sqrt(Math.min(Math.max(d, 0), HORIZON) / HORIZON)) * 100;
const TICKS = [365, 180, 90, 30, 0];
const tickLabel = (t: number) => (t === 0 ? "วันนี้" : t === HORIZON ? "1 ปี" : `${t} วัน`);

type Draft = { win: Record<AlertWindowKind, string>; esc: number[]; red: string; ups: string };
const toDraft = (p: PolicySettings): Draft => ({
  win: Object.fromEntries(ALERT_WINDOW_KINDS.map((k) => [k, String(p.alertWindows[k])])) as Record<AlertWindowKind, string>,
  esc: [...p.escalationDays], red: String(p.redTierDays), ups: String(p.upsBatteryMonths),
});

export function PoliciesForm({ current, defaults, impact, upsSample }: {
  current: PolicySettings;
  defaults: PolicySettings;
  /** วันคงเหลือของรายการจริงต่อหมวด ภายใน 1 ปี (policy-impact.ts) */
  impact: Record<AlertWindowKind, number[]>;
  upsSample: { assetId: string; name: string | null; lastISO: string } | null;
}) {
  const router = useRouter();
  const [base, setBase] = useState<Draft>(() => toDraft(current));
  const [d, setD] = useState<Draft>(() => toDraft(current));
  const [newDay, setNewDay] = useState("");
  const [newDayError, setNewDayError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const W = POLICY_LIMITS.window;
  const win = (k: AlertWindowKind, src: Draft = d) => clampInt(src.win[k], W.min, W.max);
  const red = clampInt(d.red, POLICY_LIMITS.redTier.min, POLICY_LIMITS.redTier.max);
  const ups = clampInt(d.ups, POLICY_LIMITS.upsMonths.min, POLICY_LIMITS.upsMonths.max);
  const inWin = (k: AlertWindowKind, w: number) => impact[k].filter((x) => x <= w).length;

  const dirtyCount = (() => {
    let n = ALERT_WINDOW_KINDS.filter((k) => win(k) !== win(k, base)).length;
    if (d.esc.join(",") !== base.esc.join(",")) n++;
    if (red !== clampInt(base.red, POLICY_LIMITS.redTier.min, POLICY_LIMITS.redTier.max)) n++;
    if (ups !== clampInt(base.ups, POLICY_LIMITS.upsMonths.min, POLICY_LIMITS.upsMonths.max)) n++;
    return n;
  })();

  const totalInWin = ALERT_WINDOW_KINDS.reduce((s, k) => s + inWin(k, win(k)), 0);
  const redNow = ALERT_WINDOW_KINDS.reduce((s, k) => s + inWin(k, Math.min(red, win(k))), 0);
  const escOwn = d.esc.join(",") !== defaults.escalationDays.join(",");

  function addDay() {
    const raw = newDay.trim();
    const n = Math.floor(Number(raw));
    if (raw === "" || !Number.isFinite(n) || n < POLICY_LIMITS.escalationDay.min || n > POLICY_LIMITS.escalationDay.max) {
      setNewDayError(`ใส่จำนวนวัน ${POLICY_LIMITS.escalationDay.min}–${POLICY_LIMITS.escalationDay.max}`); return;
    }
    if (d.esc.includes(n)) { setNewDayError(`มีวัน ${n} อยู่แล้ว`); return; }
    if (d.esc.length >= POLICY_LIMITS.escalationCount.max) { setNewDayError(`ตั้งได้ไม่เกิน ${POLICY_LIMITS.escalationCount.max} วัน`); return; }
    setD((p) => ({ ...p, esc: [...p.esc, n].sort((a, b) => b - a) }));
    setNewDay(""); setNewDayError(null);
  }

  async function onSave() {
    setSaving(true);
    const res = await savePolicySettings({
      alertWindows: Object.fromEntries(ALERT_WINDOW_KINDS.map((k) => [k, win(k)])) as Record<AlertWindowKind, number>,
      escalationDays: normalizeEscalationDays(d.esc) ?? defaults.escalationDays,
      redTierDays: red,
      upsBatteryMonths: ups,
    });
    setSaving(false);
    if (!res.ok) { toast.error(res.error ?? "บันทึกไม่สำเร็จ"); return; }
    const clean: Draft = { win: Object.fromEntries(ALERT_WINDOW_KINDS.map((k) => [k, String(win(k))])) as Record<AlertWindowKind, string>, esc: [...d.esc], red: String(red), ups: String(ups) };
    setD(clean); setBase(clean);
    toast.success("บันทึกเกณฑ์และนโยบายแล้ว — ศูนย์แจ้งเตือนและกระดิ่งใช้ค่าใหม่แล้ว");
    router.refresh();
  }

  const head = (
    <div className="nxpol-head">
      <span>หมวด</span>
      <div className="nxpol-scale" aria-hidden="true">
        {TICKS.map((t) => <span key={t} style={{ left: `${pos(t)}%` }}>{tickLabel(t)}</span>)}
      </div>
      <span className="nxcfg-unit" style={{ minWidth: 184 }} />
    </div>
  );

  const row = (k: AlertWindowKind) => {
    const w = win(k), def = defaults.alertWindows[k], own = w !== def;
    const items = impact[k];
    const n = inWin(k, w), n0 = inWin(k, win(k, base));
    return (
      <div key={k} className="nxpol-row">
        <div className="nxcfg-lab">
          <b>{KINDS[k].label}<OwnTag show={own} /></b>
          <small>ใช้ใน {KINDS[k].usedIn} · ค่าเริ่มต้น {def} วัน</small>
          <small className="nxpol-count">
            {items.length === 0 ? "ไม่มีรายการที่จะหมดภายใน 1 ปี" : <>เข้าเกณฑ์ตอนนี้ <strong>{n}</strong> จาก {items.length} รายการที่หมดภายใน 1 ปี{n !== n0 && <span className="up"> (ค่าที่บันทึกไว้ {n0})</span>}</>}
          </small>
        </div>
        <div className="nxpol-track" aria-hidden="true">
          <span className="nxpol-win" style={{ left: `${pos(w)}%` }} />
          {items.map((x, i) => <span key={i} className={`nxpol-dot${x <= w ? (x <= red ? " red" : " in") : ""}`} style={{ left: `${pos(x)}%` }} />)}
        </div>
        <div className="nxcfg-ctl">
          <NumStepper value={d.win[k]} min={W.min} max={W.max} label={`เริ่มเตือน${KINDS[k].label} (วันก่อนหมด)`} disabled={saving}
            onChange={(v) => setD((p) => ({ ...p, win: { ...p.win, [k]: v } }))} />
          <span className="nxcfg-unit">วัน</span>
          <ResetButton show={own} label={KINDS[k].label} onClick={() => setD((p) => ({ ...p, win: { ...p.win, [k]: String(def) } }))} />
        </div>
      </div>
    );
  };

  const upsNext = upsSample ? addMonthsISO(upsSample.lastISO, ups) : "";

  return (
    <ConfigPage title="เกณฑ์และนโยบาย" sub="ค่าที่ใช้ร่วมกันทั้งระบบ — เตือนล่วงหน้า เตือนซ้ำ และรอบงาน · ค่าเริ่มต้นคือค่าที่ระบบใช้ก่อนมีหน้านี้">
      <nav className="nxpol-jump" aria-label="ส่วนของหน้า">
        <a href="#sec-alert">เตือนล่วงหน้า · เข้าเกณฑ์<b>{totalInWin}</b></a>
        <a href="#sec-freq">เตือนซ้ำ</a>
        <a href="#sec-work">รอบงาน</a>
      </nav>

      <div className="nxcfg-sec" id="sec-alert">
        <h2>เริ่มเตือนเมื่อเหลือกี่วัน · ต่อหมวด</h2>
        <section className="nx-card nx-still nxpol-card">
          <div className="nxpol-esc-row">
            <div className="nxpol-legend">
              <span><i className="w" />ช่วงที่ขึ้นในศูนย์แจ้งเตือน</span>
              <span><i className="d" />รายการจริง วางตามวันคงเหลือ</span>
              <span><i className="d red" />นับเป็นเลขแดงบนกระดิ่ง</span>
              <span>ระยะบนเส้นยืดช่วงใกล้วันหมดให้อ่านง่าย</span>
            </div>
          </div>
          {GROUPS.map(([g, ks]) => (
            <div key={g}>
              <h3 className="nxpol-grp">{g}</h3>
              {head}
              {ks.map(row)}
            </div>
          ))}
        </section>
      </div>

      <div className="nxcfg-sec" id="sec-freq">
        <h2>เตือนซ้ำบ่อยแค่ไหน · ใช้กับทุกหมวด</h2>
        <section className="nx-card nx-still nxcfg-card">
          <div className="nxpol-esc-row" style={{ borderTop: 0 }}>
            <div className="nxpol-sub">
              <b>Discord ส่งสรุปซ้ำเมื่อเหลือ<OwnTag show={escOwn} /></b>
              <small>รายการที่นับถอยหลังนาน ๆ ไม่ส่งทุกวัน ส่งเฉพาะวันที่เหลือตรงกับเลขเหล่านี้ (เลยกำหนดแล้วส่งทุกวัน) · เลขที่มากกว่าช่วงเตือนของหมวดไหนจะไม่ถูกใช้กับหมวดนั้น · ค่าเริ่มต้น {defaults.escalationDays.join(" / ")} · กดเลขเพื่อเอาออก</small>
            </div>
            <div className="nxpol-days">
              {d.esc.map((n) => (
                <button key={n} type="button" className="nxpol-day" aria-pressed="true" disabled={saving || d.esc.length <= POLICY_LIMITS.escalationCount.min}
                  aria-label={`เลิกส่งสรุปเมื่อเหลือ ${n} วัน`} onClick={() => setD((p) => ({ ...p, esc: p.esc.filter((x) => x !== n) }))}>
                  {n === 0 ? "วันที่หมด" : `${n} วัน`}<X aria-hidden="true" />
                </button>
              ))}
              <span className="nxpol-addday">
                <input className="nxcfg-in" type="number" inputMode="numeric" min={0} max={365} placeholder="วัน" aria-label="เพิ่มวันที่ส่งสรุป (เหลือกี่วัน)"
                  aria-invalid={newDayError ? true : undefined} aria-describedby={newDayError ? "nxpol-newday-err" : undefined}
                  value={newDay} disabled={saving} onChange={(e) => { setNewDay(e.target.value); setNewDayError(null); }}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addDay(); } }} />
                <button type="button" className="nxr-btn" disabled={saving} onClick={addDay}><Plus aria-hidden="true" />เพิ่ม</button>
              </span>
              {escOwn && (
                <button type="button" className="nxcfg-rst" aria-label="คืนค่าเริ่มต้นของวันที่ส่งสรุป" title="คืนค่าเริ่มต้น"
                  onClick={() => setD((p) => ({ ...p, esc: [...defaults.escalationDays] }))}><Undo2 aria-hidden="true" /></button>
              )}
            </div>
            {newDayError && <small id="nxpol-newday-err" role="alert" style={{ color: "var(--nx-crit)", fontSize: 13 }}>{newDayError}</small>}
          </div>
          <div className="nxcfg-row">
            <div className="nxcfg-lab">
              <b>นับเป็นเลขแดงบนกระดิ่งเมื่อเหลือไม่เกิน<OwnTag show={red !== defaults.redTierDays} /></b>
              <small>เลขแดง = &quot;ต้องทำวันนี้&quot; · ตั้งกว้างไปเลขจะบวมจนคนเมิน · ค่าเริ่มต้น {defaults.redTierDays} วัน · ตอนนี้เข้าเกณฑ์ <strong style={{ color: "var(--nx-text)", fontWeight: 500 }}>{redNow}</strong> รายการ</small>
            </div>
            <div className="nxcfg-ctl">
              <NumStepper value={d.red} min={POLICY_LIMITS.redTier.min} max={POLICY_LIMITS.redTier.max} label="เกณฑ์เลขแดงบนกระดิ่ง (วัน)" disabled={saving}
                onChange={(v) => setD((p) => ({ ...p, red: v }))} />
              <span className="nxcfg-unit">วัน</span>
              <ResetButton show={red !== defaults.redTierDays} label="เกณฑ์เลขแดง" onClick={() => setD((p) => ({ ...p, red: String(defaults.redTierDays) }))} />
            </div>
          </div>
        </section>
      </div>

      <div className="nxcfg-sec" id="sec-work">
        <h2>รอบงาน</h2>
        <section className="nx-card nx-still nxcfg-card">
          <div className="nxcfg-row">
            <div className="nxcfg-lab">
              <b>รอบเปลี่ยนแบตเตอรี่ UPS<OwnTag show={ups !== defaults.upsBatteryMonths} /></b>
              <small>ใช้คิด &quot;ครั้งถัดไป&quot; ตอนบันทึกเปลี่ยนแบตและตอนเพิ่ม UPS ใหม่ (แก้รายเครื่องได้) · เครื่องที่บันทึกไว้แล้วไม่เปลี่ยนตาม · ค่าเริ่มต้น {defaults.upsBatteryMonths} เดือน ({monthsLabel(defaults.upsBatteryMonths)})</small>
              {upsSample && upsNext && (
                <span className="nxpol-ex">
                  ตัวอย่างจากเครื่องจริง {upsSample.assetId}{upsSample.name ? ` ${upsSample.name}` : ""}: เปลี่ยนแบต <strong>{formatDate(new Date(upsSample.lastISO))}</strong> → ครั้งถัดไป <strong>{formatDate(new Date(upsNext))}</strong> ({monthsLabel(ups)})
                </span>
              )}
            </div>
            <div className="nxcfg-ctl">
              <NumStepper value={d.ups} min={POLICY_LIMITS.upsMonths.min} max={POLICY_LIMITS.upsMonths.max} label="รอบเปลี่ยนแบตเตอรี่ UPS (เดือน)" disabled={saving}
                onChange={(v) => setD((p) => ({ ...p, ups: v }))} />
              <span className="nxcfg-unit">เดือน</span>
              <ResetButton show={ups !== defaults.upsBatteryMonths} label="รอบเปลี่ยนแบต UPS" onClick={() => setD((p) => ({ ...p, ups: String(defaults.upsBatteryMonths) }))} />
            </div>
          </div>
        </section>
      </div>

      <section className="nx-card nx-still nxcfg-card">
        <div className="nxcfg-row" style={{ gridTemplateColumns: "minmax(0, 1fr)" }}>
          <div className="nxcfg-lab">
            <b>ค่าที่ไม่ได้อยู่ในหน้านี้</b>
            <small>อายุใช้งานต่อหมวด และเวลาทำการ/SLA เป็นนาที อยู่หน้าเดิมของมัน · ไม่เปิดให้แก้: กรอบเวลา PDPA (30 วัน / 72 ชั่วโมง) เพราะเป็นกฎหมาย · อัตรา VAT เพราะราคาที่บันทึกแบบรวม VAT ถูกคิดใหม่ทุกครั้ง เปลี่ยนแล้วรายการเก่าจะผิด · สีของ % SLA เพราะเส้นเขียวคือเป้า KPI ที่ตั้งได้อยู่แล้ว · รหัสฟอร์ม ISO และปีงบ</small>
          </div>
        </div>
        <nav className="nxpol-jump" aria-label="หน้าตั้งค่าที่เกี่ยวข้อง" style={{ padding: "0 0 16px" }}>
          <Link href="/settings/lifecycle">อายุใช้งานอุปกรณ์</Link>
          <Link href="/settings/service-desk">ตั้งค่า Service Desk</Link>
          <Link href="/kpi/settings">ตั้งค่า KPI</Link>
        </nav>
      </section>

      <SaveBar dirtyCount={dirtyCount} saving={saving} onSave={onSave} onUndo={() => { setD(base); setNewDay(""); setNewDayError(null); }} />
    </ConfigPage>
  );
}

