"use client";

import { useEffect, useRef } from "react";

/**
 * ภาพหลังของหน้าเลือกระบบ ( / ) — วาดสดด้วย canvas ทั้งสองซีก และเป็นคนขยับเส้นแบ่งซีก
 * แบบที่อนุมัติ: docs/mockups/landing-nx-minimal-b.html · CSS: nx-portal.css
 *
 *   ซีก Checkpoint = หน้าปัด 24 ชั่วโมงของวันนี้ (เส้นของวันยาวถึงเวลาจริง เข็มวินาทีเดินจริง)
 *                    + วงรอบ 4 จุดตรวจที่มีจุดแสงวิ่งวน · พื้นเป็นตารางจุดแบบกระดาษแบบฟอร์ม
 *   ซีก Nexus      = แผนที่โมดูลของระบบ ต่อเข้าจุดกลางจุดเดียว · พื้นเป็นฝุ่นแสงลอย
 *
 * ของที่ขยับได้มีแต่ "เวลาจริง" กับ "โครงสร้างของระบบ" — ห้ามเติมอะไรที่อ่านเป็นสถานะระบบ
 * (หน้านี้ไม่ได้ต่อ health check ของระบบไหนเลย และ Checkpoint เป็นคนละ deployment)
 *
 * คอมโพเนนต์นี้ render แค่ <canvas> แล้วไปเกาะ element ของ server component ผ่าน class:
 *   .nxlp (ราก · เขียน data-on และ --split) · .nxlp-half.l/.r · .nxlp-body
 * ผู้ใช้ที่ตั้งลดการเคลื่อนไหว: วาดภาพนิ่งเฟรมเดียว ไม่ขยายซีก และวาดใหม่เฉพาะเมื่อขนาดจอเปลี่ยน
 */

type Pt = [number, number];
type Side = "l" | "r";

const TAU = Math.PI * 2;
const TOP = -Math.PI / 2;

/** สีของแอป Checkpoint เอง (--accent / --lp-signal ใน semed-it-daily-check) — ใช้เฉพาะซีกซ้าย */
const ACCENT = "129,140,248";
const SIGNAL = "34,211,238";

const STOPS = ["ห้องเซิร์ฟเวอร์", "ฐานข้อมูล", "สำรองข้อมูล", "อนุมัติ"];
/** รหัสแบบฟอร์มจริงของ Checkpoint (FM-IT-04 ตรวจห้องเซิร์ฟเวอร์ประจำวัน · 05/06/07 สำรองข้อมูล) */
const CODES = ["FM-IT-04", "", "FM-IT-05 / 06 / 07", ""];

type Node = { a: number; d: number; t: string; ph: number };
type SubNode = Node & { p: number };
const PRIM: Node[] = [
  { a: -148, d: 0.46, t: "อุปกรณ์", ph: 0 },
  { a: -42, d: 0.44, t: "งานซ่อม", ph: 1.7 },
  { a: 168, d: 0.43, t: "จัดซื้อ", ph: 3.4 },
  { a: 14, d: 0.46, t: "งบประมาณ", ph: 5.1 },
];
const SEC: SubNode[] = [
  { p: 0, a: -166, d: 0.72, t: "ยืม-คืน", ph: 6.8 },
  { p: 0, a: -131, d: 0.84, t: "ซอฟต์แวร์", ph: 8.5 },
  { p: 0, a: -106, d: 0.8, t: "เครือข่าย", ph: 10.2 },
  { p: 1, a: -66, d: 0.9, t: "คำร้อง", ph: 11.9 },
  { p: 1, a: -20, d: 0.93, t: "PM", ph: 13.6 },
  { p: 2, a: 141, d: 0.9, t: "คลัง", ph: 15.3 },
  { p: 3, a: 50, d: 0.9, t: "โครงการ", ph: 17 },
  { p: 3, a: 6, d: 0.88, t: "KPI", ph: 18.7 },
];
/** ลำดับโมดูลย่อยตามมุม ใช้ลากใยรอบนอก */
const WEB = [0, 1, 2, 3, 4, 7, 6, 5];

/** สุ่มแบบมี seed — ตำแหน่งฝุ่นต้องเหมือนเดิมทุกครั้งที่เปิดหน้า */
function seeded(seedStart: number) {
  let seed = seedStart;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}
const rnd = seeded(7);
const DUST = Array.from({ length: 16 }, () => {
  const p = Math.floor(rnd() * SEC.length);
  return { p, a: SEC[p].a + (rnd() - 0.5) * 46, d: 1.08 + rnd() * 0.22, t: "", ph: rnd() * 9 };
});
const STARS = Array.from({ length: 160 }, () => ({ x: rnd(), y: rnd(), z: 0.25 + rnd() * 0.75, ph: rnd() * 6.3 }));

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const seg = (p: number, a: number, b: number) => clamp01((p - a) / (b - a));
const rgba = (c: string, a: number) => `rgba(${c},${clamp01(a).toFixed(3)})`;

// เวลาและวันที่ตามเวลาไทยเสมอ ไม่ว่าเครื่องผู้ใช้ตั้งโซนไหน
const fmtT = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone: "Asia/Bangkok" });
const fmtD = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok" });
function nowTH() {
  const d = new Date();
  const p = fmtT.format(d).split(":");
  const h = Number(p[0]) % 24;
  return { frac: (h * 3600 + Number(p[1]) * 60 + Number(p[2])) / 86400, hm: `${p[0]}:${p[1]}`, date: fmtD.format(d) };
}

export function PortalField() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv0 = ref.current;
    const root0 = cv0?.closest<HTMLElement>(".nxlp");
    const ctx0 = cv0?.getContext("2d");
    const halfL = root0?.querySelector<HTMLElement>(".nxlp-half.l");
    const halfR = root0?.querySelector<HTMLElement>(".nxlp-half.r");
    const bodyL = halfL?.querySelector<HTMLElement>(".nxlp-body");
    const bodyR = halfR?.querySelector<HTMLElement>(".nxlp-body");
    if (!cv0 || !root0 || !ctx0 || !halfL || !halfR || !bodyL || !bodyR) return;
    const cv: HTMLCanvasElement = cv0, root: HTMLElement = root0, ctx: CanvasRenderingContext2D = ctx0;
    const halves: Record<Side, HTMLElement> = { l: halfL, r: halfR };
    const bodies: Record<Side, HTMLElement> = { l: bodyL, r: bodyR };

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const wide = window.matchMedia("(min-width: 821px)");
    const cs = getComputedStyle(root);
    // ฟอนต์ของ next/font มีชื่อ family แบบ hash — อ่านชื่อจริงจาก CSS ที่คำนวณแล้ว ไม่เขียนชื่อเอง
    const TH_FONT = cs.fontFamily;
    const MONO = cs.getPropertyValue("--nx-mono").trim() || "ui-monospace, monospace";
    const INK = cs.getPropertyValue("--nx-w").trim().split(/\s+/).join(",") || "255,255,255";
    const BG = cs.getPropertyValue("--nx-bg").trim() || "#060709";

    const S = {
      split: 0.5, target: 0.5, bl: 0.78, br: 0.78, tbl: 0.78, tbr: 0.78,
      mx: 0.5, my: 0.5, tmx: 0.5, tmy: 0.5, ptx: 0, pty: 0, hasPtr: false,
      W: 0, H: 0, dpr: 1, t0: performance.now(),
    };
    let raf = 0;
    let alive = true;

    const ink = (a: number) => rgba(INK, a);
    const acc = (a: number) => rgba(ACCENT, a);
    const sig = (a: number) => rgba(SIGNAL, a);
    const glow = (v: number, c = "rgba(200,212,235,.9)") => {
      ctx.shadowColor = c;
      ctx.shadowBlur = v;
    };
    const dot = (x: number, y: number, r: number) => {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
    };
    const near = (x: number, y: number, rad: number) => {
      if (!S.hasPtr) return 0;
      const dx = x - S.ptx, dy = y - S.pty;
      return Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) / rad);
    };

    function resize() {
      const r = root.getBoundingClientRect();
      S.dpr = Math.min(window.devicePixelRatio || 1, 2);
      S.W = r.width;
      S.H = r.height;
      cv.width = Math.round(S.W * S.dpr);
      cv.height = Math.round(S.H * S.dpr);
    }

    /** พื้นซีก Checkpoint: ตารางจุดเรียงแถวแบบกระดาษแบบฟอร์ม จุดใกล้เมาส์สว่างเป็นคราม */
    function grid(x0: number, y0: number, w: number, h: number, cx: number, cy: number, R: number, b: number, px: number, py: number, p: number) {
      const sp = 30, gx0 = cx - px * 6, gy0 = cy - py * 4;
      for (let i = -Math.ceil((gx0 - x0) / sp); i <= Math.ceil((x0 + w - gx0) / sp); i++) {
        for (let j = -Math.ceil((gy0 - y0) / sp); j <= Math.ceil((y0 + h - gy0) / sp); j++) {
          const x = gx0 + i * sp, y = gy0 + j * sp;
          const fall = Math.max(0, 1 - (Math.sqrt(i * i + j * j) * sp) / (R * 1.9));
          const nb = near(x, y, 150), major = i % 4 === 0 && j % 4 === 0;
          const s = (major ? 2.4 : 1.5) + nb * 1.6;
          ctx.fillStyle = nb > 0.05 ? acc((0.2 + nb * 0.75) * b * p) : ink((0.12 + (major ? 0.6 : 0.32) * fall) * b * p);
          ctx.fillRect(x - s / 2, y - s / 2, s, s);
        }
      }
    }

    /** พื้นซีก Nexus: ฝุ่นแสงลึกไม่เท่ากัน ลอยขึ้นช้า ๆ และขยับตามเมาส์ */
    function stars(t: number, p: number, px: number, py: number) {
      const { W, H } = S;
      for (const s of STARS) {
        const x = (((s.x * W - px * s.z * 28) % W) + W) % W;
        const y = (((s.y * H - py * s.z * 18 - (reduce ? 0 : t * s.z * 3)) % H) + H) % H;
        ctx.fillStyle = ink((0.1 + 0.42 * s.z) * (0.6 + 0.4 * Math.sin(t * 1.3 + s.ph)) * p);
        dot(x, y, 0.5 + s.z * 0.8);
        ctx.fill();
      }
    }

    /** หน้าปัด 24 ชม. + วงรอบ 4 จุดตรวจ · cut = ขอบบนของตัวหนังสือ ป้ายที่ต่ำกว่านั้นไม่วาด */
    function dial(cx: number, cy: number, R: number, b: number, t: number, p: number, px: number, py: number, cut: number) {
      const big = R >= 150;
      const ox = cx - px * 14, oy = cy - py * 10;
      ctx.lineWidth = 1;
      ctx.lineCap = "butt";
      for (let i = 0; i < 96; i++) {
        if (i / 96 > p) break;
        const a = TOP + (i / 96) * TAU;
        const six = i % 24 === 0, hour = i % 4 === 0;
        const nb = near(ox + Math.cos(a) * R, oy + Math.sin(a) * R, 170);
        const len = (six ? 13 : hour ? 7 : 3) + nb * 12;
        ctx.strokeStyle = ink(((six ? 0.7 : hour ? 0.36 : 0.16) + nb * 0.6) * b);
        ctx.beginPath();
        ctx.moveTo(ox + Math.cos(a) * (R - len), oy + Math.sin(a) * (R - len));
        ctx.lineTo(ox + Math.cos(a) * R, oy + Math.sin(a) * R);
        ctx.stroke();
      }
      // เส้นเล็ง + วงนอกหมุนช้า + วงสเกลหมุนสวน
      ctx.strokeStyle = ink(0.06 * b * p);
      ctx.beginPath();
      ctx.moveTo(ox - R * 1.4, oy); ctx.lineTo(ox + R * 1.4, oy);
      ctx.moveTo(ox, oy - R * 1.4); ctx.lineTo(ox, oy + R * 1.4);
      ctx.stroke();
      ctx.setLineDash([1, 9]);
      ctx.lineDashOffset = -t * 7;
      ctx.strokeStyle = ink(0.32 * b * p);
      dot(ox, oy, R * 1.09);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = ink(0.17 * b * p);
      for (let i = 0; i < 12; i++) {
        const a = -t * 0.06 + (i * TAU) / 12;
        ctx.beginPath();
        ctx.arc(ox, oy, R * 0.79, a, a + 0.2);
        ctx.stroke();
      }
      // เข็มวินาทีจริง เดินทีละขีดแบบนาฬิกา ไม่ไหลเรียบ
      const ss = (Date.now() % 60000) / 1000, sf = Math.floor(ss), sfr = Math.min(1, (ss - sf) / 0.22);
      const sa = TOP + ((sf + (reduce ? 0 : 1 - Math.pow(1 - sfr, 3))) / 60) * TAU;
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 14; i++) {
        ctx.strokeStyle = sig(0.8 * Math.pow(i / 14, 2) * b * p);
        ctx.beginPath();
        ctx.arc(ox, oy, R + 9, sa - 0.22 * (1 - i / 14), sa - 0.22 * (1 - (i + 1) / 14) + 0.003);
        ctx.stroke();
      }
      glow(12, sig(0.9));
      ctx.fillStyle = sig(0.95 * b * p);
      dot(ox + Math.cos(sa) * (R + 9), oy + Math.sin(sa) * (R + 9), 2);
      ctx.fill();
      glow(0);
      ctx.lineWidth = 1;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      if (big) {
        ctx.font = `12px ${MONO}`;
        ctx.fillStyle = ink(0.55 * b * seg(p, 0.6, 1));
        ["00", "06", "12", "18"].forEach((s, k) => {
          const a = TOP + (k * TAU) / 4, y = oy + Math.sin(a) * (R - 46);
          if (y < cut - 20) ctx.fillText(s, ox + Math.cos(a) * (R - 46), y);
        });
      }
      // ส่วนของวันที่ผ่านมาแล้ว สว่างขึ้นเรื่อย ๆ จนถึงตอนนี้
      const n = nowTH(), rr = R - 26, an = TOP + n.frac * TAU * p;
      ctx.lineWidth = 5;
      ctx.strokeStyle = ink(0.07 * b);
      dot(ox, oy, rr);
      ctx.stroke();
      if (an - TOP > 0.004) {
        // วงแหวนหนาแบบการ์ด "สถานะอุปกรณ์" ของ Dashboard · ไล่ความเข้มด้วย conic gradient เส้นเดียว
        // (วาดเป็นท่อนสั้นไล่ alpha แล้วเส้นหนา 5px จะเห็นรอยต่อเป็นท่อน ๆ)
        const cg = ctx.createConicGradient(TOP, ox, oy);
        const stop = Math.min(1, (an - TOP) / TAU);
        cg.addColorStop(0, acc(0.1 * b));
        cg.addColorStop(stop * 0.6, acc(0.4 * b));
        cg.addColorStop(stop, acc(b));
        cg.addColorStop(Math.min(1, stop + 0.0005), acc(0));
        ctx.strokeStyle = cg;
        ctx.beginPath();
        ctx.arc(ox, oy, rr, TOP, an);
        ctx.stroke();
        glow(18, acc(0.95));
        ctx.lineCap = "round";
        ctx.strokeStyle = acc(0.9 * b);
        ctx.beginPath();
        ctx.arc(ox, oy, rr, Math.max(TOP, an - 0.3), an);
        ctx.stroke();
        ctx.lineCap = "butt";
        glow(0);
      }
      const nx = ox + Math.cos(an) * rr, ny = oy + Math.sin(an) * rr, ph = reduce ? 0.4 : (t * 0.5) % 1;
      ctx.lineWidth = 1;
      ctx.strokeStyle = acc((1 - ph) * 0.7 * b);
      dot(nx, ny, 8 + ph * 18);
      ctx.stroke();
      glow(20, acc(1));
      ctx.fillStyle = ink(b);
      dot(nx, ny, 5.5);
      ctx.fill();
      glow(0);
      if (big && ny < cut - 20) {
        ctx.font = `500 13px ${MONO}`;
        ctx.fillStyle = ink(0.95 * b * seg(p, 0.85, 1));
        ctx.fillText(n.hm, ox + Math.cos(an) * (rr - 58), oy + Math.sin(an) * (rr - 58));
      }

      // วงรอบ 4 จุดตรวจ บนแผ่นแก้ว (แสงตกจากซ้ายบน) · จุดแสงวิ่งวน ผ่านจุดไหนจุดนั้นสว่าง
      const ix = cx - px * 28, iy = cy - py * 20, r = R * 0.54, ca = TOP + t * 0.5;
      const dg = ctx.createRadialGradient(ix - r * 0.4, iy - r * 0.55, 0, ix, iy, r);
      dg.addColorStop(0, ink(0.085 * b * p));
      dg.addColorStop(0.7, ink(0.012 * b * p));
      dg.addColorStop(1, ink(0));
      ctx.fillStyle = dg;
      dot(ix, iy, r);
      ctx.fill();
      const rim = ctx.createLinearGradient(ix - r, iy - r, ix + r, iy + r);
      rim.addColorStop(0, ink(0.75 * b * p));
      rim.addColorStop(0.45, ink(0.12 * b * p));
      rim.addColorStop(1, ink(0.3 * b * p));
      ctx.strokeStyle = rim;
      ctx.lineWidth = 1.3;
      dot(ix, iy, r);
      ctx.stroke();
      const rim2 = ctx.createLinearGradient(ox - R, oy - R, ox + R, oy + R);
      rim2.addColorStop(0, ink(0.5 * b * p));
      rim2.addColorStop(0.5, ink(0.05 * b * p));
      rim2.addColorStop(1, ink(0.22 * b * p));
      ctx.strokeStyle = rim2;
      ctx.lineWidth = 1;
      dot(ox, oy, R + 1);
      ctx.stroke();
      ctx.setLineDash([2, 7]);
      ctx.lineDashOffset = t * 5;
      ctx.strokeStyle = ink(0.22 * b * p);
      dot(ix, iy, r * 0.44);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 28; i++) {
        ctx.strokeStyle = sig(0.95 * Math.pow(i / 28, 2) * b * p);
        ctx.beginPath();
        ctx.arc(ix, iy, r, ca - 1.25 * (1 - i / 28), ca - 1.25 * (1 - (i + 1) / 28) + 0.004);
        ctx.stroke();
      }
      glow(18, sig(1));
      ctx.fillStyle = ink(b * p);
      dot(ix + Math.cos(ca) * r, iy + Math.sin(ca) * r, 2.8);
      ctx.fill();
      glow(0);
      ctx.lineWidth = 1;
      for (let i = 0; i < 4; i++) {
        const a = TOP + (i * TAU) / 4;
        const d = Math.abs(((((ca - a) % TAU) + TAU + Math.PI) % TAU) - Math.PI);
        const hot = Math.max(0, 1 - d / 0.7) * p;
        const sx = ix + Math.cos(a) * r, sy = iy + Math.sin(a) * r, show = seg(p, 0.25 + i * 0.15, 0.5 + i * 0.15);
        ctx.fillStyle = BG;
        dot(sx, sy, 6.5);
        ctx.fill();
        ctx.strokeStyle = ink((0.5 + 0.5 * hot) * b * show);
        dot(sx, sy, 6.5);
        ctx.stroke();
        if (hot > 0) {
          ctx.fillStyle = sig(hot * b);
          dot(sx, sy, 2.4);
          ctx.fill();
          ctx.strokeStyle = sig(hot * 0.5 * b);
          dot(sx, sy, 6.5 + (1 - hot) * 18);
          ctx.stroke();
        }
        if (!big) continue;
        let lx = sx, ly = sy;
        let al: CanvasTextAlign = "center";
        if (i === 0) ly += 26;
        else if (i === 2) ly -= 26;
        else if (i === 1) { lx -= 16; al = "right"; }
        else { lx += 16; al = "left"; }
        if (ly >= cut - 24) continue;
        ctx.font = `500 13px ${TH_FONT}`;
        ctx.textAlign = al;
        ctx.fillStyle = ink((0.62 + 0.38 * hot) * b * show);
        ctx.fillText(STOPS[i], lx, ly);
        if (CODES[i]) {
          ctx.font = `12px ${MONO}`;
          ctx.fillStyle = acc((0.75 + 0.25 * hot) * b * show);
          ctx.fillText(CODES[i], lx, ly + (i === 0 ? 20 : -20));
        }
      }
      if (r >= 125 && iy < cut - 24) {
        ctx.font = `13px ${TH_FONT}`;
        ctx.textAlign = "center";
        ctx.fillStyle = ink(0.6 * b * seg(p, 0.8, 1));
        ctx.fillText(n.date, ix, iy);
      }
    }

    /** แผนที่โมดูล: จุดกลาง → 4 เรื่องหลัก → โมดูลย่อย มีแสงวิ่งจากปลายเข้าหาจุดกลาง */
    function net(cx: number, cy: number, R: number, b: number, t: number, p: number, px: number, py: number, cut: number) {
      const big = R >= 170;
      const pos = (o: { a: number; d: number; ph: number }, depth: number): Pt => {
        const a = (o.a * Math.PI) / 180, w = reduce ? 0 : 1;
        return [
          cx + Math.cos(a) * o.d * R + Math.sin(t * 0.42 + o.ph) * 5 * w - px * depth,
          cy + Math.sin(a) * o.d * R + Math.cos(t * 0.35 + o.ph) * 5 * w - py * depth * 0.7,
        ];
      };
      const link = (A: Pt, B: Pt, g: number, alpha: number) => {
        if (g <= 0) return;
        ctx.strokeStyle = ink(alpha * b);
        ctx.beginPath();
        ctx.moveTo(A[0], A[1]);
        ctx.lineTo(A[0] + (B[0] - A[0]) * g, A[1] + (B[1] - A[1]) * g);
        ctx.stroke();
      };
      const hub: Pt = [cx - px * 10, cy - py * 7];
      const P = PRIM.map((o) => pos(o, 20));
      const Q = SEC.map((o) => pos(o, 32));
      ctx.lineWidth = 1;
      ctx.strokeStyle = ink(0.07 * b * p);
      dot(hub[0], hub[1], R * 0.45);
      ctx.stroke();
      ctx.setLineDash([2, 8]);
      ctx.lineDashOffset = -t * 4;
      dot(hub[0], hub[1], R * 0.92);
      ctx.stroke();
      ctx.setLineDash([]);
      // วงโคจรหมุนสองชั้น + ใยรอบนอก
      ctx.strokeStyle = ink(0.2 * b * p);
      for (let k = 0; k < 3; k++) {
        const oa = t * 0.09 + (k * TAU) / 3;
        ctx.beginPath();
        ctx.arc(hub[0], hub[1], R * 0.68, oa, oa + 0.55);
        ctx.stroke();
      }
      for (let k = 0; k < 5; k++) {
        const oa = -t * 0.05 + (k * TAU) / 5;
        ctx.beginPath();
        ctx.arc(hub[0], hub[1], R * 1.16, oa, oa + 0.3);
        ctx.stroke();
      }
      ctx.strokeStyle = ink(0.08 * b * seg(p, 0.7, 1));
      ctx.beginPath();
      WEB.forEach((qi, n) => (n === 0 ? ctx.moveTo(Q[qi][0], Q[qi][1]) : ctx.lineTo(Q[qi][0], Q[qi][1])));
      ctx.closePath();
      ctx.stroke();
      for (const o of DUST) {
        const D = pos(o, 44), g = seg(p, 0.6, 1);
        link(Q[o.p], D, g, 0.1);
        ctx.fillStyle = ink(0.3 * b * g);
        dot(D[0], D[1], 1.3);
        ctx.fill();
      }
      SEC.forEach((o, i) => link(P[o.p], Q[i], seg(p, 0.3, 0.8), 0.2));
      PRIM.forEach((_, i) => link(hub, P[i], seg(p, 0, 0.5), 0.34));
      if (p >= 1 && !reduce) {
        glow(10);
        SEC.forEach((o, i) => {
          const u = (t * 0.2 + o.ph * 0.37) % 1;
          const [A, B, f] = u < 0.5 ? [Q[i], P[o.p], u * 2] : [P[o.p], hub, (u - 0.5) * 2];
          ctx.fillStyle = ink(Math.sin(u * Math.PI) * 0.95 * b);
          dot(A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f, 1.9);
          ctx.fill();
        });
        glow(0);
      }
      ctx.textBaseline = "middle";
      Q.forEach((c, i) => {
        const g = seg(p, 0.55, 0.9), fq = near(c[0], c[1], 130);
        ctx.fillStyle = BG;
        dot(c[0], c[1], 3.5);
        ctx.fill();
        ctx.strokeStyle = ink((0.55 + 0.45 * fq) * b * g);
        dot(c[0], c[1], 3.5);
        ctx.stroke();
        if (fq > 0) {
          ctx.fillStyle = ink(fq * b);
          dot(c[0], c[1], 1.6);
          ctx.fill();
          ctx.strokeStyle = ink(fq * 0.3 * b);
          dot(c[0], c[1], 3.5 + fq * 9);
          ctx.stroke();
        }
        if (big && c[1] < cut - 24) {
          const right = c[0] >= hub[0];
          ctx.font = `13px ${TH_FONT}`;
          ctx.textAlign = right ? "left" : "right";
          ctx.fillStyle = ink(0.62 * b * g);
          ctx.fillText(SEC[i].t, c[0] + (right ? 11 : -11), c[1]);
        }
      });
      P.forEach((c, i) => {
        const g = seg(p, 0.3, 0.6), fp = near(c[0], c[1], 150);
        ctx.fillStyle = BG;
        dot(c[0], c[1], 6.5);
        ctx.fill();
        ctx.strokeStyle = ink(0.85 * b * g);
        dot(c[0], c[1], 6.5);
        ctx.stroke();
        ctx.fillStyle = ink(0.9 * b * g);
        dot(c[0], c[1], 2.2);
        ctx.fill();
        if (fp > 0) {
          ctx.strokeStyle = ink(fp * 0.5 * b);
          dot(c[0], c[1], 6.5 + fp * 12);
          ctx.stroke();
        }
        if (R >= 130 && c[1] < cut - 24) {
          ctx.font = `500 14px ${TH_FONT}`;
          ctx.textAlign = "center";
          ctx.fillStyle = ink(0.96 * b * g);
          ctx.fillText(PRIM[i].t, c[0], c[1] + (c[1] < hub[1] ? -22 : 22));
        }
      });
      // จุดกลางเป็นเม็ดแก้วนิ่ง ๆ — ผู้ใช้สั่งเอาวงที่แผ่ออกจากจุดกลางออก (2569-10-07) ห้ามใส่กลับ
      const hg = ctx.createRadialGradient(hub[0] - 16, hub[1] - 20, 0, hub[0], hub[1], 58);
      hg.addColorStop(0, ink(0.16 * b * p));
      hg.addColorStop(1, ink(0));
      ctx.fillStyle = hg;
      dot(hub[0], hub[1], 58);
      ctx.fill();
      ctx.strokeStyle = ink(0.2 * b * p);
      dot(hub[0], hub[1], 22);
      ctx.stroke();
      ctx.fillStyle = BG;
      dot(hub[0], hub[1], 11);
      ctx.fill();
      ctx.strokeStyle = ink(0.9 * b);
      dot(hub[0], hub[1], 11);
      ctx.stroke();
      glow(18);
      ctx.fillStyle = ink(b);
      dot(hub[0], hub[1], 4);
      ctx.fill();
      glow(0);
    }

    function frame(now: number) {
      if (!alive) return;
      const t = (now - S.t0) / 1000, { W, H } = S, isWide = wide.matches;
      // p = ความคืบหน้าของการ "วาดตัวเองขึ้นมา" ตอนเปิดหน้า (ครั้งเดียว 2 วินาที)
      const p = reduce ? 1 : 1 - Math.pow(1 - Math.min(1, t / 2), 3);
      if (reduce) { S.split = S.target; S.bl = S.tbl; S.br = S.tbr; }
      S.split += (S.target - S.split) * 0.09;
      S.bl += (S.tbl - S.bl) * 0.08;
      S.br += (S.tbr - S.br) * 0.08;
      S.mx += (S.tmx - S.mx) * 0.06;
      S.my += (S.tmy - S.my) * 0.06;
      S.ptx = S.mx * W;
      S.pty = S.my * H;
      root.style.setProperty("--split", `${(isWide ? S.split * 100 : 50).toFixed(3)}%`);
      ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const rr = root.getBoundingClientRect();
      // จอแคบไม่มีเมาส์ให้ตาม — ไม่ขยับภาพ และไม่หรี่ซีกไหน
      const px = isWide ? (S.mx - 0.5) * 2 : 0, py = isWide ? (S.my - 0.5) * 2 : 0;

      if (S.hasPtr && isWide) {
        const pg = ctx.createRadialGradient(S.ptx, S.pty, 0, S.ptx, S.pty, 320);
        pg.addColorStop(0, "rgba(170,195,255,0.09)");
        pg.addColorStop(1, "rgba(170,195,255,0)");
        ctx.fillStyle = pg;
        ctx.fillRect(S.ptx - 320, S.pty - 320, 640, 640);
      }
      (["l", "r"] as const).forEach((k) => {
        const hr = halves[k].getBoundingClientRect(), br = bodies[k].getBoundingClientRect();
        const x0 = hr.left - rr.left, y0 = hr.top - rr.top, w = hr.width, h = hr.height, cut = br.top - rr.top;
        const b = isWide ? (k === "l" ? S.bl : S.br) : 1;
        const R = isWide ? Math.min(w * 0.49, h * 0.47) : Math.min(w * 0.47, h * 0.45);
        const cx = x0 + w / 2, cy = y0 + h * 0.5;
        ctx.save();
        ctx.beginPath();
        ctx.rect(x0, y0, w, h);
        ctx.clip();
        if (k === "l") grid(x0, y0, w, h, cx, cy, R, b, px, py, p);
        else stars(t, p, px, py);
        // ภาพเอียงตามเมาส์เล็กน้อยเหมือนวัตถุจริง
        ctx.save();
        if (isWide && !reduce) {
          ctx.translate(cx, cy);
          ctx.transform(1 - Math.abs(px) * 0.045, px * py * 0.025, px * py * 0.025, 1 - Math.abs(py) * 0.045, 0, 0);
          ctx.translate(-cx, -cy);
        }
        if (k === "l") dial(cx, cy, R, b, t, p, px, py, cut);
        else net(cx, cy, R * 1.02, b, t, p, px, py, cut);
        ctx.restore();
        // ภาพส่วนที่อยู่หลังตัวหนังสือหรี่ลง ให้ตัวหนังสือยังอ่านได้
        ctx.globalCompositeOperation = "destination-out";
        const fz = isWide ? 90 : 46;
        const g = ctx.createLinearGradient(0, cut - fz, 0, cut + 14);
        g.addColorStop(0, "rgba(0,0,0,0)");
        g.addColorStop(1, `rgba(0,0,0,${isWide ? 0.56 : 0.66})`);
        ctx.fillStyle = g;
        ctx.fillRect(x0, cut - fz, w, y0 + h - cut + fz);
        ctx.restore();
      });
      if (isWide) {
        const sx = Math.round(S.split * W) + 0.5, top = H * 0.2, moving = Math.min(1, Math.abs(S.target - S.split) * 14);
        const lg = ctx.createLinearGradient(0, top, 0, H);
        lg.addColorStop(0, ink(0));
        lg.addColorStop(0.4, ink((0.4 + moving * 0.4) * p));
        lg.addColorStop(1, ink(0.04));
        ctx.strokeStyle = lg;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx, top);
        ctx.lineTo(sx, H);
        ctx.stroke();
        // เส้นแบ่งเป็นเส้นนิ่ง — ผู้ใช้สั่งเอาลำแสงที่วิ่งลงตามเส้นออก (2569-10-07) ห้ามใส่กลับ
      }
      if (!reduce) raf = requestAnimationFrame(frame);
    }
    const redraw = () => {
      if (reduce) frame(performance.now());
    };

    function setActive(side: Side | "") {
      root.dataset.on = side;
      S.target = side === "l" ? 0.58 : side === "r" ? 0.42 : 0.5;
      S.tbl = side === "l" ? 1 : side === "r" ? 0.32 : 0.78;
      S.tbr = side === "r" ? 1 : side === "l" ? 0.32 : 0.78;
      redraw();
    }

    const ac = new AbortController();
    const opt = { signal: ac.signal };
    (["l", "r"] as const).forEach((k) => {
      const el = halves[k];
      el.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") setActive(k); }, opt);
      el.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") setActive(""); }, opt);
      el.addEventListener("focus", () => { if (el.matches(":focus-visible")) setActive(k); }, opt);
      el.addEventListener("blur", () => setActive(""), opt);
    });
    root.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      const r = root.getBoundingClientRect();
      S.tmx = (e.clientX - r.left) / r.width;
      S.tmy = (e.clientY - r.top) / r.height;
      S.hasPtr = true;
    }, opt);
    const ro = new ResizeObserver(() => { resize(); redraw(); });
    ro.observe(root);

    resize();
    const start = () => {
      if (!alive) return;
      S.t0 = performance.now();
      if (reduce) frame(S.t0);
      else raf = requestAnimationFrame(frame);
    };
    // รอฟอนต์ก่อนวาด ไม่งั้นป้ายบน canvas เฟรมแรก ๆ จะเป็นฟอนต์สำรอง
    document.fonts.ready.then(start);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ac.abort();
      ro.disconnect();
    };
  }, []);

  return <canvas ref={ref} className="nxlp-cv" aria-hidden />;
}
