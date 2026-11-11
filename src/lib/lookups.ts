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
  stockBrands: "lookup:stock-brands",
  stockUnits: "lookup:stock-units",
  stockLocations: "lookup:stock-locations",
  stockVariantLabels: "lookup:stock-variant-labels",
  technicianNames: "lookup:technician-names",
  handedOverByNames: "lookup:handed-over-by-names",
  loanAccessories: "lookup:loan-accessories",
  upsBatteryBrands: "lookup:ups-battery-brands",
  tonerCartridgeModels: "lookup:toner-cartridge-models",
  rackLocations: "lookup:rack-locations",
  portRoomLabels: "lookup:port-room-labels",
  softwarePublishers: "lookup:software-publishers",
  vendorServiceTypes: "lookup:vendor-service-types",
} as const;

export const getDepartments = unstable_cache(
  // เดิมไม่กรอง deletedAt (แผนกที่ลบไปแล้วยังโผล่ใน dropdown) และไม่ select code (ทำป้าย "รหัส — ชื่อ"
  // ให้ตรงกับ 3 ฟอร์มสาธารณะไม่ได้) แก้พร้อมกันตอนย้ายฟอร์มสาธารณะมาใช้ helper นี้ (2569-08-20)
  () => prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, code: true, name: true }, orderBy: { name: "asc" } }),
  ["lk:departments-v2"], // ⚠️ เปลี่ยน key จากเดิม ("lk:departments") ตั้งใจ — ไม่งั้น entry เก่าที่ไม่มี code
  // อาจถูกเสิร์ฟต่อได้ถึง LOOKUP_TTL วิหลัง deploy ทำให้ departmentLabel() ได้ "undefined — ชื่อ"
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

/** รุ่นชิ้นส่วนที่เคยกรอกไว้จริง แยกตามหมวด — pattern เดียวกับ getComponentBrands */
export const getComponentModels = unstable_cache(
  () => prisma.assetComponent.findMany({
    where: { model: { not: null } },
    select: { componentType: true, model: true },
    distinct: ["componentType", "model"],
  }),
  ["lk:component-models"],
  { revalidate: LOOKUP_TTL, tags: [LOOKUP_TAGS.componentBrands] },
);

/** ยี่ห้อสต๊อกสิ้นเปลืองที่เคยกรอกไว้จริง — ใช้ทำ Combobox ในฟอร์มเพิ่ม/แก้รายการสต๊อก */
export const getStockBrands = unstable_cache(
  async () => {
    const rows = await prisma.stockItem.findMany({ where: { brand: { not: null } }, select: { brand: true }, distinct: ["brand"] });
    return rows.map((r) => r.brand as string);
  },
  ["lk:stock-brands"],
  { revalidate: LOOKUP_TTL, tags: [LOOKUP_TAGS.stockBrands] },
);

/** หน่วยนับสต๊อกสิ้นเปลืองที่เคยกรอกไว้จริง — รวมกับ preset ทั่วไปในฟอร์ม กันพิมพ์หน่วยผิด (เช่นพิมพ์ตัวเลขไปแทน) */
export const getStockUnits = unstable_cache(
  async () => {
    const rows = await prisma.stockItem.findMany({ select: { unit: true }, distinct: ["unit"] });
    return rows.map((r) => r.unit).filter((u) => !/^\d+$/.test(u.trim()));
  },
  ["lk:stock-units"],
  { revalidate: LOOKUP_TTL, tags: [LOOKUP_TAGS.stockUnits] },
);

/** ที่จัดเก็บสต๊อกสิ้นเปลืองที่เคยกรอกไว้จริง — ใช้ทำ Combobox กันพิมพ์ซ้ำ ๆ เอง (เช่น "ห้องไอที") */
export const getStockLocations = unstable_cache(
  async () => {
    const rows = await prisma.stockItem.findMany({ where: { location: { not: null } }, select: { location: true }, distinct: ["location"] });
    return rows.map((r) => r.location as string);
  },
  ["lk:stock-locations"],
  { revalidate: LOOKUP_TTL, tags: [LOOKUP_TAGS.stockLocations] },
);

/**
 * ค่า "สี/ตัวเลือก" ที่เคยกรอกไว้จริง — ใช้ทำ Combobox กันพิมพ์ "ดำ"/"สีดำ"/"Black" ไม่ตรงกัน
 * เพราะฟีเจอร์จัดกลุ่มตัวเลือกสี (สินค้าเดียวกันคนละสี) ใช้ค่านี้ตรง ๆ เป็นตัวจับกลุ่ม — พิมพ์เพี้ยน
 * ทำให้ตัวเลือกสีเดียวกันแยกเป็นคนละกลุ่มเงียบ ๆ โดยไม่มีใครสังเกต
 */
export const getStockVariantLabels = unstable_cache(
  async () => {
    const rows = await prisma.stockItem.findMany({ where: { variantLabel: { not: null } }, select: { variantLabel: true }, distinct: ["variantLabel"] });
    return rows.map((r) => r.variantLabel as string);
  },
  ["lk:stock-variant-labels"],
  { revalidate: LOOKUP_TTL, tags: [LOOKUP_TAGS.stockVariantLabels] },
);

/** ชื่อรายการและรุ่นของคลังที่มีอยู่แล้ว — ตัวเลือกของช่องชื่อ/รุ่นในฟอร์มแก้ไข (หน้า /stock คิดจากแถวที่โหลดมาแล้วแทน) */
export const getStockNamesAndModels = unstable_cache(
  async () => {
    const rows = await prisma.stockItem.findMany({ where: { isActive: true }, select: { name: true, model: true } });
    const uniq = (xs: (string | null)[]) => [...new Set(xs.map((x) => x?.trim()).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, "th"));
    return { names: uniq(rows.map((r) => r.name)), models: uniq(rows.map((r) => r.model)) };
  },
  ["lk:stock-names-models"],
  { revalidate: LOOKUP_TTL },
);

/** ชื่อช่างที่เคยกรอกไว้จริง (งาน PM + ใบซ่อมภายใน) — ช่างจากผู้รับเหมารายเดิม/ทีม IT เอง มาซ่อมซ้ำบ่อย
 *  ไม่อยากให้พิมพ์ชื่อเองทุกครั้ง */
export const getTechnicianNames = unstable_cache(
  async () => {
    const [visits, rounds, tickets] = await Promise.all([
      // ไม่รวมใบในถังขยะ — เดิมไม่กรอง ชื่อทดสอบจากใบนัดที่ลบไปแล้ว ("ช่าง 1", "กกกก") ค้างอยู่ใน dropdown (ผู้ใช้แจ้ง 2569-10-18)
      prisma.maintenanceVisit.findMany({ where: { technicianName: { not: null }, deletedAt: null }, select: { technicianName: true }, distinct: ["technicianName"] }),
      prisma.maintenanceVisitRound.findMany({ where: { technicianName: { not: null }, visit: { deletedAt: null } }, select: { technicianName: true }, distinct: ["technicianName"] }),
      prisma.repairTicket.findMany({ where: { technicianName: { not: null }, deletedAt: null }, select: { technicianName: true }, distinct: ["technicianName"] }),
    ]);
    return Array.from(new Set([...visits, ...rounds, ...tickets].map((r) => r.technicianName as string)));
  },
  ["lk:technician-names:v2"], // v2: เปลี่ยนเงื่อนไข (ตัดถังขยะ) — key ใหม่ให้ผลเก่าในแคชไม่ถูกใช้ต่อ
  { revalidate: LOOKUP_TTL, tags: [LOOKUP_TAGS.technicianNames] },
);

/** ชื่อ "ผู้ส่งซ่อม" ที่เคยพิมพ์เอง (handedOverByName แบบ free-text ไม่ผูก Employee) — เดิม
 *  EmployeeCombobox ค้นแค่ตาราง Employee จริง คนที่พิมพ์ชื่อเองครั้งก่อน (ไม่ใช่พนักงานในระบบ
 *  เช่น ญาติผู้ป่วย/บุคคลภายนอกที่มาส่งเครื่อง) จะหาไม่เจอเวลาเปิดใบซ่อมถัดไปแล้วพิมพ์ชื่อเดิมซ้ำ */
export const getHandedOverByNames = unstable_cache(
  async () => {
    const rows = await prisma.repairTicket.findMany({ where: { handedOverByName: { not: null } }, select: { handedOverByName: true }, distinct: ["handedOverByName"] });
    return rows.map((r) => r.handedOverByName as string);
  },
  ["lk:handed-over-by-names"],
  { revalidate: LOOKUP_TTL, tags: [LOOKUP_TAGS.handedOverByNames] },
);

/** ชื่อของแถมที่เคยกรอกไว้จริง (Asset.loanAccessories) — เสริม COMMON_ACCESSORIES แบบ hardcode ในฟอร์มยืม
 * ด้วยของจริงที่องค์กรนี้ใช้ กันพิมพ์ "อะแดปเตอร์ USB-C" ซ้ำมือทุกใบ */
export const getLoanAccessoryNames = unstable_cache(
  async () => {
    const rows = await prisma.asset.findMany({ where: { loanAccessories: { isEmpty: false } }, select: { loanAccessories: true } });
    return Array.from(new Set(rows.flatMap((r) => r.loanAccessories)));
  },
  ["lk:loan-accessories"],
  { revalidate: LOOKUP_TTL, tags: [LOOKUP_TAGS.loanAccessories] },
);

/** ยี่ห้อแบต UPS ที่เคยกรอกไว้จริง — ยี่ห้อแบตซ้ำกันบ่อยมากข้ามรอบเปลี่ยนแบต (Yuasa/Panasonic/Leoch ฯลฯ) */
export const getUpsBatteryBrands = unstable_cache(
  async () => {
    const rows = await prisma.upsBatteryReplacement.findMany({ where: { batteryBrand: { not: null } }, select: { batteryBrand: true }, distinct: ["batteryBrand"] });
    return rows.map((r) => r.batteryBrand as string);
  },
  ["lk:ups-battery-brands"],
  { revalidate: LOOKUP_TTL, tags: [LOOKUP_TAGS.upsBatteryBrands] },
);

/** รุ่นตลับหมึกที่เคยกรอกไว้จริง — เครื่องพิมพ์รุ่นเดิมมักใช้ตลับหมึกรุ่นเดิมซ้ำทุกครั้งที่เติม */
export const getTonerCartridgeModels = unstable_cache(
  async () => {
    const rows = await prisma.printerTonerReplacement.findMany({ where: { cartridgeModel: { not: null } }, select: { cartridgeModel: true }, distinct: ["cartridgeModel"] });
    return rows.map((r) => r.cartridgeModel as string);
  },
  ["lk:toner-cartridge-models"],
  { revalidate: LOOKUP_TTL, tags: [LOOKUP_TAGS.tonerCartridgeModels] },
);

/** ตำแหน่ง/ห้องของแร็คที่เคยกรอกไว้จริง — ตำแหน่งซ้ำกันบ่อยในตึก/ชั้นเดียวกัน */
export const getRackLocations = unstable_cache(
  async () => {
    const rows = await prisma.rack.findMany({ where: { location: { not: null } }, select: { location: true }, distinct: ["location"] });
    return rows.map((r) => r.location as string);
  },
  ["lk:rack-locations"],
  { revalidate: LOOKUP_TTL, tags: [LOOKUP_TAGS.rackLocations] },
);

/** ห้อง/สถานที่ของพอร์ตเครือข่ายที่เคยกรอกไว้จริง — ห้องเดียวกันมักมีพอร์ตซ้ำกันหลายจุด */
export const getPortRoomLabels = unstable_cache(
  async () => {
    const rows = await prisma.networkPort.findMany({ where: { roomLabel: { not: null } }, select: { roomLabel: true }, distinct: ["roomLabel"] });
    return rows.map((r) => r.roomLabel as string);
  },
  ["lk:port-room-labels"],
  { revalidate: LOOKUP_TTL, tags: [LOOKUP_TAGS.portRoomLabels] },
);

/** ผู้ผลิตซอฟต์แวร์ที่เคยกรอกไว้จริง — ซ้ำกันบ่อยมากข้าม license record (Microsoft/Adobe/Autodesk ฯลฯ) */
export const getSoftwarePublishers = unstable_cache(
  async () => {
    const rows = await prisma.softwareLicense.findMany({ where: { publisher: { not: null } }, select: { publisher: true }, distinct: ["publisher"] });
    return rows.map((r) => r.publisher as string);
  },
  ["lk:software-publishers"],
  { revalidate: LOOKUP_TTL, tags: [LOOKUP_TAGS.softwarePublishers] },
);

/** ประเภทบริการผู้ขาย/คู่สัญญาที่เคยกรอกไว้จริง — ซ้ำกันไม่กี่แบบ (ซ่อมปริ้นเตอร์, ISP, ทำความสะอาด ฯลฯ) */
export const getVendorServiceTypes = unstable_cache(
  async () => {
    const rows = await prisma.vendor.findMany({ where: { serviceType: { not: null } }, select: { serviceType: true }, distinct: ["serviceType"] });
    return rows.map((r) => r.serviceType as string);
  },
  ["lk:vendor-service-types"],
  { revalidate: LOOKUP_TTL, tags: [LOOKUP_TAGS.vendorServiceTypes] },
);
