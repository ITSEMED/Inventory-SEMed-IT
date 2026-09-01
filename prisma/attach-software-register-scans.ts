/**
 * แนบหน้าสแกน "แบบฟอร์มการจดทะเบียน Software" (มีลายเซ็นผู้อนุมัติ) ให้แต่ละรายการทะเบียนซอฟต์แวร์
 * ตาม mapping ที่ตรวจสอบแล้ว (attach_plan.json — จับคู่ page -> entryId ด้วยเลขทะเบียน+ชื่อโปรแกรมที่ตรงกันจริง)
 * ทำครั้งเดียว ไม่ idempotent แบบเช็คซ้ำ (รันซ้ำจะแนบซ้ำ) — เจตนาให้รันครั้งเดียวหลังตรวจสอบ mapping แล้ว
 *   tsx prisma/attach-software-register-scans.ts
 */
import { PrismaClient } from "@prisma/client";
import fs from "fs";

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

const BUCKET = "asset-media";
const PLAN_PATH = "C:/Users/IT/AppData/Local/Temp/claude/c--Users-IT-Documents-GitHub-Inventory-SEMed-IT/6ea177f8-0269-4161-b699-d52cb1a28d37/scratchpad/swreg_pages/attach_plan.json";
const PAGES_DIR = "C:/Users/IT/AppData/Local/Temp/claude/c--Users-IT-Documents-GitHub-Inventory-SEMed-IT/6ea177f8-0269-4161-b699-d52cb1a28d37/scratchpad/swreg_pages";
const UPLOADER_EMAIL = "itsemed@semed.co.th";

const prisma = new PrismaClient({
  log: ["error"],
  datasources: { db: { url: process.env.DIRECT_URL ?? process.env.DATABASE_URL } },
});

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

type PlanItem = { page: number; entryId: number; regNo: string; name: string };

async function main() {
  const plan: PlanItem[] = JSON.parse(fs.readFileSync(PLAN_PATH, "utf8"));
  console.log(`แผนแนบไฟล์: ${plan.length} รายการ`);

  let ok = 0, fail = 0;
  for (const item of plan) {
    try {
      const localPath = `${PAGES_DIR}/full300_${String(item.page).padStart(3, "0")}.png`;
      const buffer = fs.readFileSync(localPath);
      const storagePath = `software-register/${item.entryId}/attachments/${Date.now()}-page${item.page}.png`;
      const err = await uploadPng(storagePath, buffer);
      if (err) { console.error(`  page ${item.page} (${item.regNo}) upload:`, err); fail++; continue; }
      await prisma.softwareRegisterAttachment.create({
        data: {
          entryId: item.entryId,
          filePath: storagePath,
          fileName: `${item.regNo}-scan.png`,
          contentType: "image/png",
          uploadedByEmail: UPLOADER_EMAIL,
        },
      });
      ok++;
    } catch (e) {
      console.error(`  page ${item.page} (${item.regNo})`, (e as Error).message);
      fail++;
    }
  }
  console.log(`เสร็จ — แนบสำเร็จ ${ok} · ล้มเหลว ${fail}`);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
