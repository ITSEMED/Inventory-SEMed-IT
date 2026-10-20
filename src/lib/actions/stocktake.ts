"use server";

import { thTodayDate } from "@/lib/utils";
import { revalidatePath, updateTag } from "next/cache";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { Prisma, type StocktakeScanResult } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap, requireAuth } from "./_session";
import { logAudit } from "./audit";
import { resolveScan } from "./lookups";
import { buildPlaces, type StocktakePlace } from "@/lib/stocktake/stocktake-view.pure";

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
    const { email } = await requireCap("asset:create");
    if (!Number.isInteger(input.fiscalYear) || input.fiscalYear < 2500 || input.fiscalYear > 2700) {
      return { ok: false, error: "ปีงบไม่ถูกต้อง" };
    }
    // เดิมไม่เช็คเลยว่ามีรอบ status="open" อยู่แล้วหรือไม่ ทั้งที่ตั้งใจให้มีรอบเดียวทั้งองค์กร
    // (ดูคอมเมนต์บนสุดของไฟล์) — เปิดซ้อนกันได้ทำให้ scan กระจายคนละ session แล้วทั้งสองรอบ
    // รายงาน "หาไม่เจอ" ผิดพลาดเกือบ 100% ทั้งคู่ ครอบด้วย Serializable กัน race ตอนสองคนกดเปิดพร้อมกัน
    let sessionId: number;
    try {
      sessionId = await prisma.$transaction(async (tx) => {
        const openExisting = await tx.stocktakeSession.findFirst({ where: { status: "open" }, select: { id: true, fiscalYear: true, title: true } });
        if (openExisting) {
          throw new Error(`มีรอบตรวจนับปี ${openExisting.fiscalYear}${openExisting.title ? ` (${openExisting.title})` : ""} เปิดอยู่แล้ว — ปิดรอบนั้นก่อนเปิดรอบใหม่`);
        }
        const session = await tx.stocktakeSession.create({
          data: { fiscalYear: input.fiscalYear, title: input.title ?? null, openedByEmail: email },
        });
        return session.id;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (e) {
      if ((e as { code?: string }).code === "P2034") return { ok: false, error: "มีคนกำลังเปิดรอบพร้อมกัน กรุณาลองใหม่อีกครั้ง" };
      throw e;
    }
    await logAudit({ entity: "stocktake", entityId: sessionId, action: "create", byEmail: email, summary: `เปิดรอบตรวจนับปี ${input.fiscalYear}` });
    revalidateStocktake();
    return { ok: true, sessionId };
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
    const { email } = await requireCap("asset:create");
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
    const { email } = await requireCap("asset:update");
    const scan = await prisma.stocktakeScan.findUnique({ where: { id: input.scanId } });
    if (!scan) return { ok: false, error: "ไม่พบรายการนับนี้" };
    if (scan.result !== "mismatch") return { ok: false, error: "รายการนี้ไม่ใช่ตำแหน่งที่ต่างจากระบบ" };
    if (scan.locationConfirmed) return { ok: true }; // กดซ้ำได้อย่างปลอดภัย ไม่ error
    if (scan.assetId == null) return { ok: false, error: "รายการนี้ไม่มีอุปกรณ์ผูกอยู่" };

    let alreadyConfirmedByOther = false;
    await prisma.$transaction(async (tx) => {
      // เดิมไม่เช็คว่า session ยังเปิดอยู่ — ปิดรอบไปแล้วยังเขียน Asset.location/movement ได้จริง
      const session = await tx.stocktakeSession.findUnique({ where: { id: scan.sessionId }, select: { status: true } });
      if (session?.status !== "open") {
        throw new Error("รอบตรวจนับนี้ปิดไปแล้ว — ยืนยันปรับตำแหน่งไม่ได้อีก");
      }
      // กันย้อนข้อมูลกลับไปเป็นค่าเก่า: scan นี้ snapshot previousLocation ไว้ตอนสแกน
      // ถ้ามีอะไรมาแก้ Asset.location ไปแล้วหลังจากนั้น (เช่นยืนยัน scan ใหม่กว่าของเครื่องเดียวกันไปแล้ว
      // หรือมีคนแก้หน้าอุปกรณ์ตรงๆ) แล้วมากดยืนยัน scan เก่าอันนี้ทีหลัง จะเขียนทับค่าที่ถูกต้องอยู่แล้ว
      // ด้วยค่าเก่าที่ไม่ตรงกับความจริงอีกต่อไป — ต้องเช็คว่าตำแหน่งปัจจุบันยังตรงกับตอนสแกนอยู่ก่อนเขียนทับ
      const current = await tx.asset.findUniqueOrThrow({ where: { id: scan.assetId! }, select: { location: true } });
      if ((current.location?.trim() || null) !== scan.previousLocation) {
        throw new Error("ตำแหน่งของอุปกรณ์นี้เปลี่ยนไปแล้วหลังจากนับครั้งนี้ — รีเฟรชหน้าแล้วสแกนใหม่อีกครั้ง");
      }
      // เดิมเช็ค scan.locationConfirmed จาก findUnique นอก transaction (ไม่มี row lock) — กดยืนยันซ้ำ
      // สองครั้งไล่กันเร็วๆ (double-click/network retry) ผ่านเช็คนี้พร้อมกันได้ทั้งคู่ สร้าง AssetMovement
      // ซ้ำสำหรับการย้ายครั้งเดียว updateMany + WHERE locationConfirmed=false เป็น atomic claim
      // เดียวกับ pattern atomicDecrementOnHand ใน stock.ts กันไม่ให้เกิดซ้ำจริง
      const claim = await tx.stocktakeScan.updateMany({ where: { id: scan.id, locationConfirmed: false }, data: { locationConfirmed: true } });
      if (claim.count === 0) { alreadyConfirmedByOther = true; return; }
      const movement = await tx.assetMovement.create({
        data: {
          assetId: scan.assetId!,
          movementType: "relocate",
          fromLocation: scan.previousLocation,
          toLocation: scan.scannedLocation,
          // คอลัมน์ @db.Date — ค่า default ของ DB เป็นวันที่ตาม UTC (ช่วง 00:00–06:59 น. ได้วันของเมื่อวาน)
          movementDate: thTodayDate(),
          performedByEmail: email,
          notes: `ปรับตำแหน่งจากรอบตรวจนับ #${scan.sessionId}`,
        },
      });
      await tx.asset.update({ where: { id: scan.assetId! }, data: { location: scan.scannedLocation } });
      await tx.stocktakeScan.update({ where: { id: scan.id }, data: { movementId: movement.id } });
    });
    if (alreadyConfirmedByOther) return { ok: true };

    await logAudit({
      entity: "asset", entityId: scan.assetId, action: "update", byEmail: email,
      summary: `ปรับตำแหน่งจากรอบตรวจนับ: ${scan.previousLocation ?? "(ว่าง)"} → ${scan.scannedLocation}`,
    });
    revalidatePath("/assets/item/[assetId]", "page");
    // ตำแหน่ง/ผลตรวจประจำปีโผล่ในหน้ารายการอุปกรณ์ซึ่งครอบด้วย unstable_cache — revalidatePath ไม่ล้างให้
    updateTag(PAGE_CACHE_TAGS.assets);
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
    const { email } = await requireCap("asset:update");

    // เดิมเช็ค session.status นอก transaction แล้วอัปเดตสถานะท้ายสุดโดยไม่มี WHERE status:"open"
    // กำกับ — สองคนกดปิดรอบพร้อมกัน (หรือ double-submit) ผ่านเช็คนอก tx พร้อมกันได้ทั้งคู่ วิ่ง
    // transaction 60 วิซ้ำสองรอบ (audit log ปิดซ้ำ, upsert inspection ซ้ำ) ย้ายเช็คสถานะเข้าไปเป็น
    // ส่วนหนึ่งของ transaction เดียวกัน (ไม่ใช่แค่ isolation — คำสั่งเดียวจบ ไม่มีช่องให้คนที่สองแทรก)
    let countedCount = 0;
    try {
      await prisma.$transaction(async (tx) => {
        const session = await tx.stocktakeSession.findUnique({ where: { id: input.sessionId } });
        if (!session) throw new Error("ไม่พบรอบตรวจนับนี้");
        if (session.status !== "open") throw new Error("รอบนี้ปิดไปแล้ว");

        const countedAssetIds = await tx.stocktakeScan.findMany({
          where: { sessionId: input.sessionId, result: { in: ["matched", "mismatch"] }, assetId: { not: null } },
          select: { assetId: true },
          distinct: ["assetId"],
        });
        countedCount = countedAssetIds.length;

        // เดิม upsert ทีละเครื่อง (~900 round trip ต่อการปิดรอบหนึ่งครั้ง เสี่ยงชน timeout ของ transaction)
        // แยกเป็น 2 คำสั่งรวด: updateMany แถวที่มีอยู่แล้วของปีนี้ + createMany ที่เหลือ (skipDuplicates
        // กันชน unique [assetId, fiscalYear] ถ้ามีแถวเกิดขึ้นระหว่างทาง) ผลลัพธ์เท่ากับ upsert รายตัว
        const ids = countedAssetIds.map((r) => r.assetId!);
        const today = thTodayDate();
        const fields = { inspectionDate: today, result: "ผ่าน", notes: `นับในรอบตรวจนับ #${session.id}` };
        if (ids.length > 0) {
          await tx.assetInspection.updateMany({ where: { fiscalYear: session.fiscalYear, assetId: { in: ids } }, data: fields });
          await tx.assetInspection.createMany({
            data: ids.map((assetId) => ({ assetId, fiscalYear: session.fiscalYear, ...fields })),
            skipDuplicates: true,
          });
        }
        // WHERE status:"open" ในเงื่อนไข update เดิมไม่มี — ถึงเช็คด้านบนผ่านแล้วก็ยังควรกำกับตรงนี้
        // ด้วยเพื่อไม่ให้พึ่งพา read-then-write ล้วนๆ ในจุดเขียนจริง
        // ภาพนิ่ง ณ วินาทีปิดรอบ (S6) — ทำใน transaction เดียวกับการปิด ตัวเลขกับสถานะจึงไม่มีทางไม่ตรงกัน
        const snapshot: StocktakeSnapshot = {
          takenAt: new Date().toISOString(),
          progress: await computeProgress(tx, input.sessionId),
          notFound: await computeNotFound(tx, input.sessionId),
          places: await computePlaces(tx, input.sessionId),
        };
        const closed = await tx.stocktakeSession.updateMany({
          where: { id: input.sessionId, status: "open" },
          data: { status: "closed", closedAt: new Date(), closedByEmail: email, snapshot: snapshot as unknown as Prisma.InputJsonValue },
        });
        if (closed.count === 0) throw new Error("รอบนี้ปิดไปแล้ว");
      }, { timeout: 60_000, maxWait: 15_000, isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (e) {
      if ((e as { code?: string }).code === "P2034") return { ok: false, error: "มีคนกำลังปิดรอบนี้พร้อมกัน กรุณาลองใหม่อีกครั้ง" };
      throw e;
    }

    await logAudit({
      entity: "stocktake", entityId: input.sessionId, action: "update", byEmail: email,
      summary: `ปิดรอบตรวจนับ — นับได้ ${countedCount} เครื่อง`,
    });
    revalidatePath("/assets/item/[assetId]", "page");
    // ตำแหน่ง/ผลตรวจประจำปีโผล่ในหน้ารายการอุปกรณ์ซึ่งครอบด้วย unstable_cache — revalidatePath ไม่ล้างให้
    updateTag(PAGE_CACHE_TAGS.assets);
    revalidateStocktake(input.sessionId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export type StocktakeSiteProgress = { siteLabel: string; expected: number; counted: number; /** ในจำนวนที่นับแล้ว มีกี่เครื่องที่ตำแหน่งไม่ตรงกับทะเบียน */ mismatch: number };

export type StocktakeProgress = {
  totalExpected: number;
  totalCounted: number;
  totalMismatch: number;
  totalUnregistered: number;
  bySite: StocktakeSiteProgress[];
};

/** ตัวคำนวณความคืบหน้า — รับ client เพราะต้องเรียกได้ทั้งจากหน้าจอ (prisma) และจากข้างใน transaction ปิดรอบ */
async function computeProgress(db: Prisma.TransactionClient | typeof prisma, sessionId: number): Promise<StocktakeProgress> {
  // expectedAssets กับ scans ไม่ขึ้นต่อกันเลย (คนละตาราง) — ยิงคู่ขนานแทนรอทีละตัว
  const [expectedAssets, scans] = await Promise.all([
    db.asset.findMany({
      where: { status: { in: ["active", "spare"] } },
      select: { id: true, site: { select: { name: true } } },
    }),
    db.stocktakeScan.findMany({
      where: { sessionId },
      select: { assetId: true, result: true },
    }),
  ]);
  const countedIds = new Set(scans.filter((s) => s.result !== "unregistered" && s.assetId != null).map((s) => s.assetId!));
  const mismatchIds = new Set(scans.filter((s) => s.result === "mismatch" && s.assetId != null).map((s) => s.assetId!));

  const bySiteMap = new Map<string, StocktakeSiteProgress>();
  for (const a of expectedAssets) {
    const label = a.site?.name ?? "ไม่ระบุสาขา";
    const g = bySiteMap.get(label) ?? { siteLabel: label, expected: 0, counted: 0, mismatch: 0 };
    g.expected += 1;
    if (countedIds.has(a.id)) { g.counted += 1; if (mismatchIds.has(a.id)) g.mismatch += 1; }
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

/** รอบที่ปิดแล้วอ่านจากภาพนิ่งตอนปิด (S6) — ไม่คำนวณใหม่จากทะเบียนวันนี้ ไม่งั้นตัวเลขหลักฐาน ISO เลื่อนตามทะเบียน */
/** places = จุดที่ต้องไป ณ วันปิดรอบ — รอบที่ปิดก่อนมีช่องนี้ไม่มีค่า (หน้ารอบจะไม่แสดงแผงจุด) */
type StocktakeSnapshot = { takenAt: string; progress: StocktakeProgress; notFound: StocktakeNotFoundRow[]; places?: StocktakePlace[] };

async function readSnapshot(sessionId: number): Promise<StocktakeSnapshot | null> {
  const row = await prisma.stocktakeSession.findUnique({ where: { id: sessionId }, select: { status: true, snapshot: true } });
  if (!row || row.status !== "closed" || !row.snapshot) return null;
  return row.snapshot as unknown as StocktakeSnapshot;
}

export async function getSessionProgress(sessionId: number): Promise<StocktakeProgress> {
  await requireAuth();
  const snap = await readSnapshot(sessionId);
  if (snap) return snap.progress;
  return computeProgress(prisma, sessionId);
}

/** location = ที่ตั้งในทะเบียน (ดิบ) ใช้จัดกลุ่มเป็นจุดที่ต้องไป — ภาพนิ่งของรอบที่ปิดก่อนมีช่องนี้ไม่มีค่า */
export type StocktakeNotFoundRow = { assetId: number; assetIdStr: string; deviceName: string | null; siteLabel: string | null; categoryLabel: string | null; location?: string | null };
export type StocktakeMismatchRow = { scanId: number; assetIdStr: string; deviceName: string | null; previousLocation: string | null; scannedLocation: string; confirmed: boolean; scannedByEmail: string | null };
export type StocktakeUnregisteredRow = { scanId: number; rawCode: string; scannedLocation: string; scannedAt: Date; scannedByEmail: string | null };

/** รายการที่ยังไม่ถูกนับ ณ ตอนนี้ — แยกออกมาเพื่อใช้ทั้งหน้าจอและภาพนิ่งตอนปิดรอบ */
async function computeNotFound(db: Prisma.TransactionClient | typeof prisma, sessionId: number): Promise<StocktakeNotFoundRow[]> {
  const counted = await db.stocktakeScan.findMany({
    where: { sessionId, result: { not: "unregistered" }, assetId: { not: null } },
    select: { assetId: true },
    distinct: ["assetId"],
  });
  const assets = await db.asset.findMany({
    where: { status: { in: ["active", "spare"] }, id: { notIn: counted.map((c) => c.assetId!) } },
    select: { id: true, assetId: true, deviceName: true, brand: true, series: true, location: true, site: { select: { name: true } }, category: { select: { nameTh: true } } },
    orderBy: { assetId: "asc" },
  });
  // ชื่อเครื่องว่างเกือบทั้งหมด (ทะเบียนส่วนใหญ่ไม่ได้ตั้งชื่อเครื่อง) — ถอยไปใช้ ยี่ห้อ+รุ่น
  // เพื่อให้คนเดินนับรู้ว่าต้องหาอะไร แทนที่จะเห็นแต่ Asset ID กับ "-"
  return assets.map((a) => ({
    assetId: a.id, assetIdStr: a.assetId,
    deviceName: assetLabelOf(a),
    siteLabel: a.site?.name ?? null, categoryLabel: a.category?.nameTh ?? null, location: a.location,
  }));
}

export async function getDiscrepancies(sessionId: number): Promise<{
  notFound: StocktakeNotFoundRow[];
  mismatch: StocktakeMismatchRow[];
  unregistered: StocktakeUnregisteredRow[];
}> {
  await requireAuth();
  const scans = await prisma.stocktakeScan.findMany({
    where: { sessionId },
    include: { asset: { select: { id: true, assetId: true, deviceName: true, brand: true, series: true } } },
  });
  const snap = await readSnapshot(sessionId);
  const notFound = snap ? snap.notFound : await computeNotFound(prisma, sessionId);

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
    notFound,
    mismatch: [...latestMismatchByAsset.values()]
      .map((s) => ({ scanId: s.id, assetIdStr: s.asset!.assetId, deviceName: assetLabelOf(s.asset!), previousLocation: s.previousLocation, scannedLocation: s.scannedLocation, confirmed: s.locationConfirmed, scannedByEmail: s.scannedByEmail })),
    unregistered: scans
      .filter((s) => s.result === "unregistered")
      .map((s) => ({ scanId: s.id, rawCode: s.rawCode, scannedLocation: s.scannedLocation, scannedAt: s.createdAt, scannedByEmail: s.scannedByEmail })),
  };
}

export type StocktakeSessionRow = Prisma.StocktakeSessionGetPayload<Record<string, never>>;

/** สรุปสั้นของรอบสำหรับการ์ดในหน้ารายการ — null = ไม่มีตัวเลขให้โชว์ (รอบที่ปิดก่อนมีภาพนิ่ง ไม่คำนวณใหม่เพราะจะเลื่อนตามทะเบียน) */
export type StocktakeSessionSummary = Pick<StocktakeProgress, "totalExpected" | "totalCounted" | "totalMismatch" | "totalUnregistered">;
export type StocktakeSessionCard = StocktakeSessionRow & { summary: StocktakeSessionSummary | null };

export async function listSessions(): Promise<StocktakeSessionCard[]> {
  await requireCap("asset:update");
  const rows = await prisma.stocktakeSession.findMany({ orderBy: { openedAt: "desc" } });
  return Promise.all(
    rows.map(async (r): Promise<StocktakeSessionCard> => {
      if (r.status === "open") {
        // รอบเปิดมีรอบเดียวทั้งองค์กร (openSession กันไว้) จึงคำนวณสดได้โดยไม่แพง
        const p = await computeProgress(prisma, r.id);
        return { ...r, summary: { totalExpected: p.totalExpected, totalCounted: p.totalCounted, totalMismatch: p.totalMismatch, totalUnregistered: p.totalUnregistered } };
      }
      const snap = r.snapshot as unknown as StocktakeSnapshot | null;
      if (!snap) return { ...r, summary: null };
      const { totalExpected, totalCounted, totalMismatch, totalUnregistered } = snap.progress;
      return { ...r, summary: { totalExpected, totalCounted, totalMismatch, totalUnregistered } };
    }),
  );
}

/** ชื่อที่คนเดินนับใช้หาเครื่อง — ชื่อเครื่องว่างเกือบทั้งทะเบียน จึงถอยไปใช้ ยี่ห้อ+รุ่น */
function assetLabelOf(a: { deviceName: string | null; brand: string | null; series: string | null }): string | null {
  return a.deviceName?.trim() || [a.brand, a.series].filter(Boolean).join(" ").trim() || null;
}

/** จุดที่ต้องไป (ที่ตั้งในทะเบียน) พร้อมจำนวนที่นับแล้ว — สูตรอยู่ที่ buildPlaces (lib/stocktake/stocktake-view.pure.ts) */
async function computePlaces(db: Prisma.TransactionClient | typeof prisma, sessionId: number): Promise<StocktakePlace[]> {
  const [assets, scans] = await Promise.all([
    db.asset.findMany({ where: { status: { in: ["active", "spare"] } }, select: { id: true, location: true } }),
    db.stocktakeScan.findMany({ where: { sessionId, result: { not: "unregistered" }, assetId: { not: null } }, select: { assetId: true, result: true } }),
  ]);
  return buildPlaces(assets, scans.map((x) => x.assetId!), scans.filter((x) => x.result === "mismatch").map((x) => x.assetId!));
}

/** รอบที่ปิดแล้วอ่านจากภาพนิ่ง · null = รอบที่ปิดก่อนมีการเก็บจุดไว้ในภาพนิ่ง (ไม่คำนวณใหม่ เพราะจะเลื่อนตามทะเบียนวันนี้) */
export async function getSessionPlaces(sessionId: number): Promise<StocktakePlace[] | null> {
  await requireAuth();
  const row = await prisma.stocktakeSession.findUnique({ where: { id: sessionId }, select: { status: true, snapshot: true } });
  if (!row) return null;
  if (row.status === "closed") return (row.snapshot as unknown as StocktakeSnapshot | null)?.places ?? null;
  return computePlaces(prisma, sessionId);
}

export type StocktakeRecentScan = {
  scanId: number;
  /** null เมื่อสแกนได้รหัสแต่ไม่มีในทะเบียน */
  assetIdStr: string | null;
  label: string;
  result: StocktakeScanResult;
  previousLocation: string | null;
  scannedLocation: string;
  confirmed: boolean;
  scannedAt: Date;
};

/** การนับล่าสุดของรอบ — ให้คนเดินนับเห็นผลของเครื่องที่เพิ่งนับโดยไม่ต้องพึ่งข้อความแจ้งที่หายไปเอง */
export async function getRecentScans(sessionId: number, limit = 8): Promise<StocktakeRecentScan[]> {
  await requireAuth();
  const scans = await prisma.stocktakeScan.findMany({
    where: { sessionId },
    orderBy: { id: "desc" },
    take: Math.min(Math.max(limit, 1), 50),
    include: { asset: { select: { assetId: true, deviceName: true, brand: true, series: true } } },
  });
  return scans.map((x) => ({
    scanId: x.id,
    assetIdStr: x.asset?.assetId ?? null,
    label: x.asset ? [x.asset.assetId, assetLabelOf(x.asset)].filter(Boolean).join(" · ") : x.rawCode,
    result: x.result,
    previousLocation: x.previousLocation,
    scannedLocation: x.scannedLocation,
    confirmed: x.locationConfirmed,
    scannedAt: x.createdAt,
  }));
}
