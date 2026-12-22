// ขั้นตอน install/build ของโปรเจกต์ — แทนสตริงคำสั่งยาว ๆ ใน package.json
//
//   node scripts/vercel-build.mjs postinstall   → prisma generate + patch react-pdf
//   node scripts/vercel-build.mjs build         → generate + patch + (migrate deploy เฉพาะ production) + next build
//   เติม --plan ท้ายคำสั่งเพื่อดูว่าจะทำอะไรโดยไม่รันจริง
//
// ทำไมต้องมี:
// 1) `prisma generate` ไม่ได้ต่อฐานข้อมูลเลย แต่ schema บังคับให้มีตัวแปร DIRECT_URL — build ของ Preview/เครื่องใหม่ที่ไม่มีตัวแปรนี้
//    จึงล้มตั้งแต่ขั้นแรก (P1012) → ขั้น generate ใช้ DATABASE_URL แทนเมื่อ DIRECT_URL ว่าง (ไม่ใช้กับ migrate)
// 2) `prisma migrate deploy` เคยรันทุก build ทั้งที่ฐานข้อมูลมีชุดเดียวคือ production — แค่ push สาขาทดลอง/พรีวิว
//    ก็ apply migration ลงฐานข้อมูลจริงได้ → รันเฉพาะ VERCEL_ENV=production เท่านั้น (build ในเครื่อง/Preview ข้าม)
//    migrate ต้องใช้ DIRECT_URL จริง (ผ่าน pooler อาจค้าง) ถ้าขาดตอน production ให้ล้มพร้อมข้อความที่ชัด
import { spawnSync } from "node:child_process";

const mode = process.argv[2];
const planOnly = process.argv.includes("--plan");
if (mode !== "postinstall" && mode !== "build") {
  console.error("usage: node scripts/vercel-build.mjs <postinstall|build> [--plan]");
  process.exit(2);
}

const isProduction = process.env.VERCEL_ENV === "production";
const env = { ...process.env };
const notes = [];

if (!env.DIRECT_URL && env.DATABASE_URL) {
  if (mode === "build" && isProduction) {
    // ห้ามเดาตอน production — migrate deploy ต้องต่อ direct connection จริง
    console.error("✖ production build ต้องมีตัวแปร DIRECT_URL (ตั้งที่ Vercel → Settings → Environment Variables → Production)");
    process.exit(1);
  }
  env.DIRECT_URL = env.DATABASE_URL;
  notes.push("DIRECT_URL ไม่ได้ตั้ง — ใช้ค่าจาก DATABASE_URL แทนเฉพาะขั้น prisma generate (ไม่ต่อฐานข้อมูลจริง)");
}

if (!env.DATABASE_URL && !planOnly) {
  console.error("✖ ไม่พบตัวแปร DATABASE_URL — ตั้งที่ Vercel → Settings → Environment Variables ให้ครอบคลุม environment ที่กำลัง build (Production/Preview)");
  process.exit(1);
}

/** @type {{ label: string; cmd: string; skip?: string }[]} */
const steps = [
  { label: "prisma generate", cmd: "npx prisma generate" },
  { label: "patch react-pdf textkit", cmd: "node scripts/patch-react-pdf-textkit.mjs" },
];
if (mode === "build") {
  steps.push({
    label: "prisma migrate deploy",
    cmd: "npx prisma migrate deploy",
    skip: isProduction ? undefined : "ข้ามเพราะไม่ใช่ production (VERCEL_ENV=" + (process.env.VERCEL_ENV ?? "ไม่ตั้ง") + ") — กัน build พรีวิว/เครื่องตัวเอง apply migration ลงฐานข้อมูลจริง",
  });
  steps.push({ label: "next build", cmd: "npx next build" });
}

for (const n of notes) console.log(`ℹ ${n}`);
for (const s of steps) {
  if (s.skip) { console.log(`⏭  ${s.label}: ${s.skip}`); continue; }
  console.log(`▶ ${s.label}${planOnly ? " (plan)" : ""}`);
  if (planOnly) continue;
  const r = spawnSync(s.cmd, { stdio: "inherit", env, shell: true });
  if (r.status !== 0) {
    console.error(`✖ ขั้น "${s.label}" ล้มเหลว (exit ${r.status ?? "signal"})`);
    process.exit(r.status ?? 1);
  }
}
