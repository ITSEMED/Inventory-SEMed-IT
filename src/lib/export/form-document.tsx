"use client";

import { Document, Page, Text, View, Image, StyleSheet, pdf } from "@react-pdf/renderer";
import { triggerDownload, printPdfBlob, withTimeout } from "./csv";
import { registerPdfFonts } from "./pdf-fonts";
import { resolveFormPalette, LOGO_SRC } from "./pdf-theme";
import { SignatureRows, type SignatureBlockData } from "./pdf-signature";

/**
 * เทมเพลตเอกสาร "ฟอร์ม" รายตัว (react-pdf) — ใบส่งมอบ / ใบส่งซ่อม-เคลม ฯลฯ
 * ต่างจาก report-document (ตาราง/สรุป) ตรงนี้เป็นเอกสารทางการ: หัวฟอร์ม + ตารางรายละเอียด + ช่องกรอก + ช่องเซ็น
 */

registerPdfFonts();

export type FormField = { label: string; value?: string; blank?: boolean };
export type FormSection =
  | { type: "fields"; heading?: string; fields: FormField[] }
  | { type: "box"; label: string; height?: number }
  | { type: "terms"; heading: string; items: string[] };
/** ฟิลด์เดิม (role/nameValue/lines) ยังใช้ได้ตามเดิม — ใบ FM-IT-19/20 ไม่ต้องแก้อะไรเลย
 *  ฟิลด์ใหม่ทั้งหมด optional และรวมอยู่ใน SignatureBlockData (pdf-signature.tsx) */
export type FormSignature = SignatureBlockData;

export type FormSpec = {
  org: string;
  subOrg?: string;
  title: string;
  formCode?: string;
  date?: string;
  sections: FormSection[];
  signatures: FormSignature[];
  footer?: string;
  /** ใส่โลโก้ SEMed ที่หัวฟอร์ม */
  logo?: boolean;
  /** โหมดประหยัดหมึก — เผื่ออนาคต (ฟอร์มเป็นขาว-ดำอยู่แล้วโดยดีไซน์) */
  inkSaver?: boolean;
};

const DOTS = "................................................";

// ค่าเดิมเป๊ะ (fallback เมื่อไม่ส่ง inkSaver) — ย้ายมาจาก pdf-theme.ts (FORM_COLOR)
function buildStyles(inkSaver?: boolean) {
  const { ink: INK, muted: MUTED, line: LINE, headBg: HEAD_BG, labelBg: LABEL_BG } = resolveFormPalette(inkSaver);
  return StyleSheet.create({
    page: { paddingTop: 40, paddingBottom: 36, paddingHorizontal: 40, fontFamily: "Sarabun", fontSize: 9, color: INK },
    header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", borderBottomWidth: 2, borderBottomColor: INK, paddingBottom: 8, marginBottom: 14 },
    headerLeft: { flexDirection: "row", alignItems: "center" },
    // อัตราส่วนจริงของไฟล์โลโก้ (public/semed-logo.png) คือ 2.5:1 — เดิม 32×32 บีบความสูงจริงเหลือ ~13pt
    logo: { width: 80, height: 32, marginRight: 8, objectFit: "contain" },
    org: { fontSize: 15, fontWeight: "bold" },
  subOrg: { fontSize: 9, color: MUTED, marginTop: 1 },
  title: { fontSize: 13, fontWeight: "bold", textAlign: "right" },
  formCode: { fontSize: 9, fontWeight: "bold", color: MUTED, textAlign: "right", marginTop: 1 },
  date: { fontSize: 9, textAlign: "right", marginTop: 3 },

  sectionHead: { backgroundColor: HEAD_BG, borderWidth: 1, borderColor: LINE, paddingVertical: 3, paddingHorizontal: 6, fontSize: 10, fontWeight: "bold" },
  // เดิมจับคู่ field ทีละ 2 ต่อแถว โดยวาง width:"22%"/"28%" บน <Text> ที่พ่อแม่ (View ต่อคู่) ไม่มีความ
  // กว้างชัดเจน — Yoga (flexbox engine ของ react-pdf) resolve % แบบนี้ไม่เสถียร ทำให้คอลัมน์ขวาแคบกว่า
  // คอลัมน์ซ้าย และค่ายาวโดนตัดด้วย noWrap โดยปริยาย ตอนนี้เปลี่ยนเป็น 1 แถวต่อ 1 field: label เป็น
  // flex-basis คงที่บน parent ที่กว้างเต็มแถวจริง (ไม่ซ้อน) value เป็น flex:1 ตัดบรรทัดได้ตามจริง
  grid: { borderWidth: 1, borderColor: LINE, borderTopWidth: 0, marginBottom: 12 },
  frow: { flexDirection: "row", borderTopWidth: 1, borderTopColor: LINE },
  flabel: { flexBasis: "34%", flexGrow: 0, flexShrink: 0, backgroundColor: LABEL_BG, borderRightWidth: 1, borderRightColor: LINE, paddingVertical: 4, paddingHorizontal: 7, fontWeight: "bold", fontSize: 9.5, color: MUTED },
  fvalue: { flex: 1, paddingVertical: 4, paddingHorizontal: 7, fontSize: 9.5 },
  blank: { color: MUTED },

  box: { borderWidth: 1, borderColor: LINE, borderTopWidth: 0, marginBottom: 12 },
  boxLabel: { backgroundColor: LABEL_BG, borderBottomWidth: 1, borderBottomColor: LINE, paddingVertical: 3, paddingHorizontal: 5, fontWeight: "bold", fontSize: 9 },

  termsWrap: { borderWidth: 1, borderColor: LINE, borderTopWidth: 0, backgroundColor: LABEL_BG, paddingVertical: 6, paddingHorizontal: 8, marginBottom: 14 },
  termItem: { flexDirection: "row", marginBottom: 2, fontSize: 8.5, color: MUTED },
  termNo: { width: 14 },

    footer: { position: "absolute", bottom: 16, left: 40, right: 40, borderTopWidth: 1, borderTopColor: "#d1d5db", paddingTop: 5, textAlign: "center", fontSize: 7.5, color: MUTED },
  });
}

// สไตล์เดิม (ไม่ใส่ inkSaver) — ทางลัดเดิม ไม่คำนวณซ้ำทุกครั้งที่ยังไม่มีใครใช้ inkSaver
const s = buildStyles();
type Styles = ReturnType<typeof buildStyles>;

/** ตาราง label/value — 1 แถวต่อ 1 field, label กว้างคงที่ (34%) value ตัดบรรทัดได้ตามจริง */
function FieldsGrid({ fields, styles }: { fields: FormField[]; styles: Styles }) {
  return (
    <View style={styles.grid}>
      {fields.map((f, i) => (
        <View key={i} style={styles.frow}>
          <Text style={styles.flabel}>{f.label}</Text>
          <Text style={styles.fvalue}>
            {f.blank ? <Text style={styles.blank}>{DOTS}</Text> : (f.value || "-")}
          </Text>
        </View>
      ))}
    </View>
  );
}

function FormDoc({ spec }: { spec: FormSpec }) {
  const st = spec.inkSaver ? buildStyles(true) : s;
  return (
    <Document title={spec.title} author={spec.org}>
      <Page size="A4" style={st.page}>
        {/* หัวฟอร์ม */}
        <View style={st.header}>
          {spec.logo ? (
            <View style={st.headerLeft}>
              {/* eslint-disable-next-line jsx-a11y/alt-text */}
              <Image src={LOGO_SRC} style={st.logo} />
              <View>
                <Text style={st.org}>{spec.org}</Text>
                {spec.subOrg ? <Text style={st.subOrg}>{spec.subOrg}</Text> : null}
              </View>
            </View>
          ) : (
            <View>
              <Text style={st.org}>{spec.org}</Text>
              {spec.subOrg ? <Text style={st.subOrg}>{spec.subOrg}</Text> : null}
            </View>
          )}
          <View>
            <Text style={st.title}>{spec.title}</Text>
            {spec.formCode ? <Text style={st.formCode}>{spec.formCode}</Text> : null}
            {spec.date ? <Text style={st.date}>วันที่: {spec.date}</Text> : null}
          </View>
        </View>

        {spec.sections.map((sec, i) => {
          if (sec.type === "fields") {
            return (
              <View key={i}>
                {sec.heading ? <Text style={st.sectionHead}>{sec.heading}</Text> : null}
                <FieldsGrid fields={sec.fields} styles={st} />
              </View>
            );
          }
          if (sec.type === "box") {
            return (
              <View key={i}>
                <Text style={[st.sectionHead, { borderBottomWidth: 0 }]}>{sec.label}</Text>
                <View style={[st.box, { minHeight: sec.height ?? 60 }]} />
              </View>
            );
          }
          // terms
          return (
            <View key={i}>
              <Text style={st.sectionHead}>{sec.heading}</Text>
              <View style={st.termsWrap}>
                {sec.items.map((it, ti) => (
                  <View key={ti} style={st.termItem}>
                    <Text style={st.termNo}>{ti + 1}.</Text>
                    <Text style={{ flex: 1 }}>{it}</Text>
                  </View>
                ))}
              </View>
            </View>
          );
        })}

        {/* ดันบล็อกลายเซ็นให้ชิดก้นหน้าเสมอ — กันไม่ให้เอกสารสั้นเหลือช่องว่างโดดเดี่ยวใต้ลายเซ็น
            (ยุบเป็น 0 เองถ้าเนื้อหายาวจนเต็มหน้าอยู่แล้ว ไม่ต้องเช็คเงื่อนไขเพิ่ม) */}
        <View style={{ flex: 1 }} />

        {/* ช่องเซ็น — จำนวนคอลัมน์ต่อแถวปรับตามจำนวนช่องจริง (ดู columnsPerRow ใน pdf-signature.tsx) */}
        <SignatureRows signatures={spec.signatures} {...resolveFormPalette(spec.inkSaver)} />

        <Text style={st.footer} fixed>{spec.footer ?? `${spec.formCode ?? ""} · ${spec.org}`}</Text>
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
