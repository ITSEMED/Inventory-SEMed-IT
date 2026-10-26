"use server";

import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";

export type RegistryCameraSite = { siteName: string; count: number };

/**
 * ปุ่ม "ดึงจำนวนกล้องจากทะเบียน" ของเครื่องคำนวณ CCTV (/tools/cctv-calculator) — อ่านอย่างเดียว ไม่บันทึกอะไร
 * นับทรัพย์สินหมวด 12 (กล้องวงจรปิด) ที่ใช้งานอยู่ แยกตามสาขา · ตัดรายการที่ชนิดระบุว่าเป็น NVR ออก
 * ทะเบียน ณ 2569-10-26 ยังไม่กรอกชนิดเลย (12 รายการ ลาดกระบังทั้งหมด) — ผู้ใช้จะเติมข้อมูลทีหลัง จึงนับรวมไปก่อน
 * ทะเบียนไม่มีความละเอียด/codec ของกล้อง หน้าเว็บจึงตั้งค่าเริ่มต้นให้แล้วบอกให้ผู้ใช้แก้
 */
export async function getRegistryCameraCounts(): Promise<{ ok: boolean; error?: string; sites: RegistryCameraSite[] }> {
  try {
    await requireCap("asset:view");
    const rows = await prisma.asset.groupBy({
      by: ["siteId"],
      where: {
        category: { code: "12" },
        status: "active",
        // NOT อย่างเดียวตัดแถวที่ itemType เป็น null ทิ้งด้วย (NULL ILIKE … = NULL) — ซึ่งคือทุกแถวตอนนี้
        OR: [{ itemType: null }, { NOT: { itemType: { contains: "NVR", mode: "insensitive" } } }],
      },
      _count: { _all: true },
    });
    const siteIds = rows.map((r) => r.siteId).filter((id): id is number => id != null);
    const sites = await prisma.site.findMany({ where: { id: { in: siteIds } }, select: { id: true, name: true } });
    const nameOf = new Map(sites.map((s) => [s.id, s.name]));
    return {
      ok: true,
      sites: rows
        .map((r) => ({ siteName: (r.siteId != null ? nameOf.get(r.siteId) : null) ?? "ไม่ระบุสาขา", count: r._count._all }))
        .sort((a, b) => b.count - a.count),
    };
  } catch (e) {
    return { ok: false, error: (e as Error).message, sites: [] };
  }
}
