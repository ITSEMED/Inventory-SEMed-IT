/**
 * เติมรหัสติดตามให้คำร้องที่สร้างก่อนมีฟีเจอร์นี้
 * รันซ้ำได้ — ข้ามแถวที่มีค่าแล้ว
 *
 * รัน: npx tsx prisma/backfill-track-tokens.ts
 */
import { PrismaClient } from "@prisma/client";
import { generateTrackToken } from "../src/lib/track-token-server";

const prisma = new PrismaClient();

async function main() {
  const rows = await prisma.repairRequest.findMany({
    where: { trackToken: null },
    select: { id: true, requestNo: true },
  });

  if (rows.length === 0) {
    console.log("ไม่มีแถวที่ต้อง backfill");
    return;
  }

  console.log(`พบ ${rows.length} แถวที่ยังไม่มีรหัสติดตาม`);

  for (const row of rows) {
    // retry เผื่อรหัสชนกับที่มีอยู่ (โอกาสต่ำมากแต่กันไว้)
    let done = false;
    for (let attempt = 0; attempt < 6 && !done; attempt++) {
      const token = generateTrackToken();
      try {
        await prisma.repairRequest.update({ where: { id: row.id }, data: { trackToken: token } });
        console.log(`  ${row.requestNo} → ${token}`);
        done = true;
      } catch (e) {
        const code = (e as { code?: string }).code;
        if (code === "P2002") continue; // รหัสชน → สุ่มใหม่
        throw e;
      }
    }
    if (!done) throw new Error(`สร้างรหัสให้ ${row.requestNo} ไม่สำเร็จหลังลอง 6 ครั้ง`);
  }

  console.log("เสร็จแล้ว");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
