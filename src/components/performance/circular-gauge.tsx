"use client";

/** วงแหวนความคืบหน้าแบบ SVG ใช้ร่วมกันทั้ง score gauge และวงแหวนโควตาวันลา — สีรับเป็นสตริง "var(--nx-…)" */
export function CircularGauge({
  value,
  max,
  size = 132,
  strokeWidth = 8,
  color = "var(--nx-text)",
  trackColor = "rgb(var(--nx-w) / 0.1)",
  children,
}: {
  value: number;
  max: number;
  size?: number;
  strokeWidth?: number;
  color?: string;
  trackColor?: string;
  children?: React.ReactNode;
}) {
  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  const pct = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const offset = c * (1 - pct);
  const cx = size / 2;

  return (
    <div style={{ position: "relative", width: size, height: size, flex: "none" }}>
      <svg viewBox={`0 0 ${size} ${size}`} style={{ width: size, height: size, transform: "rotate(-90deg)" }} aria-hidden>
        <circle cx={cx} cy={cx} r={r} fill="none" style={{ stroke: trackColor }} strokeWidth={strokeWidth} />
        <circle
          cx={cx}
          cy={cx}
          r={r}
          fill="none"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={c.toFixed(1)}
          strokeDashoffset={offset.toFixed(1)}
          style={{ stroke: color, transition: "stroke-dashoffset 1s cubic-bezier(.2,.85,.25,1)" }}
        />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "grid", placeContent: "center", justifyItems: "center", pointerEvents: "none" }}>
        {children}
      </div>
    </div>
  );
}
