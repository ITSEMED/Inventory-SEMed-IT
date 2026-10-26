/**
 * หน้ารวม /tools/pdf: ดูไฟล์ที่ผู้ใช้วางแล้วเดาว่าน่าจะใช้เครื่องมือไหน — เดาไม่ได้ (ปนกัน/ชนิดที่ไม่รองรับ) คืน null
 * PDF หลายไฟล์ = รวมไฟล์ · รูปล้วน = รูปเป็น PDF · PDF ไฟล์เดียว = จัดหน้า (หน้ารวมบอกว่าจะดึงบางหน้าก็ได้)
 */
import type { PdfToolKey } from "./tools";

export const isPdfFile = (f: { name: string; type: string }) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);
export const isImageFile = (f: { name: string; type: string }) => f.type.startsWith("image/") || /\.(jpe?g|png|webp)$/i.test(f.name);

export function guessTool(files: readonly { name: string; type: string }[]): PdfToolKey | null {
  if (files.length === 0) return null;
  if (files.every(isPdfFile)) return files.length > 1 ? "merge" : "organize";
  if (files.every(isImageFile)) return "images";
  return null;
}
