import { PrismaClient } from "@prisma/client";
import pkg from "xlsx";
const XLSX = pkg;
const prisma = new PrismaClient();

const MONTHS = [
  { th: "มกราคม", y: 2026, m: 1 }, { th: "กุมภาพันธ์", y: 2026, m: 2 },
  { th: "มีนาคม", y: 2026, m: 3 }, { th: "เมษายน", y: 2026, m: 4 },
  { th: "พฤษภาคม", y: 2026, m: 5 }, { th: "มิถุนายน", y: 2026, m: 6 },
  { th: "กรกฎาคม", y: 2026, m: 7 }, { th: "สิงหาคม", y: 2026, m: 8 },
];
function monthEnd(y, m) { return new Date(y, m, 0, 23, 59, 59, 999); }

try {
  const site = await prisma.site.findFirst({ where: { code: "HOSPITAL" }, select: { id: true } });

  // โหลด Sangfor export
  const wb = XLSX.readFile("C:/Users/IT/Documents/GitHub/Inventory-SEMed-IT/agent_list_6a9a744ad4f92_20260904143330.xlsx");
  const sheet = wb.Sheets["sheet1"];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
  const header = rows[3];
  const iName = header.indexOf("Endpoint Name");
  const iInstall = header.indexOf("Agent Install Time");
  const sfData = rows.slice(4).filter((r) => r[iName]);

  // Parse Agent Install Time เป็น Date
  function parseInstall(v) {
    if (!v) return null;
    // format: "2025-02-27 17:27:12"
    const d = new Date(String(v).replace(" ", "T"));
    return isNaN(d.getTime()) ? null : d;
  }
  const sfByName = new Map();
  for (const r of sfData) {
    const t = parseInstall(r[iInstall]);
    if (t) sfByName.set(r[iName], t);
  }
  console.log("Sangfor endpoints ที่มี Agent Install Time ใช้ได้:", sfByName.size, "/", sfData.length);

  // ดึงคอมทั้งหมด (คอมตั้งโต๊ะ + โน้ตบุ๊ค) ที่ HOSPITAL
  const computerAssets = await prisma.asset.findMany({
    where: { category: { code: "01" }, siteId: site.id },
    select: { id: true, assetId: true, deviceName: true, dateAdded: true, computerSpecs: { select: { deviceType: true } } },
  });
  const disposals = await prisma.assetDisposal.findMany({ select: { assetId: true, createdAt: true } });
  const disposedAt = new Map();
  for (const d of disposals) {
    const prev = disposedAt.get(d.assetId);
    if (!prev || d.createdAt < prev) disposedAt.set(d.assetId, d.createdAt);
  }
  function existsAsOf(asset, cutoff) {
    if (asset.dateAdded && asset.dateAdded > cutoff) return false;
    const disp = disposedAt.get(asset.id);
    if (disp && disp <= cutoff) return false;
    return true;
  }

  const DESKTOP = new Set(["pc", "aio", "mini pc"]);
  const desktopAssets = computerAssets.filter((a) => DESKTOP.has((a.computerSpecs?.deviceType ?? "").trim().toLowerCase()));
  const notebookAssets = computerAssets.filter((a) => (a.computerSpecs?.deviceType ?? "").trim().toLowerCase() === "notebook");
  console.log("คอมตั้งโต๊ะที่ HOSPITAL:", desktopAssets.length, "| โน้ตบุ๊คที่ HOSPITAL:", notebookAssets.length);

  // จับคู่ deviceName กับ Sangfor Agent Install Time
  function installedCount(assetList, cutoff) {
    let n = 0;
    for (const a of assetList) {
      if (!existsAsOf(a, cutoff)) continue;
      const t = sfByName.get(a.deviceName);
      if (t && t <= cutoff) n++;
    }
    return n;
  }
  function totalCount(assetList, cutoff) {
    return assetList.filter((a) => existsAsOf(a, cutoff)).length;
  }

  console.log("\nเดือน,คอมต้องติดตั้ง,คอมติดตั้งแล้ว,โน้ตบุ๊คต้องติดตั้ง,โน้ตบุ๊คติดตั้งแล้ว,รวมติดตั้ง,% KPI");
  for (const mo of MONTHS) {
    const cutoff = monthEnd(mo.y, mo.m);
    const dTotal = totalCount(desktopAssets, cutoff);
    const dInst = installedCount(desktopAssets, cutoff);
    const nTotal = totalCount(notebookAssets, cutoff);
    const nInst = installedCount(notebookAssets, cutoff);
    const totalReq = dTotal + nTotal;
    const totalInst = dInst + nInst;
    const pct = totalReq > 0 ? ((totalInst / totalReq) * 100).toFixed(2) + "%" : "-";
    console.log(`${mo.th},${dTotal},${dInst},${nTotal},${nInst},${totalInst},${pct}`);
  }

  // เช็คว่า match กี่เครื่องจาก desktop/notebook รวม
  const allNames = new Set([...desktopAssets, ...notebookAssets].map((a) => a.deviceName));
  const matched = [...allNames].filter((n) => sfByName.has(n));
  console.log("\nจับคู่ deviceName กับ Sangfor ได้:", matched.length, "/", allNames.size, "เครื่อง (คอม+โน้ตบุ๊ค รวม HOSPITAL)");
} catch (e) {
  console.error("ERROR:", e.message, e.stack);
} finally {
  await prisma.$disconnect();
}
