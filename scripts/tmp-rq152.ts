import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();
async function main() {
  const r = await prisma.repairRequest.findUniqueOrThrow({ where: { id: 152 }, select: { requestNo: true, respondedAt: true, createdAt: true } });
  const start = r.respondedAt ?? r.createdAt;
  const before = await prisma.repairRequestPause.findUniqueOrThrow({ where: { id: 13 } });
  await prisma.$transaction([
    prisma.repairRequestPause.update({ where: { id: 13 }, data: { startedAt: start } }),
    prisma.auditLog.create({
      data: {
        entity: "repair_request", entityId: 152, entityRef: r.requestNo, action: "update", byEmail: "admin@semed.co.th",
        summary: `ย้อนเวลาเริ่ม "รออะไหล่" (ลืมกดตอนแรก, ข้อมูลทดสอบ) จาก ${before.startedAt.toISOString()} เป็น ${start.toISOString()}`,
      },
    }),
  ]);
  console.log("ok", await prisma.repairRequestPause.findMany({ where: { requestId: 152 } }));
}
main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
