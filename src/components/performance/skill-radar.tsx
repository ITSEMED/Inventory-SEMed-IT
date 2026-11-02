"use client";

import { MAX_SKILL_LEVEL } from "@/lib/performance/constants";

export type SkillPoint = { key: string; label: string; level: number };

const CX = 200;
const CY = 190;
const R = 128;
const MAX_LABEL = 14;

/**
 * เรดาร์ทักษะแบบ "หน้าจอสถานะตัวละคร" (docs/mockups/performance-status-a.html) — วาด SVG เอง ไม่ใช้ recharts
 * ป้ายแต่ละแกนมีระดับกำกับ · ด้านที่สูงสุดตัวหนา · ยังไม่ประเมินเลย = ไม่มีรูปทรง ขึ้นข้อความกลางกราฟแทน
 * ขนาดตัวอักษรของป้ายตั้งใน nx-performance.css (.nxpb-rd text) — SVG ย่อตามความกว้าง จอแคบจึงตั้งตัวใหญ่ขึ้น
 */
export function SkillRadar({ data, rated, emptyHint }: { data: SkillPoint[]; rated: boolean; emptyHint: string }) {
  const n = data.length;
  if (n < 3) return null;
  const pt = (i: number, k: number): [number, number] => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return [CX + Math.cos(a) * R * k, CY + Math.sin(a) * R * k];
  };
  const ring = (k: number) => data.map((_, i) => pt(i, k).join(",")).join(" ");
  const max = Math.max(...data.map((d) => d.level));
  const label = `รูปทรงทักษะ ${data.map((d) => `${d.label} ${d.level}`).join(", ")}`;

  return (
    <div className="nxpb-rd" role="img" aria-label={label}>
      <svg viewBox="-44 0 488 370" aria-hidden="true">
        {Array.from({ length: MAX_SKILL_LEVEL }, (_, k) => (
          <polygon key={k} className="g" points={ring((k + 1) / MAX_SKILL_LEVEL)} />
        ))}
        {data.map((d, i) => {
          const [x, y] = pt(i, 1);
          return <line key={d.key} className="ax" x1={CX} y1={CY} x2={x} y2={y} />;
        })}
        {rated && (
          <>
            <polygon className="a" points={data.map((d, i) => pt(i, d.level / MAX_SKILL_LEVEL).join(",")).join(" ")} />
            {data.map((d, i) => {
              const [x, y] = pt(i, d.level / MAX_SKILL_LEVEL);
              return <circle key={d.key} className="dot" r={3.5} cx={x} cy={y} />;
            })}
          </>
        )}
        {data.map((d, i) => {
          const [x, y] = pt(i, 1.2);
          const anchor = Math.abs(x - CX) < 8 ? "middle" : x > CX ? "start" : "end";
          return (
            <text key={d.key} x={x} y={y + 4} textAnchor={anchor} className={rated && d.level === max ? "top" : undefined}>
              {/* ชื่อทักษะตั้งเองได้ — ตัดชื่อยาวกันป้ายล้นขอบการ์ด (ชื่อเต็มอยู่ใน aria-label และรายการค่าสถานะข้างๆ) */}
              {d.label.length > MAX_LABEL ? `${d.label.slice(0, MAX_LABEL - 1)}…` : d.label} <tspan className="n">{d.level}</tspan>
            </text>
          );
        })}
      </svg>
      {!rated && (
        <div className="msg"><b>ยังไม่ประเมิน</b><span>{emptyHint}</span></div>
      )}
    </div>
  );
}
