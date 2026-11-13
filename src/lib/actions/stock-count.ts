"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { resolveScan } from "./lookups";
import { adjustStock } from "./stock";
import { latestLineByItem, validateCountedQty, categoryMismatch, sessionProgress, countAdjustTarget } from "./stock-count.pure";

type ActionResult = { ok: boolean; error?: string };

function revalidateCount(sessionId?: number) {
  revalidatePath("/stock/count");
  if (sessionId != null) revalidatePath(`/stock/count/${sessionId}`, "page");
}

export async function openCountSession(input: {
  groupId: number;
  notes?: string | null;
}): Promise<ActionResult & { sessionId?: number }> {
  try {
    const { email } = await requireCap("stock:create");
    if (!input.groupId || Number.isNaN(input.groupId)) return { ok: false, error: "กรุณาเลือกกลุ่มก่อน" };
    const group = await prisma.stockGroup.findUnique({ where: { id: input.groupId } });
    if (!group) return { ok: false, error: "ไม่พบกลุ่มนี้" };
    const session = await prisma.stockCountSession.create({
      data: { groupId: input.groupId, notes: input.notes || null, openedByEmail: email },
    });
    await logAudit({
      entity: "stock_count_session", entityId: session.id, action: "create", byEmail: email,
      summary: `เปิดรอบนับสต็อกกลุ่ม ${group.name}`,
    });
    revalidateCount();
    return { ok: true, sessionId: session.id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export type StockCountSessionRow = Prisma.StockCountSessionGetPayload<{
  include: { group: { select: { name: true } } };
}>;

/** รอบนับ + ความคืบหน้า: total = รายการที่ใช้งานอยู่ของกลุ่ม ณ ตอนนี้ (รอบที่ปิดแล้วใช้ค่าไม่ต่ำกว่าที่นับไป) */
export type CountSessionListRow = StockCountSessionRow & { total: number; counted: number; variance: number };

export async function listCountSessions(): Promise<CountSessionListRow[]> {
  await requireCap("stock:update");
  const [sessions, lines, itemCounts] = await Promise.all([
    prisma.stockCountSession.findMany({
      include: { group: { select: { name: true } } },
      orderBy: { openedAt: "desc" },
    }),
    prisma.stockCountLine.findMany({ select: { sessionId: true, stockItemId: true, countedQty: true, systemOnHand: true }, orderBy: { countedAt: "asc" } }),
    prisma.stockItem.groupBy({ by: ["groupId"], where: { isActive: true }, _count: true }),
  ]);
  const totalOf = new Map(itemCounts.map((c) => [c.groupId, c._count]));
  const linesOf = new Map<number, typeof lines>();
  for (const l of lines) {
    const arr = linesOf.get(l.sessionId);
    if (arr) arr.push(l); else linesOf.set(l.sessionId, [l]);
  }
  return sessions.map((s) => {
    const p = sessionProgress(linesOf.get(s.id) ?? []);
    return { ...s, ...p, total: Math.max(totalOf.get(s.groupId) ?? 0, p.counted) };
  });
}

/** จำนวนรายการที่ใช้งานอยู่ของแต่ละกลุ่ม — หน้ารอบนับใช้แสดงกลุ่มที่มีของให้นับ */
export async function countStockItemsByGroup(): Promise<{ groupId: number; count: number }[]> {
  await requireCap("stock:update");
  const rows = await prisma.stockItem.groupBy({ by: ["groupId"], where: { isActive: true, groupId: { not: null } }, _count: true });
  return rows.map((r) => ({ groupId: r.groupId as number, count: r._count }));
}

export type CountSessionItemRow = {
  stockItemId: number;
  name: string;
  unit: string;
  location: string | null;
  systemOnHand: number;
  latestLine: { id: number; countedQty: number; systemOnHand: number; countedAt: Date; countedByEmail: string | null; confirmed: boolean; confirmedByEmail: string | null } | null;
  history: { id: number; countedQty: number; systemOnHand: number; countedAt: Date; countedByEmail: string | null; confirmed: boolean; confirmedByEmail: string | null }[];
};

export async function getCountSessionDetail(sessionId: number): Promise<{
  session: StockCountSessionRow | null;
  items: CountSessionItemRow[];
}> {
  await requireCap("stock:update");
  const session = await prisma.stockCountSession.findUnique({
    where: { id: sessionId },
    include: { group: { select: { name: true } } },
  });
  if (!session) return { session: null, items: [] };

  // ดึงรายการสด ๆ ทุกครั้ง ไม่ผูกกับ snapshot ตอนเปิดรอบ — สินค้าใหม่ที่เพิ่มเข้ากลุ่มหลังเปิดรอบ
  // ต้องโผล่มาให้นับด้วยอัตโนมัติ (ตามที่ยืนยันกับผู้ใช้แล้วใน design spec)
  const [stockItems, lines] = await Promise.all([
    prisma.stockItem.findMany({ where: { isActive: true, groupId: session.groupId }, orderBy: { name: "asc" } }),
    prisma.stockCountLine.findMany({ where: { sessionId }, orderBy: { countedAt: "asc" } }),
  ]);

  const latestByItem = latestLineByItem(lines);

  const historyByItem = new Map<number, typeof lines>();
  for (const line of lines) {
    const arr = historyByItem.get(line.stockItemId) ?? [];
    arr.push(line);
    historyByItem.set(line.stockItemId, arr);
  }

  const items: CountSessionItemRow[] = stockItems.map((it) => {
    const latest = latestByItem.get(it.id);
    const history = (historyByItem.get(it.id) ?? []).map((l) => ({
      id: l.id, countedQty: l.countedQty, systemOnHand: l.systemOnHand,
      countedAt: l.countedAt, countedByEmail: l.countedByEmail, confirmed: l.confirmed, confirmedByEmail: l.confirmedByEmail,
    }));
    return {
      stockItemId: it.id,
      name: it.name,
      unit: it.unit,
      location: it.location,
      systemOnHand: it.onHand,
      latestLine: latest
        ? { id: latest.id, countedQty: latest.countedQty, systemOnHand: latest.systemOnHand, countedAt: latest.countedAt, countedByEmail: latest.countedByEmail, confirmed: latest.confirmed, confirmedByEmail: latest.confirmedByEmail }
        : null,
      history,
    };
  });

  return { session, items };
}

export async function recordCount(input: {
  sessionId: number;
  stockItemId: number;
  countedQty: number;
  method: "scan" | "list";
}): Promise<ActionResult> {
  try {
    const qtyError = validateCountedQty(input.countedQty);
    if (qtyError) return { ok: false, error: qtyError };
    const { email } = await requireCap("stock:create");

    const session = await prisma.stockCountSession.findUnique({ where: { id: input.sessionId } });
    if (!session) return { ok: false, error: "ไม่พบรอบนับนี้" };
    if (session.status !== "open") return { ok: false, error: "รอบนี้ปิดไปแล้ว" };

    const item = await prisma.stockItem.findUnique({ where: { id: input.stockItemId } });
    if (!item) return { ok: false, error: "ไม่พบรายการนี้ในระบบ" };
    if (categoryMismatch(item.groupId, session.groupId)) {
      return { ok: false, error: "รายการนี้อยู่คนละกลุ่มกับที่กำลังนับ" };
    }

    await prisma.stockCountLine.create({
      data: {
        sessionId: input.sessionId,
        stockItemId: input.stockItemId,
        systemOnHand: item.onHand,
        countedQty: input.countedQty,
        method: input.method,
        countedByEmail: email,
      },
    });
    revalidateCount(input.sessionId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function confirmCountLine(input: { lineId: number }): Promise<ActionResult> {
  try {
    const { email } = await requireCap("stock:update");
    const line = await prisma.stockCountLine.findUnique({ where: { id: input.lineId } });
    if (!line) return { ok: false, error: "ไม่พบแถวนับนี้" };
    if (line.confirmed) return { ok: true }; // กดซ้ำได้อย่างปลอดภัย ไม่ error

    const session = await prisma.stockCountSession.findUnique({ where: { id: line.sessionId }, select: { status: true } });
    if (session?.status !== "open") return { ok: false, error: "รอบนี้ปิดไปแล้ว — ยืนยันปรับยอดไม่ได้อีก" };

    // claim แบบ atomic กันกดยืนยันซ้ำสองครั้งไล่กันเร็ว ๆ (double-click/network retry) ให้ชนะได้แค่ครั้งเดียว
    // เหมือน pattern เดียวกับ confirmLocationUpdate ใน stocktake.ts
    const claim = await prisma.stockCountLine.updateMany({
      where: { id: line.id, confirmed: false },
      data: { confirmed: true, confirmedByEmail: email, confirmedAt: new Date() },
    });
    if (claim.count === 0) return { ok: true }; // มีคนอื่นยืนยันไปพอดีแล้ว

    const item = await prisma.stockItem.findUnique({ where: { id: line.stockItemId } });
    if (!item) {
      // ย้อน claim กลับ — รายการถูกลบไปแล้ว ยืนยันไม่ได้จริง ให้กลับไปสถานะเดิม
      await prisma.stockCountLine.update({ where: { id: line.id }, data: { confirmed: false, confirmedByEmail: null, confirmedAt: null } });
      return { ok: false, error: "ไม่พบรายการนี้ในระบบ (อาจถูกลบไปแล้ว)" };
    }

    // ปรับด้วย "ส่วนต่างที่นับได้" (นับได้ − ยอดระบบตอนนับ) บวกกับยอดสด — เดิมเขียนทับเป็น countedQty
    // ตรง ๆ รายการเบิก/รับที่เกิดระหว่างนับกับกดยืนยันจึงหายไปจากยอด (ดู countAdjustTarget)
    // adjustStock บวกส่วนต่างแบบ atomic และปฏิเสธเองถ้าผลติดลบ — เช็คล่วงหน้าตรงนี้แค่ให้ข้อความชัด
    const delta = line.countedQty - line.systemOnHand;
    if (delta !== 0) {
      if (countAdjustTarget(item.onHand, line) == null) {
        await prisma.stockCountLine.update({ where: { id: line.id }, data: { confirmed: false, confirmedByEmail: null, confirmedAt: null } });
        return { ok: false, error: `ปรับยอดแล้วจะติดลบ (คงเหลือตอนนี้ ${item.onHand} ${item.unit} ส่วนต่างที่นับได้ ${delta}) — กรุณานับใหม่` };
      }
      const adj = await adjustStock({
        stockItemId: item.id,
        delta,
        note: `ปรับจากรอบนับสต็อก #${line.sessionId} (${delta > 0 ? "+" : ""}${delta})`,
      });
      if (!adj.ok) {
        // ปรับยอดไม่สำเร็จ — ย้อน claim กลับให้กดยืนยันใหม่ได้
        await prisma.stockCountLine.update({ where: { id: line.id }, data: { confirmed: false, confirmedByEmail: null, confirmedAt: null } });
        return { ok: false, error: adj.error ?? "ปรับยอดไม่สำเร็จ" };
      }
      await prisma.stockCountLine.update({ where: { id: line.id }, data: { adjustTxnId: adj.transactionId ?? null } });
    }

    await logAudit({
      entity: "stock_count_line", entityId: line.id, action: "update", byEmail: email,
      summary: `ยืนยันปรับยอดจากรอบนับสต็อก #${line.sessionId} (${item.name})`,
    });
    revalidateCount(line.sessionId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function closeCountSession(input: { sessionId: number }): Promise<ActionResult> {
  try {
    const { email } = await requireCap("stock:update");
    const closed = await prisma.stockCountSession.updateMany({
      where: { id: input.sessionId, status: "open" },
      data: { status: "closed", closedAt: new Date(), closedByEmail: email },
    });
    if (closed.count === 0) return { ok: false, error: "รอบนี้ปิดไปแล้ว หรือไม่พบรอบนี้" };
    await logAudit({ entity: "stock_count_session", entityId: input.sessionId, action: "update", byEmail: email, summary: "ปิดรอบนับสต็อก" });
    revalidateCount(input.sessionId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

// re-exported for the entry screen (list-mode search / scan resolution)
export { resolveScan };
