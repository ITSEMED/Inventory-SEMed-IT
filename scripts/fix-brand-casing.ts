/**
 * รวมยี่ห้อ (Asset.brand) ที่สะกดต่างกันแค่ตัวพิมพ์ให้เป็นชื่อเดียว
 * ใช้ชื่อแบรนด์ที่ถูกต้องจริง (ไม่ใช่ตัวที่พบบ่อยที่สุด — ความถี่ทำให้ได้ "DELL"/"Zktco" ซึ่งผิด)
 * แบรนด์ที่ไม่รู้จักในลิสต์ ใช้ตัวสะกดที่พบบ่อยที่สุดแทน (เท่ากัน → เลือกตัวที่ขึ้นต้นด้วยตัวใหญ่)
 *
 * รัน (source .env.local ก่อน):
 *   npx tsx scripts/fix-brand-casing.ts           # dry run แสดงแผนก่อน
 *   npx tsx scripts/fix-brand-casing.ts --apply    # รันจริง
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const APPLY = process.argv.includes("--apply");

// ชื่อแบรนด์ที่ถูกต้องจริง (lowercase -> ตัวสะกดมาตรฐาน)
const KNOWN_BRANDS: Record<string, string> = {
  "dell": "Dell",
  "lenovo": "Lenovo",
  "hp": "HP",
  "acer": "Acer",
  "aoc": "AOC",
  "tp-link": "TP-Link",
  "custom": "Custom",
  "sandisk": "SanDisk",
  "ugreen": "Ugreen",
  "zktco": "ZKTeco",
  "zkteco": "ZKTeco",
};

async function main() {
  const assets = await prisma.asset.findMany({ select: { brand: true } });

  const counts = new Map<string, Map<string, number>>(); // lowercase -> (variant -> count)
  for (const a of assets) {
    const v = a.brand?.trim();
    if (!v) continue;
    const k = v.toLowerCase();
    const inner = counts.get(k) ?? new Map<string, number>();
    inner.set(v, (inner.get(v) ?? 0) + 1);
    counts.set(k, inner);
  }

  const groups = [...counts.entries()].filter(([, inner]) => inner.size > 1);

  let totalUpdated = 0;
  for (const [key, inner] of groups) {
    const variants = [...inner.entries()].sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1]; // จำนวนมากก่อน
      const aCap = /^[A-Z]/.test(a[0]) ? 0 : 1;
      const bCap = /^[A-Z]/.test(b[0]) ? 0 : 1;
      return aCap - bCap; // ตัวใหญ่นำก่อนถ้าจำนวนเท่ากัน
    });
    const canonical = KNOWN_BRANDS[key] ?? variants[0][0];
    const others = variants.filter(([n]) => n !== canonical);
    const totalCount = variants.reduce((s, [, c]) => s + c, 0);
    const canonicalCount = inner.get(canonical) ?? 0;

    console.log(`${canonical}  (${canonicalCount}/${totalCount} เครื่อง) <-  ${others.map(([n, c]) => `${n}(${c})`).join(", ")}`);

    if (APPLY) {
      for (const [name] of others) {
        const r = await prisma.asset.updateMany({ where: { brand: name }, data: { brand: canonical } });
        totalUpdated += r.count;
      }
    }
  }

  console.log(APPLY ? `\nอัปเดตแล้ว ${totalUpdated} เครื่อง` : "\n(dry run — รันด้วย --apply เพื่อบันทึกจริง)");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
