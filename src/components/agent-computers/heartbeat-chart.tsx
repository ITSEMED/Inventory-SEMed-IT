import type { HeartbeatHourPoint } from "@/lib/agent-computers-query";
import { TH_TIME_ZONE } from "@/lib/utils";

const WIDTH = 900;
const HEIGHT = 156;
const PAD_X = 8;
const PAD_TOP = 12;

/**
 * กราฟเส้น+พื้นที่แบบ SVG ล้วน ไม่พึ่ง chart library — ข้อมูลมีแค่ 72 จุด (จุดเดียวต่อชั่วโมง)
 * ไม่คุ้มที่จะแบก dependency เพิ่มสำหรับกราฟเดียวที่วาดครั้งเดียวต่อ page load (server component)
 *
 * ตัวหนังสือทั้งหมดอยู่นอก <svg> ตั้งใจ — ก่อนหน้านี้ป้ายกำกับวาดใน viewBox กว้าง 900
 * พอมาแสดงบนมือถือกว้าง 375 ทุกอย่างถูกย่อเหลือ ~42% ตัวอักษรเลยเล็กจนอ่านไม่ออก
 * (ไม่ว่าจะบีบด้วย preserveAspectRatio="none" หรือย่อตามสัดส่วนก็เจอปัญหาเดียวกัน)
 * ย้ายมาเป็น HTML ธรรมดาแล้วขนาดตัวอักษรคงที่เป็น px จริงทุกความกว้างจอ
 */
export function HeartbeatChart({ data }: { data: HeartbeatHourPoint[] }) {
  if (data.length === 0) {
    return <p className="py-8 text-center text-sm text-muted-foreground">ยังไม่มีข้อมูล</p>;
  }

  const max = Math.max(1, ...data.map((d) => d.count));
  const plotW = WIDTH - PAD_X * 2;
  const plotH = HEIGHT - PAD_TOP;
  const stepX = plotW / (data.length - 1 || 1);

  const points = data.map((d, i) => {
    const x = PAD_X + i * stepX;
    const y = PAD_TOP + plotH - (d.count / max) * plotH;
    return { x, y, d };
  });

  const linePath = points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(PAD_TOP + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(PAD_TOP + plotH).toFixed(1)} Z`;

  // ป้ายกำกับวัน — ทุก 24 ชม. (3 เส้นแบ่งสำหรับ 72 ชม.)
  // ตัดป้ายที่ซ้ำวันเดิมออก ไม่งั้นช่วงท้ายอาจขึ้นวันเดียวกันสองครั้ง (จุด 48 กับจุดสุดท้ายห่างกันแค่ 23 ชม.)
  const dayTickLabel = (p: { d: HeartbeatHourPoint }) =>
    p.d.hour.toLocaleDateString("th-TH", { weekday: "short", day: "numeric", month: "short", timeZone: TH_TIME_ZONE });
  const dayTicks = [0, 24, 48, points.length - 1]
    .map((idx) => points[Math.min(idx, points.length - 1)])
    .filter((p, i, arr) => i === 0 || dayTickLabel(p) !== dayTickLabel(arr[i - 1]));

  return (
    <div>
      <div className="relative">
        {/* ป้ายแกน Y — วางทับมุมซ้ายของกราฟ ไม่ให้ถูกย่อไปกับ viewBox */}
        <span className="pointer-events-none absolute left-1 top-0 text-2xs tabular-nums text-muted-foreground">{max}</span>
        <span className="pointer-events-none absolute bottom-0 left-1 text-2xs tabular-nums text-muted-foreground">0</span>

        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="h-36 w-full" preserveAspectRatio="none" role="img" aria-label={`กราฟจำนวนเครื่องออนไลน์ย้อนหลัง 72 ชั่วโมง สูงสุด ${max} เครื่อง`}>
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
          <path d={linePath} fill="none" className="stroke-primary" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />

          {dayTicks.map((p, i) => (
            <line key={i} x1={p.x} x2={p.x} y1={PAD_TOP} y2={PAD_TOP + plotH} className="stroke-border" strokeWidth="1" strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
      </div>

      {/* ป้ายกำกับวัน — HTML ธรรมดา ขนาดตัวอักษรคงที่ ไม่ถูกย่อตามความกว้าง svg */}
      <div className="mt-1 flex justify-between px-1 text-2xs text-muted-foreground">
        {dayTicks.map((p, i) => <span key={i}>{dayTickLabel(p)}</span>)}
      </div>
    </div>
  );
}
