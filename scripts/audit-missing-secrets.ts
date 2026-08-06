/**
 * หาคอมพิวเตอร์ที่ Windows/AnyDesk/Ubuntu/OM secret หาย — read-only, ไม่แก้อะไรทั้งสิ้น
 *
 * สาเหตุ: "เพิ่มอุปกรณ์พร้อมกันหลายชิ้น" (commit 8825dac) เขียน updateComputerSpec ให้ทุกเครื่องในชุด
 * โดยไม่ส่ง osProductKey/msProductKey/anyDeskPass/ubuntuPass/omId/omPass เลยสักตัว (ต่างจากเพิ่มทีละ
 * เครื่องที่ส่งครบ) — เครื่องที่ถูกคีย์ผ่านช่องทางนั้นก่อนแก้บัค (Phase 0 นี้) อาจไม่มี secret เก็บไว้เลย
 * ทั้งที่หน้าจอตอนนั้นขึ้นว่า "เพิ่มสำเร็จ" ปกติ ต้องไปคีย์ใหม่ด้วยมือทีละเครื่อง (ตัวสคริปต์กู้คืนให้ไม่ได้
 * เพราะของหายไปจริงตั้งแต่ตอนนั้น)
 *
 * เกณฑ์ที่ถือว่า "น่าสงสัย": osLicenseType เป็นชนิดที่ต้องมี key จริง (OEM/FPP/HOME/HOME_OEM/PRO/VOLUME
 * — ไม่นับ LINUX/NONE/null ที่ไม่มี key ให้เก็บอยู่แล้ว) แต่ osProductKey ว่าง หรือมี msProductKey/anyDeskId
 * แต่ไม่มีรหัสผ่านคู่กัน — เช็คแค่ "มี/ไม่มี" (field เข้ารหัสไว้แล้ว ไม่ต้องถอดรหัสมาดู)
 *
 * รัน (source .env ก่อน — tsx ไม่โหลด .env ให้อัตโนมัติ):
 *   npx tsx scripts/audit-missing-secrets.ts
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const LICENSE_TYPES_NEEDING_KEY = new Set(["OEM", "FPP", "HOME", "HOME_OEM", "PRO", "VOLUME"]);

async function main() {
  const specs = await prisma.assetComputerSpec.findMany({
    select: {
      asset: {
        select: { assetId: true, deviceName: true, brand: true, department: { select: { name: true } } },
      },
      osLicenseType: true, osProductKey: true, msProductKey: true,
      anyDeskId: true, anyDeskPass: true, ubuntuPass: true, omId: true, omPass: true,
    },
  });

  const missingOsKey = specs.filter(
    (s) => s.osLicenseType && LICENSE_TYPES_NEEDING_KEY.has(s.osLicenseType) && !s.osProductKey,
  );
  const missingAnyDeskPass = specs.filter((s) => s.anyDeskId && !s.anyDeskPass);
  const missingOmPass = specs.filter((s) => s.omId && !s.omPass);

  function printGroup(title: string, rows: typeof specs) {
    console.log(`\n=== ${title} (${rows.length}) ===`);
    if (rows.length === 0) { console.log("ไม่มี"); return; }
    for (const r of rows) {
      const label = [r.asset.assetId, r.asset.brand, r.asset.deviceName, r.asset.department?.name]
        .filter(Boolean).join(" · ");
      console.log(`  ${label}`);
    }
  }

  printGroup("มี osLicenseType ที่ต้องมี key จริง แต่ osProductKey ว่าง", missingOsKey);
  printGroup("มี anyDeskId แต่ไม่มี anyDeskPass", missingAnyDeskPass);
  printGroup("มี omId แต่ไม่มี omPass", missingOmPass);

  const total = new Set([...missingOsKey, ...missingAnyDeskPass, ...missingOmPass].map((s) => s.asset.assetId)).size;
  console.log(`\nรวมเครื่องที่ต้องไปตรวจ/คีย์ใหม่: ${total} เครื่อง (นับซ้ำถ้าเข้าหลายกลุ่มพร้อมกันแค่ครั้งเดียว)`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
