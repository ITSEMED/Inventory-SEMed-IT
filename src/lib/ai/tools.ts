import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";

// Tool definition shape (provider-agnostic; JSON-Schema input)
type AssetTool = {
  name: string;
  description: string;
  input_schema: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
  };
};

// ─── Constants ───────────────────────────────────────────────────────────────

const VALID_STATUSES = ["active", "spare", "repair", "retired", "lost"] as const;
type AssetStatusValue = (typeof VALID_STATUSES)[number];

function isValidStatus(s: unknown): s is AssetStatusValue {
  return typeof s === "string" && (VALID_STATUSES as readonly string[]).includes(s);
}

function clampLimit(limit: unknown, fallback: number, max: number): number {
  const n = typeof limit === "number" ? Math.floor(limit) : fallback;
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(n, max);
}

function toISODate(d: Date | null | undefined): string | null {
  if (!d) return null;
  return d.toISOString().slice(0, 10);
}

function daysUntil(d: Date | null | undefined): number | null {
  if (!d) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((d.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

// ─── Tool Definitions ────────────────────────────────────────────────────────

export const assetTools: AssetTool[] = [
  {
    name: "search_assets",
    description:
      "ค้นหาอุปกรณ์ IT จากคำค้น (ชื่อเครื่อง, รหัสทรัพย์สิน asset_id, ยี่ห้อ, serial number, หรือชื่อพนักงานที่ถือครอง) แบบไม่สนตัวพิมพ์เล็กใหญ่ สามารถกรองตามหมวดหมู่ (category code เช่น '01' คอมพิวเตอร์, '02' จอ, '14' เครื่องพิมพ์), สถานะ (active/spare/repair/retired/lost) และชื่อแผนก คืนค่าเป็นรายการอุปกรณ์พร้อมฟิลด์สำคัญ",
    input_schema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "คำค้น — ค้นในชื่อเครื่อง/รหัสทรัพย์สิน/ยี่ห้อ/serial/ชื่อผู้ถือครอง",
        },
        category: {
          type: "string",
          description: "รหัสหมวดหมู่ 2 หลัก เช่น '01'=คอมพิวเตอร์, '02'=จอ, '05'=UPS, '14'=เครื่องพิมพ์",
        },
        status: {
          type: "string",
          enum: ["active", "spare", "repair", "retired", "lost"],
          description: "สถานะอุปกรณ์",
        },
        department: {
          type: "string",
          description: "ชื่อแผนก (contains, ไม่สนตัวพิมพ์)",
        },
        limit: {
          type: "number",
          description: "จำนวนผลลัพธ์สูงสุด (ค่าเริ่มต้น 20, สูงสุด 50)",
        },
      },
    },
  },
  {
    name: "count_assets",
    description:
      "นับจำนวนอุปกรณ์ในระบบ ถ้าระบุ groupBy จะคืนจำนวนแยกตามกลุ่ม (category=หมวดหมู่, status=สถานะ, department=แผนก, site=สาขา) ถ้าไม่ระบุจะคืนจำนวนรวมทั้งหมด",
    input_schema: {
      type: "object",
      properties: {
        groupBy: {
          type: "string",
          enum: ["category", "status", "department", "site"],
          description: "จัดกลุ่มการนับตามมิติที่เลือก",
        },
      },
    },
  },
  {
    name: "find_by_user",
    description:
      "ค้นหาอุปกรณ์ทั้งหมดที่จ่ายให้พนักงานคนหนึ่ง โดยค้นจากชื่อ-นามสกุลพนักงาน (contains, ไม่สนตัวพิมพ์) ใช้ตอบคำถามเช่น 'เครื่องของพนักงาน A อยู่ที่ไหน'",
    input_schema: {
      type: "object",
      properties: {
        userName: {
          type: "string",
          description: "ชื่อหรือบางส่วนของชื่อพนักงาน",
        },
      },
      required: ["userName"],
    },
  },
  {
    name: "warranty_expiring",
    description:
      "คืนรายการอุปกรณ์ที่ประกัน (warranty_end) จะหมดภายในจำนวนวันข้างหน้าที่กำหนด (ค่าเริ่มต้น 90 วัน) เรียงจากใกล้หมดก่อน พร้อมจำนวนวันคงเหลือ",
    input_schema: {
      type: "object",
      properties: {
        days: {
          type: "number",
          description: "จำนวนวันข้างหน้า (ค่าเริ่มต้น 90)",
        },
      },
    },
  },
  {
    name: "get_asset_detail",
    description:
      "ดึงรายละเอียดเต็มของอุปกรณ์ 1 ชิ้นจากรหัสทรัพย์สิน (asset_id) แบบตรงเป๊ะ รวมสเปคคอมพิวเตอร์ถ้ามี ใช้เมื่อผู้ใช้ต้องการข้อมูลละเอียดของเครื่องเฉพาะเครื่อง",
    input_schema: {
      type: "object",
      properties: {
        assetId: {
          type: "string",
          description: "รหัสทรัพย์สินแบบตรงเป๊ะ เช่น '11001005'",
        },
      },
      required: ["assetId"],
    },
  },
];

// ─── Executors ───────────────────────────────────────────────────────────────

const assetSelect = {
  assetId: true,
  deviceName: true,
  brand: true,
  series: true,
  location: true,
  status: true,
  warrantyEnd: true,
  category: { select: { code: true, nameTh: true } },
  department: { select: { name: true } },
  assignedEmployee: { select: { fullName: true } },
} satisfies Prisma.AssetSelect;

type AssetRow = Prisma.AssetGetPayload<{ select: typeof assetSelect }>;

function shapeAsset(a: AssetRow) {
  return {
    assetId: a.assetId,
    deviceName: a.deviceName ?? null,
    brand: a.brand ?? null,
    series: a.series ?? null,
    category: a.category ? `${a.category.code} ${a.category.nameTh}` : null,
    department: a.department?.name ?? null,
    location: a.location ?? null,
    assignedTo: a.assignedEmployee?.fullName ?? null,
    status: a.status,
    warrantyEnd: toISODate(a.warrantyEnd),
  };
}

async function searchAssets(input: {
  query?: string;
  category?: string;
  status?: string;
  department?: string;
  limit?: number;
}) {
  const limit = clampLimit(input.limit, 20, 50);
  const where: Prisma.AssetWhereInput = {};
  const and: Prisma.AssetWhereInput[] = [];

  if (input.query && input.query.trim()) {
    const q = input.query.trim();
    and.push({
      OR: [
        { deviceName: { contains: q, mode: "insensitive" } },
        { assetId: { contains: q, mode: "insensitive" } },
        { brand: { contains: q, mode: "insensitive" } },
        { serialNo: { contains: q, mode: "insensitive" } },
        { assignedEmployee: { fullName: { contains: q, mode: "insensitive" } } },
      ],
    });
  }
  if (input.category && input.category.trim()) {
    and.push({ category: { code: input.category.trim() } });
  }
  if (isValidStatus(input.status)) {
    where.status = input.status;
  }
  if (input.department && input.department.trim()) {
    and.push({ department: { name: { contains: input.department.trim(), mode: "insensitive" } } });
  }
  if (and.length) where.AND = and;

  const rows = await prisma.asset.findMany({
    where,
    select: assetSelect,
    take: limit,
    orderBy: { assetId: "asc" },
  });

  return { count: rows.length, assets: rows.map(shapeAsset) };
}

async function countAssets(input: { groupBy?: "category" | "status" | "department" | "site" }) {
  const groupBy = input.groupBy;

  if (!groupBy) {
    const total = await prisma.asset.count();
    return { total };
  }

  if (groupBy === "status") {
    const grouped = await prisma.asset.groupBy({ by: ["status"], _count: { _all: true } });
    return {
      groupBy,
      counts: grouped.map((g) => ({ key: g.status, count: g._count._all })),
    };
  }

  if (groupBy === "category") {
    const grouped = await prisma.asset.groupBy({ by: ["categoryId"], _count: { _all: true } });
    const cats = await prisma.assetCategory.findMany({ select: { id: true, code: true, nameTh: true } });
    const map = new Map(cats.map((c) => [c.id, `${c.code} ${c.nameTh}`]));
    return {
      groupBy,
      counts: grouped.map((g) => ({ key: map.get(g.categoryId) ?? String(g.categoryId), count: g._count._all })),
    };
  }

  if (groupBy === "department") {
    const grouped = await prisma.asset.groupBy({ by: ["departmentId"], _count: { _all: true } });
    const depts = await prisma.department.findMany({ select: { id: true, name: true } });
    const map = new Map(depts.map((d) => [d.id, d.name]));
    return {
      groupBy,
      counts: grouped.map((g) => ({
        key: g.departmentId == null ? "(ไม่ระบุแผนก)" : map.get(g.departmentId) ?? String(g.departmentId),
        count: g._count._all,
      })),
    };
  }

  // site
  const grouped = await prisma.asset.groupBy({ by: ["siteId"], _count: { _all: true } });
  const sites = await prisma.site.findMany({ select: { id: true, code: true, name: true } });
  const map = new Map(sites.map((s) => [s.id, `${s.code} ${s.name}`]));
  return {
    groupBy,
    counts: grouped.map((g) => ({
      key: g.siteId == null ? "(ไม่ระบุสาขา)" : map.get(g.siteId) ?? String(g.siteId),
      count: g._count._all,
    })),
  };
}

async function findByUser(input: { userName: string }) {
  const name = (input.userName ?? "").trim();
  if (!name) return { count: 0, assets: [], note: "กรุณาระบุชื่อพนักงาน" };

  const rows = await prisma.asset.findMany({
    where: { assignedEmployee: { fullName: { contains: name, mode: "insensitive" } } },
    select: {
      assetId: true,
      deviceName: true,
      location: true,
      status: true,
      category: { select: { code: true, nameTh: true } },
      assignedEmployee: { select: { fullName: true } },
    },
    take: 50,
    orderBy: { assetId: "asc" },
  });

  return {
    count: rows.length,
    assets: rows.map((a) => ({
      assetId: a.assetId,
      deviceName: a.deviceName ?? null,
      category: a.category ? `${a.category.code} ${a.category.nameTh}` : null,
      location: a.location ?? null,
      status: a.status,
      assignedTo: a.assignedEmployee?.fullName ?? null,
    })),
  };
}

async function warrantyExpiring(input: { days?: number }) {
  const days = clampLimit(input.days, 90, 3650);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const until = new Date(today);
  until.setDate(until.getDate() + days);

  const rows = await prisma.asset.findMany({
    where: { warrantyEnd: { gte: today, lte: until } },
    select: assetSelect,
    orderBy: { warrantyEnd: "asc" },
    take: 50,
  });

  // คืนข้อมูลเครื่องเต็มชุดเดียวกับ search_assets — เดิมคืนแค่รหัส/ชื่อ/วันหมดประกัน ทำให้ AI ต้องไล่เรียก
  // get_asset_detail ทีละเครื่องเพื่อหาแผนก/สถานะ (ช้า และชนเพดานรอบเรียก tool เมื่อรายการยาว)
  return {
    days,
    count: rows.length,
    assets: rows.map((a) => ({ ...shapeAsset(a), daysLeft: daysUntil(a.warrantyEnd) })),
  };
}

async function getAssetDetail(input: { assetId: string }) {
  const id = (input.assetId ?? "").trim();
  if (!id) return { error: "กรุณาระบุ asset_id" };

  const a = await prisma.asset.findUnique({
    where: { assetId: id },
    select: {
      assetId: true,
      deviceName: true,
      itemType: true,
      brand: true,
      series: true,
      serialNo: true,
      location: true,
      status: true,
      dateAdded: true,
      warrantyEnd: true,
      warrantyAdvice: true,
      purchasePrice: true,
      remark: true,
      category: { select: { code: true, nameTh: true } },
      department: { select: { name: true } },
      site: { select: { code: true, name: true } },
      assignedEmployee: { select: { fullName: true } },
      vendor: { select: { name: true } },
      computerSpecs: {
        select: {
          deviceType: true,
          cpu: true,
          ram: true,
          vga: true,
          storage: true,
          motherboard: true,
          psu: true,
          caseChassis: true,
          cooler: true,
          otherSpec: true,
          monitorInfo: true,
          osLicenseType: true,
          osGenuine: true,
          edrInstalled: true,
        },
      },
    },
  });

  if (!a) return { error: `ไม่พบอุปกรณ์รหัส ${id}` };

  return {
    assetId: a.assetId,
    deviceName: a.deviceName ?? null,
    itemType: a.itemType ?? null,
    category: a.category ? `${a.category.code} ${a.category.nameTh}` : null,
    brand: a.brand ?? null,
    series: a.series ?? null,
    serialNo: a.serialNo ?? null,
    department: a.department?.name ?? null,
    site: a.site ? `${a.site.code} ${a.site.name}` : null,
    location: a.location ?? null,
    assignedTo: a.assignedEmployee?.fullName ?? null,
    status: a.status,
    dateAdded: toISODate(a.dateAdded),
    warrantyEnd: toISODate(a.warrantyEnd),
    warrantyAdvice: a.warrantyAdvice ?? null,
    purchasePrice: a.purchasePrice ? Number(a.purchasePrice) : null,
    vendor: a.vendor?.name ?? null,
    remark: a.remark ?? null,
    computerSpecs: a.computerSpecs
      ? {
          deviceType: a.computerSpecs.deviceType ?? null,
          cpu: a.computerSpecs.cpu ?? null,
          ram: a.computerSpecs.ram ?? null,
          vga: a.computerSpecs.vga ?? null,
          storage: a.computerSpecs.storage ?? null,
          motherboard: a.computerSpecs.motherboard ?? null,
          psu: a.computerSpecs.psu ?? null,
          caseChassis: a.computerSpecs.caseChassis ?? null,
          cooler: a.computerSpecs.cooler ?? null,
          otherSpec: a.computerSpecs.otherSpec ?? null,
          monitor: a.computerSpecs.monitorInfo ?? null,
          osLicense: a.computerSpecs.osLicenseType ?? null,
          osGenuine: a.computerSpecs.osGenuine,
          edrInstalled: a.computerSpecs.edrInstalled,
        }
      : null,
  };
}

// input มาจาก tool-call arguments ของ LLM — รูปร่างจริงขึ้นกับ `name` ที่รู้แค่ตอน runtime เท่านั้น
// แต่ละ case จึง cast ให้ตรงกับพารามิเตอร์ของฟังก์ชันปลายทางโดยตรง (Parameters<typeof fn>[0]) แทนการเดา
// ชนิดด้วยมือซ้ำอีกที — ยังต้องเชื่อว่า LLM ส่งฟิลด์มาครบตามสคีมาที่ประกาศไว้เหมือนโค้ดเดิม
export async function executeAssetTool(name: string, input: Record<string, unknown>): Promise<unknown> {
  switch (name) {
    case "search_assets":
      return searchAssets((input ?? {}) as Parameters<typeof searchAssets>[0]);
    case "count_assets":
      return countAssets((input ?? {}) as Parameters<typeof countAssets>[0]);
    case "find_by_user":
      return findByUser((input ?? {}) as Parameters<typeof findByUser>[0]);
    case "warranty_expiring":
      return warrantyExpiring((input ?? {}) as Parameters<typeof warrantyExpiring>[0]);
    case "get_asset_detail":
      return getAssetDetail((input ?? {}) as Parameters<typeof getAssetDetail>[0]);
    default:
      return { error: `ไม่รู้จักเครื่องมือ: ${name}` };
  }
}
