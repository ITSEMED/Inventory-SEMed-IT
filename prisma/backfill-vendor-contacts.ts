/**
 * One-time backfill: move each vendor's single legacy contact/phone/email into one
 * VendorContact row flagged isPrimary, so the new multi-contact UI shows existing data
 * instead of looking empty. The legacy columns are left in place (marked @deprecated).
 *
 *   tsx prisma/backfill-vendor-contacts.ts             # apply
 *   tsx prisma/backfill-vendor-contacts.ts --dry-run   # preview only
 *
 * Idempotent: vendors that already have any contact row are skipped.
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient({
  log: ["error"],
  datasources: { db: { url: process.env.DIRECT_URL ?? process.env.DATABASE_URL } },
});

const DRY = process.argv.includes("--dry-run");

async function main() {
  const vendors = await prisma.vendor.findMany({
    select: { id: true, name: true, contact: true, phone: true, email: true, _count: { select: { contacts: true } } },
    orderBy: { name: "asc" },
  });

  const toCreate = vendors.filter(
    (v) => v._count.contacts === 0 && (v.contact?.trim() || v.phone?.trim() || v.email?.trim()),
  );
  const skippedNoData = vendors.filter((v) => v._count.contacts === 0 && !(v.contact?.trim() || v.phone?.trim() || v.email?.trim()));
  const skippedHasRows = vendors.filter((v) => v._count.contacts > 0);

  console.log(`ผู้จำหน่ายทั้งหมด: ${vendors.length}`);
  console.log(`จะสร้างผู้ติดต่อหลักให้: ${toCreate.length} ราย`);
  for (const v of toCreate) {
    // ไม่มีชื่อผู้ติดต่อแต่มีเบอร์/อีเมล → ใช้ชื่อร้านเป็นชื่อผู้ติดต่อไปก่อน (name เป็น NOT NULL)
    const name = v.contact?.trim() || v.name;
    console.log(`  + ${v.name} → "${name}"${v.phone ? ` · ${v.phone}` : ""}${v.email ? ` · ${v.email}` : ""}`);
  }
  if (skippedHasRows.length) console.log(`ข้าม (มีผู้ติดต่ออยู่แล้ว): ${skippedHasRows.length} ราย`);
  if (skippedNoData.length) console.log(`ข้าม (ไม่มีข้อมูลติดต่อเดิมเลย): ${skippedNoData.length} ราย`);

  if (DRY) { console.log("(dry-run — ไม่มีการเขียนข้อมูล)"); return; }
  if (toCreate.length === 0) { console.log("ไม่มีอะไรต้องเพิ่ม"); return; }

  const res = await prisma.vendorContact.createMany({
    data: toCreate.map((v) => ({
      vendorId: v.id,
      name: v.contact?.trim() || v.name,
      phone: v.phone?.trim() || null,
      email: v.email?.trim() || null,
      isPrimary: true,
    })),
  });
  console.log(`สร้างผู้ติดต่อหลักแล้ว ${res.count} รายการ`);
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
