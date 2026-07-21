"use client";

import { Document, Page, Text, View, StyleSheet, Font, pdf } from "@react-pdf/renderer";

/**
 * เอกสาร PDF รายงานคำร้องแจ้งปัญหา — ออกแบบด้วย @react-pdf/renderer (flexbox layout)
 * รับข้อมูลที่ resolve เป็น string/number มาแล้วจากหน้า report (ป้าย/วันที่คิดมาก่อน) → โมดูลนี้ทำแค่ render
 */

// ฟอนต์ไทย Sarabun (vendored ที่ public/fonts) — jsPDF/และตัวนี้ใช้ไฟล์เดียวกัน
Font.register({
  family: "Sarabun",
  fonts: [
    { src: "/fonts/Sarabun-Regular.ttf", fontWeight: "normal" },
    { src: "/fonts/Sarabun-SemiBold.ttf", fontWeight: "bold" },
  ],
});
// อย่าตัดคำไทยเป็นตัวๆ (react-pdf จะ hyphenate ทุกตัวอักษรถ้าไม่คุม)
Font.registerHyphenationCallback((word) => [word]);

export type ReportPdfData = {
  title: string;
  org: string;
  generatedAt: string;
  filterSummary: string;
  kpis: { label: string; value: string }[];
  topReporters: { name: string; count: number }[];
  topDepartments: { name: string; count: number }[];
  problemTypes: { name: string; value: number }[];
  columns: string[];
  rows: string[][];
  totalCount: number;
};

const CY = "#0891b2"; // cyan-600 (แบรนด์)
const INK = "#1f2937";
const MUTED = "#6b7280";
const LINE = "#e2e8f0";
const ZEBRA = "#f8fafc";

const s = StyleSheet.create({
  page: { paddingTop: 30, paddingBottom: 40, paddingHorizontal: 30, fontFamily: "Sarabun", fontSize: 9, color: INK },
  band: { position: "absolute", top: 0, left: 0, right: 0, height: 6, backgroundColor: CY },

  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 4 },
  title: { fontSize: 18, fontWeight: "bold", color: INK },
  org: { fontSize: 9, color: MUTED, marginTop: 2 },
  genAt: { fontSize: 8, color: MUTED, textAlign: "right" },
  rule: { height: 2, backgroundColor: CY, marginTop: 6, marginBottom: 8, borderRadius: 1 },

  filterBox: { backgroundColor: ZEBRA, borderRadius: 4, borderWidth: 1, borderColor: LINE, padding: 7, marginBottom: 12 },
  filterText: { fontSize: 8, color: MUTED, lineHeight: 1.4 },

  sectionTitle: { fontSize: 11, fontWeight: "bold", color: INK, marginBottom: 6 },

  kpiGrid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -3, marginBottom: 14 },
  kpiCard: { width: "33.33%", paddingHorizontal: 3, marginBottom: 6 },
  kpiInner: { borderWidth: 1, borderColor: LINE, borderRadius: 5, padding: 8, backgroundColor: "#ffffff" },
  kpiLabel: { fontSize: 8, color: MUTED },
  kpiValue: { fontSize: 16, fontWeight: "bold", color: CY, marginTop: 2 },

  twoCol: { flexDirection: "row", marginHorizontal: -6, marginBottom: 14 },
  col: { flex: 1, paddingHorizontal: 6 },
  barRow: { flexDirection: "row", alignItems: "center", marginBottom: 4 },
  barName: { width: "45%", fontSize: 8, color: INK, paddingRight: 4 },
  barTrack: { flex: 1, height: 8, backgroundColor: "#eef2f7", borderRadius: 4, overflow: "hidden" },
  barFill: { height: 8, backgroundColor: CY, borderRadius: 4 },
  barVal: { width: 22, fontSize: 8, color: MUTED, textAlign: "right" },

  table: { borderWidth: 1, borderColor: LINE, borderRadius: 4, overflow: "hidden" },
  tHead: { flexDirection: "row", backgroundColor: CY },
  th: { color: "#ffffff", fontSize: 8, fontWeight: "bold", paddingVertical: 4, paddingHorizontal: 4 },
  tRow: { flexDirection: "row", borderTopWidth: 1, borderTopColor: LINE },
  td: { fontSize: 8, paddingVertical: 3.5, paddingHorizontal: 4, color: INK },

  footer: { position: "absolute", bottom: 16, left: 30, right: 30, flexDirection: "row", justifyContent: "space-between" },
  footerText: { fontSize: 7.5, color: MUTED },
});

// สัดส่วนความกว้างคอลัมน์ตาราง (เลขที่/ผู้แจ้ง/แผนก/ประเภท/ด่วน/สถานะ/วันที่)
const COL_FLEX = [1.4, 1.7, 1.2, 1.7, 0.8, 1.4, 1.2];

function Bars({ items }: { items: { name: string; count: number }[] }) {
  const max = Math.max(1, ...items.map((i) => i.count));
  if (items.length === 0) return <Text style={{ fontSize: 8, color: MUTED }}>ไม่มีข้อมูล</Text>;
  return (
    <>
      {items.map((it, i) => (
        <View key={i} style={s.barRow} wrap={false}>
          <Text style={s.barName} hyphenationCallback={(w) => [w]}>{it.name}</Text>
          <View style={s.barTrack}><View style={[s.barFill, { width: `${(it.count / max) * 100}%` }]} /></View>
          <Text style={s.barVal}>{it.count}</Text>
        </View>
      ))}
    </>
  );
}

export function ReportDoc({ data }: { data: ReportPdfData }) {
  return (
    <Document title={data.title} author={data.org}>
      <Page size="A4" style={s.page}>
        <View style={s.band} fixed />

        {/* หัวรายงาน */}
        <View style={s.headerRow}>
          <View>
            <Text style={s.title}>{data.title}</Text>
            <Text style={s.org}>{data.org}</Text>
          </View>
          <Text style={s.genAt}>ออกรายงานเมื่อ{"\n"}{data.generatedAt}</Text>
        </View>
        <View style={s.rule} />
        <View style={s.filterBox}><Text style={s.filterText}>{data.filterSummary}</Text></View>

        {/* KPI */}
        <Text style={s.sectionTitle}>สรุปภาพรวม</Text>
        <View style={s.kpiGrid}>
          {data.kpis.map((k, i) => (
            <View key={i} style={s.kpiCard}>
              <View style={s.kpiInner}>
                <Text style={s.kpiLabel}>{k.label}</Text>
                <Text style={s.kpiValue}>{k.value}</Text>
              </View>
            </View>
          ))}
        </View>

        {/* Top ผู้แจ้ง / แผนก */}
        <View style={s.twoCol}>
          <View style={s.col}>
            <Text style={s.sectionTitle}>ผู้แจ้งบ่อยที่สุด</Text>
            <Bars items={data.topReporters} />
          </View>
          <View style={s.col}>
            <Text style={s.sectionTitle}>แผนกที่แจ้งมากสุด</Text>
            <Bars items={data.topDepartments} />
          </View>
        </View>

        {/* ตารางรายการ */}
        <Text style={s.sectionTitle}>รายการคำร้อง ({data.totalCount} รายการ)</Text>
        <View style={s.table}>
          <View style={s.tHead} fixed>
            {data.columns.map((c, i) => (
              <Text key={i} style={[s.th, { flex: COL_FLEX[i] ?? 1 }]}>{c}</Text>
            ))}
          </View>
          {data.rows.map((row, ri) => (
            <View key={ri} style={[s.tRow, ri % 2 === 1 ? { backgroundColor: ZEBRA } : {}]} wrap={false}>
              {row.map((cell, ci) => (
                <Text key={ci} style={[s.td, { flex: COL_FLEX[ci] ?? 1 }]}>{cell}</Text>
              ))}
            </View>
          ))}
        </View>

        {/* footer เลขหน้า */}
        <View style={s.footer} fixed>
          <Text style={s.footerText}>{data.title} · SEMed</Text>
          <Text style={s.footerText} render={({ pageNumber, totalPages }) => `หน้า ${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

/** สร้าง Blob ของ PDF — เรียกจากฝั่ง client (dynamic import) */
export async function generateReportPdf(data: ReportPdfData): Promise<Blob> {
  return await pdf(<ReportDoc data={data} />).toBlob();
}
