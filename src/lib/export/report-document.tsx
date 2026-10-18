"use client";

import { Document, Page, Text, View, StyleSheet, pdf } from "@react-pdf/renderer";
import { triggerDownload, printPdfBlob, withTimeout } from "./csv";
import { registerPdfFonts, safeText, minUnbreakableWidthPt } from "./pdf-fonts";
import { REPORT_FONT_PT_DEFAULT } from "./report-font";
import { REPORT_COLOR, resolveReportPalette, resolveTonePalette, ORG, type ReportPalette, type Tone } from "./pdf-theme";
import { Letterhead, buildDocNo } from "./pdf-letterhead";
import { DonutChart, ColumnChart, RankedBars, Gauge, StackedBar, TimelineChart, Callouts, type Callout, type StackedRow, type TimelineRow } from "./pdf-charts";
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
  | { type: "stacked"; heading?: string; rows: StackedRow[]; seriesLabels: string[] }
  // ไทม์ไลน์แบบแท่งรายสัปดาห์ (แผนซ้อนผลจริง) ต่อโครงการ — ไม่ cap จำนวนแถว จึงเรนเดอร์เต็มความกว้าง
  // หน้าเสมอ (ดู chartCellFull ด้านล่าง) ต่างจากกราฟอื่นในชุดนี้ที่วางแบบกริด 2 คอลัมน์ (wayfinder #43)
  | { type: "timeline"; heading?: string; slotsPerYear: number; nowSlot?: number | null; rows: TimelineRow[] };

export type ReportSpec = {
  title: string;
  org?: string;
  generatedAt?: string;
  filterSummary?: string;
  /**
   * delta = ข้อความ "เทียบงวดก่อน" (สร้างด้วย compareDelta ใน lib/report-compare.ts) · deltaTone = ดีขึ้น/แย่ลง
   * ตามทิศที่ดีของตัวเลขนั้น (ค่าซ่อมเพิ่ม = bad) — ไม่ใส่ = สีจาง ไม่ตัดสิน
   */
  kpis?: { label: string; value: string; delta?: string; deltaTone?: "good" | "bad"; tone?: Tone }[];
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
  /** slug สั้น ๆ ของรายงาน (เช่น "pm", "repairs") ใช้สร้างเลขที่เอกสารรันอัตโนมัติที่หัวกระดาษ */
  docSlug?: string;
  /** ผู้ออกรายงาน — พิมพ์ท้ายเอกสารว่า "ผู้ออกรายงาน: ชื่อ · ตำแหน่ง" สำหรับรายงานที่ผู้บริหารดู */
  preparedBy?: { name: string; jobTitle?: string | null };
  /**
   * ช่องเซ็น ผู้จัดทำ / ผู้ตรวจสอบ / ผู้อนุมัติ ท้ายหน้าสรุป — ผู้ใช้เลือก 2569-10-18 ให้มีเฉพาะรายงานที่ยื่นผู้บริหาร 6 ตัว
   * (สรุปผู้บริหาร · ภาพรวม KPI · งบสรุปบอร์ด/ฉบับเต็ม · Compliance ISO · ตรวจลิขสิทธิ์ซอฟต์แวร์)
   * ช่องผู้จัดทำเติมชื่อ/ตำแหน่งจาก preparedBy และวันที่จาก signDate · อีก 2 ช่องเว้นให้เซ็นมือ
   */
  signoff?: boolean;
  /** วันที่ของช่องผู้จัดทำ (เช่น "18 ต.ค. 2569") — ไม่ใส่ = เว้นจุดให้เขียนเอง */
  signDate?: string;
  /** หัวข้อหน้าภาคผนวก — ไม่ใส่ = "ภาคผนวก — รายการทั้งหมด" */
  appendixHeading?: string;
};

/**
 * ขนาดตัวอักษร "เนื้อหาในตาราง" (td) เป็นจุดอ้างอิงของทั้งเอกสาร — ค่าที่ผู้ใช้เลือกในหน้า builder
 * คือขนาดนี้ตรง ๆ ไม่ใช่ตัวคูณลึกลับ (r = fontPt / BASE_FONT_PT แล้ว td = f(10.5) = fontPt พอดี)
 *
 * 2569-09-05 เปลี่ยนจาก 9 → 10.5: ของเดิมเลือก 13 แล้วได้ตัวหนังสือในตาราง 15.2pt ผู้ใช้จึงงงว่า
 * "ตั้ง 13 แต่ไม่ได้ 13" — และตัวเลขเดียวกันนี้ถูกใช้เป็น `font-size: {n}pt` ของการพิมพ์จากหน้าเว็บ
 * ด้วย (report-builder.tsx) ทำให้ปุ่มเดียวกันให้ขนาดคนละอย่างระหว่างพิมพ์หน้าเว็บกับโหลด PDF
 *
 * ตัวเลข f(x) ของสไตล์อื่นไม่ต้องแก้เลย เพราะรายงานที่ไม่ส่ง fontPt มา (ทุกใบยกเว้น builder) ยังได้
 * r = 1 เท่าเดิมเป๊ะ — เปลี่ยนแค่ "ความหมาย" ของค่าที่ส่งเข้ามา ไม่ได้เปลี่ยนหน้าตาของรายงานเดิม
 */
const BASE_FONT_PT = REPORT_FONT_PT_DEFAULT;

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
    rule: { height: 2, backgroundColor: CY, marginTop: 6, marginBottom: 8, borderRadius: 1 },
    filterBox: { backgroundColor: ZEBRA, borderRadius: 8, borderWidth: 1, borderColor: LINE, padding: 8, marginBottom: 12 },
    filterText: { fontSize: f(8), color: MUTED, lineHeight: 1.5 },
    sectionTitle: { fontSize: f(11), fontWeight: "bold", color: INK, marginBottom: 6 },
    kpiGrid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -3, marginBottom: 14 },
    // เดิม height: "100%" — parent (View กว้าง 100/kpiCols%) ไม่มีความสูงตายตัวให้อ้างอิง
    // Yoga เลยยืดกล่องเต็มพื้นที่ที่เหลือของหน้าแทนที่จะสูงพอดีเนื้อหา (เห็นชัดในหน้า 1 ของทุกรายงาน
    // ที่มี KPI การ์ด — ค่าตัวเลขอยู่บนสุดแล้วว่างโล่งไปเกือบครึ่งหน้า) ตัดออกให้สูงตามเนื้อหาจริง
    // borderTopWidth 3 = "แถบสีบนการ์ด" ตามดีไซน์ใหม่ — สีจริงกำหนดต่อการ์ดที่จุดเรียก (ตาม tone/accent)
    kpiInner: { borderWidth: 1, borderColor: LINE, borderTopWidth: 3, borderTopColor: LINE, borderRadius: 8, padding: 9, backgroundColor: "#ffffff" },
    kpiLabel: { fontSize: f(8), color: MUTED, lineHeight: 1.35 },
    kpiValue: { fontSize: f(16), fontWeight: "bold", color: CY, marginTop: 3 },
    kpiDelta: { fontSize: f(7.5), marginTop: 2, lineHeight: 1.35 },
    twoCol: { flexDirection: "row", marginHorizontal: -6, marginBottom: 14 },
    col: { flex: 1, paddingHorizontal: 6 },
    // barName/barVal เป็นชิ้นส่วนกราฟ (เหมือน RankedBars ใน pdf-charts.tsx) ไม่ใช่ตารางรายละเอียดหลัก —
    // จงใจไม่ขยับเป็น 14pt ตาม td (จะทำให้กราฟสองคอลัมน์ในหน้าสรุปแน่นเกินไป) แค่เพิ่ม lineHeight
    barRow: { flexDirection: "row", alignItems: "center", marginBottom: 4 },
    barName: { width: "45%", fontSize: f(8), lineHeight: 1.35, color: INK, paddingRight: 4 },
    barTrack: { flex: 1, height: 8, backgroundColor: "#eef2f7", borderRadius: 4, overflow: "hidden" },
    barFill: { height: 8, backgroundColor: CY, borderRadius: 4 },
    // กว้าง 22pt เดิมพอสำหรับเลข 2-3 หลักเท่านั้น ค่าหลักแสน (เช่นยอดเงินรวม) ล้นแล้วถูกตัดบรรทัด
    // ซึ่งเมื่อก่อนทำให้ react-pdf แทรกยัติภังค์ต่อท้ายเลข ("318400-") — ผูกความกว้างเข้ากับขนาดฟอนต์
    barVal: { width: f(34), flexShrink: 0, fontSize: f(8), lineHeight: 1.35, color: MUTED, textAlign: "right" },
    emptyText: { fontSize: f(8), lineHeight: 1.4, color: MUTED },
    chartGrid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -6 },
    chartCell: { width: "50%", paddingHorizontal: 6, marginBottom: 10 },
    // ใช้เฉพาะ block ประเภท "timeline" — แถบไทม์ไลน์ต้องการความกว้างเต็มหน้าให้พอมีที่วาง 12 เดือน
    // + ชื่อโครงการ ไม่ใช่ครึ่งหน้าเหมือนกราฟอื่น (ดู ChartBlockView ที่เลือก cell ตาม block.type)
    chartCellFull: { width: "100%", paddingHorizontal: 6, marginBottom: 10 },
    // เดิม overflow:"hidden" ตัดข้อความที่ล้นทิ้งเงียบ ๆ (สาเหตุ "ข้อมูลขาด" อีกจุดหนึ่ง นอกจาก
    // hyphenation) — ตอนนี้ hyphenation ตัดคำไทยได้แล้ว เซลล์ยาวจะดันแถวสูงขึ้นแทนโดนตัดทิ้ง
    // ไม่ใส่ overflow:"hidden" ที่นี่โดยตั้งใจ — เคยมีบั๊กจริงที่ overflow:hidden ตัดข้อความเซลล์ที่ล้นทิ้ง
    // เงียบ ๆ (ดูคอมเมนต์ที่ td ด้านล่าง) borderRadius จึงไม่ clip แถบหัวตารางให้โค้งตามกรอบนอกเป๊ะ
    // (หัวตารางเป็นเหลี่ยมเล็กน้อยที่มุม) แลกกับความปลอดภัยของข้อมูลที่เคยพังมาแล้ว
    table: { borderWidth: 1, borderColor: LINE, borderRadius: 8 },
    tHead: { flexDirection: "row", backgroundColor: CY },
    // เส้นคั่นคอลัมน์ (rgba ขาวจาง บนพื้นสี CY ของหัวตาราง) — จำเป็นมากขึ้นเรื่อย ๆ ตามจำนวนคอลัมน์
    // ยิ่งคอลัมน์แคบ+ข้อความยาวยิ่งตัดบรรทัดเป็นหลายบรรทัด ถ้าไม่มีเส้นแบ่ง เซลล์ข้างกันจะดูเป็นก้อน
    // เดียวกันอ่านไม่ออกว่าคำไหนเป็นของคอลัมน์ไหน (เจอจริงกับ Report Builder ที่เลือกได้เกิน 20 คอลัมน์)
    // 2569-08-21: เนื้อหารายละเอียด (แถวตาราง) เคยขยับเป็น 14pt ตามที่ผู้ใช้แจ้งว่าเป็นขนาดปกติที่ใช้อ่าน
    // ตอนพิมพ์ออกมา (เดิม 8pt) แต่ 14pt ใหญ่เกินไปสำหรับตารางหลายคอลัมน์แนวตั้ง (A4 portrait เหลือพื้นที่
    // ใช้งานจริงแค่ ~535pt หาร 6-7 คอลัมน์เหลือคอลัมน์ละ ~76pt — ทุกเซลล์ตัดบรรทัด 2-3 บรรทัด แถวสูงเกิน
    // จริง) 2569-08-28: ลดลงเหลือ 10.5pt ให้พอดีกับความกว้างคอลัมน์จริง หัวตาราง (th) ปรับสัดส่วนตามให้
    // ยังเด่นกว่าเนื้อหาแถว (เดิม th 11pt < td 14pt กลับด้านกัน ดูแปลก)
    // 2569-09-05: ครั้งนั้นแก้ไม่สำเร็จจริง — ยังเหลือ th 9.5 < td 10.5 กลับด้านอยู่เหมือนเดิม (วัดจาก
    // PDF จริงได้หัวตาราง 13.7pt แต่แถวข้อมูล 15.2pt) ตั้งให้เท่ากับ td แล้ว ความเด่นของหัวตารางมาจาก
    // ตัวหนา + พื้นสีทึบ + ตัวอักษรขาวอยู่แล้ว ไม่ต้องพึ่งขนาดที่ใหญ่กว่า (และถ้าใหญ่กว่าแถวข้อมูล
    // หัวตารางจะสูงขึ้นโดยไม่จำเป็นเมื่อคอลัมน์เยอะจนชื่อคอลัมน์ตัดบรรทัด)
    th: { color: "#ffffff", fontSize: f(10.5), fontWeight: "bold", lineHeight: 1.3, paddingVertical: 6, paddingHorizontal: 5, borderRightWidth: 0.5, borderRightColor: "rgba(255,255,255,0.35)" },
    tRow: { flexDirection: "row", borderTopWidth: 1, borderTopColor: LINE },
    // paddingVertical 3.5→6 + lineHeight 1.45 คือส่วนที่ตอบเรื่อง "ระยะห่างระหว่างบรรทัดในตารางแน่นเกิน
    // อ่านยาก" — ไทยมีสระบน/ล่าง เดิมไม่ตั้ง lineHeight เลยใช้ default ของ react-pdf ที่แน่นไป
    td: { fontSize: f(10.5), lineHeight: 1.45, paddingVertical: 6, paddingHorizontal: 5, color: INK, borderRightWidth: 0.5, borderRightColor: LINE },
    footer: { position: "absolute", bottom: 16, left: 30, right: 30, flexDirection: "row", justifyContent: "space-between" },
    // ⚠️ ห้ามใส่ lineHeight ในข้อความของส่วนที่ `fixed` (ท้ายกระดาษ/หัวซ้ำทุกหน้า) — react-pdf แปลง lineHeight
    // ตัวเลขเป็น lineHeight × fontSize แล้วประมวลส่วน fixed ซ้ำจากค่าที่แปลงแล้วทุกหน้า → คูณทบจนเป็นพันล้าน
    // PDF ที่ยาวเกิน ~10 หน้าพังทั้งไฟล์ "unsupported number" (บั๊กจริง 2569-09-29: /health, /reports/lifecycle)
    footerText: { fontSize: f(7.5), color: MUTED },
    // ช่องเซ็นท้ายหน้าสรุป — marginTop:auto ดันลงล่างสุดของหน้า (เหนือ footer) ถ้าเนื้อหาสั้น
    signRow: { flexDirection: "row", marginTop: "auto", paddingTop: 14, borderTopWidth: 1, borderTopColor: LINE, borderTopStyle: "dashed", marginHorizontal: -6 },
    signCell: { flex: 1, paddingHorizontal: 6, alignItems: "center" },
    signRole: { fontSize: f(8.5), color: MUTED },
    signLine: { width: "88%", height: 30, borderBottomWidth: 1, borderBottomColor: INK, marginBottom: 4 },
    signName: { fontSize: f(9), fontWeight: "bold", color: INK, textAlign: "center" },
    signMeta: { fontSize: f(8), color: MUTED, textAlign: "center", marginTop: 1 },
    // ข้อความฝั่งซ้าย (ชื่อรายงาน · องค์กร · ผู้ออกรายงาน) ยาวได้ไม่จำกัดเพราะ preparedBy เป็นชื่อ-
    // ตำแหน่งคนจริง — เดิมไม่มี flex/minWidth กำกับ ถ้าข้อความยาวพอ จะไปทับเลขหน้าฝั่งขวา (บั๊กแบบ-
    // เดียวกับหัวกระดาษ ดู pdf-letterhead.tsx) ให้ฝั่งซ้ายหดตามพื้นที่ที่เหลือแทน
    footerLeft: { flex: 1, minWidth: 0, paddingRight: f(10) },
    // ต้องกว้างคงที่ — ข้อความ "หน้า x / y" มาจาก render prop ซึ่งยังว่างตอนจัดหน้ารอบแรก ถ้าปล่อยให้กว้างตาม
    // เนื้อหา ฝั่งซ้ายจะคิดว่าได้ทั้งแถว ไม่ตัดบรรทัด แล้วไปทับเลขหน้า (เจอจริง 2569-09-29 เมื่อชื่อผู้ออกรายงานยาว)
    footerRight: { flexShrink: 0, width: f(58), textAlign: "right" },
  });
}

// สไตล์เดิม (fontPt/palette เริ่มต้น) — ใช้เมื่อ spec ไม่ส่ง fontPt และไม่ส่ง inkSaver (ทางลัดเดิม ไม่คำนวณซ้ำ)
const s = buildStyles();
type Styles = ReturnType<typeof buildStyles>;

/** จำนวนคอลัมน์ของ KPI grid — เลือกให้หารลงตัวพอดี (2/3/4) แทนตายตัว 3 คอลัมน์แบบเดิม
 *  ซึ่งทำให้แถวสุดท้ายไม่เต็มแถวเวลามี 2 หรือ 4 KPI */
function kpiColumns(n: number): number {
  if (n <= 1) return 1;
  if (n === 2) return 2;
  if (n % 4 === 0) return 4;
  if (n % 3 === 0) return 3;
  if (n === 5) return 3; // 3 + 2 อ่านง่ายกว่า 4 + 1 ที่เหลือใบเดียวโดดเดี่ยว
  return 4;
}

function Bars({ items, styles }: { items: { name: string; count: number }[]; styles: Styles }) {
  const max = Math.max(1, ...items.map((i) => i.count));
  if (items.length === 0) return <Text style={styles.emptyText}>ไม่มีข้อมูล</Text>;
  return (
    <>
      {items.map((it, i) => (
        <View key={i} style={styles.barRow} wrap={false}>
          <Text style={styles.barName}>{safeText(it.name)}</Text>
          <View style={styles.barTrack}><View style={[styles.barFill, { width: `${(it.count / max) * 100}%` }]} /></View>
          <Text style={styles.barVal}>{safeText(it.count.toLocaleString("th-TH"))}</Text>
        </View>
      ))}
    </>
  );
}

/** ห้ามคอลัมน์กว้างเกินนี้เพราะคำเดียว (URL ยาวมาก ๆ) — ยอมให้ล้นดีกว่าบีบคอลัมน์อื่นจนอ่านไม่ได้ */
const MAX_COL_MIN_WIDTH = 220;
/** ขนาดกระดาษ (pt, แนวตั้ง) และ padding ซ้าย/ขวาของหน้า — ต้องตรงกับ st.page */
const PAGE_PT = { A4: [595.28, 841.89], A5: [419.53, 595.28] } as const;
const PAGE_PAD_X = 30;

/**
 * ความกว้างขั้นต่ำของแต่ละคอลัมน์ = ชิ้นข้อความที่ตัดบรรทัดไม่ได้ที่ยาวที่สุดในคอลัมน์ (หัว+ทุกแถว) + padding
 * เดิมคอลัมน์กว้างตาม colFlex ล้วน ๆ ถ้าคำที่ตัดไม่ได้ ("Subscription", อีเมล, เลขครุภัณฑ์ 8 หลัก) ยาวกว่า
 * ช่อง ข้อความจะล้นไปทับคอลัมน์ข้างๆ (บั๊กจริง 2569-09-29 หลายรายงาน) — ใส่เป็น minWidth คู่กับ flex
 * คอลัมน์อื่นหดแบ่งพื้นที่ที่เหลือตามสัดส่วนเดิม
 */
function columnMinWidths(block: TableBlock, styles: Styles, contentWidth: number): number[] {
  const tdSize = Number(styles.td.fontSize);
  const thSize = Number(styles.th.fontSize);
  const pad = Number(styles.td.paddingHorizontal) * 2 + 3;
  const mins = block.columns.map((c, ci) => {
    let w = minUnbreakableWidthPt(c, thSize, true);
    for (const row of block.rows) w = Math.max(w, minUnbreakableWidthPt(row[ci] ?? "", tdSize));
    return Math.min(MAX_COL_MIN_WIDTH, Math.ceil(w + pad));
  });
  // รวมกันเกินความกว้างหน้า (คอลัมน์เยอะ) → ย่อทุกช่องตามสัดส่วน ดีกว่าให้ตารางทั้งแผ่นล้นขอบขวากระดาษ
  const total = mins.reduce((a, b) => a + b, 0);
  return total > contentWidth ? mins.map((m) => Math.floor((m * contentWidth) / total)) : mins;
}

function TableBlockView({ block, flexFallback, styles, palette, contentWidth }: {
  block: TableBlock; flexFallback?: number[]; styles: Styles; palette: ReportPalette; contentWidth: number;
}) {
  const flex = block.colFlex ?? flexFallback ?? block.columns.map(() => 1);
  const minW = columnMinWidths(block, styles, contentWidth);
  const col = (i: number) => ({ flex: flex[i] ?? 1, minWidth: minW[i] });
  const last = block.columns.length - 1;
  const head = (
    <View style={styles.tHead} fixed={block.rows.length > 0}>
      {block.columns.map((c, i) => (
        <Text key={i} style={[styles.th, col(i), i === last ? { borderRightWidth: 0 } : {}]}>{safeText(c)}</Text>
      ))}
    </View>
  );
  // ตารางว่าง: เดิมวาดแค่แถบหัวตาราง (อ่านไม่ออกว่าว่างหรือพิมพ์ไม่ครบ) และถ้าแถบนั้นตกท้ายหน้าพอดีจะโดน
  // ผ่ากลาง หัวตาราง `fixed` เลยไปโผล่ซ้ำเป็นหน้าเกินที่มีแต่หัวตาราง (เจอจริงใน PDF KPI เดือนที่ยังไม่ถึงงวด)
  // → ใส่แถว "ไม่มีรายการ" และห้ามแยกทั้งบล็อกข้ามหน้า
  if (block.rows.length === 0) {
    return (
      <View wrap={false}>
        <Text style={styles.sectionTitle}>{safeText(block.heading ?? "รายการ")}</Text>
        <View style={styles.table}>
          {head}
          <View style={styles.tRow}>
            <Text style={[styles.td, { flex: 1, color: palette.muted, borderRightWidth: 0 }]}>{safeText("ไม่มีรายการ")}</Text>
          </View>
        </View>
      </View>
    );
  }
  return (
    <View>
      {/* หัวข้อ + หัวตาราง + แถวแรกต้องอยู่หน้าเดียวกัน ไม่งั้นหัวข้อค้างท้ายหน้าโดดๆ */}
      <Text style={styles.sectionTitle} minPresenceAhead={80}>{safeText(block.heading ?? "รายการ")}</Text>
      <View style={styles.table}>
        {head}
        {block.rows.map((row, ri) => (
          <View key={ri} style={[styles.tRow, ri % 2 === 1 ? { backgroundColor: palette.zebra } : {}]} wrap={false}>
            {row.map((cell, ci) => (
              <Text key={ci} style={[styles.td, col(ci), ci === row.length - 1 ? { borderRightWidth: 0 } : {}]}>{safeText(cell)}</Text>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

function ChartBlockView({ block, palette, inkSaver, scale }: { block: ChartBlock; palette: ReportPalette; inkSaver?: boolean; scale: number }) {
  switch (block.type) {
    case "donut":
      return <DonutChart heading={block.heading} items={block.items} palette={palette} topN={block.topN} inkSaver={inkSaver} scale={scale} />;
    case "column":
      return <ColumnChart heading={block.heading} items={block.items} palette={palette} scale={scale} />;
    case "ranked":
      return <RankedBars heading={block.heading} items={block.items} palette={palette} topN={block.topN} scale={scale} />;
    case "gauge":
      return <Gauge heading={block.heading} value={block.value} max={block.max} unit={block.unit} palette={palette} inkSaver={inkSaver} scale={scale} />;
    case "stacked":
      return <StackedBar heading={block.heading} rows={block.rows} seriesLabels={block.seriesLabels} inkSaver={inkSaver} scale={scale} />;
    case "timeline":
      return <TimelineChart heading={block.heading} rows={block.rows} slotsPerYear={block.slotsPerYear} nowSlot={block.nowSlot} palette={palette} scale={scale} />;
  }
}

export function ReportDocument({ spec }: { spec: ReportSpec }) {
  const palette = resolveReportPalette(spec.inkSaver);
  const fontPt = spec.page?.fontPt ?? BASE_FONT_PT;
  const scale = fontPt / BASE_FONT_PT;
  // ไม่ใส่ spec.page.fontPt และไม่ใส่ spec.inkSaver = ใช้ `s` เดิมตัวเดียวกันทุกครั้ง (ทางลัดเดิม)
  const st = spec.page?.fontPt || spec.inkSaver ? buildStyles(fontPt, palette) : s;
  const f = (px: number) => Math.round(px * scale * 10) / 10;
  const pageSize = spec.page?.size ?? "A4";
  const orientation = spec.page?.orientation ?? "portrait";
  // ความกว้างพื้นที่เนื้อหาจริง (pt) ของหน้าเนื้อหาและหน้าภาคผนวก — ให้ตารางรู้ว่ากันความกว้างขั้นต่ำได้แค่ไหน
  const contentWidthOf = (o: "portrait" | "landscape") => {
    const [w, h] = PAGE_PT[pageSize];
    return (o === "landscape" ? h : w) - PAGE_PAD_X * 2 - 2;
  };
  const bodyWidth = contentWidthOf(orientation);
  const appendixWidth = contentWidthOf(spec.appendixOrientation ?? orientation);
  const hasTables = !!(spec.table || (spec.tables && spec.tables.length));
  const useAppendix = !!spec.appendix && hasTables;
  const tones = resolveTonePalette(spec.inkSaver);
  const docNo = spec.docSlug ? buildDocNo(spec.docSlug) : undefined;
  const preparedByText = spec.preparedBy
    ? ` · ผู้ออกรายงาน: ${spec.preparedBy.name}${spec.preparedBy.jobTitle ? ` (${spec.preparedBy.jobTitle})` : ""}`
    : "";

  const letterhead = (
    <Letterhead
      title={spec.title} org={spec.org ?? ORG} docNo={docNo} generatedAt={spec.generatedAt}
      showLogo={spec.logo} f={f} ink={palette.ink} muted={palette.muted} accent={palette.accent}
    />
  );

  const footer = (
    <View style={st.footer} fixed>
      <Text style={[st.footerText, st.footerLeft]}>{safeText(`${spec.title} · ${spec.org ?? ORG}${preparedByText}`)}</Text>
      <Text style={[st.footerText, st.footerRight]} render={({ pageNumber, totalPages }) => safeText(`หน้า ${pageNumber} / ${totalPages}`)} />
    </View>
  );

  const kpiCols = spec.kpis ? kpiColumns(spec.kpis.length) : 3;

  return (
    <Document title={spec.title} author={spec.org ?? ORG}>
      <Page size={pageSize} orientation={orientation} style={st.page}>
        <View style={st.band} fixed />

        {letterhead}
        <View style={st.rule} />
        {spec.filterSummary ? (
          <View style={st.filterBox}><Text style={st.filterText}>{safeText(spec.filterSummary)}</Text></View>
        ) : null}

        {spec.kpis && spec.kpis.length > 0 ? (
          <>
            <Text style={st.sectionTitle}>สรุปภาพรวม</Text>
            <View style={st.kpiGrid}>
              {spec.kpis.map((k, i) => (
                <View key={i} style={{ width: `${100 / kpiCols}%`, paddingHorizontal: 3, marginBottom: 6 }}>
                  <View style={[st.kpiInner, { borderTopColor: k.tone ? tones[k.tone].fg : palette.line }]}>
                    <Text style={st.kpiLabel}>{safeText(k.label)}</Text>
                    <Text style={[st.kpiValue, k.tone ? { color: tones[k.tone].fg } : {}]}>{safeText(k.value)}</Text>
                    {k.delta ? <Text style={[st.kpiDelta, { color: k.deltaTone === "good" ? tones.ok.fg : k.deltaTone === "bad" ? tones.critical.fg : k.tone ? tones[k.tone].fg : palette.muted }]}>{safeText(k.delta)}</Text> : null}
                  </View>
                </View>
              ))}
            </View>
          </>
        ) : null}

        {spec.callouts && spec.callouts.length > 0 ? <Callouts items={spec.callouts} palette={palette} inkSaver={spec.inkSaver} scale={scale} /> : null}

        {spec.charts && spec.charts.length > 0 ? (
          <View style={st.chartGrid}>
            {spec.charts.map((c, i) => (
              <View key={i} style={c.type === "timeline" ? st.chartCellFull : st.chartCell}>
                <ChartBlockView block={c} palette={palette} inkSaver={spec.inkSaver} scale={scale} />
              </View>
            ))}
          </View>
        ) : null}

        {spec.barGroups && spec.barGroups.length > 0 ? (
          <View style={st.twoCol}>
            {spec.barGroups.map((g, i) => (
              <View key={i} style={st.col}>
                <Text style={st.sectionTitle}>{safeText(g.heading)}</Text>
                <Bars items={g.items} styles={st} />
              </View>
            ))}
          </View>
        ) : null}

        {/* ช่องเซ็นอยู่ท้าย "หน้าสรุป" เสมอ — มีภาคผนวกก็วางก่อนขึ้นหน้าภาคผนวก (ผู้บริหารเซ็นรับรองบทสรุป ไม่ใช่ตารางดิบ) */}
        {useAppendix && spec.signoff ? <SignOff spec={spec} st={st} /> : null}

        {!useAppendix && spec.table ? <TableBlockView block={spec.table} styles={st} palette={palette} contentWidth={bodyWidth} /> : null}
        {!useAppendix && spec.tables?.map((t, i) => (
          <View key={i} style={{ marginTop: i === 0 && !spec.table ? 0 : 12 }}>
            <TableBlockView block={t} styles={st} palette={palette} contentWidth={bodyWidth} />
          </View>
        ))}
        {!useAppendix && spec.signoff ? <SignOff spec={spec} st={st} /> : null}

        {footer}
      </Page>

      {useAppendix ? (
        <Page size={pageSize} orientation={spec.appendixOrientation ?? orientation} style={st.page}>
          <View style={st.band} fixed />
          {letterhead}
          <View style={st.rule} />
          <Text style={st.sectionTitle}>{safeText(spec.appendixHeading ?? "ภาคผนวก — รายการทั้งหมด")}</Text>
          {spec.table ? <TableBlockView block={spec.table} styles={st} palette={palette} contentWidth={appendixWidth} /> : null}
          {spec.tables?.map((t, i) => (
            <View key={i} style={{ marginTop: i === 0 && !spec.table ? 0 : 12 }}>
              <TableBlockView block={t} styles={st} palette={palette} contentWidth={appendixWidth} />
            </View>
          ))}
          {footer}
        </Page>
      ) : null}
    </Document>
  );
}

/** ช่องเซ็น 3 ช่อง — wrap={false} ไม่ให้ช่องเซ็นถูกตัดข้ามหน้า */
function SignOff({ spec, st }: { spec: ReportSpec; st: ReturnType<typeof buildStyles> }) {
  const dots = "(.................................)";
  const cells: { role: string; name: string; meta: string; date: string }[] = [
    { role: "ผู้จัดทำ", name: spec.preparedBy ? `(${spec.preparedBy.name})` : dots, meta: spec.preparedBy?.jobTitle || "ตำแหน่ง ......................", date: spec.signDate ? `วันที่ ${spec.signDate}` : "วันที่ ....../....../......" },
    { role: "ผู้ตรวจสอบ", name: dots, meta: "ตำแหน่ง ......................", date: "วันที่ ....../....../......" },
    { role: "ผู้อนุมัติ", name: dots, meta: "ตำแหน่ง ......................", date: "วันที่ ....../....../......" },
  ];
  return (
    <View style={st.signRow} wrap={false}>
      {cells.map((c) => (
        <View key={c.role} style={st.signCell}>
          <Text style={st.signRole}>{safeText(c.role)}</Text>
          <View style={st.signLine} />
          <Text style={st.signName}>{safeText(c.name)}</Text>
          <Text style={st.signMeta}>{safeText(c.meta)}</Text>
          <Text style={st.signMeta}>{safeText(c.date)}</Text>
        </View>
      ))}
    </View>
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
