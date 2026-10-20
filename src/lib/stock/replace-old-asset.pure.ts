/**
 * กติกาตั้งสถานะ "ของเก่า" ตอนเบิกของใหม่ทดแทน (เสีย → retired · หาย → lost) — ใช้กฎชุดเดียวกับ
 * ปุ่มปลดระวาง/แจ้งสูญหายที่หน้าอุปกรณ์ (retireAsset / markAssetLost / transferOutAsset ใน actions/assets.ts)
 *
 * เดิมทางนี้ตั้งสถานะทับไปเลยโดยไม่ดูสถานะปัจจุบัน: เครื่องที่โอนออกนอกองค์กรไปแล้วกลับมาเป็น "ชำรุด",
 * เครื่องที่ใบซ่อมยังเปิดอยู่ถูกปลดระวางทั้งที่อยู่ร้านซ่อม และคอมพิวเตอร์ถูกปลดระวางโดยไม่มีบันทึก
 * การล้างข้อมูล (AssetDisposal) ที่ retireAsset บังคับ — ทางนี้ไม่มีช่องกรอกวิธีล้างข้อมูล จึงบล็อกไว้
 * แล้วให้ไปปลดระวางที่หน้าอุปกรณ์แทน
 *
 * คืนข้อความเหตุผล หรือ null ถ้าตั้งสถานะได้
 */
export function oldAssetDispositionBlockReason(
  old: { assetId: string; status: string; isComputer: boolean; hasOpenRepairTicket: boolean },
  disposition: "retired" | "lost",
): string | null {
  const ref = `ของเก่า ${old.assetId}`;
  if (old.status === "transferred") return `${ref} ถูกโอนออกนอกองค์กรไปแล้ว — ตั้งเป็นชำรุด/สูญหายไม่ได้`;
  if (old.status === "retired") return `${ref} ถูกปลดระวางไปแล้ว — เลือกรูปแบบ "เบิกใหม่" แทน`;
  if (old.status === "lost") return `${ref} ถูกแจ้งสูญหายไปแล้ว — เลือกรูปแบบ "เบิกใหม่" แทน`;
  if (old.hasOpenRepairTicket) return `${ref} มีใบซ่อมเปิดอยู่ — ปิดใบซ่อมก่อน หรือเลือกรูปแบบ "เบิกใหม่" แทน`;
  if (disposition === "retired" && old.isComputer) {
    return `${ref} เป็นคอมพิวเตอร์ — ต้องปลดระวางที่หน้าอุปกรณ์ (กรอกวิธีล้างข้อมูล) แล้วเลือกรูปแบบ "เบิกใหม่"`;
  }
  return null;
}
