"use client";

/**
 * InventoryHud — กรอบ/พื้นหลังธีมเทอร์มินัล (NOC dashboard) สำหรับหน้า login
 *
 * ใช้เป็น "กรอบนอก" วางไว้ข้างหลัง <TerminalLogin /> เดิม:
 *
 *   <InventoryHud />                          // z-index 40 (พื้นหลัง)
 *   <TerminalLogin ... rootTransparent />     // z-index 60 (ตัวเทอร์มินัลจริง)
 *
 * สำคัญ: ให้ tl-root ของ TerminalLogin พื้นหลังโปร่ง (background:"transparent")
 * เพื่อให้ HUD ด้านหลังทะลุขึ้นมาเห็นรอบ ๆ หน้าต่างเทอร์มินัล — และลบ/คงกลอว์
 * สองก้อนใน TerminalLogin ก็ได้ (HUD มี ambient glow ให้แล้ว)
 *
 * หรือจะส่งเทอร์มินัลเป็น children ให้มาวางกลางจอก็ได้:
 *   <InventoryHud><MyTerminal /></InventoryHud>
 *
 * ทุกค่าเป็น telemetry จำลองที่ไหลต่อเนื่องแบบสมูท (random-walk + easing),
 * sparkline สตรีมมิ่ง, uptime/นาฬิกาเดินจริง, event log ไหลเข้าเรื่อย ๆ
 */

import { useEffect, useRef } from "react";

const MONO = "var(--font-plex-mono), ui-monospace, Menlo, monospace";

export interface InventoryHudProps {
  /** z-index ของกรอบ (ควรต่ำกว่าเทอร์มินัล) — ค่าเริ่มต้น 40 */
  zIndex?: number;
  /** ปิดอนิเมชันทั้งหมด (เคารพ prefers-reduced-motion) */
  reduced?: boolean;
  /** เทอร์มินัลหรือเนื้อหาที่จะวางกลางจอ (ไม่จำเป็น) */
  children?: React.ReactNode;
}

type Metric = { v: number; t: number; hist: number[] };

const STYLE = `
@keyframes icLed{0%,100%{opacity:1}50%{opacity:.22}}
@keyframes icMarquee{from{transform:translateX(0)}to{transform:translateX(-50%)}}
@keyframes icRadar{to{transform:rotate(360deg)}}
@keyframes icNode{0%,100%{box-shadow:0 0 0 0 rgba(126,240,168,.5)}50%{box-shadow:0 0 0 5px rgba(126,240,168,0)}}
@keyframes icEvIn{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:translateY(0)}}
.ic-card{position:absolute;border:1px solid rgba(52,214,122,.16);border-radius:9px;background:rgba(2,12,7,.62);z-index:3;backdrop-filter:blur(2px)}
.ic-lbl{font-family:${MONO};font-size:9.5px;letter-spacing:2px;color:rgba(126,240,168,.5)}
`;

const HEAD_LED =
  '<span style="width:8px;height:8px;border-radius:50%;background:#34d67a;box-shadow:0 0 6px #34d67a;animation:icLed 1.6s infinite"></span>';

/** มาร์กอัป HUD ทั้งหมด (ยกเว้นตัวเทอร์มินัล) — ฉีดครั้งเดียว แล้วให้ JS อัปเดตค่าผ่าน class */
const HUD_HTML = `
<div style="position:absolute;inset:0;background-image:linear-gradient(rgba(52,214,122,.045) 1px,transparent 1px),linear-gradient(90deg,rgba(52,214,122,.045) 1px,transparent 1px);background-size:40px 40px"></div>

<div style="position:absolute;left:0;right:0;top:0;padding:10px 22px;font-family:${MONO};font-size:11.5px;letter-spacing:.5px;color:rgba(126,240,168,.55);border-bottom:1px solid rgba(52,214,122,.12);display:flex;align-items:center;gap:20px;z-index:4;background:rgba(2,10,6,.55)">
  <span style="display:flex;align-items:center;gap:6px">${HEAD_LED}NODE-01</span>
  <span style="display:flex;align-items:center;gap:6px">${HEAD_LED}NODE-02</span>
  <span style="display:flex;align-items:center;gap:6px"><span style="width:8px;height:8px;border-radius:50%;background:#a3e635;box-shadow:0 0 6px #a3e635;animation:icLed 1.9s infinite .8s"></span>DB</span>
  <span style="opacity:.35">·</span>
  <span>CPU <b class="lv-cpu" style="color:#a3e635">42%</b></span>
  <span>MEM <b class="lv-mem" style="color:#a3e635">61%</b></span>
  <span style="display:flex;align-items:center;gap:6px;margin-left:auto">◈ <span style="color:#7ef0a8">SECURE</span> · <b class="lv-threat" style="color:#dcfce7">0</b> threats · scanned <b class="lv-scan" style="color:rgba(126,240,168,.6)">0</b></span>
  <span style="opacity:.35">·</span>
  <span>UPTIME <b class="lv-uptime" style="color:#dcfce7">128d 04:12:33</b></span>
  <span style="display:flex;align-items:center;gap:6px"><span style="width:6px;height:6px;border-radius:50%;background:#34d67a;box-shadow:0 0 6px #34d67a;animation:icLed 1s infinite"></span><b class="lv-clock" style="color:#dcfce7">00:00:00</b></span>
  <span style="opacity:.35">·</span>
  <span>REQ/s <b class="lv-req" style="color:#dcfce7">1,480</b></span>
</div>

<div class="ic-card" style="left:24px;top:62px;width:198px;padding:11px 13px 10px">
  <div class="ic-lbl" style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px">CPU LOAD<b class="lv-cpu" style="font-size:15px;color:#a3e635;letter-spacing:0;text-shadow:0 0 8px rgba(163,230,53,.3)">42%</b></div>
  <canvas class="spark" data-metric="cpu" data-color="126,240,168" width="172" height="40" style="width:172px;height:40px;display:block"></canvas>
  <div style="display:flex;align-items:flex-end;gap:3px;height:22px;margin-top:7px">
    ${Array.from({ length: 8 }).map(() => '<span class="lv-core" style="flex:1;background:rgba(126,240,168,.45);border-radius:1px;height:13px"></span>').join("")}
  </div>
  <div style="font-family:${MONO};font-size:8px;letter-spacing:1px;color:rgba(126,240,168,.3);margin-top:4px">PER-CORE · 8×</div>
</div>

<div class="ic-card" style="left:24px;top:204px;width:198px;padding:13px;display:flex;align-items:center;gap:14px">
  <div class="lv-memring" style="width:58px;height:58px;border-radius:50%;background:conic-gradient(#7ef0a8 220deg,rgba(52,214,122,.14) 0);display:flex;align-items:center;justify-content:center;flex:none">
    <div style="width:42px;height:42px;border-radius:50%;background:#03110b;display:flex;align-items:center;justify-content:center;font-family:${MONO};font-size:12px"><span class="lv-mem" style="color:#a3e635">61%</span></div>
  </div>
  <div class="ic-lbl" style="line-height:1.7">MEMORY<br><span style="color:#dcfce7;letter-spacing:0"><b class="lv-memgb">19.4</b> / 32</span><br><span style="color:rgba(126,240,168,.3);font-size:8px">GB · DDR5</span></div>
</div>

<div class="ic-card" style="left:24px;top:306px;width:198px;padding:11px 13px">
  <div class="ic-lbl" style="margin-bottom:9px">THERMALS</div>
  <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;font-family:${MONO};font-size:9.5px;color:rgba(126,240,168,.55)"><span style="width:26px">CPU</span><span style="flex:1;height:6px;border-radius:3px;background:rgba(52,214,122,.14);overflow:hidden"><span class="lv-tcpu-bar" style="display:block;height:100%;width:48%;background:linear-gradient(90deg,#34d67a,#a3e635)"></span></span><span style="color:#dcfce7;width:34px;text-align:right"><b class="lv-tcpu">58</b>°C</span></div>
  <div style="display:flex;align-items:center;gap:8px;font-family:${MONO};font-size:9.5px;color:rgba(126,240,168,.55)"><span style="width:26px">AMB</span><span style="flex:1;height:6px;border-radius:3px;background:rgba(52,214,122,.14);overflow:hidden"><span class="lv-tamb-bar" style="display:block;height:100%;width:30%;background:linear-gradient(90deg,#34d67a,#7ef0a8)"></span></span><span style="color:#dcfce7;width:34px;text-align:right"><b class="lv-tamb">24</b>°C</span></div>
</div>

<div class="ic-card" style="left:24px;top:404px;width:198px;padding:11px 13px 12px">
  <div class="ic-lbl" style="display:flex;justify-content:space-between;margin-bottom:8px">SITE MAP<span style="letter-spacing:0;color:rgba(126,240,168,.35)">3 sites · linked</span></div>
  <div style="position:relative;height:104px;border-radius:6px;overflow:hidden;background:rgba(2,20,12,.5);border:1px solid rgba(52,214,122,.1)">
    <div style="position:absolute;inset:0;background-image:linear-gradient(rgba(52,214,122,.06) 1px,transparent 1px),linear-gradient(90deg,rgba(52,214,122,.06) 1px,transparent 1px);background-size:20px 20px"></div>
    <div style="position:absolute;left:50%;top:52%;width:150px;height:150px;transform:translate(-50%,-50%);border-radius:50%;overflow:hidden;-webkit-mask:radial-gradient(circle,#000 0%,#000 46%,transparent 70%);mask:radial-gradient(circle,#000 0%,#000 46%,transparent 70%)"><div style="position:absolute;inset:0;border-radius:50%;background:conic-gradient(from 0deg,rgba(126,240,168,.3),rgba(126,240,168,.02) 20%,transparent 42%);animation:icRadar 6s linear infinite"></div></div>
    <svg viewBox="0 0 172 104" width="100%" height="104" style="position:absolute;inset:0" preserveAspectRatio="none">
      <line x1="34" y1="66" x2="132" y2="30" stroke="rgba(126,240,168,.28)" stroke-width="1"/>
      <line x1="34" y1="66" x2="118" y2="82" stroke="rgba(126,240,168,.28)" stroke-width="1"/>
      <line x1="132" y1="30" x2="118" y2="82" stroke="rgba(126,240,168,.18)" stroke-width="1" stroke-dasharray="3 3"/>
      <circle r="2.4" fill="#a3e635"><animateMotion dur="2.4s" repeatCount="indefinite" path="M34,66 L132,30"/></circle>
      <circle r="2.4" fill="#7ef0a8"><animateMotion dur="3s" repeatCount="indefinite" path="M34,66 L118,82"/></circle>
    </svg>
    <div style="position:absolute;left:34px;top:66px;transform:translate(-50%,-50%);width:8px;height:8px;border-radius:50%;background:#a3e635;box-shadow:0 0 8px #a3e635;animation:icNode 2s infinite"></div>
    <div style="position:absolute;left:132px;top:30px;transform:translate(-50%,-50%);width:7px;height:7px;border-radius:50%;background:#7ef0a8;box-shadow:0 0 7px #7ef0a8;animation:icNode 2.4s infinite .5s"></div>
    <div style="position:absolute;left:118px;top:82px;transform:translate(-50%,-50%);width:7px;height:7px;border-radius:50%;background:#7ef0a8;box-shadow:0 0 7px #7ef0a8;animation:icNode 2.8s infinite 1s"></div>
    <span style="position:absolute;left:34px;top:66px;transform:translate(-50%,10px);font-family:${MONO};font-size:7.5px;color:rgba(126,240,168,.7)">HQ</span>
    <span style="position:absolute;left:132px;top:30px;transform:translate(-50%,-14px);font-family:${MONO};font-size:7.5px;color:rgba(126,240,168,.55)">SITE-02</span>
    <span style="position:absolute;left:118px;top:82px;transform:translate(-50%,10px);font-family:${MONO};font-size:7.5px;color:rgba(126,240,168,.55)">SITE-03</span>
  </div>
</div>

<div class="ic-card" style="right:24px;top:62px;width:198px;padding:11px 13px 12px">
  <div class="ic-lbl" style="display:flex;justify-content:space-between;margin-bottom:7px">NETWORK I/O<span style="letter-spacing:0;color:rgba(126,240,168,.35)">eth0</span></div>
  <div style="display:flex;align-items:center;gap:7px;font-family:${MONO};font-size:9px;color:#a3e635;margin-bottom:2px">↑ IN<span style="margin-left:auto;color:#dcfce7"><b class="lv-netin">1.2</b> Gbps</span></div>
  <canvas class="spark" data-metric="netIn" data-color="163,230,53" width="172" height="26" style="width:172px;height:26px;display:block"></canvas>
  <div style="display:flex;align-items:center;gap:7px;font-family:${MONO};font-size:9px;color:#7ef0a8;margin:6px 0 2px">↓ OUT<span style="margin-left:auto;color:#dcfce7"><b class="lv-netout">880</b> Mbps</span></div>
  <canvas class="spark" data-metric="netOut" data-color="126,240,168" width="172" height="26" style="width:172px;height:26px;display:block"></canvas>
</div>

<div class="ic-card" style="right:24px;top:214px;width:198px;padding:11px 13px">
  <div class="ic-lbl" style="display:flex;justify-content:space-between;margin-bottom:9px">DISK I/O<span style="letter-spacing:0;font-size:9px"><span style="color:#7ef0a8">R <b class="lv-diskr">40</b></span> <span style="color:#a3e635">W <b class="lv-diskw">24</b></span> <span style="color:rgba(126,240,168,.35)">MB/s</span></span></div>
  <div style="display:flex;align-items:flex-end;gap:4px;height:36px">
    ${Array.from({ length: 8 }).map((_, i) => `<span class="lv-disk" style="flex:1;height:18px;background:rgba(${i % 2 ? "163,230,53" : "126,240,168"},.5);border-radius:1px"></span>`).join("")}
  </div>
</div>

<div class="ic-card" style="right:24px;top:316px;width:198px;padding:11px 13px 10px">
  <div class="ic-lbl" style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px">LATENCY<span style="letter-spacing:0;color:#dcfce7"><b class="lv-lat">18</b>ms · p95 <b class="lv-p95">30</b></span></div>
  <canvas class="spark" data-metric="lat" data-color="126,240,168" width="172" height="34" style="width:172px;height:34px;display:block"></canvas>
</div>

<div class="ic-card" style="right:24px;top:404px;width:198px;padding:11px 13px 10px">
  <div class="ic-lbl" style="display:flex;justify-content:space-between;margin-bottom:7px">LIVE EVENT LOG<span style="letter-spacing:0;color:#34d67a;display:flex;align-items:center;gap:4px"><span style="width:5px;height:5px;border-radius:50%;background:#34d67a;box-shadow:0 0 5px #34d67a;animation:icLed 1s infinite"></span>live</span></div>
  <div class="lv-evlog" style="height:96px;overflow:hidden;display:flex;flex-direction:column;justify-content:flex-end;gap:3px;font-family:${MONO};font-size:9.5px;line-height:1.4;-webkit-mask:linear-gradient(transparent,#000 24%);mask:linear-gradient(transparent,#000 24%)"></div>
</div>

<div style="position:absolute;left:0;right:0;bottom:0;height:28px;overflow:hidden;border-top:1px solid rgba(52,214,122,.12);background:rgba(2,10,6,.6);z-index:3;display:flex;align-items:center">
  <div style="white-space:nowrap;font-family:${MONO};font-size:11px;color:rgba(126,240,168,.45);animation:icMarquee 34s linear infinite">$ semed-ctl sync --site=all&nbsp;&nbsp;·&nbsp;&nbsp;12,480 devices reconciled&nbsp;&nbsp;·&nbsp;&nbsp;backup incr → ok&nbsp;&nbsp;·&nbsp;&nbsp;tls cert valid 88d&nbsp;&nbsp;·&nbsp;&nbsp;queue depth 3&nbsp;&nbsp;·&nbsp;&nbsp;audit log flushed&nbsp;&nbsp;·&nbsp;&nbsp;$ semed-ctl sync --site=all&nbsp;&nbsp;·&nbsp;&nbsp;12,480 devices reconciled&nbsp;&nbsp;·&nbsp;&nbsp;backup incr → ok&nbsp;&nbsp;·&nbsp;&nbsp;tls cert valid 88d&nbsp;&nbsp;·&nbsp;&nbsp;queue depth 3&nbsp;&nbsp;·&nbsp;&nbsp;audit log flushed&nbsp;&nbsp;·&nbsp;&nbsp;</div>
</div>
`;

export default function InventoryHud({ zIndex = 40, reduced = false, children }: InventoryHudProps) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const prefersReduced =
      reduced || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const H = 48;
    const mk = (v: number): Metric => ({ v, t: v, hist: new Array(H).fill(v) });
    const M: Record<string, Metric> = {
      cpu: mk(42), netIn: mk(12), netOut: mk(8.8), lat: mk(18),
      diskR: mk(38), diskW: mk(24), tcpu: mk(58), tamb: mk(24),
    };
    const mem = { v: 61, t: 61 };
    let scan = 4821500;
    const t0 = Date.now();

    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
    const pad = (n: number) => (n < 10 ? "0" : "") + n;
    const range: Record<string, [number, number]> = {
      cpu: [0, 100], netIn: [0, 20], netOut: [0, 16], lat: [0, 55], diskR: [0, 100], diskW: [0, 100],
    };

    const pick = () => {
      M.cpu.t = clamp(M.cpu.t + rnd(-16, 16), 16, 94);
      M.netIn.t = clamp(M.netIn.t + rnd(-4, 4), 4, 19);
      M.netOut.t = clamp(M.netOut.t + rnd(-3, 3), 2, 15);
      M.lat.t = clamp(M.lat.t + rnd(-7, 7), 9, 46);
      M.diskR.t = clamp(M.diskR.t + rnd(-20, 20), 6, 96);
      M.diskW.t = clamp(M.diskW.t + rnd(-15, 15), 4, 82);
      M.tcpu.t = clamp(M.tcpu.t + rnd(-4, 4), 44, 79);
      M.tamb.t = clamp(M.tamb.t + rnd(-1.5, 1.5), 21, 29);
      mem.t = clamp(mem.t + rnd(-5, 5), 44, 82);
    };

    const set = (cls: string, v: string) =>
      root.querySelectorAll(cls).forEach((e) => { (e as HTMLElement).textContent = v; });

    const drawSpark = (cv: HTMLCanvasElement) => {
      const ctx = cv.getContext("2d"); if (!ctx) return;
      const W = cv.width, Hh = cv.height;
      const metric = cv.dataset.metric || "cpu";
      const m = M[metric]; if (!m) return;
      const color = cv.dataset.color || "126,240,168";
      ctx.clearRect(0, 0, W, Hh);
      ctx.strokeStyle = "rgba(126,240,168,.07)"; ctx.lineWidth = 1;
      for (let gy = 1; gy < 3; gy++) { const y = (Hh * gy) / 3; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
      const rng = range[metric] || [0, 100];
      const hist = m.hist, n = hist.length;
      const X = (i: number) => (i / (n - 1)) * W;
      const Y = (v: number) => Hh - 3 - ((v - rng[0]) / (rng[1] - rng[0])) * (Hh - 7);
      ctx.beginPath(); ctx.moveTo(0, Hh);
      hist.forEach((v, i) => ctx.lineTo(X(i), Y(v)));
      ctx.lineTo(W, Hh); ctx.closePath();
      const grad = ctx.createLinearGradient(0, 0, 0, Hh);
      grad.addColorStop(0, `rgba(${color},.3)`); grad.addColorStop(1, `rgba(${color},0)`);
      ctx.fillStyle = grad; ctx.fill();
      ctx.beginPath(); hist.forEach((v, i) => (i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v))));
      ctx.strokeStyle = `rgba(${color},.92)`; ctx.lineWidth = 1.6; ctx.stroke();
      const hx = X(n - 1), hy = Y(hist[n - 1]);
      ctx.beginPath(); ctx.arc(hx, hy, 4.5, 0, 6.29); ctx.fillStyle = `rgba(${color},.22)`; ctx.fill();
      ctx.beginPath(); ctx.arc(hx, hy, 2.2, 0, 6.29); ctx.fillStyle = `rgb(${color})`; ctx.fill();
    };

    const bars = () => {
      const now = performance.now();
      root.querySelectorAll<HTMLElement>(".lv-core").forEach((b, i) => {
        const h = clamp(M.cpu.v + Math.sin(now / 300 + i * 1.1) * 12, 6, 100);
        b.style.height = (h * 0.2 + 4).toFixed(1) + "px";
      });
      root.querySelectorAll<HTMLElement>(".lv-disk").forEach((b, i) => {
        const base = i % 2 ? M.diskW.v : M.diskR.v;
        const h = clamp(base + Math.sin(now / 210 + i * 1.4) * 16, 6, 100);
        b.style.height = (h * 0.32 + 4).toFixed(1) + "px";
      });
    };

    const text = () => {
      const r = Math.round;
      set(".lv-cpu", r(M.cpu.v) + "%");
      set(".lv-mem", r(mem.v) + "%");
      set(".lv-memgb", ((mem.v / 100) * 32).toFixed(1));
      set(".lv-netin", (M.netIn.v / 10).toFixed(1));
      set(".lv-netout", r(M.netOut.v * 60) + "");
      set(".lv-req", r(900 + M.netIn.v * 78 + M.cpu.v * 6).toLocaleString());
      set(".lv-lat", r(M.lat.v) + "");
      set(".lv-p95", r(M.lat.v * 1.7) + "");
      set(".lv-diskr", r(M.diskR.v) + "");
      set(".lv-diskw", r(M.diskW.v) + "");
      set(".lv-tcpu", r(M.tcpu.v) + "");
      set(".lv-tamb", r(M.tamb.v) + "");
      set(".lv-scan", r(scan).toLocaleString());
      root.querySelectorAll<HTMLElement>(".lv-memring").forEach((el) => {
        el.style.background = `conic-gradient(#7ef0a8 ${(mem.v * 3.6).toFixed(1)}deg,rgba(52,214,122,.14) 0)`;
      });
      root.querySelectorAll<HTMLElement>(".lv-tcpu-bar").forEach((el) => {
        el.style.width = clamp(((M.tcpu.v - 30) / 60) * 100, 4, 100).toFixed(0) + "%";
      });
      root.querySelectorAll<HTMLElement>(".lv-tamb-bar").forEach((el) => {
        el.style.width = clamp(((M.tamb.v - 15) / 25) * 100, 4, 100).toFixed(0) + "%";
      });
      const el = Math.floor((Date.now() - t0) / 1000);
      const up = 128 * 86400 + 4 * 3600 + 12 * 60 + 33 + el;
      const d = Math.floor(up / 86400), hh = Math.floor((up % 86400) / 3600), mm = Math.floor((up % 3600) / 60), ss = up % 60;
      set(".lv-uptime", `${d}d ${pad(hh)}:${pad(mm)}:${pad(ss)}`);
      const now = new Date();
      set(".lv-clock", `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`);
    };

    const pushEvent = () => {
      const box = root.querySelector<HTMLElement>(".lv-evlog"); if (!box) return;
      const pool: [string, string, string][] = [
        ["#a3e635", "auth ok", " · admin@semed.co.th"],
        ["#7ef0a8", "sync", " site-02 → 4,120 devices"],
        ["#7ef0a8", "backup", " incr → ok · 2.3 GB"],
        ["#dcfce7", "device +1", " · printer HP-M521"],
        ["#a3e635", "cert", " renewed · valid 90d"],
        ["#7ef0a8", "db", " vacuum complete"],
        ["#dcfce7", "gateway", " heartbeat ok"],
        ["#34d67a", "scan", " clean · 0 threats"],
        ["#a3e635", "session", " opened · nurse-03"],
        ["#7ef0a8", "catalog", " diff · +7 -2"],
        ["#dcfce7", "queue", " drained · depth 0"],
      ];
      const p = pool[Math.floor(Math.random() * pool.length)];
      const n = new Date();
      const ts = `${pad(n.getHours())}:${pad(n.getMinutes())}:${pad(n.getSeconds())}`;
      const rowEl = document.createElement("div");
      rowEl.style.cssText = "animation:icEvIn .3s ease;white-space:nowrap;overflow:hidden;text-overflow:ellipsis";
      rowEl.innerHTML = `<span style="color:rgba(126,240,168,.4)">${ts}</span> <b style="color:${p[0]}">${p[1]}</b><span style="color:rgba(126,240,168,.6)">${p[2]}</span>`;
      box.appendChild(rowEl);
      while (box.children.length > 6) box.removeChild(box.firstChild as Node);
    };

    // seed
    pick();
    for (let i = 0; i < 6; i++) pushEvent();
    text();
    root.querySelectorAll<HTMLCanvasElement>(".spark").forEach(drawSpark);

    let raf = 0, acc = 0, txt = 0, last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(64, now - last); last = now;
      const k = 1 - Math.pow(0.0015, dt / 1000);
      for (const key in M) { const m = M[key]; m.v += (m.t - m.v) * k; }
      mem.v += (mem.t - mem.v) * k;
      scan += dt * 0.9 * (0.6 + M.netIn.v / 20);
      acc += dt;
      if (acc >= 300) { acc = 0; for (const key in M) { const m = M[key]; m.hist.push(m.v); if (m.hist.length > H) m.hist.shift(); } }
      root.querySelectorAll<HTMLCanvasElement>(".spark").forEach(drawSpark);
      bars();
      txt += dt;
      if (txt >= 260) { txt = 0; text(); }
      raf = requestAnimationFrame(loop);
    };

    const tiPick = window.setInterval(pick, 1100);
    const tiEv = prefersReduced ? 0 : window.setInterval(pushEvent, 1350);
    if (prefersReduced) {
      // วาดครั้งเดียว ไม่ลูป
      root.querySelectorAll<HTMLCanvasElement>(".spark").forEach(drawSpark);
      bars(); text();
    } else {
      raf = requestAnimationFrame(loop);
    }

    return () => {
      window.clearInterval(tiPick);
      if (tiEv) window.clearInterval(tiEv);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [reduced]);

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex,
        overflow: "hidden",
        pointerEvents: "none",
        fontFamily: "var(--font-noto-thai), system-ui, sans-serif",
        background:
          "radial-gradient(ellipse 80% 70% at 50% 42%,#04130c 0%,#03100a 60%,#020a06 100%)",
      }}
    >
      <style dangerouslySetInnerHTML={{ __html: STYLE }} />
      <div dangerouslySetInnerHTML={{ __html: HUD_HTML }} />
      {children ? (
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", zIndex: 10, pointerEvents: "auto" }}>
          {children}
        </div>
      ) : null}
    </div>
  );
}
