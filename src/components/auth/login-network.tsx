"use client";

import { useEffect, useImperativeHandle, useRef, type CSSProperties, type Ref } from "react";
import { NET_CORE_ICON, NET_HUB, NET_MAIN, NET_SUB } from "./login-network-data";

/**
 * ฉากด้านซ้ายของหน้าเข้าสู่ระบบ: โครงข่ายของ Nexus — แบบที่อนุมัติ docs/mockups/login-nx-minimal.html · CSS: login-nx.css
 *
 * โครงสองชั้นแบบบาน Nexus ของหน้าเลือกระบบ: ชิปกลาง → โมดูลหลัก 4 ตัว → โมดูลย่อย 8 ตัว → จุดปลายที่แตกต่อไปถึงขอบจอ
 * เส้นวาดด้วย canvas เต็มหน้า (ลงไปซ้อนใต้ตัวหนังสือและใต้แผ่นฟอร์ม) · ไอคอนกับชื่อโมดูลเป็น HTML ใน .nxlg-map
 *
 * ลูกเล่น (ผู้ใช้อนุมัติครบทุกข้อ 2569-10-07):
 *   1) เปิดหน้า: เส้นงอกออกจากชิป โมดูลผุดขึ้นไล่ลำดับ (โมดูลหลักก่อน)
 *   2) ชี้โมดูล: เส้นทางจากโมดูลนั้นถึงชิปสว่างและมีสัญญาณวิ่งถี่ ที่เหลือหรี่ (ชี้โมดูลหลัก = สว่างทั้งกิ่ง)
 *   3) โฟกัสช่องกรอก: โครงข่าย "ตื่น" — setWake(true)
 *   4) พิมพ์: ทุกครั้งที่กดคีย์มีสัญญาณวิ่งจากชิปออกไปหาโมดูลหนึ่งตัวแบบสุ่ม ไม่ผูกกับตัวอักษรที่พิมพ์ — key()
 *   5) กดเข้าสู่ระบบ: สัญญาณจากทุกโมดูลวิ่งเข้าชิป — converge() · ผ่านแล้ว: ทุกเส้นสว่างค้าง — setSuccess(true)
 *   6) เมาส์ขยับ: โครงข่ายเลื่อนสวนทางเล็กน้อย จุดปลายและจุดดาวเลื่อนมากกว่า (มีระยะลึก)
 * ทั้งหมดเป็นของเสริม ไม่มีข้อไหนที่ต้องทำก่อนจึงจะล็อกอินได้ · เป็นโครงของระบบ ไม่ใช่ข้อมูลจริง — ห้ามเติมอะไรที่อ่านเป็นสถานะระบบ
 * ผู้ใช้ที่ตั้งลดการเคลื่อนไหว: ไม่มีข้อ 1, 4, 5, 6 และไม่มีสัญญาณวิ่ง (วาดภาพนิ่ง วาดใหม่เมื่อสถานะเปลี่ยน)
 * จอแคบ (<960px): ไม่มีแผนที่โมดูล (.nxlg-map สูง 0) เหลือเส้นจางกับจุดดาวเป็นฉากหลังของฟอร์ม
 */

export type LoginNetworkApi = {
  /** โครงข่ายตื่น (มีช่องกรอกถูกโฟกัสอยู่) */
  setWake: (on: boolean) => void;
  /** มีการพิมพ์หนึ่งครั้ง */
  key: () => void;
  /** สัญญาณจากทุกโมดูลวิ่งเข้าชิป */
  converge: () => void;
  /** ล็อกอินผ่านแล้ว กำลังพาเข้า Dashboard */
  setSuccess: (on: boolean) => void;
};

type Pt = [number, number];
type Path = { pts: Pt[]; cum: number[]; total: number; sp: number; ph: number; gap: number };
type Dust = { from: Pt; to: Pt; far: boolean };
type Burst = { p: Path; t0: number; dur: number };

const TAU = Math.PI * 2;
const TAIL = 70;
const NS = NET_SUB.length;

const vars = (v: Record<string, string | number>) => v as CSSProperties;
const svgProps = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

export function LoginNetwork({ ref }: { ref?: Ref<LoginNetworkApi> }) {
  const cvRef = useRef<HTMLCanvasElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const api = useRef<LoginNetworkApi>({ setWake() {}, key() {}, converge() {}, setSuccess() {} });
  useImperativeHandle(ref, () => ({
    setWake: (on) => api.current.setWake(on),
    key: () => api.current.key(),
    converge: () => api.current.converge(),
    setSuccess: (on) => api.current.setSuccess(on),
  }));

  useEffect(() => {
    const cv0 = cvRef.current, map0 = mapRef.current;
    const root0 = cv0?.closest<HTMLElement>(".nxlg");
    const ctx0 = cv0?.getContext("2d");
    if (!cv0 || !map0 || !root0 || !ctx0) return;
    const cv: HTMLCanvasElement = cv0, map: HTMLDivElement = map0, root: HTMLElement = root0, c: CanvasRenderingContext2D = ctx0;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ndEls = Array.from(map.querySelectorAll<HTMLElement>(".nxlg-nd")); // โมดูลย่อย 8 ตัวก่อน แล้วโมดูลหลัก 4 ตัว
    const ac = new AbortController();
    const opt = { signal: ac.signal };

    let W = 0, H = 0, dpr = 1, R = 0, on = false;
    let hub: Pt = [0, 0], P: Pt[] = [], Q: Pt[] = [], dust: Dust[] = [], web: number[] = [], web2: Pt[] = [], flows: Path[] = [], outs: Path[] = [];
    const stars: { x: number; y: number; z: number; ph: number }[] = [];
    let success = false, hov: number | null = null, wake = 0, wakeT = 0, ox = 0, oy = 0, tox = 0, toy = 0, orb = 0, last = 0;
    let bursts: Burst[] = [];
    let raf = 0, alive = true;
    const t0 = performance.now();

    // สุ่มแบบมี seed — รูปโครงข่ายต้องเหมือนเดิมทุกครั้งที่เปิดหน้าและทุกครั้งที่ปรับขนาด
    let seed = 11;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const mk = (pts: Pt[], i: number): Path => {
      const cum = [0];
      for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
      return { pts, cum, total: cum[cum.length - 1], sp: 70 + rnd() * 50, ph: i * 173 + rnd() * 200, gap: 260 + rnd() * 380 };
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
    const ang = (q: Pt) => Math.atan2(q[1] - hub[1], q[0] - hub[0]);
    const sg = (p: number, a: number, b: number) => Math.max(0, Math.min(1, (p - a) / (b - a)));
    const white = (a: number) => `rgba(255,255,255,${Math.max(0, Math.min(1, a)).toFixed(3)})`;

    function build() {
      const rr = root.getBoundingClientRect(), mr = map.getBoundingClientRect();
      W = rr.width;
      H = rr.height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      on = mr.height > 10;
      // .nxlg-map ถูกเลื่อนด้วย transform ตามเมาส์ (ox, oy) — หักออกให้ได้ตำแหน่งตั้งต้น
      const fx = mr.left - rr.left - ox, fy = mr.top - rr.top - oy, fw = on ? mr.width : W, fh = on ? mr.height : H;
      const px = (x: number, y: number): Pt => [fx + (fw * x) / 100, fy + (fh * y) / 100];
      hub = on ? px(NET_HUB[0], NET_HUB[1]) : [W * 0.84, 60];
      R = Math.min(fw, fh) * 0.5;
      P = on ? NET_MAIN.map((n) => px(n.x, n.y)) : [];
      Q = on ? NET_SUB.map((n) => px(n.x, n.y)) : [];
      seed = 11;
      dust = [];
      flows = [];
      outs = [];
      // จุดปลายสองชั้น: ต่อออกจากโมดูลย่อยไปทางด้านนอกจนถึงขอบจอ (จอแคบไม่มีแผนที่ ให้แตกจากจุดกลางแทน)
      const src: Pt[] = on ? Q : [hub, hub, hub, hub, hub, hub];
      src.forEach((q, k) => {
        for (let i = 0; i < 2; i++) {
          const a = (on ? ang(q) : (k / 6) * TAU + 1.2) + (rnd() - 0.5) * 1.5, L = (on ? 100 : 160) + rnd() * Math.max(W, H) * 0.3;
          const d1: Pt = [q[0] + Math.cos(a) * L, q[1] + Math.sin(a) * L];
          const a3 = a + (rnd() - 0.5) * 1.6, L2 = 90 + rnd() * Math.max(W, H) * 0.32;
          dust.push({ from: q, to: d1, far: false });
          dust.push({ from: d1, to: [d1[0] + Math.cos(a3) * L2, d1[1] + Math.sin(a3) * L2], far: true });
        }
      });
      // ใยรอบนอก: เชื่อมโมดูลย่อยตามลำดับมุมรอบชิป · ใยชั้นนอกสุด: เชื่อมจุดปลายชั้นแรกรอบหน้า
      web = Q.map((_, k) => k).sort((a, b) => ang(Q[a]) - ang(Q[b]));
      web2 = dust.filter((d) => !d.far).map((d) => d.to).sort((a, b) => ang(a) - ang(b));
      if (!stars.length) for (let i = 0; i < 170; i++) stars.push({ x: rnd(), y: rnd(), z: 0.25 + rnd() * 0.75, ph: rnd() * 6.3 });
      // ทางเดินของสัญญาณ: โมดูลย่อย → โมดูลหลัก → ชิป (flows) และกลับทาง (outs)
      if (on) {
        NET_SUB.forEach((n, k) => {
          flows.push(mk([Q[k], P[n.parent], hub], k));
          outs.push(mk([hub, P[n.parent], Q[k]], k));
        });
      }
    }

    const ln = (A: Pt, B: Pt, a: number, w = 1) => {
      c.lineWidth = w;
      c.strokeStyle = white(a);
      c.beginPath();
      c.moveTo(A[0], A[1]);
      c.lineTo(B[0], B[1]);
      c.stroke();
    };
    const grow = (A: Pt, B: Pt, g: number, a: number, w = 1) => {
      if (g > 0) ln(A, [A[0] + (B[0] - A[0]) * g, A[1] + (B[1] - A[1]) * g], a, w);
    };
    const fillDot = (q: Pt, r: number, a: number) => {
      c.fillStyle = white(a);
      c.beginPath();
      c.arc(q[0], q[1], r, 0, TAU);
      c.fill();
    };
    function pulse(p: Path, head: number, bright: number) {
      if (head < 0 || head > p.total + TAIL) return;
      c.lineWidth = 1.5;
      for (let j = 0; j < 9; j++) {
        const d2 = head - (TAIL * j) / 9, d1 = head - (TAIL * (j + 1)) / 9;
        if (d2 < 0 || d1 > p.total) continue;
        // ท่อนที่คร่อมจุดหักต้องวาดผ่านจุดหัก ไม่ตัดมุม
        const A = at(p, d1), B = at(p, d2);
        let mid: Pt | null = null;
        for (let k = 1; k < p.cum.length - 1; k++) if (p.cum[k] > d1 && p.cum[k] < d2) mid = p.pts[k];
        c.strokeStyle = white(bright * Math.pow(1 - j / 9, 1.7));
        c.beginPath();
        c.moveTo(A[0], A[1]);
        if (mid) c.lineTo(mid[0], mid[1]);
        c.lineTo(B[0], B[1]);
        c.stroke();
      }
      if (head <= p.total) {
        const q = at(p, head);
        c.shadowColor = "rgba(200,212,235,.95)";
        c.shadowBlur = 10;
        fillDot(q, 2, 0.95);
        c.shadowBlur = 0;
      }
    }

    // ดัชนีของ ndEls: 0..NS-1 = โมดูลย่อย · NS.. = โมดูลหลัก
    const related = (k: number, j: number) => k === j || (k < NS ? j === NS + NET_SUB[k].parent : j < NS && NET_SUB[j].parent === k - NS);
    const litSec = (i: number) => success || (hov !== null && (hov === i || (hov >= NS && NET_SUB[i].parent === hov - NS)));
    const litPrim = (i: number) => success || (hov !== null && (hov === NS + i || (hov < NS && NET_SUB[hov].parent === i)));

    function draw(now: number) {
      if (!alive) return;
      const t = now / 1000;
      // p = ความคืบหน้าของการ "งอก" ตอนเปิดหน้า (ครั้งเดียว 1.8 วินาที)
      const p = reduce ? 1 : 1 - Math.pow(1 - Math.min(1, (now - t0) / 1800), 3);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      wake += (wakeT - wake) * (reduce ? 1 : 0.06);
      ox += (tox - ox) * 0.06;
      oy += (toy - oy) * 0.06;
      orb += dt * (1 + wake * 2.2);
      map.style.transform = `translate(${ox.toFixed(2)}px,${oy.toFixed(2)}px)`;
      const boost = 1 + wake * 0.7, some = hov !== null && !success;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, W, H);
      c.lineCap = "round";
      c.lineJoin = "round";

      // จุดดาว: ลึกไม่เท่ากัน กะพริบเบา ๆ ลอยขึ้นช้า ๆ และเลื่อนสวนเมาส์ตามความลึก
      for (const st of stars) {
        const x = (((st.x * W + ox * st.z * 3.2) % W) + W) % W;
        const y = (((st.y * H + oy * st.z * 3.2 - (reduce ? 0 : t * st.z * 3)) % H) + H) % H;
        fillDot([x, y], 0.5 + st.z * 0.8, (0.1 + 0.42 * st.z) * (0.6 + 0.4 * Math.sin(t * 1.3 + st.ph)) * p * (some ? 0.6 : 1));
      }

      // ชั้นนอกสุด (เลื่อนตามเมาส์มากกว่า): ใยชั้นนอกและจุดปลาย
      c.save();
      c.translate(ox * 1.9, oy * 1.9);
      if (web2.length > 2 && p > 0.8) {
        c.lineWidth = 1;
        c.strokeStyle = white((some ? 0.03 : 0.06) * sg(p, 0.8, 1) * boost);
        c.beginPath();
        web2.forEach((q, n) => (n === 0 ? c.moveTo(q[0], q[1]) : c.lineTo(q[0], q[1])));
        c.closePath();
        c.stroke();
      }
      for (const d of dust) {
        const f = sg(p, d.far ? 0.75 : 0.6, 1);
        grow(d.from, d.to, f, (some ? 0.05 : d.far ? 0.075 : 0.11) * boost);
        if (f >= 1) fillDot(d.to, 1.4, some ? 0.15 : 0.3);
      }
      c.restore();

      // ชั้นโครงข่าย
      c.save();
      c.translate(ox, oy);
      if (on) {
        // วงรอบชิป: วงจาง วงประ และวงโคจรหมุนสองชั้น (ไม่ใช่วงที่แผ่ออก)
        c.lineWidth = 1;
        c.strokeStyle = white(0.07 * p * boost);
        c.beginPath();
        c.arc(hub[0], hub[1], R * 0.45, 0, TAU);
        c.stroke();
        c.setLineDash([2, 8]);
        c.lineDashOffset = -orb * 4;
        c.beginPath();
        c.arc(hub[0], hub[1], R * 0.92, 0, TAU);
        c.stroke();
        c.setLineDash([]);
        c.strokeStyle = white(0.2 * p * boost);
        for (let k = 0; k < 3; k++) {
          const a = orb * 0.09 + (k * TAU) / 3;
          c.beginPath();
          c.arc(hub[0], hub[1], R * 0.68, a, a + 0.55);
          c.stroke();
        }
        for (let k = 0; k < 5; k++) {
          const a = -orb * 0.05 + (k * TAU) / 5;
          c.beginPath();
          c.arc(hub[0], hub[1], R * 1.16, a, a + 0.3);
          c.stroke();
        }
        if (p > 0.7) {
          c.strokeStyle = white((some ? 0.04 : 0.09) * sg(p, 0.7, 1) * boost);
          c.beginPath();
          web.forEach((qi, n) => (n === 0 ? c.moveTo(Q[qi][0], Q[qi][1]) : c.lineTo(Q[qi][0], Q[qi][1])));
          c.closePath();
          c.stroke();
        }
      }
      Q.forEach((q, i) => {
        const lit = litSec(i);
        grow(P[NET_SUB[i].parent], q, sg(p, 0.35, 0.85), lit ? 0.9 : some ? 0.07 : 0.22 * boost, lit ? 1.6 : 1);
      });
      P.forEach((q, i) => {
        const lit = litPrim(i);
        grow(hub, q, sg(p, 0, 0.5), lit ? 0.95 : some ? 0.1 : 0.36 * boost, lit ? 1.7 : 1);
      });
      if (!reduce && p >= 1) {
        flows.forEach((f, i) => {
          const lit = litSec(i);
          if (some && !lit) return;
          pulse(f, (t * f.sp * (1 + wake * 0.6) + f.ph) % (f.total + TAIL + f.gap), 0.9);
          if (lit) pulse(f, (t * 300 + i * 90) % (f.total + TAIL + 40), 1);
        });
        bursts = bursts.filter((b) => now - b.t0 <= b.dur);
        for (const b of bursts) {
          const f = (now - b.t0) / b.dur;
          if (f >= 0) pulse(b.p, f * (b.p.total + TAIL), 1);
        }
      }
      c.restore();
      if (!reduce) raf = requestAnimationFrame(draw);
    }
    const redraw = () => {
      if (reduce) draw(performance.now());
    };

    function setHov(k: number | null) {
      hov = k;
      map.classList.toggle("hov", k !== null);
      ndEls.forEach((el, j) => el.classList.toggle("on", k !== null && related(k, j)));
      redraw();
    }
    ndEls.forEach((el, k) => {
      el.addEventListener("pointerenter", () => setHov(k), opt);
      el.addEventListener("pointerleave", () => setHov(null), opt);
    });
    root.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse" || reduce || !on) return;
      const r = root.getBoundingClientRect();
      tox = ((e.clientX - r.left) / r.width - 0.5) * -18;
      toy = ((e.clientY - r.top) / r.height - 0.5) * -14;
    }, opt);

    let waking = false;
    const syncWake = () => {
      wakeT = waking || success ? 1 : 0;
      map.classList.toggle("awake", waking || success);
      redraw();
    };
    api.current = {
      setWake(v) {
        waking = v;
        syncWake();
      },
      key() {
        if (!reduce && outs.length && bursts.length < 14) bursts.push({ p: outs[Math.floor(Math.random() * outs.length)], t0: performance.now(), dur: 620 });
      },
      converge() {
        if (!reduce) flows.forEach((f, k) => bursts.push({ p: f, t0: performance.now() + k * 45, dur: 850 }));
      },
      setSuccess(v) {
        success = v;
        syncWake();
      },
    };

    const ro = new ResizeObserver(() => {
      build();
      redraw();
    });
    ro.observe(root);
    build();
    if (reduce) draw(performance.now());
    else raf = requestAnimationFrame(draw);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ac.abort();
      ro.disconnect();
      api.current = { setWake() {}, key() {}, converge() {}, setSuccess() {} };
    };
  }, []);

  return (
    <>
      <canvas ref={cvRef} className="nxlg-wire" aria-hidden />
      <section className="nxlg-scene">
        {/* --i = ลำดับการผุดตอนเปิดหน้า: โมดูลหลัก 0–3 แล้วโมดูลย่อย 4–11 */}
        <div ref={mapRef} className="nxlg-map" aria-hidden>
          {NET_SUB.map((n, i) => (
            <span key={n.label} className="nxlg-nd s" style={vars({ "--x": `${n.x}%`, "--y": `${n.y}%`, "--i": i + NET_MAIN.length })}>
              <i>
                <svg {...svgProps} width="18" height="18" strokeWidth="1.3" dangerouslySetInnerHTML={{ __html: n.icon }} />
              </i>
              <span>{n.label}</span>
            </span>
          ))}
          {NET_MAIN.map((n, i) => (
            <span key={n.label} className="nxlg-nd" style={vars({ "--x": `${n.x}%`, "--y": `${n.y}%`, "--i": i })}>
              <i>
                <svg {...svgProps} width="22" height="22" strokeWidth="1.3" dangerouslySetInnerHTML={{ __html: n.icon }} />
              </i>
              <span>{n.label}</span>
            </span>
          ))}
          <i className="nxlg-chip" style={vars({ "--x": `${NET_HUB[0]}%`, "--y": `${NET_HUB[1]}%` })}>
            <svg {...svgProps} width="30" height="30" strokeWidth="1.2" dangerouslySetInnerHTML={{ __html: NET_CORE_ICON }} />
          </i>
        </div>
        <div className="nxlg-id">
          <div>
            <p className="nxlg-name" translate="no">
              <span className="nx-wordmark" role="img" aria-label="Nexus" />
            </p>
            {/* แท็กไลน์ที่ตกลงกันไว้ ห้ามแต่งใหม่ — ข้อความเดียวกับบาน Nexus ของหน้าเลือกระบบ (src/app/page.tsx) */}
            <p className="nxlg-lede">แพลตฟอร์มศูนย์รวมโครงสร้างพื้นฐานและการจัดการสินทรัพย์อัจฉริยะ ครบทั้งอุปกรณ์ งานซ่อม จัดซื้อ และงบประมาณ</p>
          </div>
        </div>
      </section>
    </>
  );
}
