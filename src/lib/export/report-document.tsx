"use client";

import { Document, Page, Text, View, StyleSheet, Font, pdf } from "@react-pdf/renderer";
import { triggerDownload, printPdfBlob, withTimeout } from "./csv";

/**
 * เทมเพลตรายงาน PDF กลาง (react-pdf) — ดีไซน์เดียวใช้ซ้ำทุกหน้า
 * ทุกรายงานสร้าง "ReportSpec" (title/filter/KPI/แถบสัดส่วน/ตาราง) แล้วเรียก downloadReportPdf
 * ทำให้ PDF ทั้งเว็บหน้าตาเหมือนกันและแก้ที่เดียว
 */

// ฟอนต์ไทย Sarabun (vendored ที่ public/fonts) — ลงทะเบียนครั้งเดียวที่โมดูลนี้
Font.register({
  family: "Sarabun",
  fonts: [
    { src: "/fonts/Sarabun-Regular.ttf", fontWeight: "normal" },
    { src: "/fonts/Sarabun-SemiBold.ttf", fontWeight: "bold" },
  ],
});
Font.registerHyphenationCallback((word) => [word]);

export type TableBlock = { heading?: string; columns: string[]; rows: string[][]; colFlex?: number[] };

export type ReportSpec = {
  title: string;
  org?: string;
  generatedAt?: string;
  filterSummary?: string;
  kpis?: { label: string; value: string }[];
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
};

const CY = "#0891b2";
const INK = "#1f2937";
const MUTED = "#6b7280";
const LINE = "#e2e8f0";
const ZEBRA = "#f8fafc";

const BASE_FONT_PT = 9;

/**
 * สไตล์ทั้งชุด พาราเมทไรซ์ด้วยขนาดฟอนต์ฐาน — ไม่ใส่ fontPt (หรือใส่ 9 ค่าเดิม) ได้ตัวเลข
 * เป๊ะเท่าของเดิมทุกจุด (เคยเป็น StyleSheet.create คงที่ตัวเดียว) รายงานอื่นที่ยังไม่ส่ง
 * `spec.page.fontPt` จึงหน้าตาไม่เปลี่ยนแม้แต่พิกเซลเดียว
 */
function buildStyles(fontPt: number = BASE_FONT_PT) {
  const r = fontPt / BASE_FONT_PT;
  const f = (px: number) => Math.round(px * r * 10) / 10;
  return StyleSheet.create({
    page: { paddingTop: 30, paddingBottom: 40, paddingHorizontal: 30, fontFamily: "Sarabun", fontSize: f(9), color: INK },
    band: { position: "absolute", top: 0, left: 0, right: 0, height: 6, backgroundColor: CY },
    headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 4 },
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
    twoCol: { flexDirection: "row", marginHorizontal: -6, marginBottom: 14 },
    col: { flex: 1, paddingHorizontal: 6 },
    barRow: { flexDirection: "row", alignItems: "center", marginBottom: 4 },
    barName: { width: "45%", fontSize: f(8), color: INK, paddingRight: 4 },
    barTrack: { flex: 1, height: 8, backgroundColor: "#eef2f7", borderRadius: 4, overflow: "hidden" },
    barFill: { height: 8, backgroundColor: CY, borderRadius: 4 },
    barVal: { width: 22, fontSize: f(8), color: MUTED, textAlign: "right" },
    table: { borderWidth: 1, borderColor: LINE, borderRadius: 4, overflow: "hidden" },
    tHead: { flexDirection: "row", backgroundColor: CY },
    th: { color: "#ffffff", fontSize: f(8), fontWeight: "bold", paddingVertical: 4, paddingHorizontal: 4 },
    tRow: { flexDirection: "row", borderTopWidth: 1, borderTopColor: LINE },
    td: { fontSize: f(8), paddingVertical: 3.5, paddingHorizontal: 4, color: INK },
    footer: { position: "absolute", bottom: 16, left: 30, right: 30, flexDirection: "row", justifyContent: "space-between" },
    footerText: { fontSize: f(7.5), color: MUTED },
  });
}

// สไตล์เดิม (fontPt เริ่มต้น) — ใช้กับ helper ที่ไม่รับ style เข้ามาเอง (Bars/TableBlockView รับ style จาก props ด้านล่าง)
const s = buildStyles();
type Styles = ReturnType<typeof buildStyles>;

function Bars({ items, styles }: { items: { name: string; count: number }[]; styles: Styles }) {
  const max = Math.max(1, ...items.map((i) => i.count));
  if (items.length === 0) return <Text style={{ fontSize: 8, color: MUTED }}>ไม่มีข้อมูล</Text>;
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

function TableBlockView({ block, flexFallback, styles }: { block: TableBlock; flexFallback?: number[]; styles: Styles }) {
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
          <View key={ri} style={[styles.tRow, ri % 2 === 1 ? { backgroundColor: ZEBRA } : {}]} wrap={false}>
            {row.map((cell, ci) => (
              <Text key={ci} style={[styles.td, { flex: flex[ci] ?? 1 }]}>{cell}</Text>
            ))}
          </View>
        ))}
      </View>
    </>
  );
}

export function ReportDocument({ spec }: { spec: ReportSpec }) {
  // ไม่ใส่ spec.page เลย = fontPt 9 (BASE_FONT_PT) → st ตรงกับ `s` เดิมทุกค่า
  const st = spec.page?.fontPt ? buildStyles(spec.page.fontPt) : s;
  return (
    <Document title={spec.title} author={spec.org ?? "SEMed"}>
      <Page size={spec.page?.size ?? "A4"} orientation={spec.page?.orientation ?? "portrait"} style={st.page}>
        <View style={st.band} fixed />

        <View style={st.headerRow}>
          <View>
            <Text style={st.title}>{spec.title}</Text>
            {spec.org ? <Text style={st.org}>{spec.org}</Text> : null}
          </View>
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
                  </View>
                </View>
              ))}
            </View>
          </>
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

        {spec.table ? <TableBlockView block={spec.table} styles={st} /> : null}
        {spec.tables?.map((t, i) => (
          <View key={i} style={{ marginTop: i === 0 && !spec.table ? 0 : 12 }}>
            <TableBlockView block={t} styles={st} />
          </View>
        ))}

        <View style={st.footer} fixed>
          <Text style={st.footerText}>{spec.title} · SEMed</Text>
          <Text style={st.footerText} render={({ pageNumber, totalPages }) => `หน้า ${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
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
