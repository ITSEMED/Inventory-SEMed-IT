"use client";

import { Radar, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, ResponsiveContainer } from "recharts";
import { MAX_SKILL_LEVEL } from "@/lib/performance/constants";

export type SkillPoint = { key: string; label: string; level: number };

export function SkillRadar({ data }: { data: SkillPoint[] }) {
  const chartData = data.map((d) => ({ subject: d.label, value: d.level }));

  return (
    <div style={{ position: "relative", width: "100%", maxWidth: 430, margin: "0 auto", aspectRatio: "1", minHeight: 240 }}>
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart aria-hidden="true" accessibilityLayer={false} data={chartData} outerRadius="68%">
          <PolarGrid stroke="var(--nx-line-hi)" />
          <PolarAngleAxis
            dataKey="subject"
            tick={{ fill: "var(--nx-soft)", fontSize: 13 }}
          />
          <PolarRadiusAxis domain={[0, MAX_SKILL_LEVEL]} tick={false} axisLine={false} tickCount={MAX_SKILL_LEVEL + 1} />
          <Radar
            name="ระดับทักษะ"
            dataKey="value"
            stroke="var(--nx-text)"
            fill="var(--nx-fill-b)"
            fillOpacity={0.22}
            strokeWidth={2}
            isAnimationActive
            animationDuration={700}
          />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
}
