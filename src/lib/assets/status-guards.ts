/**
 * ด่านตรวจ "สถานะปัจจุบัน" ก่อนเปลี่ยนสถานะอุปกรณ์ — โมดูลบริสุทธิ์ (ไม่มี "use server" / prisma)
 * ใช้ร่วมกันระหว่าง actions/assets.ts และ actions/repairs.ts
 *
 * ทำไมต้องมี: action เปลี่ยนสถานะเดิมหลายตัวไม่ดูสถานะปัจจุบันเลย ผลที่เจอจริง:
 * - กด "ส่งซ่อม" ซ้ำ → repair_out ซ้อนสองแถว · ปลดระวาง/สูญหายซ้ำ → แถว retire/lost พองหน้า /defects
 * - เบิกเครื่องที่อยู่ระหว่างซ่อม → สถานะกลายเป็น active แล้วตอนรับคืน closeRepair ข้าม repair_in
 *   (มันดู asset.status === "repair" เป็นสัญญาณว่าเครื่องถูกส่งไปจริง)
 * - เปิดใบซ่อมกับเครื่องที่ปลดระวาง/สูญหาย/โอนออกไปแล้ว → ใบซ่อมของเครื่องที่ไม่อยู่ในองค์กร
 */

/** สถานะที่เครื่อง "ไม่อยู่ในมือองค์กรแล้ว" (ปลดระวาง/สูญหาย/โอนออก) */
export const GONE_ASSET_STATUSES = ["retired", "lost", "transferred"] as const;

export function isGoneAssetStatus(status: string): boolean {
  return (GONE_ASSET_STATUSES as readonly string[]).includes(status);
}

const GONE_LABEL: Record<string, string> = { retired: "ปลดระวาง", lost: "สูญหาย", transferred: "โอนออกนอกองค์กร" };

/** เปิดใบซ่อม — ห้ามกับเครื่องที่ไม่อยู่ในองค์กรแล้ว */
export function openRepairBlockedReason(status: string): string | null {
  if (isGoneAssetStatus(status)) return `เครื่องนี้${GONE_LABEL[status]}ไปแล้ว — เปิดใบซ่อมไม่ได้`;
  return null;
}

/** เบิก/โอนให้ผู้ใช้ — ห้ามกับเครื่องที่อยู่ระหว่างซ่อม (ต้องรับคืนจากซ่อมก่อน) */
export function issueBlockedReason(status: string): string | null {
  if (status === "repair") return "เครื่องนี้อยู่ระหว่างซ่อม — รับคืนจากซ่อมก่อนจึงจะเบิกได้";
  return null;
}

/** คืนเข้าคลัง — ห้ามกับเครื่องที่อยู่ระหว่างซ่อม และไม่ลงประวัติซ้ำถ้าอยู่คลังเดียวกันแล้ว */
export function returnBlockedReason(a: { status: string; assignedTo: number | null; location: string | null }, toLocation: string): string | null {
  if (a.status === "repair") return "เครื่องนี้อยู่ระหว่างซ่อม — ใช้ปุ่ม \"รับกลับ\" จากซ่อมแทน";
  if (a.status === "spare" && a.assignedTo == null && (a.location ?? "") === toLocation) return `เครื่องนี้อยู่ใน ${toLocation} อยู่แล้ว`;
  return null;
}

/** ส่งซ่อมแบบไม่เปิดใบ (sendToRepair) — ห้ามซ้ำ และห้ามกับเครื่องที่ไม่อยู่ในองค์กร */
export function sendToRepairBlockedReason(status: string): string | null {
  if (status === "repair") return "เครื่องนี้อยู่ระหว่างซ่อมอยู่แล้ว";
  return openRepairBlockedReason(status);
}

/** รับกลับจากซ่อม (กรณีไม่มีใบซ่อมค้าง) — ต้องอยู่สถานะซ่อมจริงเท่านั้น */
export function returnFromRepairBlockedReason(status: string): string | null {
  if (status !== "repair") return "เครื่องนี้ไม่ได้อยู่ระหว่างซ่อม";
  return null;
}

/**
 * แผนเปลี่ยนสถานะหลายเครื่อง (bulkChangeStatus)
 * - `error` = ปฏิเสธทั้งชุด (ไม่ทำครึ่ง ๆ — เหมือนด่านคอมพิวเตอร์ที่มีอยู่เดิม)
 * - `targets` = เครื่องที่จะเปลี่ยนจริง (ข้ามเครื่องที่อยู่สถานะนั้นอยู่แล้ว ไม่ลง movement ซ้ำ)
 */
export function planBulkStatusChange(
  assets: { id: number; assetId: string; status: string; hasOpenTicket: boolean }[],
  target: string,
): { error: string | null; targets: number[] } {
  if (target === "active") return { error: "ตั้งสถานะ active เป็นกลุ่มไม่ได้ — ใช้การเบิกทีละเครื่อง", targets: [] };
  if (target === "transferred") return { error: "สถานะ \"โอนออก\" ตั้งได้จากปุ่ม \"โอนออก\" ทีละเครื่องเท่านั้น", targets: [] };
  const withTicket = assets.filter((a) => a.hasOpenTicket);
  if (withTicket.length > 0) {
    const list = withTicket.slice(0, 5).map((a) => a.assetId).join(", ");
    const more = withTicket.length > 5 ? ` และอีก ${withTicket.length - 5} เครื่อง` : "";
    return {
      error: `มี ${withTicket.length} เครื่องที่มีใบซ่อมเปิดอยู่ (${list}${more}) — รับคืนหรือยกเลิกใบซ่อมก่อน ไม่ได้เปลี่ยนสถานะเครื่องใดเลย`,
      targets: [],
    };
  }
  return { error: null, targets: assets.filter((a) => a.status !== target).map((a) => a.id) };
}
