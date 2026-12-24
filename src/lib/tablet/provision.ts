import "server-only";
import type { PrismaClient } from "@prisma/client";
import { computeNextAssetId } from "@/lib/asset-id";
import { nextTabletName } from "./status.pure";

/** รหัสหมวดแท็บเล็ตในตาราง asset_categories (CLAUDE.md: 07 = TABLET) */
export const TABLET_CATEGORY_CODE = "07";

/**
 * สร้างทรัพย์สินหมวดแท็บเล็ต + แถวควบคุมระยะไกล ในทีเดียว — ใช้ทั้งปุ่ม "เพิ่มเครื่องใหม่" และตอนแอปบนเครื่อง
 * ลงทะเบียน/check-in ด้วย serial ที่ยังไม่มีในระบบ (ตามสัญญาเดิมที่เพิ่มเครื่องใหม่ให้อัตโนมัติ)
 *
 * ออกเลข asset_id ด้วยกติกาเดียวกับ nextAssetId() ของฟอร์มเพิ่มอุปกรณ์ (นับรวมรหัสเดิม previousAssetIds)
 * แต่ไม่เรียกตัวนั้นตรง ๆ เพราะต้องล็อกอิน (แอปบนเครื่องไม่มี session) — ชนกัน (P2002) ลองใหม่ได้เอง
 * ต้องเรียกนอก $transaction ที่ถือ Serializable อยู่ (retry เอง)
 */
export async function provisionTabletAsset(
  db: PrismaClient,
  input: { serialNumber: string; numberLabel?: string | null; brand?: string | null; series?: string | null; siteId?: number | null; fcmToken?: string | null; email?: string | null },
): Promise<{ assetId: number; assetCode: string }> {
  const category = await db.assetCategory.findUnique({ where: { code: TABLET_CATEGORY_CODE }, select: { id: true } });
  if (!category) throw new Error("ไม่พบหมวดแท็บเล็ต (07) ในระบบ");
  const prefix = String(parseInt(TABLET_CATEGORY_CODE, 10));
  for (let attempt = 0; ; attempt++) {
    const rows = await db.asset.findMany({ where: { categoryId: category.id }, select: { assetId: true, previousAssetIds: true, mobileDetails: { select: { numberLabel: true } } } });
    const assetCode = computeNextAssetId(prefix, rows.flatMap((r) => [r.assetId, ...r.previousAssetIds]));
    try {
      const created = await db.asset.create({
        data: {
          assetId: assetCode, categoryId: category.id, serialNo: input.serialNumber,
          deviceName: `Tablet ${input.serialNumber}`,
          brand: input.brand?.trim() || null, series: input.series?.trim() || null,
          siteId: input.siteId ?? null,
          // เข้าระบบเป็นเครื่อง "สำรอง" = ว่างพร้อมเบิก (สถานะ ว่าง/ใช้งาน/รอตรวจสอบ คำนวณจากใบยืม ไม่เก็บซ้ำ)
          status: "spare", isLoanable: true,
          dateAdded: new Date(), pmRequired: true,
          // "NO" = เลขบนป้ายมุมเครื่อง — ไม่ระบุ = ออกเลขถัดไปที่ว่าง (01, 02 … 30) ให้เอง
          mobileDetails: { create: { numberLabel: input.numberLabel?.trim() || nextTabletName(rows.map((r) => r.mobileDetails?.numberLabel)) } },
          tabletDevice: { create: { serialNumber: input.serialNumber, fcmToken: input.fcmToken ?? null } },
        },
        select: { id: true },
      });
      return { assetId: created.id, assetCode };
    } catch (e) {
      if (attempt < 4 && (e as { code?: string }).code === "P2002") {
        // ชนที่ asset_id (เลขซ้ำจากสองคำขอพร้อมกัน) → ออกเลขใหม่ · ชนที่ serial = มีเครื่องนี้แล้ว ให้ผู้เรียกจัดการ
        const target = JSON.stringify((e as { meta?: { target?: unknown } }).meta?.target ?? "");
        if (!/serial/i.test(target)) continue;
      }
      throw e;
    }
  }
}
