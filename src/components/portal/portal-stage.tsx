"use client";

import { useEffect, useRef } from "react";
import { NEXUS_MAIN, NEXUS_SUB } from "./portal-net-data";

/**
 * ส่วนที่ขยับของหน้าเลือกระบบ ( / ) — แบบที่อนุมัติ: docs/mockups/landing-nx-minimal-f.html (บาน Nexus: -g.html) · CSS: nx-portal.css
 *
 * คอมโพเนนต์นี้ render แค่ <canvas> เส้นแสงของบาน Nexus แล้วไปเกาะ element ของ server component ผ่าน class:
 *   .nxlp (ราก · เขียน data-on = "l" | "r" | "") · .nxlp-stage (เขียน --tx/--ty/--px/--py/--fy) · .nxlp-win · .nxlp-fig
 *   .nxlp-net (เขียน class hov) · .nxlp-nd และ .nxlp-links line (เขียน class on) · .nxlp-flow (canvas ของสัญญาณ)
 * หน้าที่:
 *   1) ชี้/โฟกัสบานไหน → data-on ของราก (CSS ทำให้บานนั้นหันตรงและลอยเข้ามา อีกบานถอยและเบลอ)
 *   2) ทั้งห้องเอียงตามเมาส์เล็กน้อย + สปอตไลต์บนกระจกของ .nx-card (หน้านี้ไม่มี <NxFx />)
 *   3) โครงข่ายเส้นแสงของ Nexus: เส้นจาง ๆ แตกจากจุดกลางไปทั่วบาน มีหัวแสงวิ่งจากปลายเส้นเข้าหาจุดกลาง
 *   4) แผนที่โมดูล (ชุดเดียวกับหน้าเข้าสู่ระบบ ผู้ใช้อนุมัติ 2569-10-07): สัญญาณวิ่ง โมดูลย่อย → โมดูลหลัก → ชิป ·
 *      ชี้โมดูลแล้วเส้นทางถึงชิปสว่าง ที่เหลือหรี่ · ชี้บาน Nexus แล้วสัญญาณวิ่งถี่ขึ้น · การเปิดหน้า (เส้นงอก โมดูลผุด) เป็น CSS
 *      จอแคบไม่แสดงโมดูลย่อย สัญญาณจึงวิ่งจากโมดูลหลักเข้าชิปโดยตรง
 *
 * เส้นแสงเป็นโครงของระบบ ไม่ใช่ข้อมูลจริง — ห้ามเติมอะไรที่อ่านเป็นสถานะระบบ และห้ามใส่วงที่แผ่ออกจากจุดกลาง
 * ความหนาแน่น (11 เส้น ความเร็ว ช่วงเว้น) เป็นค่าที่ผู้ใช้ปรับลงมาแล้วเพราะ "เยอะไป" — อย่าเพิ่มเองโดยไม่ถาม
 * ผู้ใช้ที่ตั้งลดการเคลื่อนไหว: วาดเส้นนิ่งเฟรมเดียว ไม่มีหัวแสง และห้องไม่เอียงตามเมาส์
 */

type Pt = [number, number];
type Path = { pts: Pt[]; cum: number[]; total: number; a: number; sp: number; ph: number; br: number };

type Flow = Path & { gap: number };

const TAU = Math.PI * 2;
const TAIL = 76;
/** ความยาวหางของสัญญาณบนแผนที่โมดูล (กล่องเล็กกว่าทั้งบาน หางจึงสั้นกว่าเส้นแสง) */
const FLOW_TAIL = 44;
const NS = NEXUS_SUB.length;

export function PortalWire() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv0 = ref.current;
    const root0 = cv0?.closest<HTMLElement>(".nxlp");
    const win0 = cv0?.closest<HTMLElement>(".nxlp-win");
    const stage0 = root0?.querySelector<HTMLElement>(".nxlp-stage");
    const fig0 = win0?.querySelector<HTMLElement>(".nxlp-fig");
    const ctx0 = cv0?.getContext("2d");
    if (!cv0 || !root0 || !win0 || !stage0 || !fig0 || !ctx0) return;
    const cv: HTMLCanvasElement = cv0, root: HTMLElement = root0, win: HTMLElement = win0, stage: HTMLElement = stage0, fig: HTMLElement = fig0;
    const c: CanvasRenderingContext2D = ctx0;
    const wins = Array.from(root.querySelectorAll<HTMLElement>(".nxlp-win"));
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const wide = window.matchMedia("(min-width: 900px)");
    const ac = new AbortController();
    const opt = { signal: ac.signal };
    let alive = true;
    let raf = 0;

    // ── 1) ชี้/โฟกัสบาน ──
    const setActive = (side: string) => {
      root.dataset.on = side;
    };
    wins.forEach((el) => {
      const side = el.classList.contains("l") ? "l" : "r";
      el.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") setActive(side); }, opt);
      el.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") setActive(""); }, opt);
      el.addEventListener("focus", () => { if (el.matches(":focus-visible")) setActive(side); }, opt);
      el.addEventListener("blur", () => setActive(""), opt);
      // สปอตไลต์บนกระจก (--mx/--my ของ .nx-card)
      el.addEventListener("pointermove", (e) => {
        const r = el.getBoundingClientRect();
        el.style.setProperty("--mx", `${e.clientX - r.left}px`);
        el.style.setProperty("--my", `${e.clientY - r.top}px`);
      }, opt);
    });

    // ── 2) ทั้งห้องเอียงตามเมาส์ + ของในบานขยับสวนทาง (จอกว้างเท่านั้น) ──
    root.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse" || reduce || !wide.matches) return;
      const r = root.getBoundingClientRect();
      const px = ((e.clientX - r.left) / r.width - 0.5) * 2, py = ((e.clientY - r.top) / r.height - 0.5) * 2;
      stage.style.setProperty("--tx", `${(px * 3.5).toFixed(2)}deg`);
      stage.style.setProperty("--ty", `${(py * -3).toFixed(2)}deg`);
      stage.style.setProperty("--px", px.toFixed(3));
      stage.style.setProperty("--py", py.toFixed(3));
    }, opt);

    // ── 3) เส้นแสงของ Nexus ──
    let W = 0, H = 0, dpr = 1, hub: Pt = [0, 0], paths: Path[] = [];
    // สุ่มแบบมี seed — รูปโครงข่ายต้องเหมือนเดิมทุกครั้งที่เปิดหน้าและทุกครั้งที่ปรับขนาด
    let seed = 11;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const mk = (pts: Pt[], base: number): Path => {
      const cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      return { pts, cum, total: cum[cum.length - 1], a: base, sp: 30 + rnd() * 36, ph: rnd() * 2000, br: rnd() * 6.3 };
    };
    const at = (p: Path, dist: number): Pt => {
      const d = Math.max(0, Math.min(p.total, dist));
      for (let i = 1; i < p.cum.length; i++) {
        if (d <= p.cum[i] || i === p.cum.length - 1) {
          const f = (d - p.cum[i - 1]) / (p.cum[i] - p.cum[i - 1] || 1);
          return [p.pts[i - 1][0] + (p.pts[i][0] - p.pts[i - 1][0]) * f, p.pts[i - 1][1] + (p.pts[i][1] - p.pts[i - 1][1]) * f];
        }
      }
      return p.pts[0];
    };

    function build() {
      // ใช้ขนาดตามเลย์เอาต์ (offset*) ไม่ใช่ getBoundingClientRect เพราะบานเอียงในมิติ 3D
      W = win.offsetWidth;
      H = win.offsetHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      const fx = fig.offsetLeft, fy = fig.offsetTop, fw = fig.offsetWidth, fh = fig.offsetHeight;
      hub = [fx + fw / 2, fy + fh / 2];
      seed = 11;
      paths = [];
      // เส้นที่ต่อออกจากโมดูลหลัก 4 จุด
      for (const q of NEXUS_MAIN) {
        const x = fx + (fw * q.x) / 100, y = fy + (fh * q.y) / 100, a = Math.atan2(y - hub[1], x - hub[0]);
        const a1 = a + (rnd() - 0.5) * 1.7, a2 = a1 + (rnd() - 0.5) * 1.1, L = Math.max(W, H) * (0.3 + rnd() * 0.45);
        const m: Pt = [x + Math.cos(a1) * L * 0.5, y + Math.sin(a1) * L * 0.5];
        paths.push(mk([hub, [x, y], m, [m[0] + Math.cos(a2) * L * 0.6, m[1] + Math.sin(a2) * L * 0.6]], 0.075));
      }
      // เส้นพื้นหลังรอบทิศ หักมุมหนึ่งครั้ง ยาวถึงขอบบาน (รวมส่วนที่อยู่ใต้ตัวหนังสือ ซึ่ง CSS mask ทำให้จาง)
      for (let i = 0; i < 7; i++) {
        const b1 = (i / 7) * TAU + rnd() * 0.3, b2 = b1 + (rnd() - 0.5) * 1.3, R = Math.max(W, H) * (0.5 + rnd() * 0.5), f = 0.28 + rnd() * 0.3;
        const n: Pt = [hub[0] + Math.cos(b1) * R * f, hub[1] + Math.sin(b1) * R * f];
        paths.push(mk([hub, n, [n[0] + Math.cos(b2) * R * (1 - f), n[1] + Math.sin(b2) * R * (1 - f)]], 0.045));
      }
      buildFlows();
    }

    // ── 4) แผนที่โมดูล: สัญญาณวิ่งและการชี้โมดูล ──
    // canvas ของสัญญาณอยู่ในกล่องรูป (.nxlp-net) จึงขยับตามเมาส์ไปพร้อมกับเส้นและไอคอน พิกัดเป็นของกล่องรูป
    const net = fig.querySelector<HTMLElement>(".nxlp-net");
    const fcv = net?.querySelector<HTMLCanvasElement>(".nxlp-flow") ?? null;
    const fc = fcv?.getContext("2d") ?? null;
    const lns = Array.from(net?.querySelectorAll<SVGLineElement>(".nxlp-links line") ?? []); // หลัก 4 แล้วย่อย 8
    const nds = Array.from(net?.querySelectorAll<HTMLElement>(".nxlp-nd") ?? []); // ย่อย 8 แล้วหลัก 4
    let flows: Flow[] = [], subsOn = true, hov = -1, FW = 0, FH = 0, ft = 0, last = 0;
    const born = performance.now();
    // ดัชนีของโมดูล: 0..NS-1 = ย่อย · NS.. = หลัก
    const related = (k: number, j: number) => k === j || (k < NS ? j === NS + NEXUS_SUB[k].parent : j < NS && NEXUS_SUB[j].parent === k - NS);
    const lit = (i: number) =>
      hov >= 0 && (subsOn ? hov === i || (hov >= NS && NEXUS_SUB[i].parent === hov - NS) : hov === NS + i || (hov < NS && NEXUS_SUB[hov].parent === i));
    const setHov = (k: number) => {
      hov = k;
      net?.classList.toggle("hov", k >= 0);
      nds.forEach((el, j) => el.classList.toggle("on", k >= 0 && related(k, j)));
      lns.forEach((el, i) => {
        const m = NEXUS_MAIN.length;
        el.classList.toggle("on", k >= 0 && (i < m ? (k >= NS ? i === k - NS : i === NEXUS_SUB[k].parent) : k < NS ? i - m === k : NEXUS_SUB[i - m].parent === k - NS));
      });
    };
    nds.forEach((el, k) => {
      el.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") setHov(k); }, opt);
      el.addEventListener("pointerleave", () => setHov(-1), opt);
    });

    function buildFlows() {
      if (!fcv || !nds.length) return;
      FW = fig.offsetWidth;
      FH = fig.offsetHeight;
      fcv.width = Math.round(FW * dpr);
      fcv.height = Math.round(FH * dpr);
      const P = (q: { x: number; y: number }): Pt => [(FW * q.x) / 100, (FH * q.y) / 100];
      const hb: Pt = [FW / 2, FH / 2];
      subsOn = getComputedStyle(nds[0]).display !== "none";
      const routes: Pt[][] = subsOn ? NEXUS_SUB.map((q) => [P(q), P(NEXUS_MAIN[q.parent]), hb]) : NEXUS_MAIN.map((q) => [P(q), hb]);
      flows = routes.map((pts, k) => ({ ...mk(pts, 0), sp: 44 + rnd() * 30, ph: k * 157 + rnd() * 200, gap: 380 + rnd() * 460 }));
    }
    function pulse(g: CanvasRenderingContext2D, p: Path, head: number, bright: number) {
      if (head < 0 || head > p.total + FLOW_TAIL) return;
      g.lineWidth = 1.4;
      for (let j = 0; j < 8; j++) {
        const d2 = head - (FLOW_TAIL * j) / 8, d1 = head - (FLOW_TAIL * (j + 1)) / 8;
        if (d2 < 0 || d1 > p.total) continue;
        // ท่อนที่คร่อมจุดหักต้องวาดผ่านจุดหัก ไม่ตัดมุม
        let mid: Pt | null = null;
        for (let k = 1; k < p.cum.length - 1; k++) if (p.cum[k] > d1 && p.cum[k] < d2) mid = p.pts[k];
        const A = at(p, d1), B = at(p, d2);
        g.strokeStyle = `rgba(255,255,255,${(bright * Math.pow(1 - j / 8, 1.7)).toFixed(3)})`;
        g.beginPath();
        g.moveTo(A[0], A[1]);
        if (mid) g.lineTo(mid[0], mid[1]);
        g.lineTo(B[0], B[1]);
        g.stroke();
      }
      if (head <= p.total) {
        const q = at(p, head);
        g.shadowColor = "rgba(200,212,235,.95)";
        g.shadowBlur = 8;
        g.fillStyle = "rgba(255,255,255,.95)";
        g.beginPath();
        g.arc(q[0], q[1], 1.7, 0, TAU);
        g.fill();
        g.shadowBlur = 0;
      }
    }
    function drawFlows(now: number) {
      if (!fc) return;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      // นาฬิกาของสัญญาณเดินเร็วขึ้นเมื่อชี้บาน Nexus (สะสมเอง ไม่คูณเวลาจริง ตำแหน่งจึงไม่กระโดดตอนเปลี่ยนความเร็ว)
      ft += dt * (root.dataset.on === "r" ? 1.7 : 1);
      fc.setTransform(dpr, 0, 0, dpr, 0, 0);
      fc.clearRect(0, 0, FW, FH);
      fc.lineCap = "round";
      fc.lineJoin = "round";
      // รอให้การเปิดหน้า (เส้นงอก โมดูลผุด — CSS) จบก่อน
      if (reduce || now - born < 1700) return;
      flows.forEach((f, i) => {
        const on = lit(i);
        if (hov >= 0 && !on) return;
        pulse(fc, f, (ft * f.sp + f.ph) % (f.total + FLOW_TAIL + f.gap), 0.9);
        if (on) pulse(fc, f, ((now / 1000) * 230 + i * 70) % (f.total + FLOW_TAIL + 30), 1);
      });
    }

    function draw(now: number) {
      if (!alive) return;
      const t = now / 1000;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, W, H);
      c.lineCap = "round";
      for (const p of paths) {
        c.lineWidth = 1;
        c.strokeStyle = `rgba(255,255,255,${(p.a * (0.7 + 0.3 * Math.sin(t * 0.5 + p.br))).toFixed(3)})`;
        c.beginPath();
        c.moveTo(p.pts[0][0], p.pts[0][1]);
        for (let j = 1; j < p.pts.length; j++) c.lineTo(p.pts[j][0], p.pts[j][1]);
        c.stroke();
        // หัวแสง: วิ่งจากปลายเส้นเข้าหาจุดกลาง มีหางจาง แล้วเว้นช่วงยาวก่อนรอบถัดไป
        const hd = p.total - ((t * p.sp + p.ph) % (p.total + TAIL + 1100));
        if (!reduce && hd > -TAIL) {
          c.lineWidth = 1.3;
          for (let j = 0; j < 12; j++) {
            const d1 = hd + (TAIL * j) / 12, d2 = hd + (TAIL * (j + 1)) / 12;
            if (d2 < 0 || d1 > p.total) continue;
            const A = at(p, d1), B = at(p, d2);
            c.strokeStyle = `rgba(255,255,255,${(0.55 * Math.pow(1 - j / 12, 1.8)).toFixed(3)})`;
            c.beginPath();
            c.moveTo(A[0], A[1]);
            c.lineTo(B[0], B[1]);
            c.stroke();
          }
          if (hd >= 0 && hd <= p.total) {
            const q = at(p, hd);
            c.shadowColor = "rgba(200,212,235,.95)";
            c.shadowBlur = 9;
            c.fillStyle = "rgba(255,255,255,.95)";
            c.beginPath();
            c.arc(q[0], q[1], 1.7, 0, TAU);
            c.fill();
            c.shadowBlur = 0;
          }
        }
        // จุดหักมุม: สว่างวาบเมื่อแสงวิ่งผ่าน
        for (let j = 1; j < p.pts.length; j++) {
          const hot = reduce ? 0 : Math.max(0, 1 - Math.abs(hd - p.cum[j]) / 26);
          c.fillStyle = `rgba(255,255,255,${(0.22 + 0.7 * hot).toFixed(3)})`;
          c.beginPath();
          c.arc(p.pts[j][0], p.pts[j][1], 1.4 + hot * 1.4, 0, TAU);
          c.fill();
        }
      }
      drawFlows(now);
      if (!reduce) raf = requestAnimationFrame(draw);
    }

    // แสงพื้นใต้บาน (.nxlp-floor) วางใต้ขอบล่างของบาน — ใช้ตำแหน่งตามเลย์เอาต์ ไม่ใช่ตำแหน่งหลังเอียง
    const placeFloor = () => stage.style.setProperty("--fy", `${wins[0].offsetTop + wins[0].offsetHeight + 8}px`);

    const ro = new ResizeObserver(() => {
      build();
      placeFloor();
      if (reduce) draw(0);
    });
    ro.observe(win);
    ro.observe(stage);
    build();
    placeFloor();
    if (reduce) draw(0);
    else raf = requestAnimationFrame(draw);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ac.abort();
      ro.disconnect();
    };
  }, []);

  return <canvas ref={ref} className="nxlp-wire" aria-hidden />;
}
