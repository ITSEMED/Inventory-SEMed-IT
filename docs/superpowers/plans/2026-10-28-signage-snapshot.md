# จอประชาสัมพันธ์ ชุด D — ภาพย่อจากหน้าจอจริง Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** จอที่ใช้แอป Android ส่งภาพย่อ 480px ของหน้าจอจริงทุกชั่วโมงในเวลาเปิดจอ และเมื่อกด "ถ่ายใหม่ตอนนี้" — หลังบ้าน `/signage` แสดงภาพล่าสุดบนการ์ดจอและในหน้าต่างจอ

**Architecture:** แอป 0.3.0 เพิ่ม `SemedTV.capture(id)` (PixelCopy → JPEG → callback JS) · หน้าเล่น `/tv` ตัดสินรอบ/คำสั่งแล้ว POST ไป `/api/signage/shot` · เซิร์ฟเวอร์เก็บไฟล์เดียวต่อจอ (ชื่อใหม่ทุกครั้ง ลบไฟล์เก่า) + คอลัมน์ใน `signage_screens` · ตรรกะทั้งหมดที่ตัดสินอะไรอยู่ใน `src/lib/signage/shot.pure.ts` ไฟล์เดียว (ฝั่งทีวี ฝั่ง API และฝั่งหลังบ้านใช้ type ชุดเดียวกัน)

**Tech Stack:** Next.js 16 route handler/server action · Prisma (migration เขียนเอง + `migrate deploy`) · Supabase Storage ถัง `asset-media` · Java (Android, build ด้วย `android/signage-tv/build.sh`) · `node:test`

**Spec:** `docs/superpowers/specs/2026-10-28-signage-snapshot-design.md` · mockup `docs/mockups/signage-snapshot.src.html`

## Global Constraints

- ภาพ JPEG กว้าง 480px quality 70 · API รับ ≤ 150 KB และต้องขึ้นต้น `FF D8 FF`
- ถ่ายเฉพาะ `visible && hasWindowFocus()` (ผลทดลอง: ภาพแรกหลังถูกทับเป็นภาพค้าง) · ห้ามใช้ `View.draw` (คลิปหาย)
- รับผลถ่ายไม่ถี่กว่า 1 ครั้ง / 20 วิ / จอ (429)
- path ไฟล์ `signage/shots/<screenId>-<ms>.jpg` — **ชื่อใหม่ทุกครั้ง** (CDN ของ Supabase แคช path เดิม) ลบไฟล์เก่าหลังอัปเดตแถว · ห้ามเพิ่ม `signage/shots/` ใน `ORPHAN_PREFIXES`
- รอบอัตโนมัติคิดเป็นชั่วโมง**เวลาไทย** · เทสต์ต้องผ่านทั้ง `npm test` และ `TZ=UTC npm test`
- Route handler: งานยิงออก (`scheduleRefresh`) ทำผ่านตัวช่วยเดิมซึ่งห่อ `after()` แล้ว · ไม่เขียน audit จากทีวี (เหมือน beat) · action ของคนกดต้องมี `requireCap("signage:update")` + `logAudit`
- manifest อยู่ใน `unstable_cache` → ค่าใหม่ต้องเป็น ISO string ไม่ใช่ `Date`
- Java: ห้าม lambda/method reference · bump versionCode 8 / versionName + `MainActivity.VERSION` "0.3.0"
- commit: `git add -- <ไฟล์>` + `git commit --only -- <ไฟล์>` · ห้าม `git add -A` · ก่อน push ดู `git log origin/main..HEAD` เป็นขั้นแยก แล้ว `git push origin <sha>:main`
- ตอบผู้ใช้/ข้อความ UI เป็นภาษาไทย · ปุ่ม ≥ 44px · ตัวอักษร ≥ 13px

## Review Focus

1. จอเปิด 08:30 → รอบแรกของวันคือ 08:30 (+หน่วง) ไม่ใช่รอ 09:00 และหลังบ้านไม่ขึ้น "ไม่ได้รับภาพ" ช่วง 08:30–08:35 → เทสต์ใน Task 1 (`shotDue`, `shotView`)
2. เซิร์ฟเวอร์ Vercel เป็น UTC แต่ชั่วโมงต้องเป็นของไทย (ช่วง 00:00–06:59 ไทยคือวันก่อนใน UTC) → เทสต์ Task 1 รันใต้ `TZ=UTC`
3. กด "ถ่ายใหม่ตอนนี้" กับจอที่ปิดอยู่ → 30 วิแล้วขึ้น "จอไม่ตอบ — ทีวีอาจปิดอยู่" ปุ่มกลับมากดได้ ไม่ค้าง → Task 4 (ตรวจบน production ใน Task 6)
4. ภาพเก่าค้างจาก CDN หลังถ่ายใหม่ → path ไม่ซ้ำ + ไฟล์เก่าถูกลบ → เทสต์ `shotPathFor` Task 1 + ตรวจใน Task 6
5. ผูกทีวีเครื่องใหม่แทนเครื่องเก่า → ภาพของเครื่องเก่าต้องหาย → Task 2 (`claimPairing` relink ล้าง) + ตรวจใน Task 6

---

### Task 1: ตรรกะ pure ของภาพหน้าจอ

**Files:**
- Create: `src/lib/signage/shot.pure.ts`
- Test: `src/lib/signage/shot.pure.test.ts`

**Interfaces:**
- Consumes: `Hours`, `isOpenNow` จาก `./signage.pure`
- Produces:
  - `type ShotStatus = "ok" | "not_visible" | "error"`
  - `type CaptureResult = { kind: "ok"; bytes: Uint8Array } | { kind: "not_visible" } | { kind: "error"; reason: string }`
  - `parseCaptureResult(raw: unknown): CaptureResult` — สัญญากับแอป: `"data:image/jpeg;base64,<b64>"` | `"not_visible"` | `"error:<ชื่อ>"` · อย่างอื่น = `{kind:"error", reason:"bad_result"}`
  - `shotRequest(r: CaptureResult): { contentType: "image/jpeg"; body: Uint8Array } | { contentType: "application/json"; body: string }` — ok = ไบต์ภาพ · อื่น = `JSON.stringify({ status })`
  - `validateShotBody(contentType: string | null, body: Uint8Array): { ok: true; status: "ok"; bytes: Uint8Array } | { ok: true; status: "not_visible" | "error" } | { ok: false; httpStatus: 400 | 413 | 422 }` — `SHOT_MAX_BYTES = 150 * 1024`
  - `thaiHourKey(now: Date): string` — `"YYYY-MM-DDTHH"` เวลาไทย
  - `shotJitterSec(screenId: number): number` — `(screenId * 37) % 120`
  - `shotDue(args: { now: Date; hours: Hours; lastHourKey: string | null; screenId: number }): string | null` — คืน hourKey ที่ต้องถ่ายตอนนี้ หรือ null · เงื่อนไข: `isOpenNow(hours, now, new Set())` และ `thaiHourKey(now) !== lastHourKey` และผ่านจุดเริ่มรอบ + jitter แล้ว · จุดเริ่มรอบ = max(ต้นชั่วโมงไทย, เวลาเปิดของวันนั้น)
  - `shouldShootOnRequest(shotAt: string | null | undefined, remembered: string | null): boolean` — แบบเดียวกับ `shouldReload`
  - `shotPathFor(screenId: number, nowMs: number): string` — `signage/shots/${screenId}-${nowMs}.jpg`
  - `type ShotView = { kind: "ok" | "not_visible" | "missed" | "unsupported" | "none"; at: string | null }`
  - `shotView(args: { capable: boolean; shotAt: string | null; shotStatus: ShotStatus | null; hours: Hours; holidays: ReadonlySet<string>; now: Date }): ShotView`
    - `!capable` → `unsupported` · ถ้าเปิดอยู่ และ now ≥ จุดเริ่มรอบ + 5 นาที และ (`shotAt` null หรือ < จุดเริ่มรอบ) → `missed` (at = shotAt) · `shotAt` null → `none` · นอกนั้นตาม `shotStatus`: `ok` → `ok` · `not_visible` → `not_visible` · `error` → `missed` (ได้ผลแต่ไม่มีภาพ)
  - `SHOT_GRACE_MIN = 5`

- [ ] **Step 1: เขียนเทสต์ที่ล้ม** — ในไฟล์เทสต์ เวลาไทยสร้างด้วย `new Date("2026-10-28T13:00:00+07:00")`
  - `thaiHourKey`: `2026-10-28T00:30+07:00` → `"2026-10-28T00"` (ใต้ UTC ต้องไม่ได้ `27`)
  - `shotDue` hours `{open:"08:30", close:"18:00", days:[0..6]}`, screenId 1 (jitter 37 วิ): 08:30:10 → null · 08:30:40 → `"…T08"` · 09:00:20 → null (ยังไม่ถึง jitter) · 09:00:40 → `"…T09"` · 09:00:40 กับ lastHourKey `"…T09"` → null · 18:00:40 → null · 07:59 → null · วันที่ไม่อยู่ใน `days` → null
  - `shotPathFor(3, 1000) !== shotPathFor(3, 2000)` และขึ้นต้น `"signage/shots/3-"`
  - `shotView` hours 08:30–18:00: เปิด 08:33 ไม่เคยมีภาพ → `none` (ยังอยู่ในช่วงผ่อน) · 08:36 ไม่มีภาพ → `missed` · ภาพ 08:31 ok, ตอน 09:04 → `ok` · ตอน 09:06 → `missed` (at = ภาพ 08:31) · not_visible ตอน 09:01, ตอน 09:10 → `not_visible` · `capable:false` → `unsupported` · นอกเวลา 20:00 ภาพ 17:01 ok → `ok` · วันหยุดใน `holidays` → ไม่ `missed`
  - `validateShotBody`: JPEG 3 ไบต์แรก `FF D8 FF` + `image/jpeg` → ok · PNG magic → 422 · 150 KB + 1 → 413 · `application/json` `{"status":"not_visible"}` → ok/not_visible · `{"status":"ok"}` แบบ JSON → 422 · JSON เสีย → 400
  - **round-trip (กันบั๊กแบบชุด C — ค่าที่ฝั่งผลิตส่งจริงต้องผ่านฝั่งรับจริง):** ทุกค่าใน `["data:image/jpeg;base64," + <base64 ของไบต์ FF D8 FF E0 00 10…>, "not_visible", "error:IllegalArgumentException", "error:unsupported", "error:timeout", 42, ""]` → `parseCaptureResult` → `shotRequest` → `validateShotBody(contentType, bytes ของ body)` ต้อง `ok: true` ทุกค่า และ status ตรงกับ kind (ไม่ใช่ ok → `not_visible`/`error`) · แล้วส่ง status ที่ได้เข้า `shotView` ต้องไม่โยน

- [ ] **Step 2: รันให้ล้ม** — `npx tsx --test src/lib/signage/shot.pure.test.ts` → FAIL (ไม่มีโมดูล)
- [ ] **Step 3: เขียน `shot.pure.ts` ตาม Interfaces** — ชั่วโมง/วันไทยใช้ `Intl.DateTimeFormat` + `timeZone: "Asia/Bangkok"` แบบเดียวกับ `signage.pure.ts` (ถ้า `thParts` ไม่ได้ export ให้ export แล้วใช้ ห้ามเขียนซ้ำ) · base64 ถอดด้วย `atob` (มีทั้ง Node 18+ และเบราว์เซอร์)
- [ ] **Step 4: รันให้ผ่าน** — คำสั่งเดิม และ `TZ=UTC npx tsx --test src/lib/signage/shot.pure.test.ts` → PASS
- [ ] **Step 5: commit** — `feat(signage): ตรรกะภาพหน้าจอ (ชุด D)`

### Task 2: ฐานข้อมูล + API รับภาพ + คำสั่งถ่าย + ลบตามจอ

**Files:**
- Create: `prisma/migrations/20261028220000_signage_screen_shot/migration.sql`
- Modify: `prisma/schema.prisma` (model `SignageScreen` ~บรรทัด 5727)
- Create: `src/app/api/signage/shot/route.ts`
- Modify: `src/proxy.ts:126` (regex allowlist เพิ่ม `shot`)
- Modify: `src/lib/signage/signage-server.ts` (`CachedManifest`/select/return + `Manifest` type: `shotAt`)
- Modify: `src/lib/actions/signage.ts` (`requestScreenShot`, ล้างใน `unpairScreen` / `deleteScreen` / relink ใน `claimPairing`)

**Interfaces:**
- Consumes: `validateShotBody`, `shotPathFor`, `ShotStatus` (Task 1)
- Produces:
  - คอลัมน์ `shotAt DateTime? @map("shot_at")` · `shotStatus String? @map("shot_status") @db.VarChar(16)` · `shotPath String? @map("shot_path")` · `shotRequestedAt DateTime? @map("shot_requested_at")`
  - manifest JSON เพิ่ม `shotAt: string | null` (ISO ของ `shotRequestedAt`)
  - `requestScreenShot(id: number): Promise<Result>` ใน `src/lib/actions/signage.ts`
  - `POST /api/signage/shot` — 204 รับแล้ว · 400/413/422 body เสีย · 401 ไม่ได้ผูก · 429 ถี่เกิน · 503 อัปโหลดล้ม

- [ ] **Step 1: migration** — `ALTER TABLE signage_screens ADD COLUMN shot_at timestamptz, ADD COLUMN shot_status varchar(16), ADD COLUMN shot_path text, ADD COLUMN shot_requested_at timestamptz;` + แก้ schema (คอมเมนต์ `///` ภาษาไทยแบบคอลัมน์ข้างเคียง) → `npx prisma migrate deploy` → `npx prisma generate` (ปิด dev server ก่อน ไม่งั้น EPERM)
- [ ] **Step 2: route** — ลำดับ: `screenFromBearer` → อ่าน `request.arrayBuffer()` → `validateShotBody(request.headers.get("content-type"), bytes)` → อ่าน `shotAt, shotPath` ของจอ ถ้า `shotAt` > now − 20 วิ → 429 → (ok) อัปโหลด `shotPathFor(id, Date.now())` ด้วย `createAdminClient().storage.from(MEDIA_BUCKET).upload(path, bytes, { contentType: "image/jpeg", upsert: false })` ล้ม → 503 → `update` `{ shotAt: now, shotStatus, shotPath: <ใหม่ หรือคงเดิมเมื่อไม่ ok> }` → ถ้า ok และมี path เก่า → `remove([old])` (catch เงียบ) → `scheduleRefresh("signage")` → 204 · ไม่ `updateTag`/`revalidateTag`
- [ ] **Step 3: manifest** — `select` เพิ่ม `shotRequestedAt`, `CachedManifest.shotAt = …toISOString() ?? null`, ส่งออกใน manifest เหมือน `reloadAt` (ETag เปลี่ยนเองเพราะ `...base` อยู่ใน `computeManifestEtag` — ตรวจว่าจริง)
- [ ] **Step 4: action + ล้าง** — `requestScreenShot` คัดลอกโครง `requestScreenReload` (ข้อความ audit `สั่งถ่ายภาพหน้าจอ "<ชื่อ>"`) · `unpairScreen`, `deleteScreen`, relink ใน `claimPairing`: ตั้ง 4 คอลัมน์เป็น null และ `removeObjects([cur.shotPath])` หลัง transaction
- [ ] **Step 5: ตรวจ** — `NODE_OPTIONS=--max-old-space-size=6144 npx tsc --noEmit` ผ่าน · `npm test` ผ่าน (มีเทสต์ที่ตรวจ allowlist ของ proxy หรือ manifest อยู่แล้ว ให้เพิ่มกรณี `shot`)
- [ ] **Step 6: commit** — `feat(signage): API รับภาพหน้าจอ + คำสั่งถ่ายใหม่ + ลบภาพตามจอ`

### Task 3: หน้าเล่น `/tv` สั่งถ่ายและส่งผล

**Files:**
- Modify: `src/app/tv/tv-player.tsx` (type `SemedTvBridge` บรรทัด 35, `applyManifest` ~430, `beat` ~508, จังหวะ 30 วิที่เช็กกฎเวลาฉาย ~249)

**Interfaces:**
- Consumes: `parseCaptureResult`, `shotRequest`, `shotDue`, `shouldShootOnRequest` (Task 1) · manifest `shotAt`, `hours`, `screen.id` (Task 2)
- Produces: beat `info.shotCapable: boolean` (Task 4 อ่าน)

- [ ] **Step 1:** `SemedTvBridge` เพิ่ม `capture?: (id: string) => unknown; canCapture?: () => unknown` · `shotCapable = typeof bridge()?.capture === "function"` ใส่ใน `info` ของ beat
- [ ] **Step 2:** ตัวรับผล: `window.__semedShot = (id, value) => resolve ของ id นั้น` · `captureShot(): Promise<CaptureResult>` สร้าง id สุ่ม เรียก `bridge().capture(id)` รอผล ≤ 10 วิ (เกิน = `parseCaptureResult("error:timeout")`)
- [ ] **Step 3:** `sendShot(reason)` — กันซ้อน (flag) → `captureShot` → `shotRequest` → `fetchT("/api/signage/shot", { method: "POST", headers: { Authorization, "Content-Type" }, body })` · 401 → `resetToPairing` · อื่น ๆ ไม่ลองซ้ำ
- [ ] **Step 4:** รอบอัตโนมัติ: ในจังหวะ 30 วิ ถ้า `shotCapable && manifest` → `shotDue({ now: เวลาเซิร์ฟเวอร์ (Date.now() + clockOffset), hours: manifest.hours, lastHourKey: lsGet("semed-tv-shot-hour"), screenId: manifest.screen.id })` ได้ key → `lsSet` ก่อนแล้ว `sendShot` · คำสั่ง: ใน `applyManifest` (หลังเช็ก reload) `shouldShootOnRequest(m.shotAt, lsGet("semed-tv-shot-req"))` → `lsSet` ก่อนแล้ว `sendShot`
- [ ] **Step 5:** `resetToPairing` ล้าง 2 คีย์ localStorage ข้างบน · `tsc` + `npm test` ผ่าน
- [ ] **Step 6: commit** — `feat(signage): หน้าเล่นถ่ายภาพหน้าจอทุกชั่วโมงและตามคำสั่ง`

### Task 4: หลังบ้าน — ภาพบนการ์ดจอและหน้าต่างจอ

**Files:**
- Modify: `src/lib/signage/signage-load.ts` (type `SignageScreenRow` + map ~127 + `getSignedUrls`)
- Modify: `src/components/signage/nx-signage.tsx` (`Tile` บรรทัด 401–423)
- Modify: `src/components/signage/signage-screen-dialog.tsx` (บนสุดของฟอร์ม ~142)
- Modify: `src/components/signage/nx-signage.css` (คัดลอกบล็อก "ของใหม่" จาก `docs/mockups/signage-snapshot.src.html`: `.nxsn-glass.shot`, `.nxsn-shott`, `.nxsn-glass.warn`, `.nxsn-shotn`, `.nxsn-shot …`)

**Interfaces:**
- Consumes: `shotView`, `ShotStatus` (Task 1) · คอลัมน์ + `requestScreenShot` (Task 2) · `info.shotCapable` (Task 3)
- Produces: `SignageScreenRow` เพิ่ม `shotAt: string | null; shotStatus: ShotStatus | null; shotUrl: string | null; shotCapable: boolean`

- [ ] **Step 1:** loader: เซ็น `shotPath` รวมในชุด `getSignedUrls` เดิม · `shotCapable` = `lastInfo.shotCapable === true`
- [ ] **Step 2:** `Tile`: คิด `shotView({ capable, shotAt, shotStatus, hours: s.hours, holidays, now: new Date(data.nowISO) })` (วันหยุดใช้ชุดที่ loader มีอยู่ — ถ้ายังไม่ส่งลง client ให้เพิ่ม `holidays: string[]` ใน `SignagePageData`) → `ok` = `.nxsn-glass.shot` + ป้าย `.nxsn-shott` (ไอคอนกล้อง + `HH:MM`) · `not_visible` = `.nxsn-glass.warn` "แอปไม่ได้อยู่บนจอ" + `.nxsn-shotn` "มีแอปอื่นเปิดทับ" · `missed` = `.nxsn-glass.off` "ไม่ได้รับภาพ รอบ HH:00" · `unsupported`/`none` = ภาพย่อตามผังแบบเดิม (`unsupported` เพิ่มบรรทัด "ถ่ายภาพไม่ได้ · ภาพย่อตามผัง") · จอสถานะ `off`/`guest` คงแบบเดิมเมื่อไม่มีภาพ
- [ ] **Step 3:** หน้าต่างจอ: `<figure className="nxsn-shot">` ข้อความตาม mockup ทั้ง 4 แบบ · ปุ่ม "ถ่ายใหม่ตอนนี้" (`can.update && s.paired && s.shotCapable`) → `requestScreenShot` → ข้อความ "กำลังรอภาพจากจอ…" จนกว่า `s.shotAt > เวลาที่กด` (props ใหม่มาทาง `RealtimeRefresh` ที่หน้ามีอยู่แล้ว) หรือ 30 วิ → toast/ข้อความ "จอไม่ตอบ — ทีวีอาจปิดอยู่" แล้วปุ่มกลับมา · ห้ามตั้งชื่อตัวแปรชน DOM global (`status`, `name`)
- [ ] **Step 4:** `tsc` + `npm test` (รวม `ui-conventions.test.ts`) ผ่าน · `npx next build` ไม่ต้อง (ไม่แตะฟอนต์)
- [ ] **Step 5: commit** — `feat(signage): ภาพหน้าจอจริงบนผนังจอและหน้าต่างจอ`

### Task 5: แอป Android 0.3.0

**Files:**
- Modify: `android/signage-tv/src/th/co/semed/signage/MainActivity.java` (`Bridge` บรรทัด 222)
- Modify: `android/signage-tv/AndroidManifest.xml` (versionCode 8, versionName 0.3.0)
- Modify: `android/signage-tv/README.md` (สิ่งที่แอปทำ + สถานะการทดสอบ)
- Modify: `public/tv.apk` · `src/lib/signage/apk.ts` (`version: "0.3.0"`, `bytes` ตามไฟล์จริง, `date: "2026-10-28"`)

**Interfaces:**
- Produces: `SemedTV.capture(String id)` (ผลส่งกลับทาง `window.__semedShot(id, value)` รูปแบบตาม `parseCaptureResult` ของ Task 1) · `SemedTV.canCapture()` คืน `true`

- [ ] **Step 1:** `capture`: post ไป main handler → ถ้า `!visible || !hasWindowFocus()` ส่ง `"not_visible"` · `Build.VERSION.SDK_INT < 26` ส่ง `"error:unsupported"` · ไม่งั้น `PixelCopy.request(getWindow(), bitmap(decorView w×h), listener, handler)` → สำเร็จ: `Bitmap.createScaledBitmap` กว้าง 480 → `compress(JPEG, 70)` → `Base64.NO_WRAP` → `"data:image/jpeg;base64,"+…` · ไม่สำเร็จ: `"error:pixelcopy_<code>"` · exception: `"error:"+e.getClass().getSimpleName()` · ส่งกลับด้วย `web.evaluateJavascript("window.__semedShot&&window.__semedShot(" + JSONObject.quote(id) + "," + JSONObject.quote(value) + ")", null)`
- [ ] **Step 2:** bump versions → `bash android/signage-tv/build.sh` สำเร็จ · คัดลอกเป็น `public/tv.apk` · แก้ `apk.ts`
- [ ] **Step 3:** ติดตั้งบน TCL: `MSYS_NO_PATHCONV=1 ~/.semed-android/platform-tools/adb.exe -s 192.168.1.143:5555 install -r public/tv.apk` → `adb shell cmd appops write-settings` → หน้าเล่นขึ้น (`dumpsys window | grep mCurrentFocus` = MainActivity)
- [ ] **Step 4: commit** — `feat(signage-tv): แอป 0.3.0 ถ่ายภาพหน้าต่างหน้าเล่นด้วย PixelCopy`

### Task 6: deploy + ทดสอบบน production กับทีวีจริง + handoff

- [ ] **Step 1:** `git log origin/main..HEAD` (ขั้นแยก) → push เฉพาะคอมมิตของตัวเอง → รอ Vercel (`gh api repos/Ratchanon-ransomware/Inventory-SEMed-IT/commits/<sha>/status`)
- [ ] **Step 2: ทีวี TCL** (หน้าเล่นได้โค้ดใหม่เมื่อสั่งรีโหลดจอจาก `/signage`): สั่งรีโหลด → beat ถัดไป `lastInfo.shotCapable = true` · กด "ถ่ายใหม่ตอนนี้" → ภาพขึ้น ≤ 10 วิ เทียบกับ `adb exec-out screencap -p` · ลงสื่อคลิปทดสอบ `[TEST-CLAUDE-ลบได้]` เฉพาะจอนี้ → ภาพมีเฟรมคลิป · `adb shell input keyevent KEYCODE_HOME` → ถ่ายใหม่ → "แอปไม่ได้อยู่บนจอ" · กลับหน้าเล่น · รอรอบชั่วโมงหนึ่งรอบ (ภาพใหม่ตอน HH:00 + 37 วิ×id) · ใน Storage มีไฟล์ `signage/shots/3-*` ไฟล์เดียว
- [ ] **Step 3: หลังบ้าน:** ผนังจอ + หน้าต่างจอ 6 ขนาดจอ · กดถ่ายใหม่กับจอทดสอบในแท็บ `/tv` ของเบราว์เซอร์ (ไม่มีแอป) → ขึ้น "ถ่ายภาพไม่ได้" ไม่มีปุ่ม · นับแถว audit ของ `requestScreenShot` · ลบข้อมูลทดสอบให้นับแถวเท่าตั้งต้น (สื่อ ไฟล์ Storage รวมภาพย่อ)
- [ ] **Step 4:** แก้ `docs/handoff-signage.md`: ชุด D ลงแล้ว + สิ่งที่ยังไม่ได้ทดสอบ + ปัญหาที่เจอระหว่างทำ → เพิ่มเป็นรายการใน "ทางเลือก B — รอบรวมงานค้าง" (ผู้ใช้สั่ง) · แก้บรรทัดสัญญาณในตาราง CLAUDE.md (ชุด D) · commit + push
