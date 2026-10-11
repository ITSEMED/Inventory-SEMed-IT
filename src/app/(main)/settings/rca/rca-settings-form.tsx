"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, X } from "lucide-react";
import { usePageExitGuard } from "@/hooks/use-page-exit-guard";
import { saveRcaSettings } from "@/lib/actions/rca-settings";
import { DEFAULT_RCA_SETTINGS, RCA_LIMITS, type RcaSettings } from "@/lib/rca/rca.pure";
import { ConfigPage, NumStepper, SaveBar, clampInt } from "@/components/settings/nx-config-parts";

// ช่วงเดียวกับที่ parseRcaSettings (rca.pure.ts) ปัดค่าให้ตอนอ่าน — ค่าที่พิมพ์นอกช่วงถูกปัดเมื่อออกจากช่อง
const RANGE = { count: [2, 20], window: [30, 730], watch: [7, 730], rpn: [20, 1000] } as const;
type NumKey = keyof typeof RANGE;
type Values = { cats: string[] } & Record<NumKey, string>;

const toValues = (s: RcaSettings): Values => ({
  cats: s.fishboneCategories, count: String(s.repeatMinCount), window: String(s.repeatWindowDays),
  watch: String(s.recurrenceWatchDays), rpn: String(s.fmeaRpnThreshold),
});

/** เกณฑ์เขียนเป็นประโยคเติมตัวเลข (อ่านแล้วรู้เลยว่าเกณฑ์หมายถึงอะไร) · หมวดก้างปลาเป็นป้ายเพิ่ม/เอาออก (เดิมเป็นกล่องข้อความบรรทัดละหมวด) */
export function RcaSettingsForm({ settings }: { settings: RcaSettings }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [base, setBase] = useState<Values>(() => toValues(settings));
  const [v, setV] = useState<Values>(() => toValues(settings));
  const [newCat, setNewCat] = useState("");

  const num = (k: NumKey) => clampInt(v[k], RANGE[k][0], RANGE[k][1]);
  const baseNum = (k: NumKey) => clampInt(base[k], RANGE[k][0], RANGE[k][1]);
  const dirtyCount = (Object.keys(RANGE) as NumKey[]).filter((k) => num(k) !== baseNum(k)).length + (v.cats.join("\n") !== base.cats.join("\n") ? 1 : 0);
  const dialog = usePageExitGuard(dirtyCount > 0);
  const d = DEFAULT_RCA_SETTINGS;

  const stepper = (k: NumKey, label: string) => (
    <NumStepper value={v[k]} min={RANGE[k][0]} max={RANGE[k][1]} label={label} disabled={pending} onChange={(val) => setV((p) => ({ ...p, [k]: val }))} />
  );
  const full = v.cats.length >= RCA_LIMITS.maxFishboneCategories;

  function addCat() {
    const name = newCat.trim().slice(0, RCA_LIMITS.maxCategoryName);
    if (!name || full) return;
    if (v.cats.includes(name)) { toast.error(`มีหมวด “${name}” อยู่แล้ว`); return; }
    setV((p) => ({ ...p, cats: [...p.cats, name] }));
    setNewCat("");
  }

  function save() {
    start(async () => {
      const r = await saveRcaSettings({
        fishboneCategories: v.cats, repeatMinCount: num("count"), repeatWindowDays: num("window"),
        recurrenceWatchDays: num("watch"), fmeaRpnThreshold: num("rpn"),
      });
      if (!r.ok) { toast.error(r.error); return; }
      const clean: Values = { cats: v.cats, count: String(num("count")), window: String(num("window")), watch: String(num("watch")), rpn: String(num("rpn")) };
      setV(clean); setBase(clean);
      toast.success("บันทึกตั้งค่าแล้ว");
      router.refresh();
    });
  }

  return (
    <ConfigPage title="ตั้งค่า RCA / CAPA / FMEA" sub="หมวดก้างปลา และเกณฑ์ที่ระบบใช้แนะนำให้เปิดเรื่อง RCA">
      <div className="nxcfg-sec">
        <h2>เกณฑ์</h2>
        <section className="nx-card nx-still nxcfg-card">
          <div className="nxcfg-say">
            เครื่องเดียวกันถูกซ่อมตั้งแต่ {stepper("count", "จำนวนครั้ง")} ครั้ง ภายใน {stepper("window", "ช่วงวัน")} วัน ระบบจะแนะนำให้เปิดเรื่อง RCA
            <small>ค่าเริ่มต้น {d.repeatMinCount} ครั้ง ภายใน {d.repeatWindowDays} วัน · ตั้งได้ {RANGE.count[0]}–{RANGE.count[1]} ครั้ง และ {RANGE.window[0]}–{RANGE.window[1]} วัน</small>
          </div>
          <div className="nxcfg-say">
            หลังปิดเรื่อง เฝ้าดูต่ออีก {stepper("watch", "จำนวนวันที่เฝ้าดูหลังปิดเรื่อง")} วัน ถ้าเครื่องเดิมถูกซ่อมอีกจะแจ้งว่าเกิดซ้ำ
            <small>ค่าเริ่มต้น {d.recurrenceWatchDays} วัน · ตั้งได้ {RANGE.watch[0]}–{RANGE.watch[1]} วัน</small>
          </div>
          <div className="nxcfg-say">
            FMEA ถือว่าความเสี่ยงสูงเมื่อ RPN ตั้งแต่ {stepper("rpn", "เกณฑ์ RPN ความเสี่ยงสูง")}
            <small>RPN = ความรุนแรง × โอกาสเกิด × การตรวจพบ (สูงสุด 1000) · ค่าเริ่มต้น {d.fmeaRpnThreshold}</small>
          </div>
        </section>
      </div>

      <div className="nxcfg-sec">
        <h2>หมวดก้างปลา · {v.cats.length} หมวด</h2>
        <section className="nx-card nx-still nxcfg-card">
          <div className="nxcfg-chips">
            {v.cats.map((c) => (
              <span key={c} className="nxcfg-chip">
                {c}
                {/* ต้องเหลืออย่างน้อย 1 หมวด — หมวดสุดท้ายเอาออกไม่ได้ */}
                <button type="button" aria-label={`เอาหมวด ${c} ออก`} disabled={pending || v.cats.length <= 1} onClick={() => setV((p) => ({ ...p, cats: p.cats.filter((x) => x !== c) }))}>
                  <X aria-hidden="true" />
                </button>
              </span>
            ))}
          </div>
          <form className="nxcfg-add" onSubmit={(e) => { e.preventDefault(); addCat(); }}>
            <input className="nxcfg-in" value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="ชื่อหมวดใหม่" aria-label="ชื่อหมวดใหม่" maxLength={RCA_LIMITS.maxCategoryName} disabled={pending || full} />
            <button type="submit" className="nxr-btn" disabled={pending || full || !newCat.trim()}><Plus aria-hidden="true" />เพิ่มหมวด</button>
          </form>
          <p className="nxcfg-note" style={{ paddingBottom: 16 }}>
            ใช้เป็นหมวดเริ่มต้นของเรื่องใหม่ · เรื่องเก่าที่มีหมวดอื่นอยู่แล้วไม่ถูกลบ · มีได้ 1–{RCA_LIMITS.maxFishboneCategories} หมวด
          </p>
        </section>
      </div>

      <SaveBar dirtyCount={dirtyCount} saving={pending} onSave={save} onUndo={() => setV(base)} />
      {dialog}
    </ConfigPage>
  );
}
