#!/usr/bin/env node
/**
 * รัน unit test ทั้งหมดโดยไม่พึ่ง shell glob expansion เลย — เดิม `package.json` ใช้
 * `tsx --test src/**\/*.test.ts` ซึ่งพึ่ง bash globstar (`shopt -s globstar`) ที่ไม่ได้เปิดเป็นค่า
 * เริ่มต้นทั้งบน Windows cmd.exe/PowerShell (ที่ `npm run` เรียกใช้โดยปริยาย) และบน GitHub Actions
 * ubuntu runner (bash แต่ไม่เปิด globstar) ผลคือ `npm test` เคยรันแล้วไม่เจอไฟล์อะไรเลยเงียบ ๆ
 * (exit 1 "Could not find ...") ไม่ใช่รันแล้วผ่านจริง — เจอครั้งแรกตอนรันผ่าน npm บน Windows จริง
 *
 * สคริปต์นี้เดินไฟล์เองด้วย fs (พฤติกรรมเดียวกันทุก OS/shell) แล้วยิง path ตรง ๆ เข้า Node test
 * runner ผ่าน `node --import tsx --test <files>` ไม่ผ่าน shell เลย (spawnSync ไม่ใช้ shell:true)
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const rootDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const srcDir = path.join(rootDir, "src");

function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else if (entry.name.endsWith(".test.ts")) out.push(p);
  }
}

const files = [];
walk(srcDir, files);

if (files.length === 0) {
  console.error(`ไม่พบไฟล์ *.test.ts ใน ${srcDir} เลย — เช็ก path หรือโครงสร้างโปรเจกต์เปลี่ยนไป`);
  process.exit(1);
}

console.log(`พบ ${files.length} test files`);

const result = spawnSync(
  process.execPath,
  // "--conditions=react-server" ต้องมี ไม่งั้นไฟล์ไหนก็ตามที่ import "server-only" (ตรงหรือทาง
  // อ้อม) จะ throw ทันทีตอนโหลดโมดูล — แพ็กเกจจริงของ "server-only" ประกาศ exports สองทาง
  // (`react-server` → ไฟล์เปล่า, `default` → throw Error) แล้วปกติ Next.js bundler resolve เข้า
  // เงื่อนไข "react-server" ให้เองเวลา build จริง แต่ plain `node`/tsx ไม่รู้จักเงื่อนไขนี้เลยถ้าไม่สั่ง
  // ชัดเจน ทำให้เทสต์ไฟล์ไหนก็ตามที่ import chain ไปเจอไฟล์ "server-only" ล้มทั้งไฟล์ตั้งแต่ตอนโหลด
  ["--conditions=react-server", "--import", "tsx", "--test", ...files],
  {
    stdio: "inherit",
    cwd: rootDir,
  },
);

process.exit(result.status ?? 1);
