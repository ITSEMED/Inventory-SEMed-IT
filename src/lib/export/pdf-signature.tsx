import { Text, View, Image, StyleSheet } from "@react-pdf/renderer";

/**
 * บล็อกลายเซ็นที่ใช้ร่วมกันใน form-document.tsx — 4 สถานะ:
 *
 * 1. ยังไม่มีใครเซ็น (mode ไม่ระบุ/"blank") — เส้นประเปล่าแบบเดิม ".........."
 * 2. "eapproval" — กรอบอนุมัติอิเล็กทรอนิกส์: ชื่อ + ตำแหน่ง + วันเวลา + เลขที่เอกสาร (+ QR ถ้ามี)
 *    ใช้กับผู้อนุมัติที่กดปุ่มอนุมัติในระบบ ตรวจสอบย้อนหลังได้จาก QR → หน้า track โดยไม่ต้องพึ่งภาพ
 *    ลายเซ็นที่ก็อปปี้ไปแปะที่อื่นได้ (PDF สร้างฝั่งเบราว์เซอร์ผู้ใช้ ใครเปิดเอกสารก็ดึงรูปได้)
 * 3. "receipt" — เหมือน eapproval แต่คำว่า "อนุมัติ" ผิด ใช้กับใบรับแจ้ง (ticket) ที่ยืนยันแค่ว่า
 *    "มีคนแจ้งเข้าระบบจริง" ไม่ใช่การอนุมัติอะไร — ไม่มีสถานะให้อนุมัติในระบบ Ticket เลย
 * 4. signatureImageUrl มีค่า — แปะภาพลายเซ็นจริงเหนือกรอบ eapproval เสมอ (ไม่ใช่แทนกัน) เปิดใช้ได้
 *    ผ่าน setting เท่านั้น (ค่าเริ่มต้นปิด) ดู AppSetting: approval_signature_show_image
 *
 * ลายเซ็นสดต่อรายการ (ผู้ยืม/ผู้รับมอบ/ผู้รับคืน จาก SignaturePad) ไม่ผ่านคอมโพเนนต์นี้ — ใช้
 * signatureImageUrl ตรง ๆ ผ่าน mode "blank" + prop นี้เพราะเซ็นครั้งเดียวใช้ครั้งเดียว ไม่ใช่ภาพ
 * ประจำตัวที่ถูกใช้ซ้ำ จึงไม่มีความเสี่ยงแบบเดียวกับลายเซ็นผู้อนุมัติ
 */

const DOTS = "................................................";

export type SignatureBlockData = {
  role: string;
  mode?: "blank" | "eapproval" | "receipt";
  nameValue?: string;
  jobTitle?: string | null;
  lines?: { label: string; value?: string }[];
  signedAt?: string;
  docNo?: string;
  qrDataUrl?: string;
  /** URL รูปลายเซ็น (signed URL อายุสั้นจาก Storage) — เปิดใช้ผ่าน setting เท่านั้น */
  signatureImageUrl?: string;
};

function buildStyles(ink: string, muted: string, line: string) {
  return StyleSheet.create({
    col: { flex: 1 },
    role: { fontSize: 9.5, fontWeight: "bold", marginBottom: 6 },
    sigImage: { width: 90, height: 32, objectFit: "contain", alignSelf: "center", marginBottom: 2 },
    dottedLine: { borderTopWidth: 1, borderTopColor: ink, paddingTop: 3, textAlign: "center", fontSize: 8.5, color: muted, marginTop: 16 },
    sub: { textAlign: "center", fontSize: 8, color: muted, marginTop: 2 },
    approvalBox: { borderWidth: 1, borderColor: line, borderRadius: 3, padding: 6, marginTop: 2 },
    approvalHead: { flexDirection: "row", alignItems: "center", marginBottom: 3 },
    approvalCheck: { fontSize: 8, color: "#15803d", fontWeight: "bold", marginRight: 4 },
    approvalLabel: { fontSize: 7.5, fontWeight: "bold" },
    approvalRow: { fontSize: 7.5, color: muted, marginTop: 1 },
    qr: { width: 34, height: 34 },
  });
}

export function SignatureBlock({ sig, ink, muted, line }: { sig: SignatureBlockData; ink: string; muted: string; line: string }) {
  const st = buildStyles(ink, muted, line);
  const mode = sig.mode ?? "blank";

  return (
    <View style={st.col}>
      <Text style={st.role}>{sig.role}</Text>

      {sig.signatureImageUrl ? (
        // eslint-disable-next-line jsx-a11y/alt-text
        <Image src={sig.signatureImageUrl} style={st.sigImage} />
      ) : null}

      {mode === "eapproval" || mode === "receipt" ? (
        <View style={st.approvalBox}>
          <View style={st.approvalHead}>
            <Text style={st.approvalCheck}>✓</Text>
            <Text style={st.approvalLabel}>{mode === "receipt" ? "รับแจ้งเข้าระบบแล้ว" : "อนุมัติอิเล็กทรอนิกส์"}</Text>
          </View>
          <Text style={[st.approvalRow, { color: ink, fontWeight: "bold" }]}>{sig.nameValue ?? "-"}</Text>
          {sig.jobTitle ? <Text style={st.approvalRow}>{sig.jobTitle}</Text> : null}
          {sig.signedAt ? <Text style={st.approvalRow}>{sig.signedAt}</Text> : null}
          {sig.docNo ? <Text style={st.approvalRow}>{sig.docNo}</Text> : null}
          {sig.qrDataUrl ? (
            <View style={{ alignItems: "center", marginTop: 4 }}>
              {/* eslint-disable-next-line jsx-a11y/alt-text */}
              <Image src={sig.qrDataUrl} style={st.qr} />
            </View>
          ) : null}
        </View>
      ) : (
        <>
          <Text style={st.dottedLine}>ลงชื่อ {DOTS}</Text>
          <Text style={st.sub}>( {sig.nameValue || DOTS} )</Text>
          {(sig.lines ?? []).map((ln, li) => (
            <Text key={li} style={st.sub}>{ln.label} {ln.value || "..............................."}</Text>
          ))}
          <Text style={st.sub}>วันที่ ........./........./.............</Text>
        </>
      )}
    </View>
  );
}
