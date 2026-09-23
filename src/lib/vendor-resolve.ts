import "server-only";
import type { Prisma, PrismaClient } from "@prisma/client";

type VendorDb = PrismaClient | Prisma.TransactionClient;

/**
 * หา vendor จากชื่อที่ผู้ใช้พิมพ์ในช่อง "ร้าน/ผู้จำหน่าย" — ไม่เจอก็สร้างใหม่ → คืน vendorId (ชื่อว่าง = null)
 *
 * แหล่งเดียวของตรรกะนี้ — เดิมก๊อปแยกไว้ 7 จุด (repairs/stock/ups-battery/maintenance-visits/assets×3)
 * เทียบแบบไม่สนตัวพิมพ์ ไม่งั้น "Dell" กับ "dell" กลายเป็นคนละร้าน
 *
 * ไม่ใช่ไฟล์ "use server" (export ในไฟล์นั้นกลายเป็น RPC ที่เบราว์เซอร์เรียกตรงได้) — รับ db client ที่
 * ผ่านการตรวจสิทธิ์มาแล้วจากฝั่งผู้เรียก ส่ง `tx` มาได้ถ้าอยู่ใน transaction
 * bulk-import ไม่ใช้ตัวนี้โดยตั้งใจ (มี Map ที่ prefetch ไว้ กันยิง query ต่อแถวใน transaction ใหญ่)
 */
export async function findOrCreateVendorId(db: VendorDb, rawName: string | null | undefined): Promise<number | null> {
  const name = rawName?.trim();
  if (!name) return null;
  const found = await db.vendor.findFirst({ where: { name: { equals: name, mode: "insensitive" } }, select: { id: true } });
  if (found) return found.id;
  const created = await db.vendor.create({ data: { name }, select: { id: true } });
  return created.id;
}
