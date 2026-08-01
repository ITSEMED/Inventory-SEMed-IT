/** จำนวนวันที่ค้างมาแล้วนับจากวันที่ยื่นคำร้อง (0 = วันนี้, เทียบกันที่เที่ยงคืนกันปัญหาเวลาในวัน) */
export function pendingRequestAgeDays(createdAt: Date | string, now: Date = new Date()): number {
  const created = typeof createdAt === "string" ? new Date(createdAt) : createdAt;
  const createdStart = new Date(created.getFullYear(), created.getMonth(), created.getDate());
  const nowStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.floor((nowStart.getTime() - createdStart.getTime()) / 86400000);
}

/** ค้างเกินกี่วันถือว่าผิดปกติ ต้องเน้นเป็นพิเศษใน /today */
export const PENDING_REQUEST_STALE_DAYS = 2;
