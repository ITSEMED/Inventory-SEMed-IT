"use client";

import { Document, Page, Text, View, Image, StyleSheet, pdf } from "@react-pdf/renderer";
import { triggerDownload, printPdfBlob, withTimeout } from "./csv";
import { registerPdfFonts } from "./pdf-fonts";
import { REPORT_COLOR, resolveReportPalette, resolveTonePalette, ORG, LOGO_SRC, type ReportPalette, type Tone } from "./pdf-theme";
import { DonutChart, ColumnChart, RankedBars, Gauge, StackedBar, Callouts, type Callout, type StackedRow } from "./pdf-charts";
import type { NamedValue } from "./pdf-chart-math";

/**
 * เทมเพลตรายงาน PDF กลาง (react-pdf) — ดีไซน์เดียวใช้ซ้ำทุกหน้า
 * ทุกรายงานสร้าง "ReportSpec" (title/filter/KPI/แถบสัดส่วน/ตาราง) แล้วเรียก downloadReportPdf
 * ทำให้ PDF ทั้งเว็บหน้าตาเหมือนกันและแก้ที่เดียว
 *
 * โครง 2 ชั้น (เพิ่มใหม่ — ทุก field เป็น optional): หน้า 1 = สรุปสำหรับผู้บริหาร (KPI/callout/กราฟ),
 * หน้า 2+ = ภาคผนวกตารางเต็มสำหรับทีมงาน — เปิดใช้ก็ต่อเมื่อ spec.appendix เป็น true เท่านั้น
 * รายงานที่ไม่ส่ง field ใหม่เลยจะได้เอกสารหน้าตาเหมือนเดิมทุกพิกเซล (ดู buildStyles ด้านล่าง)
 */

registerPdfFonts();

export type TableBlock = { heading?: string; columns: string[]; rows: string[][]; colFlex?: number[] };

export type ChartBlock =
  | { type: "donut"; heading?: string; items: NamedValue[]; topN?: number }
  | { type: "column"; heading?: string; items: NamedValue[] }
  | { type: "ranked"; heading?: string; items: NamedValue[]; topN?: number }
  | { type: "gauge"; heading?: string; value: number; max?: number; unit?: string }
  | { type: "stacked"; heading?: string; rows: StackedRow[]; seriesLabels: string[] };

export type ReportSpec = {
  title: string;
  org?: string;
  generatedAt?: string;
  filterSummary?: string;
  kpis?: { label: string; value: string; delta?: string; tone?: Tone }[];
  /** กลุ่มกราฟแท่งแนวนอน (วางเรียงกัน เช่น Top ผู้แจ้ง / Top แผนก) */
  barGroups?: { heading: string; items: { name: string; count: number }[] }[];
  /** ตารางรายการหลัก */
  table?: { heading?: string; columns: string[]; rows: string[][]; colFlex?: number[] };
  /** ตารางหลายชุด (สำหรับรายงานหลายส่วน) — render ต่อจาก table เดิม */
  tables?: TableBlock[];
  /**
   * ขนาด/แนวกระดาษ/ฟอนต์ — ไม่ใส่ = A4 แนวตั้ง ฟอนต์ 9pt (พฤติกรรมเดิมเป๊ะ ทุก
   * รายงานที่มีอยู่แล้วไม่ต้องแก้อะไร)
   */
  page?: { size?: "A4" | "A5"; orientation?: "portrait" | "landscape"; fontPt?: number };
  /** ใส่โลโก้ SEMed ที่หัวรายงาน */
  logo?: boolean;
  /** โหมดประหยัดหมึก — สลับพาเลตต์สีเป็นเทาไล่เฉด */
  inkSaver?: boolean;
  /** ข้อความอธิบายเป็นภาษาคน (ok/warn/critical) — วางหลัง KPI ก่อนกราฟ */
  callouts?: Callout[];
  /** กราฟหน้าสรุป — donut/column/ranked/gauge/stacked */
  charts?: ChartBlock[];
  /** true = ดัน table/tables ไปหน้าใหม่เป็น "ภาคผนวก" แยกจากหน้าสรุป (ไม่ใส่ = พฤติกรรมเดิม หน้าเดียว) */
  appendix?: boolean;
  /** แนวกระดาษของหน้าภาคผนวก (แยกจากหน้าสรุปได้ เช่น ตารางคอลัมน์เยอะอยากพลิกเป็น landscape) */
  appendixOrientation?: "portrait" | "landscape";
};

const BASE_FONT_PT = 9;

/**
 * สไตล์ทั้งชุด พาราเมทไรซ์ด้วยขนาดฟอนต์ฐาน + พาเลตต์สี — ไม่ใส่ fontPt/inkSaver (พฤติกรรมเดิม)
 * ได้ตัวเลขเป๊ะเท่าของเดิมทุกจุด (เคยเป็น StyleSheet.create คงที่ตัวเดียวผูกกับ REPORT_COLOR ตรง ๆ)
 */
function buildStyles(fontPt: number = BASE_FONT_PT, palette: ReportPalette = REPORT_COLOR) {
  const r = fontPt / BASE_FONT_PT;
  const f = (px: number) => Math.round(px * r * 10) / 10;
  const { accent: CY, ink: INK, muted: MUTED, line: LINE, zebra: ZEBRA } = palette;
  return StyleSheet.create({
    page: { paddingTop: 30, paddingBottom: 40, paddingHorizontal: 30, fontFamily: "Sarabun", fontSize: f(9), color: INK },
    band: { position: "absolute", top: 0, left: 0, right: 0, height: 6, backgroundColor: CY },
    headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 4 },
    headerLeft: { flexDirection: "row", alignItems: "center" },
    logo: { width: f(28), height: f(28), marginRight: 8, objectFit: "contain" },
    title: { fontSize: f(18), fontWeight: "bold", color: INK },
    org: { fontSize: f(9), color: MUTED, marginTop: 2 },
    genAt: { fontSize: f(8), color: MUTED, textAlign: "right" },
    rule: { height: 2, backgroundColor: CY, marginTop: 6, marginBottom: 8, borderRadius: 1 },
    filterBox: { backgroundColor: ZEBRA, borderRadius: 4, borderWidth: 1, borderColor: LINE, padding: 7, marginBottom: 12 },
    filterText: { fontSize: f(8), color: MUTED, lineHeight: 1.4 },
    sectionTitle: { fontSize: f(11), fontWeight: "bold", color: INK, marginBottom: 6 },
    kpiGrid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -3, marginBottom: 14 },
    kpiCard: { width: "33.33%", paddingHorizontal: 3, marginBottom: 6 },
    kpiInner: { borderWidth: 1, borderColor: LINE, borderRadius: 5, padding: 8, backgroundColor: "#ffffff" },
    kpiLabel: { fontSize: f(8), color: MUTED },
    kpiValue: { fontSize: f(16), fontWeight: "bold", color: CY, marginTop: 2 },
    kpiDelta: { fontSize: f(7.5), marginTop: 1 },
    twoCol: { flexDirection: "row", marginHorizontal: -6, marginBottom: 14 },
    col: { flex: 1, paddingHorizontal: 6 },
    barRow: { flexDirection: "row", alignItems: "center", marginBottom: 4 },
    barName: { width: "45%", fontSize: f(8), color: INK, paddingRight: 4 },
    barTrack: { flex: 1, height: 8, backgroundColor: "#eef2f7", borderRadius: 4, overflow: "hidden" },
    barFill: { height: 8, backgroundColor: CY, borderRadius: 4 },
    barVal: { width: 22, fontSize: f(8), color: MUTED, textAlign: "right" },
    emptyText: { fontSize: f(8), color: MUTED },
    chartGrid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -6 },
    chartCell: { width: "50%", paddingHorizontal: 6, marginBottom: 10 },
    table: { borderWidth: 1, borderColor: LINE, borderRadius: 4, overflow: "hidden" },
    tHead: { flexDirection: "row", backgroundColor: CY },
    th: { color: "#ffffff", fontSize: f(8), fontWeight: "bold", paddingVertical: 4, paddingHorizontal: 4 },
    tRow: { flexDirection: "row", borderTopWidth: 1, borderTopColor: LINE },
    td: { fontSize: f(8), paddingVertical: 3.5, paddingHorizontal: 4, color: INK },
    footer: { position: "absolute", bottom: 16, left: 30, right: 30, flexDirection: "row", justifyContent: "space-between" },
    footerText: { fontSize: f(7.5), color: MUTED },
  });
}

// สไตล์เดิม (fontPt/palette เริ่มต้น) — ใช้เมื่อ spec ไม่ส่ง fontPt และไม่ส่ง inkSaver (ทางลัดเดิม ไม่คำนวณซ้ำ)
const s = buildStyles();
type Styles = ReturnType<typeof buildStyles>;

function Bars({ items, styles }: { items: { name: string; count: number }[]; styles: Styles }) {
  const max = Math.max(1, ...items.map((i) => i.count));
  if (items.length === 0) return <Text style={styles.emptyText}>ไม่มีข้อมูล</Text>;
  return (
    <>
      {items.map((it, i) => (
        <View key={i} style={styles.barRow} wrap={false}>
          <Text style={styles.barName}>{it.name}</Text>
          <View style={styles.barTrack}><View style={[styles.barFill, { width: `${(it.count / max) * 100}%` }]} /></View>
          <Text style={styles.barVal}>{it.count}</Text>
        </View>
      ))}
    </>
  );
}

function TableBlockView({ block, flexFallback, styles, palette }: { block: TableBlock; flexFallback?: number[]; styles: Styles; palette: ReportPalette }) {
  const flex = block.colFlex ?? flexFallback ?? block.columns.map(() => 1);
  return (
    <>
      <Text style={styles.sectionTitle}>{block.heading ?? "รายการ"}</Text>
      <View style={styles.table}>
        <View style={styles.tHead} fixed>
          {block.columns.map((c, i) => (
            <Text key={i} style={[styles.th, { flex: flex[i] ?? 1 }]}>{c}</Text>
          ))}
        </View>
        {block.rows.map((row, ri) => (
          <View key={ri} style={[styles.tRow, ri % 2 === 1 ? { backgroundColor: palette.zebra } : {}]} wrap={false}>
            {row.map((cell, ci) => (
              <Text key={ci} style={[styles.td, { flex: flex[ci] ?? 1 }]}>{cell}</Text>
            ))}
          </View>
        ))}
      </View>
    </>
  );
}

function ChartBlockView({ block, palette, inkSaver }: { block: ChartBlock; palette: ReportPalette; inkSaver?: boolean }) {
  switch (block.type) {
    case "donut":
      return <DonutChart heading={block.heading} items={block.items} palette={palette} topN={block.topN} inkSaver={inkSaver} />;
    case "column":
      return <ColumnChart heading={block.heading} items={block.items} palette={palette} />;
    case "ranked":
      return <RankedBars heading={block.heading} items={block.items} palette={palette} topN={block.topN} />;
    case "gauge":
      return <Gauge heading={block.heading} value={block.value} max={block.max} unit={block.unit} palette={palette} />;
    case "stacked":
      return <StackedBar heading={block.heading} rows={block.rows} seriesLabels={block.seriesLabels} />;
  }
}

export function ReportDocument({ spec }: { spec: ReportSpec }) {
  const palette = resolveReportPalette(spec.inkSaver);
  // ไม่ใส่ spec.page.fontPt และไม่ใส่ spec.inkSaver = ใช้ `s` เดิมตัวเดียวกันทุกครั้ง (ทางลัดเดิม)
  const st = spec.page?.fontPt || spec.inkSaver ? buildStyles(spec.page?.fontPt ?? BASE_FONT_PT, palette) : s;
  const pageSize = spec.page?.size ?? "A4";
  const orientation = spec.page?.orientation ?? "portrait";
  const hasTables = !!(spec.table || (spec.tables && spec.tables.length));
  const useAppendix = !!spec.appendix && hasTables;
  const tones = resolveTonePalette(spec.inkSaver);

  const footer = (
    <View style={st.footer} fixed>
      <Text style={st.footerText}>{spec.title} · {spec.org ?? ORG}</Text>
      <Text style={st.footerText} render={({ pageNumber, totalPages }) => `หน้า ${pageNumber} / ${totalPages}`} />
    </View>
  );

  return (
    <Document title={spec.title} author={spec.org ?? ORG}>
      <Page size={pageSize} orientation={orientation} style={st.page}>
        <View style={st.band} fixed />

        <View style={st.headerRow}>
          {spec.logo ? (
            <View style={st.headerLeft}>
              {/* eslint-disable-next-line jsx-a11y/alt-text */}
              <Image src={LOGO_SRC} style={st.logo} />
              <View>
                <Text style={st.title}>{spec.title}</Text>
                {spec.org ? <Text style={st.org}>{spec.org}</Text> : null}
              </View>
            </View>
          ) : (
            <View>
              <Text style={st.title}>{spec.title}</Text>
              {spec.org ? <Text style={st.org}>{spec.org}</Text> : null}
            </View>
          )}
          {spec.generatedAt ? <Text style={st.genAt}>ออกรายงานเมื่อ{"\n"}{spec.generatedAt}</Text> : null}
        </View>
        <View style={st.rule} />
        {spec.filterSummary ? (
          <View style={st.filterBox}><Text style={st.filterText}>{spec.filterSummary}</Text></View>
        ) : null}

        {spec.kpis && spec.kpis.length > 0 ? (
          <>
            <Text style={st.sectionTitle}>สรุปภาพรวม</Text>
            <View style={st.kpiGrid}>
              {spec.kpis.map((k, i) => (
                <View key={i} style={st.kpiCard}>
                  <View style={st.kpiInner}>
                    <Text style={st.kpiLabel}>{k.label}</Text>
                    <Text style={st.kpiValue}>{k.value}</Text>
                    {k.delta ? <Text style={[st.kpiDelta, { color: k.tone ? tones[k.tone].fg : palette.muted }]}>{k.delta}</Text> : null}
                  </View>
                </View>
              ))}
            </View>
          </>
        ) : null}

        {spec.callouts && spec.callouts.length > 0 ? <Callouts items={spec.callouts} palette={palette} inkSaver={spec.inkSaver} /> : null}

        {spec.charts && spec.charts.length > 0 ? (
          <View style={st.chartGrid}>
            {spec.charts.map((c, i) => (
              <View key={i} style={st.chartCell}>
                <ChartBlockView block={c} palette={palette} inkSaver={spec.inkSaver} />
              </View>
            ))}
          </View>
        ) : null}

        {spec.barGroups && spec.barGroups.length > 0 ? (
          <View style={st.twoCol}>
            {spec.barGroups.map((g, i) => (
              <View key={i} style={st.col}>
                <Text style={st.sectionTitle}>{g.heading}</Text>
                <Bars items={g.items} styles={st} />
              </View>
            ))}
          </View>
        ) : null}

        {!useAppendix && spec.table ? <TableBlockView block={spec.table} styles={st} palette={palette} /> : null}
        {!useAppendix && spec.tables?.map((t, i) => (
          <View key={i} style={{ marginTop: i === 0 && !spec.table ? 0 : 12 }}>
            <TableBlockView block={t} styles={st} palette={palette} />
          </View>
        ))}

        {footer}
      </Page>

      {useAppendix ? (
        <Page size={pageSize} orientation={spec.appendixOrientation ?? orientation} style={st.page}>
          <View style={st.band} fixed />
          <Text style={st.sectionTitle}>ภาคผนวก — รายการทั้งหมด</Text>
          {spec.table ? <TableBlockView block={spec.table} styles={st} palette={palette} /> : null}
          {spec.tables?.map((t, i) => (
            <View key={i} style={{ marginTop: i === 0 && !spec.table ? 0 : 12 }}>
              <TableBlockView block={t} styles={st} palette={palette} />
            </View>
          ))}
          {footer}
        </Page>
      ) : null}
    </Document>
  );
}

export async function generateReportPdf(spec: ReportSpec): Promise<Blob> {
  return await withTimeout(pdf(<ReportDocument spec={spec} />).toBlob(), 45000, "สร้างรายงาน PDF");
}

/** สร้าง + ดาวน์โหลด PDF รายงานตาม spec */
export async function downloadReportPdf(spec: ReportSpec, filename: string) {
  const blob = await generateReportPdf(spec);
  triggerDownload(blob, filename.endsWith(".pdf") ? filename : `${filename}.pdf`);
}

/** สร้าง + สั่งพิมพ์ PDF รายงาน (เอกสารหน้าตาเดียวกับตอนดาวน์โหลด) */
export async function printReportPdf(spec: ReportSpec) {
  printPdfBlob(await generateReportPdf(spec));
}
