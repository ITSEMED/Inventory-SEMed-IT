#!/usr/bin/env node
/**
 * ประกอบ mockup ของธีม nx แล้ววัดที่ 6 ขนาดจอ — ใช้ตอนทำ mockup ก่อนลงโค้ด (DESIGN.md §15 "ย้ายหน้าใหม่เข้าธีม")
 *
 *   node scripts/mockup-build.mjs <ชื่อไฟล์ใน docs/mockups ไม่มีนามสกุล> [คลาสรากของหน้า เช่น .nxsk]
 *
 * อ่าน docs/mockups/<ชื่อ>.src.html → แทน /*__NX_THEME__*​/ ด้วย src/styles/nx-theme.css ทั้งไฟล์ และ /*__CSS:<พาธ>__*​/ ด้วยไฟล์ CSS นั้น → เขียน docs/mockups/<ชื่อ>.html
 * (ไฟล์ .html คือไฟล์ที่เผยแพร่เป็น Artifact ได้เลย: ไม่มี <html>/<body> ของตัวเอง ตามข้อกำหนดของ Artifact)
 * แล้วเปิดด้วย Playwright ที่ 1920/1440/1280/1024/768/360 ทั้งโหมดมืดและสว่าง รายงาน: ล้นแนวนอน ปุ่ม/ลิงก์/ช่องกรอกเตี้ยกว่า 44px
 * ตัวอักษรเล็กกว่า 13px และ error ของสคริปต์ในหน้า · ถ่ายภาพจอ 1440 กับ 360 (โหมดมืด) ไว้ที่ไดเรกทอรีชั่วคราวของระบบ
 *
 * วัดเฉพาะสภาพตอนเปิดหน้า — mockup ที่มีหลายหน้าจอ/หลายมุมมองต้องเขียนสคริปต์กดสลับเองเพิ่ม (ดูตัวอย่างการกดใน docs/handoff-stock.md)
 * ข้อควรรู้: mockup ไม่มีแถบเมนูของแอป เนื้อหาในกรอบแอปจริงแคบกว่าจอ ~370px (จอ 1440 = ~1070px) จุดตัดของ @container ต้องคิดจากค่านั้น
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const [name, rootSel = "body"] = process.argv.slice(2);
if (!name) { console.error("ใช้: node scripts/mockup-build.mjs <ชื่อ mockup> [คลาสรากของหน้า]"); process.exit(1); }

const srcPath = path.join(root, "docs/mockups", `${name}.src.html`);
const src = fs.readFileSync(srcPath, "utf8");
if (!src.includes("/*__NX_THEME__*/")) { console.error(`${srcPath} ไม่มี /*__NX_THEME__*/`); process.exit(1); }
const theme = fs.readFileSync(path.join(root, "src/styles/nx-theme.css"), "utf8");
// ไฟล์ CSS จริงอื่นที่หน้าใช้ร่วม: /*__CSS:src/components/.../x.css__*/ (พาธจากรากของรีโป)
const out = src.replace("/*__NX_THEME__*/", () => theme)
  .replace(/\/\*__CSS:([^*]+?)__\*\//g, (_, rel) => fs.readFileSync(path.join(root, rel.trim()), "utf8"));
fs.writeFileSync(path.join(root, "docs/mockups", `${name}.html`), out);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nx-mockup-"));
const test = path.join(tmp, `${name}.html`);
// ห่อด้วยโครงเอกสารแบบเดียวกับที่ Artifact ใส่ให้ตอนเผยแพร่ (ไม่งั้นเบราว์เซอร์วาดในโหมด quirks)
fs.writeFileSync(test, `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>:root{color-scheme:light}body{margin:0}[hidden]{display:none!important}</style></head><body>${out}</body></html>`);

const browser = await chromium.launch();
const errors = [];
let bad = 0;
for (const [w, h] of [[1920, 1080], [1440, 900], [1280, 800], [1024, 768], [768, 1024], [360, 686]]) {
  for (const scheme of ["dark", "light"]) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, colorScheme: scheme, reducedMotion: "reduce" });
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto("file:///" + test.split(path.sep).join("/"));
    await page.waitForTimeout(300);
    const r = await page.evaluate((sel) => {
      const de = document.documentElement, base = document.querySelector(sel) ?? document.body;
      const over = new Set(), small = new Set(), tiny = new Set();
      const tag = (el) => String(el.className || el.tagName).slice(0, 40);
      for (const el of base.querySelectorAll("*")) {
        const b = el.getBoundingClientRect();
        if (!b.width) continue;
        if (b.right > de.clientWidth + 1) over.add(tag(el));
        if (el.matches("button, a, input:not([type=checkbox]):not([type=radio]), select") && b.height < 43.5) small.add(`${tag(el)}:${Math.round(b.height)}`);
        if (!el.children.length && el.textContent.trim()) { const f = parseFloat(getComputedStyle(el).fontSize); if (f < 13) tiny.add(`${tag(el)}:${f}`); }
      }
      return { scroll: de.scrollWidth > de.clientWidth, height: de.scrollHeight, over: [...over].slice(0, 6), small: [...small].slice(0, 6), tiny: [...tiny].slice(0, 6) };
    }, rootSel);
    const fail = r.scroll || r.over.length || r.small.length || r.tiny.length;
    if (fail) bad += 1;
    console.log(`${w} ${scheme.padEnd(5)} สูง ${r.height}px ${fail ? "!! " + JSON.stringify({ ล้น: r.over, เตี้ยกว่า44: r.small, เล็กกว่า13: r.tiny }) : "ผ่าน"}`);
    if (scheme === "dark" && (w === 1440 || w === 360)) await page.screenshot({ path: path.join(tmp, `${name}-${w}.png`), fullPage: true });
    await page.close();
  }
}
await browser.close();
console.log(`error ในหน้า: ${JSON.stringify(errors)}`);
console.log(`ภาพจอ 1440 และ 360: ${tmp}`);
process.exit(bad || errors.length ? 1 : 0);
