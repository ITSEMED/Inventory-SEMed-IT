import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// `next lint` เดิมไม่มี config ไฟล์นี้เลย (ตรวจแล้ว) — `npm run lint` จึงไม่เคยทำงานจริง แค่ขึ้น
// prompt ถามให้ตั้งค่าทุกครั้งที่รัน ไฟล์นี้คือ config มาตรฐานที่ create-next-app จะสร้างให้ ("Strict")
const eslintConfig = [...nextCoreWebVitals, ...nextTypescript, {
  ignores: [".next/**", "node_modules/**", "prisma/migrations/**"],
}];

export default eslintConfig;
