import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("🌱 Seeding database...");

  // ── Sites ────────────────────────────────────────────────
  // ตั้งแต่ 2569-08-24: "HOSPITAL" คือสาขาจริงที่ Asset.siteId ใช้ (รวม 111/115/123/PERFECT เป็นสาขาเดียว)
  // ส่วน 111/115/123/PERFECT ยังคงอยู่ในตาราง Site แต่ใช้เฉพาะผังชั้น 3 มิติ/IPAM/แร็ค
  // (FloorPlan.siteId, Rack.siteId) เป็น "อาคาร" ภายในสาขา HOSPITAL เท่านั้น — ห้ามเสนอเป็นตัวเลือก
  // "สาขา" ตอนเพิ่ม/แก้อุปกรณ์อีก (ดู BUILDING_ONLY_SITE_CODES ใน src/lib/sites.ts + getAssetFieldOptions)
  const sites = await Promise.all([
    prisma.site.upsert({ where: { code: "HOSPITAL" }, update: {}, create: { code: "HOSPITAL", name: "โรงพยาบาลซีเมดลีฟวิ่งแคร์" } }),
    prisma.site.upsert({ where: { code: "111" }, update: {}, create: { code: "111", name: "อาคาร 111" } }),
    prisma.site.upsert({ where: { code: "115" }, update: {}, create: { code: "115", name: "อาคาร 115" } }),
    prisma.site.upsert({ where: { code: "123" }, update: {}, create: { code: "123", name: "อาคาร 123" } }),
    prisma.site.upsert({ where: { code: "PERFECT" }, update: {}, create: { code: "PERFECT", name: "อาคาร Semed Perfect" } }),
    prisma.site.upsert({ where: { code: "SCHOOL" }, update: {}, create: { code: "SCHOOL", name: "โรงเรียนซีเมดการบริบาล" } }),
    prisma.site.upsert({ where: { code: "NAWANAKORN" }, update: {}, create: { code: "NAWANAKORN", name: "คลินิกสาขานวนคร" } }),
    // RJN/LKB มีอยู่แล้วในฐานข้อมูลจริงตั้งแต่ 2569-07 (สร้างไว้ก่อนหน้านี้ ไม่รู้ที่มา) — ใช้โค้ดเดิมต่อ
    // ห้ามใช้ "ROJANA"/"LADKRABANG" ซ้ำ เคยพลาดสร้างแถวซ้ำมาแล้วรอบนึง ต้องลบทิ้งทีหลัง
    prisma.site.upsert({ where: { code: "RJN" }, update: {}, create: { code: "RJN", name: "คลินิกโรจนะ" } }),
    prisma.site.upsert({ where: { code: "LKB" }, update: {}, create: { code: "LKB", name: "คลินิกลาดกระบัง" } }),
    prisma.site.upsert({ where: { code: "TIWANON9" }, update: {}, create: { code: "TIWANON9", name: "คลินิกสาขาเดอะไนน์เซ็นเตอร์ติวานนท์" } }),
    prisma.site.upsert({ where: { code: "KINGKAEW" }, update: {}, create: { code: "KINGKAEW", name: "คลินิกสาขากิ่งแก้ว" } }),
  ]);
  console.log(`✓ Sites: ${sites.length}`);

  // ── Asset Categories ─────────────────────────────────────
  const categories = [
    { code: "01", nameEn: "COMPUTER",       nameTh: "เครื่องคอมพิวเตอร์" },
    { code: "02", nameEn: "MONITOR",        nameTh: "จอมอนิเตอร์" },
    { code: "03", nameEn: "KEYBOARD_MOUSE", nameTh: "คีย์บอร์ด / เมาส์" },
    { code: "04", nameEn: "ACCESSORIES",    nameTh: "อุปกรณ์เสริม" },
    { code: "05", nameEn: "UPS",            nameTh: "เครื่องสำรองไฟ" },
    { code: "06", nameEn: "PHONE",          nameTh: "โทรศัพท์ตั้งโต๊ะ" },
    { code: "07", nameEn: "TABLET",         nameTh: "แท็บเล็ต" },
    { code: "08", nameEn: "TV",             nameTh: "โทรทัศน์" },
    { code: "09", nameEn: "MOBILE_PHONE",   nameTh: "โทรศัพท์มือถือ" },
    { code: "10", nameEn: "ACCESS_CONTROL", nameTh: "ระบบควบคุมการเข้าออก" },
    { code: "11", nameEn: "ACCESS_POINT",   nameTh: "Access Point Wifi" },
    { code: "12", nameEn: "CCTV",           nameTh: "กล้องวงจรปิด" },
    { code: "13", nameEn: "NETWORK_ITEM",   nameTh: "อุปกรณ์เครือข่าย" },
    { code: "14", nameEn: "PRINTER",        nameTh: "เครื่องพิมพ์" },
    { code: "15", nameEn: "SOFTWARE",       nameTh: "Software License" },
    { code: "16", nameEn: "SPARE_PARTS",    nameTh: "อะไหล่" },
  ];
  for (const cat of categories) {
    await prisma.assetCategory.upsert({ where: { code: cat.code }, update: {}, create: cat });
  }
  console.log(`✓ Asset Categories: ${categories.length}`);

  // ── Departments ──────────────────────────────────────────
  const departments = [
    { code: "10xx", name: "สารสนเทศ" },
    { code: "11xx", name: "ทรัพยากรบุคคลและธุรการ" },
    { code: "12xx", name: "ศึกษาอบรมและกิจกรรมองค์กร" },
    { code: "13xx", name: "แผนงาน" },
    { code: "14xx", name: "ตรวจสอบและประกันคุณภาพ" },
    { code: "15xx", name: "ISO" },
    { code: "21xx", name: "บัญชี" },
    { code: "22xx", name: "จัดซื้อ" },
    { code: "30xx", name: "วิสัญญีแพทย์" },
    { code: "31xx", name: "เภสัชกรรม" },
    { code: "32xx", name: "แพทย์" },
    { code: "33xx", name: "พยาบาล" },
    { code: "40xx", name: "การตลาด" },
    { code: "50xx", name: "เทคโนโลยีสารสนเทศ" },
    { code: "60xx", name: "กายภาพบำบัดและกีฬาเวชศาสตร์" },
    { code: "70xx", name: "ส่งเสริมสุขภาพ" },
    { code: "80xx", name: "หน่วยแพทย์เฉพาะทาง" },
    { code: "81xx", name: "ฝ่ายการพยาบาล" },
    { code: "90xx", name: "งานอำนวยการและซ่อมบำรุง" },
    { code: "91xx", name: "คลังสินค้า" },
    { code: "92xx", name: "นักวิชาการสาธารณสุข" },
  ];
  for (const dept of departments) {
    await prisma.department.upsert({ where: { code: dept.code }, update: {}, create: dept });
  }
  console.log(`✓ Departments: ${departments.length}`);

  // ── Vendors ──────────────────────────────────────────────
  const vendors = [
    { name: "Advice" },
    { name: "2beshop" },
    { name: "JIB" },
    { name: "Banana IT" },
    { name: "Schneider Electric" },
    { name: "Powermatic" },
  ];
  for (const v of vendors) {
    const existing = await prisma.vendor.findFirst({ where: { name: v.name } });
    if (!existing) await prisma.vendor.create({ data: v });
  }
  console.log(`✓ Vendors: ${vendors.length}`);

  // ── Agent Computers: default software blacklist + EDR names ──
  const blacklistKeywords = [
    { keyword: "kmspico", category: "crack/kms/torrent" },
    { keyword: "kms auto", category: "crack/kms/torrent" },
    { keyword: "kms tools", category: "crack/kms/torrent" },
    { keyword: "re-loader", category: "crack/kms/torrent" },
    { keyword: "windows loader", category: "crack/kms/torrent" },
    { keyword: "crack", category: "crack/kms/torrent" },
    { keyword: "keygen", category: "crack/kms/torrent" },
    { keyword: "utorrent", category: "crack/kms/torrent" },
    { keyword: "bittorrent", category: "crack/kms/torrent" },
    { keyword: "idm crack", category: "crack/kms/torrent" },
    { keyword: "activator", category: "crack/kms/torrent" },
  ];
  for (const b of blacklistKeywords) {
    await prisma.softwareBlacklistEntry.upsert({ where: { keyword: b.keyword }, update: {}, create: b });
  }
  console.log(`✓ Software blacklist keywords: ${blacklistKeywords.length}`);

  const edrNames = ["sangfor", "athena"];
  for (const keyword of edrNames) {
    await prisma.edrProductName.upsert({ where: { keyword }, update: {}, create: { keyword } });
  }
  console.log(`✓ EDR product names: ${edrNames.length}`);

  console.log("\n✅ Seed complete!");
}

main()
  .catch((e) => { console.error("❌ Seed failed:", e); process.exit(1); })
  .finally(() => prisma.$disconnect());
