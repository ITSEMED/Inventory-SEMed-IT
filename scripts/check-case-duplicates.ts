/**
 * เช็คข้อมูลจริงในฐานที่ซ้ำกันเพราะตัวพิมพ์ต่าง (เช่น "Dell" กับ "dell") — read-only, ไม่แก้อะไร
 * รัน (source .env.local ก่อน):  npx tsx scripts/check-case-duplicates.ts
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function groupCaseInsensitive(values: string[]) {
  const groups = new Map<string, string[]>();
  for (const v of values) {
    if (!v) continue;
    const k = v.trim().toLowerCase();
    if (!k) continue;
    const arr = groups.get(k) ?? [];
    if (!arr.includes(v)) arr.push(v);
    groups.set(k, arr);
  }
  return [...groups.values()].filter((variants) => variants.length > 1);
}

async function main() {
  const [vendors, assets, components, upsBatteries, upsReplacements, deptNames, employees] = await Promise.all([
    prisma.vendor.findMany({ select: { name: true } }),
    prisma.asset.findMany({ select: { brand: true, series: true, itemType: true, location: true } }),
    prisma.assetComponent.findMany({ select: { brand: true, model: true } }),
    prisma.upsBattery.findMany({ select: { brand: true } }),
    prisma.upsBatteryReplacement.findMany({ select: { batteryBrand: true } }),
    prisma.department.findMany({ select: { name: true } }),
    prisma.employee.findMany({ select: { fullName: true } }),
  ]);

  const checks: [string, string[]][] = [
    ["Vendor.name", vendors.map((v) => v.name)],
    ["Asset.brand", assets.map((a) => a.brand ?? "")],
    ["Asset.series", assets.map((a) => a.series ?? "")],
    ["Asset.itemType (ประเภทย่อยต่อหมวด)", assets.map((a) => a.itemType ?? "")],
    ["Asset.location", assets.map((a) => a.location ?? "")],
    ["AssetComponent.brand (อะไหล่/ชิ้นส่วน)", components.map((c) => c.brand ?? "")],
    ["AssetComponent.model", components.map((c) => c.model ?? "")],
    ["UpsBattery.brand", upsBatteries.map((u) => u.brand ?? "")],
    ["UpsBatteryReplacement.batteryBrand", upsReplacements.map((u) => u.batteryBrand ?? "")],
    ["Department.name", deptNames.map((d) => d.name)],
    ["Employee.fullName", employees.map((e) => e.fullName)],
  ];

  for (const [label, values] of checks) {
    const dupes = groupCaseInsensitive(values);
    console.log(`=== ${label} ===`);
    console.log(dupes.length ? dupes : "ไม่มี");
    console.log("");
  }
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
