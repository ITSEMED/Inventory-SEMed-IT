import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule, Issue } from "../types";

/**
 * ช่องพื้นฐานที่แอดมินตั้ง "บังคับกรอก" ต่อหมวดได้ (CategoryFieldDef.fieldKey) → คอลัมน์จริงบน Asset
 * ต้องตรงกับ BASE_FIELD_KEYS ใน src/lib/actions/field-defs.ts (ที่นั่น export ไม่ได้เพราะเป็น "use server")
 */
const BASE_FIELD_LABEL: Record<string, string> = {
  deviceName: "ชื่ออุปกรณ์",
  itemType: "ประเภท",
  brand: "ยี่ห้อ",
  series: "รุ่น / Series",
  serialNo: "Serial No.",
  location: "สถานที่",
  dateAdded: "วันที่เพิ่ม",
  warrantyEnd: "ประกันหมด",
  purchasePrice: "ราคา",
  vendorName: "ผู้ขาย/Vendor",
  screenSize: "ขนาดหน้าจอ (นิ้ว)",
  deskPhone: "เบอร์โต๊ะ",
  status: "สถานะ",
};

/**
 * ช่องที่มีกฎ hardcode ครอบอยู่แล้ว — ต้องข้าม ไม่งั้น asset ตัวเดียวโดนนับสองเด้ง
 * คะแนนสุขภาพจะถูกหักซ้ำโดยไม่ตั้งใจ
 *   serialNo      → missing-serial
 *   purchasePrice → missing-price-source
 *   dateAdded     → missing-dateadded
 *   warrantyEnd   → no-warranty-info
 * ส่วน status เป็น enum non-null (มีค่าเสมอ) และ deskPhone อยู่คนละตาราง (AssetPhoneDetail) จึงข้ามด้วย
 */
const SKIP_KEYS = new Set(["serialNo", "purchasePrice", "dateAdded", "warrantyEnd", "status", "deskPhone"]);

/** ค่าที่ถือว่า "ยังไม่กรอก" — null, string ว่าง, หรือ vendorId ที่ยังไม่ผูก */
function isBlank(v: unknown): boolean {
  return v == null || (typeof v === "string" && v.trim() === "");
}

const rule: Rule = {
  id: "required-fields-unfilled",
  title: "ช่องที่ตั้งว่าบังคับกรอก แต่ยังว่าง",
  description: "แอดมินตั้งช่องนี้เป็น \"บังคับกรอก\" ในหมวดนั้น (หน้าตั้งค่า → ช่องพื้นฐาน / ช่องเพิ่มเติม) แต่ข้อมูลเดิมยังว่างอยู่",
  severity: "warning",
  scope: "asset",
  async run() {
    const [fieldDefs, customFields] = await Promise.all([
      prisma.categoryFieldDef.findMany({
        where: { required: true, visible: true },
        select: { fieldKey: true, labelOverride: true, category: { select: { id: true, code: true } } },
      }),
      prisma.categoryCustomField.findMany({
        where: { required: true, active: true },
        select: { key: true, label: true, category: { select: { id: true, code: true } } },
      }),
    ]);

    const baseDefs = fieldDefs.filter((d) =>
      !SKIP_KEYS.has(d.fieldKey) &&
      d.fieldKey in BASE_FIELD_LABEL &&
      // screenSize มีความหมายเฉพาะจอ (02) / ทีวี (08) — hard-gate เดียวกับ validateBaseRequired
      (d.fieldKey !== "screenSize" || ["02", "08"].includes(d.category.code))
    );
    if (baseDefs.length === 0 && customFields.length === 0) return [];

    // ดึงเฉพาะหมวดที่มีการตั้งบังคับไว้จริง — ไม่สแกนทั้งระบบ
    const categoryIds = [...new Set([...baseDefs, ...customFields].map((d) => d.category.id))];
    const assets = await prisma.asset.findMany({
      where: { status: { in: ["active", "spare"] }, categoryId: { in: categoryIds } },
      select: {
        assetId: true, categoryId: true, deviceName: true, itemType: true, brand: true, series: true,
        location: true, vendorId: true, screenSize: true, customData: true,
        category: { select: { nameTh: true } },
      },
      orderBy: { assetId: "asc" },
    });

    const baseByCategory = new Map<number, { fieldKey: string; label: string }[]>();
    for (const d of baseDefs) {
      const list = baseByCategory.get(d.category.id) ?? [];
      list.push({ fieldKey: d.fieldKey, label: d.labelOverride?.trim() || BASE_FIELD_LABEL[d.fieldKey] });
      baseByCategory.set(d.category.id, list);
    }
    const customByCategory = new Map<number, { key: string; label: string }[]>();
    for (const c of customFields) {
      const list = customByCategory.get(c.category.id) ?? [];
      list.push({ key: c.key, label: c.label });
      customByCategory.set(c.category.id, list);
    }

    const issues: Issue[] = [];
    for (const a of assets) {
      const missing: string[] = [];

      for (const f of baseByCategory.get(a.categoryId) ?? []) {
        // vendorName ในฟอร์มคือชื่อร้าน แต่บน Asset เก็บเป็น vendorId (FK) — เช็คว่าผูกร้านแล้วหรือยัง
        const value =
          f.fieldKey === "vendorName" ? a.vendorId
          : (a as unknown as Record<string, unknown>)[f.fieldKey];
        if (isBlank(value)) missing.push(f.label);
      }

      const custom = (a.customData ?? {}) as Record<string, unknown>;
      for (const c of customByCategory.get(a.categoryId) ?? []) {
        if (isBlank(custom[c.key])) missing.push(c.label);
      }

      if (missing.length > 0) {
        issues.push({
          assetId: a.assetId,
          label: `${a.assetId} · ${a.deviceName ?? a.brand ?? a.category.nameTh}`,
          detail: `ยังไม่กรอก: ${missing.join(", ")}`,
          href: `/assets/item/${a.assetId}`,
        });
      }
    }
    return issues;
  },
};
export default rule;
