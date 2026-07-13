/**
 * ดึงข้อมูลรายเครื่อง + ประกัน + งานซ่อม (read-only) → scripts/asset-details.json
 * ใช้ป้อน generate_registry.py และ generate_warranty_report.py
 *
 * รัน (source .env.local ก่อน):  npx tsx scripts/export-asset-details.ts
 */
import { PrismaClient } from "@prisma/client";
import { writeFileSync } from "fs";

const prisma = new PrismaClient();

async function main() {
  const now = new Date();
  const in90 = new Date(Date.now() + 90 * 86400000);

  const [devices, warrantyRows, repairs] = await Promise.all([
    prisma.asset.findMany({
      select: {
        assetId: true, brand: true, series: true, serialNo: true, status: true, warrantyEnd: true,
        category: { select: { code: true, nameTh: true } },
        assignedEmployee: { select: { fullName: true } },
        department: { select: { name: true } },
        site: { select: { code: true } },
      },
      orderBy: [{ category: { code: "asc" } }, { assetId: "asc" }],
    }),
    // ประกันหมดแล้ว + ใกล้หมดใน 90 วัน (รายการที่ต้องสนใจ)
    prisma.asset.findMany({
      where: { warrantyEnd: { lte: in90 }, status: { in: ["active", "spare"] } },
      select: {
        assetId: true, brand: true, series: true, warrantyEnd: true,
        category: { select: { nameTh: true } },
        assignedEmployee: { select: { fullName: true } },
        site: { select: { code: true } },
      },
      orderBy: { warrantyEnd: "asc" },
    }),
    // งานซ่อม/เคลมที่ยังไม่ปิด
    prisma.repairTicket.findMany({
      where: { status: { in: ["open", "in_progress"] }, deletedAt: null },
      select: {
        ticketNo: true, type: true, status: true, sentDate: true, expectedReturn: true,
        vendorName: true, symptom: true,
        asset: { select: { assetId: true, brand: true, series: true, category: { select: { nameTh: true } } } },
      },
      orderBy: { sentDate: "asc" },
    }),
  ]);

  const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

  const out = {
    generatedAt: new Date().toISOString(),
    now: iso(now),
    devices: devices.map((a) => ({
      assetId: a.assetId,
      catCode: a.category?.code ?? "",
      catName: a.category?.nameTh ?? "",
      model: [a.brand, a.series].filter(Boolean).join(" ") || "-",
      serial: a.serialNo || "-",
      user: a.assignedEmployee?.fullName || "-",
      dept: a.department?.name || "-",
      site: a.site?.code || "-",
      status: a.status,
      warrantyEnd: iso(a.warrantyEnd),
    })),
    warranty: warrantyRows.map((a) => ({
      assetId: a.assetId,
      catName: a.category?.nameTh ?? "",
      model: [a.brand, a.series].filter(Boolean).join(" ") || "-",
      user: a.assignedEmployee?.fullName || "-",
      site: a.site?.code || "-",
      warrantyEnd: iso(a.warrantyEnd),
    })),
    repairs: repairs.map((t) => ({
      ticketNo: t.ticketNo,
      type: t.type,
      status: t.status,
      assetId: t.asset?.assetId ?? "-",
      catName: t.asset?.category?.nameTh ?? "",
      model: [t.asset?.brand, t.asset?.series].filter(Boolean).join(" ") || "-",
      vendor: t.vendorName || "-",
      symptom: t.symptom || "-",
      sentDate: iso(t.sentDate),
      expectedReturn: iso(t.expectedReturn),
    })),
  };

  writeFileSync("scripts/asset-details.json", JSON.stringify(out, null, 2), "utf-8");
  console.log(`exported: devices=${out.devices.length}, warranty=${out.warranty.length}, repairs=${out.repairs.length}`);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
