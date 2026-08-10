"use client";

import { View, Text, Svg, Path, StyleSheet } from "@react-pdf/renderer";
import { topNWithOther, percentOf, computeDonutSegments, niceTicks, scaleLinear, type NamedValue } from "./pdf-chart-math";
import { resolveChartCategorical, resolveTonePalette, type ReportPalette } from "./pdf-theme";

/**
 * คอมโพเนนต์กราฟบน react-pdf <Svg> — ใช้ร่วมกับ ReportDocument (report-document.tsx)
 * ทุกตัวรับ palette จาก theme (สลับสี/ประหยัดหมึกได้) และมี empty state ในตัว —
 * ระบบนี้เพิ่งใช้งานราวเดือนเดียว หลายรายงานข้อมูลยังน้อย กราฟที่ไม่มีอะไรจะแสดง
 * "ข้อมูลยังไม่พอแสดงแนวโน้ม" แทนกรอบว่างเปล่า (ดู design doc หลักการข้อ 4)
 */

const s = StyleSheet.create({
  wrap: { marginBottom: 4 },
  heading: { fontSize: 9, fontWeight: "bold", marginBottom: 6 },
  empty: { fontSize: 8, color: "#6b7280", fontStyle: "italic" },
  legendRow: { flexDirection: "row", alignItems: "center", marginBottom: 2 },
  legendDot: { width: 6, height: 6, borderRadius: 3, marginRight: 4 },
  legendText: { fontSize: 7.5, flex: 1 },
  legendVal: { fontSize: 7.5, color: "#6b7280" },
});

function EmptyState({ text = "ข้อมูลยังไม่พอแสดงแนวโน้ม" }: { text?: string }) {
  return <Text style={s.empty}>{text}</Text>;
}

function hasData(items: NamedValue[]) {
  return items.some((i) => i.count > 0);
}

// ---------------------------------------------------------------------------
// Donut — สัดส่วนของหมวดหมู่ (เช่น critical/warning/info, ตามประเภทอุปกรณ์)
// ---------------------------------------------------------------------------
export function DonutChart({ heading, items, palette, topN = 6, size = 90, inkSaver }: {
  heading?: string; items: NamedValue[]; palette: ReportPalette; topN?: number; size?: number; inkSaver?: boolean;
}) {
  const data = topNWithOther(items, topN);
  const colors = resolveChartCategorical(inkSaver);
  const r = size / 2;
  const segments = computeDonutSegments(data, r, r, r, r * 0.55);
  const total = data.reduce((sum, i) => sum + i.count, 0);

  return (
    <View style={s.wrap}>
      {heading ? <Text style={s.heading}>{heading}</Text> : null}
      {segments.length === 0 ? (
        <EmptyState />
      ) : (
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Svg width={size} height={size}>
            {segments.map((seg, i) => (
              <Path key={i} d={seg.path} fill={colors[i % colors.length]} />
            ))}
          </Svg>
          <View style={{ flex: 1, marginLeft: 10 }}>
            {segments.map((seg, i) => (
              <View key={i} style={s.legendRow} wrap={false}>
                <View style={[s.legendDot, { backgroundColor: colors[i % colors.length] }]} />
                <Text style={[s.legendText, { color: palette.ink }]}>{seg.name}</Text>
                <Text style={[s.legendVal, { color: palette.muted }]}>{seg.count} ({seg.pct}%)</Text>
              </View>
            ))}
            <Text style={[s.legendVal, { marginTop: 2, color: palette.muted }]}>รวม {total}</Text>
          </View>
        </View>
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------
// ColumnChart — แนวโน้มตามช่วงเวลา (แกนตั้ง) — ใช้เมื่อลำดับตามแกน x มีความหมาย (เช่นเดือน/ปีงบ)
// ---------------------------------------------------------------------------
export function ColumnChart({ heading, items, palette, height = 90 }: {
  heading?: string; items: NamedValue[]; palette: ReportPalette; height?: number;
}) {
  if (!hasData(items)) {
    return (
      <View style={s.wrap}>
        {heading ? <Text style={s.heading}>{heading}</Text> : null}
        <EmptyState />
      </View>
    );
  }
  const max = Math.max(...items.map((i) => i.count));
  const ticks = niceTicks(max, 4);
  const domainMax = ticks[ticks.length - 1];
  const chartH = height;
  const barGap = 4;
  const barW = Math.max(6, Math.min(24, 260 / items.length - barGap));

  return (
    <View style={s.wrap}>
      {heading ? <Text style={s.heading}>{heading}</Text> : null}
      <View style={{ flexDirection: "row", alignItems: "flex-end", height: chartH, borderBottomWidth: 1, borderBottomColor: "#e2e8f0" }}>
        {items.map((it, i) => {
          const h = scaleLinear(it.count, domainMax, chartH);
          return (
            <View key={i} style={{ alignItems: "center", marginRight: barGap, justifyContent: "flex-end", height: chartH }}>
              <Text style={{ fontSize: 6.5, color: "#6b7280", marginBottom: 1 }}>{it.count}</Text>
              <View style={{ width: barW, height: Math.max(1, h), backgroundColor: palette.accent, borderRadius: 1.5 }} />
            </View>
          );
        })}
      </View>
      <View style={{ flexDirection: "row", marginTop: 3 }}>
        {items.map((it, i) => (
          <Text key={i} style={{ fontSize: 6.5, color: "#6b7280", width: barW + barGap, textAlign: "center" }}>{it.name}</Text>
        ))}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// RankedBars — จัดอันดับ (แถบแนวนอน) — ยกเครื่องจาก Bars เดิมใน report-document.tsx
// เพิ่ม: % ท้ายแถบ, top-N รวม "อื่น ๆ", สีต่อรายการจาก categorical palette
// ---------------------------------------------------------------------------
export function RankedBars({ heading, items, palette, topN = 10 }: {
  heading?: string; items: NamedValue[]; palette: ReportPalette; topN?: number;
}) {
  const data = topNWithOther(items, topN);
  if (!hasData(data)) {
    return (
      <View style={s.wrap}>
        {heading ? <Text style={s.heading}>{heading}</Text> : null}
        <EmptyState text="ไม่มีข้อมูล" />
      </View>
    );
  }
  const total = data.reduce((sum, i) => sum + i.count, 0);
  const max = Math.max(1, ...data.map((i) => i.count));
  return (
    <View style={s.wrap}>
      {heading ? <Text style={s.heading}>{heading}</Text> : null}
      {data.map((it, i) => (
        <View key={i} style={{ flexDirection: "row", alignItems: "center", marginBottom: 4 }} wrap={false}>
          <Text style={{ width: "38%", fontSize: 8, color: palette.ink, paddingRight: 4 }}>{it.name}</Text>
          <View style={{ flex: 1, height: 8, backgroundColor: palette.zebra, borderRadius: 4, overflow: "hidden" }}>
            <View style={{ height: 8, width: `${(it.count / max) * 100}%`, backgroundColor: palette.accent, borderRadius: 4 }} />
          </View>
          <Text style={{ width: 46, fontSize: 8, color: palette.muted, textAlign: "right" }}>
            {it.count} ({percentOf(it.count, total)}%)
          </Text>
        </View>
      ))}
    </View>
  );
}

// ---------------------------------------------------------------------------
// StackedBar — สัดส่วนหลายชุดต่อแถว (เช่น ผ่าน/ไม่ผ่าน/ยังไม่ตรวจ รายแผนก)
// ---------------------------------------------------------------------------
export type StackedRow = { name: string; segments: { label: string; count: number }[] };

export function StackedBar({ heading, rows, seriesLabels }: {
  heading?: string; rows: StackedRow[]; seriesLabels: string[];
}) {
  const colors = resolveChartCategorical();
  const anyData = rows.some((r) => r.segments.some((s2) => s2.count > 0));
  if (!anyData) {
    return (
      <View style={s.wrap}>
        {heading ? <Text style={s.heading}>{heading}</Text> : null}
        <EmptyState text="ไม่มีข้อมูล" />
      </View>
    );
  }
  return (
    <View style={s.wrap}>
      {heading ? <Text style={s.heading}>{heading}</Text> : null}
      <View style={s.legendRow}>
        {seriesLabels.map((label, i) => (
          <View key={i} style={{ flexDirection: "row", alignItems: "center", marginRight: 10 }}>
            <View style={[s.legendDot, { backgroundColor: colors[i % colors.length] }]} />
            <Text style={s.legendText}>{label}</Text>
          </View>
        ))}
      </View>
      {rows.map((row, ri) => {
        const total = row.segments.reduce((sum, seg) => sum + seg.count, 0);
        return (
          <View key={ri} style={{ flexDirection: "row", alignItems: "center", marginBottom: 3 }} wrap={false}>
            <Text style={{ width: "32%", fontSize: 8 }}>{row.name}</Text>
            <View style={{ flex: 1, height: 8, flexDirection: "row", borderRadius: 4, overflow: "hidden", backgroundColor: "#f1f5f9" }}>
              {total > 0
                ? row.segments.map((seg, si) =>
                    seg.count > 0 ? (
                      <View key={si} style={{ width: `${(seg.count / total) * 100}%`, height: 8, backgroundColor: colors[si % colors.length] }} />
                    ) : null
                  )
                : null}
            </View>
            <Text style={{ width: 30, fontSize: 7.5, color: "#6b7280", textAlign: "right" }}>{total}</Text>
          </View>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Gauge — ตัวเลขเดี่ยวแบบครึ่งวงกลม (เช่น Health Score %, compliance %)
// ---------------------------------------------------------------------------
export function Gauge({ heading, value, max = 100, unit = "%", palette }: {
  heading?: string; value: number; max?: number; unit?: string; palette: ReportPalette;
}) {
  const size = 90;
  const r = size / 2 - 6;
  const cx = size / 2;
  const cy = size / 2 + 4;
  const clamped = Math.max(0, Math.min(max, value));
  const frac = max > 0 ? clamped / max : 0;
  const startAngle = Math.PI; // 180° ซ้าย
  const endAngle = Math.PI + Math.PI * frac; // ไล่ครึ่งวงกลมล่าง

  const track = arcPath(cx, cy, r, Math.PI, Math.PI * 2);
  const fill = frac > 0 ? arcPath(cx, cy, r, startAngle, endAngle) : "";

  const tones = resolveTonePalette();
  const tone = frac >= 0.8 ? tones.ok.fg : frac >= 0.5 ? tones.warn.fg : tones.critical.fg;

  return (
    <View style={s.wrap}>
      {heading ? <Text style={s.heading}>{heading}</Text> : null}
      <View style={{ alignItems: "center" }}>
        <Svg width={size} height={size / 2 + 10}>
          <Path d={track} stroke={palette.line} strokeWidth={8} fill="none" />
          {fill ? <Path d={fill} stroke={tone} strokeWidth={8} fill="none" /> : null}
        </Svg>
        <Text style={{ fontSize: 16, fontWeight: "bold", color: tone, marginTop: -18 }}>{clamped}{unit}</Text>
      </View>
    </View>
  );
}

function arcPath(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
  const large = endAngle - startAngle > Math.PI ? 1 : 0;
  const p1 = { x: cx + r * Math.cos(startAngle), y: cy + r * Math.sin(startAngle) };
  const p2 = { x: cx + r * Math.cos(endAngle), y: cy + r * Math.sin(endAngle) };
  return `M ${p1.x} ${p1.y} A ${r} ${r} 0 ${large} 1 ${p2.x} ${p2.y}`;
}

// ---------------------------------------------------------------------------
// Callout — ข้อความอธิบายเป็นภาษาคน (ok/warn/critical) — คุณค่าหลักตามที่ผู้ใช้ระบุ
// ---------------------------------------------------------------------------
export type Callout = { tone: "ok" | "warn" | "critical"; text: string };

export function Callouts({ items, palette, inkSaver }: { items: Callout[]; palette: ReportPalette; inkSaver?: boolean }) {
  if (items.length === 0) return null;
  const tones = resolveTonePalette(inkSaver);
  return (
    <View style={{ marginBottom: 10 }}>
      {items.map((c, i) => (
        <View
          key={i}
          style={{
            flexDirection: "row", backgroundColor: tones[c.tone].bg, borderLeftWidth: 3, borderLeftColor: tones[c.tone].border,
            borderRadius: 3, padding: 6, marginBottom: 4,
          }}
          wrap={false}
        >
          <Text style={{ fontSize: 8, color: palette.ink, lineHeight: 1.4 }}>{c.text}</Text>
        </View>
      ))}
    </View>
  );
}
