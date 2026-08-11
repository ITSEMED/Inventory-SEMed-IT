/**
 * เติม trackToken ให้คำขอเบิก (ProcurementRequest) เก่าที่ IT คีย์เอง (source="internal")
 * แต่สร้างก่อนที่ createProcurementRequest() จะออก trackToken ให้ทุกใบ (แก้ไปแล้ว แต่ไม่ย้อนหลัง)
 *
 * ใบพวกนี้ trackToken เป็น null อยู่ — หน้า requisition-list.tsx จึงไม่โชว์ปุ่มคัดลอกลิงก์ให้
 * (เช่น PR-20260811-0001) รันสคริปต์นี้ครั้งเดียวหลัง deploy โค้ดที่แก้แล้ว เพื่อให้ใบเก่าได้ trackToken
 * ย้อนหลังด้วย ไม่กระทบข้อมูลอื่นของใบ (เขียนแค่คอลัมน์ trackToken)
 *
 * รัน (source .env.local ก่อน):
 *   npx tsx scripts/backfill-procurement-track-tokens.ts           # dry run แสดงแผนก่อน
 *   npx tsx scripts/backfill-procurement-track-tokens.ts --apply    # รันจริง
 */
import { PrismaClient, Prisma } from "@prisma/client";
import { generateTrackToken } from "../src/lib/track-token-server";

const prisma = new PrismaClient();
const APPLY = process.argv.includes("--apply");

async function main() {
  const rows = await prisma.procurementRequest.findMany({
    where: { source: "internal", trackToken: null, deletedAt: null },
    select: { id: true, requestNo: true },
    orderBy: { requestNo: "asc" },
  });

  if (rows.length === 0) {
    console.log("ไม่มีคำขอที่ต้องเติม trackToken");
    return;
  }

  console.log(`พบ ${rows.length} คำขอที่ยังไม่มี trackToken:`);
  for (const r of rows) console.log(`  - ${r.requestNo}`);

  if (!APPLY) {
    console.log("\n(dry run — รันซ้ำพร้อม --apply เพื่อเติมจริง)");
    return;
  }

  let done = 0;
  for (const r of rows) {
    // retry เผื่อ token ชนกัน (unique) — เหมือน retry loop ใน createProcurementRequest
    for (let attempt = 0; attempt < 6; attempt++) {
      const trackToken = generateTrackToken();
      try {
        await prisma.procurementRequest.update({ where: { id: r.id }, data: { trackToken } });
        done++;
        break;
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue;
        throw e;
      }
    }
  }
  console.log(`\nเติม trackToken แล้ว ${done}/${rows.length} คำขอ`);
}

main().finally(() => prisma.$disconnect());
