"use server";

import { prisma } from "@/lib/prisma";
import { requireAuth, operatorCaps } from "./_session";
import { scoreHit, rankHits, phoneDigits, type SearchHit } from "@/lib/search-score";
import { deniedPrefixes } from "@/lib/nav-view-caps";
import type { Capability } from "@/lib/permissions";
import { getTechnicianNames, getHandedOverByNames, getLoanAccessoryNames, getTonerCartridgeModels, getRackLocations, getPortRoomLabels, getSoftwarePublishers, getVendorServiceTypes } from "@/lib/lookups";
import { accessRequestKindLabel } from "@/lib/access-request-flow";
import type { AssetHit } from "@/components/assets/asset-picker";
import { COMPONENT_TYPE_LABEL } from "@/lib/asset-component-spec";
import { daysUntil, formatDate, todayISOInThailand, TH_TIME_ZONE } from "@/lib/utils";

/** Search employees by name/code for issue pickers. */
export async function searchEmployees(query: string): Promise<
  { id: number; fullName: string; nickname: string | null; department: string | null; employeeCode: string | null }[]
> {
  await requireAuth();
  const rows = await prisma.employee.findMany({
    where: {
      deletedAt: null,
      ...(query
        ? {
            OR: [
              { fullName: { contains: query, mode: "insensitive" } },
              { nickname: { contains: query, mode: "insensitive" } },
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
    nickname: e.nickname,
    department: e.department?.name ?? null,
    // หน้าต่างผูกพนักงานของคำขอสิทธิ์ใช้แยกโปรไฟล์ชื่อซ้ำ (ตัวเลือกพนักงานตัวอื่นไม่ได้ใช้)
    employeeCode: e.employeeCode,
  }));
}

/**
 * ค้นหาเฉพาะพนักงานที่มีบัญชีล็อกอิน (AppUser) — ใช้เลือก "ผู้ส่งมอบ/ผู้รับคืน" ฝั่ง IT
 * ต่างจาก searchEmployees ตรงที่กรอง appUser.isActive แทนที่จะกรอง Employee.deletedAt เฉยๆ
 * เพราะในระบบนี้คนที่มีบัญชีล็อกอิน = เจ้าหน้าที่ IT โดยธรรมชาติ รายชื่ออัปเดตเองเมื่อมีคนเข้า/ออก
 */
export async function searchItStaff(query: string): Promise<
  { id: number; fullName: string; nickname: string | null; department: string | null }[]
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
              { nickname: { contains: query, mode: "insensitive" } },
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
    nickname: e.nickname,
    department: e.department?.name ?? null,
  }));
}

/**
 * ช่างซ่อม IT ตอนเลือก "ซ่อมภายใน" — ต้องเข้าเงื่อนไข**ทั้งสอง**อย่างพร้อมกัน: อยู่แผนก IT (10xx/50xx)
 * และมีบัญชีล็อกอิน (AppUser) ที่ active คนละนิยามกับ searchItStaff (มีบัญชี ไม่กรองแผนก — บัญชี/HR/
 * ผู้บริหารที่มีบัญชีจะหลุดเข้ามาด้วย) และ searchItDeptEmployees (กรองแผนก ไม่ดูบัญชี) ด้านล่าง
 */
export async function searchItTechnicians(query: string): Promise<
  { id: number; fullName: string; nickname: string | null; department: string | null }[]
> {
  await requireAuth();
  const rows = await prisma.employee.findMany({
    where: {
      deletedAt: null,
      // Employee.isActive=false = "พ้นสภาพ" (ปิดใช้งานที่ /settings?tab=emp) — คนละธงกับ
      // appUser.isActive (สิทธิ์ล็อกอิน) เจอจริงว่ามีคนพ้นสภาพแล้วบัญชียังไม่ถูกปิดตาม ถ้าไม่กรองตรงนี้
      // จะเลือกคนที่ลาออกไปแล้วมาเป็นช่างซ่อมได้ (ดู resignDate ใน schema.prisma)
      isActive: true,
      appUser: { isActive: true },
      department: { OR: [{ code: { startsWith: "10" } }, { code: { startsWith: "50" } }] },
      ...(query
        ? {
            OR: [
              { fullName: { contains: query, mode: "insensitive" } },
              { nickname: { contains: query, mode: "insensitive" } },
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
    nickname: e.nickname,
    department: e.department?.name ?? null,
  }));
}

/**
 * เจ้าหน้าที่ IT ตามแผนก (10xx/50xx) แบบค้นหาได้ — ต่างจาก searchItStaff ที่กรองด้วย appUser.isActive
 * (คนละนิยาม "IT staff": อันนี้กรองแผนกในทะเบียนพนักงานเหมือน getItEmployees ใน src/lib/lookups.ts)
 */
export async function searchItDeptEmployees(query: string): Promise<
  { id: number; fullName: string; nickname: string | null; department: string | null }[]
> {
  await requireAuth();
  const rows = await prisma.employee.findMany({
    where: {
      deletedAt: null,
      department: { OR: [{ code: { startsWith: "10" } }, { code: { startsWith: "50" } }] },
      ...(query
        ? {
            OR: [
              { fullName: { contains: query, mode: "insensitive" } },
              { nickname: { contains: query, mode: "insensitive" } },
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
    nickname: e.nickname,
    department: e.department?.name ?? null,
  }));
}

/**
 * ค้นหาอุปกรณ์ทุกหมวด (สำหรับแจ้งชำรุด/รับคืนของเก่า/เลือกเครื่องเข้าใบซ่อม-PM)
 *
 * ดีฟอลต์เห็นเฉพาะ active/spare/repair (ของที่ "ยังใช้การอยู่" — เหมาะกับ caller ส่วนใหญ่ที่เรียกฟังก์ชันนี้
 * เพื่อเลือกเครื่องมาทำงานต่อ เช่น เปิดใบซ่อมใหม่/นัด PM/เอาไปเป็นของเก่าตอนเบิกทดแทน)
 * `includeInactive: true` เปิดให้เห็น retired/lost ด้วย — ใช้เฉพาะตอนต้องการ "หาเครื่องที่ถูกยกเลิกไปแล้ว"
 * เช่น หน้าแจ้งอุปกรณ์ชำรุด ที่ต้องย้อนกลับมากรอกฟอร์มปลดระวางให้เครื่องที่เพิ่งถูกเปลี่ยนสถานะไปตรงๆ (ไม่ผ่านฟอร์มนี้)
 */
export async function searchAssetsAny(
  query: string,
  opts?: { includeInactive?: boolean; categoryId?: number; limit?: number },
): Promise<AssetHit[]> {
  await requireAuth();
  // พิมพ์หลายคำคั่นด้วยช่องว่าง = ทุกคำต้องเจอ (AND) ในช่องใดช่องหนึ่ง — เช่น "5054 ชั้น 4" แยกเครื่องพิมพ์
  // รุ่นเดียวกัน 2 เครื่องที่ต่างกันแค่ชั้นได้ (14004 vs 14005) ซึ่งค้นทั้งประโยคในช่องเดียวไม่มีทางเจอ
  const terms = query.trim().split(/\s+/).filter(Boolean);
  const rows = await prisma.asset.findMany({
    where: {
      status: { in: opts?.includeInactive ? ["active", "spare", "repair", "retired", "lost"] : ["active", "spare", "repair"] },
      ...(opts?.categoryId ? { categoryId: opts.categoryId } : {}),
      AND: terms.map((t) => ({
        OR: [
          { assetId: { contains: t, mode: "insensitive" as const } },
          { deviceName: { contains: t, mode: "insensitive" as const } },
          { brand: { contains: t, mode: "insensitive" as const } },
          { series: { contains: t, mode: "insensitive" as const } },
          { serialNo: { contains: t, mode: "insensitive" as const } },
          { location: { contains: t, mode: "insensitive" as const } },
          { floorRoom: { label: { contains: t, mode: "insensitive" as const } } },
          { department: { name: { contains: t, mode: "insensitive" as const } } },
          { assignedEmployee: { fullName: { contains: t, mode: "insensitive" as const } } },
        ],
      })),
    },
    include: ASSET_HIT_INCLUDE,
    orderBy: { assetId: "asc" },
    // ดีฟอลต์ 25 พอสำหรับ type-to-search (query แคบผลลัพธ์อยู่แล้ว) แต่ browse-by-category
    // (ไม่พิมพ์ query เลย ดู "ทั้งหมดในหมวด") ต้องยกเพดานสูงมาก มิฉะนั้นหมวดที่มี >25 ชิ้น
    // (เช่นเครื่องพิมพ์) จะโดนตัดครึ่งแบบเงียบๆ ไม่มีสัญญาณให้ผู้ใช้รู้เลย
    take: opts?.limit ?? 25,
  });
  const hits = rows.map(toAssetHit);
  if (terms.length < 2) return hits;
  // เรียงแถวที่คำค้นตรง "ทั้งคำ" มาก่อน — "5054 ชั้น 4" ต้องได้ 14004 (ชั้น 4) บนสุด ไม่ใช่ 14005 (ชั้น 3)
  // ที่ติดมาด้วยเพราะเลข "4" ไปเจอในรหัส 14005 · ยังโชว์ทุกแถวที่เจอ แค่จัดลำดับ ไม่ตัดทิ้ง
  const wordsOf = (h: AssetHit) =>
    new Set([h.assetId, h.label, h.place, h.department, h.user, h.serialNo]
      .filter(Boolean).join(" ").toLowerCase().split(/[\s·,/()]+/).filter(Boolean));
  const lower = terms.map((t) => t.toLowerCase());
  const score = (h: AssetHit) => { const w = wordsOf(h); return lower.filter((t) => w.has(t)).length; };
  return hits
    .map((h) => ({ h, s: score(h) }))
    .sort((a, b) => b.s - a.s || a.h.assetId.localeCompare(b.h.assetId))
    .map((x) => x.h);
}

// ข้อมูลที่ AssetPicker ใช้ต่อแถว — ค้นหา (searchAssetsAny) กับสแกน (resolveScanToAssetHit) ต้องได้ชุดเดียวกัน
// เสมอ ไม่งั้นแถวที่เลือกจากการสแกนจะโชว์ข้อมูลน้อยกว่าแถวที่เลือกจากการพิมพ์ค้นหา
const ASSET_HIT_INCLUDE = {
  category: { select: { id: true, nameTh: true } },
  assignedEmployee: { select: { fullName: true } },
  department: { select: { name: true } },
  floorRoom: { select: { label: true } },
  // มี computerSpecs = เป็นคอม อาจมีข้อมูลอ่อนไหว (Windows key/AnyDesk/OM) → ต้องกรอกฟอร์ม disposal ก่อน retire
  computerSpecs: { select: { assetId: true } },
} as const;

function toAssetHit(r: {
  id: number; assetId: string; deviceName: string | null; brand: string | null; series: string | null;
  serialNo: string | null; location: string | null; status: string;
  category: { nameTh: string }; assignedEmployee: { fullName: string } | null;
  department: { name: string } | null; floorRoom: { label: string | null } | null; computerSpecs: unknown;
}): AssetHit {
  return {
    id: r.id,
    assetId: r.assetId,
    label: [r.deviceName, r.brand, r.series].filter(Boolean).join(" ") || "-",
    category: r.category.nameTh,
    status: r.status,
    user: r.assignedEmployee?.fullName ?? null,
    // สถานที่คือสิ่งที่แยกเครื่องรุ่นเดียวกันออกจากกันได้จริง (ชื่อ/ยี่ห้อ/รุ่นซ้ำกันเกือบ 3/4 ของทะเบียน)
    place: r.location?.trim() || r.floorRoom?.label?.trim() || null,
    department: r.department?.name ?? null,
    serialNo: r.serialNo,
    needsDisposal: r.computerSpecs != null,
  };
}

/** อุปกรณ์ที่ถือครองโดยพนักงานคนหนึ่ง (สำหรับเลือก "ของเก่าที่เสีย/หาย" ตอนเบิกทดแทน) */
export async function getEmployeeAssets(employeeId: number): Promise<AssetHit[]> {
  await requireAuth();
  if (!employeeId) return [];
  const rows = await prisma.asset.findMany({
    where: { assignedTo: employeeId, status: { in: ["active", "spare", "repair"] } },
    include: ASSET_HIT_INCLUDE,
    orderBy: { assetId: "asc" },
    take: 50,
  });
  return rows.map(toAssetHit);
}

/** ค้นหาอุปกรณ์ในหมวดหนึ่ง (ที่ยังไม่ได้ส่งซ่อม) สำหรับเปิดใบงานซ่อม */
export async function searchAssetsByCategory(categoryCode: string, query: string): Promise<
  { id: number; assetId: string; label: string; serialNo: string | null; ipAddress: string | null; user: string | null; repairCount: number; hasComponents: boolean }[]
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
      // มีชิ้นส่วนที่ติดตามแยก (SSD/RAM/...) ไหม — ใช้เตือนตอนเปิดใบซ่อมว่าควรเปิดจากหน้า BOM แทน
      components: { where: { status: "active" }, select: { id: true }, take: 1 },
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
    hasComponents: r.components.length > 0,
  }));
}

/**
 * ข้อมูลเสริมเฉพาะหน้าเปิดใบซ่อม (repairCount/hasComponents/serialNo/ipAddress) — ดึงแยกจาก AssetHit
 * กลางของ AssetPicker เสมอ (ไม่ว่าจะเลือกเครื่องผ่านพิมพ์ค้นหาหรือสแกน) เพราะ AssetHit ใช้ร่วมกับอีก
 * 4 จุดที่ไม่ต้องการข้อมูลนี้ (ตกลงกันใน docs/adr/0008-asset-picker-owns-search-and-scan.md)
 */
export async function getRepairAssetExtras(assetId: number): Promise<
  { serialNo: string | null; ipAddress: string | null; repairCount: number; hasComponents: boolean } | null
> {
  await requireAuth();
  const r = await prisma.asset.findUnique({
    where: { id: assetId },
    include: {
      networkDetails: { select: { ipAddress: true } },
      repairTickets: { where: { status: "returned" }, select: { id: true } },
      components: { where: { status: "active" }, select: { id: true }, take: 1 },
    },
  });
  if (!r) return null;
  return {
    serialNo: r.serialNo,
    ipAddress: r.networkDetails?.ipAddress ?? null,
    repairCount: r.repairTickets.length,
    hasComponents: r.components.length > 0,
  };
}

/** หมวดอุปกรณ์ทั้งหมด (สำหรับ dropdown) — มี id ด้วยเพราะ AssetPicker.categoryId กรองด้วย id ไม่ใช่ code */
export async function listCategories(): Promise<{ id: number; code: string; nameTh: string }[]> {
  await requireAuth();
  return prisma.assetCategory.findMany({ select: { id: true, code: true, nameTh: true }, orderBy: { code: "asc" } });
}

/**
 * ร้าน/บริษัททั้งหมด (สำหรับ dropdown) — ต้องมี `id` ด้วย ไม่ใช่แค่ชื่อ
 * เพราะใบงานที่ผูก `vendorId` ไม่ได้จะหลุดจากรายงานค่าใช้จ่ายรายร้าน
 */
export async function listVendors(): Promise<{ id: number; name: string }[]> {
  await requireAuth();
  return prisma.vendor.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } });
}

/** ชื่อช่างที่เคยกรอกไว้จริง (งาน PM) — ใช้เป็น Combobox ในฟอร์มที่เปิดจาก client เอง (ไม่ผ่าน server component parent) */
export async function listTechnicianNames(): Promise<string[]> {
  await requireAuth();
  return getTechnicianNames();
}

/** ชื่อ "ผู้ส่งซ่อม" ที่เคยพิมพ์เองไว้จริง — ใช้เสริม EmployeeCombobox ในฟอร์มเปิดใบซ่อม
 *  (คนละกลุ่มกับพนักงานในระบบ เผื่อคนนอกที่มาส่งเครื่องซ้ำหน้า) */
export async function listHandedOverByNames(): Promise<string[]> {
  await requireAuth();
  return getHandedOverByNames();
}

/** ชื่อของแถมยืมที่เคยกรอกไว้จริง — ใช้เป็น Combobox ใน LoanAccessoriesEditor ที่เปิดจาก client เอง */
export async function listLoanAccessoryNames(): Promise<string[]> {
  await requireAuth();
  return getLoanAccessoryNames();
}

/** รุ่นตลับหมึกที่เคยกรอกไว้จริง — ใช้เป็น Combobox ทั้งในหน้าอุปกรณ์และฟอร์มปิดใบซ่อม (เปิดจาก client เอง) */
export async function listTonerCartridgeModels(): Promise<string[]> {
  await requireAuth();
  return getTonerCartridgeModels();
}

/** สถานที่ของอุปกรณ์ (Asset.location — ข้อความอิสระ) ที่เคยกรอกไว้จริง — ใช้เป็น Combobox ในไดอะล็อก
 *  เบิก/คืนของ AssetActions (หน้ารายการดึงเองตอนเปิดหน้าต่าง หน้ารายละเอียดดึงแล้วส่งลงมา) */
export async function listAssetLocations(forAssetId?: number): Promise<string[]> {
  await requireAuth();
  // ส่ง id ของเครื่องมา = เอาเฉพาะสถานที่ของสาขาเดียวกับเครื่องนั้น — เดิมดึงทั้งระบบ ห้องของคลินิก/โรงเรียน
  // จึงโผล่ตอนเบิกเครื่องของโรงพยาบาล (ผู้ใช้แจ้ง 2569-10-09) · เครื่องที่ยังไม่มีสาขา หรือสาขาที่ยังไม่เคย
  // มีใครกรอกสถานที่เลย ตกไปใช้รายการทั้งระบบ (ดีกว่า dropdown ว่าง)
  const siteId = typeof forAssetId === "number" && Number.isInteger(forAssetId)
    ? (await prisma.asset.findUnique({ where: { id: forAssetId }, select: { siteId: true } }))?.siteId ?? null
    : null;
  const load = (where: { siteId?: number }) =>
    prisma.asset.findMany({ where: { ...where, location: { not: null } }, distinct: ["location"], select: { location: true }, orderBy: { location: "asc" } });
  let rows = siteId != null ? await load({ siteId }) : [];
  if (rows.length === 0) rows = await load({});
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of rows) {
    const v = r.location?.trim();
    if (!v || seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase());
    out.push(v);
  }
  return out;
}

/** รายชื่อสำหรับช่อง "ผู้รับคืน" ตอนรับกลับจากซ่อม เมื่อเปิดจากหน้ารายการ — พนักงานที่ยังทำงาน + ชื่อผู้รับคืน/ช่าง
 *  ที่เคยกรอกในใบซ่อม (หน้ารายละเอียดอุปกรณ์ประกอบรายชื่อเองจากใบซ่อมของเครื่องนั้น) */
export async function listRepairReceiverNames(): Promise<string[]> {
  await requireAuth();
  const [emps, received, techs] = await Promise.all([
    prisma.employee.findMany({ where: { deletedAt: null, isActive: true }, select: { fullName: true } }),
    prisma.repairTicket.findMany({ where: { receivedBy: { not: null } }, select: { receivedBy: true }, distinct: ["receivedBy"] }),
    getTechnicianNames(),
  ]);
  return Array.from(new Set([
    ...emps.map((e) => e.fullName),
    ...received.map((r) => r.receivedBy as string),
    ...techs,
  ].map((n) => n.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, "th"));
}

/** ตำแหน่ง/ห้องของแร็คที่เคยกรอกไว้จริง — ใช้เป็น Combobox ในไดอะล็อกเพิ่มตู้ Rack (เปิดจาก client เอง) */
export async function listRackLocations(): Promise<string[]> {
  await requireAuth();
  return getRackLocations();
}

/** ห้อง/สถานที่ของพอร์ตเครือข่ายที่เคยกรอกไว้จริง — ใช้เป็น Combobox ในฟอร์มแก้ไข port (เปิดจาก client เอง) */
export async function listPortRoomLabels(): Promise<string[]> {
  await requireAuth();
  return getPortRoomLabels();
}

/** ผู้ผลิตซอฟต์แวร์ที่เคยกรอกไว้จริง — ใช้เป็น Combobox ในฟอร์ม Software License (เปิดจาก client เอง มี 2 จุดเรียก) */
export async function listSoftwarePublishers(): Promise<string[]> {
  await requireAuth();
  return getSoftwarePublishers();
}

/** ประเภทบริการผู้ขายที่เคยกรอกไว้จริง — ใช้เป็น Combobox ในฟอร์มแก้ไขผู้ขาย (เปิดจาก client เอง มี 2 จุดเรียก) */
export async function listVendorServiceTypes(): Promise<string[]> {
  await requireAuth();
  return getVendorServiceTypes();
}

/**
 * แปลงค่าที่สแกนจากบาร์โค้ด → AssetHit เต็มรูปแบบ (สำหรับปุ่มสแกนใน AssetPicker) — ต่างจาก resolveScan
 * ด้านล่างตรงที่ตัวนั้นคืนแค่ assetId string ไว้ redirect เฉยๆ ไม่พอให้ AssetPicker เอาไปแสดงเป็นแถวที่เลือกได้
 *
 * เคารพเงื่อนไขเดียวกับที่ AssetPicker ถูกจำกัดไว้ (categoryId/includeInactive) — สแกนเจอของนอกเงื่อนไข
 * ถือว่า "เลือกไม่ได้" เหมือนไม่เจอ ไม่ใช่ override เงื่อนไขเพราะสแกนแม่นกว่าพิมพ์ (ตกลงกันใน
 * docs/adr/0008-asset-picker-owns-search-and-scan.md)
 */
export async function resolveScanToAssetHit(
  text: string,
  opts?: { categoryId?: number; includeInactive?: boolean }
): Promise<
  | { status: "found"; asset: AssetHit }
  | { status: "not_found" }
  | { status: "excluded"; reason: "category" | "inactive" }
> {
  const q = text.trim();
  if (!q) return { status: "not_found" };
  await requireAuth();
  const asset = await prisma.asset.findFirst({
    where: {
      OR: [
        { assetId: { equals: q, mode: "insensitive" } },
        { serialNo: { equals: q, mode: "insensitive" } },
        { assetCode: { equals: q, mode: "insensitive" } },
        { previousAssetIds: { hasSome: [q, q.toUpperCase()] } },
        { networkDetails: { label: { equals: q, mode: "insensitive" } } },
      ],
    },
    include: ASSET_HIT_INCLUDE,
  });
  if (!asset) return { status: "not_found" };
  if (opts?.categoryId != null && asset.category.id !== opts.categoryId) return { status: "excluded", reason: "category" };
  const isActive = ["active", "spare", "repair"].includes(asset.status);
  if (!opts?.includeInactive && !isActive) return { status: "excluded", reason: "inactive" };
  return { status: "found", asset: toAssetHit(asset) };
}

/** แปลงค่าที่สแกนจากบาร์โค้ด → อุปกรณ์ (asset_id / serial / label) หรือรายการในคลัง (SKU)
 *  ค้น Asset ก่อนเสมอ — สติ๊กเกอร์ที่แปะบนตัวเครื่องคือกรณีที่พบบ่อยกว่ามาก และ SKU ของคลังเป็นคนละชุดรหัสกันอยู่แล้ว */
export async function resolveScan(text: string): Promise<{ assetId: string | null; stockItemId: number | null }> {
  const q = text.trim();
  if (!q) return { assetId: null, stockItemId: null };
  await requireAuth();
  const asset = await prisma.asset.findFirst({
    where: {
      OR: [
        { assetId: { equals: q, mode: "insensitive" } },
        { serialNo: { equals: q, mode: "insensitive" } },
        { assetCode: { equals: q, mode: "insensitive" } },
        { previousAssetIds: { hasSome: [q, q.toUpperCase()] } },
        { networkDetails: { label: { equals: q, mode: "insensitive" } } },
      ],
    },
    select: { assetId: true },
  });
  if (asset) return { assetId: asset.assetId, stockItemId: null };

  const stockItem = await prisma.stockItem.findFirst({
    where: { isActive: true, OR: [{ sku: { equals: q, mode: "insensitive" } }, { barcode: { equals: q, mode: "insensitive" } }] },
    select: { id: true },
  });
  return { assetId: null, stockItemId: stockItem?.id ?? null };
}

const COMPONENT_LABEL_TH = COMPONENT_TYPE_LABEL;

/**
 * ค้นหาทั้งระบบ (topbar) — 9 entity ในการเดินทางเดียว
 *
 * เดิมค้นได้แค่อุปกรณ์+ชิ้นส่วน ใบซ่อม/คำร้อง/ใบยืม/พนักงาน/KB/สัญญา ค้นไม่เจอเลย
 * ทั้งที่ผู้ใช้พิมพ์เลขใบซ่อมใส่ช่องค้นหาเป็นเรื่องปกติ
 *
 * การจัดอันดับอยู่ที่ src/lib/search-score.ts (pure มีเทสต์) — ที่นี่แค่ดึงข้อมูลมาให้คะแนน
 */
export async function searchAll(query: string): Promise<SearchHit[]> {
  const q = query.trim();
  if (q.length < 1) return [];
  const op = await requireAuth();
  // ทุกหมวดกรองตามสิทธิ์ "ดู" ของโมดูลนั้น (ADR 0021) — เดิมเช็กแค่ล็อกอิน บทบาทไหนก็ค้นเห็นทุกหมวด (พบ 2569-11-07)
  // ไม่มีสิทธิ์ = ไม่ยิง query เลย ไม่ใช่ยิงแล้วกรองทิ้ง
  const caps = await operatorCaps(op);
  const gate = <T,>(cap: Capability, run: () => Promise<T[]>): Promise<T[]> => (caps.has(cap) ? run() : Promise.resolve([]));

  const like = { contains: q, mode: "insensitive" as const };
  const TAKE = 8;
  const qDigits = phoneDigits(q);
  // ค้นเบอร์เมื่อพิมพ์ตัวเลขอย่างน้อย 3 หลัก (ต่อภายใน 3 หลัก) และส่วนที่ไม่ใช่ตัวเลขเป็นแค่ - ( ) ช่องว่าง
  const phoneQuery = qDigits.length >= 3 && /^[\d\s()+-]+$/.test(q);
  const ipQuery = /^[\d.]+$/.test(q) && q.includes(".");

  const [assets, components, tickets, requests, procurements, loans, employees, articles, contracts, accessRequests, incidents, kpiMetrics, designRequests, budgetProjects, ideas, rcaCases,
    ipAssets, ipHosts, deskPhones, sims, phoneEntries, wifis, stockItems, vendors, vendorPhones, softwares] = await Promise.all([
    gate("asset:view", () => prisma.asset.findMany({
      where: {
        OR: [
          { assetId: like }, { serialNo: like }, { deviceName: like }, { brand: like },
          { previousAssetIds: { hasSome: [q, q.toUpperCase()] } },
          { assignedEmployee: { fullName: like } },
        ],
      },
      include: { category: { select: { nameTh: true } }, assignedEmployee: { select: { fullName: true } } },
      take: TAKE,
    })),
    gate("asset:view", () => prisma.assetComponent.findMany({
      // ชิ้นที่ถอดออกแล้วไม่ควรโผล่ในผลค้นหาปกติ
      where: { status: "active", OR: [{ brand: like }, { model: like }, { serialNo: like }, { spec: like }] },
      include: { asset: { select: { assetId: true, deviceName: true, category: { select: { nameTh: true } } } } },
      take: TAKE,
    })),
    gate("repair:view", () => prisma.repairTicket.findMany({
      where: { deletedAt: null, OR: [{ ticketNo: like }, { symptom: like }, { vendorName: like }, { asset: { assetId: like } }] },
      select: { id: true, ticketNo: true, symptom: true, vendorName: true, createdAt: true, asset: { select: { assetId: true, deviceName: true } } },
      take: TAKE,
    })),
    gate("repair:view", () => prisma.repairRequest.findMany({
      where: { deletedAt: null, OR: [{ requestNo: like }, { reporterName: like }, { description: like }, { location: like }] },
      select: { id: true, requestNo: true, reporterName: true, description: true, location: true, createdAt: true, stream: { select: { code: true, name: true } } },
      take: TAKE,
    })),
    // deletedAt: null — เดิมไม่มี ใบที่ลบแล้วโผล่ในผลค้นหาแล้วกดเข้าไปเจอ 404
    // ค้นชื่อรายการ/แผนกได้ด้วย (เดิมได้แค่เลขที่กับชื่อผู้ขอ)
    gate("procurement:view", () => prisma.procurementRequest.findMany({
      where: {
        deletedAt: null,
        OR: [
          { requestNo: like }, { reporterName: like },
          { department: { name: like } },
          { items: { some: { itemDescription: like } } },
        ],
      },
      select: {
        id: true, requestNo: true, reporterName: true, createdAt: true,
        department: { select: { name: true } },
        items: { select: { itemDescription: true }, orderBy: { lineNo: "asc" }, take: 3 },
      },
      take: TAKE,
    })),
    gate("asset:view", () => prisma.assetLoan.findMany({
      where: { OR: [{ loanNo: like }, { borrowerName: like }, { borrowerSurname: like }, { purpose: like }] },
      select: { loanNo: true, borrowerName: true, borrowerSurname: true, purpose: true, createdAt: true, asset: { select: { assetId: true } } },
      take: TAKE,
    })),
    gate("masterdata:view", () => prisma.employee.findMany({
      where: {
        deletedAt: null,
        OR: [{ fullName: like }, { nickname: like }, { email: like }, { employeeCode: like }, { phone: like }],
      },
      select: { id: true, fullName: true, nickname: true, jobTitle: true, employeeCode: true, email: true, phone: true, department: { select: { name: true } } },
      take: TAKE,
    })),
    gate("kb:view", () => prisma.kbArticle.findMany({
      where: { deletedAt: null, OR: [{ articleCode: like }, { title: like }, { summary: like }] },
      select: { id: true, articleCode: true, title: true, summary: true, updatedAt: true },
      take: TAKE,
    })),
    gate("contract:view", () => prisma.contract.findMany({
      where: { deletedAt: null, OR: [{ contractNo: like }, { title: like }, { vendorName: like }] },
      select: { id: true, contractNo: true, title: true, vendorName: true, createdAt: true, vendorId: true },
      take: TAKE,
    })),
    gate("access:view", () => prisma.accessRequest.findMany({
      where: { deletedAt: null, OR: [{ requestNo: like }, { firstName: like }, { lastName: like }, { employeeCode: like }] },
      select: { id: true, requestNo: true, kind: true, firstName: true, lastName: true, employeeCode: true, createdAt: true },
      take: TAKE,
    })),
    gate("kpi:view", () => prisma.systemIncident.findMany({
      where: { deletedAt: null, OR: [{ title: like }, { cause: like }] },
      select: { id: true, category: true, title: true, detectedAt: true, cause: true },
      take: TAKE,
    })),
    gate("kpi:view", () => prisma.kpiMetric.findMany({
      where: { deletedAt: null, OR: [{ name: like }, { key: like }, { indicator: like }] },
      select: { key: true, name: true, role: true, cadence: true, indicator: true },
      take: TAKE,
    })),
    gate("design:view", () => prisma.designRequest.findMany({
      where: { deletedAt: null, OR: [{ requestNo: like }, { requesterName: like }, { title: like }, { workType: like }] },
      select: { id: true, requestNo: true, requesterName: true, title: true, workType: true, createdAt: true },
      take: TAKE,
    })),
    gate("budget:view", () => prisma.budgetProject.findMany({
      where: { deletedAt: null, OR: [{ name: like }, { team: like }, { picEmail: like }] },
      select: { id: true, name: true, team: true, picEmail: true, createdAt: true },
      take: TAKE,
    })),
    gate("idea:view", () => prisma.improvementIdea.findMany({
      where: { deletedAt: null, OR: [{ ideaNo: like }, { title: like }, { reporterName: like }] },
      select: { id: true, ideaNo: true, title: true, reporterName: true, createdAt: true },
      take: TAKE,
    })),
    gate("rca:view", () => prisma.rcaCase.findMany({
      where: { deletedAt: null, OR: [{ caseNo: like }, { title: like }, { rootCause: like }, { assetLabel: like }] },
      select: { id: true, caseNo: true, title: true, status: true, assetLabel: true, createdAt: true },
      take: TAKE,
    })),
    // ── หมวดที่เพิ่ม 2569-11-07 ──
    // IP ในทะเบียน (IPAM อ่านจาก AssetNetworkDetail) — ค้นด้วยป้ายได้ด้วย เช่น "A303"
    gate("network:view", () => prisma.assetNetworkDetail.findMany({
      where: { OR: [{ ipAddress: like }, { label: like }] },
      select: { ipAddress: true, label: true, asset: { select: { assetId: true, deviceName: true, brand: true, createdAt: true, category: { select: { nameTh: true } } } } },
      take: TAKE,
    })),
    // เครื่องที่ Agent สแกนเจอ — เฉพาะตอนพิมพ์รูปแบบ IP (ไม่งั้นคำทั่วไปไปชนชื่อเครื่องสุ่มเป็นร้อย)
    ipQuery ? gate("network:view", () => prisma.ipScanHost.findMany({
      where: { ip: { startsWith: q } },
      select: { ip: true, hostname: true, label: true, alive: true, vlanId: true, lastSeenAt: true },
      orderBy: { lastSeenAt: "desc" },
      take: TAKE,
    })) : Promise.resolve([]),
    // เบอร์: ตัวเลขเก็บหลายรูปแบบ ("086-330-1206", "(02-199-2111) 110") จึงดึงทั้งชุด (หลักสิบแถว) แล้วเทียบตัวเลขล้วนในโค้ด
    phoneQuery ? gate("network:view", () => prisma.asset.findMany({
      where: { phoneDetails: { phoneNumber: { not: null } } },
      select: { assetId: true, createdAt: true, location: true, phoneDetails: { select: { phoneNumber: true } }, department: { select: { name: true } }, assignedEmployee: { select: { fullName: true } } },
    })) : Promise.resolve([]),
    phoneQuery ? gate("network:view", () => prisma.sim.findMany({
      where: { deletedAt: null },
      select: { id: true, phoneNumber: true, carrier: true, createdAt: true, holderEmployee: { select: { fullName: true } } },
    })) : Promise.resolve([]),
    phoneQuery ? gate("network:view", () => prisma.phoneDirectoryEntry.findMany({
      where: { deletedAt: null },
      select: { id: true, number: true, kind: true, label: true, createdAt: true, department: { select: { name: true } } },
    })) : Promise.resolve([]),
    // WiFi — ไม่ select passwordEnc เด็ดขาด (ผลค้นหาไม่แสดงรหัส ต้องเปิดหน้า WiFi ซึ่งลงบันทึกการดูรหัส)
    gate("network:view", () => prisma.wifiNetwork.findMany({
      where: { OR: [{ ssid: like }, { note: like }] },
      select: { id: true, ssid: true, security: true, isGuest: true, hidden: true, createdAt: true, site: { select: { name: true } } },
      take: TAKE,
    })),
    gate("stock:view", () => prisma.stockItem.findMany({
      where: { isActive: true, OR: [{ name: like }, { sku: like }, { barcode: like }, { brand: like }, { model: like }] },
      select: { id: true, name: true, sku: true, brand: true, model: true, onHand: true, unit: true, reorderLevel: true, location: true, createdAt: true },
      take: TAKE,
    })),
    gate("masterdata:view", () => prisma.vendor.findMany({
      where: { OR: [{ name: like }, { serviceType: like }, { contacts: { some: { name: like } } }] },
      select: { id: true, name: true, serviceType: true, status: true, createdAt: true, contacts: { select: { name: true, phone: true }, orderBy: [{ isPrimary: "desc" }, { id: "asc" }], take: 1 } },
      take: TAKE,
    })),
    phoneQuery ? gate("masterdata:view", () => prisma.vendorContact.findMany({
      where: { phone: { not: null } },
      select: { name: true, phone: true, vendor: { select: { id: true, name: true, createdAt: true } } },
    })) : Promise.resolve([]),
    gate("software:view", () => prisma.softwareLicense.findMany({
      where: { deletedAt: null, OR: [{ softwareName: like }, { publisher: like }, { vendorName: like }] },
      select: { id: true, softwareName: true, publisher: true, licenseType: true, totalSeats: true, expiryDate: true, createdAt: true },
      take: TAKE,
    })),
  ]);

  const phoneHit = (number: string) => phoneDigits(number).includes(qDigits);
  const ipFromAssets = new Set(ipAssets.map((n) => n.ipAddress).filter(Boolean));

  const hits: SearchHit[] = [
    ...assets.map((r) => ({
      type: "asset" as const,
      href: `/assets/item/${r.assetId}`,
      title: r.assetId,
      // ค้นด้วยรหัสเดิม (เปลี่ยนรหัสแล้ว) — บอกให้รู้ว่าทำไมเครื่องนี้ขึ้นมา ทั้งที่รหัสบนหัวไม่ตรงกับที่พิมพ์
      sub: [
        r.previousAssetIds.some((p) => p.toUpperCase() === q.toUpperCase()) ? `รหัสเดิม ${q.toUpperCase()}` : null,
        r.deviceName, r.brand, r.assignedEmployee?.fullName, r.category.nameTh,
      ].filter(Boolean).join(" · "),
      score: scoreHit(q, [r.assetId, ...r.previousAssetIds, r.serialNo, r.deviceName, r.brand, r.assignedEmployee?.fullName]),
      recency: r.createdAt.getTime(),
    })),
    ...components.map((c) => ({
      type: "component" as const,
      href: `/assets/item/${c.asset.assetId}`,
      title: [COMPONENT_LABEL_TH[c.componentType] ?? c.componentType, c.brand, c.model].filter(Boolean).join(" "),
      // ต้องบอกว่า "แมตช์เพราะอะไร" ไม่งั้นผู้ใช้จะงงว่าทำไมเครื่องนี้ขึ้นมา
      sub: `ชิ้นส่วนใน ${c.asset.assetId}${c.asset.deviceName ? ` · ${c.asset.deviceName}` : ""}`,
      score: scoreHit(q, [c.brand, c.model, c.serialNo, c.spec]),
      recency: c.createdAt.getTime(),
    })),
    ...tickets.map((t) => ({
      type: "repair" as const,
      href: `/repairs/${t.ticketNo}`,
      title: t.ticketNo,
      sub: [t.asset?.assetId, t.asset?.deviceName, t.symptom].filter(Boolean).join(" · "),
      score: scoreHit(q, [t.ticketNo, t.symptom, t.vendorName, t.asset?.assetId]),
      recency: t.createdAt.getTime(),
    })),
    ...requests.map((r) => ({
      type: "request" as const,
      href: `/repairs/requests/${r.id}`,
      title: r.requestNo,
      // ติดป้าย stream ให้ HIS/CRM แยกจากคำร้อง IT ทั่วไป (it_support ไม่มีป้ายเลย — ตรงกับ badge บนบอร์ด)
      sub: [r.stream.code !== "it_support" ? r.stream.name : null, r.reporterName, r.location].filter(Boolean).join(" · "),
      score: scoreHit(q, [r.requestNo, r.reporterName, r.description, r.location]),
      recency: r.createdAt.getTime(),
    })),
    ...procurements.map((r) => ({
      type: "procurement" as const,
      href: `/procurement/${r.requestNo}`,
      title: r.requestNo,
      sub: [r.reporterName, r.department?.name, r.items.map((i) => i.itemDescription).join(", ")].filter(Boolean).join(" · "),
      score: scoreHit(q, [r.requestNo, r.reporterName, r.department?.name ?? null, ...r.items.map((i) => i.itemDescription)]),
      recency: r.createdAt.getTime(),
    })),
    ...loans.map((l) => ({
      type: "loan" as const,
      href: `/loans/${l.loanNo}`,
      title: l.loanNo,
      sub: [[l.borrowerName, l.borrowerSurname].filter(Boolean).join(" "), l.asset?.assetId].filter(Boolean).join(" · "),
      score: scoreHit(q, [l.loanNo, l.borrowerName, l.borrowerSurname, l.purpose]),
      recency: l.createdAt.getTime(),
    })),
    ...employees.map((e) => ({
      type: "employee" as const,
      // ยังไม่มีหน้ารายพนักงาน — พาไปแท็บพนักงานในหน้าตั้งค่า (ที่ที่จัดการได้จริง)
      href: `/settings?tab=employees&q=${encodeURIComponent(e.fullName)}`,
      title: e.fullName,
      sub: [e.nickname, e.jobTitle, e.department?.name].filter(Boolean).join(" · "),
      score: scoreHit(q, [e.fullName, e.nickname, e.email, e.employeeCode, e.phone]),
      recency: 0,
    })),
    ...articles.map((a) => ({
      type: "kb" as const,
      href: `/kb/article/${a.id}`,
      title: a.title,
      sub: [a.articleCode, a.summary].filter(Boolean).join(" · "),
      score: scoreHit(q, [a.articleCode, a.title, a.summary]),
      recency: a.updatedAt.getTime(),
    })),
    ...contracts.map((c) => ({
      type: "contract" as const,
      // 2569-09-23 — สัญญามีหน้าเต็มของตัวเองแล้ว (/contracts/[contractNo]) ไม่ต้องอ้อมผ่านหน้าร้านอีก
      href: `/contracts/${c.contractNo}`,
      title: c.contractNo,
      sub: c.title,
      score: scoreHit(q, [c.contractNo, c.title, c.vendorName]),
      recency: c.createdAt.getTime(),
    })),
    ...accessRequests.map((r) => ({
      type: "access_request" as const,
      href: `/access-requests/${r.id}`,
      title: r.requestNo,
      sub: [accessRequestKindLabel(r.kind), [r.firstName, r.lastName].filter(Boolean).join(" ")].filter(Boolean).join(" · "),
      score: scoreHit(q, [r.requestNo, r.firstName, r.lastName, r.employeeCode]),
      recency: r.createdAt.getTime(),
    })),
    ...incidents.map((i) => ({
      type: "incident" as const,
      href: `/incidents/${i.id}`,
      title: i.title,
      sub: [{ network: "Network", server: "Server", cloud: "Cloud" }[i.category], i.detectedAt.toLocaleDateString("th-TH", { timeZone: TH_TIME_ZONE })].filter(Boolean).join(" · "),
      score: scoreHit(q, [i.title, i.cause]),
      recency: i.detectedAt.getTime(),
    })),
    ...kpiMetrics.map((m) => ({
      type: "kpi" as const,
      href: `/kpi/${m.key}`,
      title: m.name,
      sub: { monthly: "รายเดือน", quarterly: "รายไตรมาส", yearly: "รายปี" }[m.cadence],
      // ต้องรวม indicator ในการให้คะแนนด้วย ไม่งั้นแถวที่แมตช์ผ่าน OR ข้างบนเพราะ indicator ล้วน
      // (ไม่ตรงทั้ง name/key เลย) จะได้คะแนน 0 แล้วโดน .filter(score > 0) กรองทิ้งเงียบๆ
      score: scoreHit(q, [m.name, m.key, m.indicator]),
      recency: 0,
    })),
    ...designRequests.map((r) => ({
      type: "design_request" as const,
      href: `/design/${r.id}`,
      title: r.requestNo,
      sub: [r.requesterName, r.title].filter(Boolean).join(" · "),
      score: scoreHit(q, [r.requestNo, r.requesterName, r.title, r.workType]),
      recency: r.createdAt.getTime(),
    })),
    ...budgetProjects.map((p) => ({
      type: "budget_project" as const,
      href: `/budget/projects/${p.id}`,
      title: p.name,
      sub: [p.team, p.picEmail].filter(Boolean).join(" · "),
      score: scoreHit(q, [p.name, p.team, p.picEmail]),
      recency: p.createdAt.getTime(),
    })),
    ...ideas.map((i) => ({
      type: "idea" as const,
      href: `/ideas/${i.id}`,
      title: i.title,
      sub: [i.ideaNo, i.reporterName].filter(Boolean).join(" · "),
      score: scoreHit(q, [i.ideaNo, i.title, i.reporterName]),
      recency: i.createdAt.getTime(),
    })),
    ...rcaCases.map((r) => ({
      type: "rca_case" as const,
      href: `/rca/${r.caseNo}`,
      title: r.title,
      sub: [r.caseNo, r.assetLabel].filter(Boolean).join(" · "),
      score: scoreHit(q, [r.caseNo, r.title, r.assetLabel]),
      recency: r.createdAt.getTime(),
    })),
    ...ipAssets.filter((n) => n.ipAddress).map((n) => ({
      type: "ip" as const,
      href: `/assets/item/${n.asset.assetId}`,
      title: n.ipAddress!,
      sub: [n.label, n.asset.brand, n.asset.assetId].filter(Boolean).join(" · "),
      score: scoreHit(q, [n.ipAddress, n.label]),
      recency: n.asset.createdAt.getTime(),
      copy: n.ipAddress!,
      facts: [
        ...(n.label ? [{ k: "ป้าย", v: n.label }] : []),
        { k: "อุปกรณ์", v: [n.asset.assetId, n.asset.brand, n.asset.deviceName].filter(Boolean).join(" · ") },
        { k: "ประเภท", v: n.asset.category.nameTh },
      ],
      alt: { label: "ดูใน IPAM", href: "/network/ipam" },
    })),
    ...ipHosts.filter((h) => h.ip && !ipFromAssets.has(h.ip)).map((h) => ({
      type: "ip" as const,
      href: "/tools/ip-scanner",
      title: h.ip!,
      sub: ["สแกนเจอ", `VLAN ${h.vlanId}`, h.label ?? h.hostname ?? "ยังไม่ผูกทะเบียน"].join(" · "),
      score: scoreHit(q, [h.ip, h.hostname, h.label]),
      recency: h.lastSeenAt.getTime(),
      copy: h.ip!,
      val: "ไม่รู้จัก",
      facts: [
        { k: "VLAN", v: String(h.vlanId) },
        { k: "สถานะ", v: h.alive ? "ออนไลน์ตอนสแกนล่าสุด" : "ไม่ตอบในการสแกนล่าสุด" },
        { k: "สแกนล่าสุด", v: formatDate(h.lastSeenAt) },
        ...(h.hostname ? [{ k: "ชื่อเครื่อง", v: h.hostname }] : []),
      ],
    })),
    ...deskPhones.filter((a) => a.phoneDetails?.phoneNumber && phoneHit(a.phoneDetails.phoneNumber)).slice(0, TAKE).map((a) => ({
      type: "phone" as const,
      href: `/assets/item/${a.assetId}`,
      title: a.phoneDetails!.phoneNumber!,
      sub: ["โทรตั้งโต๊ะ", `เครื่อง ${a.assetId}`, a.department?.name, a.assignedEmployee?.fullName].filter(Boolean).join(" · "),
      score: scoreHit(qDigits, [phoneDigits(a.phoneDetails!.phoneNumber)]),
      recency: a.createdAt.getTime(),
      copy: a.phoneDetails!.phoneNumber!,
      facts: [
        { k: "ชนิด", v: "โทรตั้งโต๊ะ" },
        { k: "เครื่อง", v: a.assetId },
        { k: "แผนก", v: a.department?.name ?? "ยังไม่ระบุ" },
        ...(a.location ? [{ k: "สถานที่", v: a.location }] : []),
      ],
      alt: { label: "ทะเบียนเบอร์", href: "/network/phone-directory" },
    })),
    ...sims.filter((s) => phoneHit(s.phoneNumber)).slice(0, TAKE).map((s) => ({
      type: "phone" as const,
      href: "/network/phone-directory",
      title: s.phoneNumber,
      sub: ["SIM", s.carrier, s.holderEmployee?.fullName].filter(Boolean).join(" · "),
      score: scoreHit(qDigits, [phoneDigits(s.phoneNumber)]),
      recency: s.createdAt.getTime(),
      copy: s.phoneNumber,
      facts: [
        { k: "ชนิด", v: "SIM" },
        { k: "เครือข่าย", v: s.carrier ?? "ไม่ระบุ" },
        { k: "ผู้ถือ", v: s.holderEmployee?.fullName ?? "ไม่ระบุ" },
      ],
    })),
    ...phoneEntries.filter((e) => phoneHit(e.number)).slice(0, TAKE).map((e) => ({
      type: "phone" as const,
      href: "/network/phone-directory",
      title: e.number,
      sub: [e.label, e.department?.name].filter(Boolean).join(" · "),
      score: scoreHit(qDigits, [phoneDigits(e.number)]),
      recency: e.createdAt.getTime(),
      copy: e.number,
      facts: [{ k: "ชื่อ", v: e.label }, { k: "แผนก", v: e.department?.name ?? "ไม่ระบุ" }],
    })),
    ...vendorPhones.filter((c) => c.phone && phoneHit(c.phone)).slice(0, TAKE).map((c) => ({
      type: "phone" as const,
      href: `/vendors/${c.vendor.id}`,
      title: c.phone!,
      sub: ["ร้าน", c.vendor.name, c.name !== c.vendor.name ? c.name : null].filter(Boolean).join(" · "),
      score: scoreHit(qDigits, [phoneDigits(c.phone)]),
      recency: c.vendor.createdAt.getTime(),
      copy: c.phone!,
      facts: [{ k: "ร้าน", v: c.vendor.name }, { k: "ผู้ติดต่อ", v: c.name }],
    })),
    ...wifis.map((w) => ({
      type: "wifi" as const,
      href: "/network/wifi",
      title: w.ssid,
      sub: [w.security, w.site.name, w.isGuest ? "วงแขก" : null, w.hidden ? "ซ่อนชื่อวง" : null].filter(Boolean).join(" · "),
      score: scoreHit(q, [w.ssid]) || 30,
      recency: w.createdAt.getTime(),
      copy: w.ssid,
      facts: [{ k: "ความปลอดภัย", v: w.security }, { k: "สาขา", v: w.site.name }],
    })),
    ...stockItems.map((s) => {
      const low = s.onHand <= 0 || s.onHand < s.reorderLevel;
      return {
        type: "stock" as const,
        href: `/stock/${s.id}`,
        title: s.name,
        sub: [s.brand, s.location ?? "ไม่ระบุที่เก็บ"].filter(Boolean).join(" · "),
        score: scoreHit(q, [s.name, s.sku, s.brand, s.model]) || 30,
        recency: s.createdAt.getTime(),
        val: s.onHand <= 0 ? "หมด" : `${s.onHand} ${s.unit}`,
        tone: low ? ("crit" as const) : ("ok" as const),
        facts: [
          { k: "คงเหลือ", v: `${s.onHand} ${s.unit}` },
          { k: "จุดสั่งซื้อ", v: `${s.reorderLevel} ${s.unit}` },
          { k: "ที่เก็บ", v: s.location ?? "ไม่ระบุ" },
          ...(s.model ? [{ k: "รุ่น", v: s.model }] : []),
          ...(s.sku ? [{ k: "SKU", v: s.sku }] : []),
        ],
      };
    }),
    ...vendors.map((v) => ({
      type: "vendor" as const,
      href: `/vendors/${v.id}`,
      title: v.name,
      sub: v.serviceType ?? (v.status === "active" ? "ผู้ให้บริการ" : "เลิกใช้แล้ว"),
      score: scoreHit(q, [v.name, v.serviceType, v.contacts[0]?.name]) || 30,
      recency: v.createdAt.getTime(),
      copy: v.contacts[0]?.phone ?? undefined,
      facts: [
        ...(v.contacts[0] ? [{ k: "ผู้ติดต่อหลัก", v: v.contacts[0].name }] : []),
        ...(v.contacts[0]?.phone ? [{ k: "เบอร์", v: v.contacts[0].phone }] : []),
        ...(v.serviceType ? [{ k: "บริการ", v: v.serviceType }] : []),
      ],
    })),
    ...softwares.map((s) => ({
      type: "software" as const,
      href: `/software/${s.id}`,
      title: s.softwareName ?? "(ไม่มีชื่อ)",
      sub: [s.publisher, s.licenseType, s.expiryDate ? `หมด ${formatDate(s.expiryDate)}` : null].filter(Boolean).join(" · "),
      score: scoreHit(q, [s.softwareName, s.publisher]) || 30,
      recency: s.createdAt.getTime(),
      val: s.totalSeats != null ? `${s.totalSeats} ที่นั่ง` : undefined,
      facts: [
        ...(s.publisher ? [{ k: "ผู้ผลิต", v: s.publisher }] : []),
        ...(s.licenseType ? [{ k: "ชนิด", v: s.licenseType }] : []),
        ...(s.expiryDate ? [{ k: "หมดอายุ", v: formatDate(s.expiryDate) }] : []),
      ],
    })),
  ].filter((h) => h.score > 0);

  // 40 ไม่ใช่ 20 — หน้าต่างใหม่มีชิปกรองหมวด ต้องมีผลพอให้แต่ละหมวดไม่เหลือ 1–2 แถวเพราะโดนตัดก่อน
  return rankHits(hits).slice(0, 40);
}

/** prefix ของหน้าที่ผู้ใช้ไม่มีสิทธิ์ดู — ให้หน้าต่างค้นหากรอง "หน้าในระบบ" ตรงกับเมนูของคนนั้น (แหล่งเดียวกับ sidebar) */
export async function searchDeniedPrefixes(): Promise<string[]> {
  const op = await requireAuth();
  const caps = await operatorCaps(op);
  return deniedPrefixes((c) => caps.has(c));
}

/** หมวดคลังที่ตั้งไว้เก็บอะไหล่เปลี่ยนชิ้นส่วน (เพิ่ม 2569-08-24 — ดู CLAUDE.md "Asset Categories" #16)
 * ใช้จำกัดขอบเขตค่าเริ่มต้นของตัวเลือกอะไหล่ในตั๋วซ่อม กันเบิกผิดของ (ดู searchStockItems ด้านล่าง) */
const SPARE_PARTS_CATEGORY_CODE = "16";

/** ค้นหาอะไหล่ในคลัง (สำหรับเบิกอะไหล่เข้าใบซ่อม) — query ว่างคืนรายการแรกๆ ให้ไล่ดูได้เลย ไม่ต้องพิมพ์ก่อน
 * ค่าเริ่มต้นกรองเฉพาะหมวด "อะไหล่" (16) เท่านั้น — ส่ง allCategories:true เพื่อค้นข้ามหมวดทั้งระบบ (ปุ่ม
 * "ค้นหาทุกหมวด" แยกต่างหากใน UI กันเผลอเบิกของนอกหมวดแบบไม่รู้ตัว) */
export async function searchStockItems(query: string, opts?: { allCategories?: boolean }): Promise<
  { id: number; name: string; sku: string | null; onHand: number; unit: string; unitPrice: number | null; warrantyEnd: string | null }[]
> {
  await requireAuth();
  const rows = await prisma.stockItem.findMany({
    where: {
      isActive: true,
      // เบิกได้เฉพาะของที่ยังมีในคลังจริง — อะไหล่ที่สั่งมาเฉพาะงานจะค้างเป็น 0 ถาวรหลังเบิกเข้าใบซ่อม
      // (ดู purchasePartForRepair) ถ้ายังโชว์อยู่ในตัวเลือก รายการจะยาวขึ้นเรื่อย ๆ ด้วยของที่กดไปก็เบิกไม่ได้
      onHand: { gt: 0 },
      ...(opts?.allCategories ? {} : { category: { code: SPARE_PARTS_CATEGORY_CODE } }),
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
  return rows.map((r) => ({
    id: r.id, name: r.name, sku: r.sku, onHand: r.onHand, unit: r.unit,
    unitPrice: r.unitPrice != null ? Number(r.unitPrice) : null,
    warrantyEnd: r.warrantyEnd ? r.warrantyEnd.toISOString().slice(0, 10) : null,
  }));
}

/**
 * ข้อมูลของเครื่องสำหรับหัวหน้าต่าง "โอนออกนอกองค์กร" — ดึงตอนเปิดหน้าต่าง (หน้ารายการมี AssetActions เป็นร้อยแถว)
 * คืนเป็นข้อความที่จัดรูปแล้วทั้งหมด (วันที่คิดฝั่ง server ตามเวลาไทย) · todayISO ใช้เป็นเพดานของช่องวันที่ส่งมอบ
 */
export async function getTransferOutFacts(assetId: number): Promise<{
  name: string; assetId: string; model: string; serialNo: string | null; place: string;
  addedOn: string | null; price: string | null; warrantyEnd: string | null; warrantyActive: boolean;
  holder: string | null; isComputer: boolean; todayISO: string;
} | null> {
  await requireAuth();
  const a = await prisma.asset.findUnique({
    where: { id: assetId },
    select: {
      assetId: true, deviceName: true, itemType: true, brand: true, series: true, serialNo: true, location: true,
      dateAdded: true, purchasePrice: true, warrantyEnd: true,
      site: { select: { name: true } }, category: { select: { nameTh: true } },
      assignedEmployee: { select: { fullName: true } }, computerSpecs: { select: { assetId: true } },
    },
  });
  if (!a) return null;
  const model = [a.brand, a.series].filter(Boolean).join(" ");
  const warrantyDays = daysUntil(a.warrantyEnd);
  return {
    name: a.deviceName?.trim() || model || a.assetId,
    assetId: a.assetId,
    model: [model, a.itemType || a.category?.nameTh].filter(Boolean).join(" · "),
    serialNo: a.serialNo,
    place: [a.site?.name, a.location].filter(Boolean).join(" "),
    addedOn: a.dateAdded ? formatDate(a.dateAdded) : null,
    price: a.purchasePrice != null ? `${Number(a.purchasePrice).toLocaleString("th-TH")} บาท` : null,
    warrantyEnd: a.warrantyEnd ? formatDate(a.warrantyEnd) : null,
    warrantyActive: warrantyDays != null && warrantyDays >= 0,
    holder: a.assignedEmployee?.fullName ?? null,
    isComputer: a.computerSpecs != null,
    todayISO: todayISOInThailand(),
  };
}
