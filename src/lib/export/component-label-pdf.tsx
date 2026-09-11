"use client";

import { Document, Page, Text, View, Image, StyleSheet, pdf } from "@react-pdf/renderer";
import { triggerDownload, printPdfBlob, withTimeout } from "./csv";
import { componentLabelLayout, type ComponentLabelLayoutOpts } from "./component-label-layout";
import { registerPdfFonts } from "./pdf-fonts";

/**
 * PDF ป้ายชิ้นส่วนที่ส่งซ่อม/เคลม สำหรับ TSC TTP-244 Pro — ม้วน 80×30mm แบบฉีก (ระยะห่าง 3mm)
 * หนึ่งดวง = หนึ่งหน้าเต็มม้วน (ไม่แบ่ง 2 ดวง/แถวเหมือนสติกเกอร์ QR ประวัติ PM — ดูเหตุผลใน
 * component-label-layout.ts) → พิมพ์ 100%/Actual size ให้ตรงรอยฉีกของม้วน
 *
 * ใช้แปะติดชิ้นส่วนจริงที่ถอดออกไปซ่อม/เคลม กันสับสนว่าชิ้นไหนมาจากเครื่องไหน/ใบซ่อมไหน — สแกน QR
 * แล้วเปิดหน้าใบซ่อม /repairs/[ticketNo] ตรง (ต้องล็อกอินเป็นเจ้าหน้าที่ IT ก่อนถึงจะเห็น — ตั้งใจ
 * ไม่ทำหน้าสาธารณะแยกเหมือน PM/track เพราะมีแค่เจ้าหน้าที่ IT เท่านั้นที่สแกน)
 */

registerPdfFonts();

export type ComponentLabelItem = {
  ticketNo: string;
  assetIdStr: string;
  componentTypeLabel: string;
  sentDateLabel: string;
  qrDataUrl: string;
};
export type ComponentLabelPdfOpts = ComponentLabelLayoutOpts;

function ComponentLabelDoc({ items, opts }: { items: ComponentLabelItem[]; opts: ComponentLabelPdfOpts }) {
  const { w, h, m, qr, fontPt, gap, textAreaW } = componentLabelLayout(opts);

  const st = StyleSheet.create({
    page: {
      width: w, height: h, paddingTop: m, paddingBottom: m, paddingHorizontal: m,
      flexDirection: "row", alignItems: "center", fontFamily: "Sarabun",
    },
    qr: { width: qr, height: qr, marginRight: gap },
    // height ตายตัว + overflow hidden — ชั้นกันสุดท้ายถ้าข้อความยาวเกินคาด ไม่ให้ทะลุขอบม้วน
    textCol: { width: textAreaW, height: h - 2 * m, justifyContent: "center", overflow: "hidden" },
    ticketNo: { fontSize: fontPt + 4, fontWeight: "bold" },
    line: { fontSize: fontPt, lineHeight: 1.3, marginTop: 2 },
    lbl: { fontWeight: "bold" },
  });

  return (
    <Document title="Component repair labels">
      {items.map((it, i) => (
        // wrap={false} — ตาข่ายกันวนไม่จบ ต่อให้คำนวณข้างบนพลาดก็ยังแบ่งหน้าไม่ได้
        <Page key={i} size={{ width: w, height: h }} style={st.page} wrap={false}>
          {/* eslint-disable-next-line jsx-a11y/alt-text */}
          <Image src={it.qrDataUrl} style={st.qr} />
          <View style={st.textCol}>
            <Text style={st.ticketNo}>{it.ticketNo}</Text>
            <Text style={st.line}><Text style={st.lbl}>เครื่อง: </Text>{it.assetIdStr}</Text>
            <Text style={st.line}><Text style={st.lbl}>ชิ้นส่วน: </Text>{it.componentTypeLabel}</Text>
            <Text style={st.line}><Text style={st.lbl}>ส่งซ่อม: </Text>{it.sentDateLabel}</Text>
          </View>
        </Page>
      ))}
    </Document>
  );
}

function componentLabelBlob(items: ComponentLabelItem[], opts: ComponentLabelPdfOpts): Promise<Blob> {
  return withTimeout(pdf(<ComponentLabelDoc items={items} opts={opts} />).toBlob(), 45000, "สร้างป้ายชิ้นส่วน PDF");
}

export async function downloadComponentLabelPdf(items: ComponentLabelItem[], opts: ComponentLabelPdfOpts, filename: string) {
  const blob = await componentLabelBlob(items, opts);
  triggerDownload(blob, filename.endsWith(".pdf") ? filename : `${filename}.pdf`);
}

/** สร้าง + สั่งพิมพ์ป้าย (เอกสารเดียวกับตอนดาวน์โหลด — พิมพ์ลงม้วนได้ตรงขนาด) */
export async function printComponentLabelPdf(items: ComponentLabelItem[], opts: ComponentLabelPdfOpts) {
  printPdfBlob(await componentLabelBlob(items, opts));
}
