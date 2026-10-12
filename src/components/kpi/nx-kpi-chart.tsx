"use client";

import { useEffect, useRef, useState } from "react";

export type NxKpiPoint = {
  label: string;
  /** ค่าของเส้น — null = ไม่มีจุดในงวดนี้ (เส้นขาดช่วง ไม่ลากผ่าน) */
  v: number | null;
  /** งวดที่ยังไม่จบ: เส้นประจากจุดก่อนหน้า */
  part?: boolean;
  /** KpiStatus ของงวด — ลงสีจุดผ่าน data-s */
  status?: string;
  /** แท่ง: num ทับบน den (ถ้ามี) */
  num?: number | null;
  den?: number | null;
  /** ข้อความเมื่อชี้ที่จุด/แท่ง */
  tip?: string;
};

/**
 * กราฟของหมวด KPI ในธีม nx — SVG วาดเอง วัดความกว้างจริงแล้วใช้ viewBox 1:1 (DESIGN.md §15: viewBox ตายตัวทำให้ตัวหนังสือถูกย่อ)
 * สีมาจากคลาสใน nx-kpi.css ทั้งหมด (ห้ามใส่ var() ใน attribute ของ SVG)
 * line = เส้นค่า (แกน max) · bars = แท่ง (แกน barMax) · target = เส้นประของเป้า บนแกนของเส้นถ้ามีเส้น ไม่งั้นบนแกนของแท่ง
 */
export function NxKpiChart({ points, max, ticks, suffix = "", line = false, bars = false, barMax, target, ariaLabel }: {
  points: NxKpiPoint[];
  max: number;
  ticks: number[];
  suffix?: string;
  line?: boolean;
  bars?: boolean;
  barMax?: number;
  target?: number | null;
  ariaLabel: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.floor(el.clientWidth)));
    ro.observe(el);
    setW(Math.floor(el.clientWidth));
    return () => ro.disconnect();
  }, []);

  const H = 210, L = 46, R = 14, T = 18, B = 30;
  const iw = Math.max(0, w - L - R), ih = H - T - B, n = points.length || 1;
  const x = (i: number) => L + (iw * (i + 0.5)) / n;
  const y = (v: number) => T + ih * (1 - Math.min(1, Math.max(0, v / (max || 1))));
  const bm = barMax || max || 1;
  const bh = (v: number) => ih * Math.min(1, Math.max(0, v / bm));
  const bw = Math.min(46, (iw / n) * 0.5);

  let solid = "", dashed = "";
  if (line) {
    points.forEach((p, i) => {
      if (p.v == null) return;
      const c = `${x(i)} ${y(p.v)}`;
      const prev = points[i - 1];
      if (p.part) dashed = prev?.v != null ? `M${x(i - 1)} ${y(prev.v)}L${c}` : "";
      else solid += prev?.v != null && !prev.part && solid ? `L${c}` : `M${c}`;
    });
  }

  return (
    <div ref={box} className="nxkpi-chartbox">
      {w > 0 && (
        <svg className="nxkpi-chart" viewBox={`0 0 ${w} ${H}`} role="img" aria-label={ariaLabel}>
          {ticks.map((g) => (
            <g key={g}>
              <line className="g" x1={L} x2={w - R} y1={y(g)} y2={y(g)} />
              <text x={L - 8} y={y(g) + 4} textAnchor="end">{g}{suffix}</text>
            </g>
          ))}
          {points.map((p, i) => (w > 520 || n < 7 || i % 2 === 0) && <text key={p.label} x={x(i)} y={H - 8} textAnchor="middle">{p.label}</text>)}
          {bars && points.map((p, i) => (
            <g key={p.label}>
              {p.den != null && <rect className="den" x={x(i) - bw / 2} width={bw} y={T + ih - bh(p.den)} height={bh(p.den)} rx={4}>{p.tip && <title>{p.tip}</title>}</rect>}
              {p.num != null && <rect className="numb" x={x(i) - bw / 2} width={bw} y={T + ih - bh(p.num)} height={bh(p.num)} rx={4}>{p.tip && <title>{p.tip}</title>}</rect>}
            </g>
          ))}
          {target != null && <line className="tg" x1={L} x2={w - R} y1={line ? y(target) : T + ih - bh(target)} y2={line ? y(target) : T + ih - bh(target)} />}
          {line && solid && <path className="ln" d={solid} />}
          {line && dashed && <path className="ln dash" d={dashed} />}
          {line && points.map((p, i) => p.v != null && (
            <circle key={p.label} className="pt" data-s={p.status} cx={x(i)} cy={y(p.v)} r={5}>{p.tip && <title>{p.tip}</title>}</circle>
          ))}
        </svg>
      )}
    </div>
  );
}
