# จอประชาสัมพันธ์ ชุด D — ภาพย่อจากหน้าจอจริง

> 2569-10-28 · ผู้ใช้อนุมัติแบบในแชตและ mockup แล้ว · mockup: `docs/mockups/signage-snapshot.src.html` (Artifact https://claude.ai/artifact/X2dhrui7UGzna8rs6QJPvK)

## เป้าหมาย

ดูภาพย่อแล้วรู้ว่าจอแต่ละเครื่องที่คลินิก "ยังเปิดคลิป/โปสเตอร์นี้อยู่จริง" — เห็นพิกเซลที่ออกจอ ไม่ใช่แค่ที่หน้าเล่นรายงานว่าเล่น (สัญญาณชีพ `lastMediaId` และรายงานชุด C มีอยู่แล้ว)

ไม่ใช่เป้าหมาย: เก็บภาพย้อนหลัง · ใช้เป็นหลักฐานในใบยืนยันการออกอากาศ · แจ้งเตือนเมื่อแอปไม่ได้อยู่บนจอ (จดไว้พิจารณาในรอบรวมงานค้าง)

## สิ่งที่ผู้ใช้ตัดสินแล้ว

| เรื่อง | ตัดสิน |
|---|---|
| เก็บแค่ไหน | ภาพล่าสุดภาพเดียวต่อจอ เขียนทับทุกรอบ ไม่เก็บประวัติ |
| ขนาด | ภาพย่อพอดูออกว่าเป็นสื่อไหน — JPEG กว้าง 480px (วัดจริง 7–17 KB) |
| รอบอัตโนมัติ | ทุกชั่วโมง เฉพาะเวลาเปิดจอ |
| ถ่ายตามสั่ง | มีปุ่ม "ถ่ายใหม่ตอนนี้" ในหน้าต่างจอ |
| วิธีถ่าย | แบบ A: แอป Android ถ่ายหน้าต่างของตัวเองด้วย `PixelCopy` (ไม่ใช่หน้าเว็บวาดภาพเอง) |
| หน้าตา | แบบ A ใน mockup: ภาพจริงแทนภาพย่อบนการ์ดจอ + ป้ายเวลา · หน้าต่างจอมีภาพใหญ่บนสุด + ปุ่มถ่ายใหม่ |

## ผลทดลองบน TCL G13 (Android 14) — 2569-10-28

APK ทดลอง (ทิ้งแล้ว ทีวีกลับเป็น 0.2.1):
- `PixelCopy.request(window, …)` ได้ภาพตรงกับ `adb screencap` ทั้งจอพัก ข้อความไทย และ **คลิปวิดีโอ** · ใช้เวลา 0.35–1.4 วิ · ขนาดหน้าต่าง 1280×720
- `View.draw(canvas)` ได้ข้อความแต่ **คลิปหายเป็นสีพื้น** → ห้ามใช้
- กด HOME ให้หน้าหลักของทีวีทับ: รอบแรกหลังถูกทับ `PixelCopy` ยัง "สำเร็จ" แต่เป็นภาพค้าง · รอบต่อไปโยน `IllegalArgumentException: Window doesn't have a backing surface!` → **ถ่ายเฉพาะเมื่อ `visible && hasWindowFocus()`** นอกนั้นตอบ `not_visible`

## การไหลของข้อมูล

```
แอป 0.3.0 ─ SemedTV.capture(id) ─▶ PixelCopy → JPEG 480px → window.__semedShot(id, dataUrl | "not_visible" | "error:…")
                                   ▲                                         │
หน้าเล่น /tv ── ถึงรอบ/มีคำสั่ง ─────┘                                         ▼
                                              POST /api/signage/shot (Bearer token ของจอ)
                                                        │
                       Storage signage/shots/<screenId>-<ms>.jpg (ไฟล์เดียวต่อจอ) + SignageScreen.shotAt/shotStatus
                                                        │
                       /signage (ผนังจอ + หน้าต่างจอ) อ่านพร้อม URL เซ็น
```

แอปไม่ถือ token และไม่ยิงเน็ตเอง (คงหลัก "แอปบาง ตรรกะอยู่บนเว็บ" ของ README)

## ส่วนประกอบ

### 1. แอป Android 0.3.0 (`android/signage-tv/`)

- `Bridge.capture(String id)`: ถ้า `!visible || !hasWindowFocus()` → เรียก JS กลับด้วย `"not_visible"` ทันที · ไม่งั้น `PixelCopy` ทั้งหน้าต่าง (ใน handler ของ main looper) → ย่อกว้าง 480px คงสัดส่วน → JPEG quality 70 → base64 `data:image/jpeg;base64,…` → `web.evaluateJavascript("window.__semedShot(<id>, <ผล>)")` · ผิดพลาด = `"error:<ชื่อ exception>"`
- Android < 8 (ไม่มี `PixelCopy.request(Window…)`) ตอบ `"error:unsupported"`
- `Bridge.canCapture()` คืน `true` — หน้าเล่นใช้ตรวจว่ามีความสามารถนี้ (แอปรุ่นเก่าไม่มีเมธอด)
- versionCode 8 · versionName/`VERSION` 0.3.0 · ห้าม lambda (ใช้ anonymous class) · `public/tv.apk` + `src/lib/signage/apk.ts`
- ภาพที่ได้ = เนื้อหาหน้าต่างของแอปเราเท่านั้น (ไม่รวมแอปอื่น) — ถ่ายภาพทั้งจอต้องใช้ MediaProjection ซึ่งถามผู้ใช้ทุกครั้ง ใช้แบบไม่มีคนเฝ้าไม่ได้

### 2. หน้าเล่น `/tv`

- **รอบอัตโนมัติ**: ตรวจทุก 30 วิ (จังหวะเดียวกับเช็กกฎเวลาฉาย) ถ้าชั่วโมงไทยปัจจุบันยังไม่ได้ถ่าย และ `isOpenNow(hours, now, ไม่มีวันหยุด)` ของ manifest และผ่านนาทีที่สุ่มไว้ต่อชั่วโมง (0–2 นาที กันทุกจอยิงพร้อมกัน) → ถ่าย · จำชั่วโมงที่ถ่ายแล้วใน localStorage `semed-tv-shot-hour` (รีโหลดไม่ถ่ายซ้ำ)
  - วันหยุดองค์กร: หน้าเล่นไม่รู้วันหยุด ถ้าทีวีเปิดในวันหยุดก็ถ่าย (ไม่เสียหาย ภาพเดียวเขียนทับ)
- **ตามสั่ง**: manifest มี `shotAt` (ISO ของ `shotRequestedAt`) · ต่างจาก localStorage `semed-tv-shot-req` → จำค่าก่อนแล้วถ่าย (กลไกเดียวกับ `reloadAt`/`shouldReload`)
- ไม่มีสะพาน หรือไม่มี `capture` → ไม่ถ่าย · รายงาน `shotCapable: true|false` ใน `info` ของสัญญาณชีพ
- ส่งผล: `ok` → `POST /api/signage/shot` body เป็นไบต์ JPEG (`Content-Type: image/jpeg`) · `not_visible`/`error` → body JSON `{ status }` · ล้มเหลวทางเน็ต = ไม่ลองซ้ำ (รอรอบถัดไป)
- ตรรกะตัดสินรอบอยู่ในไฟล์ pure ใหม่ `src/lib/signage/tv-shot.pure.ts` (มีเทสต์) — `tv-player.tsx` แค่ต่อสาย

### 3. API `POST /api/signage/shot`

- ยืนยันตัวด้วย `screenFromBearer` · เพิ่ม `shot` ใน regex allowlist ของ `src/proxy.ts`
- ภาพ: ต้องขึ้นต้นด้วย `FF D8 FF` และ ≤ 150 KB · ไม่ผ่าน = 422
- จำกัดถี่: รับเมื่อ `shotAt` เดิมห่าง ≥ 20 วิ (updateMany แบบมีเงื่อนไขเหมือน beat) ไม่งั้น 429
- `ok`: อัปโหลด `signage/shots/<screenId>-<ms>.jpg` (ชื่อใหม่ทุกครั้ง — CDN ของ Supabase แคช path เดิม เขียนทับแล้วอาจได้ภาพเก่า, ถัง `asset-media`) แล้วตั้ง `shotAt = now, shotStatus = "ok", shotPath` และลบไฟล์เก่า · อัปโหลดล้ม = 503 ไม่แตะคอลัมน์
- `not_visible`/`error`: ตั้ง `shotAt = now, shotStatus` ไม่แตะไฟล์
- ไม่ revalidate แคชของ manifest · เรียก `scheduleRefresh("signage")` (หัวข้อมีอยู่แล้วใน `src/lib/realtime/topics.ts`) — ถ้ามีคนเปิด `/signage` อยู่ ภาพใหม่ขึ้นเอง

### 4. ฐานข้อมูล (migration เดียว เพิ่มคอลัมน์ใน `signage_screens`)

| คอลัมน์ | ชนิด | ความหมาย |
|---|---|---|
| `shot_at` | timestamptz null | เวลาที่จอส่งผลถ่ายครั้งล่าสุด |
| `shot_status` | varchar(16) null | `ok` · `not_visible` · `error` |
| `shot_path` | text null | ไฟล์ภาพล่าสุด (เปลี่ยนชื่อทุกครั้ง) |
| `shot_requested_at` | timestamptz null | กด "ถ่ายใหม่ตอนนี้" ล่าสุด |

ไม่มีตารางใหม่ (ไม่ต้องแก้ `backup-tables.ts`) 

### 5. action `requestScreenShot(id)` (`src/lib/actions/signage.ts`)

ตามแบบ `requestScreenReload`: `requireCap("signage:update")` · จอต้องผูกแล้ว · ตั้ง `shotRequestedAt` · `logAudit` · `publish()` (revalidate manifest + สัญญาณเรียลไทม์ จอได้คำสั่งใน ~5 วิ)

### 6. หลังบ้าน `/signage`

- `signage-load.ts` เพิ่ม `shotAt`, `shotStatus`, `shotCapable` (จาก `lastInfo`) และ `shotUrl` (URL เซ็นของไฟล์ เฉพาะ `ok`) — ถ้าข้อมูลหน้าอยู่ใน `unstable_cache` ต้องเซ็นนอกแคชหรือให้อายุ URL ยาวกว่าแคช (ตรวจตอนทำแผน)
- สถานะที่แสดง คิดใน pure `shotView(screen, now, hours)`:
  - `ok` — มีภาพ และ `shotAt` ไม่เก่ากว่ารอบที่ควรมีล่าสุด (ต้นชั่วโมงล่าสุดในเวลาเปิด + ผ่อน 5 นาที)
  - `not_visible` — ผลล่าสุดเป็น not_visible
  - `missed` — ควรได้ภาพรอบล่าสุดแต่ไม่ได้ (ทีวีปิด/ออฟไลน์) → ไม่แสดงภาพเก่า บอกเวลาภาพล่าสุดที่ได้
  - `unsupported` — ไม่มี `shotCapable` (เบราว์เซอร์/แอปเก่า) → ภาพย่อตามผังแบบเดิม + "ถ่ายภาพไม่ได้"
  - นอกเวลาเปิดจอ/จอปิดตามเวลา: แสดงภาพล่าสุดของวันพร้อมเวลา (ไม่ถือว่าขาด)
- การ์ดจอ (`Tile`): ตามแบบ A — `.nxsn-glass.shot` + ป้ายเวลา `.nxsn-shott` · แถบลายส้ม "แอปไม่ได้อยู่บนจอ" · "ไม่ได้รับภาพ รอบ HH:00"
- หน้าต่างจอ: `<figure class="nxsn-shot">` บนสุด (ภาพ/ข้อความสถานะ + เวลา + "ผ่านมากี่นาที") + ปุ่ม "ถ่ายใหม่ตอนนี้" (ต้องมี `signage:update` และจอรองรับ) → ขึ้น "กำลังรอภาพจากจอ…" จนกว่า `shotAt` ใหม่กว่าเวลาที่กด (มาทางเรียลไทม์) หรือครบ 30 วิแล้วขึ้น "จอไม่ตอบ — ทีวีอาจปิดอยู่"

### 7. ลบตามจอ

- ลบจอ (`deleteScreen`) และยกเลิกผูก (`unpairScreen`) → ลบไฟล์ใน `shotPath` + ล้าง 3 คอลัมน์ · ผูกอุปกรณ์ใหม่ (`claimPairing` แบบ relink) → ล้างเช่นกัน (ภาพเป็นของทีวีเครื่องเก่า)
- งานรายวันไม่ต้องแก้ (กวาดเฉพาะ `signage/media/`, `signage/logos/`) — **ห้ามเพิ่ม `signage/shots/` เข้า `ORPHAN_PREFIXES`** โดยไม่นับไฟล์ของจอที่ยังอยู่เป็น "ใช้อยู่"

## ข้อผิดพลาดและขอบเขต

- ทีวี standby: เน็ตถูกตัด → ไม่มีผลส่งมา → หลังบ้านขึ้น `missed`
- หน้าเว็บถูกซ่อน (แอปอื่นทับ): timer ถูกหน่วงเหลือ ~1 ครั้ง/นาที ยังทันรอบชั่วโมง → ส่ง `not_visible`
- ภาพเป็นความลับระดับเดียวกับสื่อ (ถังเดียวกัน เข้าผ่าน URL เซ็นเท่านั้น) · โหมดแขกเป็น iframe เว็บภายนอก — ภาพจะมีหน้าเว็บนั้นด้วย (ยอมรับได้)
- ผลจริงเทียบ `PixelCopy` บนทีวีรุ่นอื่น/กล่อง Android ยังไม่รู้ (ทดสอบเฉพาะ TCL G13)

## การทดสอบ

- เทสต์ pure (เขียนให้ล้มก่อน): รอบอัตโนมัติ (ชั่วโมงไทย, เวลาเปิด, นาทีสุ่ม, ไม่ถ่ายซ้ำในชั่วโมงเดียว, ข้ามเที่ยงคืน) · คำสั่งถ่ายตามสั่ง · ตรวจ body ของ API (magic bytes, ขนาด, status) · `shotView` ทุกสถานะ รวมขอบต้นชั่วโมง+5 นาที · ผ่านทั้ง `npm test` และ `TZ=UTC npm test`
- ทีวี TCL จริงผ่าน adb: ติดตั้ง 0.3.0 → รอบอัตโนมัติ → ปุ่มถ่ายใหม่ (≤10 วิ) → กด HOME แล้วถ่าย = `not_visible` → คลิปขึ้นในภาพ → standby แล้วรอบถัดไป = `missed`
- production: นับแถว audit · ลบจอทดสอบแล้วไฟล์หาย · หน้าจอ 6 ขนาด

## งานที่ส่งต่อรอบรวมงานค้าง (B)

ปัญหาที่เจอระหว่างทำชุด D ให้เพิ่มเป็นรายการใน "▶ เริ่มที่นี่" ของ `docs/handoff-signage.md` (ผู้ใช้สั่ง 2569-10-28)
