"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import type { AssetStatus } from "@prisma/client";
import { parseDateInput } from "@/lib/utils";

export type ImportAssetRow = {
  assetId: string;
  categoryCode: string;
  deviceName?: string | null;
  itemType?: string | null;
  brand?: string | null;
  series?: string | null;
  serialNo?: string | null;
  department?: string | null;
  location?: string | null;
  vendorName?: string | null;
  dateAdded?: string | null;   // ISO / YYYY-MM-DD
  warrantyEnd?: string | null;
  purchasePrice?: number | null;
  status?: string | null;
};

function parseStatus(s?: string | null): AssetStatus {
  const v = (s ?? "").trim().toLowerCase();
  if (["active", "ใช้งาน", "ใช้งานอยู่"].includes(v)) return "active";
  if (["repair", "ซ่อม", "ส่งซ่อม"].includes(v)) return "repair";
  if (["retired", "ชำรุด", "ยกเลิก", "ปลดระวาง"].includes(v)) return "retired";
  if (["lost", "สูญหาย", "หาย"].includes(v)) return "lost";
  return "spare";
}
function siteCodeFromAssetId(assetId: string): string {
  const p = assetId.slice(0, 2);
  return p === "12" ? "123" : p === "13" ? "111" : "115";
}
function toDate(s?: string | null): Date | null {
  return parseDateInput(s);
}

export async function importAssets(rows: ImportAssetRow[]): Promise<{ ok: boolean; created?: number; skipped?: number; errors?: string[]; error?: string }> {
  try {
    const { email } = await requireCap("import:run");
    if (!rows?.length) return { ok: false, error: "ไม่มีข้อมูล" };

    const [cats, depts, vendors, sites, existingAssets] = await Promise.all([
      prisma.assetCategory.findMany({ select: { id: true, code: true } }),
      prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, name: true } }),
      prisma.vendor.findMany({ select: { id: true, name: true } }),
      prisma.site.findMany({ select: { id: true, code: true } }),
      prisma.asset.findMany({ select: { assetId: true } }),
    ]);
    const catByCode = new Map(cats.map((c) => [c.code, c.id]));
    const deptByName = new Map(depts.map((d) => [d.name.trim().toLowerCase(), d.id]));
    const vendorByName = new Map(vendors.map((v) => [v.name.trim().toLowerCase(), v.id]));
    const siteByCode = new Map(sites.map((s) => [s.code, s.id]));
    const existing = new Set(existingAssets.map((a) => a.assetId));

    // auto-create vendors ที่ยังไม่มี (แผนกไม่ auto-create เพราะต้องมีรหัสไม่ซ้ำ → ถ้าไม่พบเว้นว่าง)
    // เดิมเก็บชื่อใหม่เป็น Set<string> เทียบตัวพิมพ์ตรงเป๊ะ — ถ้าไฟล์เดียวกันมีทั้ง "Dell" และ "dell"
    // ทั้งคู่ยังไม่พบใน vendorByName ตอนเก็บ (ยังไม่มีใครถูกสร้างจริง) เลยถูกเก็บแยกกันแล้วสร้าง vendor
    // ซ้ำสองแถว เปลี่ยนเป็น Map คีย์ตัวพิมพ์เล็กกันซ้ำในไฟล์เดียวกัน + findFirst แบบ insensitive
    // เป็นเกราะกันอีกชั้น เผื่อ DB มีตัวแปรตัวพิมพ์ที่ snapshot ตอนต้นฟังก์ชัน (บรรทัดบน) จับไม่ทัน
    const newVendorNames = new Map<string, string>(); // lowercase -> ตัวพิมพ์ที่เจอครั้งแรก
    for (const r of rows) {
      const vn = r.vendorName?.trim();
      if (vn && !vendorByName.has(vn.toLowerCase()) && !newVendorNames.has(vn.toLowerCase())) {
        newVendorNames.set(vn.toLowerCase(), vn);
      }
    }
    for (const [lower, name] of newVendorNames) {
      const v = await prisma.vendor.findFirst({ where: { name: { equals: name, mode: "insensitive" } } })
        ?? await prisma.vendor.create({ data: { name } });
      vendorByName.set(lower, v.id);
    }

    const errors: string[] = [];
    let skipped = 0;
    const seen = new Set<string>();
    const data: Prisma.AssetCreateManyInput[] = [];

    for (const r of rows) {
      const assetId = (r.assetId ?? "").trim();
      if (!assetId) { skipped++; continue; }
      if (existing.has(assetId) || seen.has(assetId)) { skipped++; continue; }
      const categoryId = catByCode.get((r.categoryCode ?? "").trim());
      if (!categoryId) { errors.push(`${assetId}: หมวด "${r.categoryCode}" ไม่ถูกต้อง`); skipped++; continue; }
      seen.add(assetId);
      const deptId = r.department ? deptByName.get(r.department.trim().toLowerCase()) ?? null : null;
      const vendorId = r.vendorName ? vendorByName.get(r.vendorName.trim().toLowerCase()) ?? null : null;
      const siteId = siteByCode.get(siteCodeFromAssetId(assetId)) ?? null;
      data.push({
        assetId,
        categoryId,
        itemType: r.itemType?.trim() || null,
        deviceName: r.deviceName?.trim() || null,
        brand: r.brand?.trim() || null,
        series: r.series?.trim() || null,
        serialNo: r.serialNo?.trim() || null,
        departmentId: deptId,
        location: r.location?.trim() || null,
        siteId,
        dateAdded: toDate(r.dateAdded),
        warrantyEnd: toDate(r.warrantyEnd),
        purchasePrice: r.purchasePrice ?? null,
        vendorId,
        status: parseStatus(r.status),
      });
    }

    let created = 0;
    if (data.length) {
      const res = await prisma.asset.createMany({ data, skipDuplicates: true });
      created = res.count;

      // เติมระเบียนย่อยของ UPS (asset_ups_details) ให้แถวที่เพิ่งสร้างในหมวด 05
      const upsCategoryId = catByCode.get("05");
      if (upsCategoryId) {
        const upsAssetIds = data.filter((r) => r.categoryId === upsCategoryId).map((r) => r.assetId);
        if (upsAssetIds.length) {
          const upsCreated = await prisma.asset.findMany({ where: { assetId: { in: upsAssetIds } }, select: { id: true } });
          await prisma.assetUpsDetail.createMany({
            data: upsCreated.map((a) => ({ assetId: a.id })),
            skipDuplicates: true,
          });
        }
      }
    }
    await logAudit({ entity: "asset", action: "create", byEmail: email, summary: `นำเข้าอุปกรณ์ ${created} รายการ (ข้าม ${skipped})` });
    revalidatePath("/assets");
    return { ok: true, created, skipped, errors: errors.slice(0, 50) };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
