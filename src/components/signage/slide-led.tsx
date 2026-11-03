"use client";

import { useLayoutEffect, useRef } from "react";
import type { LedLayer, Ori } from "@/lib/signage/slide-doc.pure";
import { fontVarName, ledTone, rgba } from "@/lib/signage/slide-render.pure";

// ป้ายไฟ LED แบบเม็ด (แบบที่ผู้ใช้อนุมัติ docs/mockups/signage-editor-e4.src.html)
// ทีวีมี RAM/GPU น้อย จึงไม่วาดเม็ดใหม่ทุกเฟรม: สร้างภาพข้อความ 1 พิกเซลต่อ 1 เม็ดไว้ครั้งเดียว แล้วอบเป็น "ม้วนเทป"
// (เม็ดกลม + แสงเรือง ของข้อความ 1 ชุด + ช่องว่าง) ไว้ล่วงหน้า — แต่ละจังหวะแค่ก๊อปม้วนเทปมาวางต่อกันเป็นสาย
// ข้อความวิ่งต่อกันไม่ขาด (ชุดถัดไปตามมาห่างหนึ่งช่องว่าง) เลื่อนทีละเม็ดแบบป้ายจริง ตามเวลาจริง (rAF) ไม่ใช่ setInterval
// ม้วนเทปใหญ่เกินที่ทีวีรับไหว (เม็ดเล็ก + ข้อความยาว) → ถอยไปวาดผ่านหน้ากากทีละเฟรมแบบเดิม

const mixHex = (a: string, b: string, t: number) => {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const A = p(a), B = p(b);
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(" ")})`;
};

// ม้วนเทปที่อบล่วงหน้าต้องไม่เกินนี้ (กว้างสุดของ canvas บนทีวีบางรุ่น / หน่วยความจำ ~24MB)
const TAPE_MAX_W = 8192, TAPE_MAX_AREA = 6_000_000;

// นาฬิกาของป้ายแต่ละแบบ — ทีวีสร้างสไลด์ใหม่ทุกรอบ (key = รอบ) ถ้าป้ายเดิมกลับมาทันทีให้วิ่งต่อจากที่ค้าง ไม่เริ่มใหม่
const clocks = new Map<string, { t0: number; seen: number }>();
const RESUME_MS = 1500;
function clockFor(sig: string, now: number) {
  for (const [k, v] of clocks) if (now - v.seen > 60_000) clocks.delete(k);
  let ck = clocks.get(sig);
  if (!ck || now - ck.seen > RESUME_MS) { ck = { t0: now, seen: now }; clocks.set(sig, ck); }
  return ck;
}

export function LedBoard({ l, ori, live }: { l: LedLayer; ori: Ori; live: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const W = l[ori].w, H = l[ori].h ?? 300;
  const sig = JSON.stringify([l.text, l.font, l.fsz, l.colors, l.mode, l.glow, l.frame, l.bg, l.clear, l.dim, l.dot, l.scroll, l.speed, W, H, live]);
  // layout effect: วาดเฟรมแรกก่อนจอแสดง — สไลด์ที่ถูกสร้างใหม่จึงไม่มีเฟรมว่าง (กะพริบ)
  useLayoutEffect(() => {
    const cv = ref.current;
    const c = cv?.getContext("2d");
    if (!cv || !c) return;
    let dead = false, raf = 0;
    let ck: { t0: number; seen: number } | null = null;
    const d = l.dot, m = l.frame ? 3 : 0;
    const cols = Math.floor(W / d), rows = Math.floor(H / d), useC = Math.max(1, cols - m * 2), useR = Math.max(1, rows - m * 2);
    const family = getComputedStyle(cv).getPropertyValue(fontVarName(l.font)).trim() || `'${l.font}'`;
    const lines = l.text.split("\n"), lh = Math.max(1, Math.floor(useR / lines.length));
    const font = `700 ${Math.max(4, Math.floor((lh * l.fsz) / 100))}px ${family}, sans-serif`;
    const mk = (w: number, h: number) => { const x = document.createElement("canvas"); x.width = w; x.height = h; return x; };
    const dots = (x: CanvasRenderingContext2D, nc: number, nr: number, ox: number, oy: number) => {
      x.beginPath();
      for (let r = 0; r < nr; r++) for (let q = 0; q < nc; q++) {
        const X = (q + ox) * d + d / 2, Y = (r + oy) * d + d / 2;
        x.moveTo(X + d * 0.4, Y); x.arc(X, Y, d * 0.4, 0, Math.PI * 2);
      }
      x.fill();
    };

    const start = () => {
      if (dead) return;
      cv.width = W; cv.height = H;
      // ภาพข้อความ: 1 พิกเซล = 1 เม็ด
      const probe = mk(1, 1).getContext("2d")!;
      probe.font = font;
      const tw = Math.max(1, Math.ceil(Math.max(...lines.map((t) => probe.measureText(t).width))));
      const src = mk(tw, useR), sx = src.getContext("2d", { willReadFrequently: true })!;
      sx.font = font; sx.fillStyle = "#fff"; sx.textBaseline = "middle";
      lines.forEach((t, i) => sx.fillText(t, (tw - sx.measureText(t).width) / 2, lh * i + lh / 2));
      const px = sx.getImageData(0, 0, tw, useR).data;
      const strip = mk(tw, useR), st = strip.getContext("2d")!;
      for (let q = 0; q < tw; q++) {
        st.fillStyle = ledTone(l.mode, l.colors, q);
        for (let r = 0; r < useR; r++) if (px[(r * tw + q) * 4 + 3] > 110) st.fillRect(q, r, 1, 1);
      }
      // พื้นป้าย (เม็ดดับเป็นเทาตามสีพื้น ไม่ผสมสีไฟ พื้นดำจึงดำสนิท) + กรอบ
      const bg = mk(W, H), bx = bg.getContext("2d")!;
      if (!l.clear) { bx.fillStyle = rgba(l.bg); bx.fillRect(0, 0, W, H); }
      if (l.dim) { bx.fillStyle = mixHex(l.clear ? "#000000" : l.bg.slice(0, 7), "#ffffff", 0.1); dots(bx, useC, useR, m, m); }
      if (l.frame) {
        const color = rgba(l.mode === "one" ? l.colors[0] : l.colors[1]);
        bx.strokeStyle = color; bx.lineWidth = d * 0.6;
        bx.shadowColor = color; bx.shadowBlur = (d * l.glow) / 15;
        bx.beginPath(); bx.roundRect(d, d, W - d * 2, H - d * 2, d * 3); bx.stroke();
      }

      const scrolling = l.scroll && live;
      const X0 = m * d, Y0 = m * d, IW = useC * d, IH = useR * d;
      const glowA = (l.glow / 100) * 0.75;
      // ช่วงหนึ่งรอบของสาย = ข้อความ 1 ชุด + ช่องว่างราวหนึ่งตัวอักษร (ป้ายวิ่งต่อกันไม่ต้องรอข้อความออกพ้นจอ)
      const gap = Math.max(6, lh);
      const P = tw + gap;

      // ม้วนเทปอบล่วงหน้า: เม็ดติด + แสงเรือง ของข้อความ 1 ชุด — ต้นม้วนตรงขอบเม็ด จึงวางที่ตำแหน่งเม็ดใดก็ตรงตาราง
      let tape: HTMLCanvasElement | null = null;
      const tapeW = tw * d;
      if (tapeW <= TAPE_MAX_W && tapeW * IH <= TAPE_MAX_AREA) {
        const lit = mk(tapeW, IH), lx = lit.getContext("2d")!;
        lx.fillStyle = "#fff"; dots(lx, tw, useR, 0, 0);
        lx.globalCompositeOperation = "source-in";
        lx.imageSmoothingEnabled = false;
        lx.drawImage(strip, 0, 0, tapeW, IH);
        tape = mk(tapeW, IH);
        const tx = tape.getContext("2d")!;
        if (glowA > 0) { tx.globalAlpha = glowA; tx.imageSmoothingEnabled = true; tx.drawImage(strip, 0, 0, tapeW, IH); tx.globalAlpha = 1; }
        tx.drawImage(lit, 0, 0);
      }
      // ทางถอย: วาดผ่านหน้ากากเฉพาะพื้นที่ในกรอบทุกเฟรม
      let slow: { g: CanvasRenderingContext2D; lit: HTMLCanvasElement; mask: HTMLCanvasElement } | null = null;
      if (!tape) {
        const mask = mk(IW, IH), mx = mask.getContext("2d")!;
        mx.fillStyle = "#fff"; dots(mx, useC, useR, 0, 0);
        const lit = mk(IW, IH);
        slow = { g: lit.getContext("2d")!, lit, mask };
      }

      // ตำแหน่ง (หน่วยเม็ด นับจากขอบซ้ายในกรอบ) ของข้อความแต่ละชุดที่อยู่ในกรอบตอนเลื่อนไป off เม็ด
      // ชุดแรกเข้าจากขอบขวา แล้วชุดถัด ๆ ไปตามมาทุก P เม็ด
      const positions = (off: number) => {
        if (!scrolling) return [Math.max(0, Math.floor((useC - tw) / 2))];
        const out: number[] = [];
        for (let n = Math.max(0, Math.floor((off - useC - tw) / P)); ; n++) {
          const q = useC + n * P - off;
          if (q >= useC) break;
          if (q + tw > 0) out.push(q);
        }
        return out;
      };

      // วางชุดข้อความที่เม็ด q เฉพาะส่วนที่อยู่ในกรอบ (ตัดที่ภาพต้นทาง แทน clip — ถูกกว่าบนทีวี)
      // k = พิกเซลต้นทางต่อเม็ด (ม้วนเทป = d, ภาพข้อความ = 1) · ox,oy = มุมกรอบบนผืนปลายทาง
      const put = (x: CanvasRenderingContext2D, img: HTMLCanvasElement, k: number, q: number, ox: number, oy: number) => {
        const a = Math.max(0, -q), b = Math.min(tw, useC - q);
        if (b <= a) return;
        x.drawImage(img, a * k, 0, (b - a) * k, useR * k, ox + (q + a) * d, oy, (b - a) * d, IH);
      };
      const draw = (off: number) => {
        const qs = positions(off);
        c.clearRect(0, 0, W, H);
        c.drawImage(bg, 0, 0);
        if (tape) {
          for (const q of qs) put(c, tape, d, q, X0, Y0);
        } else if (slow) {
          const { g, lit, mask } = slow;
          g.globalCompositeOperation = "source-over";
          g.clearRect(0, 0, IW, IH);
          g.imageSmoothingEnabled = false;
          for (const q of qs) put(g, strip, 1, q, 0, 0);
          g.globalCompositeOperation = "destination-in";
          g.drawImage(mask, 0, 0);
          if (glowA > 0) {
            // แสงเรืองวาดทั้งชิ้น (ตัดต้นทางของภาพที่เกลี่ยขอบแพงกว่าบนเครื่องช้า) · clip เฉพาะเมื่อมีกรอบให้ล้นทับ
            c.save();
            if (m) { c.beginPath(); c.rect(X0, Y0, IW, IH); c.clip(); }
            c.globalAlpha = glowA; c.imageSmoothingEnabled = true;
            for (const q of qs) c.drawImage(strip, X0 + q * d, Y0, tapeW, IH);
            c.restore();
          }
          c.drawImage(lit, X0, Y0);
        }
      };

      if (!scrolling) { draw(0); return; }
      ck = clockFor(sig, performance.now());
      const clock = ck;
      let last = -1;
      const tick = (now: number) => {
        if (dead) return;
        clock.seen = now;
        const off = Math.floor(((now - clock.t0) * l.speed) / 1000);
        if (off !== last) { last = off; draw(off); }
        raf = requestAnimationFrame(tick);
      };
      tick(performance.now());
    };
    // รอฟอนต์ก่อนวาด ไม่งั้นครั้งแรกได้ฟอนต์ระบบ · ฟอนต์พร้อมแล้ว (รอบถัดไปบนทีวี) วาดทันทีไม่มีเฟรมว่าง · โหลดไม่ได้ก็วาดต่อ
    if (document.fonts?.check?.(font)) start();
    else if (document.fonts?.load) void document.fonts.load(font).catch(() => {}).finally(start);
    else start();
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      if (ck) ck.seen = performance.now();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sig รวมทุกค่าที่มีผลต่อภาพแล้ว
  }, [sig]);
  return <canvas ref={ref} width={W} height={H} aria-label={l.text} style={{ display: "block", width: "100%", height: "100%", pointerEvents: "none" }} />;
}
