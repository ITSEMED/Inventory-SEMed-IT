/** ชื่อไฟล์ที่เบราว์เซอร์ดาวน์โหลดให้ — ตัดนามสกุลเดิมและอักขระที่ Windows/macOS ใช้ในชื่อไฟล์ไม่ได้ */
const BAD = /[\\/:*?"<>|\u0000-\u001f]+/g;

export function baseName(name: string): string {
  return name.replace(/\.(pdf|jpe?g|png|webp|zip)$/i, "").replace(BAD, "-").replace(/-{2,}/g, "-").replace(/^[-.\s]+|[-.\s]+$/g, "").slice(0, 120);
}

export function outputName(name: string, ext: string): string {
  return `${baseName(name) || "เอกสาร"}.${ext}`;
}

/** ไฟล์ต่อหน้า (แยกทุกหน้า · PDF เป็นรูป): เติมศูนย์ให้เรียงตามชื่อถูกในโฟลเดอร์ */
export function pageFileName(name: string, page: number, total: number, ext: string): string {
  const width = Math.max(2, String(total).length);
  return `${baseName(name) || "เอกสาร"}-p${String(page).padStart(width, "0")}.${ext}`;
}
