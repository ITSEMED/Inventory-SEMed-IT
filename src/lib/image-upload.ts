import "server-only";
import sharp from "sharp";

/**
 * ย่อ/บีบอัดรูปก่อนอัปโหลด (ประหยัดพื้นที่ storage) — resize ยาวสุด 1024px + แปลงเป็น WebP q80
 * ข้าม SVG (vector อยู่แล้ว บีบแล้วเสียประโยชน์) และ GIF (อาจเป็นภาพเคลื่อนไหว sharp เข้ารหัส
 * animated→webp ตรงนี้ไม่ได้) ล้มเหลว (ไฟล์แปลก) → คืนต้นฉบับ กันอัปโหลดพัง
 *
 * ใช้ร่วมกับ prepareUpload ใน actions/media.ts (ตรรกะเดียวกัน) — จุดที่ยังไม่ผ่าน media.ts
 * (รูปสินค้าคลัง/โลโก้ซอฟต์แวร์) เรียกฟังก์ชันนี้แทนเพื่อไม่ให้บีบอัดไม่ตรงกัน
 */
export async function compressImage(file: File): Promise<{ buffer: Buffer; contentType: string }> {
  const buffer = Buffer.from(await file.arrayBuffer());
  const type = file.type || "application/octet-stream";
  if (type === "image/svg+xml" || type === "image/gif" || !type.startsWith("image/")) {
    return { buffer, contentType: type };
  }
  try {
    const out = await sharp(buffer)
      .rotate() // เคารพ EXIF orientation ก่อน strip metadata
      .resize(1024, 1024, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
    return { buffer: out, contentType: "image/webp" };
  } catch {
    return { buffer, contentType: type };
  }
}
