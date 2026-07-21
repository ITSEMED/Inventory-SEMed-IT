# P1a — ตาข่ายรับความเสี่ยงด้านปฏิบัติการ · แผนลงมือ

> **สำหรับผู้ทำงานแบบ agent:** REQUIRED SUB-SKILL: ใช้ superpowers:subagent-driven-development (แนะนำ) หรือ superpowers:executing-plans ทำทีละงาน ทุกขั้นตอนใช้ checkbox (`- [ ]`)

**Goal:** ทำให้ระบบบอกได้เองว่าพัง (backup ล้มเหลว / เว็บล่ม / DB ตาย) และทำให้ตั้งระบบใหม่ได้โดยไม่ต้องเดา env

**Architecture:** ไม่เพิ่มตาราง ไม่เพิ่ม cron (Vercel Hobby เต็ม 2 งานแล้ว) — เกาะ cron `backup` และ `notify` ที่มีอยู่ ส่งผ่าน `postDiscord()` ที่มีอยู่ ตรรกะการตัดสินว่า backup "ค้าง" แยกเป็นโมดูลบริสุทธิ์ที่เขียนเทสต์ได้ ส่วน IO อยู่ใน route

**Tech Stack:** Next.js 15 App Router · Prisma 5 · Supabase Storage · GitHub Actions · `tsx --test` (node:test)

**สเปกอ้างอิง:** `docs/superpowers/specs/2026-07-21-p1a-operational-safety-net-design.md`

## Global Constraints

- **ห้ามให้ CI เรียก `npm run build`** — ข้างในมี `prisma migrate deploy` จะยิง migration ใส่ DB production
- **ห้ามรัน `next build` ขณะ `next dev` ทำงาน** — ทำให้ `.next` เสียแล้วทุก route 404
- **ห้ามคืนข้อความ error ของ DB/Prisma ออกทาง `/api/health`** — route เปิดสาธารณะ และ error ของ Postgres มี connection string ปนมาได้
- **ห้ามให้โค้ดแจ้งเตือนทำให้ route พัง** — ทุกจุดที่เรียก `postDiscord()` ต้องห่อ try/catch ของตัวเอง
- **เกณฑ์ backup ค้าง = 24 ชั่วโมง** (backup 20:00 UTC · notify 01:00 UTC → ปกติอายุ 5 ชม. · พลาดหนึ่งรอบ 29 ชม.)
- **การเช็ค backup ต้องอยู่ก่อน early-return ของ `formatAlertsDigest() === null`** ใน notify route
- ข้อความที่ผู้ใช้เห็นเป็นภาษาไทยทั้งหมด
- ไม่แตะ `.env.local` และห้าม commit ค่าจริงใด ๆ

## หมายเหตุการรันคำสั่ง

คำสั่งทั้งหมดในแผนนี้เขียนแบบ POSIX ให้รันใน **Bash** (Git Bash) ไม่ใช่ PowerShell

คำสั่งที่ใช้ `$CRON_SECRET` ต้องโหลด env ก่อน มิฉะนั้นจะได้ 401 แล้วเข้าใจผิดว่าโค้ดพัง:
```bash
set -a; . ./.env.local; set +a
```

**`.env.local` ชี้ไปที่ฐานข้อมูล production** — คำสั่งที่ยิง `/api/cron/backup` จะสร้างไฟล์ backup จริงและคำสั่งที่ยิง `/api/cron/notify` จะส่ง Discord จริง ทำเท่าที่แผนระบุ อย่ายิงเล่น

---

### Task 1: `.env.example`

**Files:**
- Create: `.env.example`

**Interfaces:**
- Consumes: —
- Produces: — (เอกสารล้วน ไม่มีโค้ดอื่นอ้างถึง)

- [ ] **Step 1: ยืนยันรายชื่อ env จากโค้ดจริง**

Run:
```bash
grep -rhoE "process\.env\.[A-Z_0-9]+" src/ prisma/ | sort -u
```
Expected: 13 บรรทัด ตรงกับรายการใน Step 2 (ยกเว้น `NODE_ENV` ที่ไม่ต้องใส่ในไฟล์)

ถ้าได้ไม่ตรง แปลว่ามีคนเพิ่ม env ใหม่หลังเขียนแผน — เพิ่มเข้าไปใน Step 2 ด้วย

- [ ] **Step 2: เขียนไฟล์**

สร้าง `.env.example`:

```bash
# ค่าตัวอย่างสำหรับตั้งระบบใหม่ — คัดลอกเป็น .env.local แล้วใส่ค่าจริง
# ห้ามใส่ค่าจริงลงไฟล์นี้ (ไฟล์นี้ถูก commit ขึ้น git)

# ═══════════════ จำเป็น — ขาดตัวใดตัวหนึ่งระบบทำงานไม่ได้ ═══════════════

# Supabase PostgreSQL (Prisma ใช้ตอน query)
DATABASE_URL=
# Supabase Direct URL (Prisma ใช้ตอน migrate — ไม่ผ่าน pooler)
DIRECT_URL=

# Supabase project
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
# ใช้ฝั่ง server เท่านั้น ข้าม RLS ได้ — ห้ามหลุดออกฝั่ง client
SUPABASE_SERVICE_ROLE_KEY=

# กุญแจ AES-256 เข้ารหัสข้อมูลอ่อนไหว (product key, รหัส AnyDesk ฯลฯ)
# ⚠️ เปลี่ยนค่านี้ = ข้อมูลที่เข้ารหัสไว้เดิมอ่านไม่ออกถาวร กู้ไม่ได้
ENCRYPTION_KEY=

# Bearer token ที่ Vercel Cron ส่งมา
# ⚠️ ไม่ตั้ง = cron ทุกตัวถูกปฏิเสธ 401 แบบ fail-closed
#    แปลว่า backup รายวันจะไม่เกิดขึ้นเลย โดยไม่มีข้อความเตือนใด ๆ
CRON_SECRET=

# ═══════════════ ไม่ใส่ก็ได้ — ระบบยังทำงาน แต่ฟีเจอร์นั้นเงียบ ═══════════════

# Discord webhook สำหรับแจ้งเตือน
# ไม่ตั้ง = ไม่มีการแจ้งเตือนใด ๆ เลย รวมทั้งตอน backup ล้มเหลว
DISCORD_WEBHOOK_URL=

# URL ของเว็บ เช่น https://xxx.vercel.app
# ไม่ตั้ง = ลิงก์ในข้อความ Discord กดไม่ได้ (กลายเป็น path เปล่า)
NEXT_PUBLIC_SITE_URL=

# ผู้ช่วย AI — ไม่ตั้ง = ปิดฟีเจอร์ผู้ช่วย
GEMINI_API_KEY=

# เว็บ "ตรวจระบบ IT ประจำวัน" ที่ลิงก์จากหน้าแรก
# ไม่ตั้ง = ใช้ค่า default https://semed-it-daily-check.vercel.app/
NEXT_PUBLIC_INSPECTION_URL=

# แผนที่ในหน้าเครือข่าย — ไม่ตั้ง = แผนที่ไม่แสดง
NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=
```

- [ ] **Step 3: ยืนยันว่าไม่มีค่าจริงหลุด และ `.env.local` ไม่ถูก track**

Run:
```bash
grep -nE "=.+" .env.example ; git ls-files --error-unmatch .env.local 2>&1 | tail -1
```
Expected:
- คำสั่งแรก **ไม่คืนบรรทัดใดเลย** (ทุกตัวแปรมีค่าว่าง)
- คำสั่งที่สองขึ้น `did not match any file(s) known to git` (แปลว่า `.env.local` ไม่ได้ถูก track)

- [ ] **Step 4: Commit**

```bash
git add .env.example
git commit -m "docs: เพิ่ม .env.example พร้อมคำอธิบายว่าขาดตัวไหนแล้วอะไรพัง"
```

---

### Task 2: `/api/health`

**Files:**
- Create: `src/app/api/health/route.ts`

**Interfaces:**
- Consumes: `prisma` จาก `@/lib/prisma`
- Produces: HTTP endpoint `GET /api/health` → `200 {"status":"ok","db":"ok"}` หรือ `503 {"status":"fail","db":"fail"}`

- [ ] **Step 1: เขียน route**

สร้าง `src/app/api/health/route.ts`:

```ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
// ⚠️ ห้ามลบบรรทัดนี้ — ถ้า response ถูก cache ไว้ มันจะตอบ ok ตลอดกาลแม้ DB ตายไปแล้ว
// ซึ่งแย่กว่าไม่มี health check เพราะให้ความมั่นใจปลอมกับตัวเฝ้าระวังภายนอก
export const dynamic = "force-dynamic";

/**
 * ตัวเช็คสุขภาพระบบสำหรับตัวเฝ้าระวังภายนอก (UptimeRobot ฯลฯ) — เปิดสาธารณะ
 *
 * ตรวจแค่ว่า DB ตอบไหม ไม่ตรวจ Supabase Storage เพราะ Storage ล่มไม่ได้แปลว่า
 * เว็บใช้งานไม่ได้ เอามารวมจะได้สัญญาณเตือนปลอม
 *
 * ⚠️ ห้ามใส่รายละเอียดลงใน response — ไม่มีตัวเลข ไม่มีชื่อตาราง ไม่มีชื่อ env
 * ข้อความ error ของ Postgres/Prisma มี connection string ปนมาได้ และ route นี้ใครก็เรียกได้
 * รายละเอียดจริงส่งเข้า console ให้ไปอ่านใน Vercel log แทน
 */
export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ status: "ok", db: "ok" });
  } catch (e) {
    console.error("health check: DB ต่อไม่ได้ —", e instanceof Error ? e.message : e);
    return NextResponse.json({ status: "fail", db: "fail" }, { status: 503 });
  }
}
```

- [ ] **Step 2: ตรวจ type**

Run: `npx tsc --noEmit`
Expected: ไม่มี error

- [ ] **Step 3: ทดสอบกรณีปกติ**

เปิด dev server (`npm run dev`) แล้ว:
```bash
curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/api/health ; echo ; curl -s http://localhost:3000/api/health
```
Expected: `200` แล้วบรรทัดถัดมา `{"status":"ok","db":"ok"}` — **ต้องไม่มี field อื่นเลย**

- [ ] **Step 4: ทดสอบกรณี DB ล่ม และตรวจว่าไม่มีข้อมูลรั่ว**

ปิด dev server แล้วรันใหม่โดยชี้ DB ไปพอร์ตที่ไม่มีอะไรฟัง:
```bash
DATABASE_URL="postgresql://u:p@127.0.0.1:59999/nope" DIRECT_URL="postgresql://u:p@127.0.0.1:59999/nope" npm run dev
```
แล้วอีกหน้าต่างหนึ่ง:
```bash
curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/api/health ; echo ; curl -s http://localhost:3000/api/health
```
Expected:
- `503`
- body เป็น `{"status":"fail","db":"fail"}` เป๊ะ
- **body ต้องไม่มีคำว่า `postgresql`, `127.0.0.1`, `password`, `Prisma` หรือชื่อ env ใด ๆ** — ถ้าเห็นแม้แต่คำเดียว ถือว่างานนี้ไม่ผ่าน

ปิด dev server แล้วเปิดใหม่ด้วย env ปกติ

- [ ] **Step 5: Commit**

```bash
git add src/app/api/health/route.ts
git commit -m "feat: เพิ่ม /api/health สำหรับตัวเฝ้าระวังภายนอก"
```

---

### Task 3: ตรรกะตัดสินว่า backup ค้าง (โมดูลบริสุทธิ์ + เทสต์)

แยกจาก IO เพราะเป็นตรรกะที่พลาดง่าย (เกณฑ์เวลา, bucket ว่าง, Storage ล่ม) และต้องพิสูจน์ด้วยเทสต์ ไม่ใช่ด้วยการรอให้ backup พังจริง

**Files:**
- Create: `src/lib/backup-freshness.ts`
- Test: `src/lib/backup-freshness.test.ts`

**Interfaces:**
- Consumes: —
- Produces:
  ```ts
  export const BACKUP_STALE_HOURS = 24;
  export type BackupFreshness =
    | { state: "ok"; ageHours: number }
    | { state: "stale"; ageHours: number }
    | { state: "empty" }
    | { state: "unknown" };
  export function evaluateBackupFreshness(
    latestCreatedAt: string | null | undefined,
    now: Date,
    thresholdHours?: number,
  ): BackupFreshness;
  export function backupAlertMessage(f: BackupFreshness): string | null;
  ```
  Task 5 ใช้ทั้งสองฟังก์ชันนี้

- [ ] **Step 1: เขียนเทสต์ที่ยังไม่ผ่าน**

สร้าง `src/lib/backup-freshness.test.ts`:

```ts
import test from "node:test";
import assert from "node:assert/strict";
import { evaluateBackupFreshness, backupAlertMessage, BACKUP_STALE_HOURS } from "./backup-freshness";

const NOW = new Date("2026-07-21T01:00:00Z"); // เวลาที่ cron notify ทำงาน
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3600_000).toISOString();

test("เกณฑ์ต้องเป็น 24 ชม. — 36 จับการพลาดหนึ่งรอบ (29 ชม.) ไม่ได้", () => {
  assert.equal(BACKUP_STALE_HOURS, 24);
});

test("วันปกติ: backup เมื่อ 5 ชม.ที่แล้ว = ok", () => {
  const r = evaluateBackupFreshness(hoursAgo(5), NOW);
  assert.equal(r.state, "ok");
});

test("พลาดไปหนึ่งรอบ: 29 ชม. = stale", () => {
  const r = evaluateBackupFreshness(hoursAgo(29), NOW);
  assert.equal(r.state, "stale");
  assert.equal(Math.round((r as { ageHours: number }).ageHours), 29);
});

test("ตรงเกณฑ์พอดี 24 ชม. ยังไม่ถือว่าค้าง (กันเตือนปลอมตอนเวลาเลื่อนเล็กน้อย)", () => {
  assert.equal(evaluateBackupFreshness(hoursAgo(24), NOW).state, "ok");
});

test("เกิน 24 ชม.มานิดเดียวก็ถือว่าค้าง", () => {
  assert.equal(evaluateBackupFreshness(hoursAgo(24.5), NOW).state, "stale");
});

test("ยังไม่เคยมี backup = empty ไม่ใช่ stale", () => {
  assert.equal(evaluateBackupFreshness(null, NOW).state, "empty");
});

test("อ่านรายการไม่ได้ (Storage ล่ม) = unknown ต้องไม่ปนกับ empty", () => {
  assert.equal(evaluateBackupFreshness(undefined, NOW).state, "unknown");
});

test("วันที่เพี้ยนอ่านไม่ออก = unknown ไม่ใช่ ok", () => {
  assert.equal(evaluateBackupFreshness("ไม่ใช่วันที่", NOW).state, "unknown");
});

test("ok ไม่ต้องส่งข้อความ", () => {
  assert.equal(backupAlertMessage({ state: "ok", ageHours: 5 }), null);
});

test("แต่ละสถานะที่ผิดปกติต้องได้ข้อความคนละแบบ", () => {
  const stale = backupAlertMessage({ state: "stale", ageHours: 29 });
  const empty = backupAlertMessage({ state: "empty" });
  const unknown = backupAlertMessage({ state: "unknown" });
  assert.ok(stale && empty && unknown);
  assert.equal(new Set([stale, empty, unknown]).size, 3);
});

test("ข้อความ stale ต้องบอกจำนวนชั่วโมงให้คนอ่านรู้ว่าค้างมานานแค่ไหน", () => {
  assert.match(backupAlertMessage({ state: "stale", ageHours: 29 }) ?? "", /29/);
});
```

- [ ] **Step 2: รันเทสต์ให้เห็นว่าไม่ผ่าน**

Run: `npx tsx --test src/lib/backup-freshness.test.ts`
Expected: FAIL — หาโมดูล `./backup-freshness` ไม่เจอ

- [ ] **Step 3: เขียนโมดูล**

สร้าง `src/lib/backup-freshness.ts`:

```ts
/**
 * ตัดสินว่า backup รายวัน "ค้าง" หรือยัง — ตรรกะล้วน ไม่แตะ IO เพื่อให้เขียนเทสต์ได้
 *
 * ทำไมเกณฑ์เป็น 24 ชม.: cron backup รัน 20:00 UTC · cron notify รัน 01:00 UTC (5 ชม.ถัดมา)
 *   วันปกติ         → ไฟล์ล่าสุดอายุ 5 ชม.
 *   พลาดไปหนึ่งรอบ  → อายุ 29 ชม.
 * เกณฑ์จึงต้องอยู่ระหว่าง 5 กับ 29 — 24 จับการพลาดรอบเดียวได้พอดี
 * (36 จับไม่ได้เพราะ 29 < 36)
 */
export const BACKUP_STALE_HOURS = 24;

export type BackupFreshness =
  | { state: "ok"; ageHours: number }
  | { state: "stale"; ageHours: number }
  /** bucket ว่าง — ยังไม่เคย backup สำเร็จสักครั้ง */
  | { state: "empty" }
  /** อ่านรายการไม่ได้ หรือวันที่เพี้ยน — ต่างจาก empty เพราะแปลว่าเรา "ไม่รู้" ไม่ใช่ "รู้ว่าไม่มี" */
  | { state: "unknown" };

/**
 * @param latestCreatedAt ISO string ของไฟล์ backup ล่าสุด
 *        `null` = bucket ว่างจริง · `undefined` = อ่านรายการไม่สำเร็จ
 */
export function evaluateBackupFreshness(
  latestCreatedAt: string | null | undefined,
  now: Date,
  thresholdHours: number = BACKUP_STALE_HOURS,
): BackupFreshness {
  if (latestCreatedAt === undefined) return { state: "unknown" };
  if (latestCreatedAt === null) return { state: "empty" };

  const t = new Date(latestCreatedAt).getTime();
  if (Number.isNaN(t)) return { state: "unknown" };

  const ageHours = (now.getTime() - t) / 3600_000;
  return ageHours > thresholdHours ? { state: "stale", ageHours } : { state: "ok", ageHours };
}

/** ข้อความแจ้งเตือน — คืน null เมื่อปกติ (ไม่ต้องส่งอะไร) */
export function backupAlertMessage(f: BackupFreshness): string | null {
  switch (f.state) {
    case "ok":
      return null;
    case "stale":
      return `⚠️ **backup ไม่ได้ทำงานมา ${Math.round(f.ageHours)} ชั่วโมง**\n`
        + `ปกติควรมีไฟล์ใหม่ทุกวัน — ตรวจ Vercel Cron log และค่า \`CRON_SECRET\``;
    case "empty":
      return `⚠️ **ยังไม่เคยมีไฟล์ backup สักไฟล์**\n`
        + `ตรวจว่าสร้าง bucket แล้วหรือยัง (\`npm run db:backup-bucket\`) และตั้ง \`CRON_SECRET\` แล้วหรือยัง`;
    case "unknown":
      return `⚠️ **ตรวจสถานะ backup ไม่ได้**\n`
        + `อ่านรายการไฟล์จาก Supabase Storage ไม่สำเร็จ — ยังไม่รู้ว่ามี backup ล่าสุดเมื่อไร`;
  }
}
```

- [ ] **Step 4: รันเทสต์ให้ผ่าน**

Run: `npx tsx --test src/lib/backup-freshness.test.ts`
Expected: PASS ทั้ง 11 เทสต์

- [ ] **Step 5: รันเทสต์ทั้งชุด**

Run: `npm test`
Expected: `tests 53` `pass 53` `fail 0` (42 เดิม + 11 ใหม่)

- [ ] **Step 6: Commit**

```bash
git add src/lib/backup-freshness.ts src/lib/backup-freshness.test.ts
git commit -m "feat: ตรรกะตัดสินว่า backup ค้าง แยก empty/unknown ออกจากกัน"
```

---

### Task 4: backup ล้มเหลวแล้วแจ้ง Discord

**Files:**
- Modify: `src/app/api/cron/backup/route.ts`

**Interfaces:**
- Consumes: `postDiscord` จาก `@/lib/notify`
- Produces: — (พฤติกรรม HTTP เดิมไม่เปลี่ยน ยังคืน 500 เมื่อพัง)

- [ ] **Step 1: แก้ catch block**

ใน `src/app/api/cron/backup/route.ts` เพิ่ม import:

```ts
import { postDiscord } from "@/lib/notify";
```

แล้วแทน `catch` เดิมทั้งบล็อกด้วย:

```ts
  } catch (e) {
    const msg = e instanceof Error ? e.message : "backup failed";
    // แจ้งเข้า Discord — ห่อ try/catch ของตัวเองเสมอ
    // ถ้าตัวแจ้งเตือนพังแล้วทำให้ route พังตาม เท่ากับเราเพิ่มจุดพังใหม่
    // เข้าไปในตัวที่มีหน้าที่รายงานความพัง
    try {
      await postDiscord({
        content: `🔴 **backup รายวันล้มเหลว**\n\`\`\`${msg.slice(0, 500)}\`\`\``,
      });
    } catch (notifyErr) {
      console.error("แจ้งเตือน backup ล้มเหลวไม่สำเร็จ:", notifyErr);
    }
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
```

- [ ] **Step 2: ตรวจ type**

Run: `npx tsc --noEmit`
Expected: ไม่มี error

- [ ] **Step 3: พิสูจน์ว่าแจ้งจริง**

แก้ชั่วคราวให้บรรทัดแรกใน `try` เป็น `throw new Error("ทดสอบ backup ล้มเหลว");` แล้ว:
```bash
curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/backup
```
Expected: `500` และมีข้อความ `🔴 backup รายวันล้มเหลว` เข้า Discord

- [ ] **Step 4: พิสูจน์ว่าตัวแจ้งเตือนไม่เพิ่มจุดพัง**

คงบรรทัด `throw` ไว้ แล้วรัน dev server ใหม่โดยไม่มี webhook:
```bash
DISCORD_WEBHOOK_URL= npm run dev
```
แล้วยิงซ้ำเหมือน Step 3
Expected: ยังได้ `500` และ body เป็น JSON ปกติ — **ต้องไม่ใช่ 500 จาก unhandled exception และเซิร์ฟเวอร์ต้องไม่ตาย**

ลบบรรทัด `throw` ทิ้ง แล้วยิงอีกครั้งด้วย env ปกติ → ต้องได้ `200` และมีไฟล์ backup ใหม่จริง

- [ ] **Step 5: Commit**

```bash
git add src/app/api/cron/backup/route.ts
git commit -m "feat: แจ้ง Discord เมื่อ backup รายวันล้มเหลว"
```

---

### Task 5: backup ค้างแล้วแจ้ง Discord

**Files:**
- Modify: `src/lib/backup.ts` (เพิ่มฟังก์ชันใหม่ ไม่แก้ของเดิม)
- Modify: `src/app/api/cron/notify/route.ts`

**Interfaces:**
- Consumes: `evaluateBackupFreshness`, `backupAlertMessage` จาก Task 3 · `postDiscord` จาก `@/lib/notify`
- Produces:
  ```ts
  // src/lib/backup.ts
  export async function latestBackupCreatedAt(): Promise<string | null | undefined>;
  ```

- [ ] **Step 1: เพิ่มฟังก์ชันที่แยก "ว่าง" ออกจาก "อ่านไม่ได้" ใน `src/lib/backup.ts`**

`listBackups()` เดิมคืน `[]` ทั้งตอน bucket ว่างและตอน Storage ล่ม — แยกไม่ออก
ถ้าใช้ตัวเดิมตรง ๆ ระบบจะแจ้งว่า "ยังไม่เคยมี backup" ทั้งที่จริงคือ Storage พัง ซึ่งทำให้คนไล่ผิดทาง

เพิ่มต่อท้าย `listBackups()` (ไม่แก้ของเดิม เพราะหน้า `/settings/backup` ใช้อยู่):

```ts
/**
 * เวลาสร้างของไฟล์ backup ล่าสุด
 *   string    = มีไฟล์
 *   null      = bucket ว่างจริง
 *   undefined = อ่านรายการไม่สำเร็จ (Storage ล่ม / สิทธิ์ไม่พอ)
 *
 * แยก null กับ undefined เพราะ listBackups() คืน [] ทั้งสองกรณี ทำให้แจ้งเตือนผิดทาง:
 * "ยังไม่เคยมี backup" กับ "ตรวจไม่ได้" ต้องให้คนไปดูคนละที่กัน
 */
export async function latestBackupCreatedAt(): Promise<string | null | undefined> {
  const admin = createAdminClient();
  const { data, error } = await admin.storage.from(BACKUP_BUCKET).list("", {
    limit: 1,
    sortBy: { column: "created_at", order: "desc" },
  });
  if (error || !data) return undefined;
  const newest = data.find((f) => f.name.endsWith(".json"));
  if (!newest) return null;
  return newest.created_at ?? undefined;
}
```

- [ ] **Step 2: แก้ notify route**

แทน `src/app/api/cron/notify/route.ts` ทั้งไฟล์ด้วย:

```ts
import { NextRequest, NextResponse } from "next/server";
import { getAlerts } from "@/lib/alerts";
import { postDiscord, formatAlertsDigest } from "@/lib/notify";
import { latestBackupCreatedAt } from "@/lib/backup";
import { evaluateBackupFreshness, backupAlertMessage } from "@/lib/backup-freshness";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * ตรวจว่า backup ยังทำงานอยู่ไหม แล้วแจ้งถ้าไม่
 *
 * ⚠️ ต้องเรียก "ก่อน" early-return ของ digest เสมอ
 * วันที่ไม่มี alert เลย route จะ return ทิ้งตั้งแต่ต้น ถ้าเอาการเช็คนี้ไปวางทีหลัง
 * มันจะถูกข้ามเฉพาะวันที่ทุกอย่างสงบ — ซึ่งคือวันที่เราต้องการมันที่สุด
 * เพราะความเงียบจะแยกไม่ออกระหว่าง "ไม่มีอะไรต้องเตือน" กับ "ระบบตายไปแล้ว"
 */
async function checkBackupHealth(): Promise<string | null> {
  try {
    const latest = await latestBackupCreatedAt();
    const msg = backupAlertMessage(evaluateBackupFreshness(latest, new Date()));
    if (!msg) return null;
    await postDiscord({ content: msg });
    return msg;
  } catch (e) {
    // ห้ามให้การเช็ค backup ทำให้ digest ปกติพังตาม
    console.error("ตรวจสถานะ backup ไม่สำเร็จ:", e);
    return null;
  }
}

/**
 * Triggered by Vercel Cron (see vercel.json) — ส่งสรุป alert เข้า Discord รายวัน.
 * Fail-closed ด้วย CRON_SECRET (Vercel Cron ส่ง Bearer ให้อัตโนมัติเมื่อตั้ง env นี้).
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  // ต้องอยู่ก่อน early-return ด้านล่าง — ดูคำอธิบายที่ checkBackupHealth
  const backupAlert = await checkBackupHealth();

  try {
    const alerts = await getAlerts();
    const payload = formatAlertsDigest(alerts);
    if (!payload) {
      return NextResponse.json({ success: true, sent: false, reason: "no alerts", backupAlert });
    }
    const r = await postDiscord(payload);
    if (!r.ok) return NextResponse.json({ success: false, error: r.error, backupAlert }, { status: 500 });
    return NextResponse.json({ success: true, sent: true, urgent: alerts.urgentCount, backupAlert });
  } catch (e) {
    return NextResponse.json(
      { success: false, error: e instanceof Error ? e.message : "notify failed", backupAlert },
      { status: 500 }
    );
  }
}
```

- [ ] **Step 3: ตรวจ type**

Run: `npx tsc --noEmit`
Expected: ไม่มี error

- [ ] **Step 4: พิสูจน์กรณีปกติ — ต้องไม่แจ้ง**

มีไฟล์ backup สดอยู่แล้ว (จาก Task 4 Step 4) ยิง:
```bash
curl -s -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/notify
```
Expected: JSON มี `"backupAlert":null` และ **ไม่มีข้อความเรื่อง backup เข้า Discord**

นี่คือข้อที่กันการเตือนปลอมทุกวัน ซึ่งจะทำให้คนเลิกอ่านการแจ้งเตือน

- [ ] **Step 5: พิสูจน์กับดัก early-return — ข้อที่สำคัญที่สุดของงานนี้**

แก้ `checkBackupHealth` ชั่วคราวให้บังคับค่าค้าง:
```ts
const latest = new Date(Date.now() - 29 * 3600_000).toISOString(); // ชั่วคราว
```
แล้วแก้ `formatAlertsDigest` ให้คืน `null` ชั่วคราว (จำลองวันที่ไม่มี alert เลย) โดยใส่ `return null;` บรรทัดแรกของฟังก์ชันใน `src/lib/notify.ts`

ยิง endpoint แล้วดู
Expected:
- response มี `"reason":"no alerts"` **และ** `"backupAlert"` ไม่ใช่ `null`
- **มีข้อความ `backup ไม่ได้ทำงานมา 29 ชั่วโมง` เข้า Discord**

ถ้าไม่มีข้อความเข้า Discord แปลว่าโค้ดไปอยู่หลัง early-return — **งานนี้ไม่ผ่าน**

คืนค่าทั้งสองที่ให้เหมือนเดิม

- [ ] **Step 6: รันเทสต์ทั้งชุดและ commit**

Run: `npm test`
Expected: `pass 53` `fail 0`

```bash
git add src/lib/backup.ts src/app/api/cron/notify/route.ts
git commit -m "feat: แจ้ง Discord เมื่อ backup ค้างเกิน 24 ชม. ตรวจก่อน early-return"
```

---

### Task 6: CI

**Files:**
- Create: `.github/workflows/ci.yml`
- Modify: `package.json` (บรรทัด `"test"`)

**Interfaces:**
- Consumes: `npm test` และ `npx tsc --noEmit`
- Produces: — (ไม่มีโค้ดอื่นอ้างถึง)

- [ ] **Step 1: ทำให้ glob เทสต์ได้ผลเหมือนกันทุก shell**

ปัญหา: `src/**/*.test.ts` ไม่ได้ถูก quote ผลจึงขึ้นกับว่า shell ขยาย `**` เองหรือส่งดิบให้ `tsx`
`sh` ขยายได้แค่ 4 ไฟล์ (36 เทสต์) — ขาด `src/components/network/campus-3d/building-presets.test.ts` ที่ลึก 4 ชั้น

ใน `package.json` แก้:
```json
"test": "tsx --test src/**/*.test.ts",
```
เป็น:
```json
"test": "tsx --test \"src/**/*.test.ts\"",
```

- [ ] **Step 2: ยืนยันว่ายังเก็บครบ**

Run: `npm test`
Expected: `tests 53` `pass 53` และผลต้องมีชื่อเทสต์จาก `building-presets.test.ts` เช่น `tower ฐานแคบกว่ากรอบ`

ตรวจให้ชัดด้วย:
```bash
npm test 2>&1 | grep -c "tower ฐานแคบ"
```
Expected: `1`

- [ ] **Step 3: เขียน workflow**

สร้าง `.github/workflows/ci.yml`:

```yaml
name: CI

on:
  push:
  pull_request:

jobs:
  check:
    runs-on: ubuntu-latest
    env:
      # ค่าปลอมชี้ localhost — ไม่เคยถูกต่อจริง
      # จำเป็นเพราะ prisma ล้มทันทีถ้าไม่มีตัวแปรนี้ (prisma validate → Validation Error Count: 1)
      # prisma generate กับ tsc ไม่แตะฐานข้อมูล จึงไม่ต้องใช้ค่าจริง
      DATABASE_URL: postgresql://ci:ci@127.0.0.1:5432/ci
      DIRECT_URL: postgresql://ci:ci@127.0.0.1:5432/ci
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm

      # postinstall เรียก prisma generate ให้เอง — tsc ต้องใช้ type จาก Prisma Client
      - run: npm ci

      - run: npx tsc --noEmit

      # เทสต์ทั้งชุดรันได้โดยไม่ต้องมี env ใด ๆ (พิสูจน์แล้ว 42/42 ตอนถอด env ออกหมด)
      # จึงไม่ต้องตั้ง secret จริงใน GitHub เลยสักตัว
      - run: npm test

      # ⚠️ ห้ามเพิ่ม `npm run build` ที่นี่
      # ข้างในมี `prisma migrate deploy` → จะยิง migration ใส่ DB production
      # Vercel build ให้อยู่แล้วและ type-check ให้ด้วย ไม่ต้องทำซ้ำ
```

- [ ] **Step 4: Commit และ push**

```bash
git add .github/workflows/ci.yml package.json
git commit -m "ci: รัน tsc และเทสต์บนทุก push (ไม่แตะ DB production)"
git push
```

- [ ] **Step 5: อ่านตัวเลขเทสต์จาก log ของ CI — ห้ามดูแค่ไฟเขียว**

```bash
gh run list --limit 1
gh run view --log | grep -E "tests [0-9]+|pass [0-9]+|fail [0-9]+"
```
Expected: `tests 53` และ `pass 53`

**ถ้าเห็น `tests 47`** (53 − 6) แปลว่า shell ของ Ubuntu ยังขยาย glob เอง แม้ใส่ quote แล้ว — ต้องเปลี่ยนไปใช้การระบุไฟล์ตรง ๆ หรือ `--test-reporter` ที่ค้นไฟล์เอง **ห้ามปล่อยผ่านเพราะไฟเขียว** เนื่องจากชุดที่ไม่ครบก็เขียวได้เหมือนกัน

- [ ] **Step 6: พิสูจน์ว่า CI จับของพังได้จริง**

สร้าง branch ทดสอบ:
```bash
git checkout -b ci-smoke-test
```
แก้ `src/lib/backup-freshness.ts` ให้ `BACKUP_STALE_HOURS = 36;`
```bash
git commit -am "test: จงใจทำให้เทสต์พัง" && git push -u origin ci-smoke-test
```
Expected: CI **ขึ้นแดง** ที่ขั้น `npm test`

จากนั้นทำ type พังในไฟล์เดียวกัน (เช่น `export const BACKUP_STALE_HOURS: string = 24;`) commit push
Expected: CI **ขึ้นแดง** ที่ขั้น `npx tsc --noEmit`

- [ ] **Step 7: ยืนยันว่า CI ไม่แตะ DB production แล้วเก็บกวาด**

```bash
gh run view --log | grep -ci "migrate deploy"
```
Expected: `0` — ถ้าไม่ใช่ 0 ให้หยุดทันทีและเอา step ที่เรียก build ออก

```bash
git checkout main
git branch -D ci-smoke-test
git push origin --delete ci-smoke-test
```

---

## ตรวจงานรวมท้ายสุด

- [ ] `npx tsc --noEmit` สะอาด
- [ ] `npm test` → `pass 53` `fail 0`
- [ ] ปิด dev server ก่อน แล้ว `npx next build` ผ่าน (**ห้าม build ขณะ dev รัน**)
- [ ] `git status` สะอาด และ `.env.local` ไม่อยู่ในนั้น
- [ ] เปิด `<เว็บ>/api/health` บน production จริง → ได้ `200 {"status":"ok","db":"ok"}`

## งานที่ผู้ใช้ต้องทำเอง (ไม่ใช่โค้ด)

1. สมัคร UptimeRobot (ฟรี) ตั้ง monitor แบบ HTTP(s) ชี้ไป `<เว็บ>/api/health` เตือนเมื่อไม่ใช่ 200
2. ตั้ง `NEXT_PUBLIC_SITE_URL` บน Vercel — ค้างมาจากรอบก่อน ทำให้ลิงก์ใน Discord กดไม่ได้
