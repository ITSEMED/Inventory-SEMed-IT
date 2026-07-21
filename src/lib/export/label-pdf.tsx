"use client";

import { Document, Page, Text, View, Image, StyleSheet, Font, pdf } from "@react-pdf/renderer";
import { triggerDownload, printPdfBlob, withTimeout } from "./csv";

/**
 * PDF ป้ายสติกเกอร์ Brother — ขนาดเทปเป๊ะ (ค่าเริ่มต้น 40×18mm ขอบ 2mm แนวนอน)
 * หนึ่งป้าย = หนึ่งหน้า → พิมพ์ที่ 100%/Actual size ลงเทป Brother ได้ตรงขนาด (ไม่พึ่ง print CSS ที่สเกลเพี้ยน)
 * เลย์เอาต์: โลโก้ (ซ้าย) + ข้อความหลายบรรทัด (ขวา) + บาร์โค้ด Code39 (ล่างเต็มความกว้าง)
 */

Font.register({
  family: "Sarabun",
  fonts: [
    { src: "/fonts/Sarabun-Regular.ttf", fontWeight: "normal" },
    { src: "/fonts/Sarabun-SemiBold.ttf", fontWeight: "bold" },
  ],
});
Font.registerHyphenationCallback((w) => [w]);

const MM = 2.834645; // 1mm = 2.834645pt

export type LabelLine = { label: string; value: string };
export type LabelItem = { lines: LabelLine[]; barcodeDataUrl?: string };
export type LabelPdfOpts = {
  logoDataUrl?: string;
  widthMm?: number;
  heightMm?: number;
  marginMm?: number;
  fontPt?: number;
  logoMm?: number;
  barcodeMm?: number;
};

function LabelDoc({ items, opts }: { items: LabelItem[]; opts: LabelPdfOpts }) {
  const w = (opts.widthMm ?? 40) * MM;
  const h = (opts.heightMm ?? 18) * MM;
  const m = (opts.marginMm ?? 2) * MM;
  const fontPt = opts.fontPt ?? 6.5;
  const logo = (opts.logoMm ?? 10) * MM;
  const barcodeH = (opts.barcodeMm ?? 4.5) * MM;

  const st = StyleSheet.create({
    page: { paddingTop: m, paddingBottom: m, paddingHorizontal: m, fontFamily: "Sarabun", flexDirection: "column" },
    top: { flexDirection: "row", alignItems: "center", flex: 1 },
    logo: { width: logo, height: logo, objectFit: "contain", marginRight: 1.5 * MM },
    logoText: { width: logo, alignItems: "center", justifyContent: "center", marginRight: 1.5 * MM },
    fields: { flex: 1 },
    line: { fontSize: fontPt, marginBottom: 0.3, lineHeight: 1.15 },
    lbl: { fontWeight: "bold" },
    barcode: { width: "100%", height: barcodeH, objectFit: "contain", marginTop: 0.6 * MM },
  });

  return (
    <Document title="Brother labels">
      {items.map((it, i) => (
        <Page key={i} size={{ width: w, height: h }} style={st.page}>
          <View style={st.top}>
            {opts.logoDataUrl ? (
              // eslint-disable-next-line jsx-a11y/alt-text
              <Image src={opts.logoDataUrl} style={st.logo} />
            ) : (
              <View style={st.logoText}>
                <Text style={{ fontSize: logo * 0.28, fontWeight: "bold", color: "#15803d" }}>SEMed</Text>
              </View>
            )}
            <View style={st.fields}>
              {it.lines.map((ln, li) => (
                <Text key={li} style={st.line}>
                  <Text style={st.lbl}>{ln.label} : </Text>
                  {ln.value}
                </Text>
              ))}
            </View>
          </View>
          {/* eslint-disable-next-line jsx-a11y/alt-text */}
          {it.barcodeDataUrl ? <Image src={it.barcodeDataUrl} style={st.barcode} /> : null}
        </Page>
      ))}
    </Document>
  );
}

function labelBlob(items: LabelItem[], opts: LabelPdfOpts): Promise<Blob> {
  return withTimeout(pdf(<LabelDoc items={items} opts={opts} />).toBlob(), 45000, "สร้างป้าย PDF");
}

export async function downloadLabelPdf(items: LabelItem[], opts: LabelPdfOpts, filename: string) {
  const blob = await labelBlob(items, opts);
  triggerDownload(blob, filename.endsWith(".pdf") ? filename : `${filename}.pdf`);
}

/** สร้าง + สั่งพิมพ์ป้าย (เอกสารเดียวกับตอนดาวน์โหลด — พิมพ์ลงเทปได้ตรงขนาด) */
export async function printLabelPdf(items: LabelItem[], opts: LabelPdfOpts) {
  printPdfBlob(await labelBlob(items, opts));
}
