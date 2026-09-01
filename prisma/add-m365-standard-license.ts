/**
 * เพิ่มแผน "Microsoft 365 Business Standard" เป็นลูกของ license id=2 (Basic) — ระบบรองรับ
 * หลายแผนในซับสคริปชันเดียว (parentLicenseId) อยู่แล้ว เดิมมีแค่ Basic แผนเดียว ผู้ใช้ยืนยันตัวเลขจริง
 * ทำครั้งเดียว ไม่ idempotent (รันซ้ำจะสร้างซ้ำ)
 *   tsx prisma/add-m365-standard-license.ts
 */
import { PrismaClient } from "@prisma/client";
import fs from "fs";

function loadEnv(file: string) {
  try {
    for (const line of fs.readFileSync(file, "utf8").split("\n")) {
      const m = line.match(/^\s*([\w.]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) {
        let v = m[2].trim();
        if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
        process.env[m[1]] = v;
      }
    }
  } catch { /* ไม่มีไฟล์ก็ข้าม */ }
}
loadEnv(".env");
loadEnv(".env.local");

const prisma = new PrismaClient({
  log: ["error"],
  datasources: { db: { url: process.env.DIRECT_URL ?? process.env.DATABASE_URL } },
});

async function main() {
  const basic = await prisma.softwareLicense.findUniqueOrThrow({ where: { id: 2 } });

  const totalSeats = 17;
  const pricePerSeat = 3450;
  const created = await prisma.softwareLicense.create({
    data: {
      softwareName: basic.softwareName,
      licenseType: basic.licenseType,
      totalSeats,
      publisher: basic.publisher,
      version: "Standard",
      logoUrl: basic.logoUrl,
      vendorName: basic.vendorName,
      vendorContact: basic.vendorContact,
      departmentId: basic.departmentId,
      expiryDate: basic.expiryDate,
      purchaseDate: basic.purchaseDate,
      purchasePrice: totalSeats * pricePerSeat,
      pricePerSeat,
      seatSource: "m365_standard",
      billingCycle: basic.billingCycle,
      parentLicenseId: basic.id,
    },
  });

  await prisma.auditLog.create({
    data: {
      entity: "software_license", entityId: created.id, entityRef: created.softwareName,
      action: "create",
      summary: `เพิ่มแผน Microsoft 365 Business Standard (${totalSeats} seat @ ${pricePerSeat} บาท/ปี) เป็นแผนลูกของ #${basic.id} (Basic) — ผู้ใช้ยืนยันตัวเลขจากใบแจ้งหนี้จริง`,
      byEmail: "itsemed@semed.co.th",
    },
  });

  console.log(`สร้างแล้ว: license id=${created.id} — Microsoft 365 (Standard), parentLicenseId=${created.parentLicenseId}`);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
