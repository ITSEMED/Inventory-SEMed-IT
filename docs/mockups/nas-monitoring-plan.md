# แผน: ติดตามสถานะ Synology NAS + เครื่องคำนวณ RAID / Backup (ฉบับที่ 2 — หลังรีวิว)

## Context

ผู้ใช้มี Synology **RS1221RP+** (rack 8 ช่อง, DSM 7) อยากเห็นในเว็บว่าใส่ดิสก์กี่ลูก ลูกละกี่ TB ใช้/เหลือเท่าไหร่ ทำ RAID อะไร
และให้เตือนเมื่อพื้นที่เหลือต่ำกว่า 2TB จากเว็บตัวอย่าง (webappwebsite.com/raid-calculator) ผู้ใช้เลือกเอาครบ 4 ส่วน:
ภาพ NAS แสดงสถานะจริงรายช่อง (2 มิติ), พยากรณ์วันที่พื้นที่จะเต็ม, เครื่องคำนวณ Backup, เครื่องคำนวณ RAID + จำลองดิสก์พัง

ข้อจำกัด 2 ข้อที่กำหนดสถาปัตยกรรม:
- เว็บอยู่บน Vercel เรียกเข้า LAN ไม่ได้
- **NAS ออกอินเทอร์เน็ตไม่ได้** (ผู้ใช้ยืนยัน) → ต้องมีเครื่องใน LAN เป็นตัวส่งต่อ = เครื่องผู้ใช้ที่เปิดตลอด

## การตัดสินใจหลัก

**1. เส้นทางข้อมูล: NAS เขียนไฟล์ → เครื่องผู้ใช้อ่านแล้วส่งขึ้นเว็บ** (ตอบคำถาม "เอาอันไหนดี")
- บน NAS: Task Scheduler ของ DSM รันสคริปต์ (root) ทุกชั่วโมง ใช้ `synowebapi` ดึง `load_info` + ข้อมูลเครื่อง เขียนเป็น JSON ลงโฟลเดอร์แชร์เฉพาะ เช่น `\\NAS\nas-status\status.json`
- บนเครื่องผู้ใช้: Scheduled Task อ่านไฟล์นั้นด้วย**บัญชี NAS แบบอ่านอย่างเดียวที่เห็นแค่โฟลเดอร์นี้** แล้ว POST ขึ้นเว็บ
- ผล: **ไม่มีรหัสผ่านแอดมินของ NAS เก็บที่ไหนเลย** ถ้าบัญชีอ่านอย่างเดียวหลุด เสียหายแค่ไฟล์สถานะ
- ทางสำรอง (ถ้า `synowebapi` ใช้ไม่ได้บนเครื่องจริง): เครื่องผู้ใช้เรียก DSM Web API เองด้วยบัญชีแอดมินแยก ตามที่ผู้ใช้เลือกไว้เดิม พร้อมข้อป้องกันในหัวข้อ "สคริปต์" ด้านล่าง

**2. ส่งข้อมูลดิบของ DSM ขึ้นมา แล้วแปลงที่ฝั่งเว็บ** (`src/lib/nas/dsm-map.ts`) — ชื่อฟิลด์ไม่ตรงก็แก้แล้ว deploy ได้ ไม่ต้องแตะสคริปต์ และเทสต์กับข้อมูลจริงได้
เว็บเก็บ payload ล่าสุดไว้ด้วย เพื่อ "แปลงซ้ำ" ได้หลังแก้ตัวแปลง

**3. หน่วย:** เก็บเป็นจำนวนเต็ม **GiB** (bytes ÷ 2³⁰) ไม่ใช้ BigInt · เกณฑ์ 2TB = 2048 ตรงกับที่ DSM แสดง ·
ป้ายขนาดดิสก์บนช่องใช้ TB ตามฉลาก (ดิสก์ "16TB" = 14.55 TiB) · คำนวณ `freeGb` จาก bytes ไม่ใช่จากเลขที่ปัดแล้วสองตัว

**4. ไม่เพิ่ม cron, ไม่เพิ่มสิทธิ์ใหม่** — หน้า NAS ใช้ `network:*` ที่มีอยู่ · เครื่องคำนวณเปิดให้ทุกคนที่ล็อกอิน

## หน้าตาเมนู

**ตำแหน่งในเมนู**
- กลุ่มโครงสร้างพื้นฐาน: เพิ่ม **"NAS — สถานะที่เก็บข้อมูล"** → `/network/nas` (ต่อจาก Rack & Port Mapping)
- กลุ่ม "เครื่องมือ IT": เพิ่ม **"คำนวณ RAID"** → `/tools/raid-calculator` และ **"คำนวณพื้นที่ Backup"** → `/tools/backup-calculator`

**หน้า `/network/nas`** (ผู้ใช้เลือกแบบ "ภาพเครื่องเด่น อยู่บนสุด") เรียงบนลงล่าง:
```
NAS — RS1221RP+            รายงานล่าสุด 5 นาทีก่อน   [ตั้งค่า]
[ดิสก์ 6/8] [ความจุรวม 43 TB] [ใช้ไป 31 TB] [เหลือ 12 TB]      ← StatTile 4 ใบ (มือถือ 2 คอลัมน์)
┌ ภาพหน้าเครื่อง ────────────────────────────────────────┐
│ [1 16TB ปกติ] [2 16TB ปกติ] [3 16TB ปกติ] [4 16TB เตือน] │   ← กดช่องเพื่อดูรายละเอียดดิสก์
│ [5 16TB ปกติ] [6 16TB ปกติ] [7 ว่าง]      [8 ว่าง]       │
└────────────────────────────────────────────────────────┘
Storage Pool 1 · RAID 6 · ปกติ · ทนดิสก์พังได้ 2 ลูก
Volume 1  [██████████████░░░░░░] 72%   เหลือ 12 TB
          เกณฑ์เตือน 2 TB · คาดว่าแตะเกณฑ์ราว มี.ค. 2570
┌ กราฟการใช้พื้นที่ 90 วัน + เส้นพยากรณ์ ─────────────────┐
ตารางดิสก์: ช่อง | ยี่ห้อ/รุ่น | S/N | ขนาด | ชนิด | สุขภาพ | อุณหภูมิ | อยู่ใน pool
[เปิดในเครื่องคำนวณ RAID]   [คำนวณพื้นที่ Backup]
```
- ช่องดิสก์: เลขช่อง + ขนาด + **คำบอกสถานะ + ไอคอน** (ไม่ใช้สีอย่างเดียว) · เขียว=ปกติ เหลือง=เตือน แดง=เสีย ม่วง=กำลัง rebuild เส้นประ=ว่าง (ตาม DESIGN.md §1 ไม่ตั้งสีใหม่)
- มือถือ 360px: ภาพเครื่องย่อเป็น 4×2 ช่องเล็ก (เลข+ไอคอน) และตารางดิสก์เป็นการ์ดอัตโนมัติของ `DataTable` — ดูครบได้โดยไม่ต้องพึ่งภาพ (DESIGN.md §4 ข้อยกเว้นหน้าเชิงพื้นที่)
- สถานะพิเศษ: ยังไม่เคยมีรายงาน → `EmptyState` พร้อมขั้นตอนติดตั้ง · ข้อมูลเก่าเกิน 24 ชม. → แถบเตือนบนสุด · ตัวแปลงล้มเหลว → แถบแจ้งพร้อมปุ่ม "แปลงซ้ำ"
- มี NAS หลายเครื่อง → แถบเลือกเครื่องด้านบน (`?nas=<id>`)

**หน้า `/tools/raid-calculator`** — ซ้าย: ภาพช่องตัวเดียวกับหน้า NAS (เลือกจำนวนช่อง 2–24, กดช่องเพื่อใส่/เปลี่ยนขนาดดิสก์), เลือกชนิด RAID, filesystem ·
ขวา: ใช้ได้จริง / ส่วนป้องกัน / ใช้ไม่ได้ (แถบสัดส่วน 3 ส่วน), ทนพังได้กี่ลูก · โหมดจำลอง: กดช่องให้ "พัง" แล้วบอกว่าข้อมูลยังอยู่ไหม · ปุ่ม "ใช้ดิสก์จาก NAS จริง"

**หน้า `/tools/backup-calculator`** — ซ้าย: ฟอร์ม 4 กลุ่มแบบเว็บตัวอย่าง (ข้อมูลต้นทาง / วิธี backup + การเก็บย้อนหลัง / การลดขนาด / ที่เก็บ) ·
ขวา: ขนาดที่ต้องใช้ + ตารางแยกที่มา (full/incremental/เผื่อเติบโต/พื้นที่ทำงาน) + คำแนะนำจำนวนและขนาดดิสก์ · ปุ่มเติมขนาดต้นทางจาก volume จริง · มือถือเรียงบนลงล่าง

## ขั้น 0 — พิสูจน์กับเครื่องจริงก่อนเขียนโค้ด

1. ผู้ใช้บอก IP ของ NAS และเปิด SSH ชั่วคราว หรือวางคำสั่งทดลองใน Task Scheduler ให้
2. รัน `synowebapi --exec api=SYNO.Storage.CGI.Storage method=load_info version=1` → ได้ผลจริงไหม · ดูชนิด RAID ที่ใช้จริง (รุ่น rack อาจไม่มี SHR)
3. เก็บผลเป็น fixture `src/lib/nas/__fixtures__/rs1221-load-info.json` (ตัด S/N จริงออก) ใช้เขียน+เทสต์ตัวแปลง
4. ถ้าใช้ไม่ได้ → ไปทางสำรอง และตรวจว่ากลุ่ม administrators ไม่ถูกบังคับ 2FA

## เฟส 1 — รับและแสดงสถานะ (commit 1)

**ตาราง** (เขียน `migration.sql` เอง, timestamp หลัง `20261003110000_fmea_items`, ลูกทุกตาราง `onDelete: Cascade`)
- `NasDevice` — name, model, serial, dsmVersion, hostname, ipAddress, bayCount, temperatureC, `tokenHash` (unique), `lowSpaceThresholdGb` (2048), `assetId?` (unique, SetNull), `lastReportAt`, `collectedAt`, `health` (ok|degraded), `lastPayload Json`, `lastMapError`, `lastCollectorError`
- `NasDisk` — slot, vendor, model, serial, sizeGb, nominalTb, diskType, status, smartStatus, temperatureC, poolKey
- `NasPool` — key, name, raidType, status, sizeGb, usedGb
- `NasVolume` — key (unique ต่อ NAS), name, poolKey, fsType, status, sizeGb, usedGb, **`freeGb`, `isLowSpace`** (คำนวณตอนรับ — ให้กระดิ่งนับด้วย `count()` ธรรมดาได้)
- `NasVolumeSnapshot` — volumeId, `day` (วันตามปฏิทินไทย เก็บที่ UTC เที่ยงคืน), sizeGb, usedGb, unique(volumeId, day) · รายงานสุดท้ายของวันชนะ

**ช่องรับ** `src/app/api/nas/report/route.ts` (`runtime="nodejs"`, `maxDuration`)
- จำกัด IP ก่อน (`isAgentRateLimited`) → อ่าน body เป็นข้อความ เช็กยาว ≤512KB → Bearer token → sha256 → `NasDevice.tokenHash`
- ข้ามรายงานที่ `collectedAt` เก่ากว่าที่มีอยู่ (กัน replay/ไฟล์ค้าง)
- **ขั้นแรกเสมอ:** บันทึก `lastReportAt` + `lastPayload` (นอกธุรกรรมแปลง) → แล้วค่อยแปลง
- แปลงไม่ผ่าน หรือได้ดิสก์/volume 0 จาก payload ที่ไม่ว่าง → เก็บ `lastMapError` **ไม่ลบข้อมูลเดิม** (ไม่งั้นหน้าว่างและการเตือนหายเอง)
- ธุรกรรม `{ timeout: 15_000, maxWait: 5_000 }`: อ่านสถานะเดิม → ลบ-`createMany` disk/pool → upsert volume ด้วย key → upsert snapshot วันนี้
- `src/proxy.ts`: เพิ่ม `=== "/api/nas/report"` ใน allowlist

**หน้าและคอมโพเนนต์**
- `src/app/(main)/network/nas/{page,loading}.tsx` — ไม่ครอบ `unstable_cache` · เมนูใน `sidebar.tsx` (คอมมิตเดียวกับหน้า — `nav-coverage.test`)
- `src/components/storage/bay-panel.tsx` — div + token ของแอป (อยู่นอก `components/network/**` จึงใช้ซ้ำที่ `/tools` ได้; `.room-scope` ไม่ทับ token แล้ว)
- `StatTile` จาก `ui/stat-tile` (ไม่ใช่ตัวใน `network/hud-panel.tsx`), `DataTable`, `SectionCard`, `EmptyState`, แถบการใช้ตามแบบ `settings/storage/storage-view.tsx`
- `src/lib/format-capacity.ts` (สองโหมด: GiB ตาม DSM / TB ตามฉลาก)

**จัดการ** `src/lib/actions/nas.ts` — เพิ่ม NAS (token โชว์ครั้งเดียว), ออก token ใหม่, ตั้งเกณฑ์, ผูก Asset, ลบ, แปลง payload ล่าสุดซ้ำ ·
ทุก export `requireCap("network:*")` + `logAudit` + `updateTag("dashboard-alerts")` · ไดอะล็อกตาม DESIGN.md §7

**หน้าอุปกรณ์** `assets/item/[assetId]/page.tsx` — asset ที่ผูก NAS แสดงการ์ดสรุปย่อ + ลิงก์ (โหลดสองจังหวะแบบ `agentDevice`)

**Backup** — `nasDevices` + `nasVolumes` + `nasVolumeSnapshots` (ประวัติ 400 วันเติมกลับเองไม่ได้) ใน `src/lib/backup.ts` และ `prisma/restore-snapshot.ts`
(3 จุด: `INSERT_ORDER` หลัง `assets`, `MODELS`, `modelProp`) · ตัด `lastPayload` ออกตอน backup · disk/pool ไม่ backup (รายงานรอบถัดไปเติมเอง)

**สคริปต์** `scripts/nas-collector/`
- `nas-export.sh` (วางใน Task Scheduler ของ DSM, root, ทุกชั่วโมง) — `synowebapi` → เขียน `status.json` แบบ atomic (เขียนไฟล์ชั่วคราวแล้ว rename) พร้อม `collectedAt`
- `forward.ps1` (PowerShell 5.1, ASCII ล้วน) — อ่านไฟล์เป็น**ข้อความดิบ** ประกอบซองด้วยการต่อสตริง ส่งเป็น UTF-8 bytes (ไม่ผ่าน `ConvertTo-Json` ที่ตัดความลึก), TLS 1.2, ใบรับรองของเว็บตรวจตามปกติ
- `setup.ps1` (รันแบบ Administrator ครั้งเดียว) — Scheduled Task รันเป็น **SYSTEM** ทุกชั่วโมง + `-StartWhenAvailable` (ทำงานแม้ยังไม่มีใครล็อกอินหลัง restart) · ข้อมูลรับรองเข้ารหัสด้วย DPAPI ระดับเครื่อง + จำกัดสิทธิ์ไฟล์ให้ SYSTEM/Administrators
- เข้าโฟลเดอร์แชร์ไม่ได้เพราะรหัสผิด → เขียน lock file หยุดลองจนกว่าจะรัน setup ใหม่ (กัน DSM บล็อก IP เครื่องผู้ใช้) และยังส่ง `{ok:false, stage, code}` ขึ้นเว็บให้เห็นว่า "ตัวส่งยังอยู่ แต่อ่าน NAS ไม่ได้"
- ทางสำรอง (เรียก API ด้วยบัญชีแอดมิน): เพิ่ม — ยอมรับใบรับรอง self-signed เฉพาะ host ของ NAS ด้วย thumbprint ที่ปักตอน setup (callback แบบ `Add-Type`), รหัสผ่านส่งด้วย POST, logout ใน `finally`, ไม่ส่ง `_sid` ขึ้นเว็บ

## เฟส 2 — แจ้งเตือน (commit แยก)

| key | เงื่อนไข | entity | conditionParts |
|---|---|---|---|
| `nasLowSpace` (critical) | `isLowSpace` | `nas_volume` | ระดับ: ต่ำกว่าเกณฑ์ / ครึ่งเกณฑ์ / หนึ่งในสิบ (เลื่อนเตือนได้ แต่กลับมาเมื่อแย่ลง) |
| `nasDegraded` (critical) | `health = degraded` | `nas_device` | รายการ pool/ช่องที่ผิดปกติ (ลูกที่สองพังเตือนใหม่) |
| `nasOffline` (warning) | ไม่รายงานเกิน 24 ชม. (รวมที่ยังไม่เคยรายงานและสร้างเกิน 24 ชม.) | `nas_device` | วันที่รายงานล่าสุด |

ทั้งหมด `kind: "state"`, `redRule: "always"`, ทุก surface (ตัวส่งรันเป็น SYSTEM แล้ว การ restart ไม่ทำให้เตือนผิด)

จุดที่แก้: `alerts/registry.ts` (`AlertEntity` + key + 3 แถว) · `registry.test.ts` (เลข 38→41 สี่จุด) · `alerts.ts` (ชนิด `Alerts`, query แยกหลัง `Promise.all`, ใส่ใน `applyAcks`) ·
`alerts-board.tsx` · `alerts/page.tsx` · `today-board.tsx` + `today/page.tsx` · `dashboard/page.tsx` (เลือกหมวดด้วยมือ) · `actions/alerts.ts` (`getAlertPulse` + `getAlertSummary`) · digest/reaper ไม่ต้องแก้

**เตือนทันทีเข้า Discord** เมื่อสถานะ*เปลี่ยน* (เข้า/ออกจากพื้นที่ต่ำ, degraded/กลับปกติ) ผ่าน `postDiscord` ใน `after()` + `revalidateTag("dashboard-alerts", { expire: 0 })` ในกรณีเดียวกัน
— ตรวจก่อนว่า category ที่ไม่ได้ตั้งห้องเฉพาะไปลงช่องทางกลาง · "NAS เงียบ" ไม่มีเตือนทันที (ไม่มี cron) จะเห็นบนเว็บและใน digest รายวัน

## เฟส 3 — พยากรณ์ (commit 3)

- `src/lib/nas/forecast.ts` (pure + เทสต์): ถดถอยเทียบ**วันที่จริง** แบบ Theil–Sen (ทนการลบข้อมูลก้อนใหญ่), ต้องมี ≥14 จุดกินช่วง ≥14 วัน, ใช้ `sizeGb` ปัจจุบันเป็นเพดาน, เริ่มหน้าต่างใหม่เมื่อการใช้ลดลงเกิน ~5%
- แสดงผล 30 วันและ 90 วันเป็นช่วง · เกิน 3 ปี → "มากกว่า 3 ปี" · อัตรา ≤ 0 หรือข้อมูลไม่พอ → บอกตรง ๆ ไม่เดาตัวเลข
- กราฟ `nas-usage-chart.tsx` + lazy wrapper ตามแบบ `components/kpi/kpi-trend-chart.tsx` (`ReferenceLine` ที่ขนาด volume และที่เกณฑ์) + `ChartDataToggle` · `nowMs` ส่งจาก server
- ล้าง snapshot เก่ากว่า 400 วัน: ฟังก์ชันของตัวเอง + `try/catch` ของตัวเองใน `api/cron/notify/route.ts`

## เฟส 4 — เครื่องคำนวณ (commit 4)

- `src/lib/storage-calc/raid.ts` + เทสต์: Basic, RAID 0/1/5/6/10, SHR, SHR-2 · SHR-1 = รวม − ลูกใหญ่สุด, SHR-2 = รวม − สองลูกใหญ่สุด (ขั้นต่ำ 4) · RAID ปกติ = ลูกเล็กสุด × (n − parity) ส่วนเกินแสดงเป็น "ใช้ไม่ได้" ·
  RAID 10 ต้องเป็นจำนวนคู่ ≥4 (คี่ = แจ้งข้อผิดพลาด), `survives()` เป็นจริงเว้นแต่พังทั้งคู่เดียวกัน แสดง "รับประกัน 1 ลูก สูงสุด n/2" · overhead ของ filesystem ระบุว่าเป็นค่าประมาณ · ชนิดที่รุ่นจริงไม่รองรับติดป้ายบอก
- `src/lib/storage-calc/backup.ts` + เทสต์: GFS และ forever-incremental, อัตราเปลี่ยนแปลง/เติบโต, บีบอัด, dedupe, พื้นที่ทำงาน
- `/tools/raid-calculator`, `/tools/backup-calculator` + เมนู · รับค่าเป็น TB ตามฉลาก แสดงผลทั้งสองหน่วย
- ปุ่ม "ใช้ข้อมูลจาก NAS จริง" เรียก action ที่ `requireCap("network:view")` และซ่อนปุ่มถ้าไม่มีสิทธิ์ (หน้า `/tools` ไม่มีด่านสิทธิ์)

## เอกสาร

`docs/adr/0023-nas-monitoring-push-collector.md` · คำศัพท์ใน `CONTEXT.md` · handoff ใน `CLAUDE.md`

## การตรวจสอบ

- ทุก commit: `npx tsc --noEmit` (`NODE_OPTIONS=--max-old-space-size=6144`) + `npm test` — เทสต์ใหม่: dsm-map กับ fixture จริง, forecast, raid, backup, registry
- curl ยิง fixture เข้า `/api/nas/report` บน dev: ไม่มี token/ผิด → 401 · ถูก → ขึ้นหน้า · payload เสีย → ข้อมูลเดิมยังอยู่ + ขึ้น `lastMapError`
- Playwright ที่ 360 / 768 / 1024 / 1440px ทั้ง 3 หน้า: ไม่ล้นแนวนอน, ไม่มี console error
- รันสคริปต์จริง แล้วเทียบตัวเลขกับ DSM Storage Manager ทีละช่อง
- ทดสอบเตือน: ตั้งเกณฑ์ชั่วคราวให้สูงกว่าพื้นที่เหลือจริง → ขึ้นใน `/alerts`, `/today`, dashboard, เลขกระดิ่ง และ Discord **ครั้งเดียว** → คืนค่า 2048 แล้วมีข้อความ "กลับปกติ"
- ทดสอบ restart เครื่องโดยไม่ล็อกอิน: task ยังส่งรายงาน
- `git add` ระบุไฟล์เจาะจงทุกครั้ง · เช็ก `ListAgents` ก่อนแตะ dev server / `prisma generate`

## ไม่ทำในรอบนี้

โมเดล 3 มิติ · CCTV/VM calculator · สถานะ UPS/พัดลม/CPU ของ NAS · NAS ยี่ห้ออื่น · ค้นหา NAS ในช่องค้นหารวม · ถังขยะ/กฎ `/health` สำหรับ NAS
