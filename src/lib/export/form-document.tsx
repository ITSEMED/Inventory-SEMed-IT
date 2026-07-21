"use client";

import { Document, Page, Text, View, StyleSheet, Font, pdf } from "@react-pdf/renderer";
import { triggerDownload, printPdfBlob, withTimeout } from "./csv";

/**
 * เทมเพลตเอกสาร "ฟอร์ม" รายตัว (react-pdf) — ใบส่งมอบ / ใบส่งซ่อม-เคลม ฯลฯ
 * ต่างจาก report-document (ตาราง/สรุป) ตรงนี้เป็นเอกสารทางการ: หัวฟอร์ม + ตารางรายละเอียด + ช่องกรอก + ช่องเซ็น
 */

Font.register({
  family: "Sarabun",
  fonts: [
    { src: "/fonts/Sarabun-Regular.ttf", fontWeight: "normal" },
    { src: "/fonts/Sarabun-SemiBold.ttf", fontWeight: "bold" },
  ],
});
Font.registerHyphenationCallback((word) => [word]);

export type FormField = { label: string; value?: string; blank?: boolean };
export type FormSection =
  | { type: "fields"; heading?: string; fields: FormField[] }
  | { type: "box"; label: string; height?: number }
  | { type: "terms"; heading: string; items: string[] };
export type FormSignature = { role: string; nameValue?: string; lines?: { label: string; value?: string }[] };

export type FormSpec = {
  org: string;
  subOrg?: string;
  title: string;
  formCode?: string;
  date?: string;
  sections: FormSection[];
  signatures: FormSignature[];
  footer?: string;
};

const INK = "#111827";
const MUTED = "#4b5563";
const LINE = "#9ca3af";
const HEAD_BG = "#f3f4f6";
const LABEL_BG = "#f9fafb";
const DOTS = "................................................";

const s = StyleSheet.create({
  page: { paddingTop: 40, paddingBottom: 36, paddingHorizontal: 40, fontFamily: "Sarabun", fontSize: 10, color: INK },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", borderBottomWidth: 2, borderBottomColor: INK, paddingBottom: 8, marginBottom: 14 },
  org: { fontSize: 15, fontWeight: "bold" },
  subOrg: { fontSize: 9, color: MUTED, marginTop: 1 },
  title: { fontSize: 13, fontWeight: "bold", textAlign: "right" },
  formCode: { fontSize: 9, fontWeight: "bold", color: MUTED, textAlign: "right", marginTop: 1 },
  date: { fontSize: 9, textAlign: "right", marginTop: 3 },

  sectionHead: { backgroundColor: HEAD_BG, borderWidth: 1, borderColor: LINE, paddingVertical: 3, paddingHorizontal: 6, fontSize: 10, fontWeight: "bold" },
  grid: { borderWidth: 1, borderColor: LINE, borderTopWidth: 0, marginBottom: 12 },
  row: { flexDirection: "row" },
  labelCell: { width: "22%", backgroundColor: LABEL_BG, borderRightWidth: 1, borderRightColor: LINE, borderTopWidth: 1, borderTopColor: LINE, paddingVertical: 4, paddingHorizontal: 5, fontWeight: "bold", fontSize: 9 },
  valueCell: { width: "28%", borderRightWidth: 1, borderRightColor: LINE, borderTopWidth: 1, borderTopColor: LINE, paddingVertical: 4, paddingHorizontal: 5, fontSize: 9 },
  valueCellLast: { borderRightWidth: 0 },
  blank: { color: MUTED },

  box: { borderWidth: 1, borderColor: LINE, borderTopWidth: 0, marginBottom: 12 },
  boxLabel: { backgroundColor: LABEL_BG, borderBottomWidth: 1, borderBottomColor: LINE, paddingVertical: 3, paddingHorizontal: 5, fontWeight: "bold", fontSize: 9 },

  termsWrap: { borderWidth: 1, borderColor: LINE, borderTopWidth: 0, backgroundColor: LABEL_BG, paddingVertical: 6, paddingHorizontal: 8, marginBottom: 14 },
  termItem: { flexDirection: "row", marginBottom: 2, fontSize: 8.5, color: MUTED },
  termNo: { width: 14 },

  signRow: { flexDirection: "row", marginTop: 10, gap: 18 },
  signCol: { flex: 1 },
  signRole: { fontSize: 9.5, fontWeight: "bold", marginBottom: 22 },
  signLine: { borderTopWidth: 1, borderTopColor: INK, paddingTop: 3, textAlign: "center", fontSize: 8.5, color: MUTED },
  signSub: { textAlign: "center", fontSize: 8, color: MUTED, marginTop: 2 },

  footer: { position: "absolute", bottom: 16, left: 40, right: 40, borderTopWidth: 1, borderTopColor: "#d1d5db", paddingTop: 5, textAlign: "center", fontSize: 7.5, color: MUTED },
});

/** ตาราง label/value 2 คอลัมน์ (จับคู่ field ทีละ 2) */
function FieldsGrid({ fields }: { fields: FormField[] }) {
  const rows: FormField[][] = [];
  for (let i = 0; i < fields.length; i += 2) rows.push(fields.slice(i, i + 2));
  return (
    <View style={s.grid}>
      {rows.map((pair, ri) => (
        <View key={ri} style={s.row}>
          {[0, 1].map((ci) => {
            const f = pair[ci];
            if (!f) return <View key={ci} style={[s.labelCell, { width: "22%" }]} />;
            return (
              <View key={ci} style={s.row}>
                <Text style={s.labelCell}>{f.label}</Text>
                <Text style={[s.valueCell, ci === 1 ? s.valueCellLast : {}]}>
                  {f.blank ? <Text style={s.blank}>{DOTS}</Text> : (f.value || "-")}
                </Text>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

function FormDoc({ spec }: { spec: FormSpec }) {
  return (
    <Document title={spec.title} author={spec.org}>
      <Page size="A4" style={s.page}>
        {/* หัวฟอร์ม */}
        <View style={s.header}>
          <View>
            <Text style={s.org}>{spec.org}</Text>
            {spec.subOrg ? <Text style={s.subOrg}>{spec.subOrg}</Text> : null}
          </View>
          <View>
            <Text style={s.title}>{spec.title}</Text>
            {spec.formCode ? <Text style={s.formCode}>{spec.formCode}</Text> : null}
            {spec.date ? <Text style={s.date}>วันที่: {spec.date}</Text> : null}
          </View>
        </View>

        {spec.sections.map((sec, i) => {
          if (sec.type === "fields") {
            return (
              <View key={i}>
                {sec.heading ? <Text style={s.sectionHead}>{sec.heading}</Text> : null}
                <FieldsGrid fields={sec.fields} />
              </View>
            );
          }
          if (sec.type === "box") {
            return (
              <View key={i}>
                <Text style={[s.sectionHead, { borderBottomWidth: 0 }]}>{sec.label}</Text>
                <View style={[s.box, { minHeight: sec.height ?? 60 }]} />
              </View>
            );
          }
          // terms
          return (
            <View key={i}>
              <Text style={s.sectionHead}>{sec.heading}</Text>
              <View style={s.termsWrap}>
                {sec.items.map((it, ti) => (
                  <View key={ti} style={s.termItem}>
                    <Text style={s.termNo}>{ti + 1}.</Text>
                    <Text style={{ flex: 1 }}>{it}</Text>
                  </View>
                ))}
              </View>
            </View>
          );
        })}

        {/* ช่องเซ็น */}
        <View style={s.signRow}>
          {spec.signatures.map((sig, i) => (
            <View key={i} style={s.signCol}>
              <Text style={s.signRole}>{sig.role}</Text>
              <Text style={s.signLine}>ลงชื่อ ...............................</Text>
              <Text style={s.signSub}>( {sig.nameValue || "..............................................."} )</Text>
              {(sig.lines ?? []).map((ln, li) => (
                <Text key={li} style={s.signSub}>{ln.label} {ln.value || "..............................."}</Text>
              ))}
              <Text style={s.signSub}>วันที่ ........./........./.............</Text>
            </View>
          ))}
        </View>

        <Text style={s.footer} fixed>{spec.footer ?? `${spec.formCode ?? ""} · ${spec.org}`}</Text>
      </Page>
    </Document>
  );
}

export async function generateFormPdf(spec: FormSpec): Promise<Blob> {
  return await withTimeout(pdf(<FormDoc spec={spec} />).toBlob(), 45000, "สร้างเอกสาร PDF");
}

export async function downloadFormPdf(spec: FormSpec, filename: string) {
  const blob = await generateFormPdf(spec);
  triggerDownload(blob, filename.endsWith(".pdf") ? filename : `${filename}.pdf`);
}

/** สร้าง + สั่งพิมพ์เอกสารฟอร์ม (หน้าตาเดียวกับตอนดาวน์โหลด) */
export async function printFormPdf(spec: FormSpec) {
  printPdfBlob(await generateFormPdf(spec));
}
