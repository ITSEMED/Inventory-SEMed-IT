"use client";

import { Document, Page, Text, View, Image, StyleSheet, pdf } from "@react-pdf/renderer";
import { triggerDownload, printPdfBlob, withTimeout } from "./csv";
import { fitDeviceName, MM_PT, pmLabelLayout, type PmLabelLayoutOpts } from "./pm-label-layout";
import { registerPdfFonts } from "./pdf-fonts";

/**
 * PDF สติ๊กเกอร์ QR ประวัติ PM สำหรับ TSC TTP-244 Pro — ม้วนจริง 80×30mm แบ่ง 2 ดวง/แถว
 * หนึ่งหน้า = หนึ่งแถว (80×30mm) บรรจุ 2 ดวง → พิมพ์ 100%/Actual size ให้ตรงรอยปรุของม้วน
 * ไม่มีวันที่/ปีบนสติ๊กเกอร์ (ตั้งใจ — ดู design doc ข้อ 3 #1,#3) พิมพ์ครั้งเดียวตลอดชีพเครื่อง
 */

registerPdfFonts();

export type PmLabelItem = { assetId: string; deviceName?: string | null; qrDataUrl: string };
export type PmLabelPdfOpts = PmLabelLayoutOpts & { rowGapMm?: number };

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
