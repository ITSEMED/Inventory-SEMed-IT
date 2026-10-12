"use client";

import { useEffect, useRef, useState } from "react";

export type PresentChartPoint = {
  /** เดือน 1–12 — ส่งกลับใน onPick */
  month: number;
  label: string;
  full: string;
  /** กราฟเส้น / แท่งเดี่ยว */
  v?: number | null;
  valueText?: string;
  statusLabel?: string;
  empty?: boolean;
  /** เดือนที่ยังไม่จบ: เส้นประจากจุดก่อนหน้า */
  part?: boolean;
  /** แท่งหลายชุด (เรียงตาม series) */
  vals?: (number | null)[];
  tip?: string;
};

/**
 * กราฟของโหมดนำเสนอ KPI — SVG วาดเอง วัดกว้าง×สูงจริงของกล่องแล้วใช้ viewBox 1:1 (ตัวหนังสือไม่ถูกย่อ)
 * แกนเดียวเสมอ · สีของชุดข้อมูลมาจาก --nx-c1…c8 ผ่าน data-c (ห้ามใส่สีตรง ๆ) · สีเขียวของ "ช่วงที่ถึงเป้า" มาจาก nx-kpi-present.css
 * kind: line = เส้นค่า + พื้นใต้เส้น · bar = แท่งเดี่ยวพร้อมตัวเลขกำกับ · group/stack = แท่งหลายชุดตาม series
 * ชี้ที่คอลัมน์ = เห็นค่า · กดคอลัมน์ = onPick(เดือน)
 */
export function PresentChart({ points, kind, max, suffix = "", target, direction = "higher", series, selected, onPick, unitWord = "", ariaLabel }: {
  points: PresentChartPoint[];
  kind: "line" | "bar" | "group" | "stack";
  max: number;
  suffix?: string;
  target?: number | null;
  direction?: "higher" | "lower";
  series?: string[];
  selected?: number;
  onPick?: (month: number) => void;
  unitWord?: string;
  ariaLabel: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setSize({ w: Math.floor(el.clientWidth), h: Math.floor(el.clientHeight) });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, []);

  const { w: W, h: H } = size;
  const L = 54, R = 18, T = 30, B = 34;
  const iw = Math.max(0, W - L - R), ih = Math.max(0, H - T - B), n = points.length || 1, cw = iw / n;
  const x = (i: number) => L + cw * (i + 0.5);
  const y = (v: number) => T + ih * (1 - Math.min(1, Math.max(0, v / (max || 1))));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(max * f * 100) / 100);
  const si = points.findIndex((p) => p.month === selected);
  /** แท่งที่มุมบนมน ฐานเหลี่ยมติดเส้นแกน */
  const barPath = (bx: number, by: number, bw: number, bh: number) => {
    const r = Math.min(4, bh, bw / 2);
    return `M${bx} ${by + bh}V${by + r}q0-${r} ${r}-${r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${by + bh}z`;
  };

  let solid = "", dashed = "";
  const areas: string[] = [];
  if (kind === "line") {
    let run: number[] = [];
    const flush = () => {
      if (run.length > 1) areas.push(`M${x(run[0])} ${T + ih}${run.map((i) => `L${x(i)} ${y(points[i].v!)}`).join("")}L${x(run[run.length - 1])} ${T + ih}z`);
      run = [];
    };
    points.forEach((p, i) => {
      if (p.v == null) return flush();
      const c = `${x(i)} ${y(p.v)}`, q = points[i - 1];
      if (p.part) {
        if (q?.v != null) dashed = `M${x(i - 1)} ${y(q.v)}L${c}`;
        flush();
      } else {
        solid += q?.v != null && !q.part && solid ? `L${c}` : `M${c}`;
        run.push(i);
      }
    });
    flush();
  }

  const hp = hover != null ? points[hover] : null;
  const tipLeft = hover == null ? 0 : x(hover) > W / 2 ? undefined : x(hover) + 14;
  const tipRight = hover == null ? 0 : x(hover) > W / 2 ? W - x(hover) + 14 : undefined;

  return (
    <div ref={box} className="nxpz-plot" onMouseLeave={() => setHover(null)}>
      {W > 60 && H > 80 && (
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${ariaLabel} ดูตัวเลขทั้งหมดได้ที่มุมมองตาราง`}>
          {target != null && (direction === "higher"
            ? <rect className="zone" x={L} width={iw} y={T} height={Math.max(0, y(target) - T)} />
            : <rect className="zone" x={L} width={iw} y={y(target)} height={Math.max(0, T + ih - y(target))} />)}
          {si >= 0 && <rect className="selb" x={x(si) - cw / 2 + 2} width={Math.max(0, cw - 4)} y={T - 10} height={ih + 10} rx={10} />}
          {ticks.map((g) => (
            <g key={g}>
              <line className="g" x1={L} x2={W - R} y1={y(g)} y2={y(g)} />
              <text x={L - 10} y={y(g) + 4.5} textAnchor="end">{g}{suffix}</text>
            </g>
          ))}
          {points.map((p, i) => (cw > 44 || i % 2 === 0) && <text key={p.month} className={i === si ? "on" : undefined} x={x(i)} y={H - 10} textAnchor="middle">{p.label}</text>)}

          {kind === "stack" && points.map((p, i) => {
            const bw = Math.min(56, cw * 0.5);
            let top = T + ih;
            return (p.vals ?? []).map((v, j) => {
              if (!v) return null;
              const h = (ih * v) / max;
              top -= h;
              return <rect key={`${p.month}:${j}`} className="bar" data-c={j + 1} x={x(i) - bw / 2} y={top + 1} width={bw} height={Math.max(1, h - 2)} rx={3} />;
            });
          })}
          {kind === "group" && points.map((p, i) => {
            const ns = p.vals?.length || 1, bw = Math.max(4, Math.min(34, (cw * 0.72) / ns - 2));
            return (p.vals ?? []).map((v, j) => v == null ? null : (
              <path key={`${p.month}:${j}`} className="bar" data-c={j + 1} d={barPath(x(i) - (ns * (bw + 2) - 2) / 2 + j * (bw + 2), T + ih - (ih * v) / max, bw, (ih * v) / max)} />
            ));
          })}
          {kind === "bar" && points.map((p, i) => {
            if (p.v == null) return null;
            const bw = Math.min(56, cw * 0.5), h = ih * Math.min(1, p.v / max);
            return (
              <g key={p.month}>
                {h > 0 && <path className="bar" data-c={1} d={barPath(x(i) - bw / 2, T + ih - h, bw, h)} />}
                <text className="v" x={x(i)} y={T + ih - h - 8} textAnchor="middle">{p.v}</text>
              </g>
            );
          })}

          {target != null && <line className="tg" x1={L} x2={W - R} y1={y(target)} y2={y(target)} />}

          {kind === "line" && (
            <>
              {areas.map((d) => <path key={d} className="ar" d={d} />)}
              {solid && <path className="ln" d={solid} />}
              {dashed && <path className="ln dash" d={dashed} />}
              {points.map((p, i) => p.v != null ? (
                <g key={p.month}>
                  <circle className="pt" cx={x(i)} cy={y(p.v)} r={i === si ? 9 : 6} />
                  {(i === si || (si < 0 && i === n - 1)) && <text className="v" x={x(i)} y={Math.max(16, y(p.v) - 16)} textAnchor="middle">{p.valueText ?? `${p.v}${suffix}`}</text>}
                </g>
              ) : p.empty ? (
                <g key={p.month}>
                  <circle className="em" cx={x(i)} cy={T + ih - 16} r={11} />
                  <text className="emt" x={x(i)} y={T + ih - 11} textAnchor="middle">!</text>
                </g>
              ) : null)}
            </>
          )}

          {hover != null && <line className="xh" x1={x(hover)} x2={x(hover)} y1={T} y2={T + ih} />}
          {points.map((p, i) => (
            <rect key={p.month} className="hit" x={x(i) - cw / 2} width={cw} y={0} height={H} style={onPick ? undefined : { cursor: "default" }}
              onMouseEnter={() => setHover(i)} onClick={() => onPick?.(p.month)} />
          ))}
        </svg>
      )}
      {hp && (
        <div className="nxpz-tip" style={{ top: 8, left: tipLeft, right: tipRight }}>
          <b>{hp.full}</b>
          {series && hp.vals
            ? series.map((s, j) => <span key={s} data-c={j + 1}><i />{s}: {hp.vals![j] ?? "—"}{unitWord}</span>)
            : <span data-c={1}><i />{hp.v != null ? hp.valueText ?? `${hp.v}${suffix}` : "ไม่มีค่า"}</span>}
          {hp.statusLabel && <span>{hp.statusLabel}</span>}
          {hp.tip && <span>{hp.tip}</span>}
          {hp.part && <span>เดือนนี้ยังไม่จบ</span>}
        </div>
      )}
    </div>
  );
}
