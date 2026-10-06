"use server";

import { findOrCreateVendorId } from "@/lib/vendor-resolve";
import { revalidatePath, updateTag } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
import { purgeMedia } from "@/lib/storage-cleanup";
import { computeLineTotal, computePartsCost, computeVisitTotal } from "@/lib/utils/maintenance-cost";
import { nextVisitNo, parseVisitRunning } from "@/lib/utils/visit-no";
import { normalizeTime, validateRound, type HoldReason, type RoundOutcome } from "@/lib/utils/visit-round";
import { LOOKUP_TAGS } from "@/lib/lookups";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";

export type ActionResult = { success: boolean; error?: string; id?: number };
export type PartInput = { name: string; quantity: number; unitPrice: number; remark?: string | null };

/**
 * บันทึก audit log ของใบงานช่างเข้าหน้างาน — ทุก mutation ในไฟล์นี้ต้องเรียก (กติกา ADR 0021)
 * entityRef = เลขที่ใบงาน ให้ค้นในหน้า /logs ได้โดยไม่ต้องรู้ id
 */
async function audit(byEmail: string | null | undefined, visitId: number, action: "create" | "update" | "delete", summary: string) {
  const v = await prisma.maintenanceVisit.findUnique({ where: { id: visitId }, select: { visitNo: true } });
  await logAudit({ entity: "maintenance_visit", entityId: visitId, entityRef: v?.visitNo, action, byEmail, summary });
}

const KIND_TH = { corrective: "ซ่อมเสีย", preventive: "บำรุงรักษา" } as const;

function revalidateAll(assetId?: number) {
  revalidatePath("/maintenance");
  revalidatePath("/repairs/report");
  revalidatePath("/reports/maintenance");
  // หน้า /repairs/history และ /calendar ก็อ่าน MaintenanceVisit แต่เดิมไม่ได้ revalidate ไว้ — ค้างข้อมูลเก่า
  revalidatePath("/repairs/history");
  revalidatePath("/calendar");
  // "/assets/item/[assetId]" คือ dynamic route pattern — assetId พารามิเตอร์ตัวจริงของ route คือรหัส asset
  // แบบ string (เช่น "11001005") ไม่ใช่ Asset.id ตัวเลขที่มีอยู่ในมือ ณ จุดนี้ ต้องส่งเป็น pattern + type "page"
  // ไม่งั้น revalidate ไป path ที่ไม่มีจริง หน้าอุปกรณ์ (ประวัติซ่อม/TCO) จะค้างข้อมูลเก่า
  if (assetId) revalidatePath("/assets/item/[assetId]", "page");
  // เขียน technicianName ได้จากหลายจุดในไฟล์นี้ (create visit / add round / sign round) — เรียกกว้างๆ ที่นี่ที่เดียวง่ายกว่าแทรกทีละจุด
  updateTag(LOOKUP_TAGS.technicianNames);
  // ยอด "ค่าซ่อมสะสม" บน /repairs รวม MaintenanceVisit.totalCost เข้าไปด้วย (ดู visitCosts aggregate
  // ใน repairs/page.tsx) — หน้านั้นครอบด้วย unstable_cache ต้อง updateTag คู่กัน
  updateTag(PAGE_CACHE_TAGS.repairsDashboard);
}

export async function createMaintenanceVisit(input: {
  assetId: number;
  visitDate: string;
  /** เวลานัดของรอบแรก "HH:mm" — เว้นได้ ร้านหลายเจ้าไม่บอกเวลาแน่นอน */
  visitTime?: string | null;
  technicianName?: string | null;
  kind: "corrective" | "preventive";
  vendorId?: number | null;
  vendorName?: string | null;
  /** roundId = รอบที่ 1 ที่ถูกสร้างพร้อมใบงาน — ผู้เรียกใช้ผูกลายเซ็นแรกเข้ากับรอบนั้น */
}): Promise<ActionResult & { roundId?: number }> {
  try {
    const op = await requireCap("repair:create");
    const asset = await prisma.asset.findUnique({ where: { id: input.assetId }, select: { id: true } });
    if (!asset) return { success: false, error: "ไม่พบอุปกรณ์" };
    const date = new Date(input.visitDate);
    if (Number.isNaN(date.getTime())) return { success: false, error: "วันที่ไม่ถูกต้อง" };

    // running number per พ.ศ. year — recompute from the latest visitNo of that year
    // visitNo เป็น @unique ชนกันได้ถ้าสองคนกดพร้อมกัน — retry เหมือน nextTicketNo ใน repairs.ts
    const buddhistYear = date.getFullYear() + 543;
    let createdId: number | undefined;
    let firstRoundId: number | undefined;
    for (let attempt = 0; ; attempt++) {
      try {
        const latest = await prisma.maintenanceVisit.findFirst({
          where: { visitNo: { startsWith: `MV-${buddhistYear}-` } },
          orderBy: { visitNo: "desc" },
          select: { visitNo: true },
        });
        const lastRunning = latest ? parseVisitRunning(latest.visitNo, buddhistYear) : 0;
        const visitNo = nextVisitNo(date.getFullYear(), lastRunning);

        const created = await prisma.maintenanceVisit.create({
          data: {
            visitNo,
            assetId: input.assetId,
            visitDate: date,
            kind: input.kind,
            vendorId: input.vendorId ?? null,
            vendorName: input.vendorName?.trim() || null,
            createdByEmail: op.email ?? null,
            // ใบงานต้องมีรอบที่ 1 ตั้งแต่แรกเสมอ — ปฏิทินและไทม์ไลน์อ่านจากรอบ ไม่ใช่จากหัวใบ
            // ใบที่ไม่มีรอบเลยจะกลายเป็นใบที่ "มีอยู่แต่ไม่โผล่ที่ไหน"
            rounds: {
              create: {
                roundNo: 1,
                visitDate: date,
                scheduledTime: normalizeTime(input.visitTime),
                technicianName: input.technicianName?.trim() || null,
              },
            },
          },
          select: { id: true, rounds: { select: { id: true }, take: 1 } },
        });
        createdId = created.id;
        firstRoundId = created.rounds[0]?.id;
        break; // สำเร็จ
      } catch (e) {
        const dup = e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
        if (dup && attempt < 4) continue; // เลขชน → ลองใหม่ (สูงสุด 5 ครั้ง)
        throw e;
      }
    }
    if (createdId != null) await audit(op.email, createdId, "create", `บันทึกการเข้าซ่อม (${KIND_TH[input.kind]}) นัด ${input.visitDate}${input.vendorName?.trim() ? ` ร้าน ${input.vendorName.trim()}` : ""}`);
    revalidateAll(input.assetId);
    return { success: true, id: createdId, roundId: firstRoundId };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

// ── รอบเข้างาน ──────────────────────────────────────────────────────────────
// 1 ใบงาน = หลายรอบ (งาน 3 วัน ช่างคนละคน = 3 รอบ) แต่ละรอบมีเวลานัด/เข้า/ออกของตัวเอง
// และบอกได้ว่ารอบนั้นจบหรือค้างเพราะอะไร

export type RoundFields = {
  visitDate: string;
  scheduledTime?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  technicianName?: string | null;
  outcome: RoundOutcome;
  holdReason?: HoldReason | null;
  holdNote?: string | null;
  note?: string | null;
};

/**
 * วันนัดบนหัวใบงาน = วันของรอบแรกเสมอ
 * ปฏิทิน ดัชนี และรายงานอ่าน MaintenanceVisit.visitDate อยู่ ถ้าไม่ sync ไว้
 * ใบที่แก้วันรอบแรกจะยังค้างวันเดิมในปฏิทิน
 */
async function syncVisitDateFromRounds(tx: Prisma.TransactionClient, visitId: number) {
  const first = await tx.maintenanceVisitRound.findFirst({
    where: { visitId },
    orderBy: [{ visitDate: "asc" }, { roundNo: "asc" }],
    select: { visitDate: true },
  });
  if (first) await tx.maintenanceVisit.update({ where: { id: visitId }, data: { visitDate: first.visitDate } });
}

/** ออกเลขรอบใหม่ + เรียงเลขรอบทุกแถวให้ตรงกับวันจริง (แทรกรอบย้อนหลังได้) */
async function renumberRounds(tx: Prisma.TransactionClient, visitId: number) {
  const rounds = await tx.maintenanceVisitRound.findMany({
    where: { visitId },
    orderBy: [{ visitDate: "asc" }, { scheduledTime: "asc" }, { id: "asc" }],
    select: { id: true, roundNo: true },
  });
  // roundNo มี unique(visitId, roundNo) — เลื่อนเลขตรง ๆ จะชนกันระหว่างทาง
  // จึงย้ายไปช่วงลบก่อนแล้วค่อยเขียนเลขจริง (ช่วงลบไม่มีทางชนกับของเดิม)
  for (const [i, r] of rounds.entries()) {
    await tx.maintenanceVisitRound.update({ where: { id: r.id }, data: { roundNo: -(i + 1) } });
  }
  for (const [i, r] of rounds.entries()) {
    await tx.maintenanceVisitRound.update({ where: { id: r.id }, data: { roundNo: i + 1 } });
  }
}

function roundData(input: RoundFields) {
  const hold = input.outcome === "hold";
  return {
    visitDate: new Date(input.visitDate),
    scheduledTime: normalizeTime(input.scheduledTime),
    startTime: normalizeTime(input.startTime),
    endTime: normalizeTime(input.endTime),
    technicianName: input.technicianName?.trim() || null,
    outcome: input.outcome,
    // จบงานแล้วต้องไม่มีเหตุผลที่ค้างติดค้างอยู่ ไม่งั้นรายงาน "ค้างเพราะอะไรบ่อยสุด" จะเพี้ยน
    holdReason: hold ? input.holdReason ?? null : null,
    holdNote: hold ? input.holdNote?.trim() || null : null,
    note: input.note?.trim() || null,
  };
}

export async function addVisitRound(visitId: number, input: RoundFields): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:create");
    const bad = validateRound(input);
    if (bad) return { success: false, error: bad };
    const visit = await prisma.maintenanceVisit.findUnique({ where: { id: visitId }, select: { assetId: true, deletedAt: true } });
    if (!visit || visit.deletedAt) return { success: false, error: "ไม่พบใบงาน" };

    const id = await prisma.$transaction(async (tx) => {
      const last = await tx.maintenanceVisitRound.aggregate({ where: { visitId }, _max: { roundNo: true } });
      const created = await tx.maintenanceVisitRound.create({
        data: { visitId, roundNo: (last._max.roundNo ?? 0) + 1, ...roundData(input) },
        select: { id: true },
      });
      await renumberRounds(tx, visitId);
      await syncVisitDateFromRounds(tx, visitId);
      return created.id;
    });
    await audit(op.email, visitId, "update", `เพิ่มรอบเข้างาน วันที่ ${input.visitDate}${input.technicianName?.trim() ? ` ช่าง ${input.technicianName.trim()}` : ""}`);
    revalidateAll(visit.assetId);
    return { success: true, id };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function updateVisitRound(roundId: number, input: RoundFields): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:update");
    const bad = validateRound(input);
    if (bad) return { success: false, error: bad };
    const round = await prisma.maintenanceVisitRound.findUnique({
      where: { id: roundId },
      select: { visitId: true, roundNo: true, visit: { select: { assetId: true, deletedAt: true } } },
    });
    if (!round || round.visit.deletedAt) return { success: false, error: "ไม่พบรอบเข้างาน" };

    await prisma.$transaction(async (tx) => {
      await tx.maintenanceVisitRound.update({ where: { id: roundId }, data: roundData(input) });
      await renumberRounds(tx, round.visitId);
      await syncVisitDateFromRounds(tx, round.visitId);
    });
    await audit(op.email, round.visitId, "update", `แก้ไขรอบที่ ${round.roundNo}: วันที่ ${input.visitDate} นัด ${input.scheduledTime || "-"} เข้า ${input.startTime || "-"} ออก ${input.endTime || "-"} ผล ${input.outcome === "done" ? "จบงาน" : "ค้างต่อ"}`);
    revalidateAll(round.visit.assetId);
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function deleteVisitRound(roundId: number): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:delete");
    const round = await prisma.maintenanceVisitRound.findUnique({
      where: { id: roundId },
      select: { visitId: true, roundNo: true, signaturePath: true, visit: { select: { assetId: true } } },
    });
    if (!round) return { success: false, error: "ไม่พบรอบเข้างาน" };
    const remaining = await prisma.maintenanceVisitRound.count({ where: { visitId: round.visitId } });
    // ใบงานต้องมีอย่างน้อย 1 รอบเสมอ — ไม่งั้นหัวใบไม่มีวันนัดให้ sync และหลุดจากปฏิทิน
    if (remaining <= 1) return { success: false, error: "ใบงานต้องมีอย่างน้อย 1 รอบ — แก้วันที่รอบนี้แทนการลบ" };

    await prisma.$transaction(async (tx) => {
      await tx.maintenanceVisitRound.delete({ where: { id: roundId } });
      await renumberRounds(tx, round.visitId);
      await syncVisitDateFromRounds(tx, round.visitId);
    });
    if (round.signaturePath) await purgeMedia([round.signaturePath]);
    await audit(op.email, round.visitId, "delete", `ลบรอบที่ ${round.roundNo}${round.signaturePath ? " พร้อมลายเซ็น" : ""}`);
    revalidateAll(round.visit.assetId);
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/**
 * เซ็นรับงานของรอบหนึ่ง — ลายเซ็นผูกกับรอบ ไม่ได้ลอยอยู่ที่ใบงานเหมือนเดิม
 * (เดิมเก็บใน MaintenanceSigner ซึ่งรู้แค่ว่าใครเซ็นตอนกี่โมง ไม่รู้ว่าเป็นของวันไหน)
 */
export async function signVisitRound(roundId: number, signatureDataUrl: string, technicianName: string): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:update");
    if (!signatureDataUrl.startsWith("data:image/png;base64,")) return { success: false, error: "รูปแบบลายเซ็นไม่ถูกต้อง" };
    if (!technicianName.trim()) return { success: false, error: "กรุณากรอกชื่อช่าง" };
    const round = await prisma.maintenanceVisitRound.findUnique({
      where: { id: roundId },
      select: { id: true, visitId: true, roundNo: true, signaturePath: true, visit: { select: { assetId: true, deletedAt: true } } },
    });
    if (!round || round.visit.deletedAt) return { success: false, error: "ไม่พบรอบเข้างาน" };

    const buffer = Buffer.from(signatureDataUrl.split(",")[1], "base64");
    const path = `maintenance/${round.visitId}/round-${roundId}-${Date.now()}.png`;
    const admin = createAdminClient();
    const { error: upErr } = await admin.storage.from(MEDIA_BUCKET).upload(path, buffer, { contentType: "image/png", upsert: false });
    if (upErr) return { success: false, error: upErr.message };

    const previous = round.signaturePath;
    try {
      await prisma.maintenanceVisitRound.update({
        where: { id: roundId },
        data: { signaturePath: path, signedAt: new Date(), technicianName: technicianName.trim() },
      });
    } catch (e) {
      await purgeMedia([path]); // DB เขียนไม่สำเร็จ — ลบไฟล์ที่เพิ่งอัปโหลดทิ้ง กันไฟล์กำพร้า
      throw e;
    }
    // เซ็นทับของเดิม → ลบไฟล์เก่าหลังเขียน DB สำเร็จแล้วเท่านั้น
    if (previous) await purgeMedia([previous]);
    await audit(op.email, round.visitId, "update", `ช่าง ${technicianName.trim()} เซ็นรับงานรอบที่ ${round.roundNo}${previous ? " (เซ็นทับของเดิม)" : ""}`);
    revalidateAll(round.visit.assetId);
    return { success: true, id: roundId };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function clearVisitRoundSignature(roundId: number): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:update");
    const round = await prisma.maintenanceVisitRound.findUnique({
      where: { id: roundId },
      select: { visitId: true, roundNo: true, signaturePath: true, visit: { select: { assetId: true } } },
    });
    if (!round) return { success: false, error: "ไม่พบรอบเข้างาน" };
    await prisma.maintenanceVisitRound.update({ where: { id: roundId }, data: { signaturePath: null, signedAt: null } });
    if (round.signaturePath) await purgeMedia([round.signaturePath]);
    await audit(op.email, round.visitId, "update", `ลบลายเซ็นรอบที่ ${round.roundNo}`);
    revalidateAll(round.visit.assetId);
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** วันจบงาน — แยกจากวันที่เข้า (visitDate) เพราะช่างอาจเข้าวันหนึ่งแต่จบงานอีกวัน (รอของ/นัดหลายรอบ) */
export async function setVisitCompletedDate(visitId: number, completedDate: string | null): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:update");
    const existing = await prisma.maintenanceVisit.findUnique({ where: { id: visitId }, select: { assetId: true, deletedAt: true } });
    if (!existing || existing.deletedAt) return { success: false, error: "ไม่พบรายการ" };
    const date = completedDate ? new Date(completedDate) : null;
    if (completedDate && date && Number.isNaN(date.getTime())) return { success: false, error: "วันที่ไม่ถูกต้อง" };
    await prisma.maintenanceVisit.update({ where: { id: visitId }, data: { completedDate: date } });
    await audit(op.email, visitId, "update", completedDate ? `ตั้งวันจบงานเป็น ${completedDate}` : "ล้างวันจบงาน");
    revalidateAll(existing.assetId);
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/**
 * แก้ไขหัวใบงาน (ประเภทงาน/ร้าน) — เดิมกรอกได้แค่ตอนสร้างใบงานแรกสุด (createMaintenanceVisit)
 * แล้วไม่มีที่ไหนแก้ทีหลังได้เลย เลือกประเภทงาน/ร้านผิดต้องลบใบทิ้งสร้างใหม่ทั้งใบ
 * ไม่แตะ visitDate/technicianName — สองช่องนั้นแก้ได้ผ่านการแก้ไข "รอบที่ 1" อยู่แล้ว (updateVisitRound)
 */
export async function updateVisitHeader(
  visitId: number,
  input: { kind: "corrective" | "preventive"; vendorName?: string | null },
): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:update");
    const existing = await prisma.maintenanceVisit.findUnique({ where: { id: visitId }, select: { assetId: true, deletedAt: true } });
    if (!existing || existing.deletedAt) return { success: false, error: "ไม่พบรายการ" };

    const name = input.vendorName?.trim() || null;
    const vendorId = await findOrCreateVendorId(prisma, name);
    await prisma.maintenanceVisit.update({ where: { id: visitId }, data: { kind: input.kind, vendorName: name, vendorId } });
    await audit(op.email, visitId, "update", `แก้ข้อมูลใบงาน: ประเภท ${KIND_TH[input.kind]} ร้าน ${name ?? "ไม่ระบุ"}`);
    revalidateAll(existing.assetId);
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function updateVisitDetails(
  visitId: number,
  input: { workSummary?: string | null; laborCost?: number | null; parts: PartInput[] },
): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:update");
    const clean = input.parts
      .filter((p) => p.name.trim() !== "")
      .map((p) => ({
        name: p.name.trim(),
        quantity: Math.max(1, Math.floor(p.quantity || 1)),
        unitPrice: Math.max(0, Number(p.unitPrice) || 0),
        remark: p.remark?.trim() || null,
      }));
    const partsCost = computePartsCost(clean);
    const laborCost =
      input.laborCost != null && Number.isFinite(Number(input.laborCost))
        ? Math.max(0, Number(input.laborCost))
        : null;
    const totalCost = computeVisitTotal(partsCost, laborCost);

    const existing = await prisma.maintenanceVisit.findUnique({ where: { id: visitId }, select: { assetId: true, deletedAt: true } });
    if (!existing || existing.deletedAt) return { success: false, error: "ไม่พบรายการ" };

    await prisma.$transaction([
      prisma.maintenancePart.deleteMany({ where: { visitId } }),
      prisma.maintenancePart.createMany({
        data: clean.map((p) => ({
          visitId,
          name: p.name,
          quantity: p.quantity,
          unitPrice: p.unitPrice,
          lineTotal: computeLineTotal(p.quantity, p.unitPrice),
          remark: p.remark,
        })),
      }),
      prisma.maintenanceVisit.update({
        where: { id: visitId },
        data: {
          workSummary: input.workSummary?.trim() || null,
          laborCost,
          partsCost,
          totalCost,
        },
      }),
    ]);
    await audit(op.email, visitId, "update", `บันทึกรายละเอียด: อะไหล่ ${clean.length} รายการ ${partsCost} บาท ค่าแรง ${laborCost ?? 0} บาท รวม ${totalCost} บาท`);
    revalidateAll(existing.assetId);
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

async function setStatus(byEmail: string | null | undefined, visitId: number, status: "completed" | "cancelled"): Promise<ActionResult> {
  const existing = await prisma.maintenanceVisit.findUnique({ where: { id: visitId }, select: { assetId: true, deletedAt: true } });
  if (!existing || existing.deletedAt) return { success: false, error: "ไม่พบรายการ" };
  await prisma.maintenanceVisit.update({ where: { id: visitId }, data: { status } });
  await audit(byEmail, visitId, "update", status === "completed" ? "ปิดงาน (เสร็จสิ้น)" : "ยกเลิกงาน");
  revalidateAll(existing.assetId);
  return { success: true };
}

export async function completeMaintenanceVisit(visitId: number): Promise<ActionResult> {
  try { const op = await requireCap("repair:update"); return await setStatus(op.email, visitId, "completed"); }
  catch (e) { return { success: false, error: (e as Error).message }; }
}

export async function cancelMaintenanceVisit(visitId: number): Promise<ActionResult> {
  try { const op = await requireCap("repair:update"); return await setStatus(op.email, visitId, "cancelled"); }
  catch (e) { return { success: false, error: (e as Error).message }; }
}

export async function deleteMaintenanceVisit(visitId: number): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:delete");
    const existing = await prisma.maintenanceVisit.findUnique({ where: { id: visitId }, select: { assetId: true, signaturePath: true } });
    if (!existing) return { success: false, error: "ไม่พบรายการ" };
    await prisma.maintenanceVisit.update({ where: { id: visitId }, data: { deletedAt: new Date() } });
    await audit(op.email, visitId, "delete", "ลบใบงาน (ย้ายไปถังขยะ)");
    if (existing.signaturePath) await purgeMedia([existing.signaturePath]);
    revalidateAll(existing.assetId);
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
