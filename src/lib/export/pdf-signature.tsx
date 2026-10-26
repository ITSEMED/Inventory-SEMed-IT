import { Text, View, Image, StyleSheet } from "@react-pdf/renderer";
import type { FormAccentPalette } from "./pdf-theme";
import { safeText } from "./pdf-fonts";

/**
 * บล็อกลายเซ็นที่ใช้ร่วมกันใน form-document.tsx — 4 สถานะ:
 *
 * 1. ยังไม่มีใครเซ็น (mode ไม่ระบุ/"blank") — เส้นตรงเปล่า (วาดด้วย View ไม่ใช่ Text ดูหมายเหตุด้านล่าง)
 * 2. "eapproval" — กรอบอนุมัติอิเล็กทรอนิกส์: QR (ถ้ามี) + ชื่อ + ตำแหน่ง + วันเวลา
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
 *
 * ⚠️ เดิมเส้น "ลงชื่อ" ของโหมด blank เป็น <Text> ยาว 48 ตัวอักษรที่มี borderTopWidth ในตัวเอง — ถ้า
 * ข้อความไม่ตัดบรรทัดตามที่คาด เส้นจะวาดยาวเกินความกว้างคอลัมน์จริงแล้วทาบเข้าคอลัมน์ข้างเคียง (เจอจริง
 * ในหน้าใบยืม/ใบรับแจ้ง) ตอนนี้เปลี่ยนเป็นเส้นที่วาดด้วย <View style={{borderTopWidth}}> ล้วน — ไม่มี
 * ข้อความอยู่ในเส้นเดียวกันอีก จึงไม่มีทางล้นขอบคอลัมน์ตัวเองได้
 */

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

// ขนาดตัวอักษรในช่องเซ็น — ยึดเนื้อหาหลักของฟอร์ม (form-document.tsx fvalue/td = 10.5pt Sarabun
// ≈ TH Sarabun 14pt ใน Word ที่ผู้ใช้ใช้จริง) ชื่อใหญ่กว่าเนื้อหาแค่นิดเดียวพอให้เด่น
// 2569-09-23: เดิม 15/12/10 — ขยายตามตอนเนื้อหาเคยเป็น 14pt (2569-08-21) แต่พอเนื้อหาถูกลดกลับเป็น
// 10.5pt ไม่มีใครย่อตรงนี้ตาม ชื่อใต้เส้นเซ็นเลยพิมพ์ออกมาเท่า Word ~20pt ใหญ่กว่าทุกอย่างในหน้า
// และชื่อยาว ๆ ตัดบรรทัดเบียดบรรทัดวันที่ — ผู้ใช้ขอให้ "ไม่ใหญ่เกิน ไม่ทับกัน เว้นช่องเป็นระเบียบ"
const NAME_SIZE = 11;
const ROLE_SIZE = 10.5;
const META_SIZE = 9.5;

function buildStyles(ink: string, muted: string, line: string, accent?: FormAccentPalette) {
  // accent ไม่ใส่ (ค่าเริ่มต้นของฟอร์มส่วนใหญ่) = กรอบอนุมัติ/เส้นเซ็นเหมือนเดิมทุกจุด ไม่เปลี่ยนอะไร
  const approvalBorder = accent?.accent ?? line;
  const approvalBg = accent?.accentSoft;
  const approvalText = accent?.accentDark ?? ink;
  return StyleSheet.create({
    // แต่ละคอลัมน์เป็น View อิสระ — เส้น/กรอบของคอลัมน์หนึ่งอยู่ในกรอบเขตของ View ตัวเองเท่านั้น
    // ทาบข้ามไปคอลัมน์ข้างเคียงไม่ได้
    col: { flex: 1, borderTopWidth: 1, borderTopColor: line, paddingTop: 7, paddingHorizontal: 4, flexDirection: "column", alignItems: "center" },
    role: { fontSize: ROLE_SIZE, fontWeight: "bold", textAlign: "center" },
    // 2569-10-26: ทุกคอลัมน์แบ่งเป็นช่องสูงคงที่เรียงเหมือนกัน (พื้นที่เซ็น → ชื่อ → บรรทัดย่อย → วันที่)
    // เดิมจัดเนื้อหากึ่งกลางแนวตั้ง คอลัมน์ที่มีบรรทัดมากกว่าจึงดันเส้นเซ็นสูงกว่าคอลัมน์ข้าง ๆ (เส้นเซ็น
    // ผู้ขอเบิกกับผู้รับของบนใบเบิกอยู่คนละระดับ) — ตอนนี้เส้นเซ็นชิดก้นพื้นที่เซ็นเสมอ และ SignatureRows
    // เติมบรรทัดว่างให้ทุกคอลัมน์ในแถวมีจำนวนบรรทัดย่อยเท่ากัน
    signArea: { minHeight: SIGN_AREA, width: "100%", alignItems: "center", justifyContent: "flex-end", paddingTop: 4 },
    sigImage: { width: 92, height: 34, objectFit: "contain", marginBottom: 4 },
    // มี accent = เส้นประ (ตามดีไซน์ใหม่), ไม่มี = เส้นตรงทึบเดิม — ยังเป็น View ล้วนเหมือนเดิม (ดูคอมเมนต์
    // บนไฟล์เรื่องบั๊กเส้นล้นคอลัมน์เดิม) แค่เปลี่ยน borderStyle จึงไม่เสี่ยงบั๊กเดิมกลับมา
    lineRule: { borderTopWidth: 1, borderTopColor: ink, borderStyle: accent ? "dotted" : "solid", width: "80%", marginBottom: 2 },
    name: { textAlign: "center", fontSize: NAME_SIZE, lineHeight: 1.45, color: ink, width: "100%", minHeight: NAME_SLOT, marginTop: 3 },
    sub: { textAlign: "center", fontSize: META_SIZE, lineHeight: 1.45, color: muted, width: "100%", minHeight: META_SLOT, marginTop: 2 },
    // กรอบอนุมัติ: QR ซ้าย (20 มม. — 36pt เดิมเล็กเกินจะสแกนติดหลังพิมพ์/ถ่ายสำเนา) ข้อความขวา
    // ไม่มี QR = ข้อความกึ่งกลางเต็มกรอบเหมือนเดิม
    // padding/gap แคบ + ชื่อ 10pt: คอลัมน์ 3 ช่องเหลือที่ข้าง QR ราว 85pt ชื่อ-นามสกุลทั่วไปจะได้อยู่บรรทัดเดียว
    approvalBox: { borderWidth: accent ? 1.5 : 1, borderColor: approvalBorder, backgroundColor: approvalBg, borderRadius: accent ? 8 : 4, padding: 5, width: "100%", flexDirection: "row", alignItems: "center", gap: 5 },
    approvalText: { flex: 1 },
    approvalLabel: { fontSize: 8.5, lineHeight: 1.45, fontWeight: "bold", color: accent ? approvalText : undefined },
    // lineHeight 1.5 — 1.3 เดิมทำให้ชื่อตัวหนาซ้อนกับบรรทัดตำแหน่ง (สระบน/ล่างของไทยชนกัน)
    approvalName: { fontSize: 10, lineHeight: 1.5, fontWeight: "bold", color: accent ? approvalText : ink, marginTop: 1 },
    approvalRow: { fontSize: 8.5, lineHeight: 1.5, color: accent ? approvalText : muted },
    qr: { width: QR_SIZE, height: QR_SIZE },
  });
}

/** ความสูงพื้นที่เซ็น (pt) — พอให้เซ็นด้วยปากกาจริง และพอใส่กรอบอนุมัติที่มี QR 20 มม. */
const SIGN_AREA = 92;
/** 57pt ≈ 20 มม. — ขนาดต่ำสุดที่สแกนติดเสมอหลังพิมพ์เลเซอร์/ถ่ายสำเนา */
const QR_SIZE = 57;
const NAME_SLOT = NAME_SIZE * 1.45;
const META_SLOT = META_SIZE * 1.45;

/** subRows = จำนวนบรรทัดย่อย (lines) ที่ทุกคอลัมน์ในแถวเดียวกันต้องมี — SignatureRows คำนวณให้ ไม่ใส่ = เท่าที่บล็อกนี้มี */
export function SignatureBlock({ sig, ink, muted, line, accent, subRows }: { sig: SignatureBlockData; ink: string; muted: string; line: string; accent?: FormAccentPalette; subRows?: number }) {
  const st = buildStyles(ink, muted, line, accent);
  const mode = sig.mode ?? "blank";
  const isApproval = mode === "eapproval" || mode === "receipt";
  const own = isApproval ? [] : (sig.lines ?? []);
  const padRows = Math.max(0, (subRows ?? own.length) - own.length);

  return (
    <View style={isApproval ? [st.col, { paddingHorizontal: 0 }] : st.col}>
      <Text style={st.role}>{safeText(sig.role)}</Text>
      <View style={st.signArea}>
        {sig.signatureImageUrl ? (
          // eslint-disable-next-line jsx-a11y/alt-text
          <Image src={sig.signatureImageUrl} style={st.sigImage} />
        ) : null}
        {isApproval ? (
          // เลขที่เอกสารไม่พิมพ์ในกรอบแล้ว (2569-10-26) — มีอยู่ที่หัวกระดาษ และ QR ชี้ไปหน้าตรวจสอบของใบนี้อยู่แล้ว
          <View style={st.approvalBox}>
            {sig.qrDataUrl ? (
              // eslint-disable-next-line jsx-a11y/alt-text
              <Image src={sig.qrDataUrl} style={st.qr} />
            ) : null}
            <View style={sig.qrDataUrl ? st.approvalText : [st.approvalText, { alignItems: "center" }]}>
              {/* ✓ เดิมไม่เคยขึ้นบนกระดาษ — Sarabun ไม่มีกลีฟนี้ (ดูกติกาใน CLAUDE.md หมวดฟอร์มขอสิทธิ์) จึงเอาออก */}
              <Text style={st.approvalLabel}>{safeText(mode === "receipt" ? "รับแจ้งเข้าระบบแล้ว" : "อนุมัติอิเล็กทรอนิกส์")}</Text>
              <Text style={st.approvalName}>{safeText(sig.nameValue ?? "-")}</Text>
              {sig.jobTitle ? <Text style={st.approvalRow}>{safeText(sig.jobTitle)}</Text> : null}
              {sig.signedAt ? <Text style={st.approvalRow}>{safeText(sig.signedAt)}</Text> : null}
            </View>
          </View>
        ) : (
          <View style={st.lineRule} />
        )}
      </View>
      {isApproval ? (
        <Text style={st.name}>{safeText(sig.qrDataUrl ? "สแกน QR เพื่อตรวจสอบ" : " ")}</Text>
      ) : (
        <Text style={st.name}>{safeText(`( ${sig.nameValue || "..............................."} )`)}</Text>
      )}
      {own.map((ln, li) => (
        <Text key={li} style={st.sub}>{safeText(`${ln.label} ${ln.value || "..............................."}`)}</Text>
      ))}
      {Array.from({ length: padRows }).map((_, pi) => (
        <Text key={`pad-${pi}`} style={st.sub}>{" "}</Text>
      ))}
      <Text style={st.sub}>{safeText(isApproval ? " " : "วันที่ ........./........./.............")}</Text>
    </View>
  );
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/** จำนวนคอลัมน์ต่อแถว — หารลงตัวพอดี ไม่ปล่อยให้แถวสุดท้ายเหลือ 1 ช่องโดดเดี่ยว
 *
 *  ⚠️ เดิมคืน 3 สำหรับทุกจำนวนตั้งแต่ 4 ขึ้นไป ซึ่ง **ขัดกับเจตนาที่เขียนไว้เองตรงนี้**: 4 ช่องจะได้
 *  3+1 คือมีช่องสุดท้ายโดดเดี่ยวมุมซ้ายพร้อมเส้นคาดสั้น ๆ เหนือหัว (เจอจริงบนใบซ่อมและใบจัดซื้อซึ่งมี
 *  4 ช่องเท่ากัน — แก้ 2569-09-18) · 4 → 2+2 · 5 → 3+2 · 6 → 3+3 (ใบยืม) */
function columnsPerRow(count: number): number {
  if (count <= 3) return Math.max(count, 1);
  if (count === 4) return 2;
  return 3;
}

/**
 * แถวช่องเซ็นทั้งหมดของเอกสาร — chunk เป็นแถว ๆ ใน JS แทนการพึ่ง flexWrap+% (ต้นเหตุ bug คอลัมน์ไม่
 * เท่ากันเดิม) แต่ละคอลัมน์ใช้ flex:1 ธรรมดาในแถวที่มีจำนวนแน่นอน — ไม่มี % ที่ต้อง resolve ข้าม parent
 * ที่ไม่มีขนาดชัดเจนอีกเลย แถวสุดท้ายที่ไม่เต็มจะเติม spacer flex:1 กันกล่องสุดท้ายยืดกว้างผิดสัดส่วน
 */
export function SignatureRows({ signatures, ink, muted, line, accent }: { signatures: SignatureBlockData[]; ink: string; muted: string; line: string; accent?: FormAccentPalette }) {
  if (signatures.length === 0) return null;
  const perRow = columnsPerRow(signatures.length);
  const rows = chunk(signatures, perRow);
  // marginBottom — บรรทัด "วันที่" แถวสุดท้ายเคยชิดเส้นท้ายกระดาษ (footer เป็น absolute ทับขอบล่างของ
  // พื้นที่เนื้อหาพอดี) เว้นระยะไว้ให้ไม่เบียดกัน
  return (
    <View style={{ marginBottom: 10 }}>
      {rows.map((row, ri) => (
        <View key={ri} style={{ flexDirection: "row", gap: 16, marginTop: 14 }} wrap={false}>
          {row.map((sig, ci) => (
            <SignatureBlock key={ci} sig={sig} ink={ink} muted={muted} line={line} accent={accent} subRows={Math.max(0, ...row.map((s) => (s.mode === "eapproval" || s.mode === "receipt" ? 0 : (s.lines?.length ?? 0))))} />
          ))}
          {Array.from({ length: perRow - row.length }).map((_, pi) => (
            <View key={`pad-${pi}`} style={{ flex: 1 }} />
          ))}
        </View>
      ))}
    </View>
  );
}
