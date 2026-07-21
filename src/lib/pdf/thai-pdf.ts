import { jsPDF } from "jspdf";
import autoTable, { type UserOptions } from "jspdf-autotable";

/**
 * ตัวช่วยสร้าง PDF ที่รองรับภาษาไทย
 * jsPDF ฝังแต่ฟอนต์ Latin มาให้ → ถ้าไม่ addFont ฟอนต์ไทย ตัวอักษรไทยจะกลายเป็นสี่เหลี่ยม
 * เราฝัง Sarabun (OFL, ฟอนต์เอกสารไทยมาตรฐาน อ่านง่ายในงานพิมพ์) จาก /public/fonts
 * โหลดฟอนต์ครั้งแรกครั้งเดียวแล้ว cache ไว้ (โหลดตอนกดปุ่มเท่านั้น ไม่ถ่วง bundle หลัก)
 */

export const THAI_FONT = "Sarabun";

let cachedRegular: string | null = null;
let cachedBold: string | null = null;

/** อ่านไฟล์ฟอนต์ → base64 (chunked กัน call-stack overflow กับไฟล์ใหญ่) */
async function fetchFontBase64(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`โหลดฟอนต์ไม่สำเร็จ (${res.status}): ${url}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** สร้าง jsPDF (A4) พร้อมฟอนต์ไทยติดตั้งแล้ว — ตั้ง default เป็น Sarabun normal */
export async function createThaiPdf(orientation: "p" | "l" = "p"): Promise<jsPDF> {
  if (!cachedRegular || !cachedBold) {
    const [reg, bold] = await Promise.all([
      fetchFontBase64("/fonts/Sarabun-Regular.ttf"),
      fetchFontBase64("/fonts/Sarabun-SemiBold.ttf"),
    ]);
    cachedRegular = reg;
    cachedBold = bold;
  }
  const doc = new jsPDF({ orientation, unit: "mm", format: "a4" });
  doc.addFileToVFS("Sarabun-Regular.ttf", cachedRegular);
  doc.addFont("Sarabun-Regular.ttf", THAI_FONT, "normal");
  doc.addFileToVFS("Sarabun-SemiBold.ttf", cachedBold);
  doc.addFont("Sarabun-SemiBold.ttf", THAI_FONT, "bold");
  doc.setFont(THAI_FONT, "normal");
  return doc;
}

export { autoTable };
export type { UserOptions };
