/**
 * ย้ายลายเซ็นช่างที่เก็บเป็น base64 ใน DB → ไฟล์ใน Supabase Storage (bucket asset-media)
 * ลด DB (500MB) + backup ให้เบาลง · ทำครั้งเดียว, idempotent (รันซ้ำได้)
 *   tsx prisma/backfill-signatures.ts            # ทำจริง
 *   tsx prisma/backfill-signatures.ts --dry-run  # ดูก่อน ไม่เขียน
 */
import { PrismaClient } from "@prisma/client";
import fs from "fs";

// โหลด env จาก .env + .env.local เอง (tsx ไม่โหลดให้อัตโนมัติ)
function loadEnv(file: string) {
  try {
    for (const line of fs.readFileSync(file, "utf8").split("\n")) {
      const m = line.match(/^\s*([\w.]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) {
        let v = m[2].trim();
        if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
        process.env[m[1]] = v;
      }
    }
  } catch { /* ไม่มีไฟล์ก็ข้าม */ }
}
loadEnv(".env");
loadEnv(".env.local");

const DRY = process.argv.includes("--dry-run");
const BUCKET = "asset-media";

const prisma = new PrismaClient({
  log: ["error"],
  datasources: { db: { url: process.env.DIRECT_URL ?? process.env.DATABASE_URL } },
});

// อัปโหลดผ่าน Storage REST API (fetch) — เลี่ยงปัญหา WebSocket ของ supabase-js ใน Node script
async function uploadPng(path: string, buffer: Buffer): Promise<string | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const res = await fetch(`${url}/storage/v1/object/${BUCKET}/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "image/png", "x-upsert": "true" },
    body: new Uint8Array(buffer),
  });
  return res.ok ? null : `${res.status} ${await res.text()}`;
}

async function main() {
  // เฉพาะที่ยังมี base64 เดิม และยังไม่มี path
  const rows = await prisma.repairTicket.findMany({
    where: { technicianSignature: { not: null }, signaturePath: null },
    select: { id: true, technicianSignature: true },
  });
  console.log(`พบลายเซ็น base64 ที่ต้องย้าย: ${rows.length} ใบ${DRY ? " (dry-run)" : ""}`);

  let ok = 0, skip = 0, fail = 0;
  for (const r of rows) {
    const sig = r.technicianSignature ?? "";
    if (!sig.startsWith("data:image/png;base64,")) { skip++; continue; }
    if (DRY) { ok++; continue; }
    try {
      const buffer = Buffer.from(sig.split(",")[1], "base64");
      const path = `repairs/${r.id}/signature-backfill-${r.id}.png`;
      const err = await uploadPng(path, buffer);
      if (err) { console.error(`  #${r.id} upload:`, err); fail++; continue; }
      await prisma.repairTicket.update({ where: { id: r.id }, data: { signaturePath: path, technicianSignature: null } });
      ok++;
    } catch (e) { console.error(`  #${r.id}`, (e as Error).message); fail++; }
  }
  console.log(`เสร็จ — ย้าย ${ok} · ข้าม ${skip} · ล้มเหลว ${fail}`);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
