"use client";

import { Document, Page, Text, View, Image, StyleSheet, Font, pdf } from "@react-pdf/renderer";
import { triggerDownload, printPdfBlob, withTimeout } from "./csv";
import { MM_PT, pmLabelLayout, type PmLabelLayoutOpts } from "./pm-label-layout";

/**
 * PDF สติ๊กเกอร์ QR ประวัติ PM สำหรับ TSC TTP-244 Pro — ม้วนจริง 80×30mm แบ่ง 2 ดวง/แถว
 * หนึ่งหน้า = หนึ่งแถว (80×30mm) บรรจุ 2 ดวง → พิมพ์ 100%/Actual size ให้ตรงรอยปรุของม้วน
 * ไม่มีวันที่/ปีบนสติ๊กเกอร์ (ตั้งใจ — ดู design doc ข้อ 3 #1,#3) พิมพ์ครั้งเดียวตลอดชีพเครื่อง
 */

Font.register({
  family: "Sarabun",
  fonts: [
    { src: "/fonts/Sarabun-Regular.ttf", fontWeight: "normal" },
    { src: "/fonts/Sarabun-SemiBold.ttf", fontWeight: "bold" },
  ],
});
Font.registerHyphenationCallback((w) => [w]);

export type PmLabelItem = { assetId: string; deviceName?: string | null; qrDataUrl: string };
export type PmLabelPdfOpts = PmLabelLayoutOpts & { rowGapMm?: number };

/**
 * จัดชื่ออุปกรณ์ให้พอดี 2 บรรทัดเอง — react-pdf ไม่มี maxLines และไฟล์นี้ปิด hyphenation ไว้
 * (registerHyphenationCallback คืนคำเดิมทั้งก้อน) ชื่อไทยที่ไม่มีช่องว่างจึงไม่มีวันขึ้นบรรทัดใหม่เอง
 * ปล่อยไว้ = ข้อความยาวเป็นเส้นเดียวแล้วโดน overflow ตัดกลางตัวอักษร ไม่มี "…" ให้รู้ว่าโดนตัด
 *
 * นับความกว้างเป็น "หน่วยตัวอักษร" ไม่ใช่ .length เพราะสระบน/ล่างและวรรณยุกต์ไทยกว้าง 0
 * (นับตรง ๆ จะตัดชื่อไทยสั้นกว่าที่ควรเกือบครึ่ง) ค่าหน่วย/บรรทัดเทียบจากพื้นที่จริง 18mm ที่ 6.5pt
 *
 * คืนเป็น array แล้วให้ผู้เรียกเรนเดอร์บรรทัดละ <Text> — ห้ามต่อด้วย "\n" ก้อนเดียว
 * เพราะ react-pdf ยังตัดบรรทัดซ้ำตรงขีดกลาง (-) ได้เอง ชื่อแบบ AIO-ACCOUNTING-01 จะกลายเป็น 3-4 บรรทัด
 * แล้วบรรทัดท้ายโดน overflow ของ textCol กินหาย — แยก <Text> ทำให้แต่ละบรรทัดเป็นบล็อกของตัวเอง
 */
const THAI_ZERO_WIDTH = /[ัิ-ฺ็-๎]/; // สระบน/ล่าง + วรรณยุกต์ (ลอยทับตัวก่อนหน้า)
const THAI_BASE = /[฀-๿]/;
// ตั้งไว้ต่ำกว่าที่วัดได้จริงเล็กน้อยโดยตั้งใจ — ตัวพิมพ์ใหญ่ละตินกว้างกว่าค่าเฉลี่ยที่ประเมิน
// ยอมให้ชื่อยาวโดนตัดเร็วขึ้นนิดหน่อย ดีกว่าปล่อยให้ล้นแล้วโดน clip หายไปแบบไม่มีสัญญาณ
const LINE_UNITS = 11.5;
const MAX_LINES = 2;

// 1 หน่วย = ความกว้างพยัญชนะไทย 1 ตัว — ตัวพิมพ์ใหญ่ละตินใน Sarabun กว้างพอ ๆ กัน จึงนับเท่ากัน
// เหลือแค่เครื่องหมายวรรคตอน/ช่องว่างที่แคบจริงถึงนับครึ่ง · ห้ามประเมินต่ำกว่าความจริงเด็ดขาด
// เพราะถ้าบรรทัดที่เราจัดเองยังยาวเกิน react-pdf จะตัดซ้ำเองตรงขีดกลางเป็นบรรทัดที่ 3
// แล้วบรรทัดท้ายโดน overflow ของ textCol กินหายไปเงียบ ๆ (ข้อความหายโดยไม่มี "…" บอก)
const NARROW = /[\s.,:;!|'"()[\]{}/\\-]/;

function charUnits(ch: string) {
  if (THAI_ZERO_WIDTH.test(ch)) return 0;
  if (NARROW.test(ch)) return 0.4;
  return 1;
}

function fitDeviceName(name: string | null | undefined): string[] {
  const s = (name ?? "").trim();
  if (!s) return [];

  const lines: string[] = [];
  let line = "";
  let used = 0;
  let truncated = false;

  for (const ch of s) {
    const u = charUnits(ch);
    if (u > 0 && used + u > LINE_UNITS && line) {
      if (lines.length + 1 === MAX_LINES) { truncated = true; break; }
      lines.push(line);
      line = "";
      used = 0;
    }
    line += ch;
    used += u;
  }
  lines.push(line);

  if (truncated) {
    // ถอยตัวอักษรจนกว่า "…" จะมีที่ยืนจริง — ไม่งั้นจุดไข่ปลาเองนั่นแหละที่โดน overflow ตัดครึ่ง
    let last = lines[lines.length - 1];
    let width = [...last].reduce((sum, ch) => sum + charUnits(ch), 0);
    while (last.length > 1 && width + charUnits("…") > LINE_UNITS) {
      width -= charUnits(last[last.length - 1]);
      last = last.slice(0, -1);
    }
    lines[lines.length - 1] = `${last}…`;
  }
  return lines;
}

function PmLabelDoc({ items, opts }: { items: PmLabelItem[]; opts: PmLabelPdfOpts }) {
  const { w, h, m, qr, fontPt, gap, textAreaW } = pmLabelLayout(opts);
  const rowGap = (opts.rowGapMm ?? 0) * MM_PT;
  const pageW = w * 2 + rowGap; // 2 ดวง/แถว

  const st = StyleSheet.create({
    page: { flexDirection: "row", alignItems: "center" },
    label: {
      width: w, height: h, paddingTop: m, paddingBottom: m, paddingHorizontal: m,
      flexDirection: "row", alignItems: "center", fontFamily: "Sarabun",
    },
    qr: { width: qr, height: qr, marginRight: gap },
    // height ตายตัว = ชั้นกันสุดท้าย ถ้า fitDeviceName ตัดสั้นไม่พอ ข้อความส่วนเกินจะโดน clip ไม่ทะลุขอบม้วน
    textCol: { width: textAreaW, height: h - 2 * m, overflow: "hidden" },
    assetId: { fontSize: fontPt + 1.5, fontWeight: "bold" },
    deviceName: { fontSize: fontPt - 0.5, lineHeight: 1.2 },
    hint: { fontSize: fontPt - 1.5, color: "#6b7280", lineHeight: 1.2, marginTop: 2 },
  });

  // จับคู่ทีละ 2 ดวงต่อหน้า — ถ้าจำนวนคี่ ดวงสุดท้ายเว้นว่าง
  const rows: (PmLabelItem | null)[][] = [];
  for (let i = 0; i < items.length; i += 2) rows.push([items[i], items[i + 1] ?? null]);

  return (
    <Document title="PM QR labels">
      {rows.map((pair, ri) => (
        <Page key={ri} size={{ width: pageW, height: h }} style={st.page} wrap={false}>
          {pair.map((it, ci) => (
            <View key={ci} style={[st.label, ci === 1 ? { marginLeft: rowGap } : {}]}>
              {it ? (
                <>
                  {/* eslint-disable-next-line jsx-a11y/alt-text */}
                  <Image src={it.qrDataUrl} style={st.qr} />
                  <View style={st.textCol}>
                    <Text style={st.assetId}>{it.assetId}</Text>
                    {fitDeviceName(it.deviceName).map((line, li) => (
                      <Text key={li} style={[st.deviceName, li === 0 ? { marginTop: 1 } : {}]}>{line}</Text>
                    ))}
                    <Text style={st.hint}>สแกนดูประวัติ{"\n"}การตรวจเช็ค</Text>
                  </View>
                </>
              ) : null}
            </View>
          ))}
        </Page>
      ))}
    </Document>
  );
}

function pmLabelBlob(items: PmLabelItem[], opts: PmLabelPdfOpts): Promise<Blob> {
  return withTimeout(pdf(<PmLabelDoc items={items} opts={opts} />).toBlob(), 45000, "สร้างสติ๊กเกอร์ PDF");
}

export async function downloadPmLabelPdf(items: PmLabelItem[], opts: PmLabelPdfOpts, filename: string) {
  const blob = await pmLabelBlob(items, opts);
  triggerDownload(blob, filename.endsWith(".pdf") ? filename : `${filename}.pdf`);
}

/** สร้าง + สั่งพิมพ์สติ๊กเกอร์ (เอกสารเดียวกับตอนดาวน์โหลด — พิมพ์ลงม้วนได้ตรงขนาด) */
export async function printPmLabelPdf(items: PmLabelItem[], opts: PmLabelPdfOpts) {
  printPdfBlob(await pmLabelBlob(items, opts));
}
