/** ลายเซ็นจากฟอร์มสาธารณะส่งมาเป็น data URL ของ PNG — เดิม decode base64 อะไรก็ได้แล้วเก็บเป็น image/png
 *  โดยไม่ตรวจเนื้อไฟล์และไม่จำกัดขนาด (ไฟล์นั้นถูกส่งต่อเข้า pdf-lib ตอนพิมพ์ใบ) · คืน null = ไม่รับ */
export const MAX_SIGNATURE_BYTES = 300 * 1024;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export function parseSignaturePng(dataUrl: string | null | undefined): Buffer | null {
  const prefix = "data:image/png;base64,";
  if (!dataUrl?.startsWith(prefix)) return null;
  const b64 = dataUrl.slice(prefix.length);
  if (b64.length > Math.ceil((MAX_SIGNATURE_BYTES * 4) / 3) + 4) return null;
  const buf = Buffer.from(b64, "base64");
  if (buf.length < PNG_MAGIC.length || buf.length > MAX_SIGNATURE_BYTES) return null;
  return PNG_MAGIC.every((b, i) => buf[i] === b) ? buf : null;
}
