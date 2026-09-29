"use client";

import { View, Text, Svg, Path, StyleSheet } from "@react-pdf/renderer";
import { topNWithOther, percentOf, computeDonutSegments, niceTicks, scaleLinear, type NamedValue } from "./pdf-chart-math";
import { resolveChartCategorical, resolveTonePalette, mixHex, type ReportPalette } from "./pdf-theme";
import { safeText, estimateTextWidthPt } from "./pdf-fonts";

/**
 * คอมโพเนนต์กราฟบน react-pdf <Svg> — ใช้ร่วมกับ ReportDocument (report-document.tsx)
 * ทุกตัวรับ palette จาก theme (สลับสี/ประหยัดหมึกได้) และมี empty state ในตัว —
 * ระบบนี้เพิ่งใช้งานราวเดือนเดียว หลายรายงานข้อมูลยังน้อย กราฟที่ไม่มีอะไรจะแสดง
 * "ข้อมูลยังไม่พอแสดงแนวโน้ม" แทนกรอบว่างเปล่า (ดู design doc หลักการข้อ 4)
 *
 * ทุกตัวรับ `scale` (= spec.page.fontPt / BASE_FONT_PT) เพื่อให้ตัวอักษร/เส้นในกราฟขยายตาม fontPt ของ
 * ทั้งหน้า — เดิม hardcode เป็น px คงที่ (9/8/7.5/6.5) ทำให้กราฟไม่สัมพันธ์กับฟอนต์ที่เหลือของหน้า
 * เมื่อ spec ตั้ง fontPt เอง (เช่นหน้า builder ที่ผู้ใช้เลือกขนาดฟอนต์เอง)
 */

function fs(px: number, scale: number) { return Math.round(px * scale * 10) / 10; }

function buildStyles(scale: number) {
  return StyleSheet.create({
    wrap: { marginBottom: 4 },
    heading: { fontSize: fs(9, scale), fontWeight: "bold", lineHeight: 1.3, marginBottom: 8 },
    empty: { fontSize: fs(8, scale), color: "#6b7280", lineHeight: 1.4 },
    legendRow: { flexDirection: "row", alignItems: "center", marginBottom: 4 },
    legendDot: { width: fs(6, scale), height: fs(6, scale), borderRadius: fs(3, scale), marginRight: 5 },
    legendText: { fontSize: fs(7.5, scale), lineHeight: 1.4, flex: 1 },
    legendVal: { fontSize: fs(7.5, scale), lineHeight: 1.4, color: "#6b7280" },
  });
}

function EmptyState({ text = "ข้อมูลยังไม่พอแสดงแนวโน้ม", scale }: { text?: string; scale: number }) {
  return <Text style={buildStyles(scale).empty}>{safeText(text)}</Text>;
}

function hasData(items: NamedValue[]) {
  return items.some((i) => i.count > 0);
}

// ---------------------------------------------------------------------------
// Donut — สัดส่วนของหมวดหมู่ (เช่น critical/warning/info, ตามประเภทอุปกรณ์)
// ---------------------------------------------------------------------------
export function DonutChart({ heading, items, palette, topN = 6, size = 90, inkSaver, scale = 1 }: {
  heading?: string; items: NamedValue[]; palette: ReportPalette; topN?: number; size?: number; inkSaver?: boolean; scale?: number;
}) {
  const s = buildStyles(scale);
  const data = topNWithOther(items, topN);
  const colors = resolveChartCategorical(inkSaver);
  const r = size / 2;
  const segments = computeDonutSegments(data, r, r, r, r * 0.55);
  const total = data.reduce((sum, i) => sum + i.count, 0);

  return (
    <View style={s.wrap}>
      {heading ? <Text style={s.heading}>{safeText(heading)}</Text> : null}
      {segments.length === 0 ? (
        <EmptyState scale={scale} />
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
                <Text style={[s.legendText, { color: palette.ink }]}>{safeText(seg.name)}</Text>
                <Text style={[s.legendVal, { color: palette.muted }]}>{safeText(`${seg.count.toLocaleString("th-TH")} (${seg.pct}%)`)}</Text>
              </View>
            ))}
            <Text style={[s.legendVal, { marginTop: 2, color: palette.muted }]}>{safeText(`รวม ${total.toLocaleString("th-TH")}`)}</Text>
          </View>
        </View>
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------
// ColumnChart — แนวโน้มตามช่วงเวลา (แกนตั้ง) — ใช้เมื่อลำดับตามแกน x มีความหมาย (เช่นเดือน/ปีงบ)
// เดิมสมมติความกว้าง canvas ตายตัวที่ 260pt เพื่อคำนวณ barW เป็น px — ไม่ตรงกับความกว้างจริงของ
// เซลล์ (ขึ้นกับ 1 หรือ 2 คอลัมน์ และขนาดกระดาษ) ทำให้แท่งกราฟแคบ/กว้างเกินสัดส่วน หรือล้นเซลล์
// เปลี่ยนเป็น flex เปอร์เซ็นต์ต่อแท่ง ไม่ผูกกับความกว้าง px คงที่อีกต่อไป พร้อมวาดเส้น gridline
// จาก niceTicks ที่คำนวณไว้อยู่แล้วแต่เดิมไม่เคยถูกวาด
// ---------------------------------------------------------------------------
export function ColumnChart({ heading, items, palette, height = 90, scale = 1 }: {
  heading?: string; items: NamedValue[]; palette: ReportPalette; height?: number; scale?: number;
}) {
  const s = buildStyles(scale);
  if (!hasData(items)) {
    return (
      <View style={s.wrap}>
        {heading ? <Text style={s.heading}>{safeText(heading)}</Text> : null}
        <EmptyState scale={scale} />
      </View>
    );
  }
  const max = Math.max(...items.map((i) => i.count));
  const ticks = niceTicks(max, 4);
  const domainMax = ticks[ticks.length - 1];
  const chartH = height;

  return (
    <View style={s.wrap}>
      {heading ? <Text style={s.heading}>{safeText(heading)}</Text> : null}
      <View style={{ position: "relative", height: chartH, borderBottomWidth: 1, borderBottomColor: palette.line }}>
        {ticks.slice(0, -1).map((t, i) => (
          <View
            key={i}
            style={{ position: "absolute", left: 0, right: 0, top: chartH - scaleLinear(t, domainMax, chartH), height: 0.5, backgroundColor: palette.line }}
          />
        ))}
        <View style={{ flexDirection: "row", alignItems: "flex-end", height: "100%" }}>
          {items.map((it, i) => {
            const h = scaleLinear(it.count, domainMax, chartH);
            return (
              <View key={i} style={{ flex: 1, alignItems: "center", justifyContent: "flex-end", height: "100%" }}>
                <Text style={{ fontSize: fs(6.5, scale), color: "#6b7280", marginBottom: 1 }}>{it.count}</Text>
                <View style={{ width: "55%", height: Math.max(1, h), backgroundColor: palette.accent, borderRadius: 1.5 }} />
              </View>
            );
          })}
        </View>
      </View>
      <View style={{ flexDirection: "row", marginTop: 3 }}>
        {items.map((it, i) => (
          <Text key={i} style={{ flex: 1, fontSize: fs(6.5, scale), color: "#6b7280", textAlign: "center" }}>{safeText(it.name)}</Text>
        ))}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// RankedBars — จัดอันดับ (แถบแนวนอน) — ยกเครื่องจาก Bars เดิมใน report-document.tsx
// เพิ่ม: % ท้ายแถบ, top-N รวม "อื่น ๆ", สีต่อรายการจาก categorical palette
// ---------------------------------------------------------------------------
export function RankedBars({ heading, items, palette, topN = 10, scale = 1 }: {
  heading?: string; items: NamedValue[]; palette: ReportPalette; topN?: number; scale?: number;
}) {
  const s = buildStyles(scale);
  const data = topNWithOther(items, topN);
  if (!hasData(data)) {
    return (
      <View style={s.wrap}>
        {heading ? <Text style={s.heading}>{safeText(heading)}</Text> : null}
        <EmptyState text="ไม่มีข้อมูล" scale={scale} />
      </View>
    );
  }
  const total = data.reduce((sum, i) => sum + i.count, 0);
  const max = Math.max(1, ...data.map((i) => i.count));
  const valText = (it: NamedValue) => `${it.count.toLocaleString("th-TH")} (${percentOf(it.count, total)}%)`;
  // ช่องตัวเลขกว้างเท่าข้อความที่ยาวที่สุดในกราฟนี้ (ทุกแถวกว้างเท่ากัน แท่งจึงยังเรียงตรงกัน) — ค่าตายตัว
  // fs(60) เดิมไม่พอกับ "105,000 (100%)" ตัวเลขเลยตกบรรทัดเป็น 2 บรรทัด (เจอจริง 2569-09-29)
  const valWidth = Math.max(fs(40, scale), Math.max(...data.map((it) => estimateTextWidthPt(valText(it), fs(8, scale)))) + 4);
  return (
    <View style={s.wrap}>
      {heading ? <Text style={s.heading}>{safeText(heading)}</Text> : null}
      {data.map((it, i) => (
        <View key={i} style={{ flexDirection: "row", alignItems: "center", marginBottom: 4 }} wrap={false}>
          <Text style={{ width: "38%", fontSize: fs(8, scale), color: palette.ink, paddingRight: 4 }}>{safeText(it.name)}</Text>
          <View style={{ flex: 1, height: fs(8, scale), backgroundColor: palette.zebra, borderRadius: 4, overflow: "hidden" }}>
            <View style={{ height: fs(8, scale), width: `${(it.count / max) * 100}%`, backgroundColor: palette.accent, borderRadius: 4 }} />
          </View>
          {/* กว้างคงที่ 46pt เดิมแคบเกินจริง: ตัวอักษรขยายตาม scale แต่กล่องไม่ขยายตาม พอค่าเป็นหลักแสน
              ("318,400 (58%)") ข้อความล้นแล้วถูกตัดบรรทัด ซึ่งเมื่อก่อนทำให้ react-pdf แทรกยัติภังค์
              กลายเป็น "(-12%)" อ่านเป็นค่าติดลบ — ผูกความกว้างเข้ากับ scale และห้ามหดตาม flex */}
          <Text style={{ width: valWidth, flexShrink: 0, fontSize: fs(8, scale), color: palette.muted, textAlign: "right" }}>
            {safeText(valText(it))}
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

export function StackedBar({ heading, rows, seriesLabels, inkSaver, scale = 1 }: {
  heading?: string; rows: StackedRow[]; seriesLabels: string[]; inkSaver?: boolean; scale?: number;
}) {
  const s = buildStyles(scale);
  // เดิมไม่รับ inkSaver เลย ทำให้กราฟนี้ยังเป็นสีเต็มตอนโหมดประหยัดหมึก ขณะที่กราฟอื่นเปลี่ยนเป็นเทาหมด
  const colors = resolveChartCategorical(inkSaver);
  const anyData = rows.some((r) => r.segments.some((seg) => seg.count > 0));
  if (!anyData) {
    return (
      <View style={s.wrap}>
        {heading ? <Text style={s.heading}>{safeText(heading)}</Text> : null}
        <EmptyState text="ไม่มีข้อมูล" scale={scale} />
      </View>
    );
  }
  return (
    <View style={s.wrap}>
      {heading ? <Text style={s.heading}>{safeText(heading)}</Text> : null}
      <View style={s.legendRow}>
        {seriesLabels.map((label, i) => (
          <View key={i} style={{ flexDirection: "row", alignItems: "center", marginRight: 10 }}>
            <View style={[s.legendDot, { backgroundColor: colors[i % colors.length] }]} />
            <Text style={s.legendText}>{safeText(label)}</Text>
          </View>
        ))}
      </View>
      {rows.map((row, ri) => {
        const total = row.segments.reduce((sum, seg) => sum + seg.count, 0);
        return (
          <View key={ri} style={{ flexDirection: "row", alignItems: "center", marginBottom: 3 }} wrap={false}>
            <Text style={{ width: "32%", fontSize: fs(8, scale) }}>{safeText(row.name)}</Text>
            <View style={{ flex: 1, height: fs(8, scale), flexDirection: "row", borderRadius: 4, overflow: "hidden", backgroundColor: "#f1f5f9" }}>
              {total > 0
                ? row.segments.map((seg, si) =>
                    seg.count > 0 ? (
                      <View key={si} style={{ width: `${(seg.count / total) * 100}%`, height: fs(8, scale), backgroundColor: colors[si % colors.length] }} />
                    ) : null
                  )
                : null}
            </View>
            <Text style={{ width: 30, fontSize: fs(7.5, scale), color: "#6b7280", textAlign: "right" }}>{total}</Text>
          </View>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------------------
// TimelineChart — Gantt แบบแท่งรายสัปดาห์ (แผนซ้อนผลจริง) ต่อโครงการ 1 แถว — ไม่ cap จำนวนแถว
// mirror ของ TimelineTrack บนจอ (ProjectsGanttClient) แต่วาดด้วย View/Text ของ react-pdf แทน
// div/Tailwind — ข้อมูล runs มาจาก projectTimelineRuns() ตัวเดียวกับที่จอใช้ (wayfinder ticket #43)
// ---------------------------------------------------------------------------
export type TimelineRun = { start: number; end: number };
export type TimelineRow = { name: string; planRuns: TimelineRun[]; actualRuns: TimelineRun[]; resultPct: number; planPct: number };

export function TimelineChart({ heading, rows, slotsPerYear, nowSlot, palette, scale = 1 }: {
  heading?: string; rows: TimelineRow[]; slotsPerYear: number; nowSlot?: number | null;
  // ไม่รับ inkSaver แยก — palette (มาจาก resolveReportPalette) เปลี่ยนเฉด accent ให้เองอยู่แล้ว
  // ต่างจาก DonutChart/StackedBar ที่ต้องสลับ "ชุดสี" ทั้งชุด (resolveChartCategorical) ไม่ใช่แค่เฉดเดียว
  palette: ReportPalette; scale?: number;
}) {
  const s = buildStyles(scale);
  if (rows.length === 0) {
    return (
      <View style={s.wrap}>
        {heading ? <Text style={s.heading}>{safeText(heading)}</Text> : null}
        <EmptyState text="ไม่มีโครงการ" scale={scale} />
      </View>
    );
  }
  // แผน = accent ผสมขาว 55% (อ่อนกว่า) · ผลจริง = accent เต็ม — สองเฉดเดียวกับที่ใช้แยก plan/actual
  // บนจอ (bg-primary/45 vs bg-primary) แต่ derive จาก hex ตรง ๆ เพราะ react-pdf ไม่มี CSS var/opacity class
  const planColor = mixHex(palette.accent, "#ffffff", 0.55);
  const actualColor = palette.accent;
  const trackH = fs(14, scale);
  const barH = fs(3.5, scale);
  const pctOf = (start: number, endExclusive: number) => ({
    left: `${(start / slotsPerYear) * 100}%`,
    width: `${((endExclusive - start) / slotsPerYear) * 100}%`,
  });
  return (
    <View style={s.wrap}>
      {heading ? <Text style={s.heading}>{safeText(heading)}</Text> : null}
      <View style={{ flexDirection: "row", marginBottom: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", marginRight: 10 }}>
          <View style={{ width: fs(10, scale), height: fs(4, scale), borderRadius: 2, backgroundColor: planColor, marginRight: 4 }} />
          <Text style={{ fontSize: fs(7, scale), color: palette.muted }}>{safeText("แผน")}</Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <View style={{ width: fs(10, scale), height: fs(4, scale), borderRadius: 2, backgroundColor: actualColor, marginRight: 4 }} />
          <Text style={{ fontSize: fs(7, scale), color: palette.muted }}>{safeText("ผลจริง")}</Text>
        </View>
      </View>
      {rows.map((r, ri) => (
        <View key={ri} style={{ flexDirection: "row", alignItems: "center", marginBottom: 3 }} wrap={false}>
          <Text style={{ width: "26%", fontSize: fs(7.5, scale), lineHeight: 1.3, color: palette.ink, paddingRight: 4 }}>{safeText(r.name)}</Text>
          <View style={{ width: fs(38, scale), flexShrink: 0, marginRight: 4, alignItems: "flex-end" }}>
            <Text style={{ fontSize: fs(7.5, scale), fontWeight: "bold", color: palette.ink }}>{safeText(`${r.resultPct}%`)}</Text>
            <Text style={{ fontSize: fs(6, scale), color: palette.muted }}>{safeText(`แผน ${r.planPct}%`)}</Text>
          </View>
          <View style={{ position: "relative", flex: 1, height: trackH, backgroundColor: palette.zebra, borderRadius: 3, overflow: "hidden" }}>
            {Array.from({ length: 11 }, (_, i) => (
              <View key={i} style={{ position: "absolute", left: `${((i + 1) / 12) * 100}%`, top: 0, bottom: 0, width: 0.5, backgroundColor: palette.line }} />
            ))}
            {typeof nowSlot === "number" && nowSlot >= 0 && nowSlot < slotsPerYear ? (
              <View style={{ position: "absolute", left: `${((nowSlot + 0.5) / slotsPerYear) * 100}%`, top: 0, bottom: 0, width: 0.75, backgroundColor: "#dc2626" }} />
            ) : null}
            {r.planRuns.map((run, i) => (
              <View key={`p${i}`} style={{ position: "absolute", top: trackH / 2 - barH - 0.5, height: barH, borderRadius: barH / 2, backgroundColor: planColor, ...pctOf(run.start, run.end + 1) }} />
            ))}
            {r.actualRuns.map((run, i) => (
              <View key={`a${i}`} style={{ position: "absolute", top: trackH / 2 + 0.5, height: barH, borderRadius: barH / 2, backgroundColor: actualColor, ...pctOf(run.start, run.end + 1) }} />
            ))}
          </View>
        </View>
      ))}
      <Text style={{ fontSize: fs(6.5, scale), color: palette.muted, marginTop: 4, lineHeight: 1.4 }}>
        {safeText("แท่งอ่อน = แผน · แท่งเข้ม = ผลจริง · เส้นแดง = วันที่ออกรายงาน · % = สัปดาห์ที่ทำจริง ÷ สัปดาห์ตามแผน")}
      </Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Gauge — ตัวเลขเดี่ยวแบบครึ่งวงกลม (เช่น Health Score %, compliance %)
// ---------------------------------------------------------------------------
export function Gauge({ heading, value, max = 100, unit = "%", palette, inkSaver, scale = 1 }: {
  heading?: string; value: number; max?: number; unit?: string; palette: ReportPalette; inkSaver?: boolean; scale?: number;
}) {
  const s = buildStyles(scale);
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

  // เดิมไม่รับ inkSaver — วงแหวนยังเขียว/เหลือง/แดงเต็มสีตอนพิมพ์ขาวดำ ขณะที่กราฟอื่นเป็นเทาหมดแล้ว
  const tones = resolveTonePalette(inkSaver);
  const tone = frac >= 0.8 ? tones.ok.fg : frac >= 0.5 ? tones.warn.fg : tones.critical.fg;

  return (
    <View style={s.wrap}>
      {heading ? <Text style={s.heading}>{safeText(heading)}</Text> : null}
      <View style={{ alignItems: "center" }}>
        <Svg width={size} height={size / 2 + 10}>
          <Path d={track} stroke={palette.line} strokeWidth={8} fill="none" />
          {fill ? <Path d={fill} stroke={tone} strokeWidth={8} fill="none" /> : null}
        </Svg>
        <Text style={{ fontSize: fs(16, scale), fontWeight: "bold", color: tone, marginTop: -18 }}>{clamped}{unit}</Text>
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

export function Callouts({ items, palette, inkSaver, scale = 1 }: { items: Callout[]; palette: ReportPalette; inkSaver?: boolean; scale?: number }) {
  if (items.length === 0) return null;
  const tones = resolveTonePalette(inkSaver);
  return (
    <View style={{ marginBottom: 10 }}>
      {items.map((c, i) => (
        <View
          key={i}
          style={{
            flexDirection: "row", backgroundColor: tones[c.tone].bg, borderLeftWidth: 3, borderLeftColor: tones[c.tone].border,
            borderRadius: 8, padding: 8, marginBottom: 6,
          }}
          wrap={false}
        >
          <Text style={{ fontSize: fs(8, scale), color: palette.ink, lineHeight: 1.5 }}>{safeText(c.text)}</Text>
        </View>
      ))}
    </View>
  );
}
