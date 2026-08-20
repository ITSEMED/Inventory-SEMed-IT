/**
 * One-time backfill: create Sim rows from the SIM-bearing fields already sitting on
 * AssetMobileDetail (มือถือ/แท็บเล็ต), AssetNetworkDetail (ซิมเราเตอร์ 4G), and any
 * PhoneDirectoryEntry rows of kind "มือถือ"/"ซิมเราเตอร์" (เบอร์ลอยที่จริงๆ เป็นซิม ไม่ใช่เบอร์ตั้งโต๊ะ).
 *
 * Desk phones (AssetPhoneDetail) and other PhoneDirectoryEntry kinds are NOT touched —
 * they aren't SIM cards and keep working through the old phone-directory table as before.
 *
 * The old columns on AssetMobileDetail/AssetNetworkDetail are left in place (not dropped) —
 * Sim becomes the new primary editing surface, and src/lib/actions/sim.ts mirrors writes
 * back onto them so the asset edit form + SIM-expiry alerts (src/lib/alerts.ts) stay in sync.
 *
 *   tsx prisma/backfill-sims.ts             # apply
 *   tsx prisma/backfill-sims.ts --dry-run   # preview only
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient({
  log: ["error"],
  datasources: { db: { url: process.env.DIRECT_URL ?? process.env.DATABASE_URL } },
});

const DRY = process.argv.includes("--dry-run");

type Draft = {
  phoneNumber: string;
  imei?: string | null;
  simType?: string | null;
  packageName?: string | null;
  monthlyPrice?: number | null;
  billingCycle?: string | null;
  expiryDate?: Date | null;
  companyOwned?: boolean;
  assetId?: number | null;
  notes?: string | null;
  source: string;
  phoneDirectoryEntryId?: number;
};

async function main() {
  const [mobiles, networks, standalone, existing] = await Promise.all([
    prisma.assetMobileDetail.findMany({ where: { phoneNumber: { not: null } } }),
    prisma.assetNetworkDetail.findMany({ where: { simNumber: { not: null } } }),
    prisma.phoneDirectoryEntry.findMany({ where: { deletedAt: null, kind: { in: ["มือถือ", "ซิมเราเตอร์"] } } }),
    prisma.sim.findMany({ select: { phoneNumber: true } }),
  ]);

  const existingNumbers = new Set(existing.map((s) => s.phoneNumber.trim()));
  const drafts: Draft[] = [];

  for (const m of mobiles) {
    const phoneNumber = (m.phoneNumber ?? "").trim();
    if (!phoneNumber) continue;
    drafts.push({
      phoneNumber, imei: m.imei, simType: m.simType, packageName: m.simPackage,
      monthlyPrice: m.simPackagePrice != null ? Number(m.simPackagePrice) : null,
      billingCycle: m.simBillingCycle, expiryDate: m.simExpiry, companyOwned: m.companyOwned,
      assetId: m.assetId, source: "asset_mobile_details",
    });
  }
  for (const n of networks) {
    const phoneNumber = (n.simNumber ?? "").trim();
    if (!phoneNumber) continue;
    drafts.push({
      phoneNumber, expiryDate: n.simRenewalDate, companyOwned: true, assetId: n.assetId,
      notes: "ซิมเราท์เตอร์ (ย้ายมาจาก AssetNetworkDetail อัตโนมัติ)", source: "asset_network_details",
    });
  }
  for (const e of standalone) {
    const phoneNumber = e.number.trim();
    if (!phoneNumber) continue;
    drafts.push({
      phoneNumber, companyOwned: true, assetId: null,
      notes: [e.label, e.note].filter(Boolean).join(" — ") || null,
      source: "phone_directory_entry", phoneDirectoryEntryId: e.id,
    });
  }

  const seen = new Set<string>();
  const toCreate: Draft[] = [];
  const skipped: { phoneNumber: string; reason: string }[] = [];
  for (const d of drafts) {
    const key = d.phoneNumber;
    if (existingNumbers.has(key)) { skipped.push({ phoneNumber: key, reason: "มี Sim นี้อยู่แล้ว" }); continue; }
    if (seen.has(key)) { skipped.push({ phoneNumber: key, reason: `เบอร์ซ้ำข้ามแหล่งข้อมูล (${d.source})` }); continue; }
    seen.add(key);
    toCreate.push(d);
  }

  console.log(`พบซิมที่จะสร้างใหม่: ${toCreate.length} เบอร์ (ข้าม ${skipped.length} รายการซ้ำ/มีอยู่แล้ว)`);
  for (const d of toCreate) console.log(`  + ${d.phoneNumber} (${d.source}${d.assetId ? `, asset#${d.assetId}` : ""})`);
  if (skipped.length) { console.log("ข้าม:"); for (const s of skipped) console.log(`  - ${s.phoneNumber}: ${s.reason}`); }

  if (DRY) { console.log("(dry-run — ไม่มีการเขียนข้อมูล)"); return; }
  if (toCreate.length === 0) { console.log("ไม่มีอะไรต้องเพิ่ม"); return; }

  for (const d of toCreate) {
    await prisma.$transaction(async (tx) => {
      await tx.sim.create({
        data: {
          phoneNumber: d.phoneNumber, imei: d.imei ?? null, simType: d.simType ?? null,
          packageName: d.packageName ?? null, monthlyPrice: d.monthlyPrice ?? null,
          billingCycle: d.billingCycle ?? null, expiryDate: d.expiryDate ?? null,
          companyOwned: d.companyOwned ?? true, assetId: d.assetId ?? null, notes: d.notes ?? null,
        },
      });
      // เบอร์ที่ย้ายมาจาก PhoneDirectoryEntry ต้อง soft-delete ต้นทาง กันโชว์ซ้ำในตาราง "เบอร์อื่นๆ"
      if (d.phoneDirectoryEntryId != null) {
        await tx.phoneDirectoryEntry.update({ where: { id: d.phoneDirectoryEntryId }, data: { deletedAt: new Date() } });
      }
    });
  }
  console.log(`สร้างซิมแล้ว ${toCreate.length} เบอร์`);
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
