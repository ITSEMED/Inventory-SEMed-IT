"use client";

import { useEffect, useState, useTransition } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { NX_DLG } from "@/styles/nx-fonts";
import { saveReplacementConfig } from "@/lib/actions/budget-replacement";
import { DEFAULT_USEFUL_LIFE } from "@/lib/lifecycle/config";
import type { ReplacementConfig } from "@/lib/lifecycle/replacement.pure";

/** ชื่อหมวดอุปกรณ์ (CLAUDE.md ตาราง Asset Categories) — หมวดที่ไม่ได้นับก็ต้องแสดงให้เลือกเปิดกลับได้ */
const CATEGORY_NAMES: Record<string, string> = {
  "01": "คอมพิวเตอร์", "02": "จอมอนิเตอร์", "03": "คีย์บอร์ด/เมาส์", "04": "อุปกรณ์เสริม", "05": "เครื่องสำรองไฟ",
  "06": "โทรศัพท์ตั้งโต๊ะ", "07": "แท็บเล็ต", "08": "โทรทัศน์", "09": "โทรศัพท์มือถือ", "10": "Access Control",
  "11": "Access Point", "12": "กล้องวงจรปิด", "13": "อุปกรณ์เครือข่าย", "14": "เครื่องพิมพ์", "15": "ซอฟต์แวร์",
};
const CODES = Object.keys(CATEGORY_NAMES).sort();
const WEIGHTS: [keyof ReplacementConfig["weights"], string][] = [
  ["age", "อายุเทียบเกณฑ์ (สูงสุด)"], ["warranty", "หมดประกัน"], ["repair", "ค่าซ่อมสะสม ≥30% ของราคา"], ["disk", "ดิสก์ไม่ปกติ"],
];

const inputCls = "h-11 w-full min-w-0 rounded-lg border border-border bg-card px-3 text-sm tabular-nums text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-60";
const num = (s: string) => { const n = Number(s.replace(/,/g, "")); return Number.isFinite(n) && n >= 0 ? n : null; };

type Draft = {
  include: Set<string>;
  life: Record<string, string>;
  warr: Record<string, string>;
  price: Record<string, string>;
  weights: Record<string, string>;
  cut: { replace: string; watch: string };
};

function toDraft(config: ReplacementConfig, usefulLife: Record<string, number>): Draft {
  return {
    include: new Set(config.include),
    life: Object.fromEntries(CODES.map((c) => [c, String(usefulLife[c] ?? DEFAULT_USEFUL_LIFE[c] ?? 5)])),
    warr: Object.fromEntries(CODES.map((c) => [c, String(config.warrantyYears[c] ?? 1)])),
    price: Object.fromEntries(Object.entries(config.standardPrice).map(([k, v]) => [k, String(v)])),
    weights: Object.fromEntries(Object.entries(config.weights).map(([k, v]) => [k, String(v)])),
    cut: { replace: String(config.cut.replace), watch: String(config.cut.watch) },
  };
}

const priceLabel = (k: string) => { const [c, t] = k.split("|"); return `${CATEGORY_NAMES[c] ?? c}${t ? ` · ${t}` : " (ทุกชนิด)"}`; };

export function ReplacementConfigDialog(props: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  canEdit: boolean;
  config: ReplacementConfig;
  usefulLife: Record<string, number>;
  medians: Record<string, number>;
}) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(props.config, props.usefulLife));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTx] = useTransition();
  useEffect(() => { if (props.open) { setDraft(toDraft(props.config, props.usefulLife)); setError(null); } }, [props.open, props.config, props.usefulLife]);

  // ชนิดที่มีราคากลางในทะเบียน + ที่เคยตั้งเอง — ช่องว่าง = ใช้ราคากลาง
  const priceKeys = [...new Set([...Object.keys(props.medians), ...Object.keys(props.config.standardPrice)])]
    .filter((k) => draft.include.has(k.split("|")[0]))
    .sort();
  const missingCats = [...draft.include].filter((c) => !priceKeys.some((k) => k.split("|")[0] === c)).sort();

  const ro = !props.canEdit;
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  function save() {
    const usefulLife: Record<string, number> = {};
    for (const c of CODES) { const n = num(draft.life[c]); if (n == null || n < 1) return setError(`อายุใช้งานของ${CATEGORY_NAMES[c]}ต้องเป็นตัวเลขตั้งแต่ 1 ปี`); usefulLife[c] = Math.floor(n); }
    const warrantyYears: Record<string, number> = {};
    for (const c of CODES) { const n = num(draft.warr[c]); if (n == null) return setError(`ระยะประกันของ${CATEGORY_NAMES[c]}ต้องเป็นตัวเลข`); warrantyYears[c] = n; }
    const standardPrice: Record<string, number> = {};
    for (const [k, v] of Object.entries(draft.price)) { if (!v.trim()) continue; const n = num(v); if (n == null) return setError(`ราคาของ ${priceLabel(k)} ต้องเป็นตัวเลข`); if (n > 0) standardPrice[k] = n; }
    const w = Object.fromEntries(WEIGHTS.map(([k]) => [k, num(draft.weights[k] ?? "")]));
    if (Object.values(w).some((n) => n == null)) return setError("น้ำหนักคะแนนต้องเป็นตัวเลข");
    const cutR = num(draft.cut.replace), cutW = num(draft.cut.watch);
    if (cutR == null || cutW == null) return setError("เกณฑ์คะแนนต้องเป็นตัวเลข");
    if (draft.include.size === 0) return setError("ต้องนับอย่างน้อย 1 หมวด");
    setError(null);
    startTx(async () => {
      const res = await saveReplacementConfig({
        usefulLife,
        config: {
          include: [...draft.include].sort(), warrantyYears, standardPrice,
          weights: w as ReplacementConfig["weights"], cut: { replace: cutR, watch: cutW },
        },
      });
      if (res.ok) props.onSaved(); else setError(res.error ?? "บันทึกไม่สำเร็จ");
    });
  }

  return (
    <Dialog open={props.open} onOpenChange={(v) => !v && props.onClose()}>
      <DialogContent className={`${NX_DLG} max-w-2xl`}>
        <DialogHeader>
          <DialogTitle>ตั้งเกณฑ์การเปลี่ยนเครื่อง</DialogTitle>
          <DialogDescription>
            อายุใช้งานเป็นค่าเดียวกับรายงานวงจรชีวิตอุปกรณ์ แก้ที่นี่ = แก้ที่นั่นด้วย{ro ? " · ดูได้อย่างเดียว แก้ได้เฉพาะผู้ดูแลระบบ" : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="grid max-h-[60vh] grid-cols-1 gap-5 overflow-y-auto pr-1 text-sm">
          <section>
            <h3 className="font-medium">หมวดที่นับ</h3>
            <p className="text-[13px] text-muted-foreground">คีย์บอร์ด/เมาส์ อุปกรณ์เสริม และซอฟต์แวร์ ไม่นับตั้งแต่แรก (ของราคาต่ำ ไม่ใช่งบลงทุน)</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {CODES.map((c) => (
                <label key={c} className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-border px-3.5">
                  <input type="checkbox" className="h-4 w-4" disabled={ro} checked={draft.include.has(c)}
                    onChange={(e) => { const n = new Set(draft.include); if (e.target.checked) n.add(c); else n.delete(c); set("include", n); }} />
                  {CATEGORY_NAMES[c]}
                </label>
              ))}
            </div>
          </section>

          <section>
            <h3 className="font-medium">อายุใช้งานและระยะประกัน <span className="font-normal text-muted-foreground">(ปี)</span></h3>
            <table className="mt-2 w-full border-collapse">
              <thead><tr className="text-left text-[13px] text-muted-foreground"><th className="py-1.5 pr-2 font-normal">หมวด</th><th className="py-1.5 pr-2 font-normal">อายุที่ควรเปลี่ยน</th><th className="py-1.5 font-normal">ระยะประกันปกติ</th></tr></thead>
              <tbody>
                {CODES.map((c) => (
                  <tr key={c} className="border-t border-border">
                    <td className="py-1.5 pr-2">{CATEGORY_NAMES[c]}</td>
                    <td className="py-1.5 pr-2"><input className={inputCls} inputMode="numeric" disabled={ro} aria-label={`อายุที่ควรเปลี่ยน ${CATEGORY_NAMES[c]}`} value={draft.life[c]} onChange={(e) => set("life", { ...draft.life, [c]: e.target.value })} /></td>
                    <td className="py-1.5"><input className={inputCls} inputMode="decimal" disabled={ro} aria-label={`ระยะประกัน ${CATEGORY_NAMES[c]}`} value={draft.warr[c]} onChange={(e) => set("warr", { ...draft.warr, [c]: e.target.value })} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section>
            <h3 className="font-medium">ราคามาตรฐานเครื่องใหม่ <span className="font-normal text-muted-foreground">(บาท · เว้นว่าง = ใช้ราคากลางในทะเบียน)</span></h3>
            <table className="mt-2 w-full border-collapse">
              <tbody>
                {[...priceKeys, ...missingCats].map((k) => (
                  <tr key={k} className="border-t border-border">
                    <td className="py-1.5 pr-2">{priceLabel(k)}</td>
                    <td className="py-1.5"><input className={inputCls} inputMode="numeric" disabled={ro} aria-label={`ราคามาตรฐาน ${priceLabel(k)}`}
                      placeholder={props.medians[k] ? `ราคากลาง ${Math.round(props.medians[k]).toLocaleString("en-US")}` : "ยังไม่ตั้ง"}
                      value={draft.price[k] ?? ""} onChange={(e) => set("price", { ...draft.price, [k]: e.target.value })} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section>
            <h3 className="font-medium">น้ำหนักคะแนน</h3>
            <table className="mt-2 w-full border-collapse">
              <tbody>
                {WEIGHTS.map(([k, label]) => (
                  <tr key={k} className="border-t border-border">
                    <td className="py-1.5 pr-2">{label}</td>
                    <td className="py-1.5"><input className={inputCls} inputMode="numeric" disabled={ro} aria-label={`น้ำหนัก ${label}`} value={draft.weights[k] ?? ""} onChange={(e) => set("weights", { ...draft.weights, [k]: e.target.value })} /></td>
                  </tr>
                ))}
                <tr className="border-t border-border">
                  <td className="py-1.5 pr-2">“ควรเปลี่ยน” เมื่อคะแนนตั้งแต่</td>
                  <td className="py-1.5"><input className={inputCls} inputMode="numeric" disabled={ro} aria-label="เกณฑ์ควรเปลี่ยน" value={draft.cut.replace} onChange={(e) => set("cut", { ...draft.cut, replace: e.target.value })} /></td>
                </tr>
                <tr className="border-t border-border">
                  <td className="py-1.5 pr-2">“เฝ้าดู” เมื่อคะแนนตั้งแต่</td>
                  <td className="py-1.5"><input className={inputCls} inputMode="numeric" disabled={ro} aria-label="เกณฑ์เฝ้าดู" value={draft.cut.watch} onChange={(e) => set("cut", { ...draft.cut, watch: e.target.value })} /></td>
                </tr>
              </tbody>
            </table>
          </section>
        </div>

        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        <DialogFooter>
          <Button variant="ghost" onClick={props.onClose} disabled={pending}>{ro ? "ปิด" : "ยกเลิก"}</Button>
          {!ro && <Button variant="primary" loading={pending} onClick={save}>บันทึกเกณฑ์</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
