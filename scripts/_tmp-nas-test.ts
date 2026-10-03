// ชั่วคราว — ลบทิ้งหลังทดสอบ: สร้าง/ดู/ลบ NAS ทดสอบ
import { PrismaClient } from "@prisma/client";
import crypto from "crypto";

const prisma = new PrismaClient();
const NAME = "[TEST-CLAUDE-ลบได้] NAS";
const TOKEN = "nas_test_claude_local_only_0123456789";
const hash = crypto.createHash("sha256").update(TOKEN).digest("hex");

async function main() {
  const cmd = process.argv[2];
  if (cmd === "create") {
    const row = await prisma.nasDevice.create({ data: { name: NAME, tokenHash: hash } });
    console.log("created", row.id);
  } else if (cmd === "show") {
    const d = await prisma.nasDevice.findUnique({
      where: { tokenHash: hash },
      include: { disks: { select: { slot: true, health: true, powerOnHours: true } }, pools: true, volumes: { include: { snapshots: true } } },
    });
    if (!d) return console.log("none");
    const { lastPayload, ...rest } = d;
    console.log(JSON.stringify({ ...rest, payloadBytes: lastPayload ? JSON.stringify(lastPayload).length : 0 }, null, 1));
  } else if (cmd === "delete") {
    const r = await prisma.nasDevice.deleteMany({ where: { name: NAME } });
    console.log("deleted", r.count, "left:", await prisma.nasDevice.count(), await prisma.nasDisk.count(), await prisma.nasVolume.count(), await prisma.nasVolumeSnapshot.count());
  }
}
main().finally(() => prisma.$disconnect());
