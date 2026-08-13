"use server";

import { revalidatePath } from "next/cache";
import { Prisma, type StocktakeScanResult } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap, requireAuth } from "./_session";
import { logAudit } from "./audit";
import { resolveScan } from "./lookups";

type ActionResult = { ok: boolean; error?: string };

function revalidateStocktake(sessionId?: number) {
  revalidatePath("/stocktake");
  if (sessionId != null) revalidatePath(`/stocktake/${sessionId}`, "page");
}

/** เปิดรอบตรวจนับใหม่ — ทั้งองค์กรต่อรอบเสมอ (ดูคอมเมนต์ที่หัว migration.sql ว่าทำไมยังไม่แบ่งสโคปย่อย) */
export async function openSession(input: {
  fiscalYear: number;
  title?: string | null;
}): Promise<ActionResult & { sessionId?: number }> {
  try {
    const { email } = await requireCap("asset:write");
    const session = await prisma.stocktakeSession.create({
      data: { fiscalYear: input.fiscalYear, title: input.title ?? null, openedByEmail: email },
    });
    await logAudit({ entity: "stocktake", entityId: session.id, action: "create", byEmail: email, summary: `เปิดรอบตรวจนับปี ${input.fiscalYear}` });
    revalidateStocktake();
    return { ok: true, sessionId: session.id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * จุดบรรจบเดียวของทั้งสแกนกล้องและเลือกจากรายการ — ทั้งสองทางเรียก action นี้เหมือนกัน
 * ต่างกันแค่ `method` ที่ส่งมาเพื่อบันทึกไว้เฉย ๆ (สืบย้อนได้ว่านับด้วยวิธีไหน)
 *
 * ใช้ resolveScan() ตัวเดียวกับหน้า /scan ทั่วไป — ไม่ประกอบเงื่อนไขจับคู่รหัสซ้ำที่นี่
 * เพื่อไม่ให้กติกา "อะไรจับคู่กับอะไร" เพี้ยนไปคนละทางระหว่างสองหน้า
 */
export async function recordScan(input: {
  sessionId: number;
  rawCode: string;
  method: "scan" | "list";
  scannedLocation: string;
}): Promise<
  ActionResult & {
    result?: StocktakeScanResult;
    assetId?: string;
    assetLabel?: string;
    previousLocation?: string | null;
    scanId?: number;
  }
> {
  try {
    const { email } = await requireCap("asset:write");
    const session = await prisma.stocktakeSession.findUnique({ where: { id: input.sessionId } });
    if (!session) return { ok: false, error: "ไม่พบรอบตรวจนับนี้" };
    if (session.status !== "open") return { ok: false, error: "รอบนี้ปิดไปแล้ว" };

    const rawCode = input.rawCode.trim();
    const scannedLocation = input.scannedLocation.trim();
    if (!rawCode) return { ok: false, error: "ไม่มีรหัสให้ค้นหา" };

    const { assetId: matchedAssetId } = await resolveScan(rawCode);
    if (!matchedAssetId) {
      const scan = await prisma.stocktakeScan.create({
        data: {
          sessionId: input.sessionId,
          rawCode,
          method: input.method,
          result: "unregistered",
          scannedLocation,
          scannedByEmail: email,
        },
      });
      return { ok: true, result: "unregistered", scanId: scan.id };
    }

    const asset = await prisma.asset.findUnique({
      where: { assetId: matchedAssetId },
      select: { id: true, assetId: true, deviceName: true, brand: true, location: true, category: { select: { nameTh: true } } },
    });
    if (!asset) return { ok: false, error: "หาอุปกรณ์ไม่เจอทั้งที่จับคู่รหัสได้ — ลองใหม่อีกครั้ง" };

    const previousLocation = asset.location?.trim() || null;
    // เทียบแบบ trim ล้วน ไม่ lowercase เพราะตำแหน่งส่วนใหญ่เป็นภาษาไทย (ไม่มีตัวพิมพ์เล็ก-ใหญ่)
    // หรือรหัสอาคาร/ชั้นแบบ "115/4" ที่ไม่มีปัญหาเรื่องตัวพิมพ์อยู่แล้ว
    const result: StocktakeScanResult = (previousLocation ?? "") === scannedLocation ? "matched" : "mismatch";

    const scan = await prisma.stocktakeScan.create({
      data: {
        sessionId: input.sessionId,
        assetId: asset.id,
        rawCode,
        method: input.method,
        result,
        previousLocation,
        scannedLocation,
        scannedByEmail: email,
      },
    });

    return {
      ok: true,
      result,
      assetId: asset.assetId,
      assetLabel: `${asset.assetId} · ${asset.deviceName ?? asset.brand ?? asset.category.nameTh}`,
      previousLocation,
      scanId: scan.id,
    };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** ยืนยันปรับตำแหน่งจริง — เรียกเฉพาะตอน result = mismatch และผู้ใช้กดยืนยันใน dialog แล้วเท่านั้น
 *  เขียนสองที่พร้อมกันในทรานแซกชันเดียว: assetMovement (หลักฐาน ISO) + Asset.location (ค่าปัจจุบัน) */
export async function confirmLocationUpdate(input: { scanId: number }): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:write");
    const scan = await prisma.stocktakeScan.findUnique({ where: { id: input.scanId } });
    if (!scan) return { ok: false, error: "ไม่พบรายการนับนี้" };
    if (scan.result !== "mismatch") return { ok: false, error: "รายการนี้ไม่ใช่ตำแหน่งที่ต่างจากระบบ" };
    if (scan.locationConfirmed) return { ok: true }; // กดซ้ำได้อย่างปลอดภัย ไม่ error
    if (scan.assetId == null) return { ok: false, error: "รายการนี้ไม่มีอุปกรณ์ผูกอยู่" };

    await prisma.$transaction(async (tx) => {
      // กันย้อนข้อมูลกลับไปเป็นค่าเก่า: scan นี้ snapshot previousLocation ไว้ตอนสแกน
      // ถ้ามีอะไรมาแก้ Asset.location ไปแล้วหลังจากนั้น (เช่นยืนยัน scan ใหม่กว่าของเครื่องเดียวกันไปแล้ว
      // หรือมีคนแก้หน้าอุปกรณ์ตรงๆ) แล้วมากดยืนยัน scan เก่าอันนี้ทีหลัง จะเขียนทับค่าที่ถูกต้องอยู่แล้ว
      // ด้วยค่าเก่าที่ไม่ตรงกับความจริงอีกต่อไป — ต้องเช็คว่าตำแหน่งปัจจุบันยังตรงกับตอนสแกนอยู่ก่อนเขียนทับ
      const current = await tx.asset.findUniqueOrThrow({ where: { id: scan.assetId! }, select: { location: true } });
      if ((current.location?.trim() || null) !== scan.previousLocation) {
        throw new Error("ตำแหน่งของอุปกรณ์นี้เปลี่ยนไปแล้วหลังจากนับครั้งนี้ — รีเฟรชหน้าแล้วสแกนใหม่อีกครั้ง");
      }
      const movement = await tx.assetMovement.create({
        data: {
          assetId: scan.assetId!,
          movementType: "transfer",
          fromLocation: scan.previousLocation,
          toLocation: scan.scannedLocation,
          performedByEmail: email,
          notes: `ปรับตำแหน่งจากรอบตรวจนับ #${scan.sessionId}`,
        },
      });
      await tx.asset.update({ where: { id: scan.assetId! }, data: { location: scan.scannedLocation } });
      await tx.stocktakeScan.update({ where: { id: scan.id }, data: { locationConfirmed: true, movementId: movement.id } });
    });

    await logAudit({
      entity: "asset", entityId: scan.assetId, action: "update", byEmail: email,
      summary: `ปรับตำแหน่งจากรอบตรวจนับ: ${scan.previousLocation ?? "(ว่าง)"} → ${scan.scannedLocation}`,
    });
    revalidatePath("/assets/item/[assetId]", "page");
    revalidateStocktake(scan.sessionId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** ปิดรอบ — บันทึกทุกเครื่องที่นับได้ (matched/mismatch) ลง AssetInspection ของปีนั้น
 *  แบบเดียวกับ bulkInspect() ใน assets.ts — เดินสต็อกครบแล้วคือ "ตรวจเช็คประจำปี" เสร็จแล้วด้วย */
export async function closeSession(input: { sessionId: number }): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:write");
    const session = await prisma.stocktakeSession.findUnique({ where: { id: input.sessionId } });
    if (!session) return { ok: false, error: "ไม่พบรอบตรวจนับนี้" };
    if (session.status !== "open") return { ok: false, error: "รอบนี้ปิดไปแล้ว" };

    const countedAssetIds = await prisma.stocktakeScan.findMany({
      where: { sessionId: input.sessionId, result: { in: ["matched", "mismatch"] }, assetId: { not: null } },
      select: { assetId: true },
      distinct: ["assetId"],
    });

    // ทั้งองค์กรนับได้ถึง ~900 เครื่อง — เกิน timeout เริ่มต้นของ $transaction (5 วิ) ได้ง่าย
    // ถ้าปล่อยดีฟอลต์ รอบใหญ่จะปิดไม่ได้เลย (rollback ทั้งชุดเงียบๆ) ต้องใช้ callback-form
    // ถึงจะส่ง { timeout } ได้ — array-form ข้างบนรับแค่ isolationLevel เท่านั้น
    await prisma.$transaction(async (tx) => {
      for (const { assetId } of countedAssetIds) {
        await tx.assetInspection.upsert({
          where: { assetId_fiscalYear: { assetId: assetId!, fiscalYear: session.fiscalYear } },
          create: { assetId: assetId!, fiscalYear: session.fiscalYear, inspectionDate: new Date(), result: "ผ่าน", notes: `นับในรอบตรวจนับ #${session.id}` },
          update: { inspectionDate: new Date(), result: "ผ่าน", notes: `นับในรอบตรวจนับ #${session.id}` },
        });
      }
      await tx.stocktakeSession.update({
        where: { id: input.sessionId },
        data: { status: "closed", closedAt: new Date(), closedByEmail: email },
      });
    }, { timeout: 60_000 });

    await logAudit({
      entity: "stocktake", entityId: input.sessionId, action: "update", byEmail: email,
      summary: `ปิดรอบตรวจนับ — นับได้ ${countedAssetIds.length} เครื่อง`,
    });
    revalidatePath("/assets/item/[assetId]", "page");
    revalidateStocktake(input.sessionId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export type StocktakeSiteProgress = { siteLabel: string; expected: number; counted: number };

export async function getSessionProgress(sessionId: number): Promise<{
  totalExpected: number;
  totalCounted: number;
  totalMismatch: number;
  totalUnregistered: number;
  bySite: StocktakeSiteProgress[];
}> {
  await requireAuth();
  const expectedAssets = await prisma.asset.findMany({
    where: { status: { in: ["active", "spare"] } },
    select: { id: true, site: { select: { name: true } } },
  });

  const scans = await prisma.stocktakeScan.findMany({
    where: { sessionId },
    select: { assetId: true, result: true },
  });
  const countedIds = new Set(scans.filter((s) => s.result !== "unregistered" && s.assetId != null).map((s) => s.assetId!));

  const bySiteMap = new Map<string, StocktakeSiteProgress>();
  for (const a of expectedAssets) {
    const label = a.site?.name ?? "ไม่ระบุอาคาร";
    const g = bySiteMap.get(label) ?? { siteLabel: label, expected: 0, counted: 0 };
    g.expected += 1;
    if (countedIds.has(a.id)) g.counted += 1;
    bySiteMap.set(label, g);
  }

  return {
    totalExpected: expectedAssets.length,
    totalCounted: countedIds.size,
    totalMismatch: scans.filter((s) => s.result === "mismatch").length,
    totalUnregistered: scans.filter((s) => s.result === "unregistered").length,
    bySite: [...bySiteMap.values()].sort((a, b) => b.expected - a.expected),
  };
}

export type StocktakeNotFoundRow = { assetId: number; assetIdStr: string; deviceName: string | null; siteLabel: string | null };
export type StocktakeMismatchRow = { scanId: number; assetIdStr: string; previousLocation: string | null; scannedLocation: string; confirmed: boolean };
export type StocktakeUnregisteredRow = { scanId: number; rawCode: string; scannedLocation: string; scannedAt: Date };

export async function getDiscrepancies(sessionId: number): Promise<{
  notFound: StocktakeNotFoundRow[];
  mismatch: StocktakeMismatchRow[];
  unregistered: StocktakeUnregisteredRow[];
}> {
  await requireAuth();
  const scans = await prisma.stocktakeScan.findMany({
    where: { sessionId },
    include: { asset: { select: { id: true, assetId: true } } },
  });
  const countedIds = new Set(scans.filter((s) => s.result !== "unregistered" && s.asset != null).map((s) => s.asset!.id));

  const notFoundAssets = await prisma.asset.findMany({
    where: { status: { in: ["active", "spare"] }, id: { notIn: [...countedIds] } },
    select: { id: true, assetId: true, deviceName: true, site: { select: { name: true } } },
    orderBy: { assetId: "asc" },
  });

  // เครื่องเดียวถูกสแกนหลายครั้งในรอบเดียวได้ (คนละคนนับ/นับซ้ำ) — โชว์แค่ "ครั้งล่าสุดต่อเครื่อง"
  // ในแท็บนี้ ไม่งั้นจะมีแถวซ้ำที่ previousLocation คนละค่ากันโผล่พร้อมกัน กดยืนยันแถวเก่าแล้วเขียนทับ
  // ค่าที่ถูกต้องของแถวใหม่กว่าได้ (ตัว action มี guard กันไว้ชั้นหนึ่งแล้ว แต่ที่ UI ไม่ควรให้เห็นตัวเลือกที่ผิดตั้งแต่แรก)
  const latestMismatchByAsset = new Map<number, (typeof scans)[number]>();
  for (const s of scans) {
    if (s.result !== "mismatch" || !s.asset) continue;
    const existing = latestMismatchByAsset.get(s.asset.id);
    // ถ้ามีแถวที่ยืนยันไปแล้ว ให้ยึดแถวนั้นไว้เสมอ (คือความจริงปัจจุบัน) ไม่ให้แถวใหม่กว่าที่ยังไม่ยืนยันแซงหน้า
    if (existing?.locationConfirmed) continue;
    if (!existing || s.locationConfirmed || s.createdAt > existing.createdAt) {
      latestMismatchByAsset.set(s.asset.id, s);
    }
  }

  return {
    notFound: notFoundAssets.map((a) => ({ assetId: a.id, assetIdStr: a.assetId, deviceName: a.deviceName, siteLabel: a.site?.name ?? null })),
    mismatch: [...latestMismatchByAsset.values()]
      .map((s) => ({ scanId: s.id, assetIdStr: s.asset!.assetId, previousLocation: s.previousLocation, scannedLocation: s.scannedLocation, confirmed: s.locationConfirmed })),
    unregistered: scans
      .filter((s) => s.result === "unregistered")
      .map((s) => ({ scanId: s.id, rawCode: s.rawCode, scannedLocation: s.scannedLocation, scannedAt: s.createdAt })),
  };
}

export type StocktakeSessionRow = Prisma.StocktakeSessionGetPayload<Record<string, never>>;

export async function listSessions(): Promise<StocktakeSessionRow[]> {
  await requireCap("asset:write");
  return prisma.stocktakeSession.findMany({ orderBy: { openedAt: "desc" } });
}
