"use client";

import { useEffect, useRef } from "react";
import type { LedLayer, Ori } from "@/lib/signage/slide-doc.pure";
import { fontVarName, ledTone, rgba } from "@/lib/signage/slide-render.pure";

// ป้ายไฟ LED แบบเม็ด (แบบที่ผู้ใช้อนุมัติ docs/mockups/signage-editor-e4.src.html)
// ทีวีมี RAM น้อย จึงไม่วาดเม็ดใหม่ทุกเฟรม: สร้างภาพข้อความ 1 พิกเซลต่อ 1 เม็ดไว้ครั้งเดียว + หน้ากากเม็ดกลม 1 แผ่น
// แต่ละจังหวะแค่ขยายภาพข้อความมาวางแล้วตัดด้วยหน้ากาก — เลื่อนทีละเม็ดแบบป้ายจริง และไม่มีงานต่อเม็ดในลูปวิ่ง

const mixHex = (a: string, b: string, t: number) => {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const A = p(a), B = p(b);
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(" ")})`;
};

export function LedBoard({ l, ori, live }: { l: LedLayer; ori: Ori; live: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const W = l[ori].w, H = l[ori].h ?? 300;
  const sig = JSON.stringify([l.text, l.font, l.fsz, l.colors, l.mode, l.glow, l.frame, l.bg, l.clear, l.dim, l.dot, l.scroll, l.speed, W, H, live]);
  useEffect(() => {
    const cv = ref.current;
    const c = cv?.getContext("2d");
    if (!cv || !c) return;
    let dead = false, timer: ReturnType<typeof setInterval> | null = null;
    const d = l.dot, m = l.frame ? 3 : 0;
    const cols = Math.floor(W / d), rows = Math.floor(H / d), useC = Math.max(1, cols - m * 2), useR = Math.max(1, rows - m * 2);
    const family = getComputedStyle(cv).getPropertyValue(fontVarName(l.font)).trim() || `'${l.font}'`;
    const lines = l.text.split("\n"), lh = Math.max(1, Math.floor(useR / lines.length));
    const font = `700 ${Math.max(4, Math.floor((lh * l.fsz) / 100))}px ${family}, sans-serif`;
    const mk = (w: number, h: number) => { const x = document.createElement("canvas"); x.width = w; x.height = h; return x; };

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
      // หน้ากากเม็ดกลม + พื้นป้าย (เม็ดดับเป็นเทาตามสีพื้น ไม่ผสมสีไฟ พื้นดำจึงดำสนิท)
      const mask = mk(W, H), mx = mask.getContext("2d")!;
      const bg = mk(W, H), bx = bg.getContext("2d")!;
      if (!l.clear) { bx.fillStyle = rgba(l.bg); bx.fillRect(0, 0, W, H); }
      const dimC = mixHex(l.clear ? "#000000" : l.bg.slice(0, 7), "#ffffff", 0.1);
      mx.fillStyle = "#fff"; bx.fillStyle = dimC;
      for (let r = 0; r < useR; r++) for (let q = 0; q < useC; q++) {
        const X = (q + m) * d + d / 2, Y = (r + m) * d + d / 2;
        mx.beginPath(); mx.arc(X, Y, d * 0.4, 0, Math.PI * 2); mx.fill();
        if (l.dim) { bx.beginPath(); bx.arc(X, Y, d * 0.4, 0, Math.PI * 2); bx.fill(); }
      }
      if (l.frame) {
        const color = rgba(l.mode === "one" ? l.colors[0] : l.colors[1]);
        bx.strokeStyle = color; bx.lineWidth = d * 0.6;
        bx.shadowColor = color; bx.shadowBlur = (d * l.glow) / 15;
        bx.beginPath(); bx.roundRect(d, d, W - d * 2, H - d * 2, d * 3); bx.stroke();
      }
      const lit = mk(W, H), g = lit.getContext("2d")!;
      const scrolling = l.scroll && live;
      const X0 = m * d, Y0 = m * d, IW = useC * d, IH = useR * d;
      const draw = (off: number) => {
        const tq = scrolling ? useC - off : Math.max(0, Math.floor((useC - tw) / 2));
        const dx = X0 + tq * d, dw = tw * d;
        g.globalCompositeOperation = "source-over";
        g.clearRect(0, 0, W, H);
        g.imageSmoothingEnabled = false;
        g.drawImage(strip, dx, Y0, dw, IH);
        g.globalCompositeOperation = "destination-in";
        g.drawImage(mask, 0, 0);
        c.clearRect(0, 0, W, H);
        c.drawImage(bg, 0, 0);
        if (l.glow > 0) {
          // แสงเรือง: ภาพข้อความแบบเกลี่ยขอบใต้เม็ดจริง — ทั้งแผ่นทีเดียว เบากว่าเงาต่อเม็ดมาก
          c.save();
          c.beginPath(); c.rect(X0, Y0, IW, IH); c.clip();
          c.globalAlpha = (l.glow / 100) * 0.75;
          c.imageSmoothingEnabled = true;
          c.drawImage(strip, dx, Y0, dw, IH);
          c.restore();
        }
        c.drawImage(lit, 0, 0);
      };
      draw(0);
      if (scrolling) {
        let off = 0;
        timer = setInterval(() => { off = (off + 1) % (useC + tw); draw(off); }, 1000 / l.speed);
      }
    };
    // รอฟอนต์ก่อนวาด ไม่งั้นครั้งแรกได้ฟอนต์ระบบ · โหลดไม่ได้ก็วาดต่อ
    if (document.fonts?.load) void document.fonts.load(font).catch(() => {}).finally(start); else start();
    return () => { dead = true; if (timer) clearInterval(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sig รวมทุกค่าที่มีผลต่อภาพแล้ว
  }, [sig]);
  return <canvas ref={ref} width={W} height={H} aria-label={l.text} style={{ display: "block", width: "100%", height: "100%", pointerEvents: "none" }} />;
}
