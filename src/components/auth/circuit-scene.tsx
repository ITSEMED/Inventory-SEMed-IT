"use client";

import { useEffect, useRef } from "react";

/**
 * ฉาก CIRCUIT ของหน้า /login — Canvas 2D ล้วน ไม่มี dependency
 *
 * พอร์ตตรงจาก design handoff (`design_handoff_login_circuit/login.html`) ซึ่งเป็น ground truth
 * ของอัลกอริทึม: ไดกลาง → แพด 10 โมดูล เชื่อมด้วยรางแบบข้อศอก (Manhattan elbow)
 * มี "เอเจนต์" วิ่งไป-กลับตามราง และประกายวิ่งบนรางประดับ
 *
 * เป็นของตกแต่งล้วน ไม่มีข้อมูลจริง → ตัว <canvas> ใส่ aria-hidden ไว้ที่หน้าเรียก
 * ห้ามเอา three.js มาลงหน้านี้: หน้า login คือหน้าแรกสุดที่ต้องเบาที่สุด
 */

type Pt = { x: number; y: number };
/** โพลีไลน์ที่วัดความยาวแต่ละช่วงไว้ล่วงหน้า เพื่อสุ่มจุดตามสัดส่วนความยาวรวมได้ */
type Poly = { pts: Pt[]; seg: number[]; len: number };

type Pad = Pt & { label: string; icon: IconKind; pulse: number };
type IconKind = "db" | "code" | "health" | "wrench" | "server" | "net" | "gear" | "chip" | "refresh" | "stack";

const DEFS: [string, IconKind][] = [
  ["Database", "db"],
  ["Software", "code"],
  ["SEMed Health+", "health"],
  ["Ticket Support", "wrench"],
  ["Infrastructure", "server"],
  ["Network", "net"],
  ["Maintenance", "gear"],
  ["Hardware", "chip"],
  ["Equipment Borrowing", "refresh"],
  ["Stock Management", "stack"],
];

const DARK = { mint: "#7ef0a8", lime: "#a3e635", dim: "rgba(160,214,182,.5)", glow: "126,240,168", hub: "52,214,122", die2: "#2fb866", chip: "#04140c" };
const LIGHT = { mint: "#22c55e", lime: "#4d7c0f", dim: "rgba(6,60,40,.5)", glow: "22,163,74", hub: "22,163,74", die2: "#16a34a", chip: "#fff" };

const elbow = (a: Pt, b: Pt): Pt[] => {
  const mx = (a.x + b.x) / 2;
  return [{ x: a.x, y: a.y }, { x: mx, y: a.y }, { x: mx, y: b.y }, { x: b.x, y: b.y }];
};

const meas = (pts: Pt[]): Poly => {
  let len = 0;
  const seg: number[] = [];
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    seg.push(d);
    len += d;
  }
  return { pts, seg, len };
};

const sample = (p: Poly, t: number): Pt => {
  let dist = t * p.len;
  for (let i = 0; i < p.seg.length; i++) {
    if (dist <= p.seg[i] || i === p.seg.length - 1) {
      const r = p.seg[i] ? dist / p.seg[i] : 0;
      return { x: p.pts[i].x + (p.pts[i + 1].x - p.pts[i].x) * r, y: p.pts[i].y + (p.pts[i + 1].y - p.pts[i].y) * r };
    }
    dist -= p.seg[i];
  }
  return p.pts[0];
};

export default function CircuitScene() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;

    const motionMq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const mobileMq = window.matchMedia("(max-width:640px)");

    let W = 0, H = 0, mobile = mobileMq.matches, last = performance.now();
    let cx = 0, cy = 0;
    let die: Pt = { x: 0, y: 0 };
    let pads: Pad[] = [];
    let paths: Poly[] = [];
    let deco: Poly[] = [];
    let gridDots: [number, number][] = [];
    let vias: Pt[] = [];
    let agents: { pi: number; p: number; spd: number; dir: 1 | -1 }[] = [];
    let sparks: { d: Poly; p: number; spd: number }[] = [];
    let spawnT = 0, sparkT = 0;
    let raf = 0;
    /** canvas ตีความ ctx.font เป็น CSS font shorthand ที่ไม่ขยาย var() — ต้องอ่านชื่อฟอนต์จริง
     *  ที่ next/font สร้างไว้ (ชื่อสุ่มต่อ build) ออกมาก่อน ไม่งั้นป้ายใต้แพดจะตกไปเป็นฟอนต์ระบบ */
    let monoFamily = "monospace";

    const isLight = () => document.documentElement.classList.contains("light");

    function layout() {
      let x0: number, x1: number, R: number, maxX: number;
      if (mobile) {
        x0 = 24; x1 = W - 24;
        cx = (x0 + x1) / 2; cy = H * 0.44;
        R = Math.max(70, Math.min((x1 - x0) / 2, Math.min(cy - 76, H - 120 - cy)));
        maxX = W;
      } else {
        const RP = 470, mL = 66, mR = 28;
        x0 = mL; x1 = W - RP - mR;
        cx = (x0 + x1) / 2; cy = H * 0.42;
        R = Math.max(70, Math.min((x1 - x0) / 2, Math.min(cy - 114, H - 198 - cy)));
        maxX = W - RP + 40;
      }
      die = { x: cx, y: cy };

      const N = DEFS.length;
      pads = DEFS.map((d, i) => {
        const a = ((-90 + i * (360 / N)) * Math.PI) / 180;
        return { x: cx + Math.cos(a) * R, y: cy + Math.sin(a) * R, label: d[0], icon: d[1], pulse: 0 };
      });
      paths = pads.map((p) => meas(elbow(die, p)));

      gridDots = [];
      for (let gx = 8; gx < W; gx += 34) for (let gy = 8; gy < H; gy += 34) gridDots.push([gx, gy]);

      const gp = (): Pt => ({
        x: 8 + Math.floor(Math.random() * ((maxX - 16) / 34)) * 34,
        y: 8 + Math.floor(Math.random() * ((H - 16) / 34)) * 34,
      });

      deco = [];
      for (let i = 0; i < 30; i++) {
        const a = gp(), b = gp();
        if (Math.hypot(a.x - b.x, a.y - b.y) < 60) continue;
        deco.push(meas(elbow(a, b)));
      }
      for (let i = 0; i < pads.length; i++) deco.push(meas(elbow(pads[i], pads[(i + 1) % pads.length])));
      // ก้านแยกสั้น ๆ ที่แตกออกจากข้อศอกของรางหลัก
      paths.forEach((p) => {
        const m = p.pts[1];
        deco.push(meas([{ x: m.x, y: m.y }, { x: m.x, y: m.y + (Math.random() < 0.5 ? -1 : 1) * (34 + Math.random() * 34) }]));
      });

      vias = [];
      for (let i = 0; i < 14; i++) vias.push(gp());
      sparks = [];
      agents = [];
    }

    function icon(type: IconKind, x: number, y: number, color: string) {
      ctx!.save();
      ctx!.translate(x, y);
      ctx!.strokeStyle = color;
      ctx!.fillStyle = color;
      ctx!.lineWidth = 1.6;
      ctx!.lineJoin = "round";
      ctx!.lineCap = "round";
      ctx!.beginPath();
      switch (type) {
        case "chip":
          ctx!.strokeRect(-6, -6, 12, 12);
          ctx!.strokeRect(-2.5, -2.5, 5, 5);
          for (let i = -1; i <= 1; i++) {
            ctx!.moveTo(i * 4, -6); ctx!.lineTo(i * 4, -9);
            ctx!.moveTo(i * 4, 6); ctx!.lineTo(i * 4, 9);
            ctx!.moveTo(-6, i * 4); ctx!.lineTo(-9, i * 4);
            ctx!.moveTo(6, i * 4); ctx!.lineTo(9, i * 4);
          }
          ctx!.stroke();
          break;
        case "wrench":
          ctx!.arc(-3, -3, 3.2, 0.6, 5.2);
          ctx!.moveTo(-1, -1); ctx!.lineTo(6, 6);
          ctx!.stroke();
          break;
        case "stack":
          ctx!.strokeRect(-6, 1, 5, 5);
          ctx!.strokeRect(1, 1, 5, 5);
          ctx!.strokeRect(-2.5, -6, 5, 5);
          ctx!.stroke();
          break;
        case "refresh":
          ctx!.arc(0, 0, 5.5, 0.6, 5.0);
          ctx!.moveTo(4.6, -3.2); ctx!.lineTo(5.7, 0.4); ctx!.lineTo(2.2, -0.3);
          ctx!.stroke();
          break;
        case "net":
          ctx!.arc(0, -4, 1.8, 0, 7);
          ctx!.arc(-5, 4, 1.8, 0, 7);
          ctx!.arc(5, 4, 1.8, 0, 7);
          ctx!.moveTo(0, -2.4); ctx!.lineTo(-4, 2.4);
          ctx!.moveTo(0, -2.4); ctx!.lineTo(4, 2.4);
          ctx!.stroke();
          break;
        case "db":
          ctx!.beginPath();
          ctx!.ellipse(0, -5, 6, 2.2, 0, 0, 7);
          ctx!.moveTo(-6, -5); ctx!.lineTo(-6, 5);
          ctx!.moveTo(6, -5); ctx!.lineTo(6, 5);
          ctx!.stroke();
          ctx!.beginPath(); ctx!.ellipse(0, 0, 6, 2.2, 0, 0.2, Math.PI - 0.2); ctx!.stroke();
          ctx!.beginPath(); ctx!.ellipse(0, 5, 6, 2.2, 0, 0.2, Math.PI - 0.2); ctx!.stroke();
          break;
        case "code":
          ctx!.beginPath();
          ctx!.moveTo(-2, -6); ctx!.lineTo(-7, 0); ctx!.lineTo(-2, 6);
          ctx!.moveTo(2, -6); ctx!.lineTo(7, 0); ctx!.lineTo(2, 6);
          ctx!.stroke();
          break;
        case "health":
          ctx!.beginPath();
          ctx!.moveTo(-2.5, -6); ctx!.lineTo(2.5, -6); ctx!.lineTo(2.5, -2.5); ctx!.lineTo(6, -2.5);
          ctx!.lineTo(6, 2.5); ctx!.lineTo(2.5, 2.5); ctx!.lineTo(2.5, 6); ctx!.lineTo(-2.5, 6);
          ctx!.lineTo(-2.5, 2.5); ctx!.lineTo(-6, 2.5); ctx!.lineTo(-6, -2.5); ctx!.lineTo(-2.5, -2.5);
          ctx!.closePath();
          ctx!.stroke();
          break;
        case "server":
          ctx!.beginPath();
          ctx!.roundRect(-7, -6, 14, 5, 1.5);
          ctx!.roundRect(-7, 1, 14, 5, 1.5);
          ctx!.stroke();
          ctx!.beginPath(); ctx!.arc(-4, -3.5, 0.9, 0, 7); ctx!.fill();
          ctx!.beginPath(); ctx!.arc(-4, 3.5, 0.9, 0, 7); ctx!.fill();
          break;
        case "gear": {
          const pts: [number, number][] = [];
          for (let g = 0; g < 16; g++) {
            const a = (g * Math.PI) / 8;
            const rr = g % 2 ? 4 : 6.5;
            pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
          }
          ctx!.beginPath();
          pts.forEach((p, k) => (k ? ctx!.lineTo(p[0], p[1]) : ctx!.moveTo(p[0], p[1])));
          ctx!.closePath();
          ctx!.stroke();
          ctx!.beginPath(); ctx!.arc(0, 0, 2, 0, 7); ctx!.stroke();
          break;
        }
      }
      ctx!.restore();
    }

    const trace = (p: Poly) => {
      ctx!.beginPath();
      p.pts.forEach((q, i) => (i ? ctx!.lineTo(q.x, q.y) : ctx!.moveTo(q.x, q.y)));
    };

    function draw(t: number) {
      const dt = Math.min(50, t - last);
      last = t;
      const light = isLight();
      const C = light ? LIGHT : DARK;
      const frozen = motionMq.matches;
      ctx!.clearRect(0, 0, W, H);

      // แสงรอบไดกลาง
      const amb = ctx!.createRadialGradient(die.x, die.y, 0, die.x, die.y, Math.max(140, Math.min(mobile ? W : W - 470, H) * 0.62));
      amb.addColorStop(0, `rgba(${C.glow},0.12)`);
      amb.addColorStop(1, `rgba(${C.glow},0)`);
      ctx!.fillStyle = amb;
      ctx!.fillRect(0, 0, W, H);

      // จุดกริดพื้นหลัง
      ctx!.fillStyle = `rgba(${C.glow},0.05)`;
      gridDots.forEach((g) => ctx!.fillRect(g[0], g[1], 1.4, 1.4));

      // รางประดับ
      ctx!.strokeStyle = `rgba(${C.glow},0.09)`;
      ctx!.lineWidth = 1;
      deco.forEach((p) => { trace(p); ctx!.stroke(); });

      // via (จุดบัดกรี)
      vias.forEach((v) => {
        ctx!.beginPath(); ctx!.arc(v.x, v.y, 2.4, 0, 7); ctx!.fillStyle = `rgba(${C.glow},0.2)`; ctx!.fill();
        ctx!.beginPath(); ctx!.arc(v.x, v.y, 4.4, 0, 7); ctx!.strokeStyle = `rgba(${C.glow},0.14)`; ctx!.lineWidth = 1; ctx!.stroke();
      });

      // รางหลัก + เส้นประ "บัสข้อมูล" ที่ไหลช้า ๆ
      paths.forEach((p) => {
        trace(p); ctx!.strokeStyle = `rgba(${C.glow},0.20)`; ctx!.lineWidth = 1.6; ctx!.stroke();
        trace(p);
        ctx!.strokeStyle = `rgba(${C.glow},0.34)`;
        ctx!.lineWidth = 1.2;
        ctx!.setLineDash([4, 16]);
        ctx!.lineDashOffset = frozen ? 0 : -t * 0.02;
        ctx!.stroke();
        ctx!.setLineDash([]);
        p.pts.forEach((q) => { ctx!.beginPath(); ctx!.arc(q.x, q.y, 2, 0, 7); ctx!.fillStyle = `rgba(${C.glow},0.35)`; ctx!.fill(); });
      });

      // เอเจนต์: วิ่งจากไดไปแพด แล้ววิ่งกลับ
      spawnT -= dt;
      if (spawnT <= 0 && !frozen && paths.length) {
        spawnT = 200 + Math.random() * 300;
        agents.push({ pi: Math.floor(Math.random() * paths.length), p: 0, spd: 0.0055 + Math.random() * 0.003, dir: 1 });
      }
      for (let k = agents.length - 1; k >= 0; k--) {
        const ag = agents[k];
        ag.p += (ag.spd * ag.dir * dt) / 16;
        const p = paths[ag.pi];
        if (ag.dir > 0 && ag.p >= 1) { ag.p = 1; ag.dir = -1; pads[ag.pi].pulse = 1; }
        if (ag.dir < 0 && ag.p <= 0) { agents.splice(k, 1); continue; }
        const cp = Math.max(0, Math.min(1, ag.p));
        for (let s = 0; s < 6; s++) {
          const q = sample(p, Math.max(0, Math.min(1, cp - ag.dir * s * 0.03)));
          ctx!.beginPath(); ctx!.arc(q.x, q.y, 2.6 - s * 0.35, 0, 7);
          ctx!.fillStyle = `rgba(${C.glow},${0.42 - s * 0.06})`; ctx!.fill();
        }
        const h = sample(p, cp);
        ctx!.beginPath(); ctx!.arc(h.x, h.y, 3, 0, 7);
        ctx!.fillStyle = C.lime; ctx!.shadowColor = C.lime; ctx!.shadowBlur = 10; ctx!.fill(); ctx!.shadowBlur = 0;
      }

      // ประกายบนรางประดับ
      sparkT -= dt;
      if (sparkT <= 0 && !frozen && deco.length) {
        sparkT = 150 + Math.random() * 200;
        sparks.push({ d: deco[Math.floor(Math.random() * deco.length)], p: 0, spd: 0.006 + Math.random() * 0.005 });
      }
      for (let k = sparks.length - 1; k >= 0; k--) {
        const sp = sparks[k];
        sp.p += (sp.spd * dt) / 16;
        if (sp.p >= 1) { sparks.splice(k, 1); continue; }
        const q = sample(sp.d, sp.p);
        ctx!.beginPath(); ctx!.arc(q.x, q.y, 1.8, 0, 7);
        ctx!.fillStyle = `rgba(${C.glow},0.75)`; ctx!.shadowColor = C.mint; ctx!.shadowBlur = 6; ctx!.fill(); ctx!.shadowBlur = 0;
      }

      // แพดโมดูล
      pads.forEach((p) => {
        if (p.pulse > 0) {
          ctx!.beginPath(); ctx!.arc(p.x, p.y, 15 + (1 - p.pulse) * 16, 0, 7);
          ctx!.strokeStyle = `rgba(${C.glow},${p.pulse * 0.5})`; ctx!.lineWidth = 1.4; ctx!.stroke();
          p.pulse -= dt * 0.0017;
        }
        ctx!.save(); ctx!.translate(p.x, p.y);
        ctx!.beginPath(); ctx!.roundRect(-13, -13, 26, 26, 5);
        ctx!.fillStyle = `rgba(${C.glow},0.08)`; ctx!.fill();
        ctx!.strokeStyle = `rgba(${C.glow},0.5)`; ctx!.lineWidth = 1.4; ctx!.stroke();
        ctx!.restore();
        icon(p.icon, p.x, p.y, C.mint);
        if (!mobile) {
          ctx!.textAlign = "center";
          ctx!.fillStyle = C.dim;
          ctx!.font = `9px ${monoFamily}, monospace`;
          ctx!.fillText(p.label, p.x, p.y + 26);
        }
      });

      // ไดกลาง (CPU)
      const gg = ctx!.createRadialGradient(die.x, die.y, 0, die.x, die.y, 64);
      gg.addColorStop(0, `rgba(${C.hub},0.30)`);
      gg.addColorStop(1, `rgba(${C.hub},0)`);
      ctx!.fillStyle = gg;
      ctx!.beginPath(); ctx!.arc(die.x, die.y, 64, 0, 7); ctx!.fill();

      ctx!.save(); ctx!.translate(die.x, die.y);
      ctx!.strokeStyle = `rgba(${C.glow},0.5)`; ctx!.lineWidth = 1.4;
      for (let i = -1; i <= 1; i++) {
        ctx!.beginPath();
        ctx!.moveTo(-22, i * 10); ctx!.lineTo(-30, i * 10);
        ctx!.moveTo(22, i * 10); ctx!.lineTo(30, i * 10);
        ctx!.moveTo(i * 10, -22); ctx!.lineTo(i * 10, -30);
        ctx!.moveTo(i * 10, 22); ctx!.lineTo(i * 10, 30);
        ctx!.stroke();
      }
      const gr = ctx!.createLinearGradient(-22, -22, 22, 22);
      gr.addColorStop(0, C.mint);
      gr.addColorStop(1, C.die2);
      ctx!.fillStyle = gr; ctx!.shadowColor = C.mint; ctx!.shadowBlur = 22;
      ctx!.beginPath(); ctx!.roundRect(-22, -22, 44, 44, 7); ctx!.fill();
      ctx!.shadowBlur = 0; ctx!.restore();
      icon("chip", die.x, die.y, C.chip);
    }

    function fit() {
      monoFamily = getComputedStyle(cv!).getPropertyValue("--font-plex-mono").trim() || "monospace";
      W = cv!.clientWidth;
      H = cv!.clientHeight;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      cv!.width = Math.round(W * dpr);
      cv!.height = Math.round(H * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      mobile = mobileMq.matches;
      layout();
    }

    const loop = (t: number) => { draw(t); raf = requestAnimationFrame(loop); };

    /** โหมดลดการเคลื่อนไหว = วาดเฟรมเดียว · ต้องวาดซ้ำเมื่อขนาดหรือธีมเปลี่ยน */
    const still = () => { fit(); draw(performance.now()); };

    const onResize = () => {
      if (motionMq.matches) still();
      else fit();
    };
    window.addEventListener("resize", onResize);

    // ธีมเปลี่ยน → เฟรมถัดไปอ่านสีใหม่เองอยู่แล้ว แต่โหมดนิ่งต้องสั่งวาดซ้ำ
    const themeObs = new MutationObserver(() => { if (motionMq.matches) draw(performance.now()); });
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    const onMotionChange = () => {
      cancelAnimationFrame(raf);
      if (motionMq.matches) still();
      else { last = performance.now(); raf = requestAnimationFrame(loop); }
    };
    motionMq.addEventListener("change", onMotionChange);

    fit();
    if (motionMq.matches) draw(performance.now());
    else raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      motionMq.removeEventListener("change", onMotionChange);
      themeObs.disconnect();
    };
  }, []);

  return <canvas ref={ref} className="lgc-scene" aria-hidden="true" />;
}
