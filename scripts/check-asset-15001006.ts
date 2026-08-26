import fs from "fs";
import path from "path";

function loadEnvFile(file: string) {
  const p = path.join(process.cwd(), file);
  if (!fs.existsSync(p)) return;
  const content = fs.readFileSync(p, "utf-8");
  for (const line of content.split("\n")) {
    const m = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
    if (!m) continue;
    const key = m[1];
    let val = m[2] || "";
    if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
    if (!process.env[key]) process.env[key] = val;
  }
}
loadEnvFile(".env");
loadEnvFile(".env.local");

import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

async function main() {
  const asset = await prisma.asset.findFirst({
    where: { assetId: "15001006" },
    include: { computerSpecs: true, assignedEmployee: true, department: true, site: true },
  });
  console.log("target asset:", JSON.stringify(asset, null, 2));

  const servers = await prisma.asset.findMany({
    where: { computerSpecs: { deviceType: "SERVER" } },
    include: { computerSpecs: true, assignedEmployee: true, department: true },
    take: 20,
  });
  console.log(`\nตัวอย่างเครื่อง SERVER อื่นๆ (${servers.length} เครื่องแรก):`);
  for (const s of servers) {
    console.log(
      `${s.assetId}\t user=${s.assignedEmployee?.fullName ?? "-"}\t dept=${s.department?.name ?? "-"}\t deviceName=${s.deviceName ?? "-"}\t remark=${s.remark ?? "-"}`
    );
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
