"use client";

import { Document, Page, Text, View, Image, StyleSheet, pdf } from "@react-pdf/renderer";
import { triggerDownload, printPdfBlob, withTimeout } from "./csv";
import { registerPdfFonts, safeText } from "./pdf-fonts";
import { resolveFormPalette, resolveFormAccent, LOGO_SRC, type FormAccentPalette } from "./pdf-theme";
import { SignatureRows, type SignatureBlockData } from "./pdf-signature";

/**
 * เทมเพลตเอกสาร "ฟอร์ม" รายตัว (react-pdf) — ใบส่งมอบ / ใบส่งซ่อม-เคลม ฯลฯ
 * ต่างจาก report-document (ตาราง/สรุป) ตรงนี้เป็นเอกสารทางการ: หัวฟอร์ม + ตารางรายละเอียด + ช่องกรอก + ช่องเซ็น
 */

registerPdfFonts();

/** wide = กินเต็มแถว (ใช้กับ fields แบบ pairs เท่านั้น — ค่ายาวอย่างเหตุผล) */
export type FormField = { label: string; value?: string; blank?: boolean; wide?: boolean };
export type FormTableColumn = { key: string; label: string; width?: number; align?: "left" | "center" | "right" };
export type FormTableBadge = { label: string; bg: string; fg: string; border?: string };
/** string = ข้อความปกติ · { badge } = ป้ายสี · { text, bold } = ข้อความตัวหนา (เช่น ราคาต่ำสุด — ห้ามใช้ ✓/★ เพราะ Sarabun ไม่มีกลีฟ)
 *  sub = บรรทัดเล็กใต้ข้อความหลัก (เช่น S/N ใต้รหัส, "แทนเครื่อง …" ใต้ชื่อรายการ) · subTone "danger" = สีแดง (เหตุผลที่ไม่ได้จ่าย) */
export type FormTableCell = string | { badge: FormTableBadge } | { text: string; bold?: boolean; sub?: string; subTone?: "muted" | "danger" };
export type FormTableRow = Record<string, FormTableCell>;
export type FormSection =
  // pairs = 2 คู่ label/value ต่อแถว (field ที่ wide กินเต็มแถว) — ไม่ใส่ = 1 คู่ต่อแถวแบบเดิม
  | { type: "fields"; heading?: string; fields: FormField[]; pairs?: boolean; pageBreakBefore?: boolean }
  // grow = ยืดกินพื้นที่ว่างที่เหลือของหน้า (height เป็นความสูงขั้นต่ำ) — ให้ฟอร์มที่เนื้อหาเกือบเต็มหน้า
  // ไม่ดันบล็อกลายเซ็นไปหน้าใหม่ แต่ยังได้ช่องเขียนใหญ่เท่าที่หน้าเหลือ (ใช้กับ FM-IT-20)
  | { type: "box"; label: string; height?: number; grow?: boolean; pageBreakBefore?: boolean }
  // ย่อหน้าข้อความจริงที่มีอยู่แล้ว (ต่างจาก "box" ที่เป็นกรอบเปล่ารอเขียนมือ) — ใช้กับฟิลด์ยาว
  // เช่นรายละเอียดปัญหาที่ผู้แจ้งพิมพ์มา ซึ่ง FieldsGrid (type: "fields") ออกแบบมาสำหรับคู่
  // label:value สั้น ๆ ต่อแถว ไม่เหมาะกับพารากราฟยาวหลายบรรทัด
  // emphasis = ตัวหนา ใช้กับข้อความเตือนที่ต้องเห็นทันทีบนกระดาษ (เช่น "ยังไม่มีสำเนาสัญญาในระบบ")
  | { type: "text"; heading: string; value: string; minHeight?: number; emphasis?: boolean; pageBreakBefore?: boolean }
  // keepTogether = ทั้งกล่อง (หัวข้อ + ทุกข้อ) ไม่ถูกตัดข้ามหน้า — ไม่พอที่หน้านี้ก็ยกไปหน้าถัดไปทั้งกล่อง (ไม่ใส่ = ตัดข้ามหน้าได้เหมือนเดิม)
  | { type: "terms"; heading: string; items: string[]; keepTogether?: boolean; pageBreakBefore?: boolean }
  // emphasisRows = ลำดับแถว (เริ่ม 0) ที่ต้องเน้น — พื้นเทาอ่อน + ตัวหนาทั้งแถว (เช่น แถว "ยอดสุทธิ" / "คะแนนรวม" ของใบเปรียบเทียบราคา)
  // compact = แถวเตี้ยลง (padding 3.5 / ตัวอักษร 9.5 แทน 7 / 10.5) สำหรับตารางเทียบหลายคอลัมน์ที่ต้องการให้ลงหน้าเดียว
  | { type: "table"; heading?: string; columns: FormTableColumn[]; rows: FormTableRow[]; emphasisRows?: number[]; compact?: boolean; pageBreakBefore?: boolean };
/** ฟิลด์เดิม (role/nameValue/lines) ยังใช้ได้ตามเดิม — ใบ FM-IT-19/20 ไม่ต้องแก้อะไรเลย
 *  ฟิลด์ใหม่ทั้งหมด optional และรวมอยู่ใน SignatureBlockData (pdf-signature.tsx)
 *  `page` (0-indexed) เลือกว่าบล็อกนี้อยู่หน้าไหน — ไม่ใส่ = หน้าสุดท้าย (ค่าเริ่มต้นเดิมของฟอร์มส่วนใหญ่ที่มีหน้าเดียว) */
export type FormSignature = SignatureBlockData & { page?: number };

export type FormSpec = {
  org: string;
  subOrg?: string;
  title: string;
  formCode?: string;
  date?: string;
  sections: FormSection[];
  signatures: FormSignature[];
  footer?: string;
  /** ท้ายกระดาษแบบเอกสารควบคุม: ซ้าย (เช่น "วันที่ประกาศใช้ …") · กลาง = เลขหน้า · ขวา (รหัสฟอร์ม FM-IT-xx)
   *  ใส่อย่างใดอย่างหนึ่ง = ใช้แบบนี้แทน `footer` */
  footerLeft?: string;
  footerRight?: string;
  /** ข้อความรับรองชิดเหนือบล็อกลายเซ็นของหน้าสุดท้าย (เช่น "ได้ตรวจสอบแล้วว่า…") — ต้องแยกจาก sections
   *  เพราะบล็อกลายเซ็นถูกดันไปก้นหน้า ถ้าเป็น section ธรรมดาจะลอยห่างจากลายเซ็นที่มันรับรอง */
  signatureNote?: string;
  /** ใส่โลโก้ SEMed ที่หัวฟอร์ม */
  logo?: boolean;
  /** โหมดประหยัดหมึก — เผื่ออนาคต (ฟอร์มเป็นขาว-ดำอยู่แล้วโดยดีไซน์) */
  inkSaver?: boolean;
  /** สีประจำเอกสาร (hex) — ไม่ใส่ = ฟอร์มขาว-ดำสไตล์เดิมทุกจุด (ค่าเริ่มต้นของฟอร์มส่วนใหญ่)
   *  ใส่แล้วหัวฟอร์ม/หัวข้อ/กรอบอนุมัติจะย้อมสีนี้ — ใช้แยกฟอร์มแต่ละประเภทด้วยสีประจำตัว */
  accent?: string;
  /** ทิศทางกระดาษ — ไม่ใส่ = portrait เดิม (ค่าเริ่มต้นของฟอร์มส่วนใหญ่) */
  orientation?: "portrait" | "landscape";
  /** ทิศทางกระดาษรายหน้า (index = หน้าตามการแบ่งด้วย pageBreakBefore) — ไม่ใส่/ช่องว่าง = ใช้ `orientation`
   *  เป็น array ไม่ใช่ฟังก์ชัน เพราะ spec ถูกส่งจาก server component ลงหน้าพิมพ์ (ต้อง serialize ได้) */
  pageOrientation?: ("portrait" | "landscape" | null)[];
  /** false = ไม่พิมพ์ "หน้า x/y" ที่หัวกระดาษ (นับตามกลุ่ม pageBreakBefore ไม่ใช่แผ่นจริง — ใช้คู่กับ footerLeft/footerRight
   *  ซึ่งนับเลขหน้าจากแผ่นจริง เมื่อเนื้อหาบางหน้าล้นเป็นหลายแผ่น) */
  headerPageCount?: boolean;
  /** ให้ช่องเซ็นขึ้นหน้าใหม่พร้อมเนื้อหาชิ้นสุดท้ายเสมอ (ส่วนข้อความทั้งส่วน หรือแถวสุดท้ายของตาราง)
   *  ไม่ใส่ = พฤติกรรมเดิม: เนื้อหาเต็มหน้าพอดีแล้วช่องเซ็นตกไปอยู่หน้าถัดไปลำพัง ไม่มีเนื้อหากำกับ */
  keepSignaturesWithLastSection?: boolean;
};

const DOTS = "................................................";

// ค่าเดิมเป๊ะ (fallback เมื่อไม่ส่ง inkSaver/accent) — ย้ายมาจาก pdf-theme.ts (FORM_COLOR)
function buildStyles(inkSaver?: boolean, accent?: FormAccentPalette | null) {
  const { ink: INK, muted: MUTED, line: LINE, headBg: HEAD_BG, labelBg: LABEL_BG } = resolveFormPalette(inkSaver);
  // accent ไม่ใส่ (ค่าเริ่มต้นของฟอร์มส่วนใหญ่) = ทุกจุดข้างล่างตกกลับไปใช้ค่าขาว-ดำเดิมเป๊ะ ไม่เปลี่ยนอะไร
  const headBorder = accent?.accent ?? INK;
  const secBg = accent?.accentSoft ?? HEAD_BG;
  const secBorder = accent?.accentLine ?? LINE;
  const secText = accent?.accentDark ?? INK;
  const radius = accent ? 8 : 0;
  return StyleSheet.create({
    page: { paddingTop: 40, paddingBottom: 36, paddingHorizontal: 40, fontFamily: "Sarabun", fontSize: 9, color: INK },
    header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", borderBottomWidth: 2, borderBottomColor: headBorder, paddingBottom: 8, marginBottom: 14 },
    headerLeft: { flexDirection: "row", alignItems: "center" },
    // อัตราส่วนจริงของไฟล์โลโก้ (public/semed-logo.png) คือ 2.5:1 — เดิม 32×32 บีบความสูงจริงเหลือ ~13pt
    logo: { width: 80, height: 32, marginRight: 8, objectFit: "contain" },
    org: { fontSize: 15, fontWeight: "bold" },
  subOrg: { fontSize: 9, color: MUTED, marginTop: 1 },
  title: { fontSize: 13, fontWeight: "bold", textAlign: "right", color: accent ? secText : INK },
  formCode: { fontSize: 9, fontWeight: "bold", color: MUTED, textAlign: "right", marginTop: 1 },
  // ชิปเลขที่เอกสาร — ใช้เฉพาะตอนมี accent (มุมโค้ง + กรอบ/พื้นสีอ่อนของธีม) แทนตัวหนังสือเปล่า
  formCodeChip: { alignSelf: "flex-end", marginTop: 4, borderWidth: 1, borderColor: secBorder, borderRadius: 5, backgroundColor: secBg, paddingVertical: 2, paddingHorizontal: 8, fontSize: 9, fontWeight: "bold", color: secText },
  date: { fontSize: 9, textAlign: "right", marginTop: 3 },

  sectionHead: { backgroundColor: secBg, borderWidth: 1, borderColor: secBorder, borderLeftWidth: accent ? 3 : 1, borderLeftColor: accent ? accent.accent : secBorder, borderTopLeftRadius: radius, borderTopRightRadius: radius, paddingVertical: 3, paddingHorizontal: 6, fontSize: 10, fontWeight: "bold", color: secText },
  // เดิมจับคู่ field ทีละ 2 ต่อแถว โดยวาง width:"22%"/"28%" บน <Text> ที่พ่อแม่ (View ต่อคู่) ไม่มีความ
  // กว้างชัดเจน — Yoga (flexbox engine ของ react-pdf) resolve % แบบนี้ไม่เสถียร ทำให้คอลัมน์ขวาแคบกว่า
  // คอลัมน์ซ้าย และค่ายาวโดนตัดด้วย noWrap โดยปริยาย ตอนนี้เปลี่ยนเป็น 1 แถวต่อ 1 field: label เป็น
  // flex-basis คงที่บน parent ที่กว้างเต็มแถวจริง (ไม่ซ้อน) value เป็น flex:1 ตัดบรรทัดได้ตามจริง
  grid: { borderWidth: 1, borderColor: LINE, borderTopWidth: 0, borderBottomLeftRadius: radius, borderBottomRightRadius: radius, marginBottom: 12 },
  frow: { flexDirection: "row", borderTopWidth: 1, borderTopColor: LINE },
  flabel: { flexBasis: "34%", flexGrow: 0, flexShrink: 0, backgroundColor: LABEL_BG, borderRightWidth: 1, borderRightColor: LINE, paddingVertical: 6, paddingHorizontal: 7, fontWeight: "bold", fontSize: 10.5, lineHeight: 1.4, color: MUTED },
  // 2569-08-21: เนื้อหารายละเอียด (ค่าที่กรอกจริง) เคยขยับเป็น 14pt ตามที่ผู้ใช้แจ้งว่าอ่านตอนพิมพ์ยาก
  // ที่ขนาดเดิม 9.5pt — 2569-08-28: 14pt ใหญ่กว่า flabel (10.5pt) จนดูไม่สมดุลและกินพื้นที่เกินจำเป็น
  // ลดลงมาเท่ากับ flabel แทน ยังคง lineHeight ไว้เพราะไทยมีสระบน/ล่าง
  fvalue: { flex: 1, paddingVertical: 6, paddingHorizontal: 7, fontSize: 10.5, lineHeight: 1.4 },
  blank: { color: MUTED },

  box: { borderWidth: 1, borderColor: LINE, borderTopWidth: 0, borderBottomLeftRadius: radius, borderBottomRightRadius: radius, marginBottom: 12 },
  // เหมือน box ทุกประการ แต่มีระยะขอบในสำหรับใส่ข้อความจริง (box เปล่าไม่ต้อง padding เพราะไม่มีเนื้อหา)
  textBox: { borderWidth: 1, borderColor: LINE, borderTopWidth: 0, borderBottomLeftRadius: radius, borderBottomRightRadius: radius, marginBottom: 12, paddingVertical: 8, paddingHorizontal: 9 },
  textValue: { fontSize: 10.5, lineHeight: 1.5 },
  boxLabel: { backgroundColor: LABEL_BG, borderBottomWidth: 1, borderBottomColor: LINE, paddingVertical: 3, paddingHorizontal: 5, fontWeight: "bold", fontSize: 9 },

  termsWrap: { borderWidth: 1, borderColor: LINE, borderTopWidth: 0, borderBottomLeftRadius: radius, borderBottomRightRadius: radius, backgroundColor: LABEL_BG, paddingVertical: 7, paddingHorizontal: 8, marginBottom: 14 },
  termItem: { flexDirection: "row", marginBottom: 4, fontSize: 10.5, lineHeight: 1.5, color: MUTED },
  termNo: { width: 16 },

  // ตารางรายการ (table section) — หัวตารางใช้สีธีมเมื่อมี accent, แถวข้อมูลยังขาว-ดำเสมอเพื่อให้อ่านง่าย
  table: { borderWidth: 1, borderColor: LINE, borderTopWidth: 0, borderBottomLeftRadius: radius, borderBottomRightRadius: radius, marginBottom: 12 },
  trow: { flexDirection: "row", borderTopWidth: 1, borderTopColor: LINE },
  trowEmph: { flexDirection: "row", borderTopWidth: 1, borderTopColor: LINE, backgroundColor: LABEL_BG },
  theadRow: { flexDirection: "row", backgroundColor: LABEL_BG },
  th: { paddingVertical: 6, paddingHorizontal: 6, fontSize: 9.5, lineHeight: 1.3, fontWeight: "bold", color: MUTED },
  // 14pt เดิมมาจากการขยับเดียวกับ fvalue ด้านบน — ตารางในฟอร์ม (เช่นรายการอุปกรณ์) มีหลายคอลัมน์
  // เช่นเดียวกับตารางภาคผนวกของ report-document.tsx เลยลดลงมาให้พอดีคอลัมน์เหมือนกัน
  td: { paddingVertical: 7, paddingHorizontal: 6, fontSize: 10.5 },
  thCompact: { paddingVertical: 4, paddingHorizontal: 6, fontSize: 9, lineHeight: 1.3, fontWeight: "bold", color: MUTED },
  tdCompact: { paddingVertical: 3.5, paddingHorizontal: 6, fontSize: 9.5 },
  badge: { alignSelf: "flex-start", borderRadius: 999, borderWidth: 1, paddingVertical: 2, paddingHorizontal: 7, fontSize: 9 },

    footer: { position: "absolute", bottom: 16, left: 40, right: 40, borderTopWidth: 1, borderTopColor: "#d1d5db", paddingTop: 5, textAlign: "center", fontSize: 7.5, color: MUTED },
    footerRow: { position: "absolute", bottom: 16, left: 40, right: 40, borderTopWidth: 1, borderTopColor: "#d1d5db", paddingTop: 5, flexDirection: "row", fontSize: 8, color: MUTED },
    footerCell: { flex: 1 },
    cellSub: { fontSize: 8.5, lineHeight: 1.4, color: MUTED, marginTop: 1 },
  });
}

type Styles = ReturnType<typeof buildStyles>;

/** ตาราง label/value — 1 แถวต่อ 1 field, label กว้างคงที่ (34%) value ตัดบรรทัดได้ตามจริง
 *  pairs = 2 คู่ต่อแถว (label 21% ของแถว = 42% ของครึ่งแถว — พอให้ "เหตุผล/ความจำเป็น" อยู่บรรทัดเดียว) ทุกคู่วางบน View ที่กว้างครึ่งแถวจริง (flex:1)
 *  ไม่ใช่ % บน Text ที่ parent ไม่มีความกว้าง (บั๊กเดิมของแบบ 2 คู่ — ดูคอมเมนต์ที่ grid) */
function FieldsGrid({ fields, styles, pairs }: { fields: FormField[]; styles: Styles; pairs?: boolean }) {
  if (pairs) {
    const rows: FormField[][] = [];
    for (const f of fields) {
      const last = rows[rows.length - 1];
      if (!f.wide && last && last.length === 1 && !last[0].wide) last.push(f);
      else rows.push([f]);
    }
    const cell = (f: FormField, i: number, isRight: boolean) => (
      <View key={i} style={{ flex: 1, flexDirection: "row", borderLeftWidth: isRight ? 1 : 0, borderLeftColor: styles.flabel.borderRightColor }}>
        <Text style={[styles.flabel, { flexBasis: f.wide ? "21%" : "42%" }]}>{safeText(f.label)}</Text>
        <Text style={styles.fvalue}>{f.blank ? <Text style={styles.blank}>{DOTS}</Text> : safeText(f.value || "-")}</Text>
      </View>
    );
    return (
      <View style={styles.grid}>
        {rows.map((r, ri) => (
          <View key={ri} style={styles.frow}>
            {r.map((f, i) => cell(f, i, i === 1))}
            {r.length === 1 && !r[0].wide ? <View style={{ flex: 1 }} /> : null}
          </View>
        ))}
      </View>
    );
  }
  return (
    <View style={styles.grid}>
      {fields.map((f, i) => (
        <View key={i} style={styles.frow}>
          <Text style={styles.flabel}>{safeText(f.label)}</Text>
          <Text style={styles.fvalue}>
            {f.blank ? <Text style={styles.blank}>{DOTS}</Text> : safeText(f.value || "-")}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** เซลล์ badge (สถานะสี) หรือข้อความล้วน — สีมาจากผู้เรียก (per-row) ไม่ผูกกับ status ชุดใดชุดหนึ่ง
 *  เพื่อให้ table section ใช้ซ้ำได้กับฟอร์มอื่นที่มี badge คนละความหมายในอนาคต */
function TableCellView({ cell, styles, align, bold, fontSize }: { cell: FormTableCell; styles: Styles; align?: "left" | "center" | "right"; bold?: boolean; fontSize?: number }) {
  const fs = fontSize ?? styles.td.fontSize;
  if (typeof cell === "object" && "text" in cell) {
    const main = <Text style={{ fontSize: fs, lineHeight: 1.4, textAlign: align ?? "left", fontWeight: cell.bold || bold ? "bold" : "normal" }}>{safeText(cell.text || "-")}</Text>;
    if (!cell.sub) return main;
    return (
      <View>
        {main}
        <Text style={[styles.cellSub, { textAlign: align ?? "left" }, cell.subTone === "danger" ? { color: "#b91c1c" } : {}]}>{safeText(cell.sub)}</Text>
      </View>
    );
  }
  if (typeof cell === "object" && "badge" in cell) {
    const { label, bg, fg, border } = cell.badge;
    return (
      <View style={{ alignItems: align === "center" ? "center" : align === "right" ? "flex-end" : "flex-start" }}>
        <Text style={[styles.badge, { backgroundColor: bg, color: fg, borderColor: border ?? bg }]}>{safeText(label)}</Text>
      </View>
    );
  }
  return <Text style={{ fontSize: fs, lineHeight: 1.4, textAlign: align ?? "left", fontWeight: bold ? "bold" : "normal" }}>{safeText(cell || "-")}</Text>;
}

/** part: "head" = หัวตาราง + ทุกแถวยกเว้นแถวสุดท้าย (ไม่ปิดขอบล่าง) · "tail" = แถวสุดท้ายแถวเดียว ไม่มีหัวตาราง
 *  ใช้คู่กันตอนต้องยึดแถวสุดท้ายไว้กับช่องเซ็น (keepSignaturesWithLastSection) — วางต่อกันแล้วหน้าตาเท่าตารางเดียว */
function TableSection({ columns, rows, styles, emphasisRows, compact, part }: { columns: FormTableColumn[]; rows: FormTableRow[]; styles: Styles; emphasisRows?: number[]; compact?: boolean; part?: "head" | "tail" }) {
  const offset = part === "tail" ? rows.length - 1 : 0;
  const shown = part === "tail" ? rows.slice(-1) : part === "head" ? rows.slice(0, -1) : rows;
  return (
    <View style={part === "head" ? [styles.table, { marginBottom: 0, borderBottomWidth: 0, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 }] : styles.table}>
      {part === "tail" ? null : (
        <View style={styles.theadRow}>
          {columns.map((c) => (
            <Text key={c.key} style={[compact ? styles.thCompact : styles.th, { flex: c.width ? undefined : 1, width: c.width, textAlign: c.align ?? "left" }]}>{safeText(c.label)}</Text>
          ))}
        </View>
      )}
      {shown.map((row, i) => ({ row, ri: i + offset })).map(({ row, ri }) => (
        // wrap={false}: แถวไม่ถูกตัดครึ่งกลางหน้า (แถวหลายบรรทัดอย่างราคาต่อหน่วย+รวม+ส่วนต่าง ถูกตัดแล้วอ่านไม่ได้)
        <View key={ri} style={emphasisRows?.includes(ri) ? styles.trowEmph : styles.trow} wrap={false}>
          {columns.map((c) => (
            <View key={c.key} style={[compact ? styles.tdCompact : styles.td, { flex: c.width ? undefined : 1, width: c.width }]}>
              <TableCellView cell={row[c.key] ?? "-"} styles={styles} align={c.align} bold={emphasisRows?.includes(ri)} fontSize={compact ? styles.tdCompact.fontSize : undefined} />
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/** แบ่ง sections เป็นกลุ่มต่อหน้า — section ที่มี pageBreakBefore เริ่มหน้าใหม่ (หน้าแรกเริ่มเสมอ) */
function splitPages(sections: FormSection[]): FormSection[][] {
  const pages: FormSection[][] = [[]];
  for (const sec of sections) {
    if (sec.pageBreakBefore && pages[pages.length - 1].length > 0) pages.push([]);
    pages[pages.length - 1].push(sec);
  }
  return pages;
}

/** หน้านี้วาดช่องเซ็นรวมกับเนื้อหาชิ้นสุดท้ายไปแล้วหรือไม่ (keepSignaturesWithLastSection) — เงื่อนไขเดียวกับ tailKind ใน FormDoc */
function keptWithTail(spec: FormSpec, pageSections: FormSection[], pi: number, lastPageIndex: number): boolean {
  if (!spec.keepSignaturesWithLastSection || spec.signatureNote) return false;
  if (!spec.signatures.some((s) => (s.page ?? lastPageIndex) === pi)) return false;
  const last = pageSections[pageSections.length - 1];
  return !!last && (last.type === "text" || (last.type === "table" && last.rows.length > 0));
}

function FormDoc({ spec }: { spec: FormSpec }) {
  const accent = resolveFormAccent(spec.accent);
  const st = buildStyles(spec.inkSaver, accent);
  const pages = splitPages(spec.sections);
  const lastPageIndex = pages.length - 1;

  const renderSection = (sec: FormSection, i: number, tablePart?: "head" | "tail") => {
    if (sec.type === "fields") {
      return (
        <View key={i}>
          {sec.heading ? <Text style={st.sectionHead}>{safeText(sec.heading)}</Text> : null}
          <FieldsGrid fields={sec.fields} styles={st} pairs={sec.pairs} />
        </View>
      );
    }
    if (sec.type === "table") {
      return (
        <View key={`${i}${tablePart ?? ""}`}>
          {sec.heading && tablePart !== "tail" ? <Text style={st.sectionHead}>{safeText(sec.heading)}</Text> : null}
          <TableSection columns={sec.columns} rows={sec.rows} styles={st} emphasisRows={sec.emphasisRows} compact={sec.compact} part={tablePart} />
        </View>
      );
    }
    if (sec.type === "box") {
      return (
        <View key={i} style={sec.grow ? { flexGrow: 1 } : undefined}>
          <Text style={[st.sectionHead, { borderBottomWidth: 0 }]}>{safeText(sec.label)}</Text>
          <View style={[st.box, { minHeight: sec.height ?? 60 }, sec.grow ? { flexGrow: 1 } : {}]} />
        </View>
      );
    }
    if (sec.type === "text") {
      return (
        <View key={i}>
          <Text style={[st.sectionHead, { borderBottomWidth: 0 }]}>{safeText(sec.heading)}</Text>
          <View style={[st.textBox, { minHeight: sec.minHeight ?? 60 }]}>
            <Text style={sec.emphasis ? [st.textValue, { fontWeight: "bold" }] : st.textValue}>{safeText(sec.value || "-")}</Text>
          </View>
        </View>
      );
    }
    // terms
    return (
      <View key={i} wrap={sec.keepTogether ? false : undefined}>
        <Text style={st.sectionHead}>{safeText(sec.heading)}</Text>
        <View style={st.termsWrap}>
          {sec.items.map((it, ti) => (
            <View key={ti} style={st.termItem}>
              <Text style={st.termNo}>{ti + 1}.</Text>
              <Text style={{ flex: 1 }}>{safeText(it)}</Text>
            </View>
          ))}
        </View>
      </View>
    );
  };

  return (
    <Document title={spec.title} author={spec.org}>
      {pages.map((pageSections, pi) => (
        <Page key={pi} size="A4" orientation={spec.pageOrientation?.[pi] ?? spec.orientation ?? "portrait"} style={st.page}>
          {/* หัวฟอร์ม — ซ้ำทุกหน้า (เลขที่เอกสาร/วันที่เดียวกันตลอดฉบับ) */}
          <View style={st.header}>
            {spec.logo ? (
              <View style={st.headerLeft}>
                {/* eslint-disable-next-line jsx-a11y/alt-text */}
                <Image src={LOGO_SRC} style={st.logo} />
                <View>
                  <Text style={st.org}>{safeText(spec.org)}</Text>
                  {spec.subOrg ? <Text style={st.subOrg}>{safeText(spec.subOrg)}</Text> : null}
                </View>
              </View>
            ) : (
              <View>
                <Text style={st.org}>{safeText(spec.org)}</Text>
                {spec.subOrg ? <Text style={st.subOrg}>{safeText(spec.subOrg)}</Text> : null}
              </View>
            )}
            <View style={{ alignItems: "flex-end" }}>
              <Text style={st.title}>{safeText(spec.title)}</Text>
              {spec.formCode ? (
                accent ? <Text style={st.formCodeChip}>{safeText(spec.formCode)}</Text> : <Text style={st.formCode}>{safeText(spec.formCode)}</Text>
              ) : null}
              {spec.date ? <Text style={st.date}>{safeText(`วันที่: ${spec.date}`)}</Text> : null}
              {pages.length > 1 && spec.headerPageCount !== false ? <Text style={st.date}>{safeText(`หน้า ${pi + 1}/${pages.length}`)}</Text> : null}
            </View>
          </View>

          {(() => {
            const sigs = spec.signatures.filter((s) => (s.page ?? lastPageIndex) === pi);
            const last = pageSections[pageSections.length - 1];
            // ยึดเนื้อหาชิ้นสุดท้ายไว้กับช่องเซ็น: ส่วนข้อความยึดทั้งส่วน ตารางยึดเฉพาะแถวสุดท้าย (ตารางยาวห้าม wrap={false} ทั้งก้อน)
            const tailKind = spec.keepSignaturesWithLastSection && !spec.signatureNote && sigs.length > 0 && last
              ? last.type === "text" ? "section" : last.type === "table" && last.rows.length > 0 ? (last.rows.length > 1 ? "row" : "section") : null
              : null;
            if (!tailKind || !last) return pageSections.map((sec, i) => renderSection(sec, i));
            const li = pageSections.length - 1;
            return (
              <>
                {pageSections.slice(0, li).map((sec, i) => renderSection(sec, i))}
                {tailKind === "row" ? renderSection(last, li, "head") : null}
                <View wrap={false} style={{ flexGrow: 1 }}>
                  {renderSection(last, li, tailKind === "row" ? "tail" : undefined)}
                  <View style={{ flex: 1 }} />
                  <SignatureRows signatures={sigs} {...resolveFormPalette(spec.inkSaver)} accent={accent ?? undefined} />
                </View>
              </>
            );
          })()}

          {/* ดันบล็อกลายเซ็นให้ชิดก้นหน้าเสมอ — กันไม่ให้เอกสารสั้นเหลือช่องว่างโดดเดี่ยวใต้ลายเซ็น
              (ยุบเป็น 0 เองถ้าเนื้อหายาวจนเต็มหน้าอยู่แล้ว ไม่ต้องเช็คเงื่อนไขเพิ่ม) */}
          {/* หน้าที่มีกล่อง grow ให้กล่องกินพื้นที่ว่างแทน ไม่งั้นตัวดันนี้แย่งพื้นที่ครึ่งหนึ่งไป */}
          {pageSections.some((sec) => sec.type === "box" && sec.grow) || keptWithTail(spec, pageSections, pi, lastPageIndex) ? null : <View style={{ flex: 1 }} />}

          {/* ช่องเซ็นของหน้านี้เท่านั้น — ไม่ระบุ page = ผูกกับหน้าสุดท้ายเสมอ (ค่าเริ่มต้นของฟอร์มหน้าเดียว)
              มี signatureNote = ห่อข้อความรับรอง+ลายเซ็นเป็นก้อนเดียว wrap={false} — ถ้าเนื้อหายาวจนลายเซ็นต้อง
              ขึ้นหน้าใหม่ ข้อความรับรองต้องตามไปด้วยเสมอ ไม่ใช่ค้างอยู่ท้ายหน้าเดิมโดยไม่มีใครเซ็นใต้มัน */}
          {keptWithTail(spec, pageSections, pi, lastPageIndex) ? null : spec.signatureNote && pi === lastPageIndex ? (
            <View wrap={false}>
              <Text style={{ fontSize: 10.5, lineHeight: 1.5, marginTop: 10, textAlign: "center" }}>
                {safeText(spec.signatureNote)}
              </Text>
              <SignatureRows
                signatures={spec.signatures.filter((s) => (s.page ?? lastPageIndex) === pi)}
                {...resolveFormPalette(spec.inkSaver)}
                accent={accent ?? undefined}
              />
            </View>
          ) : (
            <SignatureRows
              signatures={spec.signatures.filter((s) => (s.page ?? lastPageIndex) === pi)}
              {...resolveFormPalette(spec.inkSaver)}
              accent={accent ?? undefined}
            />
          )}

          {spec.footerLeft || spec.footerRight ? (
            <View style={st.footerRow} fixed>
              <Text style={st.footerCell}>{safeText(spec.footerLeft ?? "")}</Text>
              {/* render = เลขหน้าจริงของไฟล์ (เนื้อหายาวอาจล้นเป็นหลายหน้าจริงจาก Page เดียว) */}
              <Text style={[st.footerCell, { textAlign: "center" }]} render={({ pageNumber, totalPages }) => safeText(`หน้า ${pageNumber}/${totalPages}`)} />
              <Text style={[st.footerCell, { textAlign: "right", fontWeight: "bold" }]}>{safeText(spec.footerRight ?? "")}</Text>
            </View>
          ) : (
            <Text style={st.footer} fixed>{safeText(spec.footer ?? `${spec.formCode ?? ""} · ${spec.org}`)}</Text>
          )}
        </Page>
      ))}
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
