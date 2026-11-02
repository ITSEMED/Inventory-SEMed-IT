export type ViewerImage = { src: string; name: string | null };

type ViewerFile = string | { url?: string | null; fileName?: string | null; contentType?: string | null };

/** คัดเฉพาะไฟล์ที่เป็นรูปจากรายการไฟล์แนบ สำหรับเลื่อนดูใน popup — PDF และไฟล์อื่นยังเปิดแท็บใหม่ตามเดิม
 *  ใบที่ไม่เก็บ contentType (เช่น คำร้องเก็บแค่ URL) ดูจากนามสกุลแทน โดยตัด query ของ signed URL ออกก่อน */
export function viewerImages(files: ViewerFile[]): ViewerImage[] {
  const out: ViewerImage[] = [];
  for (const f of files) {
    const file = typeof f === "string" ? { url: f } : f;
    if (!file.url) continue;
    const isImage = file.contentType
      ? file.contentType.startsWith("image/")
      : !/\.pdf$/i.test(file.fileName ?? file.url.split("?")[0]);
    if (isImage) out.push({ src: file.url, name: file.fileName ?? null });
  }
  return out;
}

/** กดซ้ำเกินรูปสุดท้ายแล้ววนกลับรูปแรก และกลับกัน */
export function wrapIndex(index: number, length: number): number {
  return length > 0 ? ((index % length) + length) % length : 0;
}
