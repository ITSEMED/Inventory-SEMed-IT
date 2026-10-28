# Signage ชุด C — รายงานการออกอากาศ Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ทีวีนับยอดการเล่นจริงรายชั่วโมงแล้วส่งเป็นชุด และหน้า `/signage/report` แสดงรายงานต่อสื่อและต่อจอ พร้อมส่งออก Excel/PDF และใบยืนยันการออกอากาศ

**Architecture:**
- ตรรกะทั้งหมดเป็นไฟล์ pure ที่เทสต์ได้: นับยอดฝั่งทีวี (`play-tally`), ตรวจชุดที่ส่งมา (`play-batch`) และคำนวณรายงาน (`play-report`)
- หน้าเล่น `/tv` เรียกใช้ตัวนับ และส่งชุดไป `POST /api/signage/plays` ซึ่ง upsert แบบบวกเพิ่มลง `signage_play_stats` โดยกันส่งซ้ำด้วย `signage_play_batches`
- หน้า `/signage/report` โหลดผ่าน loader ฝั่ง server แล้วส่งข้อมูลดิบให้ component ฝั่ง client คำนวณด้วย `play-report`

**Tech Stack:** Next.js 16 App Router, Prisma (เขียน migration SQL เอง + `migrate deploy`), node:test ผ่าน `npm test`, ตัวช่วยส่งออก `src/lib/export/*`

**Spec:** `docs/superpowers/specs/2026-10-28-signage-play-report-design.md` · mockup: `docs/mockups/signage-report.src.html`

## Global Constraints

- เวลาไทย (UTC+7 ไม่มี DST) คิดด้วย offset คงที่ ห้ามพึ่ง `process.env.TZ` · เทสต์ทุกตัวต้องผ่านทั้ง `npm test` และ `TZ=UTC npm test`
- ไฟล์ `.pure.ts` ห้าม import server-only/prisma/next
- ค่าที่ส่งจาก server ลง client เป็น JSON ล้วน (ไม่มี `Date`)
- ฐานข้อมูลมีชุดเดียวคือ production: เขียน `migration.sql` เองแล้ว `npx prisma migrate deploy` (ผู้ใช้อนุมัติแนวทางแล้ว แต่ต้องบอกก่อนรัน) · ห้าม `migrate dev` และห้าม `prisma format` ทั้งไฟล์
- ตารางใหม่ต้องเข้า `src/lib/backup-tables.ts` หรือ `BACKUP_EXCLUDED` พร้อมเหตุผล
- หน้า UI ใช้ธีม nx: ปุ่ม ≥44px · ตัวอักษร ≥13px (mockup วัด 13) · ปุ่มทึบได้หน้าละปุ่มเดียว ("พิมพ์ PDF") · grid ใช้ `minmax(0, …)` · ชิปสรุปกดกรองได้
- commit ด้วย `git add -- <ไฟล์>` + `git commit --only -- <ไฟล์>` · ดู `git log origin/main..HEAD` เป็นขั้นแยกก่อน push · push ด้วย `git push origin <sha>:main`
- **ก่อน push ทุกครั้ง: `npx tsc --noEmit` + `npm test` + `TZ=UTC npm test` + `npx next build` ต้องผ่านทั้งหมด** (ชุด B เคย deploy ล้มเพราะ build transform ที่ tsc/test จับไม่ได้)
- route API ของทีวีต้องไม่ revalidate แคช และไม่เขียน audit (เหมือน beat)

## Review Focus

1. ทีวีอยู่ในโหมด standby หรือแท็บถูกพักนานแล้วตื่น: เวลาที่หลับต้องไม่ถูกนับเป็นวินาทีออนไลน์ (เทสต์เพดาน 90 วิ ใน Task 1)
2. ส่งชุดสำเร็จแต่ response หาย แล้วส่งชุดเดิมซ้ำ: ยอดต้องไม่เพิ่มซ้ำ (เทสต์ฝั่ง client ใน Task 1 และตรวจกับฐานข้อมูลจริงใน Task 9)
3. นาฬิกาทีวีเพี้ยนหรือทีวีออฟไลน์หลายวันแล้วส่งยอดเก่า: วันนอกช่วง 35 วันหรืออนาคตต้องถูกปฏิเสธทั้งชุด และหน้าเล่นต้องทิ้งชุดนั้น ไม่วนส่งซ้ำ (Task 2 + Task 5)
4. ชั่วโมงปัจจุบันที่ยอดยังมาไม่ถึง ห้ามแสดงเป็น "ไม่ส่งสัญญาณ" (Task 6)
5. สื่อที่ถูกลบถาวรแล้วแต่ยังมียอดในช่วง ต้องยังแสดงในรายงาน (ชื่อ "สื่อที่ลบแล้ว #id") ไม่ทำหน้าพัง (Task 6/7)

---

### Task 1: ตัวนับยอดฝั่งทีวี (pure)

**Files:**
- Create: `src/lib/signage/play-tally.pure.ts`
- Test: `src/lib/signage/play-tally.pure.test.ts`

**Interfaces:**
- Produces:
  - `type PlayKind = "media" | "bcast" | "guest" | "idle"`
  - `type Tally = Record<string, { plays: number; sec: number }>` (คีย์ `"YYYY-MM-DD|H|kind|ref"`)
  - `type PlayRow = { day: string; hour: number; kind: PlayKind; ref: number; plays: number; sec: number }`
  - `thHourParts(ms: number): { day: string; hour: number }`
  - `addSpan(t: Tally, kind: PlayKind, ref: number, fromMs: number, toMs: number): Tally`: แบ่งวินาที (ปัดลงเป็นจำนวนเต็มต่อชั่วโมง ส่วนที่เหลือของมิลลิวินาทีไม่ทิ้ง ให้คืนเศษผ่านการคิดจากเวลาสะสม) ข้ามชั่วโมงและข้ามเที่ยงคืน
  - `addPlay(t: Tally, kind: PlayKind, ref: number, atMs: number): Tally`
  - `capSpan(lastMs: number, nowMs: number, maxGapMs = 90_000, fallbackMs = 30_000): number` คืนเวลาปลายที่ใช้นับ
  - `trimTally(t: Tally, maxKeys = 2000): Tally`: ทิ้งวันที่เก่าที่สุดก่อน
  - `tallyRows(t: Tally): PlayRow[]` (ข้ามแถวที่ `sec === 0 && plays === 0`)
  - `mergeTally(a: Tally, b: Tally): Tally`

เศษวินาที: ให้ `addSpan` เก็บเป็นวินาทีทศนิยม แล้ว `tallyRows` ปัด `Math.round` ตอนส่ง

- [ ] **Step 1: เขียนเทสต์ที่ล้มก่อน** ชื่อและสิ่งที่ตรวจ:
  - `thHourParts: 2026-10-27T17:30Z = วันที่ 2026-10-28 ชั่วโมง 0 (ไทย)`
  - `addSpan แบ่งข้ามชั่วโมง`: 09:59:30–10:00:45 ไทย → ชั่วโมง 9 = 30 วิ, ชั่วโมง 10 = 45 วิ
  - `addSpan ข้ามเที่ยงคืนไทย` → 2 วัน
  - `addPlay นับครั้งในชั่วโมงที่จบ`
  - `capSpan`: ห่าง 40 วิ → ปลาย = now · ห่าง 10 นาที → ปลาย = last + 30 วิ
  - `trimTally` ทิ้งวันเก่าก่อนเมื่อเกิน maxKeys
  - `tallyRows` ปัดวินาทีและข้ามแถวศูนย์
  - `mergeTally` บวกคีย์ซ้ำ
- [ ] **Step 2: รัน** `node --conditions=react-server --import tsx --test src/lib/signage/play-tally.pure.test.ts` (รูปแบบเดียวกับ `scripts/run-tests.mjs` — คำสั่งรายไฟล์ของทุก Task ใช้รูปแบบนี้) → ต้องล้ม (ยังไม่มีโมดูล)
- [ ] **Step 3: เขียนโค้ด** ตาม Interfaces
- [ ] **Step 4: รันซ้ำ** → ผ่าน · `TZ=UTC` ก็ต้องผ่าน
- [ ] **Step 5: commit** `feat(signage): ตัวนับยอดการเล่นฝั่งทีวี (pure)`

### Task 2: ตรวจชุดที่ทีวีส่งมา (pure)

**Files:**
- Create: `src/lib/signage/play-batch.pure.ts`
- Test: `src/lib/signage/play-batch.pure.test.ts`

**Interfaces:**
- Consumes: `PlayRow`, `PlayKind` จาก Task 1
- Produces:
  - `validatePlayBatch(body: unknown, nowMs: number): { ok: true; batchId: string; rows: PlayRow[] } | { ok: false; status: 400 | 422; error: string }`
  - ค่าคงที่ `PLAY_BATCH_MAX_ROWS = 2000`, `PLAY_MAX_AGE_DAYS = 35`, `PLAY_HOUR_SEC_CAP = 3900`

กติกาตรงตามสเปกข้อ 2:
- batchId ยาว 16–64 ตัวและเป็น `[A-Za-z0-9_-]`
- hour อยู่ใน 0–23
- plays อยู่ใน 0–5000
- sec อยู่ใน 1–3600 (ปัดเป็นจำนวนเต็มแล้ว)
- ref ≥ 0 และสำหรับ `guest`/`idle` ต้องเป็น 0
- day ต้องเป็นรูปแบบวันที่ที่ถูกต้อง ไม่เกินวันนี้ +1 (เวลาไทย) และไม่เก่ากว่า 35 วัน → ถ้าผิดเป็น 422
- คีย์ซ้ำในชุดเดียวกันให้รวมกันก่อน
- ผลรวม sec ต่อ (day, hour) ต้องไม่เกิน 3,900 ถ้าเกินเป็น 422
- รูปแบบผิด, แถวว่าง และแถวเกินจำนวนเป็น 400

- [ ] **Step 1: เขียนเทสต์ที่ล้มก่อน**:
  - ชุดถูกต้องผ่าน และคืนแถวที่รวมคีย์ซ้ำแล้ว
  - batchId สั้นหรือมีอักขระแปลก → 400
  - วันอนาคต +2 → 422 · วันเก่า 36 วัน → 422
  - sec รวมในชั่วโมงเดียวกัน 4,000 → 422
  - guest ที่ ref ≠ 0 → 400
  - แถว 2,001 แถว → 400
  - body ไม่ใช่ object → 400
- [ ] **Step 2: รัน** → ล้ม
- [ ] **Step 3: เขียนโค้ด**
- [ ] **Step 4: รัน** → ผ่าน (รวม TZ=UTC)
- [ ] **Step 5: commit** `feat(signage): ตรวจชุดยอดการเล่นที่ทีวีส่งมา (pure)`

### Task 3: ตารางใหม่ + สำรองข้อมูล + งานรายวัน

**Files:**
- Modify: `prisma/schema.prisma` (เพิ่ม 2 model ตามสเปกข้อ 3 + relation `playStats`/`playBatches` ใน `SignageScreen`) โดยแก้ด้วยมือ ห้าม `prisma format`
- Create: `prisma/migrations/20261028200000_signage_play_stats/migration.sql`
- Modify: `src/lib/backup-tables.ts` (`signagePlayStats` ต่อท้ายกลุ่ม signage, `SignagePlayBatch` ใน `BACKUP_EXCLUDED` เหตุผล "กันทีวีส่งยอดซ้ำ ลบทุกวัน อายุ 3 วัน")
- Modify: `src/lib/signage/signage-daily.ts` (ข้อ 6: ลบ batch เก่ากว่า 3 วัน และ stat ที่ `day < playStatCutoff(now)`, เพิ่มฟิลด์ `playStatsPurged`, `playBatchesPurged` ใน `SignageDailyResult`)
- Modify: `src/lib/signage/play-tally.pure.ts` (เพิ่ม `playStatCutoff(nowMs: number): string` = วันที่ 1 ของเดือนเมื่อ 13 เดือนก่อน ตามเวลาไทย คืนเป็น yyyy-mm-dd) + เทสต์ใน `play-tally.pure.test.ts`

migration.sql ต้องมี:
- `CREATE TABLE` ทั้ง 2 ตัว
- unique index `(day, hour, screen_id, kind, ref_id)`
- index `(day)` และ `(created_at)`
- FK `screen_id` ไป `signage_screens(id)` แบบ `ON DELETE CASCADE`

ชื่อ constraint/index ต้องตรงกับที่ Prisma จะ generate เช่น `signage_play_stats_pkey`, `signage_play_stats_day_hour_screen_id_kind_ref_id_key`, `signage_play_stats_day_idx`, `signage_play_stats_screen_id_fkey`, `signage_play_batches_pkey`, `signage_play_batches_created_at_idx`, `signage_play_batches_screen_id_fkey`

- [ ] **Step 1: เทสต์ `playStatCutoff` ที่ล้มก่อน**: วันที่ 2026-10-28 → `2025-09-01` และวันที่ 2026-01-05 → `2024-12-01`
- [ ] **Step 2: รัน** → ล้ม
- [ ] **Step 3: เขียน `playStatCutoff`**, schema, migration และ backup-tables
- [ ] **Step 4: รัน** `npx prisma validate` → ผ่าน · `npx prisma generate` → ผ่าน · `npm test` → ผ่าน (`backup-tables.test.ts` ต้องผ่าน) · ไม่ใช้ `migrate diff`/`migrate dev` (ไม่มี shadow DB และห้ามแตะ prod)
- [ ] **Step 5: บอกผู้ใช้หนึ่งบรรทัดแล้วรัน `npx prisma migrate deploy`** ซึ่งเป็นการเพิ่มตารางอย่างเดียว ไม่แตะตารางเดิม → คาดว่า "1 migration applied"
- [ ] **Step 6: แก้ `runSignageDaily`** ข้อ 6 (อยู่ใน try/catch ของตัวเองแบบข้ออื่น)
- [ ] **Step 7: `npx tsc --noEmit` + `npm test`** → ผ่าน
- [ ] **Step 8: commit** `feat(signage): ตารางยอดการเล่นรายชั่วโมง + ลบของเก่าในงานรายวัน`

### Task 4: API รับยอด `POST /api/signage/plays`

**Files:**
- Create: `src/app/api/signage/plays/route.ts`

**Interfaces:**
- Consumes: `screenFromBearer` (`signage-server.ts`), `validatePlayBatch` (Task 2)
- Produces: route ตอบ 204 เมื่อรับแล้วหรือเคยรับชุดนี้แล้ว · 400/422 พร้อม `{ error }` เมื่อชุดเสีย · 401 เมื่อไม่ได้ผูก · 429 เมื่อส่งถี่เกิน 60 วิ

ลำดับการทำงาน:
1. `runtime = "nodejs"`, `dynamic = "force-dynamic"`
2. ยืนยันตัว
3. อ่าน JSON (ถ้าไม่ได้ใช้ `{}`) แล้วตรวจด้วย `validatePlayBatch`
4. ถ้าแถวของ `SignagePlayBatch` ที่มี screenId+batchId นี้มีอยู่แล้ว ตอบ 204 ทันที
5. ถ้ามี batch ของจอนี้ที่ `createdAt` ภายใน 60 วิ ตอบ 429
6. ทำ `prisma.$transaction` ที่มี:
   - `signagePlayBatch.create`
   - `$executeRaw` แบบ `INSERT INTO signage_play_stats (day, hour, screen_id, kind, ref_id, plays, seconds, updated_at) SELECT * FROM unnest(...) ON CONFLICT (day, hour, screen_id, kind, ref_id) DO UPDATE SET plays = signage_play_stats.plays + EXCLUDED.plays, seconds = signage_play_stats.seconds + EXCLUDED.seconds, updated_at = now()` โดยส่ง array ผ่าน `Prisma.sql` (`::date[]`, `::smallint[]`, `::int[]`, `::varchar[]`)
   - ใส่ `{ timeout: 30_000, maxWait: 10_000 }`
7. ถ้า create ชน unique (P2002) ซึ่งเกิดจากส่งพร้อมกันสองครั้ง ให้ตอบ 204

- [ ] **Step 1: เขียน route**
- [ ] **Step 2: `npx tsc --noEmit`** → ผ่าน
- [ ] **Step 3: ทดสอบกับฐานข้อมูลจริงตอน Task 9** (ไม่มี harness เทสต์ route) ถ้าทำได้เร็วกว่า ให้ทำสคริปต์ชั่วคราว `scripts/tmp-plays-sql.ts` รัน SQL upsert เดียวกันกับ screenId ที่ไม่มีจริงใน transaction แล้ว rollback เพื่อยืนยันว่า SQL ถูก แล้วลบสคริปต์ทิ้ง
- [ ] **Step 4: commit** `feat(signage): API รับยอดการเล่นจากทีวี (กันส่งซ้ำด้วย batchId)`

### Task 5: ต่อตัวนับเข้าหน้าเล่น `/tv`

**Files:**
- Modify: `src/app/tv/tv-player.tsx`
- Modify: `src/lib/signage/tv-player.pure.ts` (ถ้าต้องแยกฟังก์ชันจัดคิวส่ง) และเทสต์ของไฟล์นั้น

**Interfaces:**
- Consumes: Task 1 ทั้งหมด, endpoint จาก Task 4
- Produces ใน `tv-player.pure.ts`:
  - `type PendingBatch = { batchId: string; rows: PlayRow[] }`
  - `nextBatch(pending: PendingBatch | null, tally: Tally, makeId: () => string): { send: PendingBatch | null; pending: PendingBatch | null; tally: Tally }`: ถ้ามีชุดรอส่งให้ส่งชุดเดิม ถ้าไม่มีให้สร้างชุดใหม่จากยอดทั้งหมดแล้วล้างยอด ถ้ายอดว่างไม่ส่ง
  - `afterSend(status: number | "network", pending: PendingBatch): "clear" | "keep" | "drop-all"`: 204 → clear · 400/422 → clear · 401 → drop-all · 429/5xx/network → keep

การต่อเข้า component (state เป็นตัวแปรใน `useEffect` แบบตัวแปรอื่นของไฟล์):
- `seg: { kind, ref, startMs, lastMs } | null`
- `openSeg(kind, ref)`: ปิดช่วงเดิมด้วย `"cut"` ก่อน แล้วเริ่มช่วงใหม่ด้วย `nowMs = Date.now() + clockOffset`
- `closeSeg(reason: "done" | "cut")`: `addSpan` จาก lastMs ถึง `capSpan(lastMs, now)` ถ้าเป็น `"done"` ให้ `addPlay` แล้วบันทึกลง localStorage `semed-tv-tally`
- เรียก `openSeg` ที่จุดเริ่มแสดง:
  - สื่อใน `next()` ตรงที่ตั้ง `currentMediaId = it.id`
  - ประกาศใน `showContent` เมื่อ `curBroadcast !== null`
  - โหมดแขกใน `next()`
  - จอพักใน `next()` ตอน `!it`
- รูป สไลด์ และเว็บที่มี duration: เปลี่ยน `setTimeout(next, …)` เป็น timer ที่เรียก `closeSeg("done")` แล้วค่อย `next()`
- คลิป: ใน `onended` ทุกรอบ `addPlay` ถ้าเป็นรอบสุดท้ายให้ `closeSeg("done")` ก่อน `next()`
- คลิปที่ `loop`: ฟัง `timeupdate` ถ้า `currentTime` ลดลงเกิน 1 วิ ให้นับเป็นจบหนึ่งรอบ
- รูปหรือเว็บที่ไม่มี duration และประกาศ: `addPlay` ตอนเริ่มแสดง
  - เมื่อประกาศเปลี่ยนใน `scheduleTick` (จบหรือถูกปิด) ให้ `closeSeg("done")` ก่อน `next()` และนับครั้งเฉพาะตอนจบ ไม่ใช่ตอนเริ่ม (ตามสเปก)
- `scheduleTick` (ทุก 30 วิ): flush ช่วงที่เปิดอยู่ คือ `addSpan(lastMs, capped)` แล้ว `lastMs = capped`
- `stopMedia`, `resetToPairing` และ `visibilitychange` ที่เป็น hidden: `closeSeg("cut")`
- หลัง `beat()`: เรียก `sendPlays()` ซึ่งใช้ `nextBatch` → POST `/api/signage/plays` → `afterSend` และเก็บชุดรอส่งไว้ที่ `semed-tv-tally-pending`
- `resetToPairing`: ล้างทั้งสอง key

- [ ] **Step 1: เขียนเทสต์ที่ล้มก่อน** ใน `tv-player.pure.test.ts`:
  - `nextBatch` ไม่มีชุดรอส่ง → ได้ชุดใหม่และยอดถูกล้าง
  - มีชุดรอส่ง → ส่งชุดเดิมด้วย batchId เดิม และยอดใหม่ยังอยู่
  - ยอดว่าง → ไม่ส่ง
  - `afterSend` ทุกสถานะ
- [ ] **Step 2: รัน** → ล้ม
- [ ] **Step 3: เขียน pure + ต่อเข้า component**
- [ ] **Step 4: `npx tsc --noEmit` + `npm test` + `TZ=UTC npm test`** → ผ่าน
- [ ] **Step 5: commit** `feat(signage): หน้าเล่นนับยอดการเล่นจริงและส่งเป็นชุดทุก 5 นาที`

### Task 6: สูตรรายงาน (pure)

**Files:**
- Create: `src/lib/signage/play-report.pure.ts`
- Test: `src/lib/signage/play-report.pure.test.ts`

**Interfaces:**
- Consumes: `Hours` (`signage.pure.ts`) และ `targetsScreen` (ให้ export ออกมาจาก `signage.pure.ts` ถ้ายังไม่ export)
- Produces:
  - `type StatRow = { day: string; hour: number; screenId: number; kind: PlayKind; refId: number; plays: number; seconds: number }`
  - `type ReportScreen = { id: number; name: string; siteId: number; siteName: string; orientation: Orientation; hours: Hours }`
  - `type ReportMedia = { key: string; kind: "media" | "bcast"; refId: number; name: string; typeLabel: string; owner: string | null; thumbUrl: string | null; startsOn: string; endsOn: string | null; lite: MediaLite | null; bcTargets: { mode: "all" | "sites" | "screens"; siteIds: number[]; screenIds: number[] } | null }`
  - `type Range = { from: string; to: string }` (inclusive yyyy-mm-dd)
  - `expectedMinutes(h: Hours, day: string, hour: number, holidays: ReadonlySet<string>): number`
  - `mediaReport(args: { stats: StatRow[]; media: ReportMedia[]; screens: ReportScreen[]; range: Range }): MediaRow[]` โดย `MediaRow = { key; name; typeLabel; owner; thumbUrl; plays; seconds; daysAired; daysPlanned; targetIds: number[]; playedIds: number[]; status: "ok" | "part" | "none"; perScreen: { screenId; plays; seconds; inTarget: boolean }[]; perDay: { day; plays }[] }` เรียงตาม plays มากไปน้อย
  - `screenReport(args: { stats; screens; range; holidays: string[]; nowMs: number }): ScreenRow[]` โดย `ScreenRow = { id; name; siteName; onlineSecPerDay: number; expectedMinPerDay: number; pct: number | null; plays: number; status; cells: Record<string /*day*/, CellKind[] /*24 ช่อง*/>; gaps: Gap[]; perMedia: { key; plays; seconds }[] }`
  - `type CellKind = "down" | "closed" | "idle" | "l1" | "l2" | "l3" | "on"`
  - `type Gap = { day: string; from: string | "allday"; to: string | null; kind: "down" | "idle" }`
  - `listDays(range: Range): string[]` และ `resolveRange(key: "7" | "14" | "m" | "pm" | string, todayISO: string): Range`
  - `missingMediaName(kind, refId): string` ซึ่งคืน "สื่อที่ลบแล้ว #id" หรือ "ประกาศที่ลบแล้ว #id"

สูตรตามสเปกข้อ 5 ทุกข้อ:
- ชั่วโมงที่ยังจบไม่ถึง 10 นาทีก่อน `nowMs` ยังไม่ตัดสินว่าเป็น `down` ให้เป็น `on` ถ้ามียอด ถ้าไม่มีให้เป็น `closed`
- ช่วงผิดปกติให้คิด from/to จาก open/close จริง และ `allday` เมื่อทุกชั่วโมงที่ควรเปิดเป็นชนิดเดียวกัน

- [ ] **Step 1: เขียนเทสต์ที่ล้มก่อน** (ชื่อละ 1 พฤติกรรม):
  - expectedMinutes 07:30 ชั่วโมง 7 = 30
  - วันหยุด = 0
  - สถานะ ok/part/none
  - จอนอกเป้าหมายที่มียอดอยู่ใน `perScreen` โดย `inTarget: false` และไม่ทำให้สถานะดีขึ้น
  - สื่อที่ลบแล้วได้ชื่อจาก `missingMediaName`
  - ทุกชนิดช่องในตารางสี
  - รวมช่วงผิดปกติ (กลางวันและทั้งวัน)
  - ชั่วโมงปัจจุบันไม่เป็น down
  - pct เป็น null เมื่อไม่มีชั่วโมงที่ควรเปิด
  - resolveRange ทั้ง 5 แบบ (รวม `"2026-10-01..2026-10-07"`)
- [ ] **Step 2: รัน** → ล้ม
- [ ] **Step 3: เขียนโค้ด**
- [ ] **Step 4: รัน** (ทั้งสอง TZ) → ผ่าน
- [ ] **Step 5: commit** `feat(signage): สูตรรายงานการออกอากาศ (pure)`

### Task 7: หน้า `/signage/report`

**Files:**
- Create:
  - `src/lib/signage/play-report-load.ts` (`import "server-only"`): `loadPlayReport(rangeKey: string, siteId: number | null): Promise<PlayReportData>`
  - `src/app/(main)/signage/report/page.tsx`
  - `src/app/(main)/signage/report/loading.tsx`
  - `src/components/signage/nx-signage-report.tsx` (client)
  - `src/components/signage/nx-signage-report.css`
- Modify: `src/components/signage/nx-signage.tsx` (ปุ่ม `nx-chip` "รายงาน" ใน `.nxsn-acts` เป็นลิงก์ไป `/signage/report`)

**Interfaces:**
- `PlayReportData = { todayISO; nowISO; range: Range; rangeKey: string; firstDay: string | null /* วันแรกที่มี stat */; sites: { id; name }[]; siteId: number | null; screens: ReportScreen[]; media: ReportMedia[]; stats: StatRow[]; holidays: string[] }` เป็น JSON ล้วน
- loader:
  - ดึง stat ในช่วงวันเฉพาะจอที่ยังไม่ลบ (และเฉพาะสาขาถ้ากรอง)
  - ดึงสื่อ (รวม `deletedAt` ไม่ null) ที่ id อยู่ใน ref ของ stat หรือมีช่วงวันฉายคาบเกี่ยวช่วงรายงาน
  - ดึงประกาศแบบเดียวกัน
  - ดึง hours ผ่าน `resolveHours` และวันหยุดจาก `loadBusinessHours()`
  - `firstDay` = `min(day)` ของ `signage_play_stats` ทั้งตาราง
  - ภาพย่อเซ็นด้วย `getSignedUrls`
- page:
  - `viewGate("signage:view")`
  - อ่าน `searchParams` (Next 16: เป็น Promise ต้อง await — ดู `node_modules/next/dist/docs/` ก่อนเขียน)
  - ห่อด้วย `PageShell title="รายงานการออกอากาศ"` + `nxFontVars` + `.nasx` แบบหน้า `/signage`
- component ทำตามแบบ A ใน mockup พร้อมแผงต่อจอที่มีตารางสีวัน × ชั่วโมงของแบบ B:
  - เปลี่ยนมุมมอง ช่วงวัน และสาขา ด้วย `router.replace` แก้ query
  - เลือกแถวและชิปกรองเก็บเป็น state ฝั่ง client และเขียนลง URL ด้วย `history.replaceState` (ไม่โหลดใหม่)
  - แบ่งหน้าละ 20
  - สถานะว่างตามสเปก
  - ปุ่มส่งออกต่อใน Task 8
- CSS ยกจากบล็อก "ของใหม่" ของ mockup (ตัวย่อ `nxsrp-`) ส่วน layout ของแบบ B ใช้เฉพาะ `.nxsrp-heat`/`.nxsrp-lg`

- [ ] **Step 1: เขียน loader + page + component + css** (หน้าจอไม่มีเทสต์หน่วย ตรรกะทั้งหมดอยู่ใน Task 6)
- [ ] **Step 2: `npx tsc --noEmit` + `npm test`** → ผ่าน รวมเทสต์ `nav-coverage`/`nav-view-caps`/`ui-conventions` ถ้าเทสต์เหล่านี้ฟ้องว่าหน้าใหม่ต้องมีทางเข้าในเมนู ให้แก้ตามที่เทสต์บอก (ทางเข้าคือปุ่มในหน้า `/signage`)
- [ ] **Step 3: commit** `feat(signage): หน้ารายงานการออกอากาศ /signage/report`

### Task 8: ส่งออก Excel / PDF / ใบยืนยันการออกอากาศ

**Files:**
- Create:
  - `src/lib/export/signage-play-spec.ts` (pure ไม่มี "use client")
  - Test: `src/lib/export/signage-play-spec.test.ts`
- Modify: `src/components/signage/nx-signage-report.tsx` (ปุ่ม "ส่งออก Excel", "พิมพ์ PDF", "พิมพ์ใบยืนยันการออกอากาศ")

**Interfaces:**
- Consumes: `MediaRow`, `ScreenRow` (Task 6), `ReportSpec` (`report-document.tsx`), `XlsxAoaSheet` (`xlsx.ts`)
- Produces:
  - `buildSignagePlaySpec(args: { view: "media" | "screen"; rangeLabel: string; siteLabel: string; firstDay: string | null; media: MediaRow[]; screens: ScreenRow[]; generatedAt: string }): ReportSpec` แนวนอน, `docSlug: "signage-play"`, `kpis` 3–4 ตัว, `table` ตามมุมมอง
  - `buildSignageProofSpec(args: { row: MediaRow; screens: ReportScreen[]; rangeLabel: string; preparedBy: string; generatedAt: string }): ReportSpec` แนวตั้ง, `docSlug: "signage-proof"`, `logo: true`, `tables` เป็นตารางรายจอและรายวัน
  - `buildSignagePlayXlsx(args: {...เหมือน buildSignagePlaySpec }): XlsxAoaSheet[]` 3 ชีตตามสเปกข้อ 6 (`headerFillRows`, `borderRows`)
- ปุ่ม:
  - Excel เรียก `downloadXlsxAoaStyled(\`รายงานออกอากาศ_${from}_${to}.xlsx\`, sheets)` แบบ dynamic import
  - PDF เรียก `downloadReportPdf(spec, …)` แบบ dynamic import เหมือน `PdfExportButton`
  - ชื่อผู้ออกรายงานรับจาก page (`getOperator()` ฝั่ง server ส่งลงมาเป็น string)

- [ ] **Step 1: เขียนเทสต์ที่ล้มก่อน**:
  - spec ต่อสื่อมีคอลัมน์และแถวตรงลำดับ
  - spec ต่อจอแสดง "—" เมื่อ pct เป็น null
  - ใบยืนยันมีตารางรายจอ (รวมจอเป้าหมายที่ไม่ได้เล่นเป็น 0) และบรรทัดผู้ออกรายงาน
  - Excel ได้ 3 ชีต ชื่อชีตยาวไม่เกิน 31 ตัว
  - ไม่มีอักขระ ☑☒✓✗ ในทุก spec
- [ ] **Step 2: รัน** → ล้ม
- [ ] **Step 3: เขียน spec builder + ต่อปุ่ม**
- [ ] **Step 4: `npx tsc --noEmit` + `npm test` + `TZ=UTC npm test`** → ผ่าน
- [ ] **Step 5: commit** `feat(signage): ส่งออกรายงานการออกอากาศ Excel/PDF + ใบยืนยันการออกอากาศ`

### Task 9: ตรวจทั้งระบบ, deploy และทดสอบบน production

**Files:**
- Modify: `docs/handoff-signage.md` (หัวข้อชุด C), `CLAUDE.md` (ตัวชี้บรรทัดเดียว)

- [ ] **Step 1: `npx tsc --noEmit` · `npm test` · `TZ=UTC npm test` · `npx next build`** → ผ่านทั้งหมด (build ห้ามรันขณะ `next dev` เปิดอยู่ ต้องเช็กก่อน)
- [ ] **Step 2: reviewer อิสระ** ตรวจทั้ง branch ตาม executing-plans
- [ ] **Step 3: ดู `git log origin/main..HEAD` เป็นขั้นแยก** → push เฉพาะ sha ของตัวเอง → รอ Vercel `success`
- [ ] **Step 4: production** (ข้อมูลติดป้าย `[TEST-CLAUDE-ลบได้]`, นับแถวตั้งต้นก่อน):
  - แท็บ `/tv` ผูกเป็นจอทดสอบ
  - ลงรูป/สไลด์ 10 วิ 2 ชิ้นให้จอทดสอบเท่านั้น
  - ปล่อยเล่น ≥15 นาที → ยอดในรายงานตรงกับที่คาด (±1 ครั้งต่อชิ้น)
  - ปิดแท็บ 10 นาทีแล้วเปิดใหม่ → ตารางสีมีช่อง `down` และรายการช่วงผิดปกติ (ถ้าอยู่ในเวลาเปิดจอ) โดยชั่วโมงที่ปิดแท็บต้องไม่ถูกนับเป็นออนไลน์
  - ส่งชุดเดิมซ้ำด้วยสคริปต์ (batchId เดิม) → ยอดไม่เพิ่ม · ชุดที่มีวันอนาคต → 422
  - กดส่งออก Excel, พิมพ์ PDF และพิมพ์ใบยืนยัน แล้วอ่านไฟล์ที่ได้
  - ดู console ว่าไม่มี CSP error
  - ตรวจ 6 ขนาดจอ
- [ ] **Step 5: ลบข้อมูลทดสอบด้วย id ตรงตัว** (stat/batch หายตาม cascade เมื่อลบจอ) → นับแถวเท่าตั้งต้น
- [ ] **Step 6: อัปเดต handoff** (ทดสอบแล้ว/ยังไม่ได้ทดสอบ/ข้อจำกัด) → commit + push
