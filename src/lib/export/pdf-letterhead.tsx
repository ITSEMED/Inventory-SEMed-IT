import { Text, View, Image, StyleSheet } from "@react-pdf/renderer";
import { LOGO_SRC } from "./pdf-theme";

/**
 * หัวกระดาษแนวเอกสารราชการ/ISO ที่ report-document.tsx ใช้ — เดิมกล่องโลโก้เป็น 28×28pt
 * ทั้งที่ public/semed-logo.png จริงมีอัตราส่วน 2.5:1 (900×360px) ผลคือ objectFit:"contain"
 * บีบความสูงจริงเหลือแค่ ~11pt (เตี้ยกว่าตัวหนังสือ title ข้าง ๆ) — กล่องนี้ตั้งความกว้าง/สูงตามอัตราส่วนจริง
 *
 * เลขที่เอกสารเป็นเลขรัน "<slug>-<YYYYMMDD>-<HHmm>" สร้างตอนกดออกเอกสาร ไม่ผูกกับตาราง counter ใน DB
 * (ถ้าต้องการเลขรันต่อเนื่องจริง เช่น -0001, -0002 ต้องเพิ่มตาราง counter ทีหลัง)
 */

export function buildDocNo(slug: string, at: Date = new Date()): string {
  // ใช้ getFullYear/getMonth ตรง ๆ ได้ที่นี่ — ค่านี้ไม่ผูกกับ business logic ใด ๆ เป็นแค่ label
  // อ้างอิงเวลาที่ "กดสร้างเอกสารในเบราว์เซอร์ของผู้ใช้" ซึ่งเป็นเวลาไทยอยู่แล้ว (ต่าง context จาก
  // report-range.ts ที่รันบนเซิร์ฟเวอร์ UTC)
  const y = at.getFullYear();
  const m = String(at.getMonth() + 1).padStart(2, "0");
  const d = String(at.getDate()).padStart(2, "0");
  const hh = String(at.getHours()).padStart(2, "0");
  const mm = String(at.getMinutes()).padStart(2, "0");
  return `${slug}-${y}${m}${d}-${hh}${mm}`;
}

function buildLetterheadStyles(f: (px: number) => number, ink: string, muted: string) {
  return StyleSheet.create({
    row: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
    left: { flexDirection: "row", alignItems: "center" },
    // อัตราส่วนจริงของไฟล์โลโก้ 2.5:1 — เดิม 28×28 (เหลือสูงจริง 11pt) แก้ให้ยึดความสูงเป็นหลักแล้วขยายกว้างตาม
    logo: { width: f(95), height: f(38), marginRight: 8, objectFit: "contain" },
    docBox: { borderWidth: 1, borderColor: muted, borderRadius: 3, paddingVertical: 4, paddingHorizontal: 7, minWidth: f(150) },
    docRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 1 },
    docLabel: { fontSize: f(7.5), color: muted },
    docValue: { fontSize: f(7.5), color: ink, fontWeight: "bold", marginLeft: 6 },
  });
}

export function Letterhead({
  title, org, docNo, generatedAt, showLogo, f, ink, muted,
}: {
  title: string; org?: string; docNo?: string; generatedAt?: string; showLogo?: boolean;
  f: (px: number) => number; ink: string; muted: string;
}) {
  const st = buildLetterheadStyles(f, ink, muted);
  return (
    <View style={st.row}>
      <View style={st.left}>
        {showLogo ? (
          // eslint-disable-next-line jsx-a11y/alt-text
          <Image src={LOGO_SRC} style={st.logo} />
        ) : null}
        <View>
          <Text style={{ fontSize: f(18), fontWeight: "bold", color: ink }}>{title}</Text>
          {org ? <Text style={{ fontSize: f(9), color: muted, marginTop: 2 }}>{org}</Text> : null}
        </View>
      </View>
      {docNo || generatedAt ? (
        <View style={st.docBox}>
          {docNo ? (
            <View style={st.docRow}><Text style={st.docLabel}>เลขที่เอกสาร</Text><Text style={st.docValue}>{docNo}</Text></View>
          ) : null}
          {generatedAt ? (
            <View style={st.docRow}><Text style={st.docLabel}>ออกเมื่อ</Text><Text style={st.docValue}>{generatedAt}</Text></View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
