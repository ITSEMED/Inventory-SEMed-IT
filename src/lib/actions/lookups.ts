"use server";

import { prisma } from "@/lib/prisma";
import { requireAuth } from "./_session";

/** Search employees by name/code for issue pickers. */
export async function searchEmployees(query: string): Promise<
  { id: number; fullName: string; department: string | null }[]
> {
  await requireAuth();
  const rows = await prisma.employee.findMany({
    where: {
      deletedAt: null,
      ...(query
        ? {
            OR: [
              { fullName: { contains: query, mode: "insensitive" } },
              { employeeCode: { contains: query, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    include: { department: true },
    orderBy: { fullName: "asc" },
    take: 25,
  });
  return rows.map((e) => ({
    id: e.id,
    fullName: e.fullName,
    department: e.department?.name ?? null,
  }));
}

/**
 * ค้นหาเฉพาะพนักงานที่มีบัญชีล็อกอิน (AppUser) — ใช้เลือก "ผู้ส่งมอบ/ผู้รับคืน" ฝั่ง IT
 * ต่างจาก searchEmployees ตรงที่กรอง appUser.isActive แทนที่จะกรอง Employee.deletedAt เฉยๆ
 * เพราะในระบบนี้คนที่มีบัญชีล็อกอิน = เจ้าหน้าที่ IT โดยธรรมชาติ รายชื่ออัปเดตเองเมื่อมีคนเข้า/ออก
 */
export async function searchItStaff(query: string): Promise<
  { id: number; fullName: string; department: string | null }[]
> {
  await requireAuth();
  const rows = await prisma.employee.findMany({
    where: {
      deletedAt: null,
      appUser: { isActive: true },
      ...(query
        ? {
            OR: [
              { fullName: { contains: query, mode: "insensitive" } },
              { employeeCode: { contains: query, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    include: { department: true },
    orderBy: { fullName: "asc" },
    take: 25,
  });
  return rows.map((e) => ({
    id: e.id,
    fullName: e.fullName,
    department: e.department?.name ?? null,
  }));
}

/** ค้นหาอุปกรณ์ทุกหมวดที่ยังใช้งานอยู่ (สำหรับแจ้งชำรุด/รับคืนของเก่า) */
export async function searchAssetsAny(query: string): Promise<
  { id: number; assetId: string; label: string; category: string; status: string; user: string | null; needsDisposal: boolean }[]
> {
  await requireAuth();
  const rows = await prisma.asset.findMany({
    where: {
      status: { in: ["active", "spare", "repair"] },
      OR: query
        ? [
            { assetId: { contains: query, mode: "insensitive" } },
            { deviceName: { contains: query, mode: "insensitive" } },
            { brand: { contains: query, mode: "insensitive" } },
            { serialNo: { contains: query, mode: "insensitive" } },
            { assignedEmployee: { fullName: { contains: query, mode: "insensitive" } } },
          ]
        : undefined,
    },
    include: {
      category: { select: { nameTh: true } },
      assignedEmployee: { select: { fullName: true } },
      // มี computerSpecs = เป็นคอม อาจมีข้อมูลอ่อนไหว (Windows key/AnyDesk/OM) → ต้องกรอกฟอร์ม disposal ก่อน retire
      computerSpecs: { select: { assetId: true } },
    },
    orderBy: { assetId: "asc" },
    take: 25,
  });
  return rows.map((r) => ({
    id: r.id,
    assetId: r.assetId,
    label: [r.deviceName, r.brand, r.series].filter(Boolean).join(" ") || "-",
    category: r.category.nameTh,
    status: r.status,
    user: r.assignedEmployee?.fullName ?? null,
    needsDisposal: r.computerSpecs != null,
  }));
}

/** อุปกรณ์ที่ถือครองโดยพนักงานคนหนึ่ง (สำหรับเลือก "ของเก่าที่เสีย/หาย" ตอนเบิกทดแทน) */
export async function getEmployeeAssets(employeeId: number): Promise<
  { id: number; assetId: string; label: string; category: string; status: string; user: string | null }[]
> {
  await requireAuth();
  if (!employeeId) return [];
  const rows = await prisma.asset.findMany({
    where: { assignedTo: employeeId, status: { in: ["active", "spare", "repair"] } },
    include: { category: { select: { nameTh: true } }, assignedEmployee: { select: { fullName: true } } },
    orderBy: { assetId: "asc" },
    take: 50,
  });
  return rows.map((r) => ({
    id: r.id,
    assetId: r.assetId,
    label: [r.deviceName, r.brand, r.series].filter(Boolean).join(" ") || "-",
    category: r.category.nameTh,
    status: r.status,
    user: r.assignedEmployee?.fullName ?? null,
  }));
}

/** ค้นหาเฉพาะอุปกรณ์ที่ "เคยมีประวัติซ่อม" (ไม่นับที่ยกเลิก) — สำหรับรายงานรายเครื่อง */
export async function searchAssetsWithRepairs(query: string): Promise<
  { id: number; assetId: string; label: string; category: string; status: string; user: string | null }[]
> {
  await requireAuth();
  const rows = await prisma.asset.findMany({
    where: {
      repairTickets: { some: { status: { not: "cancelled" } } },
      OR: query
        ? [
            { assetId: { contains: query, mode: "insensitive" } },
            { deviceName: { contains: query, mode: "insensitive" } },
            { brand: { contains: query, mode: "insensitive" } },
            { serialNo: { contains: query, mode: "insensitive" } },
            { assignedEmployee: { fullName: { contains: query, mode: "insensitive" } } },
          ]
        : undefined,
    },
    include: { category: { select: { nameTh: true } }, assignedEmployee: { select: { fullName: true } } },
    orderBy: { assetId: "asc" },
    take: 25,
  });
  return rows.map((r) => ({
    id: r.id,
    assetId: r.assetId,
    label: [r.deviceName, r.brand, r.series].filter(Boolean).join(" ") || "-",
    category: r.category.nameTh,
    status: r.status,
    user: r.assignedEmployee?.fullName ?? null,
  }));
}

/** ค้นหาอุปกรณ์ในหมวดหนึ่ง (ที่ยังไม่ได้ส่งซ่อม) สำหรับเปิดใบงานซ่อม */
export async function searchAssetsByCategory(categoryCode: string, query: string): Promise<
  { id: number; assetId: string; label: string; serialNo: string | null; ipAddress: string | null; user: string | null; repairCount: number }[]
> {
  if (!categoryCode) return [];
  await requireAuth();
  const rows = await prisma.asset.findMany({
    where: {
      category: { code: categoryCode },
      status: { not: "repair" },
      OR: query
        ? [
            { assetId: { contains: query, mode: "insensitive" } },
            { deviceName: { contains: query, mode: "insensitive" } },
            { brand: { contains: query, mode: "insensitive" } },
            { serialNo: { contains: query, mode: "insensitive" } },
            { networkDetails: { ipAddress: { contains: query, mode: "insensitive" } } },
            { assignedEmployee: { fullName: { contains: query, mode: "insensitive" } } },
          ]
        : undefined,
    },
    include: {
      networkDetails: { select: { ipAddress: true } },
      assignedEmployee: { select: { fullName: true } },
      // นับเฉพาะที่ซ่อมจบแล้ว (รับคืน) — ยกเลิก/กำลังซ่อม ไม่นับ
      repairTickets: { where: { status: "returned" }, select: { id: true } },
    },
    orderBy: { assetId: "asc" },
    take: 25,
  });
  return rows.map((r) => ({
    id: r.id,
    assetId: r.assetId,
    label: [r.deviceName, r.brand, r.series].filter(Boolean).join(" ") || "-",
    serialNo: r.serialNo,
    ipAddress: r.networkDetails?.ipAddress ?? null,
    user: r.assignedEmployee?.fullName ?? null,
    repairCount: r.repairTickets.length,
  }));
}

/** หมวดอุปกรณ์ทั้งหมด (สำหรับ dropdown) */
export async function listCategories(): Promise<{ code: string; nameTh: string }[]> {
  await requireAuth();
  return prisma.assetCategory.findMany({ select: { code: true, nameTh: true }, orderBy: { code: "asc" } });
}

/** แปลงค่าที่สแกนจากบาร์โค้ด → assetId (จับคู่ asset_id / serial / label) */
export async function resolveScan(text: string): Promise<{ assetId: string | null }> {
  const q = text.trim();
  if (!q) return { assetId: null };
  await requireAuth();
  const asset = await prisma.asset.findFirst({
    where: {
      OR: [
        { assetId: { equals: q, mode: "insensitive" } },
        { serialNo: { equals: q, mode: "insensitive" } },
        { assetCode: { equals: q, mode: "insensitive" } },
        { networkDetails: { label: { equals: q, mode: "insensitive" } } },
      ],
    },
    select: { assetId: true },
  });
  return { assetId: asset?.assetId ?? null };
}

/** ค้นหาทั้งระบบ (topbar) */
const COMPONENT_LABEL_TH: Record<string, string> = {
  cpu: "CPU", ram: "RAM", storage: "Storage", gpu: "การ์ดจอ", motherboard: "เมนบอร์ด",
  psu: "Power Supply", case_chassis: "เคส", cooler: "ชุดระบายความร้อน", monitor: "จอมอนิเตอร์", other: "ชิ้นส่วน",
};

export async function searchAll(query: string): Promise<
  { assetId: string; label: string; category: string }[]
> {
  const q = query.trim();
  if (q.length < 1) return [];
  await requireAuth();

  // ค้นสองทางพร้อมกัน: ตัวเครื่องเอง และชิ้นส่วนที่อยู่ข้างใน
  // เดิมค้นได้แค่ตัวเครื่อง ทำให้ถามว่า "เครื่องไหนใส่ RTX 3060" หรือหา SN ของ SSD ไม่ได้เลย
  const [assetRows, componentRows] = await Promise.all([
    prisma.asset.findMany({
      where: {
        OR: [
          { assetId: { contains: q, mode: "insensitive" } },
          { serialNo: { contains: q, mode: "insensitive" } },
          { deviceName: { contains: q, mode: "insensitive" } },
          { brand: { contains: q, mode: "insensitive" } },
          { assignedEmployee: { fullName: { contains: q, mode: "insensitive" } } },
        ],
      },
      include: { category: { select: { nameTh: true } }, assignedEmployee: { select: { fullName: true } } },
      orderBy: { assetId: "asc" },
      take: 15,
    }),
    prisma.assetComponent.findMany({
      where: {
        status: "active", // ชิ้นที่ถอดออกแล้วไม่ควรโผล่ในผลค้นหาปกติ
        OR: [
          { brand: { contains: q, mode: "insensitive" } },
          { model: { contains: q, mode: "insensitive" } },
          { serialNo: { contains: q, mode: "insensitive" } },
          { spec: { contains: q, mode: "insensitive" } },
        ],
      },
      include: {
        asset: { include: { category: { select: { nameTh: true } }, assignedEmployee: { select: { fullName: true } } } },
      },
      orderBy: { assetId: "asc" },
      take: 15,
    }),
  ]);

  const out = assetRows.map((r) => ({
    assetId: r.assetId,
    label: [r.deviceName, r.brand, r.assignedEmployee?.fullName].filter(Boolean).join(" · ") || "-",
    category: r.category.nameTh,
  }));

  // ผลจากชิ้นส่วนต้องบอกด้วยว่า "แมตช์เพราะอะไร" ไม่งั้นผู้ใช้จะงงว่าทำไมเครื่องนี้ขึ้นมา
  const seen = new Set(out.map((o) => o.assetId));
  for (const c of componentRows) {
    if (seen.has(c.asset.assetId)) continue; // เครื่องเดียวกันแมตช์ตรงอยู่แล้ว ไม่ต้องซ้ำ
    seen.add(c.asset.assetId);
    const part = [COMPONENT_LABEL_TH[c.componentType] ?? c.componentType, c.brand, c.model].filter(Boolean).join(" ");
    out.push({
      assetId: c.asset.assetId,
      label: `${[c.asset.deviceName, c.asset.assignedEmployee?.fullName].filter(Boolean).join(" · ") || "-"} — พบใน ${part}`,
      category: c.asset.category.nameTh,
    });
  }
  return out.slice(0, 20);
}

/** ค้นหาอะไหล่ในคลัง (สำหรับเบิกอะไหล่เข้าใบซ่อม) */
export async function searchStockItems(query: string): Promise<
  { id: number; name: string; sku: string | null; onHand: number; unit: string }[]
> {
  await requireAuth();
  const rows = await prisma.stockItem.findMany({
    where: {
      isActive: true,
      OR: query
        ? [
            { name: { contains: query, mode: "insensitive" } },
            { sku: { contains: query, mode: "insensitive" } },
            { brand: { contains: query, mode: "insensitive" } },
            { model: { contains: query, mode: "insensitive" } },
          ]
        : undefined,
    },
    orderBy: { name: "asc" },
    take: 25,
  });
  return rows.map((r) => ({ id: r.id, name: r.name, sku: r.sku, onHand: r.onHand, unit: r.unit }));
}
