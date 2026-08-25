// Pure vendor-reliability math — no Prisma/IO here so it stays unit-testable
// (mirrors the shape of maintenance-cost.ts).

export type VendorTicketInput = {
  vendorKey: string; // vendorId (as string) or free-text vendorName — whichever the caller grouped by
  vendorLabel: string;
  assetId: number;
  status: "open" | "in_progress" | "waiting_parts" | "returned" | "cancelled";
  cost: number | null;
  sentDate: Date | null;
  returnedDate: Date | null;
};

const MS_PER_DAY = 1000 * 60 * 60 * 24;

/** จำนวนวันตั้งแต่ส่งซ่อมถึงรับคืน — คิดเฉพาะใบที่มีทั้งสองวันที่ (ปกติคือใบที่ returned แล้ว) */
export function computeTurnaroundDays(sentDate: Date | null, returnedDate: Date | null): number | null {
  if (!sentDate || !returnedDate) return null;
  const days = (returnedDate.getTime() - sentDate.getTime()) / MS_PER_DAY;
  return days >= 0 ? days : null;
}

/** ค่าเฉลี่ยวันซ่อมของร้านหนึ่ง — เฉลี่ยเฉพาะใบที่คำนวณ turnaround ได้ (ไม่รวมใบที่ยังไม่คืน) */
export function computeVendorTurnaroundAvg(tickets: Pick<VendorTicketInput, "sentDate" | "returnedDate">[]): number | null {
  const days = tickets
    .map((t) => computeTurnaroundDays(t.sentDate, t.returnedDate))
    .filter((d): d is number => d != null);
  if (days.length === 0) return null;
  return days.reduce((s, d) => s + d, 0) / days.length;
}

/**
 * % ของใบที่ "returned" แล้วของร้านนี้ ที่เครื่องเดิมกลับมาเปิดใบซ่อมใหม่ (ที่ไม่ถูกยกเลิก)
 * ภายใน windowDays วันหลังใบนี้ปิดงาน — สัญญาณว่าร้านซ่อมแล้วปัญหาไม่หายจริง
 * ไม่นับใบซ่อมของตัวเองเป็น "ใบซ่อมถัดไป" (ต้องเป็นใบอื่น เปิดทีหลัง)
 */
export function computeRecurrenceRate(
  closedTickets: Pick<VendorTicketInput, "assetId" | "returnedDate">[],
  allAssetTickets: { assetId: number; createdAt: Date; status: VendorTicketInput["status"] }[],
  windowDays = 30,
): number | null {
  const eligible = closedTickets.filter((t) => t.returnedDate != null);
  if (eligible.length === 0) return null;

  let recurred = 0;
  for (const t of eligible) {
    const returnedAt = t.returnedDate!.getTime();
    const hasFollowUp = allAssetTickets.some((other) => {
      if (other.assetId !== t.assetId) return false;
      if (other.status === "cancelled") return false;
      const openedAt = other.createdAt.getTime();
      return openedAt > returnedAt && openedAt - returnedAt <= windowDays * MS_PER_DAY;
    });
    if (hasFollowUp) recurred++;
  }
  return (recurred / eligible.length) * 100;
}

export type VendorScorecardRow = {
  vendorKey: string;
  vendorLabel: string;
  ticketCount: number;
  totalCost: number;
  avgTurnaroundDays: number | null;
  recurrenceRatePercent: number | null;
};

/**
 * รวมข้อมูลใบซ่อมทั้งหมด (ไม่รวมยกเลิก) เป็นตารางต่อร้าน
 * allAssetTicketsForRecurrence: ใบซ่อม "ทุกร้าน" (createdAt+status+assetId) ใช้เป็นตัวเทียบหา follow-up ข้ามร้านได้ด้วย
 */
export function buildVendorScorecard(
  tickets: VendorTicketInput[],
  allAssetTicketsForRecurrence: { assetId: number; createdAt: Date; status: VendorTicketInput["status"] }[],
  windowDays = 30,
): VendorScorecardRow[] {
  const byVendor = new Map<string, VendorTicketInput[]>();
  for (const t of tickets) {
    const list = byVendor.get(t.vendorKey);
    if (list) list.push(t);
    else byVendor.set(t.vendorKey, [t]);
  }

  const rows: VendorScorecardRow[] = [];
  for (const [vendorKey, vendorTickets] of byVendor) {
    const closed = vendorTickets.filter((t) => t.status === "returned");
    rows.push({
      vendorKey,
      vendorLabel: vendorTickets[0].vendorLabel,
      ticketCount: vendorTickets.length,
      totalCost: vendorTickets.reduce((s, t) => s + (t.cost ?? 0), 0),
      avgTurnaroundDays: computeVendorTurnaroundAvg(closed),
      recurrenceRatePercent: computeRecurrenceRate(closed, allAssetTicketsForRecurrence, windowDays),
    });
  }
  return rows;
}
