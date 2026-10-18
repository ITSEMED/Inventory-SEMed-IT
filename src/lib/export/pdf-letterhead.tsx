import { Text, View, Image, StyleSheet } from "@react-pdf/renderer";
import { LOGO_SRC } from "./pdf-theme";
import { safeText } from "./pdf-fonts";

/**
 * หัวกระดาษแนวเอกสารราชการ/ISO ที่ report-document.tsx ใช้ — เดิมกล่องโลโก้เป็น 28×28pt
 * ทั้งที่ public/semed-logo.png จริงมีอัตราส่วน 2.5:1 (900×360px) ผลคือ objectFit:"contain"
 * บีบความสูงจริงเหลือแค่ ~11pt (เตี้ยกว่าตัวหนังสือ title ข้าง ๆ) — กล่องนี้ตั้งความกว้าง/สูงตามอัตราส่วนจริง
 *
 * เลขที่เอกสารเป็น "<slug>-<ปปปปดดวว>-<HHmm>" ปี พ.ศ. (ผู้ใช้เลือก 2569-10-18 — เดิมเป็นปี ค.ศ.) สร้างตอนกดออกเอกสาร
 * ไม่ใช่เลขรัน: รายงานสร้างใหม่ได้ทุกครั้งที่กด เลขรันจะพุ่งโดยไม่มีความหมาย ไม่ผูกกับตาราง counter ใน DB
 * (ถ้าต้องการเลขรันต่อเนื่องจริง เช่น -0001, -0002 ต้องเพิ่มตาราง counter ทีหลัง)
 */

export function buildDocNo(slug: string, at: Date = new Date()): string {
  // ใช้ getFullYear/getMonth ตรง ๆ ได้ที่นี่ — ค่านี้ไม่ผูกกับ business logic ใด ๆ เป็นแค่ label
  // อ้างอิงเวลาที่ "กดสร้างเอกสารในเบราว์เซอร์ของผู้ใช้" ซึ่งเป็นเวลาไทยอยู่แล้ว (ต่าง context จาก
  // report-range.ts ที่รันบนเซิร์ฟเวอร์ UTC)
  const y = at.getFullYear() + 543;
  const m = String(at.getMonth() + 1).padStart(2, "0");
  const d = String(at.getDate()).padStart(2, "0");
  const hh = String(at.getHours()).padStart(2, "0");
  const mm = String(at.getMinutes()).padStart(2, "0");
  return `${slug}-${y}${m}${d}-${hh}${mm}`;
}

function buildLetterheadStyles(f: (px: number) => number, ink: string, muted: string, accent: string) {
  return StyleSheet.create({
    row: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
    // flex:1 + minWidth:0 บังคับให้ Yoga คำนวณความกว้างที่ "เหลือจริง" หลังหัก docBox แทนที่จะปล่อยให้
    // Text วัดความกว้างตามเนื้อหาเอง (auto) แล้วล้นทับ docBox ที่วางอยู่ข้าง ๆ — บั๊กที่เจอจริง: ชื่อรายงาน
    // ยาว (เช่น "รายงานตรวจสอบเลย์เอาต์ตาราง PDF (สคริปต์ทดสอบ)") ตัดบรรทัดแล้วบรรทัดที่ 2 พาดทับกล่องเลขที่เอกสาร
    left: { flexDirection: "row", alignItems: "center", flex: 1, minWidth: 0, paddingRight: f(12) },
    // แถบเขียวซ้ายหัวเรื่อง — ตามดีไซน์ใหม่ (Inventory Report.dc.html masthead)
    titleBlock: { flex: 1, minWidth: 0, borderLeftWidth: 3, borderLeftColor: accent, paddingLeft: f(11) },
    // อัตราส่วนจริงของไฟล์โลโก้ 2.5:1 — เดิม 28×28 (เหลือสูงจริง 11pt) แก้ให้ยึดความสูงเป็นหลักแล้วขยายกว้างตาม
    logo: { width: f(95), height: f(38), marginRight: 8, objectFit: "contain" },
    // flexShrink:0 กัน docBox ถูกบีบความกว้างเวลาชื่อรายงานยาวจนแย่งพื้นที่ — คงความกว้างขั้นต่ำเสมอ
    docBox: { borderWidth: 1, borderColor: muted, borderRadius: 6, paddingVertical: 5, paddingHorizontal: 8, minWidth: f(150), flexShrink: 0 },
    docRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 2 },
    docLabel: { fontSize: f(7.5), lineHeight: 1.4, color: muted },
    docValue: { fontSize: f(7.5), lineHeight: 1.4, color: ink, fontWeight: "bold", marginLeft: 6 },
  });
}

export function Letterhead({
  title, org, docNo, generatedAt, showLogo, f, ink, muted, accent,
}: {
  title: string; org?: string; docNo?: string; generatedAt?: string; showLogo?: boolean;
  f: (px: number) => number; ink: string; muted: string; accent?: string;
}) {
  const st = buildLetterheadStyles(f, ink, muted, accent ?? ink);
  return (
    <View style={st.row}>
      <View style={st.left}>
        {showLogo ? (
          // eslint-disable-next-line jsx-a11y/alt-text
          <Image src={LOGO_SRC} style={st.logo} />
        ) : null}
        <View style={st.titleBlock}>
          <Text style={{ fontSize: f(18), fontWeight: "bold", lineHeight: 1.25, color: ink }}>{safeText(title)}</Text>
          {org ? <Text style={{ fontSize: f(9), color: muted, marginTop: 2, lineHeight: 1.4 }}>{safeText(org)}</Text> : null}
        </View>
      </View>
      {docNo || generatedAt ? (
        <View style={st.docBox}>
          {docNo ? (
            <View style={st.docRow}><Text style={st.docLabel}>{safeText("เลขที่เอกสาร")}</Text><Text style={st.docValue}>{safeText(docNo)}</Text></View>
          ) : null}
          {generatedAt ? (
            <View style={st.docRow}><Text style={st.docLabel}>{safeText("ออกเมื่อ")}</Text><Text style={st.docValue}>{safeText(generatedAt)}</Text></View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
