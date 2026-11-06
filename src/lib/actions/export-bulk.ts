"use server";

import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { CATEGORY_SHEET_LIST, CATEGORY_SHEET_NAMES, EMPLOYEE_SHEET_NAME } from "@/lib/asset-category-sheets";

export type AssetExportRow = {
  "รหัสอุปกรณ์": string;
  "ชื่ออุปกรณ์": string;
  "ชนิด": string;
  "ยี่ห้อ": string;
  "รุ่น": string;
  "Serial": string;
  "แผนก": string;
  "สถานที่": string;
  "ผู้ใช้งาน": string;
  "ผู้ขาย": string;
  "วันที่ได้มา": string;
  "วันหมดประกัน": string;
  "ราคา": number | "";
  "สถานะ": string;
  "แก้ล่าสุดเมื่อ (ห้ามแก้)": string;
};

export type EmployeeExportRow = {
  "รหัสอ้างอิงระบบ (ห้ามแก้)": number;
  "รหัสพนักงาน": string;
  "ชื่อ-นามสกุล": string;
  "ชื่อเล่น": string;
  "อีเมล": string;
  "เบอร์โทร": string;
  "ตำแหน่ง": string;
  "แผนก": string;
  "ใช้งานอยู่": string;
  "ลบ (พิมพ์ Y)": string;
  "แก้ล่าสุดเมื่อ (ห้ามแก้)": string;
};

const STATUS_TH: Record<string, string> = {
  active: "active", spare: "spare", repair: "repair", retired: "retired", lost: "lost", transferred: "transferred",
};

/** ขอบเขตที่จะส่งออก — แยกได้เพื่อให้งานประจำวัน (แก้อุปกรณ์) ไม่ต้องแบกชีตพนักงานที่มีคอลัมน์ "ลบ"
 *  ติดไปด้วยทุกครั้ง (ไฟล์ที่ไม่มีชีตพนักงาน = ฝั่ง import ไม่แตะพนักงานเลย) */
export type ExportScope = "all" | "assets" | "employees";
/** เลือกส่งออกรายหมวด (หน้า /settings/bulk-import) — categoryCodes ว่าง = ไม่มีชีตอุปกรณ์ · ชีตหมวดที่ไม่ได้เลือกไม่อยู่ในไฟล์
 *  = ตอนนำเข้าไม่ถูกแตะ (ตัวนำเข้าดูเฉพาะชีตที่อยู่ในไฟล์อยู่แล้ว) */
export type ExportSelection = { categoryCodes: string[]; employees: boolean };

/** ข้อมูลสำหรับ export เป็นเวิร์กบุ๊ก (15 ชีตหมวดอุปกรณ์ + ชีตพนักงาน) — สร้างไฟล์จริงฝั่ง client */
export async function getBulkExportData(scope: ExportScope | ExportSelection = "all"): Promise<{
  assetSheets: { name: string; rows: AssetExportRow[] }[];
  employeeSheet: { name: string; rows: EmployeeExportRow[] } | null;
}> {
  await requireCap("import:run");

  const sel: ExportSelection = typeof scope === "string"
    ? { categoryCodes: scope === "employees" ? [] : Object.keys(CATEGORY_SHEET_NAMES), employees: scope !== "assets" }
    : { categoryCodes: scope.categoryCodes.filter((c) => c in CATEGORY_SHEET_NAMES), employees: !!scope.employees };
  const wantCodes = new Set(sel.categoryCodes);
  const wantAssets = wantCodes.size > 0;
  const wantEmployees = sel.employees;

  const [assets, employees] = await Promise.all([
    wantAssets
      ? prisma.asset.findMany({
          where: { category: { code: { in: [...wantCodes] } } },
          include: { category: { select: { code: true } }, department: true, assignedEmployee: true, vendor: true },
          orderBy: { assetId: "asc" },
        })
      : Promise.resolve([]),
    wantEmployees
      ? prisma.employee.findMany({
          where: { deletedAt: null },
          include: { department: { select: { name: true } } },
          orderBy: { fullName: "asc" },
        })
      : Promise.resolve([]),
  ]);

  const rowsByCode = new Map<string, AssetExportRow[]>();
  for (const code of Object.keys(CATEGORY_SHEET_NAMES)) rowsByCode.set(code, []);
  for (const a of assets) {
    const code = a.category.code;
    const bucket = rowsByCode.get(code);
    if (!bucket) continue; // หมวดที่ไม่รู้จัก (ไม่ควรเกิด) — ข้าม กันไฟล์พังทั้งก้อน
    bucket.push({
      "รหัสอุปกรณ์": a.assetId,
      "ชื่ออุปกรณ์": a.deviceName ?? "",
      "ชนิด": a.itemType ?? "",
      "ยี่ห้อ": a.brand ?? "",
      "รุ่น": a.series ?? "",
      "Serial": a.serialNo ?? "",
      "แผนก": a.department?.name ?? "",
      "สถานที่": a.location ?? "",
      "ผู้ใช้งาน": a.assignedEmployee?.fullName ?? "",
      "ผู้ขาย": a.vendor?.name ?? "",
      "วันที่ได้มา": a.dateAdded ? a.dateAdded.toISOString().slice(0, 10) : "",
      "วันหมดประกัน": a.warrantyEnd ? a.warrantyEnd.toISOString().slice(0, 10) : "",
      "ราคา": a.purchasePrice != null ? Number(a.purchasePrice) : "",
      "สถานะ": STATUS_TH[a.status] ?? a.status,
      "แก้ล่าสุดเมื่อ (ห้ามแก้)": a.updatedAt.toISOString(),
    });
  }

  const assetSheets = wantAssets
    ? CATEGORY_SHEET_LIST.filter(([code]) => wantCodes.has(code)).map(([code, name]) => ({ name, rows: rowsByCode.get(code) ?? [] }))
    : [];

  const employeeSheet = !wantEmployees ? null : {
    name: EMPLOYEE_SHEET_NAME,
    rows: employees.map((e): EmployeeExportRow => ({
      "รหัสอ้างอิงระบบ (ห้ามแก้)": e.id,
      "รหัสพนักงาน": e.employeeCode ?? "",
      "ชื่อ-นามสกุล": e.fullName,
      "ชื่อเล่น": e.nickname ?? "",
      "อีเมล": e.email ?? "",
      "เบอร์โทร": e.phone ?? "",
      "ตำแหน่ง": e.jobTitle ?? "",
      "แผนก": e.department?.name ?? "",
      "ใช้งานอยู่": e.isActive ? "Y" : "N",
      "ลบ (พิมพ์ Y)": "",
      "แก้ล่าสุดเมื่อ (ห้ามแก้)": e.updatedAt.toISOString(),
    })),
  };

  return { assetSheets, employeeSheet };
}
