import "server-only";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";

/**
 * ข้อมูล dropdown ที่ใช้ซ้ำทั้งระบบ (แผนก / ผู้ขาย / หมวด / พนักงาน / ห้อง / ยี่ห้อชิ้นส่วน)
 *
 * ทำไมต้อง cache: หน้ารายละเอียดอุปกรณ์ยิง query พวกนี้ใหม่ "ทุกครั้งที่เปิดดูเครื่องหนึ่งเครื่อง"
 * ทั้งที่ข้อมูลเปลี่ยนเดือนละไม่กี่ครั้ง — 6 query ต่อการเปิดหน้าหนึ่งครั้ง กลายเป็น 0 เมื่อ cache อุ่น
 * หน้ารายการอุปกรณ์ก็ดึงแผนกซ้ำแบบเดียวกัน
 *
 * invalidation ใช้ **สองชั้น** โดยตั้งใจ:
 * 1. `revalidateTag` ที่จุดเขียน (masterdata.ts) — ทำให้ของใหม่โผล่ทันที
 * 2. `revalidate: LOOKUP_TTL` เป็นตาข่ายรอง — ตารางพวกนี้ถูกเขียนจาก 8 ไฟล์ ~40 จุด
 *    (masterdata, users, media, trash, floorplan, asset-components, assets, stock)
 *    ถ้าพลาด revalidateTag สักจุด ชั้นที่ 2 จะทำให้หายเองใน 1 นาที แทนที่จะค้างยาว
 *    จนกว่าจะ deploy ใหม่ — เลือกแบบนี้เพราะ "dropdown ไม่อัปเดต" เป็นบั๊กที่หาสาเหตุยากมาก
 *    และ 1 นาทีก็ยังตัด query ออกได้เกือบทั้งหมดอยู่ดี
 */
const LOOKUP_TTL = 60;

export const LOOKUP_TAGS = {
  departments: "lookup:departments",
  vendors: "lookup:vendors",
  categories: "lookup:categories",
  employees: "lookup:employees",
  rooms: "lookup:rooms",
  componentBrands: "lookup:component-brands",
} as const;

export const getDepartments = unstable_cache(
  () => prisma.department.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ["lk:departments"],
  { revalidate: LOOKUP_TTL, tags: [LOOKUP_TAGS.departments] },
);

export const getVendors = unstable_cache(
  () => prisma.vendor.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ["lk:vendors"],
  { revalidate: LOOKUP_TTL, tags: [LOOKUP_TAGS.vendors] },
);

export const getAssetCategories = unstable_cache(
  () => prisma.assetCategory.findMany({ select: { id: true, code: true, nameTh: true }, orderBy: { code: "asc" } }),
  ["lk:categories"],
  { revalidate: LOOKUP_TTL, tags: [LOOKUP_TAGS.categories] },
);

export const getActiveEmployees = unstable_cache(
  () => prisma.employee.findMany({ where: { isActive: true }, select: { id: true, fullName: true }, orderBy: { fullName: "asc" } }),
  ["lk:employees"],
  { revalidate: LOOKUP_TTL, tags: [LOOKUP_TAGS.employees] },
);

/** เจ้าหน้าที่ IT (แผนกสารสนเทศ 10xx / เทคโนโลยีสารสนเทศ 50xx) — ผู้ดำเนินการเปลี่ยนแบต/หมึก */
export const getItEmployees = unstable_cache(
  () => prisma.employee.findMany({
    where: { isActive: true, department: { OR: [{ code: { startsWith: "10" } }, { code: { startsWith: "50" } }] } },
    select: { id: true, fullName: true }, orderBy: { fullName: "asc" },
  }),
  ["lk:it-employees"],
  { revalidate: LOOKUP_TTL, tags: [LOOKUP_TAGS.employees] },
);

/**
 * ห้องที่ผูกอุปกรณ์ได้ — กรองตามอาคารตั้งแต่ใน SQL
 * (ของเดิมดึงห้องทั้งองค์กรมาแล้วค่อยกรองด้วย JS ในหน้า)
 */
export function getRoomsForSite(siteId: number | null) {
  return unstable_cache(
    () => prisma.floorRoom.findMany({
      where: { kind: "room", ...(siteId != null ? { floorPlan: { siteId } } : {}) },
      select: { id: true, label: true, floorPlan: { select: { siteId: true, floorNo: true, name: true } } },
      orderBy: [{ floorPlan: { floorNo: "asc" } }, { sortOrder: "asc" }],
    }),
    ["lk:rooms", String(siteId ?? "all")],
    { revalidate: LOOKUP_TTL, tags: [LOOKUP_TAGS.rooms] },
  )();
}

/** ยี่ห้อชิ้นส่วนที่เคยกรอกไว้จริง — เอาไปรวมกับรายการตั้งต้นใน dropdown */
export const getComponentBrands = unstable_cache(
  () => prisma.assetComponent.findMany({
    where: { brand: { not: null } },
    select: { componentType: true, brand: true },
    distinct: ["componentType", "brand"],
  }),
  ["lk:component-brands"],
  { revalidate: LOOKUP_TTL, tags: [LOOKUP_TAGS.componentBrands] },
);
