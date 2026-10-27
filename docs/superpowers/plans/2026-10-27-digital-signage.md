# จอประชาสัมพันธ์ (Digital Signage) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** IT ที่สำนักงานใหญ่ลง/เปลี่ยนสื่อประชาสัมพันธ์ให้ทีวีทุกสาขา เห็นสถานะจอ และเปิดโหมดต้อนรับแขกได้จากหน้า `/signage` โดยทีวีเปิดหน้าเล่นสาธารณะ `/tv` (เบราว์เซอร์ทีวี หรือแอป APK)

**Architecture:** ตรรกะคัดสื่อ/สถานะจอ/ความครอบคลุมเป็นไฟล์ pure มีเทสต์ · API ของจอ 3 ตัว (`/api/signage/pair|manifest|beat`) ยืนยันด้วย Bearer token แบบ NAS · หน้าเล่นเป็น client ล้วนต่อยอดจากชุดทดลอง (`docs/signage-spike/index.html` + `rt.js`) · หลังบ้านธีม nx ตาม mockup แบบ C · สัญญาณเปลี่ยนแปลงผ่าน Supabase Realtime หัวข้อ `signage` (payload เปล่า) + poll 5 นาที

**Tech Stack:** Next.js 16 App Router · Prisma (migration เขียนเอง → `migrate deploy`) · Supabase Storage/Realtime · `node:test` (`npm test`) · Java/Android build-tools (APK)

**Spec:** `docs/superpowers/specs/2026-10-26-digital-signage-design.md` · หน้าตา: `docs/mockups/signage-nx-minimal-c.src.html` (Artifact เวอร์ชัน 5) · แอป: `android/signage-tv/README.md`

## Global Constraints

- ฐานข้อมูลมีชุดเดียวคือ production — migration เขียน `migration.sql` เอง แล้ว `npx prisma migrate deploy` (ห้าม `migrate dev`/`db push`) · **ถามผู้ใช้ก่อนรัน deploy migration**
- ทุก server action: `requireCap("signage:view|create|update|delete")` + `logAudit` · แก้ข้อมูลแล้ว `updateTag(...)` ก่อน `scheduleRefresh("signage")`
- ไฟล์ `"use server"` export เฉพาะ action · helper/ค่าคงที่/ฟังก์ชันครอบ `unstable_cache` อยู่ไฟล์ธรรมดา · ค่าที่ cache ห้ามมี `Date`
- "วันนี้" เทียบ `@db.Date` ใช้ `thTodayDate()` · จัดรูปเวลาใส่ `timeZone: TH_TIME_ZONE` (`@/lib/utils`) · วันหยุดอ่าน `loadBusinessHours()` → `config.holidays.has(thDateKey(d))`
- สาขา = `Site.kind = "branch"` เท่านั้น
- ธีม nx ตัวย่อ `nxsn-` · ปุ่ม ≥44px · ตัวอักษร ≥13px · หน้าต่างใช้ `NX_DLG`
- ห้ามเพิ่ม cron ใหม่ — งานรายวันต่อท้าย `src/app/api/cron/notify/route.ts`
- ไฟล์ ≤1080p · ไฟล์ละ ≤50 MB · โฟลเดอร์ Storage `signage/media/…`, `signage/logos/…`
- โหมดแขก ค่าเริ่มต้น 120 นาที ตัวเลือก 30 / 120 / ถึงสิ้นเวลาทำการ / จนกดปิด · หลุด = เลยเวลาเปิด 30 นาทีแล้วไม่มี beat · รหัสผูกจอ 6 หลัก อายุ 10 นาที
- เทสต์ที่เกี่ยวกับวันที่ต้องผ่านทั้ง `npm test` และ `TZ=UTC npm test` · `npx tsc --noEmit` ผ่านก่อน commit
- commit: `git add -- <ไฟล์>` แล้ว `git commit --only -- <ไฟล์>` · ห้าม `git add -A` · ห้าม push จนผู้ใช้สั่ง

## Review Focus

1. **จอที่ token ถูกยกเลิก/จอถูกลบ** ขณะเปิดค้าง → API ตอบ 401 แล้วหน้าเล่นต้องล้าง token และกลับหน้ารหัส ไม่ใช่ค้างจอดำ (Task 4 + Task 5)
2. **สื่อที่มีไฟล์แนวเดียว** กับจอแนวตรงข้าม → ข้ามจอนั้น และจอที่ไม่มีอะไรเล่นเลยต้องขึ้นจอพักโลโก้ ไม่ใช่จอดำ (Task 2)
3. **ข้ามเที่ยงคืนเวลาไทยบน Vercel (UTC)** → สื่อหมดอายุ/เริ่มฉายตามวันไทย ไม่ใช่วัน UTC (Task 2 เทสต์ `TZ=UTC`)
4. **รหัสผูกจอเดาสุ่ม/ยิงรัว** → จำกัดอัตราต่อ IP และรหัสหมดอายุ 10 นาที (Task 4)
5. **signed URL หมดอายุ 1 ชม.** ขณะจอยังไม่ได้โหลดไฟล์ → manifest ใหม่ทุก poll ออก URL ใหม่ และหน้าเล่นใช้ path เป็น key ของแคช ไม่ใช่ URL (Task 4 + Task 5)

---

### Task 1: Schema, migration, สิทธิ์, backup, ถังขยะ

**Files:**
- Modify: `prisma/schema.prisma` (ท้ายไฟล์ + back-relation ใน `Site` :275-285, `Asset`)
- Create: `prisma/migrations/20261028090000_signage/migration.sql`
- Modify: `src/lib/permissions.ts` (`CAP_MODULES` :7-10, `MODULE_DEFS` :107-127, `DEFAULT_ROLE_CAPS` :147)
- Modify: `src/lib/roles-migration.test.ts:15-19` (`sqlAddedModules`)
- Modify: `src/lib/backup-tables.ts` (ต่อท้ายหลัง `ipScanHosts` :209, `BACKUP_EXCLUDED` :219)
- Modify: `src/lib/actions/trash.ts` (`TrashKind` :41, `RESTORE_TAGS`, `listTrash`, restore :358, hard-delete :408) + `src/components/settings/trash-view.tsx` + `src/components/logs/logs-view.tsx`
- Modify: `src/lib/storage-usage.ts:72-94` (`signage: "จอประชาสัมพันธ์"`)

**Interfaces — Produces (Prisma models, @@map snake_case plural):**
- `SignageScreen { id Int, name String @db.VarChar(80), siteId Int, location String?, orientation String @db.VarChar(12) /* land|port_right|port_left */, assetId Int? @unique, tokenHash String? @unique @db.VarChar(64), hoursOverride Json?, needsBox Boolean @default(false), lastSeenAt DateTime?, lastMediaId Int?, lastInfo Json?, pairedAt DateTime?, createdByEmail String?, deletedAt DateTime?, createdAt, updatedAt }`
- `SignagePairing { id Int, code String @unique @db.VarChar(6), expiresAt DateTime, claimToken String? @db.VarChar(80), screenId Int?, ip String? @db.VarChar(64), userAgent String? @db.VarChar(300), createdAt }`
- `SignageSiteConfig { siteId Int @id, open String @db.VarChar(5) @default("07:30"), close String @db.VarChar(5) @default("16:00"), days Int[] @default([1,2,3,4,5,6]), idleLogoPath String? }`
- `SignageMedia { id Int, name String @db.VarChar(120), kind String @db.VarChar(8) /* file|web */, landPath String?, portPath String?, landMeta Json?, portMeta Json?, url String?, durationSec Int? /* null = ค้างไว้ (รูป/เว็บ) หรือความยาวคลิป */, startsOn DateTime @db.Date, endsOn DateTime? @db.Date, targetMode String @db.VarChar(8) /* all|sites|screens */, sortOrder Int @default(0), createdByEmail String?, deletedAt DateTime?, createdAt, updatedAt }`
- `SignageMediaTarget { id Int, mediaId Int, siteId Int?, screenId Int? }` (onDelete Cascade จาก media)
- `SignagePreset { id Int, name String @db.VarChar(80), items Json /* [{screenId:number, url:string}] */, defaultMinutes Int @default(120), createdAt, updatedAt }`
- `SignageOverride { id Int, presetId Int, startedAt DateTime, endsAt DateTime?, startedByEmail String?, endedAt DateTime? }`
- `SignageHistory { id Int, name String, kind String, startsOn DateTime @db.Date, endsOn DateTime? @db.Date, targetsLabel String @db.VarChar(200), screenCount Int, createdAt }`
- Capabilities `signage:view|create|update|delete` (module key `signage`, label "จอประชาสัมพันธ์", category `software_network`)

- [ ] **Step 1:** เพิ่ม `"signage"` ใน `sqlAddedModules` ของ `roles-migration.test.ts` แล้วรัน `npm test` → FAIL (staff caps ไม่ตรง `DEFAULT_ROLE_CAPS`)
- [ ] **Step 2:** เพิ่มโมดูลใน `permissions.ts` (staff ได้ครบ 4, viewer ได้ view) · เขียน models ตาม Interfaces · เขียน `migration.sql` (CREATE TABLE ×8 + FK + index `deleted_at` + INSERT `role_capabilities` แบบ `20261019140000_system_changes:132-143`)
- [ ] **Step 3:** `npx prisma validate` → OK · `npx prisma generate` (ปิด dev server ก่อน ถ้าเปิดอยู่ → EPERM)
- [ ] **Step 4:** backup-tables: เพิ่ม `signageSiteConfigs, signageScreens, signagePresets, signageMedia, signageMediaTargets, signageOverrides, signageHistory` เรียงพ่อก่อนลูก · `SignagePairing` → `BACKUP_EXCLUDED` เหตุผล "รหัสผูกจอชั่วคราว อายุ 10 นาที" · ถังขยะ: kinds `signage_screen`, `signage_media` (ลบถาวรสื่อ = ลบไฟล์ Storage ด้วย)
- [ ] **Step 5:** `npm test` และ `npx tsc --noEmit` → PASS (backup-tables.test, roles-migration.test, nav tests ยังไม่แตะ)
- [ ] **Step 6:** **ถามผู้ใช้** แล้ว `npx prisma migrate deploy` · ตรวจ `\d signage_screens` ผ่านสคริปต์ชั่วคราว
- [ ] **Step 7:** Commit `feat(signage): schema ตารางจอประชาสัมพันธ์ + สิทธิ์ signage:*`

---

### Task 2: ตรรกะ pure — คัดสื่อ, สถานะจอ, ความครอบคลุม

**Files:**
- Create: `src/lib/signage/signage.pure.ts`
- Test: `src/lib/signage/signage.pure.test.ts`

**Interfaces — Produces:**
```ts
export type Orientation = "land" | "port_right" | "port_left";
export type ScreenStatus = "on" | "guest" | "down" | "box" | "empty" | "off";
export type MediaLite = { id: number; kind: "file" | "web"; hasLand: boolean; hasPort: boolean;
  startsOn: string /* yyyy-mm-dd */; endsOn: string | null; targetMode: "all" | "sites" | "screens";
  siteIds: number[]; screenIds: number[]; sortOrder: number };
export type Hours = { open: string; close: string; days: number[] }; // days 0=อา.
export function isPortrait(o: Orientation): boolean;
export function mediaForScreen(media: MediaLite[], screen: { id: number; siteId: number; orientation: Orientation }, todayISO: string): MediaLite[]; // เรียง sortOrder, id
export function isOpenNow(h: Hours, now: Date, holidays: ReadonlySet<string>): boolean; // คิดเวลาไทย
export function screenStatus(args: { hours: Hours; now: Date; holidays: ReadonlySet<string>; lastSeenAt: Date | null;
  needsBox: boolean; mediaCount: number; inGuest: boolean }): ScreenStatus;
export function weekCoverage(media: MediaLite[], siteId: number, weekStartsISO: string[]): number[]; // จำนวนสื่อต่อสัปดาห์
export function overrideEndsAt(choice: "30" | "120" | "eod" | "manual", now: Date, h: Hours): Date | null;
```

- [ ] **Step 1: เขียนเทสต์ที่ล้ม** (`node:test` + `assert/strict`) อย่างน้อย:
  - `mediaForScreen`: สื่อ all ที่มีแค่ไฟล์แนวนอน → จอ `port_right` ได้ `[]`; สื่อ sites=[RJN] ไม่ขึ้นจอสาขา LKB; screens=[5] ขึ้นเฉพาะจอ 5; `endsOn = "2026-10-31"` ยังอยู่วันที่ 31 หายวันที่ 1 พ.ย.; `startsOn` อนาคตไม่ขึ้น; web ขึ้นทุกแนว
  - `isOpenNow`: open 07:30 close 16:00 days จ.–ส. → 2026-10-27T00:31Z (07:31 ไทย อังคาร) = true; 2026-10-27T09:01Z (16:01) = false; วันอาทิตย์ = false; วันที่อยู่ใน holidays = false
  - `screenStatus`: นอกเวลา → `off` (แม้ lastSeen เก่า) · ในเวลา, เปิดมาแล้ว >30 นาที, lastSeen เก่ากว่าเวลาเปิด → `down` · ในเวลาเปิดไม่ถึง 30 นาที, ยังไม่เห็น → `off` · lastSeen ใหม่ + inGuest → `guest` · lastSeen ใหม่ + mediaCount 0 → `empty` · needsBox + ไม่เห็น → `box`
  - `canAutoStart(text: string | null): boolean` — true เมื่อข้อความจากแอปมี `หน้าแรกของทีวี=ใช่` หรือ `สิทธิ์แสดงทับ=มี` · null/ข้อความอื่น = false (Task 8 ใช้ล้าง `needsBox` เมื่อย้ายไปกล่อง Android)
  - `overrideEndsAt("120", 10:00) = 12:00` · `"eod"` = เวลาปิดของวันนั้น · `"manual"` = null
  - `weekCoverage`: ตรงกับตัวอย่างใน mockup (ติวานนท์ว่างสัปดาห์ 3 พ.ย.)
- [ ] **Step 2:** `npm test` → FAIL (ไม่มีโมดูล)
- [ ] **Step 3:** เขียน `signage.pure.ts` (เวลาไทย: แปลงด้วย `Intl.DateTimeFormat(..., { timeZone: "Asia/Bangkok" })` ไม่พึ่ง `process.env.TZ`)
- [ ] **Step 4:** `npm test` และ `TZ=UTC npm test` → PASS ทั้งคู่
- [ ] **Step 5:** Commit `feat(signage): ตรรกะคัดสื่อและสถานะจอ (pure + เทสต์)`

---

### Task 3: ข้อมูลฝั่ง server — token, manifest, โหลดหน้าหลังบ้าน

**Files:**
- Create: `src/lib/signage/signage-server.ts` (`import "server-only"`)
- Create: `src/lib/signage/signage-load.ts` (ข้อมูลหน้า `/signage`)
- Modify: `src/lib/page-cache-tags.ts` (เพิ่ม tag `signage`)
- Test: `src/lib/signage/signage-server.test.ts` (เฉพาะส่วนที่ไม่แตะ DB: token)

**Interfaces:**
- Consumes: Task 2 ทั้งหมด
- Produces:
```ts
export const SIGNAGE_TAG = "signage";
export function generateScreenToken(): string;               // `tv_${randomBytes(32).base64url}`
export function hashScreenToken(raw: string): string;        // sha256 hex
export async function screenFromBearer(req: Request): Promise<{ id: number; siteId: number; orientation: Orientation } | null>;
export type ManifestItem = { id: number; kind: "video" | "image" | "web"; path: string | null; url: string; durationSec: number | null; name: string };
export type Manifest = { screen: { id: number; name: string; orientation: Orientation }; items: ManifestItem[];
  override: { url: string; endsAt: string | null } | null; idleLogoUrl: string; hours: Hours; etag: string };
export async function buildManifest(screenId: number): Promise<Manifest>;   // ครอบ unstable_cache tag SIGNAGE_TAG สำหรับส่วนที่ไม่ผูก URL; ออก signed URL หลังดึงจากแคช
export async function loadSignagePage(): Promise<SignagePageData>;          // signage-load.ts — จอทั้งหมด+สถานะ, สื่อ, ผัง 11 สัปดาห์, presets, override, ประวัติ 3 เดือน
```
- `kind` ใน manifest: ไฟล์ mp4 → `video`, jpg/png → `image` (อ่านจาก `landMeta.mime`/`portMeta.mime`)
- `idleLogoUrl` = signed URL ของ `SignageSiteConfig.idleLogoPath` หรือ `/semed-logo.png`

- [ ] **Step 1:** เทสต์ `hashScreenToken("abc")` = sha256 hex ที่คำนวณไว้ และ `generateScreenToken()` ขึ้นต้น `tv_` ยาว > 40 → FAIL
- [ ] **Step 2:** เขียน `signage-server.ts` ตาม Interfaces (`screenFromBearer` แบบ `src/app/api/nas/report/route.ts`; จอ `deletedAt != null` = null)
- [ ] **Step 3:** เขียน `signage-load.ts` (ใช้ `screenStatus`, `weekCoverage`, `loadBusinessHours()`)
- [ ] **Step 4:** `npm test` + `npx tsc --noEmit` → PASS
- [ ] **Step 5:** Commit `feat(signage): token จอ manifest และตัวโหลดข้อมูลหลังบ้าน`

---

### Task 4: API ของจอ + proxy allowlist

**Files:**
- Create: `src/app/api/signage/pair/route.ts` — `POST` สร้างรหัส · `GET ?code=&claim=` poll รับ token
- Create: `src/app/api/signage/manifest/route.ts` — `GET` (Bearer) ตอบ `Manifest`, รองรับ `If-None-Match`
- Create: `src/app/api/signage/beat/route.ts` — `POST` (Bearer) `{ mediaId, info }` เขียน `lastSeenAt/lastMediaId/lastInfo` เมื่อห่างครั้งก่อน ≥4 นาที
- Modify: `src/proxy.ts:61-126` — `=== "/tv"`, `=== "/tv.apk"`, `/^\/api\/signage\/(pair|manifest|beat)$/`
- Test: `src/lib/signage/pairing.pure.ts` + `pairing.pure.test.ts` (สุ่มรหัส 6 หลัก, หมดอายุ)

**Interfaces:**
- Consumes: Task 3 `screenFromBearer`, `buildManifest`, `hashScreenToken`
- Produces (HTTP):
  - `POST /api/signage/pair` → `{ code: "482913", claim: "<random 24>", expiresAt }` · จำกัด 10 ครั้ง/10 นาที/IP (`getClientIp()`/`limiterIp()` + นับแถว `SignagePairing`)
  - `GET /api/signage/pair?code&claim` → `{ status: "waiting" }` | `{ status: "paired", token }` (ส่ง token ครั้งเดียวแล้วล้าง `claimToken`) | 410 หมดอายุ
  - `GET /api/signage/manifest` → 200 `Manifest` | 304 | 401
  - `POST /api/signage/beat` → 204 | 401
- `pairing.pure.ts`: `newPairCode(rand: () => number): string`, `isPairExpired(expiresAt: Date, now: Date): boolean`

- [ ] **Step 1:** เทสต์ `newPairCode` ได้ 6 หลักตัวเลขเสมอ (รวมกรณีขึ้นต้น 0) และ `isPairExpired` ที่ 10:00 นาทีพอดี = true → FAIL
- [ ] **Step 2:** เขียน `pairing.pure.ts` → PASS
- [ ] **Step 3:** เขียน route ทั้ง 3 (`export const runtime = "nodejs"`, งานยิงออกห่อ `after()`)
- [ ] **Step 4:** เพิ่ม allowlist ใน `proxy.ts` แบบตรงตัว · ตรวจด้วย `curl -i localhost:3000/api/signage/manifest` → 401 (ไม่ใช่ redirect `/login`) และ `/signage` → redirect `/login`
- [ ] **Step 5:** `npm test` + `npx tsc --noEmit` → PASS · Commit `feat(signage): API ผูกจอ manifest heartbeat`

---

### Task 5: หน้าเล่น `/tv` + CSP เฉพาะเส้นทาง + หัวข้อเรียลไทม์

**Files:**
- Create: `src/app/tv/page.tsx` (นอก `(main)` ไม่มี PageShell) + `src/app/tv/tv-player.tsx` (`"use client"`) + `src/app/tv/tv-player.css`
- Create: `src/lib/signage/rt-client.ts` (WebSocket Phoenix ตรง — ยก `docs/signage-spike/rt.js` มาเป็น TS)
- Modify: `src/lib/realtime/topics.ts:23` เพิ่ม `"signage"`
- Modify: `next.config.ts:101-103` — กฎรวม `source: "/((?!tv$).*)"` และกฎ `/tv` แยก (CSP: `media-src 'self' blob: https://${SUPABASE_HOST}`, `img-src` เดิม, `connect-src` Supabase https+wss, `frame-src https:`, ไม่มี `X-Frame-Options`)
- Copy: `public/semed-logo.png` (มีแล้ว — ใช้เป็นโลโก้จอพักตั้งต้น)

**Interfaces:**
- Consumes: Task 4 HTTP, `channelName("signage")`, `REFRESH_EVENT`
- Produces: หน้าเล่นที่ทำตามชุดทดลองครบ:
  - ไม่มี token → `POST /pair` แสดงรหัสใหญ่ + "semed.app/tv" → poll ทุก 3 วิ → ได้ token เก็บ `localStorage["semed-tv-token"]`
  - มี token → `GET /manifest` (401 → ล้าง token กลับหน้ารหัส) → แคชไฟล์ใน IndexedDB **key = path** (Cache API ถ้า `caches` มี) → เล่น `<video>` ตัวเดียว `muted playsinline` · รูปตาม `durationSec` / null = ค้าง · เว็บใน `<iframe>` · ไม่มีรายการ = จอพัก (โลโก้ `idleLogoUrl` + นาฬิกา/วันที่ `th-TH` เวลาไทย + "กำลังโหลดสื่อ…")
  - หมุนด้วย CSS ตาม `orientation` (`port_right` = `rotate(90deg)`, `port_left` = `-90deg`)
  - Realtime สัญญาณ `signage` → ดึง manifest ใหม่ · poll ทุก 5 นาที · beat ทุก 5 นาที + ทันทีหลังโหลด (`info = { appVersion: SemedTV?.version() ?? null, device: SemedTV?.device() ?? null, autoStart: SemedTV?.autoStart() ?? null, bootLog }` — `autoStart()` ของแอปคืน**ข้อความ** เช่น `"หน้าแรกของทีวี=ไม่ใช่ · สิทธิ์แสดงทับ=มี"` ไม่ใช่ boolean · ฟังก์ชัน pure `canAutoStart(text)` = มี `หน้าแรกของทีวี=ใช่` หรือ `สิทธิ์แสดงทับ=มี` · เวลา beat แรกของวัน 3 วันล่าสุด เก็บใน localStorage — Task 8 ใช้ตั้ง `needsBox`) · รีโหลดตัวเองตี 3 เวลาไทย · ไม่มี fade · ไม่ใช้ Fullscreen API
  - ล้างไฟล์ในแคชที่ไม่อยู่ใน manifest

- [ ] **Step 1:** เพิ่มหัวข้อ `"signage"` · เขียน `rt-client.ts`, `page.tsx`, `tv-player.tsx`, `tv-player.css` (พอร์ตจากชุดทดลอง ตัดแผงควบคุม/คำสั่งทดลองออก)
- [ ] **Step 2:** แก้ CSP ใน `next.config.ts` · `npx tsc --noEmit` → PASS
- [ ] **Step 3:** ทดสอบในเครื่อง (dev server ตัวเดียว): ผูกจอด้วยรหัสผ่านแถว `SignagePairing` ที่สร้างจากสคริปต์ชั่วคราว → เห็นจอพัก → ยกเลิก token ในฐาน → หน้าเล่นกลับหน้ารหัสภายใน 5 นาที · console ไม่มี CSP error
- [ ] **Step 4:** Commit `feat(signage): หน้าเล่น /tv สำหรับทีวี`

---

### Task 6: Server actions หลังบ้าน

**Files:**
- Create: `src/lib/actions/signage.ts` (`"use server"`)
- Create: `src/lib/signage/signage-validate.ts` + `signage-validate.test.ts` (ตรวจ meta ไฟล์, ปลายทาง, URL)

**Interfaces:**
- Consumes: Task 1 models, Task 3 `SIGNAGE_TAG`
- Produces (ทุกตัว `requireCap` + `logAudit` + `updateTag(SIGNAGE_TAG)` + `scheduleRefresh("signage")`, คืน `ActionResult`):
  - `claimPairing(input: { code: string; name: string; siteId: number; location?: string; orientation: Orientation; hoursOverride?: Hours | null; assetId?: number | null })` — `signage:create`
  - `updateScreen(id: number, input: Partial<...same>)`, `unpairScreen(id: number)` (ล้าง tokenHash), `deleteScreen(id: number)` (soft) — `signage:update/delete`
  - `createMediaUploadTicket(slot: "land" | "port", fileName: string, mime: string): Promise<{ ok: true; path: string; token: string } | { ok: false; error: string }>` — path `signage/media/<ts>-<rand>.<ext>`
  - `createMedia(input: { name: string; kind: "file" | "web"; landPath?: string; portPath?: string; landMeta?: FileMeta; portMeta?: FileMeta; url?: string; durationSec: number | null; startsOn: string; endsOn: string | null; targetMode: "all" | "sites" | "screens"; siteIds: number[]; screenIds: number[] })`
  - `updateMedia(id, input)`, `reorderMedia(ids: number[])`, `stopMedia(id)` (ตั้ง endsOn = เมื่อวาน + เขียน history), `deleteMedia(id)` (soft)
  - `saveSiteConfig(siteId: number, input: { open: string; close: string; days: number[] })`, `createLogoUploadTicket(siteId)`, `setSiteLogo(siteId, path: string | null)`
  - `savePreset(input)`, `startOverride(presetId: number, choice: "30" | "120" | "eod" | "manual")`, `endOverride(id: number)`
- `signage-validate.ts`: `validateFileMeta(meta: FileMeta, slot: "land" | "port"): string | null` (ข้อความไทยใต้ช่อง: เกิน 1080p / เกิน 50 MB / แนวไม่ตรงช่อง) · `validateMediaInput(input): Record<string, string>` · `FileMeta = { width: number; height: number; bytes: number; durationSec: number | null; mime: string }`

- [ ] **Step 1:** เทสต์ `validateFileMeta({width:1920,height:1080,...}, "port")` = "ไฟล์นี้เป็นแนวนอน (1920×1080) — ช่องนี้ใส่ได้เฉพาะแนวตั้ง" · 3840×2160 = เกิน 1080p · 52_428_801 bytes = เกิน 50 MB · `validateMediaInput` ไม่มีไฟล์และไม่ใช่ web → `{ file: "ใส่ไฟล์อย่างน้อย 1 แนว" }` · url ไม่ขึ้นต้น https → error · targetMode sites ไม่มี siteIds → error → FAIL
- [ ] **Step 2:** เขียน `signage-validate.ts` → PASS
- [ ] **Step 3:** เขียน `actions/signage.ts` (guard ฝั่ง server ซ้ำทุกตัว; path ต้องขึ้นต้น `signage/` ไม่มี `..`/`\` แบบ `confirmEmployeeClip`)
- [ ] **Step 4:** `npm test` + `npx tsc --noEmit` → PASS · Commit `feat(signage): server actions จอ สื่อ สาขา โหมดแขก`

---

### Task 7: หน้าหลังบ้าน `/signage` (แบบ C)

**Files:**
- Create: `src/app/(main)/signage/layout.tsx` (`<RequireView cap="signage:view">`), `page.tsx` (`viewGate("signage:view")` + `loadSignagePage()`), `loading.tsx`
- Create: `src/components/signage/nx-signage.tsx` (หน้าหลัก: ส่วนบน + แท็บผัง/ผนังจอ + แผงขวา), `signage-upload-dialog.tsx`, `signage-pair-dialog.tsx`, `signage-screen-dialog.tsx`, `signage-site-dialog.tsx`, `signage-history-dialog.tsx`, `signage-preview.tsx` (ภาพขยาย), `nx-signage.css`
- Create: `public/tv.apk` (คัดลอกจาก Task 9 — ช่วงนี้ใช้ 0.1.4) + ค่าคงที่ `SIGNAGE_APK = { version: "0.1.4", bytes, date }` ใน `src/lib/signage/apk.ts`
- Modify: `src/lib/nav-view-caps.ts` (`{ prefix: "/signage", cap: "signage:view" }`), `src/components/layout/sidebar.tsx:129-139` (หลัง IPAM: `{ href: "/signage", label: "จอประชาสัมพันธ์", icon: MonitorPlay }`)
- Modify: `DESIGN.md` §15 (ตัวย่อ `nxsn-` + สรุปชิ้นส่วน)

**Interfaces:**
- Consumes: Task 3 `SignagePageData`, Task 6 actions, `<RealtimeRefresh topics={["signage"]} />`
- Produces: UI ตาม mockup C ทุกจุด (ไม่ต้องคิดใหม่ — `docs/mockups/signage-nx-minimal-c.src.html` คือแบบ): ชิปสถานะกรอง → แท็บผนังจอ · Gantt ลาก ⋮⋮ (`reorderMedia`) · ช่องลายส้มเปิดหน้าต่างลงสื่อพร้อมสาขา/สัปดาห์ · หน้าต่างลงสื่อ (ฟอร์มซ้าย/ผลขวา, อ่าน meta ด้วย `<video>`/`<img>` ในเบราว์เซอร์ก่อนอัปโหลด, อัปโหลดตรงด้วย `uploadToSignedUrl` + แถบความคืบหน้า, ขยายดูตัวอย่าง) · เพิ่มจอ 2 ขั้น (ชนิดทีวี → วิธีเปิด/ดาวน์โหลด `/tv.apk`) · ตั้งค่าสาขา (โลโก้จอพัก + เวลาเปิด) · โหมดแขก · ประวัติรายเดือน

- [ ] **Step 1:** เพิ่ม nav-view-caps + sidebar + layout + page ว่าง · `npm test` → `nav-coverage`/`nav-view-caps` PASS
- [ ] **Step 2:** ประกอบหน้าหลักและหน้าต่างทั้งหมดตาม mockup (ห้ามเขียน Tailwind สีใน `.nasx`; ปุ่ม ≥44px)
- [ ] **Step 3:** `npx tsc --noEmit` + `npm test` (รวม `ui-conventions.test.ts`) → PASS
- [ ] **Step 4:** เปิด dev server ตัวเดียว ล็อกอินด้วย Playwright → วัด 6 ขนาดจอ (1920/1440/1280/1024/768/360) ไม่ล้น · กดลงสื่อจริงด้วยไฟล์ทดสอบชื่อ `[TEST-CLAUDE-ลบได้]` → แถบโผล่ในผัง → ลบคืน
- [ ] **Step 5:** Commit `feat(signage): หน้าหลังบ้าน /signage แบบ C`

---

### Task 8: งานรายวัน + หมวดแจ้งเตือน `screenOffline` (commit แยก)

**Files:**
- Create: `src/lib/signage/signage-daily.ts` — `runSignageDaily(now: Date): Promise<{ expired: number; filesDeleted: number; pairingsPurged: number; boxFlagged: number }>`
- Modify: `src/app/api/cron/notify/route.ts` (try/catch ต่อจาก errorLog cleanup :67-71)
- Create: `src/lib/signage/signage-alerts.ts` + `signage-alerts.test.ts` — `buildSignageAlerts(screens, nowMs, hoursBySite, holidays): { screenOffline: AlertItem[] }`
- Modify ตามรายการหมวดแจ้งเตือนใน CLAUDE.md: `src/lib/alerts/registry.ts` (key `screenOffline`, entity `signage`, icon `MonitorOff`, `href: "/signage"`, `kind: "state"`, `redRule: "always"`), `registry.test.ts` (46 → 47 ทั้ง 4 จุด), `src/lib/alerts.ts` (query แยกหลัง `Promise.all`), `src/components/alerts/nx-alerts.tsx`, `src/app/(main)/alerts/page.tsx`, `src/components/today/today-board.tsx`, `src/app/(main)/today/page.tsx`, `src/lib/today-total.ts`, `src/lib/actions/alerts.ts`, `src/lib/notify-scope.ts`, `src/lib/bell-dismiss.ts`, `src/app/(main)/dashboard/page.tsx`

**Interfaces:**
- Consumes: Task 2 `screenStatus`, `isOpenNow`
- `runSignageDaily`: สื่อ `endsOn < วันนี้ไทย` → `SignageHistory` + ลบไฟล์ `landPath/portPath` + soft delete · ลบ `SignagePairing` หมดอายุ · `needsBox = true` เมื่อ 3 วันทำการล่าสุดจอไม่ส่ง beat ภายใน 30 นาทีหลังเวลาเปิด แต่ส่งภายหลังในวันเดียวกัน (อ่านจาก `lastInfo.bootLog` — หน้าเล่นเก็บเวลา beat แรกของวัน 3 วันล่าสุด) · **ล้าง `needsBox = false`** เมื่อ `lastInfo.appVersion` มีค่า และ `canAutoStart(lastInfo.autoStart)` เป็นจริง (ใส่เทสต์ใน Task 2 ทั้งสองข้อความ) — กรณีย้ายจอไปเสียบกล่อง Android แล้วผูกใหม่ ป้ายต้องหายเองโดยไม่มีใครกด

- [ ] **Step 1:** เทสต์ `buildSignageAlerts`: จอ `down` 1 จอ → 1 รายการ `name` = ชื่อจอ, `sub` มีชื่อสาขาและ "ขาดสัญญาณ"; จอ `off` (นอกเวลา) → 0 → FAIL
- [ ] **Step 2:** เขียน `signage-alerts.ts` → PASS · เพิ่มหมวดครบทุกไฟล์ · `npm test` (registry 47) + `npx tsc --noEmit` → PASS
- [ ] **Step 3:** Commit `feat(alerts): หมวด screenOffline จอประชาสัมพันธ์หลุด (หมวดที่ 47)`
- [ ] **Step 4:** เขียน `signage-daily.ts` + ต่อใน cron · ทดสอบด้วยสคริปต์ชั่วคราวกับสื่อติดป้าย `[TEST-CLAUDE-ลบได้]` ที่ `endsOn` เมื่อวาน → ไฟล์หายจาก Storage + มีแถว history → ลบแถวทดสอบ
- [ ] **Step 5:** Commit `feat(signage): งานรายวัน ลบไฟล์สื่อหมดอายุ ล้างรหัสผูกจอ ตั้งป้ายควรใช้กล่อง`

---

### Task 9: APK 0.2.0 ชี้ระบบจริง

**Files:**
- Modify: `android/signage-tv/src/th/co/semed/signage/Prefs.java` (`DEFAULT_URL = <NEXT_PUBLIC_SITE_URL>/tv`), `MainActivity.java` (`VERSION = "0.2.0"`), `AndroidManifest.xml` (versionCode 6, versionName 0.2.0)
- Modify: `public/tv.apk`, `src/lib/signage/apk.ts`, `android/signage-tv/README.md`

- [ ] **Step 1:** แก้ค่า · `bash android/signage-tv/build.sh` → ได้ `out/semed-signage-0.2.0.apk` · `aapt2 dump badging` versionName=0.2.0
- [ ] **Step 2:** คัดลอกเป็น `public/tv.apk` · อัปเดต `SIGNAGE_APK` · ติดตั้งทับบน TCL ที่โรงพยาบาลผ่าน Downloader ลิงก์ `<โดเมน>/tv.apk` → หน้าเล่นขึ้นหน้ารหัส
- [ ] **Step 3:** Commit `feat(signage): แอปทีวี 0.2.0 ชี้หน้าเล่น /tv`

---

### Task 10: ขึ้น production + ทดสอบจริง + handoff

**Files:**
- Create: `docs/handoff-signage.md`
- Modify: `CLAUDE.md` (แถวสถานะในตารางหมวด + แก้ส่วน Sites ที่ยังอ้าง `BUILDING_ONLY_SITE_CODES` → `Site.kind = "branch"`)

- [ ] **Step 1:** ผู้ใช้สั่ง push → ดู `git log origin/main..HEAD` เป็นขั้นแยก → push เฉพาะคอมมิตของตัวเอง → รอ Vercel (`gh api .../commits/<sha>/status`)
- [ ] **Step 2:** บน production: `/tv` เปิดได้ไม่ต้องล็อกอิน, console ไม่มี CSP error · `/signage` ต้องล็อกอิน · วัด 6 ขนาดจอ
- [ ] **Step 3:** ทีวีจริง (TCL APK + ทีวีเบราว์เซอร์ 1 เครื่อง): ผูกจอ → ลงสื่อสองแนว `[TEST-CLAUDE-ลบได้]` → จอเล่นตามแนว → เปลี่ยนลำดับ → จอเปลี่ยนในไม่กี่วินาที → โหมดแขก → กลับเอง → ปิด Wi-Fi เล่นต่อ → ยกเลิกผูก → หน้ารหัส
- [ ] **Step 4:** ลบข้อมูลทดสอบครบ (ตาราง signage ทั้งหมด + Storage `signage/` + audit นับแถวเท่าเดิม) · เขียน handoff (สถานะ · ทดสอบแล้ว/ยังไม่ได้ · กับดัก: AppOps หน่วงเขียน, Google TV ไม่ให้เปลี่ยนหน้าแรก, ห้าม lambda ใน APK)
- [ ] **Step 5:** Commit `docs(handoff): จอประชาสัมพันธ์`
