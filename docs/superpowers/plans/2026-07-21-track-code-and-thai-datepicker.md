# รหัสติดตามคำร้อง + ปฏิทินไทยฝั่งผู้แจ้ง — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ให้ผู้แจ้งปัญหาติดตามเรื่องตัวเองได้ด้วยรหัสลับ 8 ตัว โดยคนนอกไล่เดาเลขคำร้องอ่านข้อมูลส่วนบุคคลไม่ได้ และเปลี่ยนปฏิทินในฟอร์มสาธารณะเป็นปฏิทินไทยตัวเดียวกับทั้งเว็บ

**Architecture:** เพิ่มคอลัมน์ `trackToken` (8 ตัว Crockford base32) ใน `RepairRequest` แล้วเปลี่ยน dynamic segment ของ `/track` จาก `[requestNo]` เป็น `[token]` ค้นด้วย token แทน — ลิงก์เก่าที่เป็นเลขคำร้องจะไม่ match อะไรและขึ้นหน้า "ไม่พบ" ที่มีอยู่แล้ว **ช่องโหว่จึงปิดตัวเองโดยไม่ต้องเขียน logic ปฏิเสธ** ส่วนปฏิทินคือการสลับ `<input type="date">` เป็น `<DatePicker>` ที่มีอยู่แล้วในโปรเจกต์

**Tech Stack:** Next.js 15 (App Router), Prisma 5 + Supabase Postgres, TypeScript, Tailwind, `node:test` + `tsx`

## Global Constraints

- ชุดอักษรรหัสติดตาม: `0123456789ABCDEFGHJKMNPQRSTVWXYZ` (Crockford base32 — ไม่มี `I` `L` `O` `U`) ความยาว **8 ตัวเสมอ**
- เก็บใน DB เป็น 8 ตัวติดกันไม่มีขีด แสดงผลคั่นขีดเป็น `XXXX-XXXX`
- `trackToken` เป็น **nullable** ในสคีมา (`String?`) เพราะ 3 แถวเดิมยังไม่มีค่า — โค้ดฝั่ง API ต้องใส่ค่าเสมอ
- **ห้ามใช้ `prisma db push`** — เขียนไฟล์ migration เองทุกครั้ง (drift ที่มีอยู่เกิดจาก `db push`)
- SQL ใน migration ต้อง idempotent (`IF NOT EXISTS`) ทุกบรรทัด
- **ห้ามรัน `npm run build` หรือ `prisma generate` ขณะ `next dev` กำลังรัน** — จะทำให้ `.next` พังและทุก route ขึ้น 404 ปิด dev server ก่อนเสมอ
- ห้ามรัน `prisma migrate dev` หรือ `migrate reset` — `.env.local` ชี้ไปที่ DB **production** ใช้ `migrate deploy` เท่านั้น
- เทสต์วางไว้ข้างไฟล์ที่เทสต์ (`src/lib/x.ts` → `src/lib/x.test.ts`) ใช้ `node:test` + `node:assert/strict` ตามแบบ `src/lib/asset-id.test.ts`
- ข้อความ UI ทั้งหมดเป็นภาษาไทย
- **ไม่อยู่ในแผนนี้:** การกู้ migration drift 7 ตาราง (`app_settings`, `ticket_fields`, `budget_*`, `expenses`) — ติดที่ต้องมี Postgres เปล่าเป็น shadow DB ดูหัวข้อ "งานที่เลื่อน" ใน spec

---

### Task 1: ปฏิทินไทยในฟอร์มสาธารณะ

งานอิสระ ไม่พึ่ง task อื่น ทำก่อนเพื่อให้ได้ commit แรกเร็ว

**Files:**
- Modify: `src/app/report-issue/report-form.tsx:154-157`

**Interfaces:**
- Consumes: `DatePicker` จาก `src/components/ui/date-picker.tsx` — signature: `{ value?: string; onChange: (v: string) => void; min?: string; max?: string; placeholder?: string; disabled?: boolean; clearable?: boolean; className?: string; id?: string; title?: string }` รับ/คืนค่าเป็น `yyyy-mm-dd`
- Produces: ไม่มี task อื่นพึ่งพา

**บริบท:** ตอนนี้บรรทัด 154-157 รวม `text` / `tel` / `date` ไว้ในเงื่อนไขเดียวแล้วเรนเดอร์เป็น `<input>` ผลคือช่อง "วันที่เริ่มมีปัญหา" (`incidentDate`) ได้ปฏิทินของเบราว์เซอร์ที่เป็นปี ค.ศ. เมนูอังกฤษ ต่างจากทั้งเว็บ

- [ ] **Step 1: เพิ่ม import**

แก้บรรทัด 7 ของ `src/app/report-issue/report-form.tsx` ให้มี `DatePicker` เพิ่มเข้ามา

```tsx
import { Select } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
```

- [ ] **Step 2: คำนวณวันที่วันนี้ไว้ใช้เป็นเพดาน**

เพิ่มค่าคงที่ใต้ `const MAX_FILES = 3;` (บรรทัด 17)

```tsx
/** "วันที่เริ่มมีปัญหา" ย้อนหลังได้อย่างเดียว — เลือกวันอนาคตไม่ได้ */
function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
```

- [ ] **Step 3: แยก `date` ออกจากเงื่อนไขที่รวมกับ text/tel**

แทนที่บล็อกเดิมทั้งก้อน (บรรทัด 154-157)

```tsx
          {(f.type === "text" || f.type === "tel") && (
            <input id={`f-${f.key}`} type={f.type === "tel" ? "tel" : "text"} inputMode={f.type === "tel" ? "tel" : undefined}
              value={getStr(f.key)} onChange={(e) => setStr(f.key, e.target.value)} placeholder={f.placeholder ?? ""} className={inputClass(!!errors[f.key])} />
          )}
          {f.type === "date" && (
            <DatePicker
              id={`f-${f.key}`}
              value={getStr(f.key)}
              onChange={(v) => setStr(f.key, v)}
              max={todayISO()}
              placeholder={f.placeholder || "เลือกวันที่"}
              className={cn("h-auto py-3 text-base", errors[f.key] && "border-destructive/60")}
            />
          )}
```

หมายเหตุ: `DatePicker` วาง `id` ไว้ที่ปุ่ม trigger ทำให้ `<label htmlFor={`f-${f.key}`}>` ใน `FieldWrap` ผูกถูกอยู่แล้ว ไม่ต้องแก้เพิ่ม · `className` ที่ใส่เป็นการปรับความสูงให้เท่ากับช่องอื่นในฟอร์มสาธารณะซึ่งใหญ่กว่าฝั่ง admin

- [ ] **Step 4: ตรวจว่าคอมไพล์ผ่าน**

```bash
npx tsc --noEmit
```
Expected: ไม่มี output (สะอาด)

- [ ] **Step 5: ดูของจริง**

```bash
npm run dev
```
เปิด `http://localhost:3000/report-issue` แล้วยืนยันครบทุกข้อ:
1. ช่อง "วันที่เริ่มมีปัญหา" เป็นปฏิทินธีมเดียวกับเว็บ ไม่ใช่ปฏิทินเบราว์เซอร์
2. หัวปฏิทินเป็นเดือนไทย + ปี พ.ศ. (เช่น "กรกฎาคม 2569")
3. กดชื่อเดือนได้ตาราง 12 เดือน · กดปีได้ตารางปี
4. วันที่หลังวันนี้จางและกดไม่ได้

ปิด dev server (Ctrl+C) เมื่อดูเสร็จ

- [ ] **Step 6: Commit**

```bash
git add src/app/report-issue/report-form.tsx
git commit -m "fix: ใช้ปฏิทินไทยในฟอร์มแจ้งปัญหาสาธารณะ

ช่องวันที่ในฟอร์ม /report-issue ยังเป็น <input type=\"date\"> ของเบราว์เซอร์
(ปี ค.ศ. เมนูอังกฤษ) ทั้งที่โปรเจกต์มี DatePicker ไทยอยู่แล้ว
ค่ายังเป็น yyyy-mm-dd เท่าเดิม API จึงไม่ต้องแก้"
```

---

### Task 2: ยูทิลิตี้รหัสติดตาม

**Files:**
- Create: `src/lib/track-token.ts`
- Test: `src/lib/track-token.test.ts`

**Interfaces:**
- Consumes: `node:crypto` เท่านั้น — ไม่พึ่ง task อื่น
- Produces: (task 3-7 ใช้ทั้งหมดนี้)
  - `generateTrackToken(): string` — คืน 8 ตัวจาก Crockford base32
  - `normalizeTrackToken(input: string): string` — คืนสูงสุด 8 ตัว อาจสั้นกว่าถ้า input ไม่ครบ
  - `formatTrackToken(token: string): string` — คืน `XXXX-XXXX`
  - `TRACK_TOKEN_LENGTH: number` — ค่า 8

- [ ] **Step 1: เขียนเทสต์ที่ยังไม่ผ่าน**

สร้าง `src/lib/track-token.test.ts`

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateTrackToken, normalizeTrackToken, formatTrackToken, TRACK_TOKEN_LENGTH } from "./track-token";

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

test("generate: ยาว 8 ตัวและอยู่ในชุดอักษรที่กำหนด", () => {
  for (let i = 0; i < 200; i++) {
    const t = generateTrackToken();
    assert.equal(t.length, TRACK_TOKEN_LENGTH);
    for (const ch of t) assert.ok(ALPHABET.includes(ch), `เจออักขระนอกชุด: ${ch}`);
  }
});

test("generate: ไม่มี I L O U (กันสับสนกับ 1 0 และกันคำหยาบ)", () => {
  for (let i = 0; i < 200; i++) {
    assert.ok(!/[ILOU]/.test(generateTrackToken()));
  }
});

test("generate: ไม่ซ้ำกันในการสุ่ม 500 ครั้ง", () => {
  const seen = new Set<string>();
  for (let i = 0; i < 500; i++) seen.add(generateTrackToken());
  assert.equal(seen.size, 500);
});

test("normalize: ตัวเล็กกลายเป็นตัวใหญ่", () => {
  assert.equal(normalizeTrackToken("k7m2p9x4"), "K7M2P9X4");
});

test("normalize: ตัดขีดและช่องว่างทิ้ง", () => {
  assert.equal(normalizeTrackToken("K7M2-P9X4"), "K7M2P9X4");
  assert.equal(normalizeTrackToken(" K7M2 P9X4 "), "K7M2P9X4");
});

test("normalize: map O→0 และ I/L→1 ตามแบบ Crockford", () => {
  assert.equal(normalizeTrackToken("OIL23456"), "011" + "23456");
});

test("normalize: ตัดส่วนเกินให้เหลือ 8 ตัว", () => {
  assert.equal(normalizeTrackToken("K7M2P9X4ZZZZ"), "K7M2P9X4");
});

test("normalize: input ที่ไม่ครบคืนสั้นกว่า 8 (ให้ผู้เรียกเช็คความยาวเอง)", () => {
  assert.equal(normalizeTrackToken("K7M2"), "K7M2");
  assert.equal(normalizeTrackToken(""), "");
});

test("normalize: เลขคำร้องแบบเก่าถูกตัดเหลือ 8 ตัวแรกที่อยู่ในชุดอักษร", () => {
  // R และ Q อยู่ในชุด Crockford ทั้งคู่ → RQ-20260721-0042 กลายเป็น RQ202607
  // คือได้ค่าที่ "หน้าตาเหมือน token" แต่จะไม่ตรงกับ trackToken จริงของใครใน DB
  // ความปลอดภัยจึงมาจากการที่ค่านี้ไม่ match ตอน query ไม่ใช่จากการ normalize ไม่ผ่าน
  assert.equal(normalizeTrackToken("RQ-20260721-0042"), "RQ202607");
});

test("normalize: token ที่ generate มาแล้ว normalize ซ้ำต้องได้ค่าเดิม", () => {
  for (let i = 0; i < 100; i++) {
    const t = generateTrackToken();
    assert.equal(normalizeTrackToken(t), t);
  }
});

test("format: ใส่ขีดกลางให้อ่านง่าย", () => {
  assert.equal(formatTrackToken("K7M2P9X4"), "K7M2-P9X4");
});

test("format: ความยาวไม่ครบคืนค่าเดิมไม่ใส่ขีด", () => {
  assert.equal(formatTrackToken("K7M2"), "K7M2");
});
```

- [ ] **Step 2: รันเทสต์ให้เห็นว่าไม่ผ่าน**

```bash
npx tsx --test src/lib/track-token.test.ts
```
Expected: FAIL — หาโมดูล `./track-token` ไม่เจอ

- [ ] **Step 3: เขียนโค้ดให้เทสต์ผ่าน**

สร้าง `src/lib/track-token.ts`

```ts
import { randomBytes } from "node:crypto";

/**
 * รหัสติดตามคำร้องสำหรับผู้แจ้ง — ใช้แทนเลขคำร้องที่เดาได้
 *
 * ชุดอักษร Crockford base32: ตัด I L O U ออก
 *   - I, L ตัดเพราะสับสนกับ 1 · O ตัดเพราะสับสนกับ 0
 *   - U ตัดเพื่อลดโอกาสสุ่มได้คำหยาบ
 * 32^8 ≈ 1.1 x 10^12 แบบ — ถึงมีคำร้องหมื่นใบ โอกาสสุ่มถูกคือ 1 ใน 100 ล้าน
 */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const TRACK_TOKEN_LENGTH = 8;

/**
 * NB: ไม่ต้องทำ rejection sampling เพราะ 256 หารด้วย 32 ลงตัว
 * `byte % 32` จึงกระจายเท่ากันทุกค่าอยู่แล้ว (ไม่ใช่ modulo bias ที่มองข้าม)
 */
export function generateTrackToken(): string {
  const buf = randomBytes(TRACK_TOKEN_LENGTH);
  let out = "";
  for (const b of buf) out += ALPHABET[b % ALPHABET.length];
  return out;
}

/** รับ input จากผู้ใช้ที่อาจพิมพ์ตัวเล็ก ใส่ขีด หรือพิมพ์ O แทน 0 */
export function normalizeTrackToken(input: string): string {
  const mapped = input.toUpperCase().replace(/[IL]/g, "1").replace(/O/g, "0");
  let out = "";
  for (const ch of mapped) {
    if (ALPHABET.includes(ch)) out += ch;
    if (out.length === TRACK_TOKEN_LENGTH) break;
  }
  return out;
}

/** แสดงผลคั่นขีดให้อ่าน/จดง่าย — เก็บใน DB ยังเป็น 8 ตัวติดกัน */
export function formatTrackToken(token: string): string {
  return token.length === TRACK_TOKEN_LENGTH ? `${token.slice(0, 4)}-${token.slice(4)}` : token;
}
```

- [ ] **Step 4: รันเทสต์ให้ผ่าน**

```bash
npx tsx --test src/lib/track-token.test.ts
```
Expected: PASS ทุกข้อ (`pass 12`, `fail 0`)

- [ ] **Step 5: รันเทสต์ทั้งชุดกันของเดิมพัง**

```bash
npm test
```
Expected: `fail 0` และจำนวน pass เพิ่มจาก 30 เป็น 42

- [ ] **Step 6: Commit**

```bash
git add src/lib/track-token.ts src/lib/track-token.test.ts
git commit -m "feat: ยูทิลิตี้รหัสติดตาม 8 ตัว Crockford base32

สร้าง/normalize/format รหัสติดตามคำร้อง ตัด I L O U ออกจากชุดอักษร
เพื่อกันสับสนกับ 1 กับ 0 และกันคำหยาบบังเอิญ"
```

---

### Task 3: คอลัมน์ `trackToken` + migration + backfill

**Files:**
- Modify: `prisma/schema.prisma` (model `RepairRequest` ราวบรรทัด 592-626)
- Create: `prisma/migrations/20260721000000_add_track_token/migration.sql`
- Create: `prisma/backfill-track-tokens.ts`

**Interfaces:**
- Consumes: `generateTrackToken()` จาก Task 2
- Produces: field `trackToken: string | null` บนโมเดล `RepairRequest` ให้ Task 4-7 ใช้

**บริบทความปลอดภัย:** ตรวจแล้วว่าตาราง `_prisma_migrations` บน production บันทึก migration ทั้ง 3 ตัวเป็น applied ครบและไม่มี rollback ค้าง ดังนั้น `migrate deploy` จะเห็นเฉพาะตัวใหม่เป็น pending และรันแค่ตัวเดียว **ถ้าเจอว่ามันพยายามรัน `0000_init` ให้หยุดทันทีแล้วรายงาน** — แปลว่าสมมติฐานนี้เปลี่ยนไปแล้ว

- [ ] **Step 1: เพิ่ม field ในสคีมา**

ใน `prisma/schema.prisma` model `RepairRequest` เพิ่มบรรทัดถัดจาก `requestNo`

```prisma
  /// รหัสลับสำหรับผู้แจ้งใช้ติดตามเรื่อง — เลขคำร้องเดาได้ จึงใช้ตัวนี้เป็นกุญแจแทน
  /// nullable เพราะแถวที่สร้างก่อนฟีเจอร์นี้ยังไม่มีค่า (backfill แล้วแต่ไม่บังคับ NOT NULL)
  trackToken       String?         @unique @map("track_token") @db.VarChar(8)
```

- [ ] **Step 2: เขียนไฟล์ migration เอง (ห้ามใช้ db push / migrate dev)**

สร้างโฟลเดอร์และไฟล์ `prisma/migrations/20260721000000_add_track_token/migration.sql`

```sql
-- รหัสติดตามสำหรับผู้แจ้ง (Crockford base32 8 ตัว)
-- เขียนแบบ idempotent เพื่อให้รันซ้ำได้และไม่ต้องแตะ prod ล่วงหน้า
ALTER TABLE "repair_requests" ADD COLUMN IF NOT EXISTS "track_token" VARCHAR(8);
CREATE UNIQUE INDEX IF NOT EXISTS "repair_requests_track_token_key" ON "repair_requests"("track_token");
```

- [ ] **Step 3: ปิด dev server แล้ว apply migration**

ถ้ามี `next dev` รันอยู่ให้ปิดก่อน (Ctrl+C) จากนั้น

```bash
npx prisma migrate deploy
```
Expected: `1 migration found` และ `Applying migration '20260721000000_add_track_token'` แล้วจบด้วยข้อความสำเร็จ — **ต้องไม่มีคำว่า `0000_init` ปรากฏ** ถ้ามีให้หยุดทันที

- [ ] **Step 4: รัน migration ซ้ำเพื่อพิสูจน์ว่า idempotent**

```bash
npx prisma migrate deploy
```
Expected: `No pending migrations to apply.` ไม่มี error

- [ ] **Step 5: สร้าง Prisma Client ใหม่**

```bash
npx prisma generate
```
Expected: `Generated Prisma Client`

- [ ] **Step 6: เขียนสคริปต์ backfill**

สร้าง `prisma/backfill-track-tokens.ts`

```ts
/**
 * เติมรหัสติดตามให้คำร้องที่สร้างก่อนมีฟีเจอร์นี้
 * รันซ้ำได้ — ข้ามแถวที่มีค่าแล้ว
 *
 * รัน: npx tsx prisma/backfill-track-tokens.ts
 */
import { PrismaClient } from "@prisma/client";
import { generateTrackToken } from "../src/lib/track-token";

const prisma = new PrismaClient();

async function main() {
  const rows = await prisma.repairRequest.findMany({
    where: { trackToken: null },
    select: { id: true, requestNo: true },
  });

  if (rows.length === 0) {
    console.log("ไม่มีแถวที่ต้อง backfill");
    return;
  }

  console.log(`พบ ${rows.length} แถวที่ยังไม่มีรหัสติดตาม`);

  for (const row of rows) {
    // retry เผื่อรหัสชนกับที่มีอยู่ (โอกาสต่ำมากแต่กันไว้)
    let done = false;
    for (let attempt = 0; attempt < 6 && !done; attempt++) {
      const token = generateTrackToken();
      try {
        await prisma.repairRequest.update({ where: { id: row.id }, data: { trackToken: token } });
        console.log(`  ${row.requestNo} → ${token}`);
        done = true;
      } catch (e) {
        const code = (e as { code?: string }).code;
        if (code === "P2002") continue; // รหัสชน → สุ่มใหม่
        throw e;
      }
    }
    if (!done) throw new Error(`สร้างรหัสให้ ${row.requestNo} ไม่สำเร็จหลังลอง 6 ครั้ง`);
  }

  console.log("เสร็จแล้ว");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
```

- [ ] **Step 7: รัน backfill**

```bash
npx tsx prisma/backfill-track-tokens.ts
```
Expected: พบ 3 แถว และพิมพ์รหัสของแต่ละใบออกมา **จดรหัสทั้ง 3 ไว้ใช้ทดสอบใน Task 5**

- [ ] **Step 8: รันซ้ำเพื่อพิสูจน์ว่า idempotent**

```bash
npx tsx prisma/backfill-track-tokens.ts
```
Expected: `ไม่มีแถวที่ต้อง backfill`

- [ ] **Step 9: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20260721000000_add_track_token prisma/backfill-track-tokens.ts
git commit -m "feat: เพิ่มคอลัมน์ track_token ใน repair_requests

migration เขียนมือแบบ idempotent (ADD COLUMN IF NOT EXISTS) ไม่ใช้ db push
รันกับ prod ที่ยังไม่มีคอลัมน์ = เพิ่มให้ รันซ้ำ = ไม่ทำอะไร
พร้อมสคริปต์ backfill แถวเดิมที่รันซ้ำได้"
```

---

### Task 4: สร้างรหัสตอนรับเรื่อง + คืนให้ผู้แจ้ง

**Files:**
- Modify: `src/app/api/report-issue/route.ts:111-136`

**Interfaces:**
- Consumes: `generateTrackToken()` (Task 2), field `trackToken` (Task 3)
- Produces: response JSON เปลี่ยนจาก `{ success: true, requestNo }` เป็น `{ success: true, requestNo, trackToken }` — Task 6 ใช้ค่านี้

- [ ] **Step 1: เพิ่ม import**

ต่อจากบรรทัด 4 ของ `src/app/api/report-issue/route.ts`

```ts
import { generateTrackToken } from "@/lib/track-token";
```

- [ ] **Step 2: สร้าง token ในลูปเดียวกับที่ออกเลขคำร้อง**

แทนที่บล็อกบรรทัด 111-128 ทั้งก้อน

```ts
    // ออกเลขลำดับรายวัน + รหัสติดตาม พร้อม retry กันชนตอน race (unique constraint P2002)
    // NB: P2002 อาจมาจาก requestNo หรือ trackToken ก็ได้ — สุ่มใหม่ทั้งคู่ในรอบถัดไป
    const prefix = dailyPrefix();
    let requestNo = "";
    let trackToken = "";
    let created = false;
    for (let attempt = 0; attempt < 6 && !created; attempt++) {
      const seq = await nextSeq(prefix);
      requestNo = `${prefix}${String(seq).padStart(4, "0")}`;
      trackToken = generateTrackToken();
      try {
        await prisma.repairRequest.create({ data: { ...data, requestNo, trackToken } });
        created = true;
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue; // ชน → คำนวณใหม่
        throw e;
      }
    }
    if (!created) {
      return NextResponse.json({ success: false, error: "ออกเลขคำร้องไม่สำเร็จ กรุณาลองใหม่" }, { status: 503 });
    }
```

- [ ] **Step 3: แนบลิงก์ติดตามไปใน Discord และคืน token ให้ผู้แจ้ง**

แทนที่บล็อกบรรทัด 130-136 ทั้งก้อน

```ts
    // แจ้งเตือน Discord (ไม่บล็อกการตอบกลับ ถ้าไม่ได้ตั้ง webhook ก็เงียบ)
    // ลิงก์ติดตามใส่ไว้ให้เจ้าหน้าที่ส่งต่อทางไลน์ได้ทันทีเวลาผู้แจ้งทำรหัสหาย
    const fullName = [body.reporterName, body.reporterSurname].filter(Boolean).join(" ").trim();
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "") ?? "";
    const trackUrl = `${siteUrl}/track/${trackToken}`;
    postDiscord({
      content: `🎫 **คำร้องแจ้งปัญหาใหม่** ${requestNo}\n👤 ${fullName || "-"}${body.reporterPhone ? ` · ☎️ ${body.reporterPhone}` : ""}\n🏷️ ${(body.problemTypes ?? []).join(", ") || "-"} · ⚡ ${body.priority ?? "-"}\n📝 ${(body.description ?? "").slice(0, 300)}\n🔗 ${trackUrl}`,
    }).catch(() => {});

    return NextResponse.json({ success: true, requestNo, trackToken });
```

หมายเหตุ: ถ้าไม่ได้ตั้ง `NEXT_PUBLIC_SITE_URL` ลิงก์จะกลายเป็น path เปล่า `/track/XXXX` ซึ่งกดใน Discord ไม่ได้แต่ไม่ทำให้พัง — ตรวจแล้วว่า env ตัวนี้ยังไม่ถูกตั้งใน `.env.local`

- [ ] **Step 4: ตรวจว่าคอมไพล์ผ่าน**

```bash
npx tsc --noEmit
```
Expected: ไม่มี output

- [ ] **Step 5: ทดสอบยิง API จริง**

เปิด dev server (`npm run dev`) แล้วอีกหน้าต่างหนึ่ง

```bash
curl -s -X POST http://localhost:3000/api/report-issue \
  -H "Content-Type: application/json" \
  -d '{"reporterName":"ทดสอบ","problemTypes":["Hardware"],"description":"ทดสอบรหัสติดตาม","location":"อาคาร 115","priority":"low"}'
```
Expected: JSON มีทั้ง `requestNo` และ `trackToken` ที่ยาว 8 ตัว เช่น
`{"success":true,"requestNo":"RQ-20260721-0001","trackToken":"K7M2P9X4"}`

**จดค่า `trackToken` ที่ได้ไว้ใช้ทดสอบ Task 5**

- [ ] **Step 6: Commit**

```bash
git add src/app/api/report-issue/route.ts
git commit -m "feat: ออกรหัสติดตามตอนรับคำร้องและคืนให้ผู้แจ้ง

สร้าง trackToken ในลูปเดียวกับที่ออกเลขคำร้อง retry P2002 ร่วมกัน
แนบลิงก์ติดตามไปในข้อความ Discord ให้เจ้าหน้าที่ส่งต่อทางไลน์ได้"
```

---

### Task 5: เปลี่ยน route ให้ค้นด้วยรหัสแทนเลขคำร้อง

นี่คือ task ที่ปิดช่องโหว่จริง

**Files:**
- Rename: `src/app/track/[requestNo]/` → `src/app/track/[token]/`
- Modify: `src/app/track/[token]/page.tsx:21-36`
- Modify: `src/app/track/[token]/status-tracker.tsx:70, 175, 185-189, 228`
- Rename: `src/app/api/track/[requestNo]/` → `src/app/api/track/[token]/`
- Modify: `src/app/api/track/[token]/rate/route.ts:11-63`

**Interfaces:**
- Consumes: `normalizeTrackToken()` (Task 2), field `trackToken` (Task 3)
- Produces: URL รูปแบบ `/track/<TOKEN>` และ `POST /api/track/<TOKEN>/rate`

- [ ] **Step 1: เปลี่ยนชื่อโฟลเดอร์ทั้งสองที่**

```bash
git mv "src/app/track/[requestNo]" "src/app/track/[token]"
git mv "src/app/api/track/[requestNo]" "src/app/api/track/[token]"
```

- [ ] **Step 2: ให้หน้า track ค้นด้วย token**

ใน `src/app/track/[token]/page.tsx` เพิ่ม import ต่อจากบรรทัด 1

```tsx
import { normalizeTrackToken, TRACK_TOKEN_LENGTH } from "@/lib/track-token";
```

แล้วแทนที่บล็อกบรรทัด 21-36 ทั้งก้อน

```tsx
export default async function TrackPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const normalized = normalizeTrackToken(decodeURIComponent(token));

  // ลิงก์เก่าที่เป็นเลขคำร้อง (RQ-20260721-0042) จะ normalize ไม่ได้ครบ 8 ตัว
  // หรือได้ค่าที่ไม่ตรงกับ token ใด → ตกไปที่หน้า "ไม่พบคำร้อง" เอง
  // ช่องโหว่ไล่เดาเลขจึงปิดโดยไม่ต้องเขียน logic ปฏิเสธแยก
  const [request, texts] = await Promise.all([
    normalized.length === TRACK_TOKEN_LENGTH
      ? prisma.repairRequest.findUnique({ where: { trackToken: normalized }, include: { department: true, convertedTicket: true } })
      : Promise.resolve(null),
    getAppSettings(["track_title", "track_subtitle", "track_footer"]),
  ]);
  const t = { ...DEFAULTS, ...Object.fromEntries(Object.entries(texts).filter(([, v]) => v)) };

  // ชื่อเจ้าหน้าที่ที่รับผิดชอบ (จาก assignedToEmail → AppUser)
  const assignee = request?.assignedToEmail
    ? await prisma.appUser.findUnique({ where: { email: request.assignedToEmail }, select: { fullName: true, firstName: true, lastName: true } })
    : null;
  const assignedToName = assignee ? ([assignee.firstName, assignee.lastName].filter(Boolean).join(" ").trim() || assignee.fullName || request!.assignedToEmail) : null;
```

- [ ] **Step 3: ให้ปุ่มให้ดาวยิงไปที่ token**

ใน `src/app/track/[token]/status-tracker.tsx` แก้ 3 จุด — คอมโพเนนต์ที่เกี่ยวคือ `RatingWidget`

จุดที่ 1 — บรรทัด 173-179 ตรงที่เรียก `RatingWidget` เปลี่ยนจาก

```tsx
      {completed && (
        <RatingWidget
          requestNo={request.requestNo}
          existingRating={request.rating}
          existingComment={request.ratingComment}
        />
      )}
```

เป็น

```tsx
      {completed && request.trackToken && (
        <RatingWidget
          trackToken={request.trackToken}
          existingRating={request.rating}
          existingComment={request.ratingComment}
        />
      )}
```

จุดที่ 2 — บรรทัด 184-192 ตรงนิยาม props เปลี่ยนจาก

```tsx
function RatingWidget({
  requestNo,
  existingRating,
  existingComment,
}: {
  requestNo: string;
  existingRating: number | null;
  existingComment: string | null;
}) {
```

เป็น

```tsx
function RatingWidget({
  trackToken,
  existingRating,
  existingComment,
}: {
  trackToken: string;
  existingRating: number | null;
  existingComment: string | null;
}) {
```

จุดที่ 3 — บรรทัด 228 เปลี่ยน URL ที่ยิงจาก

```tsx
      const res = await fetch(`/api/track/${requestNo}/rate`, {
```

เป็น

```tsx
      const res = await fetch(`/api/track/${trackToken}/rate`, {
```

- [ ] **Step 4: ให้ rate API ค้นด้วย token**

แทนที่ `src/app/api/track/[token]/rate/route.ts` ทั้งไฟล์

```ts
import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { normalizeTrackToken, TRACK_TOKEN_LENGTH } from "@/lib/track-token";

export const runtime = "nodejs";

interface RateBody {
  rating?: number;
  comment?: string;
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const normalized = normalizeTrackToken(decodeURIComponent(token));

  let body: RateBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "ข้อมูลที่ส่งมาไม่ถูกต้อง" }, { status: 400 });
  }

  const rating = body.rating;
  if (typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return NextResponse.json({ success: false, error: "คะแนนไม่ถูกต้อง (ต้องเป็น 1-5)" }, { status: 400 });
  }

  // รหัสไม่ครบ 8 ตัว = เป็นไปไม่ได้ที่จะมีคำร้อง ตอบ 404 โดยไม่ต้องแตะ DB
  if (normalized.length !== TRACK_TOKEN_LENGTH) {
    return NextResponse.json({ success: false, error: "ไม่พบคำร้องนี้" }, { status: 404 });
  }

  try {
    const existing = await prisma.repairRequest.findUnique({
      where: { trackToken: normalized },
      include: { convertedTicket: true },
    });

    if (!existing) {
      return NextResponse.json({ success: false, error: "ไม่พบคำร้องนี้" }, { status: 404 });
    }

    if (existing.rating != null) {
      return NextResponse.json(
        { success: false, error: "คำร้องนี้ได้รับการให้คะแนนไปแล้ว" },
        { status: 400 }
      );
    }

    const isCompleted =
      existing.status === "closed" || existing.convertedTicket?.status === "returned";

    if (!isCompleted) {
      return NextResponse.json(
        { success: false, error: "งานยังไม่เสร็จสิ้น ไม่สามารถให้คะแนนได้" },
        { status: 400 }
      );
    }

    await prisma.repairRequest.update({
      where: { id: existing.id },
      data: {
        rating,
        ratingComment: body.comment?.trim() || null,
        ratedAt: new Date(),
      },
    });

    return NextResponse.json({ success: true });
  } catch (e) {
    console.error("track rate submission failed", e);
    return NextResponse.json(
      { success: false, error: "เกิดข้อผิดพลาดในการบันทึกข้อมูล กรุณาลองใหม่อีกครั้ง" },
      { status: 500 }
    );
  }
}
```

- [ ] **Step 5: ตรวจว่าคอมไพล์ผ่าน**

```bash
npx tsc --noEmit
```
Expected: ไม่มี output

- [ ] **Step 6: ทดสอบว่าช่องโหว่ปิดแล้วจริง**

เปิด dev server แล้วทดสอบทั้ง 3 ข้อ

```bash
# 1. รหัสที่ถูกต้อง (ใช้ค่าที่จดไว้จาก Task 3 หรือ Task 4) → ต้องได้ 200
curl -s -o /dev/null -w "token ถูก = %{http_code}\n" http://localhost:3000/track/<TOKEN_ที่จดไว้>

# 2. ไล่เดาเลขคำร้อง → ต้องขึ้นหน้า "ไม่พบ" ทุกใบ
for i in 0001 0002 0003 0042; do
  curl -s "http://localhost:3000/track/RQ-20260721-$i" | grep -c "ไม่พบ" | xargs echo "RQ-20260721-$i พบข้อความไม่พบ:"
done

# 3. ยิง rate ด้วยเลขคำร้อง → ต้องได้ 404
curl -s -o /dev/null -w "rate ด้วยเลขคำร้อง = %{http_code}\n" \
  -X POST http://localhost:3000/api/track/RQ-20260721-0001/rate \
  -H "Content-Type: application/json" -d '{"rating":5}'
```
Expected: ข้อ 1 ได้ `200` · ข้อ 2 ทุกบรรทัดต้องมากกว่า 0 (เจอข้อความ "ไม่พบ") · ข้อ 3 ได้ `404`

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "fix: ปิดช่องไล่เดาเลขคำร้องอ่านข้อมูลผู้แจ้ง

/track/[requestNo] เดิมค้นด้วยเลขคำร้องที่เรียงลำดับ ทำให้ไล่เดาแล้วอ่าน
ชื่อ เบอร์โทร แผนก รายละเอียด และรูปถ่ายของคนอื่นได้ทั้งหมด

เปลี่ยนเป็น /track/[token] ค้นด้วยรหัสลับ 8 ตัวแทน ลิงก์เก่าที่เป็น
เลขคำร้องจะ normalize ไม่ตรงกับ token ใดและตกไปหน้าไม่พบเอง
ช่องโหว่จึงปิดโดยไม่ต้องเขียน logic ปฏิเสธแยก
API ให้คะแนนก็ย้ายมาใช้ token เหมือนกัน"
```

---

### Task 6: หน้าค้นหาและหน้าสำเร็จให้ใช้รหัสติดตาม

**Files:**
- Modify: `src/app/track/track-lookup.tsx` (ทั้งไฟล์)
- Modify: `src/app/track/page.tsx` (ข้อความอธิบาย)
- Modify: `src/app/report-issue/report-form.tsx:30, 117-146`
- Modify: `src/app/report-issue/page.tsx:52, 76`

**Interfaces:**
- Consumes: `normalizeTrackToken()`, `formatTrackToken()`, `TRACK_TOKEN_LENGTH` (Task 2); response `trackToken` จาก API (Task 4); route `/track/<TOKEN>` (Task 5)
- Produces: ไม่มี task อื่นพึ่งพา

- [ ] **Step 1: เปลี่ยนฟอร์มค้นหาให้รับรหัสติดตาม**

แทนที่ `src/app/track/track-lookup.tsx` ทั้งไฟล์

```tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search, ArrowRight } from "lucide-react";
import { normalizeTrackToken, formatTrackToken, TRACK_TOKEN_LENGTH } from "@/lib/track-token";

export function TrackLookup() {
  const router = useRouter();
  const [raw, setRaw] = useState("");

  const normalized = normalizeTrackToken(raw);
  const ready = normalized.length === TRACK_TOKEN_LENGTH;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    router.push(`/track/${normalized}`);
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <label htmlFor="track-code" className="block text-sm font-medium text-foreground">รหัสติดตาม</label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input
          id="track-code"
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          placeholder="เช่น K7M2-P9X4"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={12}
          aria-describedby="track-code-hint"
          className="w-full rounded-xl border border-border bg-background/60 py-3 pl-10 pr-3.5 text-base font-mono uppercase tracking-widest text-foreground placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-muted-foreground/60 focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/20"
        />
      </div>
      <p id="track-code-hint" className="text-xs text-muted-foreground">
        รหัส 8 ตัวที่ได้ตอนแจ้งปัญหา · พิมพ์ตัวเล็กหรือไม่ใส่ขีดก็ได้
        {normalized.length > 0 && !ready && <span className="ml-1 text-amber-600 dark:text-amber-400">(ยังไม่ครบ {TRACK_TOKEN_LENGTH} ตัว)</span>}
        {ready && <span className="ml-1 text-emerald-600 dark:text-emerald-400">→ {formatTrackToken(normalized)}</span>}
      </p>
      <button type="submit" disabled={!ready} className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3.5 text-base font-semibold text-primary-foreground transition-[filter] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60 glow-primary">
        ติดตามสถานะ <ArrowRight className="h-4 w-4" aria-hidden />
      </button>
    </form>
  );
}
```

- [ ] **Step 2: แก้ข้อความที่ยังบอกให้ใช้เลขคำร้อง**

ใน `src/app/track/page.tsx` ในอ็อบเจ็กต์ `DEFAULTS` เปลี่ยนบรรทัด `track_subtitle`

```tsx
  track_subtitle: "ตรวจสอบความคืบหน้าของคำร้องแจ้งปัญหา IT ด้วยรหัสติดตาม 8 ตัว",
```

หมายเหตุ: ข้อความนี้ผู้ดูแลแก้ทับได้จากหน้าตั้งค่า (`AppSetting` คีย์ `track_subtitle`) ถ้าใน DB มีค่าเดิมที่พูดถึง "เลขที่คำร้อง" อยู่ ต้องไปแก้ในหน้าตั้งค่าด้วย ไม่งั้นค่าใน DB จะทับค่า default นี้

ใน `src/app/report-issue/page.tsx` มี **สองจุด** ที่ยังเขียนว่าใช้เลขคำร้อง

บรรทัด 56 เปลี่ยนจาก

```tsx
            มีเลขคำร้องอยู่แล้ว? ติดตามสถานะที่นี่
```

เป็น

```tsx
            มีรหัสติดตามอยู่แล้ว? ติดตามสถานะที่นี่
```

บรรทัด 76 เปลี่ยนจาก

```tsx
          <a href="/track" className="mt-1 text-primary underline-offset-2 hover:underline">ติดตามสถานะด้วยเลขที่คำร้อง →</a>
```

เป็น

```tsx
          <a href="/track" className="mt-1 text-primary underline-offset-2 hover:underline">ติดตามสถานะด้วยรหัสติดตาม →</a>
```

- [ ] **Step 3: เก็บ token ที่ API คืนมา**

ใน `src/app/report-issue/report-form.tsx` เพิ่ม state ต่อจากบรรทัด 29 (`const [requestNo, setRequestNo] = useState<string | null>(null);`)

```tsx
  const [trackToken, setTrackToken] = useState<string>("");
```

เปลี่ยนบรรทัด 30 จาก `const [copied, setCopied] = useState(false);` เป็น

```tsx
  const [copied, setCopied] = useState<"no" | "code" | null>(null);
```

แล้วบรรทัด 113 เปลี่ยนเป็น

```tsx
      setTrackToken(data.trackToken ?? "");
      setRequestNo(data.requestNo);
```

- [ ] **Step 4: เปลี่ยนฟังก์ชันคัดลอกให้รับสองแบบ**

แทนที่ฟังก์ชัน `copyRequestNo` (บรรทัด 117-120)

```tsx
  async function copy(text: string, which: "no" | "code") {
    if (!text) return;
    try { await navigator.clipboard.writeText(text); setCopied(which); setTimeout(() => setCopied(null), 1500); } catch { /* ignore */ }
  }
```

- [ ] **Step 5: หน้าสำเร็จแสดงทั้งเลขคำร้องและรหัสติดตาม**

แทนที่บล็อกบรรทัด 122-146 (ตั้งแต่ `if (requestNo) {` ถึง `}` ปิด) ทั้งก้อน

```tsx
  if (requestNo) {
    return (
      <div className="flex flex-col items-center gap-5 py-6 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-500/25 bg-emerald-500/10"><CheckCircle2 className="h-8 w-8 text-emerald-500" /></div>
        <div>
          <h2 className="font-manrope text-lg font-semibold text-foreground">ส่งคำร้องเรียบร้อยแล้ว</h2>
          <p className="mt-1 text-sm text-muted-foreground">ขอบคุณครับ ฝ่าย IT จะดำเนินการโดยเร็วที่สุด</p>
        </div>

        <div className="w-full max-w-sm space-y-2">
          {/* เลขคำร้อง — ไว้อ้างอิงเวลาคุยกับเจ้าหน้าที่ */}
          <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/20 px-4 py-2.5">
            <span className="text-xs text-muted-foreground">เลขที่คำร้อง</span>
            <span className="flex items-center gap-1.5">
              <span className="font-mono text-sm font-semibold text-foreground">{requestNo}</span>
              <button type="button" onClick={() => copy(requestNo, "no")} aria-label="คัดลอกเลขที่คำร้อง" className="rounded-lg p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">{copied === "no" ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}</button>
            </span>
          </div>

          {/* รหัสติดตาม — กุญแจสำหรับเปิดดูสถานะ */}
          {trackToken && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/[0.06] px-4 py-2.5 shadow-[0_0_24px_-8px_hsl(var(--primary)/0.6)]">
              <span className="text-xs text-muted-foreground">รหัสติดตาม</span>
              <span className="flex items-center gap-1.5">
                <span className="font-mono text-base font-bold tracking-widest text-primary">{formatTrackToken(trackToken)}</span>
                <button type="button" onClick={() => copy(trackToken, "code")} aria-label="คัดลอกรหัสติดตาม" className="rounded-lg p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">{copied === "code" ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}</button>
              </span>
            </div>
          )}
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/25 bg-amber-500/[0.08] px-4 py-3 text-left text-xs leading-relaxed text-amber-700 dark:text-amber-300">
          <Camera className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            <b>แคปหน้าจอเก็บรหัสติดตามไว้</b> ใช้เปิดดูสถานะได้ตลอดโดยไม่ต้องเข้าสู่ระบบ —
            ถ้าทำรหัสหาย แจ้งเลขคำร้อง <span className="font-mono">{requestNo}</span> กับฝ่าย IT ทางไลน์ได้
          </span>
        </div>

        {trackToken && (
          <a href={`/track/${trackToken}`} target="_blank" rel="noopener noreferrer" className="mt-1 flex items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-4 py-2.5 text-sm font-medium text-primary transition-colors hover:bg-primary/15">ติดตามสถานะคำร้อง</a>
        )}
      </div>
    );
  }
```

- [ ] **Step 6: เพิ่ม import ที่ใช้ในหน้าสำเร็จ**

ที่ `src/app/report-issue/report-form.tsx` เพิ่มต่อจาก import ของ `DatePicker` (ที่เพิ่มไว้ใน Task 1)

```tsx
import { formatTrackToken } from "@/lib/track-token";
```

- [ ] **Step 7: ตรวจว่าคอมไพล์ผ่าน**

```bash
npx tsc --noEmit
```
Expected: ไม่มี output

- [ ] **Step 8: ทดสอบครบวงจรด้วยมือ**

เปิด dev server แล้วทำตามลำดับ
1. เปิด `/report-issue` กรอกฟอร์มให้ครบ **โดยเลือก "วันที่เริ่มมีปัญหา" เป็นเมื่อวาน** แล้วส่ง
2. หน้าสำเร็จต้องแสดง **ทั้ง** เลขคำร้องและรหัสติดตามคั่นขีด กดคัดลอกได้ทั้งคู่แยกกัน (กดอันหนึ่งแล้วอีกอันต้องไม่ขึ้นเครื่องหมายถูก)
3. กด "ติดตามสถานะคำร้อง" → เห็นหน้าสถานะ
4. กลับไปที่ `/track` พิมพ์รหัสแบบ **ตัวเล็กและไม่ใส่ขีด** เช่น `k7m2p9x4` → ต้องเข้าได้
5. พิมพ์ `O` แทนเลข `0` และ `l` แทนเลข `1` (ถ้ารหัสมีตัวเลขนั้น) → ต้องยังเข้าได้
6. พิมพ์ไม่ครบ 8 ตัว → ปุ่มต้องกดไม่ได้ และขึ้นข้อความว่ายังไม่ครบ

- [ ] **Step 8b: พิสูจน์ว่าค่าวันที่บันทึกลง DB ถูกต้อง**

นี่คือการพิสูจน์ว่าการเปลี่ยนมาใช้ `DatePicker` ใน Task 1 ไม่ได้ทำให้รูปแบบค่าเพี้ยน

```bash
set -a; . ./.env.local; set +a
node -e "
const{PrismaClient}=require('@prisma/client');const p=new PrismaClient();
p.repairRequest.findFirst({orderBy:{createdAt:'desc'},select:{requestNo:true,incidentDate:true,trackToken:true}})
.then(r=>console.log(r)).finally(()=>p.\$disconnect());
"
```
Expected: `incidentDate` เป็นวันที่เมื่อวานตามที่เลือกในข้อ 1 (ไม่ใช่ null ไม่ใช่วันอื่น) และ `trackToken` ยาว 8 ตัว

- [ ] **Step 9: Commit**

```bash
git add src/app/track/track-lookup.tsx src/app/track/page.tsx src/app/report-issue/report-form.tsx src/app/report-issue/page.tsx
git commit -m "feat: ผู้แจ้งค้นสถานะเองด้วยรหัสติดตาม

หน้าสำเร็จแสดงทั้งเลขคำร้อง (ไว้คุยกับเจ้าหน้าที่) และรหัสติดตาม
(กุญแจเปิดดูสถานะ) แยกปุ่มคัดลอกคนละอัน
ฟอร์มค้นหารับรหัส 8 ตัว พิมพ์ตัวเล็ก ไม่ใส่ขีด หรือพิมพ์ O แทน 0 ก็เข้าได้"
```

---

### Task 7: ปุ่มคัดลอกลิงก์ติดตามฝั่ง IT

ทางกู้คืนเมื่อผู้แจ้งทำรหัสหายคือทักไลน์มาถาม เจ้าหน้าที่จึงต้องหยิบลิงก์ส่งต่อได้ **ถ้าไม่มี task นี้ ผู้แจ้งที่ทำรหัสหายจะกลับเข้าไปดูไม่ได้เลย**

**Files:**
- Modify: `src/app/(main)/repairs/requests/shared.ts` (type `Row`)
- Modify: `src/app/(main)/repairs/requests/page.tsx` (เพิ่ม field ที่ส่งให้ client)
- Modify: `src/app/(main)/repairs/requests/request-detail-dialog.tsx`

**Interfaces:**
- Consumes: field `trackToken` (Task 3), `formatTrackToken()` (Task 2), route `/track/<TOKEN>` (Task 5)
- Produces: ไม่มี task อื่นพึ่งพา

- [ ] **Step 1: เพิ่ม trackToken เข้า type Row**

ใน `src/app/(main)/repairs/requests/shared.ts` เพิ่มใน type `Row` ต่อจาก `requestNo: string;`

```ts
  trackToken: string | null;
```

- [ ] **Step 2: ส่งค่าจาก server ลงมา**

ใน `src/app/(main)/repairs/requests/page.tsx` ในบล็อกที่ map แต่ละแถว เพิ่มบรรทัดต่อจาก `requestNo: r.requestNo,`

```ts
      trackToken: r.trackToken,
```

- [ ] **Step 3: เพิ่มปุ่มคัดลอกลิงก์ใน dialog**

ใน `src/app/(main)/repairs/requests/request-detail-dialog.tsx` เพิ่ม import

```tsx
import { Link2, Check } from "lucide-react";
import { formatTrackToken } from "@/lib/track-token";
```

เพิ่ม state ต่อจาก `const [confirmDel, setConfirmDel] = useState(false);`

```tsx
  const [linkCopied, setLinkCopied] = useState(false);

  // ลิงก์ติดตามสำหรับส่งให้ผู้แจ้งทางไลน์เวลาทำรหัสหาย
  // ใช้ window.location.origin แทน env เพื่อให้ถูกต้องทั้ง localhost และ production
  async function copyTrackLink() {
    if (!request.trackToken) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/track/${request.trackToken}`);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 1500);
    } catch { /* ignore */ }
  }
```

จากนั้นเพิ่มบล็อกนี้ในส่วน "ข้อมูลผู้แจ้ง" ต่อจากบรรทัดที่แสดง `<Info ... label="ครบกำหนด SLA" ... />` โดยวางไว้นอก `<div className="grid ...">` ที่ครอบ `<Info>` ทั้งหลาย (คือวางก่อน `<p className="mt-2.5 whitespace-pre-wrap ...">`)

```tsx
            {request.trackToken && (
              <div className="mt-2 flex items-center gap-2 border-t border-border/70 pt-2">
                <span className="text-xs text-muted-foreground">รหัสติดตามของผู้แจ้ง</span>
                <span className="font-mono text-xs font-semibold tracking-widest text-primary">{formatTrackToken(request.trackToken)}</span>
                <Button variant="outline" size="sm" className="ml-auto h-7" onClick={copyTrackLink}>
                  {linkCopied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Link2 className="h-3.5 w-3.5" />}
                  {linkCopied ? "คัดลอกแล้ว" : "คัดลอกลิงก์ติดตาม"}
                </Button>
              </div>
            )}
```

- [ ] **Step 4: ตรวจว่าคอมไพล์ผ่าน**

```bash
npx tsc --noEmit
```
Expected: ไม่มี output

- [ ] **Step 5: ทดสอบของจริง**

เปิด dev server ล็อกอิน แล้วไปที่ `/repairs/requests`
1. คลิกการ์ดคำร้องใบใดใบหนึ่งเพื่อเปิด dialog
2. ต้องเห็นรหัสติดตามคั่นขีด และปุ่ม "คัดลอกลิงก์ติดตาม"
3. กดปุ่ม → ปุ่มเปลี่ยนเป็น "คัดลอกแล้ว"
4. วางลิงก์ในแท็บใหม่ (โหมดไม่ระบุตัวตนก็ได้) → ต้องเปิดหน้าสถานะได้โดยไม่ต้องล็อกอิน

- [ ] **Step 6: Commit**

```bash
git add "src/app/(main)/repairs/requests"
git commit -m "feat: ปุ่มคัดลอกลิงก์ติดตามในหน้าจัดการคำร้อง

เจ้าหน้าที่ต้องหยิบลิงก์ส่งให้ผู้แจ้งทางไลน์ได้เวลาผู้แจ้งทำรหัสหาย
ซึ่งเป็นทางกู้คืนทางเดียวหลังเปลี่ยนมาใช้รหัสลับ"
```

---

### Task 8: ตรวจรับทั้งระบบ

**Files:** ไม่มีการแก้ไข — เป็นขั้นตอนพิสูจน์

- [ ] **Step 1: เทสต์อัตโนมัติทั้งชุด**

```bash
npm test
```
Expected: `fail 0`, `pass 42`

- [ ] **Step 2: typecheck**

```bash
npx tsc --noEmit
```
Expected: ไม่มี output

- [ ] **Step 3: build จริง**

**ปิด dev server ก่อน** (สำคัญ — build ขณะ dev รันจะทำให้ `.next` พังและทุก route ขึ้น 404)

```bash
rm -rf .next && npx next build
```
Expected: build สำเร็จ และใน route list ต้องเห็น `/track/[token]` **ไม่ใช่** `/track/[requestNo]`

หมายเหตุ: ใช้ `npx next build` ไม่ใช่ `npm run build` เพราะ script นั้นพ่วง `prisma migrate deploy` ที่จะไปแตะ DB production

- [ ] **Step 4: ตรวจว่าไม่มีการอ้าง requestNo ใน route ค้างอยู่**

```bash
grep -rn "track/\${requestNo}\|track/\[requestNo\]\|api/track/\${requestNo}" src/ || echo "✓ ไม่มีของค้าง"
```
Expected: `✓ ไม่มีของค้าง`

- [ ] **Step 5: ทดสอบช่องโหว่ครั้งสุดท้าย**

```bash
npm run dev
```
แล้วอีกหน้าต่างหนึ่ง

```bash
for i in $(seq -w 1 30); do
  code=$(curl -s "http://localhost:3000/track/RQ-20260721-00$i" | grep -c "ไม่พบ")
  if [ "$code" -eq 0 ]; then echo "!! RQ-20260721-00$i เปิดดูข้อมูลได้ — ยังมีช่องโหว่"; fi
done
echo "ตรวจครบ 30 เลขแล้ว"
```
Expected: ไม่มีบรรทัด `!!` ใด ๆ ตามด้วย `ตรวจครบ 30 เลขแล้ว`

- [ ] **Step 6: Commit สรุป (ถ้ามีไฟล์ค้าง)**

```bash
git status --short
```
ถ้าสะอาดแล้วไม่ต้อง commit อะไร — งานเสร็จ

---

## หมายเหตุสำหรับผู้ทำงานต่อ

**สิ่งที่แผนนี้ไม่ได้ทำ และเป็นการเลื่อนโดยตั้งใจ:**

1. **Rate limit หน้าค้นหา** — การป้องกันหลักคือ entropy (32⁸ ≈ 1.1 ล้านล้าน) ถ้ามีคำร้องหมื่นใบ ต้องยิงราว 76 ล้านครั้งจึงมีโอกาส 50% ที่จะเจอสักใบ การเพิ่มตารางนับตอนนี้จะยิ่งเพิ่ม migration drift ที่ยังแก้ไม่ได้ ทำทีหลังพร้อมกันจะสะอาดกว่า

2. **กู้ migration drift 7 ตาราง** (`app_settings`, `ticket_fields`, `budget_categories`, `budget_plans`, `budget_lines`, `expenses`, `budget_projects`) — ตารางเหล่านี้อยู่ใน `schema.prisma` แต่ไม่เคยอยู่ใน migration ไหนเลย ทำให้ **สร้าง DB ใหม่จาก backup ไม่ได้** ติดที่ต้องมี Postgres เปล่าเป็น shadow DB ซึ่งเครื่องนี้ไม่มีทั้ง Docker และ Postgres

   ทางที่คุยกันไว้เรียงตามความสะดวก: ลอง **PGlite** (`@electric-sql/pglite` — Postgres คอมไพล์เป็น WASM ติดตั้งผ่าน npm ไม่ต้องลงอะไรลงเครื่อง) ก่อน · ถ้าไม่ได้ให้ขอ **Supabase project ที่สอง** ชั่วคราว (free tier ให้ 2 project) · หรือใช้ **Vercel Postgres** ที่มีในบัญชีอยู่แล้ว

   ข้อมูลที่ตรวจไว้แล้วและยังใช้ได้: `prisma migrate diff --from-url $DATABASE_URL --to-schema-datamodel prisma/schema.prisma` ให้ผลว่า **"No difference detected"** — prod ตรงกับ `schema.prisma` เป๊ะ

**สิ่งที่ต้องตั้งค่าเพิ่มบน Vercel:** `NEXT_PUBLIC_SITE_URL` (เช่น `https://xxx.vercel.app`) — ถ้าไม่ตั้ง ลิงก์ติดตามในข้อความ Discord จะเป็น path เปล่ากดไม่ได้ ตัวระบบไม่พังแต่เจ้าหน้าที่จะต้องไปคัดลอกลิงก์จากหน้าจัดการคำร้องเอา
