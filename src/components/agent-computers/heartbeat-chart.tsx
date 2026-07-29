import type { HeartbeatHourPoint } from "@/lib/agent-computers-query";

const WIDTH = 900;
const HEIGHT = 180;
const PAD_X = 8;
const PAD_TOP = 12;
const PAD_BOTTOM = 24;

/**
 * กราฟเส้น+พื้นที่แบบ SVG ล้วน ไม่พึ่ง chart library — ข้อมูลมีแค่ 72 จุด (จุดเดียวต่อชั่วโมง)
 * ไม่คุ้มที่จะแบก dependency เพิ่มสำหรับกราฟเดียวที่วาดครั้งเดียวต่อ page load (server component)
 */
export function HeartbeatChart({ data }: { data: HeartbeatHourPoint[] }) {
  if (data.length === 0) {
    return <p className="py-8 text-center text-sm text-muted-foreground">ยังไม่มีข้อมูล</p>;
  }

  const max = Math.max(1, ...data.map((d) => d.count));
  const plotW = WIDTH - PAD_X * 2;
  const plotH = HEIGHT - PAD_TOP - PAD_BOTTOM;
  const stepX = plotW / (data.length - 1 || 1);

  const points = data.map((d, i) => {
    const x = PAD_X + i * stepX;
    const y = PAD_TOP + plotH - (d.count / max) * plotH;
    return { x, y, d };
  });

  const linePath = points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(PAD_TOP + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(PAD_TOP + plotH).toFixed(1)} Z`;

  // ป้ายกำกับวัน — ทุก 24 ชม. (3 เส้นแบ่งสำหรับ 72 ชม.)
  const dayTicks = [0, 24, 48, 71].map((idx) => points[Math.min(idx, points.length - 1)]);

  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="h-44 w-full" preserveAspectRatio="none" role="img" aria-label="กราฟจำนวนเครื่องออนไลน์ย้อนหลัง 72 ชั่วโมง">
      <defs>
        <linearGradient id="hb-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity="0.35" />
          <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* เส้น grid แนวนอน (0%, 50%, 100% ของ max) */}
      {[0, 0.5, 1].map((f) => (
        <line
          key={f}
          x1={PAD_X} x2={WIDTH - PAD_X}
          y1={PAD_TOP + plotH * (1 - f)} y2={PAD_TOP + plotH * (1 - f)}
          className="stroke-border" strokeWidth="1" strokeDasharray="4 4"
        />
      ))}

      <path d={areaPath} fill="url(#hb-fill)" />
      <path d={linePath} fill="none" className="stroke-primary" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />

      {dayTicks.map((p, i) => (
        <g key={i}>
          <line x1={p.x} x2={p.x} y1={PAD_TOP} y2={PAD_TOP + plotH} className="stroke-border" strokeWidth="1" strokeDasharray="2 3" />
          <text x={p.x} y={HEIGHT - 6} textAnchor={i === 0 ? "start" : i === dayTicks.length - 1 ? "end" : "middle"} className="fill-muted-foreground text-[10px]">
            {p.d.hour.toLocaleDateString("th-TH", { weekday: "short", day: "numeric", month: "short" })}
          </text>
        </g>
      ))}

      <text x={PAD_X} y={PAD_TOP + 4} className="fill-muted-foreground text-[10px]">{max}</text>
      <text x={PAD_X} y={PAD_TOP + plotH} className="fill-muted-foreground text-[10px]">0</text>
    </svg>
  );
}
