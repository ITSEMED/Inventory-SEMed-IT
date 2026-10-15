import { PrismaClient } from "@prisma/client";

// ชั่วคราว: ตรวจผลทดสอบตัววาดผังบนชั้น 2 ของอาคาร 111 (ลบหลังใช้) · ส่ง --clean-audit <id,id> เพื่อลบ audit log ของการทดสอบตาม id
const prisma = new PrismaClient();
async function main() {
  const floor = await prisma.floorPlan.findFirst({ where: { site: { code: "111" }, floorNo: 2 }, include: { rooms: { include: { openings: true } }, partitions: true } });
  if (!floor) throw new Error("no floor");
  const i = process.argv.indexOf("--clean-audit");
  if (i > 0) {
    const ids = process.argv[i + 1].split(",").map(Number);
    const r = await prisma.auditLog.deleteMany({ where: { id: { in: ids }, entity: "floorplan", entityId: floor.id } });
    console.log("deleted audit", r.count);
  }
  const audits = await prisma.auditLog.findMany({ where: { entity: "floorplan", entityId: floor.id }, orderBy: { id: "desc" }, take: 6, select: { id: true, summary: true, createdAt: true } });
  console.log(JSON.stringify({
    floorId: floor.id, outline: floor.outline, bgOpacity: floor.bgOpacity,
    rooms: floor.rooms.map((r) => ({ id: r.id, label: r.label, x: r.x, y: r.y, w: r.w, h: r.h, cut: [r.cutCorner, r.cutW, r.cutH], usage: r.usage, openings: r.openings.map((o) => [o.side, o.pos, o.type, o.width]) })),
    partitions: floor.partitions.length, audits, auditTotal: await prisma.auditLog.count(),
  }, null, 1));
}
main().finally(() => prisma.$disconnect());
