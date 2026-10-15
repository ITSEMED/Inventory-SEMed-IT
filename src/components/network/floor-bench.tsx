"use client";

import { useRef, useState } from "react";

/**
 * โหมดวัดความเร็วของผังอาคาร 3 มิติ (เฉพาะแอดมิน เปิดด้วย /network/floorplan?bench=1) — งานถัดไประดับ "Extreme", docs/handoff-floorplan-ultra.md ข้อ 1
 * หน้าจอแม่ถือสถานะของฉาก (ระดับ/กลางวัน-คืน/ฝน/หมุนกล้อง) แล้วรับค่าที่นี่ผ่าน onConfig · ที่นี่เก็บเวลาเฟรมจาก requestAnimationFrame
 * เบราว์เซอร์ปิด vsync ไม่ได้ → fps ติดเพดานจอ (60/144) ดูที่ p95 และจำนวนสะดุดแทน · เวลา GPU ต่อเฟรมยังไม่ได้วัด (ฉากไม่เปิด WebGL context ให้)
 */
export interface BenchConfig { tier: 0 | 1 | 2 | 3 | 4; night: boolean; rain: boolean; orbit: boolean }
interface Row { label: string; phase: "นิ่ง" | "หมุน"; fps: number; p50: number; p95: number; max: number; stutter: number }

const TIERS: [BenchConfig["tier"], string][] = [[0, "ปกติ"], [1, "Ultra A"], [2, "Ultra B"], [3, "Ultra C"], [4, "Extreme (ทดลอง)"]];
const SCENES: [string, Pick<BenchConfig, "night" | "rain">][] = [["กลางวัน", { night: false, rain: false }], ["กลางคืน", { night: true, rain: false }], ["ฝน", { night: false, rain: true }]];
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const quant = (a: number[], p: number) => a[Math.min(a.length - 1, Math.floor(a.length * p))] ?? 0;

/** เก็บเวลาเฟรมด้วย requestAnimationFrame เป็นเวลา ms แล้วสรุป */
function sample(ms: number, stop: () => boolean): Promise<Omit<Row, "label" | "phase">> {
  return new Promise((resolve) => {
    const dts: number[] = []; let last = 0, first = 0, end = 0;
    const tick = (t: number) => {
      if (!first) { first = t; end = t + ms; }
      if (last) dts.push(t - last);
      last = t;
      if (t < end && !stop()) requestAnimationFrame(tick);
      else {
        const s = [...dts].sort((a, b) => a - b), span = (t - first) / 1000;
        resolve({ fps: +(dts.length / (span || 1)).toFixed(1), p50: +quant(s, 0.5).toFixed(1), p95: +quant(s, 0.95).toFixed(1), max: +(s[s.length - 1] ?? 0).toFixed(0), stutter: dts.filter((d) => d > 25).length });
      }
    };
    requestAnimationFrame(tick);
  });
}

function gpuName(): string {
  try {
    const gl = document.createElement("canvas").getContext("webgl2"), ext = gl?.getExtension("WEBGL_debug_renderer_info");
    return gl && ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "ไม่ทราบ (เบราว์เซอร์ไม่บอกรุ่นการ์ดจอ)";
  } catch { return "ไม่ทราบ"; }
}

export function FloorBench({ onConfig, onClose, campus }: { onConfig: (c: BenchConfig | null) => void; onClose: () => void; /** ต้องอยู่มุมแคมปัสทั้งหมด (ไม่ได้เข้าอาคาร/ชั้น) ถึงเปิด Ultra ได้ */ campus: boolean }) {
  const [rows, setRows] = useState<Row[]>([]), [step, setStep] = useState(""), [running, setRunning] = useState(false), [copied, setCopied] = useState(false);
  const info = useRef<{ gpu: string; screen: string; dpr: number; hz: number } | null>(null);
  const abort = useRef(false);

  const start = async () => {
    abort.current = false; setRows([]); setRunning(true); setCopied(false);
    // อัตรารีเฟรชจอ = ระยะเฟรมกลาง (p50) ไม่ใช่ fps เฉลี่ย — วินาทีแรกหลังกดปุ่มหน้ายังวาดไม่นิ่ง (RTX 5060 Ti จอ 240 Hz เคยได้ 166)
    await wait(1000);
    const hz = await sample(2000, () => false);
    info.current = { gpu: gpuName(), screen: `${window.innerWidth}×${window.innerHeight}`, dpr: window.devicePixelRatio, hz: hz.p50 ? Math.round(1000 / hz.p50) : 0 };
    const total = TIERS.length * SCENES.length; let n = 0;
    for (const [tier, tierName] of TIERS) {
      for (const [sceneName, scene] of SCENES) {
        if (abort.current) break;
        n++; const label = `${tierName} · ${sceneName}`;
        setStep(`${n}/${total} ${label} — รอฉากพร้อม`);
        onConfig({ tier, ...scene, orbit: false });
        await wait(n === SCENES.length + 1 ? 10000 : 5000);
        if (abort.current) break;
        setStep(`${n}/${total} ${label} — วัดกล้องนิ่ง`);
        const still = await sample(4000, () => abort.current);
        setRows((r) => [...r, { label, phase: "นิ่ง", ...still }]);
        onConfig({ tier, ...scene, orbit: true });
        await wait(2000);
        setStep(`${n}/${total} ${label} — วัดกล้องหมุน`);
        const orbit = await sample(5000, () => abort.current);
        setRows((r) => [...r, { label, phase: "หมุน", ...orbit }]);
      }
    }
    onConfig(null); setRunning(false); setStep(abort.current ? "หยุดแล้ว" : "วัดครบแล้ว — กด \"คัดลอกผล\" แล้ววางในแชต");
  };

  const text = () => {
    const i = info.current;
    return [
      `การ์ดจอ: ${i?.gpu ?? "-"}`, `หน้าจอ: ${i?.screen ?? "-"} @${i?.dpr ?? 1}x · รีเฟรช ~${i?.hz ?? "-"} Hz · เบราว์เซอร์: ${navigator.userAgent.match(/(Chrome|Edg|Firefox)\/[\d.]+/)?.[0] ?? "-"}`,
      "| ระดับ · ฉาก | กล้อง | fps | p50 ms | p95 ms | max ms | สะดุด >25ms |", "|---|---|---|---|---|---|---|",
      ...rows.map((r) => `| ${r.label} | ${r.phase} | ${r.fps} | ${r.p50} | ${r.p95} | ${r.max} | ${r.stutter} |`),
    ].join("\n");
  };
  const copy = async () => { try { await navigator.clipboard.writeText(text()); setCopied(true); } catch { setStep("คัดลอกไม่ได้ — เลือกข้อความในตารางแล้วคัดลอกเอง"); } };

  return (
    <div role="dialog" aria-label="โหมดวัดความเร็วผังอาคาร 3 มิติ" style={{ position: "fixed", right: 16, bottom: 16, zIndex: 60, width: "min(560px, calc(100vw - 32px))", maxHeight: "70vh", overflow: "auto", padding: 16, borderRadius: 12, background: "hsl(var(--card))", color: "hsl(var(--foreground))", border: "1px solid hsl(var(--border))", boxShadow: "0 8px 32px rgb(0 0 0 / 0.35)", font: "13px/1.5 var(--font-geist, system-ui), sans-serif" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <b style={{ fontSize: 15 }}>วัดความเร็วผัง 3 มิติ</b>
        <button type="button" onClick={() => { abort.current = true; onConfig(null); onClose(); }} style={{ minHeight: 44, minWidth: 44 }} aria-label="ปิดโหมดวัด">✕</button>
      </div>
      <p style={{ margin: "8px 0" }}>วัดทุกระดับ (ปกติ · Ultra A/B/C · Extreme) × กลางวัน/กลางคืน/ฝน อย่างละ ~10 วินาที รวม ~3 นาที · อย่าสลับแท็บหรือแตะเมาส์ระหว่างวัด · ต้องอยู่มุมแคมปัส (ไม่ได้เข้าอาคาร)</p>
      {!campus && <p style={{ margin: "8px 0", color: "hsl(var(--destructive))" }}>ตอนนี้เข้าอาคารหรือชั้นอยู่ — กลับมุมแคมปัสก่อน ไม่งั้น Ultra จะไม่ทำงานและผลวัดไม่ตรง</p>}
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" disabled={running || !campus} onClick={start} style={{ minHeight: 44, padding: "0 16px", fontWeight: 600 }}>{running ? "กำลังวัด…" : rows.length ? "วัดใหม่" : "เริ่มวัด"}</button>
        {running && <button type="button" onClick={() => { abort.current = true; }} style={{ minHeight: 44, padding: "0 16px" }}>หยุด</button>}
        {rows.length > 0 && <button type="button" onClick={copy} style={{ minHeight: 44, padding: "0 16px" }}>{copied ? "คัดลอกแล้ว" : "คัดลอกผล"}</button>}
        <span aria-live="polite">{step}</span>
      </div>
      {rows.length > 0 && (
        <table style={{ width: "100%", marginTop: 12, borderCollapse: "collapse", fontVariantNumeric: "tabular-nums" }}>
          <thead><tr>{["ระดับ · ฉาก", "กล้อง", "fps", "p50", "p95", "max", "สะดุด"].map((h) => <th key={h} style={{ textAlign: "left", padding: "4px 6px", borderBottom: "1px solid hsl(var(--border))" }}>{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}><td style={{ padding: "3px 6px" }}>{r.label}</td><td style={{ padding: "3px 6px" }}>{r.phase}</td><td style={{ padding: "3px 6px" }}>{r.fps}</td><td style={{ padding: "3px 6px" }}>{r.p50}</td><td style={{ padding: "3px 6px" }}>{r.p95}</td><td style={{ padding: "3px 6px" }}>{r.max}</td><td style={{ padding: "3px 6px" }}>{r.stutter}</td></tr>)}</tbody>
        </table>
      )}
    </div>
  );
}
