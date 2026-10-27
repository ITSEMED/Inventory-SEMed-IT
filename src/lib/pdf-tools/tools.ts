/**
 * รายการเครื่องมือ PDF (/tools/pdf) — แหล่งเดียวของหน้ารวม แถบลิงก์บนหน้าเครื่องมือ และเมนู
 * spec: docs/superpowers/specs/2026-10-26-it-tools-wave1-design.md · handoff: docs/handoff-pdf-tools.md
 */
export type PdfToolKey = "merge" | "images" | "to-image" | "organize" | "split" | "watermark" | "sign" | "redact";

export const PDF_TOOL_GROUPS = ["รวม · แปลง", "จัดหน้า", "ใส่ลงบนหน้า"] as const;

export const PDF_TOOLS: { key: PdfToolKey; group: 0 | 1 | 2; name: string; what: string; example: string }[] = [
  { key: "merge", group: 0, name: "รวมไฟล์", what: "หลาย PDF → ไฟล์เดียว เรียงลำดับไฟล์ได้", example: "เช่น รวมใบเสนอราคา 3 ร้านแนบใบขอซื้อ" },
  { key: "images", group: 0, name: "รูปเป็น PDF", what: "รูป JPG/PNG → PDF หน้าละรูป พอดีรูปหรือ A4", example: "เช่น รูปใบเสร็จหรือใบรับประกันที่ถ่ายจากมือถือ" },
  { key: "to-image", group: 0, name: "PDF เป็นรูป", what: "แต่ละหน้า → JPG/PNG", example: "เช่น ส่งหน้าใบเสนอราคาเป็นรูปทาง LINE" },
  { key: "organize", group: 1, name: "จัดหน้า", what: "สลับลำดับ หมุน ลบหน้า ของไฟล์เดียว", example: "เช่น หมุนหน้าที่สแกนกลับหัว ลบหน้าว่าง" },
  { key: "split", group: 1, name: "แยก / ดึงหน้า", what: "เอาเฉพาะบางหน้า หรือแยกทุกหน้าเป็นไฟล์ละหน้า", example: "เช่น ดึงหน้าสเปกเครื่องออกจากแคตตาล็อก 40 หน้า" },
  { key: "watermark", group: 2, name: "ลายน้ำ + เลขหน้า", what: "ลายน้ำภาษาไทย เลขหน้า หัวกระดาษ", example: "เช่น ประทับ \"สำเนา\" ก่อนส่งให้ร้าน" },
  { key: "sign", group: 2, name: "ลายเซ็น / ตรา", what: "วาดลายเซ็นหรือวางรูปตราลงบนหน้า", example: "เช่น เซ็นรับของในใบส่งของที่ร้านส่งมาเป็น PDF" },
  { key: "redact", group: 2, name: "ปิดทับข้อมูล", what: "ปิดข้อมูลส่วนบุคคลแบบลบออกจริง", example: "เช่น ปิดเลขบัตรประชาชนก่อนส่งเอกสารออกนอกองค์กร" },
];

export const pdfToolHref = (key: PdfToolKey) => `/tools/pdf/${key}`;

/** ไฟล์รวมเกินนี้ขึ้นเตือนว่าเครื่องอาจช้า (ทำในหน่วยความจำของเบราว์เซอร์ทั้งหมด) */
export const PDF_WARN_BYTES = 150 * 1024 * 1024;
