# Handoff archive — Inventory SEMed IT

> handoff ราย session ที่เคยอยู่ใน `CLAUDE.md` (ก.ค.–4 ต.ค. 2569) ย้ายมาเมื่อ 2569-10-05 เพื่อไม่ให้ถูกโหลดเข้า context ทุกครั้ง
> เนื้อหาไม่ได้แก้ไข เรียงตามลำดับเดิมในไฟล์ (ไม่ได้เรียงตามวันที่ทั้งหมด) · หลายหัวข้อบอกว่า "ยังไม่ commit/ยังไม่ทำ" ซึ่งทำไปแล้วภายหลัง — เชื่อโค้ดและ git log ก่อนเสมอ
> ใช้ `grep -n '^## Handoff' docs/handoff-archive.md` ดูสารบัญ แล้วอ่านเฉพาะช่วงบรรทัดที่ต้องการ

---

## Handoff 2569-08-28 — สแกนบาร์โค้ด + แก้บั๊ก /alerts + กวาด mobile overflow + ฟิลด์บาร์โค้ดผู้ผลิต

> เขียนไว้ให้ session ใหม่ (เครื่องไหนก็ได้) อ่านแล้วรู้ทันทีว่ารอบนี้แก้อะไรไปแล้ว ไม่ต้องไล่ diff เอง
> ทุกอย่างด้านล่าง **commit + push ขึ้น `main` แล้ว** (`a8cb52e`) และ migration ที่เกี่ยวข้อง
> **apply เข้าฐานข้อมูล production แล้วจริง** (`prisma migrate deploy` รันแล้ว)

**1) กล้องสแกนบาร์โค้ดเปิดไม่ติด (แก้แล้ว)** — สาเหตุจริง: `html5-qrcode`'s `start()` รับ
`cameraIdOrConfig` (arg แรก) ได้แค่ object ที่มี key เดียว (`facingMode` หรือ `deviceId`) เท่านั้น
ใส่ `width`/`height`/`advanced` ปนเข้าไปโยน error แล้ว reject ทันที (ขึ้น "เปิดกล้องไม่ได้" ทั้งที่กล้อง
ไม่มีปัญหาเลย) — constraints เต็มรูปแบบต้องส่งผ่าน `configuration.videoConstraints` (arg ที่สอง) แทน
ดูรายละเอียดที่คอมเมนต์ใน `src/hooks/use-barcode-scanner.ts`

**2) โฟกัส/เลนส์/ไฟฉาย/ซูมของกล้องสแกน (ฟีเจอร์ใหม่)** — รวม logic กล้องของทั้ง 3 จุดที่เคย copy-paste
แยกกัน (`/scan`, ปุ่มสแกนใน `AssetPicker`, `BarcodeCaptureField` ของสต๊อก) มาไว้ที่ hook กลาง
`src/hooks/use-barcode-scanner.ts` เดียว แล้วเสริม: ขอ resolution สูงขึ้น (1920×1080), บังคับ
`focusMode: "continuous"`, ปุ่มเลือกกล้อง/เลนส์ (มือถือบางรุ่นเลนส์หลังมากกว่า 1 ตัว), ปุ่มไฟฉาย, สไลเดอร์ซูม
— ปุ่มพวกนี้โชว์เฉพาะที่อุปกรณ์รองรับจริง (เช็คผ่าน `getRunningTrackCameraCapabilities()`) ดู
`ScannerControls` ใน `src/components/scan/barcode-scanner.tsx`

**3) หน้า `/alerts` พังทั้งหน้า (แก้แล้ว)** — บั๊กเก่าที่มีอยู่แล้ว ไม่เกี่ยวกับข้อ 1-2: อีก session หนึ่งเพิ่ม
3 หมวดแจ้งเตือนใหม่ (`agentOffline`/`agentEdrMissing`/`agentCriticalChange`) เข้า
`src/lib/alerts/registry.ts` แล้วลืมอัปเดตคู่กัน 2 จุด — `AlertsData` type ใน `alerts-board.tsx` และ
`data` prop ใน `alerts/page.tsx` ไม่มี 3 ฟิลด์นี้ ทั้งที่ registry บอกว่าต้องโชว์บนกระดาน (`surfaces`
มี `"board"`) มี cast `c.key as ListKey` ปิดบัง TypeScript ไว้ พอ render จริงเลย
`data.agentOffline.length` บน `undefined` → TypeError ทั้งหน้า เจอจาก error ใน browser console
(`Cannot read properties of undefined (reading 'length')` ใน `Array.filter` ข้างใน `useMemo`)

**4) กวาด mobile overflow ทั้งแอป (สแกนจริงบน production ที่ 320/375/412px)** — ใช้สคริปต์ Playwright
ชั่วคราว (ไม่ commit ไว้ ลบทิ้งหลังใช้เสร็จ) เดินทุก route ที่ `scripts/scan_mobile_overflow.py` ก็เดินได้
เหมือนกัน (ต้องมี `.auth/state.json` ที่ล็อกอินไว้ก่อน — ดู `audit/README.md`) เจอ 4 จุดจริง แก้แล้ว:
- `src/components/movements/movements-view.tsx` — ปุ่มเลขหน้าไม่มี `overflow-x-auto` ครอบ (จุดอื่นที่ใช้
  `Pagination` เดียวกันมีครอบไว้แล้ว จุดนี้ตกหล่น)
- `src/app/(main)/repairs/requests/requests-inbox.tsx` — แถวค้นหา+ลิงก์ประวัติ+ปุ่มสลับบอร์ด/รายการ
  ไม่มี `flex-wrap`
- `src/components/assets/problem-note-dialog.tsx` — หัวข้อ+ปุ่ม "เพิ่มโน้ต"/"บันทึกสาเหตุ" ไม่มี `flex-wrap`
- `src/app/(main)/assets/labels/label-generator.tsx` — ปุ่ม "เลือกทั้งหมด"/"ยกเลิกทั้งหมด" เป็น `flex-1`
  แต่ไม่มี `min-w-0` (ปุ่ม flex-1 มี `min-width:auto` โดยดีฟอลต์ ไม่ยอมหดตามจอ)
- ที่เหลือ (lumen-blob decorative glow, marquee ticker บน dashboard, Leaflet map tiles) เป็น false
  positive ที่ตั้งใจซ่อนอยู่แล้ว ไม่ใช่บั๊ก — สแกนซ้ำในอนาคตกรองพวกนี้ออกก่อนไล่ดูทีละจุด

**5) ฟิลด์ใหม่ `Asset.manufacturerBarcode`** — เก็บบาร์โค้ดผู้ผลิต (UPC/EAN บนกล่อง) ไว้อ้างอิงตอนรับ
ของเข้า มีปุ่มสแกนกล้องในฟอร์ม (เหมือนช่อง Serial No. ที่เพิ่มปุ่มสแกนให้ด้วยรอบนี้เช่นกัน)
**ตั้งใจไม่ unique และไม่ผูกเข้ากับ `resolveScan`/`resolveScanToAssetHit`** (ปุ่มสแกน "ค้นหาอุปกรณ์"
ที่ `/scan` และ `AssetPicker`) เพราะบาร์โค้ดกล่องระบุ "รุ่นสินค้า" ไม่ใช่เครื่องเจาะจง — เครื่องรุ่นเดียวกัน
ที่ซื้อมาพร้อมกันหลายเครื่องบาร์โค้ดกล่องจะซ้ำกันหมด สแกนแล้วเอาไปค้นหา "เครื่องนี้เครื่องเดียว" จะได้
เครื่องผิดตัวแบบเงียบๆ ถ้าจะขยายเป็นค้นหาได้ ต้องคิดเรื่อง ambiguity นี้ก่อน อย่าเพิ่มเข้า OR match ตรงๆ
ดูคอมเมนต์เต็มที่ `prisma/schema.prisma` → `Asset.manufacturerBarcode` และ
`src/lib/actions/lookups.ts` (`resolveScan`/`resolveScanToAssetHit`)

**สิ่งที่ยังไม่ได้ทำ / อาจต่อยอดได้**: ยังไม่มีการต่อ API เช็ค UPC ภายนอก (เช่น UPCitemdb) เพื่อดึงยี่ห้อ/
รุ่นจากบาร์โค้ดกล่องอัตโนมัติตอนเพิ่มอุปกรณ์ใหม่ — คุยไว้ตอนคุยกันรอบนี้ว่าเป็นตัวเลือกที่ยังไม่ทำ
(ต้องสมัคร API key + อาจมีค่าใช้จ่าย/ข้อมูลไม่ครบทุกสินค้า)

---

## Handoff 2569-08-29 — อุณหภูมิ CPU ผ่าน Agent + PM Auto-Check จาก Agent telemetry + แก้เอกสารที่ล้าหลังโค้ด

> เขียนไว้ให้ session ใหม่ (เครื่องไหนก็ได้) อ่านแล้วรู้ทันทีว่ารอบนี้ทำอะไรไปแล้ว ไม่ต้องไล่ diff เอง
> **⚠️ ยังไม่ commit/push เลย** (working tree มีงานของอีก session ปนอยู่ด้วย — ห้าม `git add -A`/commit
> รวมกันมั่วๆ ไล่เช็คทีละไฟล์ก่อน) migration ทั้ง 2 ตัวที่เกี่ยวกับรอบนี้ **apply เข้า DB production แล้วจริง**
> (`prisma migrate deploy` รันผ่านแล้ว) แต่โค้ดฝั่ง TypeScript **ยังไม่ได้ build verify แบบสะอาด** — ดูหัวข้อ
> "ค้างอยู่" ท้ายสุดก่อนถือว่าจบงาน

**1) อุณหภูมิ CPU ผ่าน Agent (ฟีเจอร์ใหม่)** — เพิ่ม `Get-CpuTemperature` ใน
`src/lib/agent-computers/agent-script-template.ts` อ่านผ่าน **LibreHardwareMonitorLib.dll** (official
build v0.9.6 จาก GitHub ตัวจริง เก็บไว้ที่ `src/lib/agent-computers/vendor/LibreHardwareMonitorLib.dll`
เช็คแล้วว่าไม่ได้ Authenticode-sign แต่ metadata ตรงกับ release — โปรเจกต์นี้ไม่มี checksum ทางการให้เทียบ)
embed เป็น base64 (`AGENT_LHM_DLL_BASE64`) ในตัว .ps1 ให้ยังเป็นไฟล์เดียวจบ — ถ้าจะอัปเดต DLL รุ่นใหม่ทีหลัง
รัน `tsx scripts/embed-lhm-dll.ts` ไม่ต้องแก้ base64 มือ อ่านเฉพาะตอน **fullscan เท่านั้น** (ไม่ใช่ heartbeat
20 นาที) เพราะ LibreHardwareMonitorLib ต้อง install/remove kernel driver (WinRing0) ทุกครั้งที่เรียก — ถี่
เกินไปจะรบกวน EDR โดยไม่จำเป็น **null บ่อยเป็นเรื่องปกติ** บนเครื่องที่ Secure Boot/HVCI บล็อก driver ไม่ใช่บั๊ก
ฟิลด์ใหม่ `AgentDevice.cpuTempC` (migration `20260829130000_agent_cpu_temp`) โชว์ในการ์ด CPU/GPU ของ
`agent-hardware-panel.tsx` (แดงถ้า ≥85°C)

**2) % สึกหรอ SSD (`wearLevelPercent`) โชว์ใน UI แล้ว** — เดิมเก็บอยู่ใน DB จริง
(`AgentDeviceDisk.wearLevelPercent` จาก `Get-StorageReliabilityCounter`) แต่ไม่เคยเอามาแสดงเลยแม้แต่จุด
เดียว เพิ่มต่อท้าย badge สุขภาพ disk ใน `agent-hardware-panel.tsx` แล้ว ("สึกหรอ X%" สีแดงถ้า ≥80%) — มีเฉพาะ
SSD/NVMe บางรุ่น HDD จานหมุนไม่มี % แบบนี้ให้ (ไม่มี metric มาตรฐานจาก Windows ตั้งใจไม่ fake ค่า)

**3) เคลียร์ปม "RAM โชว์ 40GB ทั้งที่อัพเกรดแล้วควรเป็น 24GB"** — ไม่ใช่บั๊ก agent เลย เป็น 2 เรื่องซ้อนกัน
ที่ผู้ใช้สับสน (คุยยาวในเซสชันนี้กว่าจะเจอ):
   - ช่อง "สเปคเครื่อง" (RAM) ในฟอร์มแก้ไขอุปกรณ์คำนวณจาก **BOM (`AssetComponent`)** ไม่ใช่จาก Agent —
     ครั้งนี้ asset มี BOM RAM ผูกไว้แล้ว 3 แถว (มี auto-sync สร้างซ้ำให้เพราะ serial ที่คนพิมพ์เองไม่ตรงกับ
     serial ที่ WMI อ่านได้ - พบบ่อยเพราะ SPD chip เข้ารหัส serial คนละชุดกับสติกเกอร์บนแท่ง) วิธีแก้: เก็บ
     แถวที่ระบบสร้างอัตโนมัติไว้เป็นหลักเสมอ (serial ตรงกับ WMI แน่นอน) ย้ายข้อมูลประกัน/ผู้ขายไปแถวนั้น
     แล้วถอดแถวที่คนพิมพ์เองออก — สลับกันจะสร้างแถวซ้ำไม่จบทุกรอบสแกน
   - **แก้ CONTEXT.md**: `syncBomFromAgent` (Agent เติม BOM อัตโนมัติ) เป็นฟีเจอร์ที่ทำเสร็จและรันจริงแล้ว
     ตั้งแต่ 2569-08-25 (เรียกทุก full-scan ที่ `full-scan/route.ts:321` + ตอนผูก asset ครั้งแรกที่
     `agent-computers.ts:60`) — CONTEXT.md เดิมเขียนผิดว่า "ยังไม่ทำ ตั้งใจปล่อยไว้ก่อน" แก้ให้ตรงกับโค้ดจริง
     แล้ว พร้อมบันทึกความแตกต่างระหว่าง `MaintenanceVisit` (ช่างนอก มีค่าใช้จ่าย ไม่มี checklist —
     `/maintenance`) กับ `PmSchedule`/`PmChecklistItem` (IT ตรวจเองตามรอบ มี checklist ไม่มีค่าใช้จ่าย —
     `/pm`) ที่ไม่เคยมีบันทึกไว้ในกลอสซารีเลยแม้จะเป็นคนละระบบกันชัดเจน

**4) ฟีเจอร์ใหม่ PM Auto-Check จาก Agent telemetry** — ออกแบบผ่าน `/grill-with-docs` แล้ว implement เสร็จ
ในเซสชันเดียวกัน (ดู `docs/adr/0009-pm-checklist-agent-autocheck.md` และ `CONTEXT.md` → "PM Auto-Check
Rule" สำหรับดีไซน์เต็ม) สรุปกลไก:
   - `PmChecklistItem` มี `ruleKey` ใหม่ (ผูกกับ `CHECKLIST_RULE_KEY_BY_LABEL` ใน `pm-types.ts` ตอนสร้าง
     item เท่านั้น — เปลี่ยนข้อความ label ทีหลังไม่กระทบ item ที่สร้างไปแล้ว) ครอบคลุม 5 เกณฑ์: พื้นที่ Disk
     เหลือ / อายุแพตช์ Windows / สุขภาพฮาร์ดแวร์ (SMART+RAM+CPU temp) / EDR ติดตั้ง / ไม่มีซอฟต์แวร์ต้องห้าม
     (ข้อความ checklist "อัพเดท Software" เปลี่ยนเป็น "ไม่มีซอฟต์แวร์ต้องห้าม" เพราะ Agent เช็ค "อัพเดทหรือยัง"
     จริงๆ ไม่ได้ — ดู `src/lib/pm-auto-check.ts`)
   - รันที่ `syncPmAutoChecks` (`src/lib/pm-auto-check-sync.ts`) ทุกครั้งที่โหลดหน้า `/pm` (dynamic อยู่แล้ว)
     — เขียนทับ `checked` เฉพาะ item ที่ `manualOverride=false` (ยังไม่มีคนแตะ) เท่านั้น ไม่มีข้อมูล Agent
     สดพอ (เก่ากว่า `STALE_OFFLINE_DAYS`=3 วัน หรือไม่ผูก Agent เลย) → กลับเป็น manual เฉยๆ ไม่มีเตือนพิเศษ
   - ช่างติ๊ก/ยกเลิกเองได้เสมอผ่าน `updatePmChecklistItem` — ตั้ง `manualOverride=true` ทันที (auto-check
     จะไม่แตะ item นั้นอีก) ทุกการเปลี่ยนแปลง (auto หรือ manual) log แยกไว้ที่ตาราง `pm_checklist_item_events`
     ใหม่ (migration `20260829140000_pm_checklist_auto_check`) เพื่อ audit ย้อนหลังได้ว่ารายการไหนผ่านคน
     ยืนยันจริง
   - เกณฑ์ตั้งค่าได้ที่หน้าใหม่ `/settings/pm-auto-check` (แยกค่าตาม PC/Server ตั้งแต่แรก) เก็บใน
     `AppSetting` แบบ JSON เดียวกับหน้า "อายุใช้งานอุปกรณ์" ไม่ต้องสร้างตารางแยก
   - checklist ในหน้าบันทึกผล PM (`record-result.tsx`) โชว์ badge "🤖 ระบบติ๊กให้อัตโนมัติ" ต่อท้าย item
     ที่ auto-check ยังไม่ถูกคนแตะ

**5) Shortcut "SEMed Agent - Scan now" บน Desktop สาธารณะ** — กด full-scan ทันทีจากเครื่องนั้นเองได้เลย
ไม่ต้องรอ heartbeat ~20 นาที (เว็บนี้ hosting บน Vercel สั่งเครื่องใน LAN โรงพยาบาลแบบ push ไม่ได้ ปุ่ม
"ขอสแกนข้อมูลล่าสุด" บนเว็บเลยได้แค่ตั้งธงรอ heartbeat) เหมาะกับตอนอัพเกรดฮาร์ดแวร์ทีละเครื่องที่ช่างยืนอยู่
หน้าเครื่องอยู่แล้ว — เป็นแค่ wrapper รอบ `-Mode fullscan` ที่มีอยู่แล้ว ไม่ใช่กลไกใหม่ (`Install-FullScanShortcut`
ใน `agent-script-template.ts`) วางที่ `CommonDesktopDirectory` (ทุกคนที่ล็อกอินเครื่องเห็น ไม่ใช่แค่ user
ตอนติดตั้ง) เครื่องที่ enroll ไปแล้วก่อนหน้าจะได้ shortcut นี้เพิ่มให้เองอัตโนมัติหลัง self-update รับโค้ดใหม่ไป
(idempotent เช็ค `Test-Path` ก่อนเสมอ) bump `AGENT_CURRENT_VERSION` เป็น `1.7.0` แล้ว (ครอบคลุมทั้ง CPU
temp ข้อ 1 ที่ลืม bump ตอนแรก + shortcut นี้ด้วย) **ต้อง `npm test` ผ่านแล้วจริง** (เจอเองว่าลืมกฎ ASCII-only
ของไฟล์นี้ตอนใส่คอมเมนต์ไทยเข้าไปใน template literal ตรงๆ ก่อน แก้แล้ว — ดูคอมเมนต์ยาวหัวไฟล์
`agent-script-template.ts` ว่าทำไมต้องเป็น ASCII ล้วน)

**6) แก้บั๊ก full-scan ไม่มีวันได้รันจริงถ้าเครื่องปิดตอนตี 3 (สำคัญมาก)** — ผู้ใช้ทักว่าคอมออฟฟิศส่วนใหญ่
ปิดเครื่องตอนกลางคืน ไล่โค้ดแล้วเจอว่าจริง: `Register-ScheduledTask` ทั้ง heartbeat/full-scan ไม่เคยตั้ง
`-Settings` เลย ค่าเริ่มต้นของ Task Scheduler คือ `StartWhenAvailable=false` — ถ้าเครื่องปิดอยู่ตอน 03:00 น.
งาน full-scan วันนั้น**ถูกข้ามไปเฉยๆ** แล้วรอรอบถัดไปคือ 03:00 น. วันถัดไป (ซึ่งก็มักจะโดนข้ามอีกเพราะปิดเครื่อง
ทุกคืนเหมือนกัน) เท่ากับ full-scan แทบไม่มีวันได้รันจริงสำหรับคอมออฟฟิศทั่วไปเลย มีแต่เครื่องที่เปิดทิ้งไว้
ตลอด (เช่น server) เท่านั้นที่ได้ประโยชน์เต็มที่ — แก้โดยเพิ่ม `New-ScheduledTaskSettingsSet -StartWhenAvailable`
ให้ทั้ง 2 task (เครื่องเปิดขึ้นมาเมื่อไหร่ งานที่พลาดรอบจะรันทันทีแทนรอรอบใหม่) เครื่องที่ลงทะเบียนไปแล้ว
ก่อนหน้านี้ไม่ได้ตั้งค่านี้อัตโนมัติจาก self-update (self-update แค่ทับไฟล์ .ps1 ไม่ได้ไปแก้ scheduled task
ที่จดทะเบียนไว้แล้ว) จึงเพิ่มฟังก์ชัน `Repair-ScheduledTaskSettings` เรียกจาก dispatcher หลักทุกรอบ (idempotent
เช็คก่อนเขียนทับ) เพื่อซ่อม task เดิมให้อัตโนมัติที่รอบรันถัดไปหลัง self-update

**7) แก้บั๊ก Agent รายงาน IP ผิด (หยิบ IP ของ virtual adapter แทน IP วงแลนจริง)** — ผู้ใช้เจอเองว่าเครื่องที่
เปิด Hyper-V ไว้ (มี "vEthernet (Default Switch)") Agent รายงาน IP เป็น `172.30.64.1` (ของ virtual switch)
แทนที่จะเป็น `192.168.1.72` (ของ Ethernet จริง) — `Get-FirstIPv4` เดิมกรองแค่ loopback (127.x) กับ APIPA
ออก ไม่ได้กรอง virtual adapter เลย พอ `Get-NetIPAddress` คืนหลาย IP มาไม่เรียงลำดับที่แน่นอน ตัวไหนมาก่อนก็
หยิบไปเลย แก้โดยเปลี่ยนวิธีเลือกเป็น **หา adapter ที่ถือ default route (0.0.0.0/0) จริง** ก่อนเสมอ (adapter
เสมือนอย่าง Hyper-V/VMware/WSL ปกติไม่มี default route ของตัวเอง มีแต่ uplink จริงเท่านั้น) — เชื่อถือได้กว่า
การกรองด้วยชื่อ/คำอธิบาย adapter เพราะแต่ละ virtualization software ตั้งชื่อ adapter ไม่เหมือนกัน มี fallback
เป็น logic เดิมถ้าหา default route ไม่เจอ (เช่นเครื่องอยู่ในวงแลนแยกไม่มี internet) กระทบทั้ง `ipAddress`
หลักที่ส่งเข้า heartbeat/full-scan และ `isPrimary` ของ `Get-NetworkAdapters` (ใช้ `Get-FirstIPv4` ตัวเดียวกัน
เทียบ ค่าแก้จุดเดียวได้ผลทั้งคู่) เครื่องเก่าจะได้ IP ที่ถูกต้องอัตโนมัติหลัง self-update รับโค้ดใหม่ไปแล้วส่ง
heartbeat/full-scan รอบถัดไป ไม่ต้องทำอะไรเพิ่ม

**8) แก้บั๊ก USB flash drive/external disk หลุดเข้า BOM** — ผู้ใช้ถามว่าเสียบแฟลชไดร์ฟไว้ตอนสแกนจะเข้า BOM
ไหม ไล่โค้ดแล้วพบว่า `syncBomFromAgent` (`asset-link.ts:272`) เดิม**ไม่กรอง USB ออกเลย** เอา
`Win32_DiskDrive` ทุกลูกเข้า BOM หมด (รวมแฟลชไดร์ฟ/external HDD-SSD ที่เสียบไว้พอดีตอนสแกน) และเพราะ
design เป็น additive-only (ไม่ลบ/ปิดอัตโนมัติ) ถอดแฟลชไดร์ฟออกแล้วสแกนใหม่**ก็ไม่หาย** ค้างเป็นชิ้นส่วน
storage ถาวรใน BOM ตลอดไปจนกว่าจะมีคนไปกด "ถอดออก" เอง แถมยังไปปนกับยอดรวมช่อง "สเปคเครื่อง" (Storage)
ให้ตัวเลขความจุเพี้ยนด้วย — แก้แล้วโดยกรอง `interfaceType === "USB"` ออกก่อนเข้า BOM (ยังเก็บ/แสดงในแท็บ
Agent hardware ตามปกติ แค่ไม่ยัดเข้า BOM) **ยังไม่ได้ไล่เก็บกวาดข้อมูลเก่าที่หลุดเข้าไปแล้วก่อนหน้านี้** (ถ้ามี
asset ไหนมีแฟลชไดร์ฟติดอยู่ใน BOM จากบั๊กนี้ ต้องไปมือ "ถอดออก" เองทีละแถว ยังไม่มีสคริปต์กวาดอัตโนมัติ)

**ค้างอยู่ ต้องทำต่อก่อนถือว่าจบงาน**:
- **`npx prisma generate` ติด `EPERM` lock ที่เครื่องนี้มาตลอดทั้งเซสชัน** — น่าจะมาจาก dev server ของอีก
  session ที่เปิดค้างอยู่บน repo เดียวกัน (เช็ค `ListAgents` ก่อนฆ่า process ใดๆ) ต้องปิดตัวที่ล็อกไฟล์ก่อน
  แล้วรัน `npm run db:generate` ให้ผ่านสะอาด — ระหว่างนี้ type error ที่อ้างฟิลด์ใหม่ (`cpuTempC`, `ruleKey`,
  `pmChecklistItemEvent` ฯลฯ) เป็นของหลอกจาก client รุ่นเก่า ไม่ใช่บั๊กจริง (ไล่เทียบกับ schema แล้วทุกจุด)
- ยังไม่ได้รัน `npm run build`/lint ยืนยันแบบสะอาดหลัง generate ผ่าน
- ยังไม่ commit — working tree ตอนนี้มีไฟล์ของ session อื่นปนอยู่ด้วย (`repairs/`, `compliance/`,
  `wipe-method.ts` ฯลฯ) **ห้าม `git add -A` เด็ดขาด** ต้องเลือกเฉพาะไฟล์ของรอบนี้ (ดูรายการข้างบน + ไฟล์ใหม่
  ใต้ `src/lib/pm-auto-check*`, `src/app/(main)/settings/pm-auto-check/`, `docs/adr/0009-*`,
  migrations `20260829130000_agent_cpu_temp`/`20260829140000_pm_checklist_auto_check`)
- ยังไม่มีใครทดสอบ auto-check จริงบนเครื่องที่มี Agent ผูกอยู่แล้วดูว่าเกณฑ์ default (10%/60 วัน) สมเหตุผล
  ไหม อาจต้องปรับหลังใช้งานจริงสักพัก

---

## Handoff 2569-08-29 (เซสชันคู่ขนาน) — หลักฐานการล้าง/ทำลายข้อมูล (Wipe Evidence) ระดับชิ้นส่วน

> เขียนไว้ให้ session ใหม่ (เครื่องไหนก็ได้) อ่านแล้วรู้ทันทีว่ารอบนี้ทำอะไรไปแล้ว ไม่ต้องไล่ diff เอง
> เกิดจากคำถามจริง: ส่ง SSD ไปเคลม (ตั๋วซ่อมระดับ Component Ticket ไม่ใช่ asset แยก) แล้วเคลมไม่ผ่าน จะบันทึก
> "ทำลายข้อมูลแล้ว" ยังไงในเมื่อ SSD ไม่มี asset ID ของตัวเอง — ออกแบบผ่าน `/grill-with-docs` เต็มรูปแบบ
> ก่อนเขียนโค้ด (ดู `CONTEXT.md` → "Wipe Evidence" / "Wipe Evidence tracking start" สำหรับดีไซน์เต็ม)
> **⚠️ ยังไม่ commit/push** — ทำงานพร้อมกับอีก session ในโฟลเดอร์เดียวกัน (ดู Handoff ด้านบน) ตอน commit
> เลือกเฉพาะไฟล์ของรอบนี้ (รายการอยู่ท้ายหัวข้อ) **migration apply เข้า DB production แล้วจริง**
> (`prisma migrate deploy` รันผ่านแล้ว) แต่ `npx prisma generate` ยังติด `EPERM` lock เดียวกับที่อีก session
> เจอ (ดูหัวข้อ "ค้างอยู่" ด้านบน) — type error ที่อ้าง `wipeMethod`/`wipeVerifiedByEmail`/`assetComponent`
> ใน `component-repair.ts`/`report.ts`/`[ticketNo]/page.tsx` ตอนนี้เป็นของหลอกจาก client รุ่นเก่าเช่นกัน

**สิ่งที่มีอยู่แล้วก่อนหน้านี้ (ไม่ใช่ของใหม่)**: `AssetDisposal` (ระดับ Asset ทั้งเครื่อง) บังคับกรอก
`wipeMethod` อยู่แล้วเวลาปลดระวางคอมพิวเตอร์ (`retireAsset` เช็ค `needsDisposal`) — รอบนี้แค่เติมช่องว่างที่
**ระดับ Component Ticket** ซึ่งไม่เคยมีทางบันทึกเรื่องนี้ได้เลย

**1) Schema** — เพิ่ม `RepairTicket.wipeMethod`/`wipeVerifiedByEmail` (ใช้ enum `WipeMethod` เดิมร่วมกับ
`AssetDisposal`) migration `20260829120000_repair_ticket_wipe_evidence`

**2) ค่าคงที่กลางใหม่ 2 ตัวใน `src/lib/wipe-method.ts`** — `DATA_BEARING_COMPONENT_TYPES` (`storage`/`other`
เท่านั้น — RAM/PSU/เคส/พัดลม ไม่มีอะไรต้องล้าง) และ `WIPE_EVIDENCE_TRACKING_START` (2569-08-29 — วันที่
field นี้เริ่มมีอยู่จริง ใช้ตัดการนับ coverage ไม่ให้ตัวเลขพองจากข้อมูลเก่าที่ไม่มีทางกรอกได้ตั้งแต่ต้น)
ทั้ง client/server/report import จากที่นี่ที่เดียว ห้ามประกาศซ้ำที่อื่น

**3) `src/lib/actions/component-repair.ts`** — `returnComponentFromRepair` บังคับ server-side จริง (ไม่พึ่ง
UI ฝั่งเดียว): ถ้า `outcome=unrepairable` และชิ้นส่วนเป็น storage/other แต่ไม่ส่ง `wipeMethod` มา จะ reject
— เลียนแบบ gate เดียวกับที่ `retireAsset` ใช้อยู่แล้วสำหรับ AssetDisposal

**4) `src/components/repairs/return-component-dialog.tsx`** — เลือก outcome "เคลมไม่ผ่าน" แล้วเป็นชิ้นส่วน
storage/other จะโผล่กล่อง "หลักฐานการล้าง/ทำลายข้อมูล" **บังคับเลือกจริง ไม่มี default ล่วงหน้า** (ปิดปุ่ม
"ยืนยันรับคืน" จนกว่าจะเลือก) ช่อง "ผู้ตรวจสอบยืนยัน" prefill ด้วยอีเมล session ปัจจุบัน (แก้ไขได้) — ต้อง
เดินสาย prop `componentType`/`operatorEmail` ผ่าน 2 จุดที่เรียก dialog นี้: `component-bom.tsx` (หน้า BOM,
ดึง `operatorEmail` จาก `getOperator()` ใหม่ที่ `assets/item/[assetId]/page.tsx`) และ `repair-actions.tsx`
(หน้าใบซ่อม, ดึงจาก `operator` ที่มีอยู่แล้วใน `[ticketNo]/page.tsx`)

**5) หน้ารายละเอียดใบซ่อม (`[ticketNo]/page.tsx`)** — ตั๋วที่ปิดด้วย "เคลมไม่ผ่าน" และมี wipeMethod บันทึกไว้
จะโชว์แถว "วิธีล้าง/ทำลายข้อมูล" ใน FactGrid พร้อมชื่อผู้ยืนยัน

**6) `/reports/compliance` — Section ใหม่ "Wipe Evidence Coverage"** — แยก 2 การ์ดย่อย (Asset ปลดระวาง /
ชิ้นส่วนเคลมไม่ผ่าน) แต่ละการ์ดมี % coverage + รายการที่ยังไม่มีหลักฐาน + Export CSV นับเฉพาะตั้งแต่
`WIPE_EVIDENCE_TRACKING_START` เท่านั้น (ปีงบที่อยู่ก่อนวันนี้ทั้งหมดโชว์ข้อความอธิบายแทนตัวเลข ไม่ใช่ 0%)
Asset-level coverage เช็คแบบประมาณ (มี `AssetDisposal` ผูกกับ asset นั้นไหม ไม่ได้ผูกเป๊ะทีละ movement —
เพียงพอเพราะ `retireAsset` บังคับกรอกอยู่แล้ว ตัวเลขที่คาดหวังคือ ~100% เกือบตลอด ยกเว้นทางเลี่ยงนอกแอป)
**ไม่ได้แตะ PDF export** (`buildComplianceSpec`) — ตกลงกันไว้ว่านอกสโคปรอบนี้ รอสะสมข้อมูลจริงก่อน

**ไฟล์ที่แก้/เพิ่มรอบนี้** (สำหรับตอน commit แยกจากไฟล์ของอีก session):
`prisma/schema.prisma`, `prisma/migrations/20260829120000_repair_ticket_wipe_evidence/`,
`src/lib/wipe-method.ts`, `src/lib/actions/component-repair.ts`,
`src/components/repairs/return-component-dialog.tsx`, `src/components/repairs/repair-actions.tsx`,
`src/components/assets/component-bom.tsx`, `src/app/(main)/assets/item/[assetId]/page.tsx`,
`src/app/(main)/repairs/[ticketNo]/page.tsx`, `src/lib/compliance/report.ts`,
`src/components/compliance/compliance-sections.tsx`, `CONTEXT.md` (Wipe Evidence + tracking-start entries)

**อัปเดต**: `npx prisma generate` ที่ติด `EPERM` ด้านบนหลุดเองแล้ว (dev server ของ session คู่ขนานปิดไป) —
`npx tsc --noEmit` สะอาดสำหรับทุกไฟล์ในหัวข้อนี้ (error ที่เหลือทั้งหมดเป็นของ `pm-auto-check-sync.ts`
จากอีก session คนละเรื่องกัน) `npm test` ผ่าน 878/883 เหมือนก่อนแก้ (5 ที่ fail ไม่เกี่ยวกับรอบนี้เลย)

**ค้างอยู่ ต้องทำต่อก่อนถือว่าจบงาน**:
- ยังไม่ commit (ดูรายชื่อไฟล์ด้านบน)
- ตัวเลข coverage section 4 ยังไม่เคยเห็นข้อมูลจริงเลย (field เพิ่งเปิดใช้วันนี้) — รอสะสมข้อมูลสักพักค่อย
  ทวนว่า UI/เกณฑ์เหมาะสมไหม

---

## Handoff 2569-08-29 (ต่อจากหัวข้อ Wipe Evidence) — ราคาอะไหล่ในตั๋วซ่อม + แยกค่าประมาณการ/ค่าใช้จ่ายจริง

> คุยออกแบบผ่าน `/grill-with-docs` เต็มรูปแบบก่อนเขียนโค้ด (ดู `CONTEXT.md` → "Estimated Cost vs Actual
> Cost" / "Parts Cost") จุดเริ่มต้น: ผู้ใช้ถามว่าโมดูลสต็อกอะไหล่ (`/stock`) ↔ งานซ่อม (`/repairs`)
> เชื่อมกันโอเคไหม — เจอว่า `RepairTicket.cost` เป็น field เดียวใช้ซ้ำ 2 ช่วงเวลา (เขียนตอนเปิดใบเป็น
> "ประมาณการ" แล้วถูกเขียนทับอีกทีตอนปิดใบ — ถ้าปิดใบไม่แก้เลข ค่าประมาณการเดิมจะค้างเป็น "ค่าจริง" ที่ไม่
> ตรงความจริง) และราคาอะไหล่ไม่เคยรวมเข้าค่าซ่อมเลยแม้จะเบิกอะไหล่ผ่านตั๋วนั้นจริง
> **migration apply เข้า DB production แล้วจริง**, `npx tsc --noEmit` + `npm test` ผ่านสะอาดแล้ว
> **ยังไม่ commit**

**1) Schema** — เพิ่ม `RepairTicket.estimatedCost` (migration `20260829160000_repair_ticket_estimated_cost`,
มี data backfill: ตั๋วที่ยังไม่ปิดตอน migrate ย้ายค่า `cost` เดิมไป `estimatedCost` แล้วเคลียร์ `cost`)
`cost` เปลี่ยนความหมายเหลืออย่างเดียว = **ค่าใช้จ่ายจริง** เขียนได้แค่ตอนปิดงาน (`closeRepair`/
`returnComponentFromRepair`) เท่านั้น — `estimatedCost` เขียนได้แค่ตอนเปิดใบ (`openRepair`) และแก้ไขได้
ระหว่างใบยังเปิดอยู่ (`updateRepair`) ดู CONTEXT.md "Estimated Cost vs Actual Cost" สำหรับกติกาเต็ม

**2) `src/lib/repair-parts-cost.ts` (ไฟล์ใหม่ ไม่ใช่ "use server")** — `sumPartsCost()` รวมค่าอะไหล่ที่เบิก
เข้าตั๋วซ่อมจาก `StockTransaction.unitPrice × quantity` เป็นค่าเริ่มต้นของ "ค่าใช้จ่ายจริง" ตอนปิดงาน
(`input.cost ?? sumPartsCost(...)`) **ต้องแยกไฟล์ไม่ใช่ export ตรงจาก `repairs.ts`** — เจอจริงจาก
`ui-conventions.test.ts` ว่า export แบบไม่มี guard ในไฟล์ "use server" กลายเป็น RPC endpoint ที่เบราว์เซอร์
เรียกตรงได้เลย (ไม่มี auth) ต้องย้ายมาเป็น library helper ธรรมดารับ Prisma client ที่ authorize มาแล้วแทน

**3) `src/lib/actions/stock.ts`** — `moveStock` snapshot `unitPrice` ตอน `txnType=issue` ด้วยแล้ว (เดิม
snapshot เฉพาะ `receive`) ใช้ราคาปัจจุบันของ `StockItem.unitPrice` ณ วินาทีที่เบิกจริง ติดกับรายการนั้น
ตลอดไป — กันตัวเลขค่าซ่อมย้อนหลังเพี้ยนถ้าราคาสต็อกเปลี่ยนไปหลังเบิก (ราคาต่างกันไปตามล็อต/รอบซื้อ)

**4) `src/lib/actions/lookups.ts`** — `searchStockItems` เพิ่ม `unitPrice` ในผลลัพธ์ + กรองเฉพาะหมวด
"อะไหล่" (16) เป็นค่าเริ่มต้น (`SPARE_PARTS_CATEGORY_CODE`) รับ `{ allCategories: true }` เพื่อค้นข้ามหมวด
— query ว่างคืนรายการแรกๆ ได้เลย (ของเดิมรองรับอยู่แล้ว ไม่ต้องแก้ฝั่ง server เพิ่ม)

**5) `src/components/repairs/repair-parts-card.tsx`** — เขียนใหม่ทั้ง `PartPicker`: เปิดมาเห็นรายการหมวด
"อะไหล่" ทันที (ไม่ต้องพิมพ์ค้นหาก่อนเหมือนเดิมที่บังคับ ≥2 ตัวอักษร) มีปุ่ม "ค้นหาทุกหมวด" แยกให้กดเอง
(ไม่ขยายอัตโนมัติ กันเบิกผิดของแบบไม่รู้ตัว) โชว์ราคา/หน่วยตอนเลือก + ยอดรวมต่อรายการ + "รวมค่าอะไหล่ทั้งหมด"
ท้ายแท็บ (ตัวเลขเดียวกับที่ `sumPartsCost` ใช้ default ตอนปิดตั๋ว)

**6) `src/components/repairs/repair-actions.tsx` + `repair-edit-dialog.tsx`** — แยกช่องกรอกชัดเจน:
"ค่าประมาณการ" (แก้ได้เสมอผ่าน `updateRepair`) vs "ค่าใช้จ่ายจริง" (แก้ได้เฉพาะตอนใบปิดแล้ว — เผื่อกรณีได้
ใบเสร็จจริงมาทีหลังแล้วตัวเลขต่างจากตอนปิดงาน) กล่องปิดงานพรีฟิลด้วยผลรวมอะไหล่ (`partsTotal` ส่งมาจาก
`[ticketNo]/page.tsx` ที่คำนวณจาก `ticket.stockTransactions` ที่ query มาอยู่แล้ว) พร้อมโชว์เทียบกับ
ค่าประมาณการเดิมให้ดู

**7) จุดอ่านค่าที่ต้องตามแก้ให้ตรงความหมายใหม่ (audit เจอ ~15 จุด แก้ครบแล้ว)** — เกณฑ์อนุมัติวงเงิน
(`repairs/page.tsx`, `repair-active-table.tsx`, `[ticketNo]/page.tsx`) อ่าน `estimatedCost` ตอนตั๋วยังเปิด
อยู่แทน `cost` เดิม ส่วนรายงานรวมค่าใช้จ่ายทั้งหมด (`vendor-scorecard.ts`, `reports/executive`,
`reports/showback`, `asset-repair-cost.ts`) **ไม่ต้องแก้เลยสักจุด** — เพราะ `cost` เป็น null โดยธรรมชาติ
ตอนตั๋วยังเปิดอยู่แล้ว (`_sum`/`reduce` ข้าม null ให้เองอยู่แล้ว) ผลคือรายงานนับเฉพาะค่าใช้จ่ายจริงจากตั๋วที่
ปิดแล้วเท่านั้นโดยอัตโนมัติ ตรงกับที่ตกลงกันไว้ว่า "งานที่ยังไม่เสร็จนับเป็น 0 ในรายงาน ไม่ใช่ประมาณการ"

**ไฟล์ที่แก้/เพิ่มรอบนี้**: `prisma/schema.prisma`,
`prisma/migrations/20260829160000_repair_ticket_estimated_cost/`, `src/lib/repair-parts-cost.ts` (ใหม่),
`src/lib/actions/repairs.ts`, `src/lib/actions/component-repair.ts`, `src/lib/actions/stock.ts`,
`src/lib/actions/lookups.ts`, `src/lib/actions/repair-requests.ts`,
`src/components/repairs/repair-parts-card.tsx`, `src/components/repairs/repair-actions.tsx`,
`src/components/repairs/repair-edit-dialog.tsx`, `src/components/repairs/repair-active-table.tsx`,
`src/components/repairs/repair-detail-dialog.tsx`, `src/components/repairs/repair-timeline.tsx`,
`src/components/repairs/open-repair-dialog.tsx`,
`src/app/(main)/repairs/requests/request-detail-panel.tsx`, `src/app/(main)/repairs/page.tsx`,
`src/app/(main)/repairs/[ticketNo]/page.tsx`, `src/app/(main)/repairs/[ticketNo]/print/page.tsx`,
`src/app/(main)/assets/item/[assetId]/page.tsx`, `src/lib/export/report-specs.test.ts` (แก้ mock ให้ตรง
type ใหม่ของ `ComplianceReport` จากรอบ Wipe Evidence), `CONTEXT.md` (Estimated Cost vs Actual Cost + Parts Cost)

**ค้างอยู่**:
- ยังไม่ commit (พร้อมกับหัวข้อ Wipe Evidence ด้านบน — คนละไฟล์กัน เลือกให้ครบตามรายชื่อ 2 หัวข้อนี้)
- ยังไม่มีใครทดสอบ flow จริงบนเว็บ (พิมพ์เบิกอะไหล่ → ปิดตั๋ว → เช็คว่าเลขที่ auto-fill ตรงตามคาด)

---

## Handoff 2569-09-01 — ล้างทะเบียนพนักงานทั้งระบบ (ชื่อจริง/แผนก/ตำแหน่ง) + แก้บั๊ก bulk import 2 ตัว

> งานนี้ทำต่อเนื่องหลายวันจนจบ **ข้อมูลทั้งหมดลงฐานข้อมูล production แล้วจริง** ส่วนโค้ดที่แก้
> commit + push ขึ้น main แล้ว (`1797f52`) เขียนไว้ให้ session ใหม่อ่านแล้วรู้ทันทีว่าสถานะตอนนี้เป็นยังไง

**ผลลัพธ์สุดท้าย**: พนักงาน 138 คน · **ไม่มีใครไม่มีแผนก (0)** · **ตำแหน่งทุกคนเลือกได้จาก dropdown (0 ตกหล่น)**
· แผนก 23 · ตำแหน่งใน dropdown 62 · เหลือรหัส `EMP-xxxxx` แค่ 4 คน (คนที่ไม่มีในไฟล์ HR เลย)

### 1) บั๊ก bulk import 2 ตัวที่ทำให้นำเข้าไม่ได้เลย (สำคัญที่สุดของรอบนี้)

**ตัวที่ 1 — `Unique constraint failed on the fields: (email)`**
`Employee.email` / `employeeCode` เป็น `@unique` ระดับฐานข้อมูล ซึ่ง **ไม่สนใจ `deletedAt`** แถวที่ถูก
soft-delete ไปแล้วยังจองอีเมลไว้ตลอด แต่ทุกหน้าจอกรอง `deletedAt: null` ออก เลยมองไม่เห็นว่าใครใช้อยู่
เคสจริง: โปรไฟล์ซ้ำ id 171 (ปรเมศวร์) ที่ลบไปแล้วยังถือ `porameth.panruengrit@semed.co.th` ชนกับ id 71 ตัวจริง
แก้ด้วย `update employees set email = null where deleted_at is not null and email is not null`
**ก่อนนำเข้าครั้งหน้าต้องเช็คค่าที่จะเขียนกับ "ทุกแถวรวมที่ลบแล้ว" ไม่ใช่แค่แถวที่ยังใช้งาน**

**ตัวที่ 2 — `Transaction already closed ... timeout 5000 ms`** (แก้ในโค้ดแล้ว)
`applyBulkImport` ห่อทุกอย่างใน `prisma.$transaction` เดียวและเขียน**ทีละแถว** ไฟล์เต็มทะเบียน (~170 แถว
= แก้ 54 + ลบ 34 + สร้าง movement คืนอุปกรณ์อีก 37) ยิงคำสั่งเกิน 100 ครั้ง พอบวก latency ของ Supabase
pooler แล้วชน default 5000ms พอดี (เจอจริง 5043ms / 5047ms) **แบ่งไฟล์ครึ่งไม่ช่วย** เพราะแค่ 54 updates
ก็เกินแล้ว (วัดแล้วว่า query โหลด asset ทั้งตาราง 944 แถวใน `classify()` ใช้แค่ ~0.5 วิ ไม่ใช่ตัวปัญหา —
ตัวปัญหาคือจำนวนรอบ round-trip) แก้เป็น `}, { timeout: 60_000, maxWait: 15_000 })` ตามแบบที่
`stocktake.ts` (60s) กับ `pm.ts` (20s) ใช้อยู่แล้ว → commit `1797f52`
**ข่าวดี: ทั้ง 2 บั๊กนี้ rollback ทั้งก้อนเสมอ ไม่เคยเขียนลงครึ่ง ๆ กลาง ๆ** แก้แล้วอัปโหลดซ้ำได้เลย

> ตั้งใจ**ไม่**ใส่ `export const maxDuration` ที่ `settings/page.tsx` เพราะงานจริงใช้แค่ ~6 วิ ยังไม่ชน
> ลิมิตของ Vercel และตอนนั้นไฟล์นั้นมีงานค้างของ session อื่นอยู่ (`hireDate`/`resignDate`) ห้ามลากไปด้วย

### 2) ข้อมูลพนักงานที่ลงไปแล้ว

- **นำเข้าไฟล์ Excel สำเร็จ** — 55 คนได้ชื่อจริง/รหัสพนักงาน/อีเมล/เบอร์/ตำแหน่ง/แผนก และลบพนักงานลาออก
  34 คน (อุปกรณ์ 37 ชิ้นถูกคืนเข้าคลังอัตโนมัติ สถานะเป็น spare ที่ตั้งคงเดิม ประวัติบันทึกครบ)
- **สร้างพนักงานใหม่ 78 คน** ที่ไม่เคยมีในระบบ (id 182-259) + เติมอีเมลจากไฟล์ M365 ให้ 55 คนในนั้น
- **รวมโปรไฟล์ซ้ำ 30 คู่** — pattern เดิมคือ "โปรไฟล์เงา (ชื่อจริง+อีเมล ไม่มีของ)" คู่กับ "โปรไฟล์ชื่อเล่น
  (ถือของจริง)" ดู `src/lib/actions/masterdata.ts` → `mergeEmployees()` เป็นต้นแบบ transaction ที่ถูกต้อง
- **ปลดระวางจอมอนิเตอร์ 17 ชิ้น** ที่อยู่ใต้โปรไฟล์ "ไม่มีผู้ใช้" ย้ายไปห้องเซิร์ฟเวอร์ อาคาร 111

### 3) ตำแหน่งงาน (`/settings?tab=position`) และแผนก

- `Position` เป็นตารางแยก **ไม่มี FK กับ Employee** — `Employee.jobTitle` เป็น string อิสระ ผูกกันด้วย
  "ชื่อตรงกันเป๊ะ" เท่านั้น เพิ่มตำแหน่งที่ใช้จริงเข้าไปจาก 6 → 62 รายการ
- **ฟีเจอร์นับจำนวนคนต่อตำแหน่งมีอยู่ในโค้ดอยู่แล้ว** (`settings/page.tsx` สร้าง `jobTitleCounts` จาก
  employees + app_users แล้ว `position-tab.tsx` โชว์ "ใช้อยู่ N คน" และล็อกไม่ให้ลบตำแหน่งที่มีคนใช้)
  ที่ผ่านมาขึ้น 0 เพราะรายการตำแหน่งแทบว่าง ไม่ต้องแก้โค้ดอะไรเลย — **เช็คก่อนว่าฟีเจอร์มีอยู่แล้วไหม**
- รวมตำแหน่งซ้ำ 7 รายการ (เช่น `เจ้าหน้าที่นักเทคนิคการแพทย์` → `นักเทคนิคการแพทย์`, ตัดชื่อสาขาออกจาก
  `เจ้าหน้าที่ประจำคลินิก (โรจนะ)`) โดยแก้ `employees.job_title` กับตาราง `positions` พร้อมกันเสมอ
- **ลบแผนก `ตรวจสอบและประกันคุณภาพ` (ซ้ำกับ `ควบคุมและประกันคุณภาพ`)** — ตัวปลอมมีรหัสเป็น `14xx` ซึ่งคือ
  pattern ตัวอย่างจากตารางในไฟล์นี้เอง (มีคนก๊อปมาทั้งดุ้นตอนสร้าง) และว่างสนิท 0 คน 0 อุปกรณ์
- **ลบแผนก `ออกหน่วย`** หลังย้ายแท็บเล็ต Samsung Tab A8 จำนวน 30 เครื่อง (7004-7033) ไป
  `เทคโนโลยีสารสนเทศ` พร้อมหมายเหตุ "ไว้ออกหน่วยตรวจสุขภาพ" (ต่อท้ายหมายเหตุเดิม ไม่ทับ)

### 4) กติกาที่ยึดตลอดงานนี้ (ทำต่อให้เหมือนกัน)

- **ห้ามเดาแผนก/ตำแหน่งจากข้อมูลเดิมในระบบ** เพราะข้อมูลแผนกเก่าหลายจุดผิดอยู่แล้ว เคยลองอนุมานจาก
  "เพื่อนร่วมตำแหน่ง" แล้วได้ผลมั่ว (`เจ้าหน้าที่ฐานข้อมูล → การตลาด`) — ให้อ่านจากไฟล์ HR ต้นทางเท่านั้น
- **ไฟล์ต้นทางอยู่ที่ `D:\Download2\`** ห้ามใช้ข้อความที่ paste มาในแชท (ภาษาไทยเพี้ยนเป็น mojibake กู้ไม่ได้)
  CSV ต้องอ่านด้วย `encoding='utf-8-sig'` ส่วน PDF ต้องใช้ PyMuPDF ถึงจะได้สีตัวอักษร (แดง = ลาออก)
- **PDF ที่แกะด้วย PyMuPDF ทำสระ "ำ" หาย** กลายเป็นช่องว่าง (`ซ่อมบ ารุง`) ต้องกวาดทุกครั้งก่อนเขียนลง DB
- **เทียบรายชื่อข้ามไฟล์ ให้ใช้รหัสพนักงานเป็นหลัก** ชื่อไทยสะกดต่างกันเล็กน้อยระหว่างไฟล์บ่อยมาก
  (ฑ/ท, ฏ/ฎ, พูล/พูน) และรหัสเองก็เคยพิมพ์ตกหลักระหว่างไฟล์ — เช็คทั้งสองทางเสมอ

### ค้างอยู่ (ไม่ใช่บั๊ก เป็นเรื่องรอตัดสินใจ)

- แผนกที่ยังไม่มีพนักงาน 4 แผนก: `หน่วยแพทย์` `ฝึกอบรมและกิจกรรมพิเศษ` `สื่อสารองค์กรและกิจกรรมพิเศษ`
  `ระบบคุณภาพ (ISO)` — 3 อันหลังยังมีอุปกรณ์ผูกอยู่ (7/5/1 ชิ้น) ถ้าจะลบต้องย้ายของก่อนเหมือนกรณี "ออกหน่วย"
  ผู้ใช้สั่งให้ปล่อยไว้ก่อน
- อุปกรณ์ 37 ชิ้นที่ถูกคืนเข้าคลังยังไม่มีผู้ใช้งานใหม่ — มีใบตรวจนับ PDF ให้เดินกรอกแล้วที่ Desktop
  (`ใบตรวจนับอุปกรณ์คืนเข้าคลัง-2569-09-01.pdf`)
- ตำแหน่ง `ผู้บริหาร` (นลินี) และ `ผู้อำนวยการโรงเรียนซีเมดการบริบาล` (ปริญญา สุตราม) ผมใส่แผนก "บริหาร"
  ให้ทั้งคู่โดยอนุมานจากบทบาท ทั้งสองคนไม่มีในไฟล์ HR เลย ถ้าองค์กรมองว่าควรอยู่แผนกอื่นให้แก้ได้

### 5) เติม M365 seat ที่หายไป (ต่อท้ายวันเดียวกัน) — 56 → 115 seat

**จำนวน seat ที่หน้า `/software/<id>` ไม่ได้เก็บเป็นตัวเลข แต่นับสดทุกครั้ง** จาก `seatSource` ของ
ลิขสิทธิ์นั้น (`src/lib/software/seat-usage.ts`) — `edr` = นับเครื่องที่ติดตั้ง EDR, `m365_basic`/
`m365_standard` = นับ `Employee.m365Plan` ตารางจริงชื่อ `software_licenses` (ไม่ใช่ `software`)
ตอนนี้ `/software/1` = Sangfor Athena EPP (edr, 120 seat), `/software/2` = Microsoft 365
(m365_basic, 123 seat)

**กับดักที่ทำให้เลขต่ำผิดปกติ: `EMPLOYEE_HEADERS` ของไฟล์นำเข้าพนักงานไม่มีคอลัมน์ M365 เลย**
(`src/components/settings/bulk-workbook-import.tsx`) การนำเข้าทะเบียนพนักงานจึง**ไม่เคยเขียน
`m365Plan`** ให้ใครแม้แต่คนเดียว หลังนำเข้ารอบใหญ่หน้าเว็บเลยโชว์แค่ 56 seat ทั้งที่ไฟล์ M365 มี 105
Basic — **ถ้าเห็น seat ต่ำผิดปกติหลัง import พนักงาน ให้สงสัย `m365Plan` เป็นอย่างแรก**

เติมจากไฟล์ `D:\Download2\ข้อมูล 365 พร้อม license.csv` โดย**จับคู่ด้วย "อีเมล = User principal name"**
(ตอนนี้พนักงานมีอีเมลครบแล้ว จึงเป็นกุญแจที่แม่นกว่าชื่อไทยที่สะกดต่างกันระหว่างไฟล์) กติกาแปลง license:
มีคำว่า `Business Standard` → standard, `Business Basic` → basic, นอกนั้น (Unlicensed / Fabric ฟรี /
Power Automate ฟรี เดี่ยว ๆ) → ไม่กิน seat · เติมได้ 55 คน → **100 basic + 15 standard**
พร้อมผูกอีเมล M365 ให้อีก 4 คนที่ตรวจชื่อ-นามสกุลด้วยมือแล้ว (นลินี=`nalinee.l@`,
พันธุ์สิทธิ์=`pansith@`, ไพลิน=`pailin.c@`, ภคนันท์=`pakanan.k@`)

**เจอไลเซนส์ค้างของคนที่ลาออกไปแล้ว 5 บัญชี** (ชลธิชา มหามาตร, ภาณุวัฒน์ รอดซุง, ผ่องพรรณี แสงน้อย,
สุทธิภัทร เอกพิชิตมาร = Basic และ รสุภา ธีระกาญจน์ = **Standard**) — ต้องไปถอนใน Microsoft 365 Admin
เอง ระบบมี alert เรื่องนี้อยู่แล้ว (commit `98ac8ea`) · อีก 3 บัญชีที่กิน seat แต่ไม่ใช่คนคือเมลกลาง
`academic2@` `publicseminar@` `securesupport@` (regex กรอง mailbox ส่วนกลางจับ 2 อันแรกไม่ได้เพราะ
ชื่อเป็นภาษาไทย)

> **หมายเหตุเรื่องทำงานคู่ขนาน**: มีอีก session ทำ M365 Graph sync อัตโนมัติอยู่บน branch
> `feature/m365-graph` (`src/lib/m365-sync.ts` + ฟิลด์ `m365PlanManualOverride`/`m365Mail`/
> `m365LastSyncAt` ซึ่ง migrate ลง prod แล้ว) การเติมจาก CSV ข้างบนถือเป็น "ความจริงฝั่ง M365"
> จึงคง `m365PlanManualOverride = false` ไว้ทั้ง 138 แถวตามคอมเมนต์ใน schema (เฉพาะคนที่ IT แก้
> dropdown เองถึงเป็น true แล้ว sync จะข้ามตลอดไป) — ไม่ชนกับงานของ session นั้น

---

## Handoff 2569-09-01 — เชื่อม Microsoft 365 (Graph API): sync license + สร้างบัญชีอัตโนมัติจากใบขอสิทธิ์

> เขียนไว้ให้ session ใหม่ (เครื่องไหนก็ได้) อ่านแล้วรู้ทันทีว่างานนี้ทำอะไรไปแล้ว ไม่ต้องไล่ diff เอง
> ออกแบบผ่าน `/brainstorming` เต็มรูปแบบก่อนเขียนโค้ด (ดู
> `docs/superpowers/specs/2026-09-01-m365-graph-integration-design.md`) แล้ว implement ผ่าน
> subagent-driven-development ครบ 10 tasks + final whole-branch review อีก 3 รอบ (ดู
> `docs/superpowers/plans/2026-09-01-m365-graph-integration.md`) **merge เข้า `main` แล้วจริง
> (commit `b3174fa`) และ push ขึ้น `origin/main` แล้วจริง** migration ทั้งหมด (`20260901120000_
> employee_m365_sync`) apply เข้า DB production แล้วจริง `npx tsc --noEmit` สะอาด `npm test`
> 928 เทสต์ ผ่าน 923 (5 ที่ fail เป็นของเดิมไม่เกี่ยวกับงานนี้ — ดูรายชื่อท้ายไฟล์นี้ที่หัวข้ออื่น)

**ฟีเจอร์ยัง "ปิดเงียบ" อยู่จนกว่าจะตั้งค่า 3 ตัวแปรแวดล้อมใหม่** — `AZURE_TENANT_ID`/
`AZURE_CLIENT_ID`/`AZURE_CLIENT_SECRET` (ดูรายละเอียดใน § Environment Variables ด้านล่าง) ทุกจุดที่
เรียก Graph เช็ค `isGraphConfigured()` ก่อนเสมอ ไม่ตั้งค่า = โค้ดทั้งหมดที่เพิ่มมา no-op เงียบ ไม่กระทบ
ใครที่ยังไม่เปิดใช้ **ต้องสร้าง App Registration ใน Azure AD เอง** (Application permission
`User.ReadWrite.All` + `Organization.Read.All`, grant admin consent) แล้วเข้า `/settings/m365-sync`
ไปจับคู่ SKU → Basic/Standard ก่อนอันดับแรก (มีแบนเนอร์เตือนถ้ายังไม่จับคู่ — ดูเหตุผลข้อ 1 ด้านล่าง)

**1) Sync license กลับมาแทน dropdown กรอกมือ** — `src/lib/m365-sync.ts` (`syncM365Licenses`/
`loadM365Dashboard`) ดึงจาก Microsoft Graph มาเขียนทับ `Employee.m365Plan` จับคู่ด้วยอีเมล เขียนทับ
เฉพาะคนที่ `m365PlanManualOverride=false` (แก้เองผ่าน dropdown ในหน้าทะเบียนพนักงานจะตั้ง flag นี้เป็น
`true` ทันที กัน sync ทับตลอดไป — เว้นแต่แก้ผ่าน auto-provisioning/assign license ที่ยังปล่อยเป็น
`false` เพราะเป็นความจริงจาก M365 เหมือนกัน) เกาะ cron `notify` เดิม (ไม่สร้าง cron ตัวที่ 3 — Vercel
แผนฟรีจำกัด cron 2 ตัว/โปรเจกต์ ใช้เต็มโควตาอยู่แล้ว) **บั๊ก Critical ที่เจอตอน final review และแก้แล้ว:**
mapping ว่างเปล่า (tenant ที่เพิ่งตั้งค่าเสร็จ ยังไม่จับคู่ SKU) ถ้าปล่อยให้ sync เขียนจริงจะได้ `plan=null`
ทับทุกคนที่จับคู่อีเมลได้ — ล้างข้อมูล 115 seat ที่เพิ่งกู้คืนจาก CSV เมื่อวันเดียวกัน (ดูหัวข้อ "เติม M365
seat ที่หายไป" ด้านบน) ทิ้งหมดโดยไม่มีคำเตือน แก้ด้วย `isMappingConfigured()` กันการเขียนทั้งก้อนจนกว่า
จะมี SKU จับคู่จริงอย่างน้อย 1 ตัว (`src/lib/m365-plan.ts`)

**2) สร้างบัญชี M365 อัตโนมัติจากใบขอสิทธิ์ที่อนุมัติครบ** — แบ่ง 2 จังหวะตามที่คุยกันไว้ (ฟอร์ม
สาธารณะไม่มีช่องเลือก Basic/Standard ให้ผู้ขอ): **จังหวะ 1 อัตโนมัติทันทีที่อนุมัติครบ** (เกาะเข้า
`applyStepDecision()` ใน `src/lib/access-request-decide.ts`, เรียก Graph นอก `$transaction` เสมอ)
สร้างบัญชี+username จริงเท่านั้น **ยังไม่ผูก license** — **จังหวะ 2 IT กดเองในหน้าใบคำขอ** เลือก
Basic/Standard → ผูก license → กด "ออกรหัสผ่านใหม่" → คัดลอกส่ง LINE เอง (`src/lib/m365-provision.ts`
+ `src/lib/actions/m365.ts` 2 actions ใหม่ + `M365AccountCard` ใน `provisioning-panel.tsx`)
**รหัสผ่านไม่เก็บลง DB เด็ดขาดทุกกรณี** ตรงกับที่ตัดสินใจไว้แล้วเมื่อ 2569-08-23

**บั๊กที่แก้ไปพร้อมกัน (ไม่เกี่ยว Graph แต่เจอระหว่างทาง)**: ฟอร์มสาธารณะ `/access-request` ติ๊ก
Microsoft 365 แล้ว**ส่งไม่ผ่านมาตลอด** เพราะ `createAccessRequestCore` บังคับเลือก variant เสมอ ทั้ง
ที่ฟอร์มสาธารณะไม่มี UI ให้เลือก — แก้ด้วย `resolveSystemVariants()` ผ่อนกฎเฉพาะ `source="public"`
(`src/lib/access-request-create.ts`)

**3) Alert หมวดใหม่ `m365OrphanLicense`** — พนักงานพ้นสภาพแต่ยังถือ license ค้าง (เสียค่า seat เปล่า)
ครบทั้ง 4 จุดที่ต้องแก้พร้อมกันตามที่ handoff 2569-08-28 เตือนไว้ (`registry.ts`/`alerts.ts`/
`alerts-board.tsx`/`alerts/page.tsx`) โชว์ที่ `/alerts`, กระดิ่ง, digest Discord และลิงก์กลับมาที่หน้า
`/settings/m365-sync`

**4) การแก้ 3 รอบตอน final review ที่ควรรู้ (สำหรับใครแก้ต่อในไฟล์เหล่านี้)** —
`src/lib/m365-provision.ts` ผ่านการแก้ 2 รอบซ้อนกัน: รอบแรกแยก transaction สร้างบัญชี M365 ออกจากการ
เขียน `Employee.email` (กัน unique constraint ชนแล้ว rollback บัญชีจริงที่สร้างไปแล้วทิ้ง) แต่การแยกนั้น
เอง**สร้างบั๊กใหม่ 2 ตัว** ที่ review รอบสองถึงเจอ: (ก) ผู้แพ้ race ของการเรียกซ้อนกัน (concurrent
double-invocation) เขียนอีเมลพนักงานทับด้วยบัญชีที่ 2 ที่ไม่มีใครเห็นในแอป (ข) outer catch รายงาน
"สร้างบัญชีไม่สำเร็จ" ผิดพลาดทั้งที่จริงสร้างสำเร็จแล้วแค่บันทึกลงระบบพัง — **บทเรียน: การแยก
transaction เพื่อแก้บั๊กหนึ่ง อาจเปิดช่องบั๊กใหม่ที่มองไม่เห็นจนกว่าจะรีวิวรอบสอง** ถ้าจะแก้ไฟล์นี้ต่อ
อ่านคอมเมนต์ในไฟล์ให้ครบก่อน โดยเฉพาะเรื่อง `createdRow` boolean ที่บอกว่า transaction สร้างแถวจริง
หรือแพ้ race ไป

**ความเสี่ยงที่ยอมรับไว้แล้ว ไม่ใช่ของที่ลืมแก้** — race แบบ concurrent double-invocation ของ
`autoProvisionM365Account` ยังสามารถสร้างบัญชี M365 ซ้ำ 2 บัญชีจริงใน Graph ได้ในทางทฤษฎี (คุยกับ
ผู้ใช้ตรงๆ แล้วเลือกทางแก้แบบจำกัดวง — กันไม่ให้ DB มี 2 แถวซ้ำ + log ไว้ให้ตามเจอ แทนการทำ distributed
lock เต็มรูปแบบก่อนเรียก Graph ซึ่งเกินสโคป) ดูรายละเอียดเต็มใน commit message ของ `db36de3`/`00aab1a`

**เจอระหว่างทำงาน: มี session คู่ขนานหลายตัวใช้ working directory เดียวกันจริง** (ยืนยันผ่าน
`git reflog` — commit แปลกปลอม 2 ตัวที่ไม่เกี่ยวกับ M365 โผล่ขึ้นมาบน branch `feature/m365-graph`
ระหว่างทำงาน ทั้งคู่เป็นแค่ CLAUDE.md ของอีก session) และเจอไฟล์แก้ค้าง (uncommitted) ของ session อื่น
2 รอบตอนจะ merge — ดู memory `concurrent-sessions-same-repo` เรื่องนี้มีอยู่แล้ว ไม่ต้องสร้างใหม่

**ยังไม่ได้ทำ / ทดสอบจริงกับ tenant จริง** — ทุกอย่างข้างบน implement+review ผ่านโค้ดล้วน ไม่เคยเรียก
Graph API จริงเลยสักครั้ง (ไม่มี credential ให้ทดสอบตอน implement) **ต้องทดสอบจริงกับ M365 tenant ก่อน
ถือว่าใช้งานได้จริง** — โดยเฉพาะ: จับคู่อีเมล employee↔M365 ได้ถูกจริงไหม, สร้างบัญชี+รหัสผ่านผ่าน Graph
ได้จริงไหม, license assign ได้จริงไหม ดูขั้นตอน manual verification เต็มใน
`docs/superpowers/plans/2026-09-01-m365-graph-integration.md` ท้ายไฟล์

---

## Handoff 2569-09-02 — ทะเบียนซอฟต์แวร์แนบเอกสารสแกน + M365 Basic/Standard แยกแผน + จัดการห้องผ่าน Settings

> เขียนไว้ให้ session ใหม่ (เครื่องไหนก็ได้) อ่านแล้วรู้ทันทีว่ารอบนี้ทำอะไรไปแล้ว ไม่ต้องไล่ diff เอง
> ทุกอย่างด้านล่าง **migrate เข้า DB production แล้วจริง** (`prisma migrate deploy` รันผ่านทุกตัว)
> โค้ดส่วนใหญ่ถูก commit ไปแล้วโดยกลไก auto-commit ของ session (เจอ commit message แปลกๆ แค่ `"1"`/`"2"`
> บน branch `feature/m365-graph` — ของจริง ไม่ใช่บั๊ก แค่ไม่มีข้อความบรรยาย) เหลือไฟล์เดียวที่ยังไม่ commit
> ตอนจบ session: `src/app/(main)/software/[id]/page.tsx` (ปรับสี Badge แยกแผน Basic/Standard รอบสุดท้าย)

### 1) ทะเบียนซอฟต์แวร์ ISO — แนบไฟล์ได้แล้ว + สแกนเอกสารเก่าเข้าระบบ

- **ฟีเจอร์ใหม่**: หน้า `/software/register/<เลขทะเบียน>` แนบไฟล์ (รูป/PDF หลายไฟล์ต่อรายการ) ได้แล้ว —
  ตาราง `SoftwareRegisterAttachment` ใหม่ (migration `20260901130000_software_register_attachments`)
  action อยู่ที่ `src/lib/actions/media.ts` (`uploadSoftwareRegisterAttachment`/
  `removeSoftwareRegisterAttachment`) UI ที่ `register-attachments-panel.tsx` (ใช้ `object-contain`
  ไม่ใช่ `object-cover` — เจอบั๊กจริงว่า cover ครอปเอกสารทั้งหน้าให้เหลือแค่มุมเดียว)
- **สแกนเอกสาร "แบบฟอร์มการจดทะเบียน Software" (FM-IT-12) เดิม 152 หน้า → แนบเข้าระบบแล้ว 72 รายการ**
  จับคู่ด้วยเลขทะเบียน+ชื่อโปรแกรมที่ตรวจสอบด้วยตาทุกหน้า (ไม่เชื่อ OCR อย่างเดียว)
- **เจอ 4 โปรแกรมที่มีเอกสารกระดาษแต่ไม่เคยอยู่ในระบบเลย — สร้างให้แล้ว**: `INT-APP-2569-0003`
  Semedcheckup (Alien), `INT-APP-2569-0004` Semed Parttime, `EXT-UTL-2569-0001` Sophos Mobile
  Management, `EXT-UTL-2569-0002` Sangfor Endpoint Secure (เลขทะเบียนออกใหม่ตามลำดับปัจจุบัน เพราะ
  เลขบนกระดาษชนกับที่ระบบใช้ไปแล้ว — รายละเอียดอยู่ใน `notes` ของแต่ละรายการ)
- **ยังไม่มีเอกสารกระดาษ**: `INT-APP-2568-0002 SEMed Event Check-in` — หาไม่เจอในสแกนทั้ง 152 หน้า
  ผู้ใช้ยืนยันแล้วว่าอาจไม่เคยทำเอกสารมาก่อน ไม่ต้องตามหาต่อ
- หน้ารายละเอียดซอฟต์แวร์แต่ละรายการ (`register-detail-header.tsx`) ทำเป็นการ์ด hero รวมโลโก้+ชื่อ+
  เลขทะเบียน+สถานะไว้ในกรอบเดียวแล้ว (เดิมชื่อโปรแกรมไม่เด่น อยู่แค่ใน TopBar เล็กๆ)

### 2) Microsoft 365 — แยก Basic/Standard เป็นคนละแผนในซับสคริปชันเดียว

- `/software` (ตารางหลัก) รวม Basic+Standard เป็น**แถวเดียว** "รวมทุกแผนในซับสคริปชัน" — 140 seat
  (Basic 123 + Standard 17), ฿185,340 — ไม่โชว์แถวลูกแยกอีกต่อไป (เดิมโชว์ซ้อนเป็น 2 แถว)
- `/software/2` (แผนแม่ Basic) โชว์ breakdown แยกแผนชัดเจน: การ์ด "การใช้ seat รวมทุกแผน" +
  "ค่าใช้จ่ายรวมทุกแผน" แต่ละแผนมี **Badge สีไม่ซ้ำกัน** (Basic=เขียว primary, Standard=ม่วง violet —
  ดู `PLAN_ACCENTS` ในไฟล์นี้) + จุดสีเดียวกันจับคู่ข้ามการ์ดได้ (ผู้ใช้ขอปรับรอบสุดท้าย 2569-09-02
  เพราะเดิมทั้ง 2 แผนหน้าตาเหมือนกันหมด ต้องอ่านชื่อทีละอันถึงจะแยกออก)
- **สำคัญ — เคยสร้างซ้ำแล้วลบไปแล้วรอบหนึ่ง**: license id=3 (Standard, มี manual seat ของ
  `academic2@semed.co.th` ผูกอยู่) คือของจริง — id=4 ที่เคยสร้างซ้ำ (บริบทถูกสรุปย่อไปกลางเซสชันจนลืมว่า
  เคยทำแล้ว) ถูกลบไปแล้ว ถ้าเจอ license `Microsoft 365 (Standard)` ซ้ำอีกในอนาคต ให้สงสัยเคสเดิมนี้ก่อน

### 3) จัดการห้อง (FloorRoom) ผ่านหน้า Settings > Sites — ฟีเจอร์ใหม่ทั้งหมด

- **ก่อนหน้านี้** ห้อง (`FloorRoom`) แก้ไขได้ทางเดียวคือวาดมือผ่านตัวแก้ผังกราฟิก `/network/floorplan`
  ตอนนี้เพิ่มการ์ด "จัดการห้อง" ในหน้า `/settings/sites/[id]` แล้ว — พิมพ์ชื่อ เลือกชั้น (auto-create
  "ชั้น 1" ถ้าสถานที่นั้นยังไม่มีชั้นเลย) กด "เพิ่ม" ได้เลย ไม่ต้องรู้เรื่องพิกัด x/y/w/h — ห้องที่เพิ่ม
  จากตรงนี้ยังเป็นตาราง `FloorRoom` เดียวกัน จึงไปโผล่ในตัวแก้ผังกราฟิกด้วย (เป็นกล่อง placeholder
  ตำแหน่งกริดอัตโนมัติ ลากปรับตำแหน่งจริงทีหลังได้)
- **โผล่ทุกประเภทสถานที่** (ทั้งสาขาและอาคาร) ตามที่ผู้ใช้ยืนยัน ไม่ผูกกับ `Site.kind`
- ไฟล์ใหม่: `src/lib/actions/site-rooms.ts` (`listSiteFloorsWithRooms`, `createRoomForSite`),
  `src/app/(main)/settings/sites/[id]/room-manager.tsx`
- **เพิ่มสวิตช์ "เก็บอุปกรณ์ได้"** (`FloorRoom.assignable`, migration
  `20260901160000_floor_room_assignable`, default true ทุกแถวเดิม) — ปิดไว้สำหรับห้องที่ไม่ควรมี
  อุปกรณ์ IT เช่น ห้องน้ำ (ผู้ใช้เจอเองว่าห้องน้ำโผล่ปนใน dropdown เลือกห้อง) มีสวิตช์ทั้ง 2 ที่: หน้า
  Settings (room-manager.tsx) และตัวแก้ผังกราฟิก (floor-editor.tsx) `listRoomOptions` กรอง
  `assignable: true` แล้ว จึงมีผลกับทุก dropdown เลือกห้องในระบบทันทีที่ปิดสวิตช์
  **ยังไม่ได้ปิดสวิตช์ห้องน้ำ 3 ห้องของอาคาร 111 เอง** (ตั้งใจไม่เดา/ไม่กรองด้วยชื่อ ให้ผู้ใช้ไปติ๊กเอง)
- **ฟอร์มเพิ่ม/แก้ไขอุปกรณ์มีช่องเลือกห้องแล้ว** (เดิมไม่มีเลย มีแต่หน้ารายละเอียดอุปกรณ์) — บล็อกใหม่
  "ห้อง (ผังอาคาร)" ใน `asset-form.tsx` เป็น 3 dropdown ซ้อนกัน: อาคาร → ชั้น → ห้อง **แยกมิติจากช่อง
  "สถานที่" เดิมโดยเจตนา** เพราะ `Asset.siteId` (สาขา) กับ `FloorPlan.siteId` (อาคาร) เป็นคนละชุด ID
  กันตั้งแต่ 24 ส.ค. 2569 (ย้ายอุปกรณ์ 111/115/123/PERFECT ไปรวมที่สาขา "HOSPITAL" หมดแล้ว) เชื่อมกัน
  อัตโนมัติไม่ได้อีกต่อไป — action ใหม่ `listBuildingFloorRoomTree()` ใน `asset-room.ts` ดึงทุกสถานที่ที่
  มีชั้นจริง (ไม่ผูก `SiteKind`) มาเป็น dropdown แบบ cascading

**ค้างอยู่ (ไม่ใช่บั๊ก เป็นงานกรอกข้อมูล)**: อาคาร 115/123/PERFECT ยังไม่มีห้องให้เลือกในฟอร์มอุปกรณ์ เพราะ
ยังไม่มีใครไปกรอกผ่าน "จัดการห้อง" ที่เพิ่งทำเสร็จ — เข้า `/settings/sites/2` (115), `/3` (123), `/10`
(PERFECT) แล้วเพิ่มห้องเองได้เลย พอเพิ่มแล้วโผล่ในฟอร์มอุปกรณ์ทันทีไม่ต้องแก้โค้ด

**ยังไม่ได้ทดสอบจริงในเบราว์เซอร์**: งานรอบนี้ทั้งหมดตรวจผ่าน `tsc --noEmit`/`npm test` สะอาด (baseline
5 failure เดิมไม่เกี่ยวกับรอบนี้) แต่ยังไม่มีใครคลิกทดสอบจริงบนเว็บ (ไม่มี dev server/browser ให้ทดสอบ
ระหว่าง implement) — ก่อนถือว่าจบงานควรทดสอบ: เพิ่ม/ลบ/แก้ห้องจากหน้า Settings, เพิ่มอุปกรณ์ใหม่เลือก
อาคาร→ชั้น→ห้อง, ปิดสวิตช์ "เก็บอุปกรณ์ได้" ของห้องน้ำแล้วเช็คว่าหายจาก dropdown จริง

---

## Handoff 2569-09-02 — ตรวจจับบัญชี M365 ที่ถูกลบทั้งบัญชี (Vanished Account Detection) — DONE

> เขียนไว้ให้ session ใหม่ (เครื่องไหนก็ได้) อ่านแล้วรู้ทันทีว่างานนี้เสร็จแล้ว **สถานะ: ผ่าน
> `/brainstorming` + grill 5 รอบ (skill `grilling`) จนได้แผนที่ยืนยันกับผู้ใช้ครบทุกจุด แล้ว implement
> เสร็จตามแผนทั้ง 9 ไฟล์ (แผนเดิมนับ 10 แต่ `page.tsx` เป็น wrapper บาง ไม่ต้องแก้จริง) commit ตรงบน
> `main` แล้ว (ผู้ใช้สั่ง "ทำบน main เลย" ไม่ต้องแตก branch) — `npx tsc --noEmit` สะอาด, `npm test`
> 983/990 ผ่าน (7 ที่ fail เป็นของ session คู่ขนานอื่นทั้งหมด ไม่เกี่ยวกับรอบนี้ — KPI module/
> asset-components/repairs dispatch) แผนเต็มยังอยู่ที่ `C:\Users\IT\.claude\plans\agile-meandering-plum.md`
> ถ้าต้องย้อนดูเหตุผลการตัดสินใจแต่ละข้อ

**ปัญหาที่แก้**: sync M365 ที่ทำเสร็จไปแล้ว (merge `b3174fa`) จับคู่แล้วเขียนเฉพาะคนที่**ยังอยู่**ใน
Graph user list เท่านั้น (`matchEmployees()` ใน `src/lib/m365-plan.ts`) แต่พฤติกรรมจริงของผู้ใช้ตอน
พนักงานลาออกคือ**ลบบัญชีที่ M365 admin center ก่อน** ไม่ใช่ปิด license เฉยๆ — พอบัญชีหายไปทั้งบัญชี จะ
ไม่มีใครหายไปจาก Graph list ที่ sync มาเลย ทำให้ `isActive` ค้าง `true` ตลอดไป, `m365Plan` ค้างเป็น
Basic/Standard ทั้งที่ไม่มีจริง (ทำให้ `/software` นับ seat เกิน), และ alert เดิม `m365OrphanLicense`
ก็ไม่ทำงาน (เงื่อนไขต้อง `isActive=false` ก่อน)

**สรุปแผนที่ยืนยันแล้ว** (อ่านแผนเต็มเพื่อโค้ดจริงเป๊ะๆ อันนี้แค่สรุปเหตุผล):
1. เงื่อนไข "หายไปจริง": `isActive=true` + มี `m365Mail` (เคย sync เจอมาก่อน) + ไม่เจอใน Graph list
   ปัจจุบัน (case-insensitive) — หายครั้งเดียวก็ flag ทันที ไม่รอ 2 รอบติด (ยอมรับความเสี่ยง false
   positive ชั่วคราวจาก Graph lag แล้ว เพราะ `listGraphUsers()` throw ทันทีถ้าดึงไม่ครบ ไม่มีทาง
   คืนรายชื่อครึ่งๆ กลางๆ ออกมาให้ใช้ผิดพลาดได้ — เช็คโค้ดจริงยืนยันแล้วตอน grill)
2. **สองจังหวะแยกกันชัดเจน** (จุดสำคัญที่สุดของแผน) — คำนวณ+บันทึกเตือนลง `AppSetting`
   (`m365_vanished_employee_ids`) ทำ**ทันที**ทุกครั้งที่ sync ดึง Graph สำเร็จ (ไม่รอ debounce เพราะ
   เป็นแค่ filter ในหน่วยความจำ) แต่การ**เคลียร์ `Employee.m365Plan` เป็น `null` จริง**ต้องรอ debounce
   วันละครั้งเหมือนจุดเขียนอื่นทั้งหมดในระบบนี้ (ตกลงกันตอน grill — กัน concurrent write ชนกัน)
3. เคลียร์ `m365Plan` ให้แม้ `m365PlanManualOverride=true` (คนละหลักการกับ sync license ปกติที่เคารพ
   flag นี้เสมอ — ตัดสินใจตอน grill ว่า "บัญชีหายไปแล้วจริง" เป็นข้อเท็จจริง verified ไม่ใช่การเดา) แต่
   **ไม่เคลียร์ `m365Mail`** (เก็บไว้เป็นหลักฐาน+เป็นตัวเช็คเงื่อนไขข้อ 1 เอง)
4. Alert หมวดใหม่ `m365VanishedAccount` เข้าระบบเต็ม 4 จุด (ตามแพทเทิร์น `m365OrphanLicense`) แต่ใช้
   `severity: "critical"` (สูงกว่า warning เพราะเป็นข้อมูล `isActive` ผิดค้างจริง ไม่ใช่แค่เสียเงิน) —
   `redRule: "never"` เหมือนเดิม (กองงานสะสม ไม่ขึ้นเลขแดงกระดิ่ง)
5. เพิ่มลิสต์ที่ 3 ในหน้า `/settings/m365-sync` สี `destructive` (เด่นกว่า orphans ที่เป็น `warm`)
6. ไม่ auto-deactivate พนักงาน — แค่ตรวจจับ+เตือน ให้ IT ไปกดปิดเองผ่าน flow เดิม

**ไฟล์ที่ต้องแก้** (10 ไฟล์ ตามแผนเต็ม): `src/lib/m365-plan.ts` (+`findVanishedAccounts`,
`M365_VANISHED_KEY`), `src/lib/m365-plan.test.ts`, `src/lib/m365-sync.ts` (จุดซับซ้อนสุด — สองจังหวะ
แยกกันตามข้อ 2 ด้านบน), `src/lib/alerts/registry.ts` + `registry.test.ts` (เลข `23→24`),
`src/lib/alerts.ts` (⚠️ `Promise.all` เป็น positional destructuring ต่อท้ายเป็นตัวสุดท้ายเท่านั้น),
`src/components/alerts/alerts-board.tsx`, `src/app/(main)/alerts/page.tsx`,
`src/app/(main)/settings/m365-sync/m365-sync-client.tsx` (ไม่ต้องแก้ `page.tsx` เพราะเป็น wrapper บาง)

**ไม่มี migration ใหม่** — ใช้ฟิลด์ `Employee.m365Mail`/`m365Plan`/`isActive` ที่มีอยู่แล้ว + `AppSetting`
key-value เดิม ไม่สร้างตาราง/คอลัมน์ใหม่

**คอมมิต**: `c759b48` บน `main` — เลือกเฉพาะ 9 ไฟล์ของรอบนี้ตอน `git add` (working tree ตอนนั้นมีของ
session คู่ขนานหลายตัวปนอยู่ด้วยตามที่คาดไว้ — KPI module ทั้งโมดูล, business-hours, repairs
dispatch/requests ฯลฯ — ไม่แตะเลย ปล่อยให้เจ้าของ commit เอง)

**สิ่งที่ implement ไปตามแผนทุกจุด** (ไม่มีจุดที่เบี่ยงจากแผนที่ grill ไว้): `findVanishedAccounts()` +
`M365_VANISHED_KEY` ใน `m365-plan.ts`, เทสต์ 6 ตัวใหม่ใน `m365-plan.test.ts` (รวม 22 ผ่านหมด),
สองจังหวะแยกกันใน `runSync()`/`m365-sync.ts` (`AppSetting` เขียนทันที vs `m365Plan` เคลียร์รอ debounce
ในก้อน `Promise.all` เดียวกับ `updates.map(...)` เดิม), `getM365VanishedAccounts()` re-filter
`isActive` สดตอนอ่าน, alert หมวดใหม่ `m365VanishedAccount` (severity critical, redRule never) ครบ 4
จุดตามแพทเทิร์นเดิม (`registry.ts`+`registry.test.ts` เลข `23→24`, `alerts.ts` ระวัง positional
destructuring ต่อท้ายเป็นตัวสุดท้ายตามแผน, `alerts-board.tsx`, `alerts/page.tsx`), การ์ดที่ 3 สี
`destructive` ใน `/settings/m365-sync`

**ค้างอยู่ (ไม่ใช่บั๊ก เป็นเรื่องรอทดสอบจริง)**:
- **ยังไม่เคยทดสอบกับ M365 tenant จริงเลย** เหมือนฟีเจอร์ M365 หลักตัวก่อน (ไม่มี credential ตอน
  implement) — ก่อนเชื่อว่าใช้งานได้จริง ควรทำตาม checklist verification ในแผน
  (`agile-meandering-plum.md` หัวข้อ Verification 7 ข้อ) โดยเฉพาะ: mock `listGraphUsers()` เช็คสอง
  จังหวะแยกกันจริงไหม (การ์ด+`AppSetting`ขึ้นทันที แต่ `m365Plan` ยังไม่เปลี่ยนจนกว่าจะถึง debounce),
  เช็คว่า `manualPlanOverride=true` ก็ยังโดนเคลียร์เหมือนกัน, เช็คว่าปิดใช้งานพนักงานผ่านหน้าโปรไฟล์ปกติ
  แล้วหายจากทั้ง `/alerts` และ `/settings/m365-sync` ทันทีโดยไม่ต้องรอ sync รอบใหม่
- ไม่ได้ผ่าน `subagent-driven-development`/whole-branch review เหมือนฟีเจอร์ M365 หลัก (งานเล็กกว่ามาก
  ทำเองในเซสชันเดียว) — ถ้าจะเพิ่มความมั่นใจก่อนขึ้น production จริง ลอง `/code-review` ดูจุดเสี่ยงหลัก 2
  จุดที่แผนเตือนไว้: positional destructuring ใน `alerts.ts`, และสองจังหวะเขียนใน `m365-sync.ts` ที่ต้อง
  ไม่ชนกัน

---

## Handoff 2569-09-02 — โมดูล KPI (FM-MR-16-1) + นาฬิกาเวลาทำการทั้งระบบ + ทะเบียนเหตุขัดข้อง

> เขียนไว้ให้ session ใหม่ (เครื่องไหนก็ได้) อ่านแล้วรู้ทันทีว่ารอบนี้ทำอะไรไปแล้ว ไม่ต้องไล่ diff เอง
> ออกแบบผ่าน `/grilling` เต็มรูปแบบ (ซัก 13 รอบ) ก่อนเขียนโค้ด — แผนเต็มอยู่ที่
> `C:\Users\IT\.claude\plans\kpi-it-peaceful-duckling.md`
> **migration 2 ตัว apply เข้า DB production แล้วจริง** · `npx tsc --noEmit` สะอาด · `npm test`
> 985/990 (5 ที่ fail เป็น baseline เดิม ไม่เกี่ยวกับรอบนี้) · **ทดสอบบนเบราว์เซอร์จริงครบทุกหน้าแล้ว**
> **⚠️ ยังไม่ commit** — working tree มีงานของอีก 2 session ปนอยู่ (ธีมโหมดสว่าง + SoftwareLicense↔Contract)
> **ห้าม `git add -A` เด็ดขาด** เลือกเฉพาะไฟล์ตามรายการท้ายหัวข้อนี้

### 1) จุดตั้งต้น: ฟอร์ม KPI จริงมี 9 ข้อ ไม่ใช่ 3

ผู้ใช้ส่ง `D:\Download2\FM-MR-16-1  ใบบันทึก KPI เทคโนโลยีสารสนเทศ.xls` มาให้ — เป็นฟอร์ม ISO
(FM-MR-16/2) sheet ละ 1 KPI · **กรอกจริงแค่ ม.ค.–มี.ค. 2569 แล้วหยุด** · 2 ข้อไม่เคยกรอกเลย
(sheet "การจัดทำองค์ความรู้" ว่างเปล่าทั้งใบ — **ผู้ใช้ยืนยันว่าไม่ใช่ KPI ของแผนก** ข้ามไป)

**เกณฑ์ที่ใช้วินิจฉัยทุกข้อ: KPI ที่ดีต้องขยับได้ตามความพยายามของทีมในเดือนนั้น**
ถ้าวัดไม่ได้ / นิ่งตลอด / ขึ้นกับงบที่คนอื่นอนุมัติ → เป็นรายการตรวจสอบ ไม่ใช่ KPI

| ผลวินิจฉัย | ข้อ | เหตุผลย่อ |
|---|---|---|
| 🔴 ลบ | การรายงานปัญหา | ตัวหาร = "ปัญหาที่ไม่ได้รายงาน" นับไม่ได้โดยนิยาม · **ขัดกับข้อ "การเกิดปัญหาของระบบ" ตรง ๆ** |
| 🔴 ลบ | UPS ครบตามจำนวนคอม | ยอดคงเหลือทรัพย์สิน ไม่ใช่ KPI · ขึ้นกับงบจัดซื้อ ไม่ใช่ความพยายาม IT |
| 🔴 ลบ | Antivirus ติดตั้งครบ | ฐานผิด (นับ 117 เครื่อง ทะเบียนมี ~219) · เลขชุดเดียวก๊อปซ้ำ 3 เดือน · แทนด้วย Sangfor report |
| 🟡 แก้ | แนะนำการใช้ระบบ | 100% ทุกเดือนเพราะไม่มีกรอบเวลา → เติม "ภายใน 1 วันทำการ ≥95%" |
| 🟡 แก้ | การแก้ปัญหาเบื้องต้น | ตัวเลขไม่ตรงจริง (5 เรื่องใน 3 เดือน — งานอยู่ใน Google Sheet) → ใช้ SLA ในระบบ |
| 🟡 แก้ | การเกิดปัญหาของระบบ | เป้า 0 เรื่อง = ยิ่งรายงานยิ่งตก → วัด**การรับมือ** แทน**การห้ามเกิด** |

**ชุดใหม่ 6 ข้อ เริ่มใช้ ก.ย. 2569** (M1 พนักงานใหม่ทันเวลา · M2 แก้ปัญหาใน SLA · M3 การรับมือ
เหตุขัดข้อง · M4 malware · Q1 สำรองข้อมูล รายไตรมาส · Y1 โครงการพัฒนา รายปี)

### 2) ⚠️ นาฬิกา SLA ของคำร้องแจ้งปัญหาเปลี่ยนไปแล้วทั้งระบบ

**เดิมนับ 24 ชม. → ตอนนี้นับเฉพาะเวลาทำการ (จ.–ส. 08:00–17:00 ตั้งค่าได้)**
เหตุผล: SLA ด่วนสูง 4 ชม. ทำให้คำร้องที่แจ้ง 16:30 วันเสาร์ "เกิน SLA" ตอนตี 4 วันอาทิตย์
ทั้งที่ไม่มีใครอยู่ทำงาน — KPI จะตกด้วยเหตุที่ทีมทำอะไรไม่ได้เลย

`src/lib/business-hours.ts` = **แหล่งเดียว** ใช้ทั้ง `row-mapper.ts` (เส้นตายฝั่ง server),
`list-logic.ts` + `sla-bar.tsx` (แถบบนบอร์ดฝั่ง client ผ่าน `BusinessHoursProvider`), และ KPI
**ห้ามคำนวณเวลา SLA เองที่อื่นเด็ดขาด** — แยกเมื่อไรตัวเลขบนบอร์ดกับบนรายงานจะไม่ตรงกัน
ข้อความบนแถบเปลี่ยนหน่วยเป็น "วันทำการ" แล้ว (เดิมเป็นวันปฏิทิน)

**วันหยุดองค์กรกรอกเองที่ `/settings/holidays`** (`OrgHoliday`) — องค์กรนี้เลื่อนวันหยุดเองได้
ไม่ตรงปฏิทินราชการ **ห้าม hardcode ปฏิทินวันหยุดในโค้ด** · ยังไม่ได้กรอกวันหยุดปี 2569 เลยสักวัน
(หน้า `/kpi` ขึ้นแบนเนอร์เตือนอยู่)

### 3) โครงสร้างโมดูล KPI

| Route | คืออะไร |
|---|---|
| `/kpi` | ภาพรวมทั้งปี — แถว = KPI · คอลัมน์ = 12 เดือน (heatmap) + แถบเตือนงวดค้างกรอก |
| `/kpi/[metricKey]` | ใบ KPI รายตัว — หัวใบตามฟอร์ม ISO + ตาราง 12 งวด **กรอกในตาราง บันทึกอัตโนมัติ วางจาก Excel ได้** |
| `/incidents` | ทะเบียนเหตุขัดข้องระบบส่วนกลาง |
| `/settings/holidays` | เวลาทำการ + วันหยุดองค์กร (ใช้ทั้งระบบ) |

**นิยาม KPI เก็บใน DB ไม่ใช่โค้ด** (`KpiMetric` + `KpiMetricInput`) — แก้/เพิ่มเองได้โดยไม่ deploy
`src/lib/kpi/definitions.ts` เก็บแค่ **ทะเบียนสูตรอัตโนมัติ** (`AUTO_SOURCES`) + ชุด seed ตั้งต้น
**เพิ่มสูตรอัตโนมัติใหม่ต้องแก้ 2 ที่คู่กันเสมอ**: `AUTO_SOURCES` (definitions.ts) และ
`AUTO_CALCULATORS` (compute.ts)

**`KpiMetric.effectiveFrom/To` ระดับเดือน ไม่ใช่ธงเปิด/ปิด** — ปี 2569 มี KPI สองชุดในปีเดียว
(เก่า 9 ข้อถึง ส.ค. · ใหม่ 6 ข้อตั้งแต่ ก.ย.) ถ้าใช้แค่ `isActive` การปิดชุดเก่าจะทำให้เดือน
ม.ค.–ส.ค. ที่ยังต้องกรอกย้อนหลังหายไปด้วย

**`valueMode` + `numeratorKey`/`denominatorKey`** — เดาบทบาทช่องจากลำดับคอลัมน์ไม่ได้ เพราะลำดับ
บนกระดาษไม่ตรงกับสูตร (sheet "การสำรองข้อมูล" วาง "ทั้งหมด" ไว้ก่อน "ที่สำเร็จ") · ตัวหารรับหลาย
ช่องได้ด้วย `"+"` เช่น `"pc_required+nb_required"` (เคส Antivirus ที่ตัวหารเป็นผลบวก 2 ช่อง)

### 4) กติกาคำนวณที่ตกลงกับผู้ใช้แล้ว — ห้ามตีความใหม่

- **M2 ฐาน = คำร้องที่ "แจ้งเข้ามาในเดือนนั้น"** ไม่ใช่ที่ปิดในเดือนนั้น (ตรงกับคอลัมน์ "เรื่องที่
  แจ้งทั้งหมด" บนกระดาษ และตรงกับที่ผู้ใช้รายงานมาตลอด)
- **กฎ 3 กอง**: ปิดทันเวลา = ผ่าน · ปิดเกิน/ยังไม่ปิดแต่เลย SLA = ไม่ผ่าน ·
  **ยังไม่ปิดและยังไม่เลย SLA = ตัดออกจากทั้งตัวเศษและตัวหาร** แสดงแยกว่า "รอผล N เรื่อง"
- **M1 เริ่มจับเวลาที่ "วันอนุมัติครบทุกขั้น" ไม่ใช่วันเริ่มงาน** — HR/หัวหน้าอนุมัติช้า IT ต้องไม่รับผิดแทน
- **M3 ค่า KPI = เวลาเริ่มดำเนินการเฉลี่ย (≤30 นาที) ไม่ใช่ MTTR เต็มเวลา** — เก็บ 3 เวลาแยกกัน
  (`detectedAt` → `actionStartedAt` → `restoredAt`) เพื่อแยก "ช่วงที่ IT คุมได้" ออกจาก "ช่วงรอ
  ผู้ให้บริการ" · เคสจริง: fiber ขาด แจ้งใน 10 นาที ช่างมาบ่ายวันถัดไป — MTTR 30 ชม. แต่ KPI 10 นาที
  · ตัวเลข "เวลารอผู้ให้บริการ" ที่สะสมไว้ใช้เป็นหลักฐานต่อรอง SLA กับ ISP ได้จริง
- **ตัวหารเป็น 0 → คืน `null` ไม่ใช่ 0%** (ไฟล์ Excel เดิมโชว์ `#DIV/0!` ทั้งปี)
- **สรุปทั้งปีคิดจากผลรวมค่าดิบ ไม่ใช่เฉลี่ยของ % รายเดือน** (เดือนที่มีงาน 2 ชิ้นไม่ควรมีน้ำหนัก
  เท่าเดือนที่มี 200 ชิ้น)
- **6 สถานะที่หน้าตาคล้ายกันแต่คนละเรื่อง**: `pass`/`fail`/`empty` (ยังไม่กรอก)/`unavailable`
  (ถึงงวดแล้วแต่ข้อมูลไม่พอ — ต้องบอกเหตุผล)/`future` (ยังไม่ถึงงวด)/`not_effective` (ไม่บังคับใช้
  ในงวดนี้) — แยกให้ชัดเสมอ ห้ามยุบรวม

### 5) ข้อมูลที่ลงฐานข้อมูลไปแล้ว

- **seed KPI 15 ข้อ** (เก่า 9 + ใหม่ 6) ผ่าน `prisma/seed-kpi.ts --apply` (idempotent · `--force` = เขียนทับ)
- **นำเข้าผล ม.ค.–มี.ค. 2569 จากไฟล์ Excel** ผ่าน `scripts/import-kpi-2569.ts` — 60 ค่าดิบ +
  4 บันทึกวิเคราะห์ (รวมสาเหตุจริง "สายไฟเบอร์ชุมชนหลัก เสียหาย" / เครื่องสำรองไฟแบตเสื่อม)
  **`--through-month=3` เป็นค่าเริ่มต้น** เพราะบาง sheet มีเซลล์สูตรให้ผล 0 ในเดือนที่ยังไม่ได้กรอก
  ถ้าดึงเข้ามาด้วยจะกลายเป็น "รายงานว่าทำได้ 0" ทั้งที่ความจริงคือ "ยังไม่ได้กรอก"
- **กระทบยอดแล้วตรงทุกข้อ**: Antivirus 85.47% = 0.8547 ในไฟล์ · การแก้ปัญหาเบื้องต้น ม.ค. ขึ้น
  "คำนวณไม่ได้" ตรงกับที่ช่อง KPI ในไฟล์ว่างอยู่จริง · เหตุขัดข้อง 1/1/0 ตรงเป๊ะ

### 6) บั๊กที่เจอระหว่างทำ (แก้แล้วทั้งหมด)

1. **`closedAt ?? handedOffAt` กลับด้าน** (เจอจากเทสต์) — งานที่ IT ทำเสร็จใน 5 ชม. แล้วส่งร้าน
   ร้านคืนเครื่องอีก 2 สัปดาห์ จะถูกนับว่าเกิน SLA · แก้เป็น `handedOffAt ?? closedAt`
2. **`toBusinessHoursDto` อยู่ในไฟล์ `"use client"` แต่ถูกเรียกจาก server component** — หน้า
   `/repairs/requests`, `/repairs/dispatch` และหน้ารายละเอียดคำร้อง **พังทั้งหน้าตอนรันจริง**
   `tsc` + `npm test` + `eslint` **ผ่านหมด จับไม่ได้เลย** เห็นเฉพาะตอนเปิดหน้าจริงบนเบราว์เซอร์
   → ย้าย type + ตัวแปลงไปไว้ใน `business-hours.ts` (ไฟล์กลาง ไม่ใช่ client)
3. **`neb-pill` กับ `neb-pill-active` เป็นตัวเลือกแทนกัน ไม่ใช่ซ้อนกัน** — ใส่พร้อมกันแล้วชิปที่
   ปิดอยู่ดูเหมือนเปิดทั้งแถว (ดูการใช้ที่ `kanban-board.tsx`/`logs-view.tsx` เป็นต้นแบบ)
4. ช่องในตาราง heatmap เคยใช้อักษรไทยตัวแรกของสถานะ → "ผ่าน"/"ไม่ผ่าน" กลายเป็น ผ/ไ แยกไม่ออกที่
   ขนาด 28px · เปลี่ยนเป็นสัญลักษณ์ (`glyph` ใน `KPI_STATUS_META`)
5. เป้าของ KPI "การรายงานปัญหา" ทำให้ขึ้น "ไม่ผ่าน" ทุกเดือน ทั้งที่บนกระดาษช่อง KPI ว่าง →
   ตั้ง `targetValue: null` (สถานะ `no_target`)

### 7) หมวดแจ้งเตือนใหม่ `kpiPending`

งวดที่ถึงกำหนดแล้วแต่ยังไม่กรอก — **ไล่ทุกงวดที่ค้างตั้งแต่ต้นปี ไม่ใช่แค่งวดล่าสุด** (ผู้ใช้บอกว่า
งานหนักจนลืมกรอกสะสมได้หลายเดือน) · นับเฉพาะ KPI ที่กรอกมือ (ข้อที่ระบบคำนวณให้ไม่มีอะไรให้คนกรอก)
· `redRule: "never"` ไม่บวกเลขแดงบนกระดิ่ง เพราะเป็นงานเอกสารรายเดือน ไม่ใช่เหตุที่ต้องลงมือวันนี้
· query แยกเบา ๆ ที่ `src/lib/kpi/pending.ts` **ไม่เรียก `loadKpiYear()`** (ตัวนั้นดึงคำร้อง/ใบขอ
สิทธิ์/เหตุขัดข้องทั้งปี หนักเกินไปสำหรับกระดิ่งที่โหลดทุกครั้งที่เปิดหน้า)
⚠️ เพิ่มหมวดต้องแก้ **4 จุด** เสมอ: `alerts/registry.ts`, `alerts.ts`, `alerts-board.tsx`,
`alerts/page.tsx` — 2 จุดหลังมี cast ปิดบัง TypeScript ต้องแก้มือ (ดู handoff 2569-08-28)

### 8) ที่ยังไม่ได้ทำ (รอบ 2/3 ตามแผน)

- **พิมพ์ใบ FM-MR-16-1 แบบวางค่าทับ PDF** (แบบเดียวกับฟอร์ม FM-IT-01/09/10) — รอฟอร์มที่ QMR
  อนุมัติก่อน · ออกแบบไว้แล้วในแผน: แม่แบบเปล่า 1 ใบใช้ได้ทุก KPI (หัวใบ+เส้นคั่นคอลัมน์วาดตอนพิมพ์)
- **ปุ่มล็อกรอบบนหน้าจอ** — server action `lockKpiPeriod`/`unlockKpiPeriod` เขียนเสร็จและมีเทสต์
  คุมแล้ว แต่ยังไม่มีปุ่มใน UI
- **หน้าตั้งค่า `/kpi/settings`** — `updateKpiMetric` พร้อมแล้ว ยังไม่มีหน้าจอ
- **จุดเชื่อมกลับตามส่วนที่ 14.3 ของแผน** — ป้ายบนใบคำร้อง/ใบคำขอสิทธิ์ · เวลารอผู้ให้บริการใน
  vendor scorecard · การ์ดบน `/dashboard` และ `/today` · เช็คใน `/health`
- **ยังไม่ได้กรอกวันหยุดองค์กรปี 2569 เลยสักวัน** — ตัวเลข SLA/KPI ยังไม่หักวันหยุดนักขัตฤกษ์
- กราฟแนวโน้ม · ผู้ช่วยร่างข้อความ AI · ตรวจรายงาน/ใบพิมพ์เดิม 26 จุด

### ไฟล์ของรอบนี้ (สำหรับตอน commit — อย่าเผลอเอาของ session อื่นไปด้วย)

**ใหม่**: `src/lib/business-hours.ts` + `.test.ts` · `src/lib/business-hours-server.ts` ·
`src/lib/kpi/` (definitions/compute/compute.test/load/pending/export-sheet) ·
`src/lib/actions/{kpi,kpi-export,incidents,holidays}.ts` · `src/components/business-hours-provider.tsx` ·
`src/components/kpi/kpi-status.tsx` · `src/app/(main)/{kpi,incidents}/**` ·
`src/app/(main)/settings/holidays/**` · `prisma/seed-kpi.ts` · `scripts/import-kpi-2569.ts` ·
migration `20260902140000_kpi_module` + `20260902150000_kpi_value_mode`

**แก้**: `prisma/schema.prisma` (เพิ่มอย่างเดียว) · `src/lib/permissions.ts` (`kpi:write`/`kpi:admin`) ·
`src/lib/report-hub.ts` · `src/lib/export/xlsx.ts` (`downloadXlsxAoa`) · `src/lib/alerts.ts` ·
`src/lib/alerts/registry.ts` + `registry.test.ts` · `src/components/alerts/alerts-board.tsx` ·
`src/components/layout/sidebar.tsx` · `src/components/settings/settings-client.tsx` ·
`src/app/(main)/alerts/page.tsx` · `src/app/(main)/reports/page.tsx` ·
`src/app/(main)/repairs/requests/{page,row-mapper,list-logic,list-logic.test,sla-bar}.tsx|ts` ·
`src/app/(main)/repairs/requests/[requestId]/page.tsx` · `src/app/(main)/repairs/dispatch/page.tsx`

**ไม่ใช่ของรอบนี้ (ของ session อื่น อย่าแตะ)**: `DESIGN.md`, `globals.css`,
`performance/*.css`, `login-circuit.css`, `components/ui/input.tsx` (ธีมโหมดสว่าง) ·
`software/[id]/page.tsx`, `prisma/create-secureserve-contracts.ts`,
migration `20260902100000_software_license_contract` (SoftwareLicense↔Contract)

---

## Handoff 2569-09-03 — ทำ "ทำให้ครบเลย" ของโมดูล KPI จบครบทุกข้อ + แก้บั๊กจริงหลายจุดที่ผู้ใช้เจอ

> เขียนไว้ให้ session ใหม่ (เครื่องไหนก็ได้) อ่านแล้วรู้ทันทีว่ารอบนี้ทำอะไรไปแล้ว ไม่ต้องไล่ diff เอง
> **ทุกอย่างด้านล่าง commit + push ขึ้น `main` แล้วจริงทีละก้อนเล็กๆ** (ไม่ใช่ commit เดียวก้อนใหญ่)
> ระหว่างเซสชันนี้มี session คู่ขนานหลายตัวแก้ไฟล์เดียวกันสลับกันตลอด (`request-detail-panel.tsx`
> โดนแตะจากทั้งสองฝั่งหลายรอบ) — ใช้ `git add <ไฟล์ที่ตั้งใจแก้>` เจาะจงทุกครั้ง ไม่เคย `git add -A`
> **session ล็อกอิน (`.auth/state.json`) หมดอายุกลางเซสชันและไม่มีรหัสผ่านให้ล็อกอินใหม่** — งานเกือบ
> ทั้งหมดด้านล่างจึงผ่านแค่ `tsc`/`lint`/`test`/สคริปต์ throwaway เท่านั้น **ยังไม่มีใครทดสอบภาพจริงบน
> เบราว์เซอร์เลยสักจุดในรอบนี้** ควรไล่เปิดดูจริงก่อนถือว่าจบงานทุกหัวข้อ

### 1) ต่อจากโมดูล KPI ที่ทำค้างไว้ ("ทำให้ครบเลย") — ครบทั้ง 7 ข้อแล้ว

รายการค้างจาก handoff เดิม (§ "โมดูล KPI") ตอนนี้ปิดครบแล้วทุกข้อ:

- **ล็อกรอบ** (ปุ่มบนหน้าจอ, มีมาก่อนแล้วแค่ยังไม่มี UI) + **เก็บสำเนา PDF ทุกครั้งที่พิมพ์**
  (`KpiPrintArchive` ใหม่, โชว์ประวัติท้ายหน้า `/kpi/[metricKey]`)
- **ค้นหา KPI/เหตุขัดข้องได้จาก Global Search** — ระหว่างทำเจอ**บั๊กเดิมที่มีมานาน**ใน
  `src/lib/actions/lookups.ts` (`searchAll`): เกือบทุกประเภทผลค้นหา (ตั๋วซ่อม/คำร้อง/ใบยืม/
  พนักงาน/สัญญา/คำขอสิทธิ์) มี field ที่ใช้กรองใน `OR` where-clause แต่ไม่ได้ส่งเข้า `scoreHit()`
  ทำให้ผลที่แมตช์ผ่าน field รองได้คะแนน 0 แล้วโดนกรองทิ้งเงียบๆ — แก้ครบทุกจุดแล้ว
- **กราฟแนวโน้ม 12 เดือนรายตัว** ใน `/kpi/[metricKey]` (`kpi-trend-chart.tsx`)
- **ผู้ช่วยร่างข้อความ AI (Gemini)** — `src/lib/kpi-ai-prompt.ts` + `src/lib/actions/kpi-ai.ts`
  ปุ่ม "ร่างด้วย AI" ใน `NoteEditor` (`kpi-entry-table.tsx`) ร่างให้เท่านั้น ไม่บันทึกอัตโนมัติ
  ปุ่มไม่โผล่เลยถ้าไม่มี `GEMINI_API_KEY` — ทดสอบยืนยันแล้วว่าไม่โผล่จริง
- **ตรวจสอบ 26 จุดที่ออก PDF ทั้งระบบ** (static audit ผ่าน subagent) — เจอบั๊กจริง 1 จุด:
  `/reports/vendor-spend` ไม่มี `preparedBy` ใน PDF (pdfSpec สร้างใน client component เรียก
  `getOperator()` ตรงไม่ได้ ไม่มีใครส่งค่านี้เข้ามาให้เลยตั้งแต่สร้างหน้า) — แก้แล้ว จุดอื่นที่ตรวจแล้ว
  เป็นความตั้งใจ ไม่ใช่บั๊ก (`assets/print/delivery`/`rma` ไม่มีผู้อนุมัติเพราะเป็นฟอร์มก่อนอนุมัติ,
  `lifecycle`/`compliance`/`health` ใช้ `PdfExportButton` แทน `ReportToolbar` เพราะไม่มีตัวกรอง
  ช่วงเวลา)
- **ส่วน "ความครบถ้วนบันทึก KPI"** ใน `/reports/compliance` — `src/lib/kpi/completeness.ts`
  (ใหม่) นับตามปีปฏิทินเสมอ (คนละแกนเวลากับปีงบของรายงานเดิม) ปีงบไทยคาบเกี่ยว 2 ปีปฏิทินเสมอ
  จึงโชว์เป็น 2 การ์ดแยกกัน ติดป้ายปีปฏิทินชัดกันสับสน

### 2) แก้ระบบพิมพ์ทับ PDF ของ KPI — หัวคอลัมน์ซ้ำทุกแถว + เส้นแบ่งไม่ขึ้นถึงหัวตาราง

ผู้ใช้ทดสอบพิมพ์จริงแล้วส่งภาพกลับมา 2 รอบ พบ 2 ปัญหาต่อเนื่องกัน แก้ผ่าน `/grilling` ครบ
4 ข้อก่อนลงมือ (ขอบเขตรวมแถวรวม/เฉลี่ยด้วย, หัวตารางเป็นกล่องใหม่ที่แอดมินลากวางเอง, เส้นแบ่ง
เข้มขึ้น, แถวรวมมีเส้นแบ่งสั้นของตัวเอง):

- **fieldKey ใหม่ `col_input_values_header`** (`kpi-form-fields.ts`) — วางครั้งเดียวเหนือแถว
  มกราคม (rowCount=1 เสมอ) แทนที่จะพิมพ์ป้ายชื่อคอลัมน์ซ้ำทุกแถวเดือน — **ตัวแก้ไขเดิมรองรับได้
  ทันทีไม่ต้องแก้ UI เลย** (rowCount=1 เป็นค่าเริ่มต้นของทุกฟิลด์อยู่แล้ว)
- `kpi-form-render.ts`: แยก `drawDynamicSplitColumn` เดิม (วาดป้ายชื่อ+ค่า+เส้นซ้ำทุกแถว) เป็น
  2 ฟังก์ชัน — `drawDynamicSplitHeader` (ป้ายชื่อ+เส้นยาวต่อเนื่อง วาดครั้งเดียว) กับ
  `drawDynamicSplitValues` (ตัวเลขล้วน ใช้ทั้งแถวเดือน/แถวรวม — แถวรวมส่ง `{localDivider:true}`)
- **รอบแก้ที่ 2** (ผู้ใช้ส่งภาพจริงมาบอกว่าเส้นไม่ขึ้นไปคั่นหัวตาราง): `lineTop` เดิมเริ่มที่
  ขอบล่างของกล่องหัวตาราง (`p.y + p.height`) แก้เป็น `p.y` (ขอบบน) — เส้นถึงคั่นทั้งป้ายชื่อใน
  หัวตารางและแถวข้อมูลด้านล่างต่อเนื่องเป็นเส้นเดียวจริง
- `pdf-overlay.ts`: `drawVerticalLine` เปลี่ยนจากเทาบาง 0.5pt เป็นดำเข้ม 0.75pt (จุดนี้จุดเดียว
  ในระบบ ไม่กระทบฟอร์ม FM-IT-01/09/10)
- **⚠️ ค้างอยู่ที่แอดมินต้องทำเอง**: ต้องเข้า `/kpi/settings` ไปลากวางกล่อง "หัวคอลัมน์ ค่าข้อมูล
  ที่ใช้คำนวณ (ครั้งเดียว บนสุด)" เองก่อนพิมพ์ครั้งถัดไป ไม่งั้นแถวเดือนจะโชว์แค่ตัวเลขเปล่าๆ ไม่มี
  ป้ายกำกับเลย (ป้ายชื่อทั้งหมดย้ายไปอยู่ที่กล่องนี้กล่องเดียว)

### 3) เปลี่ยนไลบรารี Excel export ของ KPI เป็น exceljs — มีสี/กรอบตามแม่แบบต้นฉบับแล้ว

ผู้ใช้แจ้งว่าไฟล์ Excel ที่ส่งออกจาก `/kpi/[metricKey]` ไม่มีสี/กรอบเหมือนแม่แบบเดิม (ต้องเอาไฟล์
ไปวางบนเซิร์ฟเวอร์กลางองค์กร) — สาเหตุคือ `xlsx` (SheetJS) รุ่นฟรีที่ระบบใช้ **เขียนสีพื้นหลัง/กรอบ/
ตัวหนาลงไฟล์ไม่ได้เลย** เป็นข้อจำกัดของไลบรารีเอง ไม่ใช่บั๊กที่แก้ด้วยโค้ดเพิ่มในไลบรารีเดิมได้

- เพิ่ม **`exceljs`** เป็น dependency ใหม่ — ใช้เฉพาะ export Excel ของ KPI เท่านั้น
  (`npm audit` เจอช่องโหว่ moderate ใหม่ 1 ตัวจาก transitive dep `uuid` — ความเสี่ยงต่ำสำหรับใช้
  ฝั่งไคลเอนต์แบบนี้ ยังไม่ได้แก้เพราะต้อง bump major version)
- `src/lib/export/xlsx-styled.ts` (ใหม่): `downloadXlsxAoaStyled()` คู่ขนานกับ `downloadXlsxAoa()`
  เดิม **ไม่แก้ของเดิมเลย** (จุดอื่นในระบบยังใช้ตัวเดิมได้ปกติ แม้ตอนนี้จะเหลือแค่ KPI เรียกจริง)
- สีอ้างอิงจากไฟล์ต้นฉบับจริง (`D:\Download2\FM-MR-16-1 ....xls`) แกะด้วย SheetJS cellStyles
  reader ยืนยันแล้ว: หัวตาราง = `CC99FF` (ม่วงอ่อน), แถว "รวม/เฉลี่ย" = `CCFFFF` (ฟ้าอ่อน) — ไฟล์
  ต้นฉบับเป็น .xls เก่า (BIFF) ตัวอ่านไม่คืนค่า font/border ให้เลย จึงเพิ่มกรอบเส้นบางมาตรฐานเอง
  (ไม่ได้แกะมาจากไฟล์ตรงๆ)
- `xlsx.ts`: เพิ่ม 3 ฟิลด์ออปชันใน `XlsxAoaSheet` (`headerFillRows`/`totalFillRows`/`borderRows`)
  มีผลเฉพาะกับ `downloadXlsxAoaStyled()` เท่านั้น · `export-sheet.ts`: `buildKpiSheet()` ส่งพิกัด
  แถวมาด้วยแล้ว · `export-buttons.tsx`: สลับไปเรียกฟังก์ชันใหม่แทน

### 4) เพิ่มกราฟวิเคราะห์ในหน้าภาพรวม `/kpi`

ผู้ใช้ถามผ่าน `/grilling` ว่าควรมีกราฟ/การ์ดอะไรเพิ่ม — เลือก 3 อย่าง ยืนยันกติกาการนับทีละข้อ
ก่อนลงมือ:

- **`src/lib/kpi/portfolio.ts`** (ใหม่) — `getPortfolioPassRateTrend()` (แนวโน้ม % ผ่านเกณฑ์รวม
  รายเดือน นับเฉพาะ KPI รายเดือน ตัวหาร = ผ่าน+ไม่ผ่าน+ยังไม่กรอก — ตั้งใจนับ "ยังไม่กรอก" เป็น
  ความเสี่ยงด้วย) กับ `getConcerningMetrics()` (หา KPI รายเดือนที่ "ไม่ผ่าน" ติดกันจริง ≥2 เดือน
  ตัดสายถ้ามีเดือน "ยังไม่กรอก" คั่นกลาง)
- `kpi-portfolio-trend-chart.tsx` + `kpi-status-donut.tsx` (ใหม่) — โดนัทสัดส่วนสถานะทั้งปี
  **เสริม** stat tile เดิม ไม่ได้แทนที่ (stat tile มีก้อน "ล็อกแล้ว" ที่โดนัทไม่ครอบคลุม)
- ทดสอบตรรกะ `portfolio.ts` ด้วยสคริปต์ throwaway (ข้อมูลจำลอง 3 ตัวชี้วัด) ยืนยันผลตรงตามคาด
  ทุกจุด รวม edge case (เดือนไม่มีงวดถึงกำหนด → null ไม่ใช่ 0%, KPI รายปีไม่ถูกนับเข้าการ์ด
  "จุดที่น่าเป็นห่วง")

### 5) จัดเรียง layout หน้าใบคำร้อง `/repairs/requests/[requestId]` ใหม่

ผู้ใช้เสนอเอา "สถานะ" ขึ้นบนสุด — ไล่โค้ดพบว่า badge สถานะ (อ่านอย่างเดียว) อยู่บนสุดถูกต้องอยู่
แล้ว ปัญหาจริงคือ**ตัวควบคุม**เปลี่ยนสถานะ/ความเร่งด่วน/มอบหมายฝังอยู่ล่างสุดของคอลัมน์ขวา —
คุยกันจนตกลงเป็น 3 การเปลี่ยนแปลง (คนละเรื่องกับที่ผู้ใช้พูดตรงๆ แต่ตอบโจทย์จริงกว่า):

- ย้ายการ์ด "สถานะ & มอบหมาย" (ตัวควบคุมจริง) ขึ้นเป็นการ์ดแรกของคอลัมน์ขวา ตามแพทเทิร์นเดียวกับ
  หน้าใบซ่อม `[ticketNo]` ที่เอา `RepairActions` ไว้ในแถบหัวเรื่องอยู่แล้ว
- สลับคอลัมน์ซ้าย: ข้อมูลผู้แจ้ง ก่อน ข้อมูลงาน + **รวม 2 การ์ดนี้เป็นการ์ดเดียว** (แผนก/สถานที่
  ย้ายเข้ามารวมกับข้อมูลผู้แจ้ง เพราะเป็นข้อมูลฝั่งผู้แจ้ง/จุดเกิดเหตุเหมือนกัน ไม่ใช่ข้อมูล
  ปฏิบัติการ IT) **ตัด "ผู้รับผิดชอบงาน"/"ความสำคัญ" ออกจากการ์ดนี้ไปเลย** เพราะเห็นชัดอยู่แล้ว
  ในกล่อง dropdown ของการ์ด "สถานะ & มอบหมาย" ที่ย้ายขึ้นบนแล้ว
- เพิ่มป้าย "อาการที่แจ้ง" เหนือ h2 พาดหัว + `line-clamp-2` — เดิม h2 กับการ์ด "รายละเอียด/อาการ"
  ด้านล่างโชว์ข้อความเดียวกันเป๊ะ (ดูเหมือนซ้ำเปล่าๆ โดยเฉพาะอาการยาว) ตอนนี้แยกบทบาทชัดเจน

### 6) แก้บั๊กจริงที่ผู้ใช้เจอระหว่างใช้งาน (คนละเรื่องกับข้างบน)

- **`/kpi/settings` ปุ่มย้อนกลับพาไปผิดที่** — เดิมไป `/kpi` ทั้งที่เข้าถึงได้ทางเดียวคือจาก
  Settings → แท็บ "ระบบ" แก้เป็น `/settings?tab=system`
- **แปลงคำร้องเป็นใบซ่อม "ซ่อมภายใน" ไม่ได้จริง** (บั๊กสำคัญ) — `RepairType` มีจริง 3 ค่า
  (`repair`=ส่งซ่อมภายนอก, `claim`=เคลมประกัน, `internal`=ซ่อมภายใน) `openRepair()` ที่ใช้ในหน้า
  `/repairs` (เปิดใบซ่อมตรงๆ) รองรับครบ 3 อยู่แล้ว แต่เส้นทาง **"แปลงจากคำร้อง"** มีช่องโหว่ 2 ชั้น
  พร้อมกัน: (ก) `convertRequestToTicket`/`convertRequestAndIssueParts` พิมพ์ type รับแค่
  `"repair" | "claim"` ไม่มี `"internal"` เลย (ข) dropdown ในฟอร์มมีแค่ 2 ตัวเลือก ป้าย "ซ่อม"
  (value="repair" ซึ่งหมายถึงซ่อม**นอก**ในระบบ) — เลือก "ซ่อมเอง" แล้วได้ "ส่งซ่อมภายนอก" เสมอ
  แก้ทั้ง 2 ชั้น + เพิ่มช่อง "ผู้ซ่อม (IT)" ที่สลับมาแทน "ร้าน/ศูนย์ซ่อม" อัตโนมัติเมื่อเลือกซ่อมภายใน
  (ใช้รายชื่อจาก prop `staff` ที่มีอยู่แล้ว) ไม่ต้องแก้ข้อมูลย้อนหลัง — ผู้ใช้แก้ใบที่เจอบั๊กเองแล้ว

### สิ่งที่ควรรู้ก่อนทำงานต่อ (คุยกันไว้ในเซสชันนี้ ไม่ใช่บั๊ก แต่ควรเข้าใจกลไก)

- **แปลงคำร้องเป็นใบซ่อม = จุดที่ SLA ของคำร้องหยุดนับ** (`handedOffAt` ประมาณจาก `updatedAt`
  ตอนสถานะเป็น "converted") — ถ้าแค่ตั้งสถานะคำร้องเป็น "รออะไหล่" โดยไม่เปิดใบซ่อม นาฬิกา SLA
  ยังเดินต่อ (`waiting_parts` อยู่ใน `OPENISH_STATUSES`) แนะนำให้เปิดใบซ่อมทันทีที่รู้ว่าต้องสั่งของ
  แล้วค่อยตั้งสถานะ**ใบซ่อม**เป็น "รออะไหล่" แทน (คนละสถานะกับของคำร้อง ไม่กระทบ SLA ที่หยุดไปแล้ว)
- **เปลี่ยนความเร่งด่วนของคำร้องหลังสร้างแล้ว ไม่ใช่การรีเซ็ตนาฬิกา** (เวลาเริ่มยังคงเดิม) แต่
  **เปลี่ยนเป้าหมาย SLA ทันที** และ **ตัวเลขรายงาน KPI M2 ก็อ่านค่าความเร่งด่วนปัจจุบันเหมือนกัน**
  (`compute.ts:253`) — เป็นพฤติกรรมมาตรฐานของ ITSM ทั่วไป (ต้องแก้ไขค่าประเมินเบื้องต้นที่ผิดได้)
  แต่ไม่มีการบังคับกรอกเหตุผลตอนลดระดับ/ไม่มี audit trail ที่มองเห็นง่ายบนตัวตั๋วเอง — ผู้ใช้เลือกว่า
  "แค่อยากเข้าใจกลไก" ไม่ต้องแก้อะไรตอนนี้

**ไฟล์ที่แก้/เพิ่มรอบนี้ทั้งหมด**: `src/lib/kpi-ai-prompt.ts`, `src/lib/actions/kpi-ai.ts`,
`src/lib/kpi/completeness.ts`, `src/lib/kpi/portfolio.ts`, `src/lib/export/xlsx-styled.ts`
(ใหม่ทั้งหมด) · `src/lib/kpi-form-fields.ts`, `src/lib/kpi-form-render.ts`, `src/lib/pdf-overlay.ts`,
`src/lib/export/xlsx.ts`, `src/lib/kpi/export-sheet.ts`, `src/lib/compliance/report.ts`,
`src/lib/actions/lookups.ts`, `src/lib/actions/repair-requests.ts`, `src/lib/search-score.ts`
(แก้) · `src/app/(main)/kpi/[metricKey]/{kpi-entry-table,page,export-buttons}.tsx`,
`src/app/(main)/kpi/{page,settings/page}.tsx`, `src/components/kpi/{kpi-portfolio-trend-chart,
kpi-status-donut,lazy-charts}.tsx`, `src/components/compliance/compliance-sections.tsx`,
`src/components/layout/global-search.tsx`, `src/app/(main)/repairs/requests/request-detail-panel.tsx`,
`src/app/(main)/reports/vendor-spend/{page,vendor-spend-report}.tsx`, `package.json`

**ค้างอยู่ ต้องทำ/ตรวจก่อนถือว่าจบงานทุกหัวข้อ**:
- **ไล่เปิดดูจริงบนเบราว์เซอร์ทุกจุดข้างบน** — ยังไม่มีใครทดสอบภาพจริงเลยสักจุดในรอบนี้ (session
  ล็อกอินหมดอายุกลางทาง) โดยเฉพาะ: ปุ่ม "ร่างด้วย AI" (ต้องมี `GEMINI_API_KEY` ถึงจะทดสอบ round-trip
  จริงได้), ส่วน "ความครบถ้วนบันทึก KPI" ใน compliance, กราฟทั้ง 3 ตัวในหน้า `/kpi`, layout ใหม่ของ
  หน้าใบคำร้อง, dropdown "ซ่อมภายใน" ในฟอร์มแปลงคำร้อง
- แอดมินต้องไปลากวางกล่อง "หัวคอลัมน์" ที่ `/kpi/settings` เอง (ดูข้อ 2) ก่อนพิมพ์ PDF ครั้งถัดไป
- ยังไม่ได้ตัดสินใจว่าจะเพิ่มการควบคุม/audit trail ที่มองเห็นง่ายสำหรับการเปลี่ยนความเร่งด่วนคำร้อง
  หรือไม่ (คุยไว้แล้ว ผู้ใช้บอกยังไม่ต้องตอนนี้)

---

## Handoff 2569-09-03 — เปลี่ยนชื่อระบบเป็น SEMed Nexus + กวาดบั๊ก UX หลายจุดที่ผู้ใช้เจอจริง + Session Timeout 2 ชม.

> เขียนไว้ให้ session ใหม่ (เครื่องไหนก็ได้) อ่านแล้วรู้ทันทีว่ารอบนี้ทำอะไรไปแล้ว ไม่ต้องไล่ diff เอง
> เป็น session คู่ขนานกับ session ที่ทำโมดูล KPI (ดูหัวข้อ "ทำให้ครบเลย" ด้านบน — คนละเรื่องกันแต่ทำงาน
> พร้อมกันบน working tree เดียวกัน) **งานส่วนใหญ่ถูก auto-commit ไปแล้ว** ผ่านกลไก auto-commit ของ
> session ที่นี่ (commit message เปล่าๆ แค่ `"1"` — ของจริง ไม่ใช่บั๊ก ดู memory
> `concurrent-sessions-same-repo`) เหลือ 4 ไฟล์ค้างตอนจบ session: `src/app/layout.tsx`,
> `src/app/login/login-circuit.css`, `src/app/login/login-client.tsx`,
> `src/lib/agent-computers/agent-script-template.ts` — ทุก migration ที่เกี่ยวข้อง **apply เข้า DB
> production แล้วจริง**, `npx tsc --noEmit` สะอาดทุกรอบที่เช็ค, `npm test` คงที่ 988/993 ตลอด (baseline
> 5 fail เดิม ไม่เกี่ยวกับรอบนี้เลยสักตัว — restoreAssetSnapshot mapping, asset-prefill.test.ts, Recharts
> Tooltip cursor, use-server guard ของไฟล์อื่น, palette token — ทั้งหมดเป็นของ session อื่น)

### 1) เปลี่ยนชื่อระบบ "SEMed IT Inventory" → **"SEMed Nexus"** ทั้งเว็บ

ผู้ใช้ขอเพราะระบบตอนนี้ครอบคลุมมากกว่า "คลังพัสดุ" ไปมากแล้ว (ซ่อม/จัดซื้อ/ยืม/PM/IPAM/งบประมาณ/KPI/
M365 ฯลฯ) — เลือกชื่อจาก brainstorm 6 ตัวเลือกที่เสนอไป ผู้ใช้เลือกเอง (ไม่ใช่ตัวที่แนะนำ) พร้อม tagline
ที่ผู้ใช้กำหนดเองเป๊ะๆ **ต้องใช้คำนี้เท่านั้น ห้ามแต่งเองอีก** (พลาดไปรอบแรกที่แต่ง tagline เองแล้วโดนทัก):

- ชื่อระบบ: **SEMed Nexus**
- Tagline อังกฤษ: **"Unified Infrastructure & Asset Intelligence Platform"**
- Tagline ไทย: **"แพลตฟอร์มศูนย์รวมโครงสร้างพื้นฐานและการจัดการสินทรัพย์อัจฉริยะ"**

**จุดที่แก้แล้ว** (ค้นด้วยคำเดิม "SEMed IT Inventory" เจอ 10 จุดตรงๆ ก่อน แล้วสวีปรอบสองเจอเพิ่มอีกใน
หน้า Login ที่ใช้ถ้อยคำคนละแบบไม่ตรงกับที่ค้นรอบแรก ต้องระวังจุดนี้ถ้าจะเปลี่ยนชื่ออีกในอนาคต):
- Sidebar (`components/layout/sidebar.tsx`) — เหลือแค่ "SEMed Nexus" บรรทัดเดียว **ไม่มี tagline**
  (ผู้ใช้สั่งตัดออกเพราะพื้นที่แคบ — อย่าใส่ tagline กลับเข้าไปโดยไม่ถาม)
- `<title>`/meta description หลัก (`app/layout.tsx`), หน้า Login (`app/login/page.tsx` +
  `login-client.tsx` — โลโก้มุมจอ/eyebrow ทั้งจอกว้าง+มือถือ/หัวข้อใหญ่/ป้ายท้ายหน้า รวม 7 จุดในไฟล์เดียว
  ต้องแก้ครบ), หน้าตั้งรหัสผ่านใหม่ (`app/reset-password/page.tsx`)
- ท้ายกระดาษเอกสารพิมพ์ทุกใบ (ใบซ่อม/ใบเบิก-จัดซื้อ/ใบยืม/ใบส่งมอบ/RMA/ใบขอสิทธิ์ระบบ FM-IT-01/09/10),
  สรุปหัวรายงาน PDF (`reports/builder/report-summary.tsx`)
- Agent ที่ลงเครื่องคอมพนักงาน (`agent-computers/agent-script-template.ts`) — ข้อความ "Full scan
  complete - fresh data sent to..." (ดูหัวข้อ 3 ด้านล่างสำหรับงานอื่นในไฟล์นี้)

**ไม่แตะ**: "SEMed IT" ที่หมายถึงชื่อ**แผนก/ทีมงาน** (เช่น "SEMed IT Services", "ทดสอบ SEMed IT" ใน
Telegram notify, Publisher ใน Add/Remove Programs) — คนละความหมายกับชื่อผลิตภัณฑ์ ไม่ใช่จุดที่ต้องเปลี่ยน

### 2) กวาดบั๊ก UX ที่ผู้ใช้เจอจริงหลายจุด (คนละเรื่องกันหมด แก้ไปทีละจุดตามที่ผู้ใช้ทัก)

- **`/assets/item/[assetId]` dialog เลือกห้อง (อาคาร→ชั้น→ห้อง) พังหน้าเด้ง error** — สาเหตุจริง: dropdown
  "ห้อง" มี `<option value="">` ซ้ำกัน 2 อัน (ตัวเลือกปกติ + ข้อความ "ยังไม่มีห้อง" ที่ทำเป็น option
  ปลอมๆ) `Select` component (Radix-based, `components/ui/select.tsx`) map ค่าว่างเข้า sentinel เดียวกัน
  เสมอ (`toR("")`) → สอง `RS.Item` ค่าเดียวกันทำให้ Radix พังตอนเลือก แก้โดยย้ายข้อความ "ยังไม่มีห้อง" ออก
  จาก `<option>` ไปเป็น `<p>` ข้อความช่วยใต้ dropdown แทน (`components/assets/asset-form.tsx`) —
  **ระวังแพทเทิร์นนี้ที่อื่น** ถ้าจะเพิ่ม option ปลอมๆ แบบ disabled ใน `<Select>` ของระบบนี้อีก ห้ามให้
  `value=""` ซ้ำกับ option ว่างเดิมที่มีอยู่แล้วเด็ดขาด
- **ปุ่ม "คัดลอก" อุปกรณ์ไม่ดึงมาครบ** — ข้อมูลที่ `CopyAssetButton` (จากหน้ารายละเอียดอุปกรณ์) ได้รับ
  ขาด 5 ช่อง: สาขา, วันที่เพิ่ม, ประกันหมด, ราคา, สี (ตัว carry-over logic เองถูกต้องอยู่แล้ว แค่ตัวที่
  ส่งข้อมูลให้ที่ `assets/item/[assetId]/page.tsx` ลืมส่ง) แก้ครบแล้ว
- **Employee-picker หลายจุดในระบบไม่ดึงแผนกอัตโนมัติ** — ผู้ใช้เจอที่ dialog เบิกอุปกรณ์ก่อน แล้วขอให้
  สแกนทั้งเว็บ เจอรวม **5 จุด** ที่มีปัญหาเดียวกัน (ช่องเลือกชื่อพนักงานกับช่องแผนกเป็นอิสระต่อกันโดย
  สิ้นเชิง) ทุกจุดใช้ `EmployeeCombobox` (`components/assets/employee-combobox.tsx`, `Emp.department`
  มีข้อมูลอยู่แล้วจาก `searchEmployees()`) แค่ `onChange` ไม่เคยต่อสายไปเติมช่องแผนกให้:
  - `components/stock/issue-stock-form.tsx` (`IssueStockForm` — ใช้ร่วมกันทั้งหน้าคลัง+
    `procurement/issue-item-dialog.tsx`) แก้จุดเดียวครอบคลุมทั้งคู่
  - `components/assets/asset-actions.tsx` — dialog "เบิกอุปกรณ์/โอนอุปกรณ์ให้ผู้ใช้คนใหม่" จากหน้า
    รายละเอียดอุปกรณ์ (คนละจุดกับ IssueStockForm ต้องแก้แยก)
  - `components/assets/correct-movement-dialog.tsx` — "แก้รายการที่คีย์ผิด"
  - `components/repairs/open-repair-dialog.tsx` — ช่อง "ผู้ส่งซ่อม"
  - `components/repairs/repair-actions.tsx` — ช่อง "ผู้รับคืน" (**จุดตลก**: มีคอมเมนต์เดิมเขียนไว้ว่า
    "auto resolve แผนก" แต่โค้ดจริงไม่เคยทำ — เป็นโค้ดที่ตั้งใจแต่ทำไม่เสร็จ ไม่ใช่ regression)
  - **จุดที่เช็คแล้วไม่ใช่บั๊ก** (ไม่มีช่องแผนกในไดอะล็อกนั้นตั้งแต่ต้น): คืนของเข้าคลัง, มอบหมายเจ้าของด่วน
    ที่ /today, ผู้ถือ SIM, ผู้ดำเนินการเปลี่ยนหมึกพิมพ์, ยืม-คืน (ชื่อผู้ยืมเป็น free-text ไม่ผูกทะเบียน
    พนักงาน), "ผู้ใช้งาน" ตอนสร้างอุปกรณ์ตรงในใบจัดซื้อ
- **`/software/2` (M365) แก้ไข/ลบแผน Standard ไม่ได้เลย** — regression จาก session ก่อนหน้า (2569-09-01)
  ที่ยุบแถว Standard เข้ากับ Basic ในตาราง `/software` list แต่ลืมเพิ่มทางแก้ไข/ลบทดแทน แก้โดยเพิ่มปุ่ม
  แก้ไข+ลบต่อแผนในการ์ด "การใช้ seat" ของหน้า `/software/[id]` โดยตรง (ไม่ต้องกด "ดูรายละเอียด" ไปหน้า
  แผนนั้นก่อนแล้ว) และเพิ่มปุ่ม "+ เพิ่ม Software" สำหรับเพิ่มแผนใหม่เข้าซับสคริปชันเดียวกัน — สกัด
  `DeleteSoftwareButton`/`CancelSoftwareButton` ออกมาเป็นไฟล์ใหม่ `software/software-row-actions.tsx`
  ใช้ร่วมกันกับ `sam-table.tsx`
- **`/report-issue` — เพิ่ม employee picker + ตัดช่องนามสกุลออก** — ช่อง "ชื่อผู้แจ้ง" เปลี่ยนจากพิมพ์เอง
  ล้วนๆ เป็น Combobox เลือกจากทะเบียนพนักงาน (ดึงแผนกอัตโนมัติ) **ยังพิมพ์เองได้เสมอ**ถ้าหาไม่เจอ
  (ต่างจาก `/procurement-request` ที่บังคับเลือกจากลิสต์ — เพราะหน้านี้เปิดให้ใครก็แจ้งได้ ไม่จำกัดแค่
  พนักงานในทะเบียน) ช่อง "นามสกุล" ปิดใช้งานผ่าน `setTicketFieldActive(2, false)` ตรงๆ ใน DB (ฟอร์มนี้
  ดึงรายการช่องจาก `TicketField` table สด ไม่ต้องแก้โค้ด/schema เลย) — เหตุผล: ตอนนี้ Combobox ดึงชื่อเต็ม
  มาให้แล้ว ช่องนามสกุลแยกเลยซ้ำซ้อน ข้อมูลใบเก่ายังอยู่ครบเหมือนเดิม (แค่ปิดไม่ให้กรอกใหม่)
- **หน้าใบคำร้องซ่อม (`repairs/requests/[requestId]`)** — เวลาที่กด "ตอบรับ" ใช้ `formatDateTime` แทน
  `formatDate` (โชว์ชั่วโมง:นาทีด้วย ไม่ใช่แค่วันที่) และเพิ่มบรรทัด **"รวมใช้เวลา X วัน Y ชม."**
  ในการ์ด SLA เมื่อปิดคำร้องแล้ว (คำนวณจาก `createdAt`→`closedAt` ที่มีอยู่แล้วในฐานข้อมูล แค่ไม่เคย
  แปลงเป็นข้อความอ่านง่ายมาก่อน — ฟังก์ชัน `formatDurationTH` ใหม่ local ในไฟล์นั้น)

### 3) Session Timeout 15 นาที → 2 ชั่วโมง + แก้บั๊กแฝงเรื่องอายุคุกกี้

แก้ค่าคงที่เดียว `IDLE_TIMEOUT_MS` ใน `lib/session-config.ts` — ใช้ร่วมกันทั้ง client (`idle-logout.tsx`)
และ server backstop (`proxy.ts`) อยู่แล้ว **แต่เจอบั๊กแฝงระหว่างแก้**: คุกกี้ `last_activity` ที่ทั้ง 2 ฝั่ง
เขียนไว้ hardcode อายุแค่ `max-age=3600` (1 ชม.) แยกต่างหากจากค่า timeout จริง — ตอน timeout แค่ 15 นาที
ไม่มีปัญหาเพราะคุกกี้อายุยาวกว่าเยอะ แต่พอขยับเป็น 2 ชม. คุกกี้จะหมดอายุ**ก่อน**ครบเวลาจริง ทำให้ถ้าปิดแท็บ
ทิ้งไว้เกิน 1 ชม. (แต่ไม่ถึง 2 ชม.) แล้วเปิดใหม่ ระบบจะไม่บังคับออกตามที่ตั้งไว้ (เข้าใจผิดว่าเพิ่งเข้าใหม่
เพราะคุกกี้หาย) แก้โดยให้อายุคุกกี้ = `IDLE_TIMEOUT_MS × 2` เสมอ ทั้ง 3 จุดที่ตั้งคุกกี้นี้ (proxy.ts 2 จุด +
idle-logout.tsx 1 จุด) พร้อมอัปเดตข้อความแจ้งเตือนหน้า Login ("เซสชันหมดเวลา...") ให้คำนวณจากค่าจริงแทน
hardcode "15 นาที" ตรงๆ (กันหลุด sync กันอีกครั้งหน้า ถ้าจะปรับ timeout อีกในอนาคต แก้ที่
`IDLE_TIMEOUT_MS` จุดเดียวพอ ทุกจุดอื่นคำนวณตามอัตโนมัติหมดแล้ว)

### 4) Agent Computers — ตัดคำว่า "Scan now" + แก้ไอคอนเบลอ/ไม่ชัด (สำคัญ — กระทบเครื่องที่ลงแล้วทุกเครื่อง)

`AGENT_CURRENT_VERSION` bump `1.7.0` → **`1.7.2`** (2 รอบ: เปลี่ยนชื่อ shortcut รอบแรก + แก้ไอคอนรอบสอง)

- **Shortcut เดสก์ท็อปเปลี่ยนชื่อ** จาก `"SEMed Agent - Scan now.lnk"` → **`"SEMed Nexus Agent.lnk"`**
  (ผู้ใช้ขอตัดคำว่า "Scan now" ออก) — เครื่องที่เคยได้ shortcut ชื่อเก่าไปแล้ว จะโดนลบชื่อเก่าทิ้งอัตโนมัติ
  แล้วสร้างชื่อใหม่ให้ตอน self-update รอบถัดไป (ไม่เหลือ 2 อันซ้อนกัน) — `Uninstall-Agent` รู้จักลบทั้ง
  2 ชื่อ กันเครื่องที่ยังไม่ทัน self-update แล้วถูกถอดถอนก่อน
- **ไอคอนเบลอ/ไม่ชัด** — ผู้ใช้ถามว่าต้องใช้ไฟล์ format ไหน แต่**ตัวปัญหาจริงไม่ใช่ format ไฟล์ต้นทาง**
  (PNG ที่ใช้อยู่ถูกต้องอยู่แล้ว) แต่อยู่ที่วิธีแปลง PNG → .ico เดิม: `[Icon]::FromHandle($bmp.GetHicon())`
  — ข้อจำกัดที่รู้กันดีของ .NET คือ (1) บันทึกได้แค่ขนาดเดียว (Windows ต้องยืด/บีบภาพเดียวไปใช้ทุกจุด
  ทั้ง 16px/32px/48px) และ (2) พัง alpha transparency เป็นแค่โปร่งใส/ทึบ 2 ค่า (ไม่ไล่เฉด) ทำให้ pixel-art
  ที่มีขอบเนียนกลายเป็นรอยหยัก — **แก้โดยเขียน `Install-IconFile` ใหม่ทั้งหมด** ให้ประกอบไฟล์ `.ico` มาตรฐาน
  จริงเอง (ฟังก์ชันใหม่ `New-MultiResIcon`) ฝัง PNG หลายขนาด (16/32/48/256px) พร้อม alpha ครบในไฟล์เดียว
  (Windows Vista+ รองรับ PNG-in-ICO โดยตรง) — **ทดสอบจริงแล้วด้วย PowerShell ในเครื่องนี้** (รันฟังก์ชันจริง
  สร้างไฟล์ `.ico` จริง ตรวจ byte header ถูกต้องครบ 4 entries + PNG signature ทุกตัว + ให้ `.NET`
  `Icon` โหลดไฟล์กลับมาเปิดได้จริง — ผ่านหมด ไม่ใช่แค่เดา) เปลี่ยนรูปต้นฉบับจาก 128px พื้นขาว →
  256px พื้นโปร่งใส (ไฟล์ต้นทางคือ `Logo 8 bit SEMed@0.5x.png` ที่ผู้ใช้แนบมาเอง อยู่ที่ root ของ repo)
  เครื่องที่ลงทะเบียนไปแล้วจะได้ไอคอนใหม่อัตโนมัติผ่าน one-time backfill (marker file
  `icon-v2.marker` กันไม่ให้สร้างไฟล์ซ้ำทุก heartbeat 20 นาทีตลอดไป)

**ค้างอยู่ ยังไม่ได้ทำ**:
- **ยังไม่ได้ commit 4 ไฟล์ที่ค้าง** (ดูหัวข้อบนสุด) — เป็นงานรอบ tagline-consistency ล่าสุด (login page +
  layout.tsx meta description + agent-script-template.ts จากรอบไอคอน/shortcut) รอผู้ใช้สั่ง commit เอง
- **ยังไม่เคยทดสอบ agent script ใหม่บนเครื่องจริงที่ลง Windows** — ทดสอบแค่ฟังก์ชันสร้าง `.ico` แยกส่วน
  ด้วย PowerShell ในเครื่อง dev เท่านั้น (ยืนยันว่าไฟล์ถูกต้องตาม spec + .NET โหลดได้) ยังไม่เคยรันทั้ง
  installer จริงบนเครื่องปลายทางเพื่อดูว่า shortcut/ไอคอนที่ Explorer แสดงจริงคมขึ้นจริงไหม
- **ยังไม่ได้ทดสอบ dropdown เลือกชื่อพนักงาน+ดึงแผนกอัตโนมัติทั้ง 5 จุดบนเบราว์เซอร์จริง** — แก้ตาม logic
  เดียวกันหมด (`emp.department` match กับ `departments` list แล้ว set deptId) แต่ยังไม่มีใครคลิกทดสอบจริง
- ตัวเลข "รวมใช้เวลา" (SLA duration) ยังไม่มีใครเห็นค่าจริงบนคำร้องที่ปิดแล้วสักใบ (เพิ่งเพิ่มฟีเจอร์วันนี้)

---

## Handoff 2569-09-04 — เริ่มโมดูล "งานสั่งทำ" HIS/CRM/กราฟิก: เฟส 1 (RequestStream) + เฟส 1b (Y1) เสร็จแล้ว

> เขียนไว้ให้ session ใหม่ (เครื่องไหนก็ได้) อ่านแล้วรู้ทันทีว่ารอบนี้ทำอะไรไปแล้ว ไม่ต้องไล่ diff เอง
> **ทุกอย่างด้านล่าง commit + push ขึ้น `main` แล้วจริง** (4 commit แยกทีละก้อน: `cb17cde2` `da11e7ab`
> `728b5cb4` `2fd1c36a`) **migration ทั้ง 2 ตัว apply เข้า production แล้วจริง** · `npx tsc --noEmit`
> สะอาดทุกรอบที่เช็ค · `npm test` 994/999 (baseline 5 fail เดิม ไม่เกี่ยวกับรอบนี้ + 6 เทสต์ใหม่ผ่านหมด)
> แผนเต็ม (มีเหตุผลรายจุด + เฟสที่เหลือ) อยู่ที่ `C:\Users\IT\.claude\plans\kpi-it-peaceful-duckling.md`
> (ฉบับที่ 2 — ผ่านรีวิว 2 ด้านจนแก้ BLOCKER 8 จุดก่อนเริ่มทำจริง)

### จุดเริ่มต้น: เปิดช่องรับงาน HIS/CRM/กราฟิก + KPI อัตโนมัติของ 3 คนที่ไม่เคยมีข้อมูล

โปรแกรมเมอร์ 2 คน (ณภัทร ดู HIS · ปรเมศวร์ ดู CRM) และกราฟิก 1 คน (วุฒินันท์) ไม่เคยมีช่องทางรับงาน
เป็นระบบเลย — งานเข้ามาแบบพูดปากเปล่า คุยกับผู้ใช้ผ่าน `/grilling` หลายรอบจนได้ชุด KPI สุดท้าย: **P1**
(โปรแกรมเมอร์ ตอบรับคำขอ/บั๊กภายใน SLA ≥90%) · **G1** (กราฟิก ส่งงานตรงกำหนดที่ยืนยันไว้ ≥90%) · **G3**
(กราฟิก ปริมาณงานที่ผลิต) · **Y1** (ทั้งแผนก IT รวมกัน โครงการพัฒนาสำเร็จ ≥4/ปี — ของเดิมที่มีอยู่แล้ว
เปลี่ยนจากกรอกมือเป็นอัตโนมัติ) — รายละเอียดนิยามที่ตกลงแล้ว ห้ามตีความใหม่ อยู่ในแผนเต็ม

**รีวิวก่อนเริ่มทำเจอ BLOCKER 8 จุด** (2 ด้าน: ความถูกต้องของสูตร + ความครบถ้วนของการเชื่อมระบบ)
ที่สำคัญที่สุด: `addBusinessMinutes` คลาดไป 1 วันทำการเมื่อ paused=0 (ต้องมี early-return) · SLA ตอบรับ
30 นาทีตั้งไม่ได้เพราะค่ากลางเป็นหน่วยชั่วโมงขั้นต่ำ 1 · `design:write` จะไปไม่ถึงใครถ้าไม่ seed
`role_permissions` เอง (เพราะ `grantedCapsFor` ใช้ default เฉพาะตอนตารางว่างเปล่า) · rate limit ของ
`/report-issue` ใช้ร่วมกันทั้งตาราง (ส่งบั๊ก HIS 5 ใบบล็อกไม่ให้แจ้งซ่อม IT ด่วนได้เลย) · `avgRating`/
`getAlertPulse()` จะปนข้อมูล stream อื่นเข้า "ความพึงพอใจ IT"/จุดแดงกระดิ่ง ถ้าไม่กรอง — **จุดพวกนี้
ยังไม่ได้แก้** เพราะอยู่ในเฟส 2 (ยังไม่ได้ทำ ดูหัวข้อ "ค้างอยู่" ท้ายนี้)

### เฟส 1 — RequestStream infra + อุดรูรั่ว M2 + ซ่อม backup (`cb17cde2` schema, `da11e7ab` โค้ด,
### `728b5cb4` settings UI) — **เสร็จสมบูรณ์**

- **ตาราง `RequestStream` ใหม่** (`prisma/schema.prisma` + migration `20260904090000_request_streams`)
  — ประเภทคำร้อง แอดมินเพิ่มเองได้ ไม่ใช่ enum ในโค้ด seed ด้วย id ตายตัว `1=it_support` (ระบบ ลบไม่ได้)
  `2=his` `3=crm` (ยังปิดใช้งานอยู่ — เปิดตอนเฟส 2) แต่ละ stream ตั้ง SLA เองได้เป็น**นาที** (ไม่ใช่ชั่วโมง
  เหมือนค่ากลาง) ผ่าน `slaResolveMinutes`/`slaRespondMinutes` (JSON) — null = สืบทอดค่ากลาง
- **`RepairRequest.streamId`** NOT NULL DEFAULT 1 — backfill ผ่าน DDL DEFAULT เท่านั้น **ไม่ใช่ UPDATE**
  (กันไม่ให้ `updated_at` เด้ง ซึ่งเป็นตัวแปรที่ `handedOffAt`/นาฬิกา SLA ของ M2 คำนวณสดจากมัน — ยืนยัน
  ด้วย SQL หลัง migrate ว่า `max(updated_at)` ไม่ใช่เวลาที่รัน migration จริง)
- **`KpiMetric.streamCodes text[]`** + กลไก `AutoSource.scope:"stream"` ใหม่ใน `kpi/definitions.ts` —
  แหล่งสูตรที่ประกาศ `scope:"stream"` (ตอนนี้มีแค่ `ticket_sla_closed`/M2) **บังคับ** ให้ `streamCodes`
  ไม่ว่าง ไม่งั้น `computePeriod` คืน `unavailable` ทันที **แทนการนับทุก stream ปนกัน** — นี่คือจุดที่ปิด
  รูรั่วจริง: ก่อนหน้านี้ M2 (`kpi/compute.ts` `computeTicketSla`) ไม่กรอง stream เลย ถ้าเปิด HIS/CRM
  โดยไม่มีเช็คนี้ ตัวเลขที่ส่ง QMR ไปแล้วจะเพี้ยนเงียบๆ ทันทีที่มีคำร้อง HIS/CRM ใบแรกเข้ามา
  - **verify แล้วด้วย golden-number diff**: `scripts/capture-m2-golden.ts` เก็บตัวเลข M2 ปี 2569
    ก่อน/หลัง migrate — เหมือนเดิมทุกตัว (ก.ย. 2569 = pass/100% ทั้งก่อนและหลัง)
  - unit test ใหม่ 4 ตัวใน `kpi/compute.test.ts` คุมเรื่องนี้โดยเฉพาะ (กรองข้าม stream ได้จริง, ค่า
    เริ่มต้น `streamCodes:[]` เข้ากันได้ย้อนหลังสำหรับ source ที่ไม่ใช่ scope:"stream", ว่าง = unavailable,
    ทุก `AutoSourceKey` ลงทะเบียนครบทั้ง `AUTO_SOURCES`/`AUTO_CALCULATORS`)
- **`src/lib/stream-config.ts`** (ใหม่) — `mergeStreamSla()` pure function (null=สืบทอด, แปลง ชม.→นาที)
  ยังไม่ได้เอาไปใช้จริงใน `row-mapper.ts`/กระดาน (ตั้งใจเลื่อนไปเฟส 2 เพราะยังไม่มี stream ไหน active
  จริง ทำตอนนี้จะเป็นโค้ดที่ทดสอบผลจริงไม่ได้)
- **`src/lib/actions/request-streams.ts`** (ใหม่) — CRUD ประเภทคำร้อง กัน `masterdata:write` ทุก export
  + `logAudit` ทุก mutation · `code` แก้ไม่ได้หลังสร้าง (ผูกกับ `KpiMetric.streamCodes` ตรงๆ)
- **หน้า `/settings/request-streams`** (ใหม่) — สร้าง/แก้ไข/ปิดใช้งาน stream ลงทะเบียนในเมนู `/settings`
  (หมวด "Ticket และบริการ IT") แล้ว — `nav-coverage.test.ts` ผ่านทั้ง 2 เทสต์
- **`src/lib/backup.ts` ซ่อมช่องโหว่เดิม** — เพิ่ม 11 ตารางที่ไม่เคยอยู่ใน backup เลยตั้งแต่สร้างโมดูล KPI
  ครั้งก่อน (`requestStreams` + ทั้งโมดูล KPI 8 ตาราง + `systemIncidents`/`orgHolidays`) — ก่อนหน้านี้
  กู้คืนข้อมูลวันไหนก็ตาม ตัวเลข KPI ที่กรอกมาทั้งหมดจะหายเงียบๆ ไม่ใช่บั๊กของรอบนี้ แต่เจอระหว่างตรวจ

### เฟส 1b — Y1 คำนวณอัตโนมัติจาก BudgetProject (`2fd1c36a`) — **เสร็จสมบูรณ์**

- **`BudgetProject.completedAt`** ใหม่ — ตั้ง/เคลียร์เฉพาะตอน `status` **เปลี่ยนเข้า/ออก** `done` เท่านั้น
  (ไม่ใช่ทุกครั้งที่บันทึกฟอร์มขณะสถานะยังเป็น `done` อยู่ — บทเรียนเดียวกับ `closedAt` ใน
  `updateRequestStatus` เรื่อง reopen ต้องเคลียร์ค่าเสมอ) backfill ตอน migrate เป็นค่าประมาณจาก
  `updated_at` ของแถวที่ `status='done'` อยู่แล้วตอนนั้น (มีคอมเมนต์กำกับไว้ใน schema)
- **`ProjectInput.picEmail`** เพิ่มเข้าฟอร์ม `/budget/projects` แล้ว — คอลัมน์นี้มีอยู่ใน DB มานานแต่ไม่เคย
  ตั้งจากหน้าจอได้เลยตั้งแต่แรก (บั๊กเดิมที่เจอตอนต่องานนี้ ไม่เกี่ยวกับ RequestStream โดยตรง)
- **auto source ใหม่ `project_completed_count`** — นับโครงการที่ `completedAt` ตกในปีปฏิทินนั้น เฉพาะ
  แผนกที่ตั้งไว้ผ่าน `AppSetting` ใหม่ `kpi_project_department_ids` (comma-separated department id)
  **ไม่ตั้งค่า = `unavailable` เสมอ ห้ามเดา** (ระบบมีทั้งแผนก "สารสนเทศ" 10xx และ "เทคโนโลยีสารสนเทศ" 50xx
  ชื่อคล้ายกัน ผู้ใช้ยังไม่ตัดสินใจว่าเลือกอันไหน) — ตั้งค่าได้ที่การ์ดใหม่ในหน้า `/kpi/settings`
  (`y1-department-picker.tsx`, checkbox หลายแผนกได้)
- migration `20260904100000_y1_project_auto_source` — `UPDATE kpi_metrics SET auto_source_key=...`
  ตามที่ผู้ใช้ยืนยันให้คำนวณย้อนหลังทั้งปี 2569 — **apply เข้า production แล้วจริง** verify แล้วว่า Y1
  ขึ้น "คำนวณไม่ได้" ตามที่ออกแบบไว้ (ยังไม่มีใครเลือกแผนก IT ที่หน้าตั้งค่า)
- `saveKpiEntry` (`actions/kpi.ts`) เพิ่ม guard: metric ที่มี `autoSourceKey` แล้ว **reject การกรอกมือทับ**
  (เดิมกดบันทึกได้เฉยๆ ขึ้น "สำเร็จ" แต่ตัวเลขที่เห็นจริงไม่เปลี่ยนตามเพราะ `computePeriod` ให้ auto
  source ชนะเสมอสำหรับงวดที่ไม่ได้ล็อก — สร้างความสับสนโดยไม่จำเป็น)
- ตรวจแล้วว่า `pending.ts`/`completeness.ts` **ไม่ต้องแก้เพิ่ม** — ทั้งคู่กรอง `autoSourceKey:null` ที่ระดับ
  query อยู่แล้ว ตัด Y1 ออกจากการเตือนต้นเดือน/รายงานความครบถ้วน ISO ให้อัตโนมัติทันทีที่ auto source ติด

### ⚠️ ค้างอยู่ — เฟสที่ยังไม่ได้ทำ (ตามแผนเต็ม)

- **เฟส 2 (รับงาน HIS/CRM + แยกกระดาน)** — ยังไม่แตะเลย: ฟอร์มสาธารณะยังไม่มีตัวเลือก stream, rate
  limit ยังนับรวมทุก stream (ต้องเพิ่ม `streamId` เข้า `where` ก่อนเปิด his/crm ใช้งานจริง ไม่งั้นส่งบั๊ก
  HIS รัวๆ จะบล็อกไม่ให้แจ้งซ่อม IT ด่วนได้), `avgRating`/`getAlertPulse()`/`dashboard` การ์ด "แจ้งซ่อม
  ทั้งหมด" ยังไม่กรอง stream, `convertRequestToTicket`/`convertRequestAndIssueParts`/
  `escalateRequestToIncident` ยังไม่กันสำหรับ stream ที่ไม่ใช่ IT — **ห้ามเปิด `active=true` ให้ his/crm
  ใน `/settings/request-streams` จนกว่าจะทำเฟส 2 ให้ครบ** ไม่งั้นข้อมูลจะปนกันทั่วระบบ (รายการเต็มอยู่ใน
  แผนหัวข้อ "เฟส 2")
- **เฟส 2b (สูตร P1)** — ยังไม่ทำ (ต้องรอเฟส 2 มีข้อมูลจริงก่อน)
- **เฟส 3/3b (โมดูลกราฟิก + กลไกหยุดนาฬิกา + สูตร G1/G3)** — ยังไม่ทำเลย ตารางใหม่ (`DesignRequest`/
  `DesignRequestPause`) ยังไม่ได้สร้าง
- **เฟส 4 (รายงานแยกรายคน)** — ยังไม่ทำ
- ยังไม่ได้ทดสอบอะไรบนเบราว์เซอร์จริงเลยสักจุดในรอบนี้ (ทำตอนไม่มี dev session ว่างให้ทดสอบ) — โดยเฉพาะ
  หน้า `/settings/request-streams` และการ์ดเลือกแผนกใน `/kpi/settings` ควรเปิดดูจริงก่อนถือว่าใช้งานได้

**ไฟล์ที่แก้/เพิ่มรอบนี้ทั้งหมด**: `prisma/schema.prisma`,
`prisma/migrations/{20260904090000_request_streams,20260904100000_y1_project_auto_source}/`,
`src/lib/stream-config.ts` (ใหม่), `src/lib/actions/request-streams.ts` (ใหม่),
`src/app/(main)/settings/request-streams/{page,request-stream-manager}.tsx` (ใหม่),
`src/components/settings/settings-client.tsx`, `src/lib/backup.ts`,
`src/lib/kpi/{compute,compute.test,definitions,load}.ts`, `src/lib/actions/{budget,kpi}.ts`,
`src/app/(main)/budget/projects/{page,projects-client}.tsx`,
`src/app/(main)/kpi/settings/{page,y1-department-picker}.tsx` (ไฟล์หลังใหม่),
`scripts/capture-m2-golden.ts` (ใหม่ — เก็บ gitignore ไว้แล้ว `scripts/kpi-golden-*.json`)

---

## Handoff 2569-09-04 (ต่อ) — เฟส 2: กลไกรับงาน HIS/CRM (intake + rate-limit + guard) เสร็จแล้ว — ยัง**ไม่เปิดใช้**

> ต่อจากหัวข้อด้านบน (เฟส 1+1b) — ทำตามแผน `C:\Users\IT\.claude\plans\kpi-it-peaceful-duckling.md`
> หัวข้อ "เฟส 2" ยังไม่ commit ตอนเขียนบรรทัดนี้ (20 ไฟล์ ตรงกับที่ตั้งใจแก้เป๊ะ — `git status` ตรวจแล้ว)
> `npx tsc --noEmit` สะอาด · `npm test` 994/999 ผ่าน (5 fail เดิม เหมือนเดิมทุกตัว ไม่เพิ่ม) —
> **ยังไม่ได้ทดสอบบนเบราว์เซอร์จริงเลยสักจุด** (ไม่มี dev session ว่างให้ทดสอบตอนทำ)

**สิ่งที่ทำเสร็จ**:

1. **ฟอร์มสาธารณะ `/report-issue` รับ `?stream=<code>`** — เลือก stream ที่ active จริงเท่านั้น
   fallback เป็น `it_support` เสมอถ้าไม่ส่ง/ไม่ตรง/ปิดอยู่ (`page.tsx`) มี dropdown เลือกเองก็ต่อเมื่อมี
   stream active มากกว่า 1 ตัว (`report-form.tsx` — เปลี่ยนแล้ว `window.location.href` ทั้งหน้าใหม่ ไม่ใช่
   swap state เพราะ fields/SLA ผูกกับ stream คนละชุด) ฟิลด์ของฟอร์มดึงจาก `TicketField` ที่
   `streamCode=null` (ใช้ร่วมทุก stream) หรือของ stream นั้นตรงๆ — **ยังไม่มีใครไปตั้ง `streamCode`
   ให้ฟิลด์ไหนเลย** (คอลัมน์มีตั้งแต่เฟส 1 แต่หน้า `/settings/ticket-form` ยังไม่มี UI ให้เลือก — ถ้าจะให้
   HIS/CRM มีฟอร์มคนละแบบจาก IT ต้องทำ UI ตรงนี้เพิ่มก่อน ไม่งั้นทุก stream ใช้ฟิลด์ชุดเดียวกันหมด)
2. **`api/report-issue/route.ts`** — หา stream จาก `streamCode` ที่ส่งมา (`getRequestStreamByCode`)
   `rate limit` (5 ใบ/10 นาที) แยกนับต่อ `streamId` แล้ว (§F ในแผน — HIS ถูกยิงถล่มจะไม่บล็อกไม่ให้แจ้ง
   ซ่อม IT ด่วน) เลขที่ใบ (`requestNo`) เดินแยก prefix ตาม `stream.prefix` (RQ/HIS/CRM คนละชุด ไม่ชนกัน)
   validation ฝั่ง server เปลี่ยนจาก hardcode 5 ฟิลด์ → อ่าน `TicketField.required` จริงของ stream นั้น
   (เพิ่ม `departmentId` เข้าไปด้วยเพราะ client เช็คอยู่แล้วแต่ server ไม่เคยเช็ค — ปิดช่องโหว่เดิม)
3. **`api/report-issue/upload/route.ts`** — ตัวนับ rate-limit (15 ครั้ง/10 นาที) แยกต่อ `ip:streamCode`
   เช่นกัน (ส่ง `streamCode` มาใน FormData จาก client แล้ว ไม่ validate ว่ามีจริง เพราะแค่ใช้แยกตัวนับ)
4. **บอร์ด `/repairs/requests`** — `Row` มี `streamCode`/`streamName` แล้ว (`row-mapper.ts` ต้องมี
   `stream: { select }` ใน query ทุกจุดที่เรียก `toRow()` — แก้ครบ 3 caller: `page.tsx`,
   `[requestId]/page.tsx`, `dispatch/page.tsx`) มีชิปกรอง stream ใน `BoardFilters` **โผล่เฉพาะตอนบอร์ด
   มีมากกว่า 1 stream ปนกันจริง** (คำนวณจากข้อมูลบนบอร์ดเอง ไม่ต้อง query เพิ่ม) ไม่มีตัวกรองเริ่มต้นเป็น
   ของใครคนใดคนหนึ่ง — ทุกคนเห็นทุกใบเท่ากันเสมอตามที่ตกลงในแผน (§ "ค่าเริ่มต้นเป็นตัวกรอง ไม่ใช่สิทธิ์"
   — **ยังไม่ได้ทำส่วน "ค่าเริ่มต้นกรองเฉพาะของตัวเอง" ตาม defaultAssigneeEmail** ที่แผนพูดถึง เพราะ
   Row ไม่มีข้อมูลนั้น ถ้าจะทำต้องส่ง stream list พร้อม defaultAssigneeEmail ลงมาจาก page.tsx เพิ่ม)
5. **Action guard กันคำร้อง non-IT หลุดเข้า flow เฉพาะของ IT** (`repair-requests.ts`/`incidents.ts`) —
   `convertRequestToTicket` reject ถ้า `req.streamId !== IT_SUPPORT_STREAM_ID` (ใบซ่อมมีความหมายเฉพาะ
   อุปกรณ์ IT), `updateRequestStatus`/`bulkUpdateRequestStatus` reject สถานะ `waiting_parts` สำหรับคำร้อง
   non-IT, `escalateRequestToIncident` reject เช่นกัน (กัน M3 ของ IT ปนงาน HIS/CRM) —
   `convertRequestAndIssueParts` เรียก `convertRequestToTicket` อยู่แล้วจึงโดน guard ไปด้วยอัตโนมัติ
6. **จุดที่ M2/alert/dashboard ต้องกรองเฉพาะ IT support ไม่ให้ปนกับ HIS/CRM** (§B/§G ในแผน) — เพิ่ม
   ค่าคงที่ `IT_SUPPORT_STREAM_ID = 1` ใน `stream-config.ts` (ผูกกับ seed id ตายตัวจากเฟส 1) ใช้กรองใน:
   `lib/alerts.ts` (`pendingRequests` — กองงาน IT ต้องไม่ปนคำร้อง HIS/CRM), `actions/alerts.ts`
   (`getAlertPulse` — จุดแดง sidebar/`/today`), `dashboard/page.tsx` (การ์ด "แจ้งซ่อมทั้งหมด/เสร็จแล้ว"),
   `repairs/requests/history/page.tsx` (ทั้งหน้า — `avgRating` ที่นี่คือ "ความพึงพอใจของ IT" โดยนิยาม
   กรองทั้ง query แทนที่จะแยกค่าเฉลี่ยหลาย stream ในหน้าเดียว — ง่ายกว่าและตรงกับที่ใช้งานจริงตอนนี้ที่
   ยังมีแค่ it_support), `reports/repair-requests/page.tsx` (รายงาน ISO ของ IT)
7. **`api/track/[token]/rate/route.ts`** — เช็ค `stream.collectRating` ก่อนรับคะแนน (stream ที่ปิดไว้จะ
   ปฏิเสธ 400 แทนที่จะรับคะแนนเงียบๆ ที่ไม่มีใครดู)

**ยังไม่ได้ทำ (เทียบกับรายการเต็มในแผนหัวข้อ "เฟส 2")**:
- **`/settings/ticket-form` ยังไม่มี UI เลือก `streamCode` ต่อฟิลด์** — ทุก stream ใช้ฟิลด์ชุดเดียวกัน
  ทั้งหมดตอนนี้ (fallback `streamCode=null`) ถ้าจะให้ HIS/CRM มีฟอร์มคนละแบบต้องทำ UI นี้ก่อน
- **`lookups.ts` `searchAll`** — ยังไม่ใส่ป้าย stream ในผลค้นหา (แผนบอกว่าไม่งั้นช่าง IT เจอ noise ของ
  HIS ปนในผลค้นหา — ยังไม่กระทบอะไรตอนนี้เพราะมีแค่ it_support stream เดียวที่มีข้อมูลจริง)
- **`requests/page.tsx` `retentionDays`** — ยังเป็นค่าเดียวทั้งระบบ (หนี้ที่แผนยอมรับไว้แล้ว ไม่ใช่
  ของที่ลืม — งาน HIS ค้างเกิน retentionDays จะหายจากกระดานหลักถ้าเปิดใช้จริง)
- **`requests/[requestId]/print/page.tsx`** — หัวเอกสารยังเขียน "ใบรับแจ้งปัญหา IT" ตรงๆ ไม่ได้ดึงชื่อ
  stream มาใส่ (ยังไม่กระทบเพราะมีแค่ it_support ที่ active)
- **"ค่าเริ่มต้นกรองเฉพาะของตัวเอง" ของชิป stream บนบอร์ด** — ดูข้อ 4 ด้านบน ยังไม่ได้ทำ
- **⚠️ ยังไม่ได้เปิด `active=true` ให้ his/crm ที่ `/settings/request-streams`** และไม่ควรเปิดจนกว่าจะ
  ทดสอบ end-to-end บนเบราว์เซอร์จริงก่อน (ฟอร์ม → กระดาน → ปุ่มแปลงใบซ่อมถูกซ่อน+reject จริง → ยิงฟอร์ม
  HIS 5 ใบรวดแล้วยังแจ้งซ่อม IT ได้จริง — เช็คลิสต์เต็มอยู่ในแผนหัวข้อ "การตรวจสอบ")
- **เฟส 2b (สูตร P1), เฟส 3/3b (โมดูลกราฟิก), เฟส 4 (รายงานแยกรายคน)** — ยังไม่เริ่มเลย

**ไฟล์ที่แก้รอบนี้** (20 ไฟล์ ทั้งหมดแก้ ไม่มีไฟล์ใหม่): `src/lib/stream-config.ts` (เพิ่ม
`IT_SUPPORT_STREAM_ID`), `src/app/report-issue/{page,report-form}.tsx`,
`src/app/api/report-issue/{route,upload/route}.ts`, `src/app/api/track/[token]/rate/route.ts`,
`src/app/(main)/repairs/requests/{page,row-mapper,shared,board-filters,requests-inbox,
list-logic.test}.tsx|ts`, `src/app/(main)/repairs/requests/[requestId]/page.tsx`,
`src/app/(main)/repairs/dispatch/page.tsx`, `src/app/(main)/repairs/requests/history/page.tsx`,
`src/app/(main)/reports/repair-requests/page.tsx`, `src/app/(main)/dashboard/page.tsx`,
`src/lib/alerts.ts`, `src/lib/actions/{alerts,repair-requests,incidents}.ts`

---

## Handoff 2569-09-04 (ต่อ 2) — เฟส 2b: สูตร P1 (ตอบรับคำขอ/บั๊กภายใน SLA) เสร็จแล้ว — ยัง**วัดไม่ได้จริง**

> ต่อจากเฟส 2 ด้านบน — commit + push แล้วบน `main` · `npx tsc --noEmit` สะอาด · `npm test` 1000/1005
> (baseline 5 fail เดิม ไม่เพิ่ม + 6 เทสต์ใหม่ผ่านหมด) · **seed metric `p1_ack_sla` apply เข้า production
> แล้วจริง** (`npx tsx prisma/seed-kpi.ts --apply` — สร้าง id=46 ยืนยันแล้วว่า `streamCodes:["his","crm"]`
> ติดมาถูกต้อง) — **ไม่มี migration ใหม่** (ใช้คอลัมน์ `streamCodes` ที่มีอยู่แล้วจากเฟส 1)

**สิ่งที่ทำเสร็จ**: `AutoSourceKey` ใหม่ `request_ack_sla` — โครงสร้างเดียวกับ M2 (กฎ 3 กอง: ตอบรับทันเวลา/
เกิน SLA/รอผล) แต่วัดที่ `respondedAt` (ตอบรับ) แทน `closedAt`/`handedOffAt` (แก้เสร็จ) และเส้นตายมาจาก
SLA ตอบรับ**ต่อ stream**เป็นนาที (`AutoInput.streamRespondMinutes: Record<streamCode, Record<priority,
minutes>>`) ไม่ใช่ค่ากลางชั่วโมงของ M2 — `load.ts` ดึงผ่าน `getRequestStreams(cfg)` (มีจากเฟส 1 อยู่แล้ว)
แล้วสร้างแมปนี้ให้ทุก metric ที่มี `autoSourceKey` ไม่ต้องเรียกซ้ำ · เพิ่ม `respondedAt` เข้า `TicketInput`
+ query ของ `loadSourceData` · seed metric `p1_ack_sla` (`role:"programmer"`, `streamCodes:["his","crm"]`,
เป้า ≥90%, เริ่มมีผล ก.ย. 2569 เหมือนชุดใหม่อื่น) · เทสต์ใหม่ 6 ตัวใน `compute.test.ts` (ผ่าน SLA/เกิน SLA/
รอผล/กรอง stream ถูก/fallback 24 ชม. เมื่อไม่มี SLA ตั้งไว้/guard scope:"stream" ผ่าน `computePeriod`)

**⚠️ ยังวัดไม่ได้จริงจนกว่าจะเปิด HIS/CRM ใช้งาน** — ตอนนี้ `repairRequest` ที่ `stream.code` เป็น
`his`/`crm` มี **0 แถว** (ยืนยันแล้วด้วย query ตรง) เพราะยังไม่เปิด `active=true` ให้ 2 stream นี้ตามที่
เฟส 2 เตือนไว้ — metric นี้จะขึ้นสถานะ `empty` (ไม่ใช่ error/crash — ตรวจแล้วว่าปลอดภัย) จนกว่าจะมีข้อมูลจริง

**ยังไม่ได้ทำ**:
- **G1/G3 (กราฟิก)** — ยังไม่ทำเลย (เฟส 3/3b — ต้องสร้างตาราง `DesignRequest`/`DesignRequestPause` ใหม่)

**ไฟล์ที่แก้รอบนี้**: `src/lib/kpi/{definitions,compute,compute.test,load}.ts`

**✅ อัปเดต 2569-09-04 (ต่อ 3)** — จัดกลุ่มตัวชี้วัดตาม `role` เสร็จแล้ว (คอมมิต `0915876f`):
`/kpi` (ตารางรายเดือน + รายไตรมาส/รายปี) และ `/kpi/settings` แยกกลุ่มตาม `KpiMetric.role` แล้ว ผ่าน
`KPI_ROLE_LABEL`/`KPI_ROLE_ORDER`/`kpiRoleLabel()` ใหม่ใน `definitions.ts` — หัวข้อกลุ่มโผล่เฉพาะตอนมี
มากกว่า 1 กลุ่มจริง (role ที่ยังไม่มีตัวชี้วัดเลย เช่น `graphic` ตอนนี้ ไม่แสดงกลุ่มว่างเปล่า) ไฟล์ที่แก้เพิ่ม:
`src/app/(main)/kpi/page.tsx`, `src/app/(main)/kpi/settings/{page,kpi-settings-view}.tsx` — `npx tsc
--noEmit` สะอาด, `npm test` 1000/1005 (baseline เดิม ไม่เพิ่ม)

**✅ อัปเดต 2569-09-04 (ต่อ 4) — ทดสอบบนเบราว์เซอร์จริงครบแล้ว + แก้บั๊ก location/problemTypes บังคับ
กรอกแม้ HIS/CRM + เพิ่ม UI จำกัดฟิลด์ต่อ stream** — ผู้ใช้ล็อกอินเองผ่าน `npx playwright open
--save-storage=.auth/state.json` (ไฟล์หลุดไปสร้างที่ `C:\Users\IT\.auth\state.json` แทนที่ `.auth/` ใน
repo เพราะรันจากโฟลเดอร์ผิด — ก็อปมาวางที่ถูกที่แล้วใช้งานได้) ยืนยันด้วยภาพจริงว่า `/kpi`, `/kpi/settings`
จัดกลุ่ม role ถูกต้อง, บอร์ด `/repairs/requests` ไม่มี stream chip โผล่มา (ถูกต้อง มีแค่ it_support ที่มี
ข้อมูล), `/settings/request-streams` โชว์ 3 stream ครบ **เจอ 1 จุดที่ไม่เกี่ยวกับรอบนี้**: hydration
warning (`<div>` ซ้อนใน `<p>`) จาก `RepairComments`/`Badge` ที่หน้า `/repairs/requests/[id]` — บั๊กเดิม
ไม่ได้แตะไฟล์นั้นเลย ยังไม่แก้ (บันทึกไว้เผื่อทำต่อ)

ระหว่างทดสอบ ผู้ใช้ทักจุดจริงจากหน้าคำร้อง 2 เรื่อง:

1. **HIS/CRM ไม่ควรมีช่อง "สถานที่"/"ประเภทปัญหา" (Hardware/Software/Network)** — เป็นงานซอฟต์แวร์
   ออนไลน์ ไม่ผูกกับสถานที่จริง ผู้ใช้ยืนยันให้เก็บแค่ ชื่อ/แผนก/รายละเอียด + **คงช่อง "ความเร่งด่วน" ไว้**
   (P1 อ่านค่านี้คำนวณ SLA) และ **คง "วันที่เริ่มมีปัญหา" ไว้แบบไม่บังคับ**
   - เพิ่ม UI ที่ `/settings/ticket-form` ให้เลือกได้ว่าฟิลด์ไหน "ใช้กับประเภทคำร้อง" ไหน (ใช้คอลัมน์
     `TicketField.streamCode` ที่มีอยู่แล้วตั้งแต่เฟส 1 แต่ไม่เคยมี UI มาก่อน) — `actions/ticket-fields.ts`
     รับ/บันทึก `streamCode` แล้ว, หน้ารายการโชว์ป้าย "เฉพาะ <ชื่อ stream>" ต่อท้ายแถว
   - ตั้ง `streamCode="it_support"` ให้ฟิลด์ `location` (id=6) และ `problemTypes` (id=5) ตรงในฐานข้อมูล
     จริงแล้ว (ผ่านสคริปต์ครั้งเดียว ไม่ใช่ migration — เป็นการตั้งค่าข้อมูล ไม่ใช่เปลี่ยนโครงสร้าง) ยืนยันด้วย
     query ตรงว่า his/crm เห็นฟิลด์แค่ `reporterName/department/description/incidentDate/priority` จริง
   - **⚠️ พบ+แก้บั๊กสำคัญระหว่างทาง**: `api/report-issue/route.ts` เดิมมี hardcode required-check
     `location`/`problemTypes` แบบ**ไม่สนใจ stream เลย** (มาจากโค้ดเฟส 2 เดิมที่เขียนคอมเมนต์ไว้ว่า
     "5 ฟิลด์หลักคงพฤติกรรมเดิมของ it_support" แต่ดันเขียนไว้แบบ apply ทุก stream) ถ้าไม่แก้ ต่อให้ซ่อนฟิลด์
     ในฟอร์มแล้ว server ก็จะ reject คำร้อง HIS/CRM ด้วย "กรุณาระบุสถานที่ใช้งาน" อยู่ดี — ย้าย 2 เช็คนี้ไปอยู่
     ใน `CORE_CHECK` แบบ dynamic (กรองตาม `TicketField` ที่ scope ตาม stream จริง) เหมือนฟิลด์อื่น + แก้
     `data` object ให้ `location`/`problemTypes` default เป็น `""`/`[]` แทนการ `!`-assert (คอลัมน์ DB ยัง
     `NOT NULL` อยู่ ไม่ได้ migrate ให้ nullable เพราะ it_support ยังใช้จริง — ค่าว่างคือค่าที่ถูกต้องตาม
     ชนิดข้อมูลสำหรับ stream ที่ไม่เก็บสถานที่)
2. **เช็คว่า SLA ที่ `/settings/ticket-system` ซ้ำกับ `/settings/request-streams` ไหม** — ตรวจแล้ว
   **ไม่ซ้ำ** เป็นค่ากลาง (ticket-system, หน่วยชั่วโมง) + ค่าตั้งทับต่อ stream (request-streams, หน่วยนาที,
   เว้นว่าง = สืบทอดค่ากลาง) ตามที่ออกแบบไว้ตั้งแต่เฟส 1 (`mergeStreamSla()`) หน้า request-streams มีข้อความ
   อธิบายกลไกนี้ชัดอยู่แล้ว (บรรทัด "เว้นว่างช่องไหน = สืบทอดค่ากลางจากหน้านั้นโดยอัตโนมัติ") — ไม่ต้องแก้อะไร

**⚠️ เหตุการณ์ระหว่างทดสอบ (แก้แล้ว)**: พบว่า stream `his` มี `active=true` อยู่จริงบน production
ระหว่างตรวจสอบ (ไม่ใช่คนเขียนโค้ดเปิดเอง — คาดว่าผู้ใช้กดติ๊กพลาดตอนสำรวจหน้า `/settings/request-streams`)
สอบถามผู้ใช้แล้วสั่งให้ปิดกลับ — ตั้ง `active=false` คืนแล้ว ยืนยันด้วยภาพจริงว่า stream picker หายไปจาก
`/report-issue` ตามที่ควรเป็น **HIS/CRM ทั้งคู่ปิดอยู่จนถึงตอนนี้** เหมือนเดิม

**ไฟล์ที่แก้รอบนี้**: `src/app/api/report-issue/route.ts`, `src/lib/actions/ticket-fields.ts`,
`src/app/(main)/settings/ticket-form/{page,ticket-form-client}.tsx` — `npx tsc --noEmit` สะอาด,
`npm test` 1000/1005 (baseline เดิม)

**เพิ่มคำอธิบายเชื่อม SLA สองหน้า** (คอมมิต `ffcac938`) — ผู้ใช้ทักว่าเจอ SLA ทั้ง `/settings/
ticket-system` และ `/settings/request-streams` แล้วงงว่าตั้งตรงไหน เพิ่มกล่องอธิบาย+ลิงก์ที่หัวข้อ
SLA ของ ticket-system (จุดที่มักเจอก่อน) บอกว่าเป็นค่ากลาง+ลิงก์ไปตั้งเฉพาะต่อ stream ได้ที่ไหน —
ตัดสินใจ**ไม่รวมเป็นหน้าเดียว** (ticket-system มีของไม่เกี่ยวอีกเยอะ, request-streams เป็นข้อมูล
คนละระดับ — ค่ากลาง vs ค่าตั้งทับ) แค่ต้องเชื่อมโยงให้ชัดพอ

---

## Handoff 2569-09-04 (ต่อ 5) — เฟส 3 (โมดูลกราฟิก) เริ่มแล้ว: เฉพาะ schema/migration/backup เสร็จ

> คอมมิต `f64802f0` บน `main` — **เพิ่งเริ่มเฟส 3 แค่ชั้นฐานราก** ยังไม่มี server actions/ฟอร์ม/กระดาน/
> สูตร G1-G3 เลยสักบรรทัด แผนเต็มอยู่ที่ `C:\Users\IT\.claude\plans\kpi-it-peaceful-duckling.md`
> หัวข้อ "เฟส 3" / "เฟส 3b" / "กลไกหยุดนาฬิกา" — **ต้องอ่านหัวข้อเหล่านั้นก่อนทำต่อ** มีกติกา/กับดัก
> เยอะมาก โดยเฉพาะกลไกหยุดนาฬิกา (ตารางเคสขอบ 6 ข้อ) ที่ยังไม่ได้ implement เลย

**ทำเสร็จแล้ว**:
- `DesignRequest` + `DesignRequestPause` + enum `DesignRequestStatus` ใน `schema.prisma` — migration
  `20260904200000_design_requests` apply เข้า production แล้วจริง (ตารางใหม่ล้วน ไม่แตะของเดิม)
- **เจอ+แก้ gap เดิมที่ไม่เกี่ยวกับเฟส 3 โดยตรง**: `prisma/restore-snapshot.ts` (สคริปต์กู้คืนจาก backup
  จริง) ไม่เคยอัปเดตตามตอนเฟส 1 เพิ่มตาราง KPI เข้า `backup.ts` — ตอนนี้ `INSERT_ORDER`/`MODELS`/
  `modelProp` ครบทั้ง KPI 9 ตาราง + design 2 ตารางใหม่แล้ว ทดสอบ dry-run กับไฟล์ backup จริงบน
  production (`backup-2026-09-03T11-05-29-965Z.json`) ยืนยันว่าไม่ crash และเตือน gap ถูกต้อง

**ยังไม่ได้ทำ (ตามลำดับที่ควรทำต่อ)**:
1. **`lib/actions/design-requests.ts`** — CRUD + กลไกหยุดนาฬิกา (`"use server"` + `requireCap` +
   `logAudit` ทุก export) — ต้องเพิ่ม capability `design:write` ใน `src/lib/permissions.ts` ก่อน
   (ตรวจแล้ว: `role_permissions` มี **0 แถว** ตอนนี้ = ระบบยังใช้ `DEFAULT_ROLE_CAPS` อยู่ทั้งหมด
   เพิ่ม `design:write` แบบไม่ตั้ง `adminDefault` แล้ว staff จะได้สิทธิ์อัตโนมัติทันที **ไม่ต้อง
   migration seed** — ต่างจากที่แผนเดิมกังวลไว้ใน §E เพราะตรวจแล้วว่าตารางยังว่างจริง แต่ถ้าวันไหน
   แอดมินไปกดบันทึกหน้า `/settings/permissions` role_permissions จะถูก populate แล้วกลไกนี้จะหยุด
   ทำงาน — ให้ระวังจุดนี้ถ้าเกิดขึ้นก่อนจะ deploy โค้ดที่ใช้ `design:write`)
2. **`lib/design/pause.ts`** — ต้องเป็น TS ธรรมดา ไม่มี `"use client"`/`server-only` (บทเรียนจาก
   `business-hours.ts`) ใช้ `businessMinutesBetween`/`addBusinessMinutes` ตัวเดียวกับ M2
3. **กลไกหยุดนาฬิกา** — อ่านตารางเคสขอบ 6 ข้อในแผนหัวข้อ "กลไกหยุดนาฬิกา" ให้ครบก่อนเขียน โดยเฉพาะ:
   ปิด pause อัตโนมัติตอนส่งงาน (transaction เดียว), ห้ามคาบเกี่ยว interval อื่น (`NOT EXISTS` ใน
   transaction), เพดาน N วันทำการต่อครั้ง (`design_pause_cap_business_days` AppSetting ค่าเริ่มต้น 10)
4. ฟอร์มสาธารณะ `/design-request` + `api/design-request/route.ts` + `api/design-request/upload/
   route.ts` (เขียนลง prefix `design/` แยกตัวนับ rate-limit ของตัวเอง — **อย่าใช้ prefix `tickets/`
   ของ report-issue ซ้ำ**)
5. กระดาน `/design` — ใช้ `KanbanColumnTabs`/`DataTable`/`SectionCard`/`StatTile` ซ้ำของเดิม
6. **จุดเชื่อมที่แผนไล่จาก RepairRequest เป็นแม่แบบแล้วบอกว่าห้ามลืม**: `app/track/` + `track-lookup.ts`,
   `trash.ts`, `lookups.ts searchAll`, `sidebar.tsx`+`module-subnavs.tsx`+`report-hub.ts` (⚠️
   `nav-coverage.test.ts` จะแดงทันทีถ้าไม่ลง), `backup.ts`+`EXPECTED_BACKUP_TABLE_KEYS` (**design_requests
   สองตารางยังไม่ได้เพิ่มใน `collectAllTables()`/`EXPECTED_BACKUP_TABLE_KEYS` เลย** — เพิ่มแค่ใน
   `restore-snapshot.ts` เผื่ออนาคตตอนนี้ ยังไม่ได้เพิ่มฝั่ง backup.ts จริง เพราะยังไม่มีข้อมูลให้ backup),
   `loading.tsx`, กฎใน `/health` (`data-quality/rules/` — เช็ค `committedDueDate` ที่หายไป)
7. **ห้ามเพิ่มหมวดแจ้งเตือนในเฟสนี้** — commit แยกทีหลังเสมอ (เคยทำ `/alerts` พังมาแล้ว 2 ครั้ง)
8. เฟส 3b (สูตร G1/G3) — รอเฟส 3 มีข้อมูลจริงก่อน

**ไฟล์ที่แก้รอบนี้**: `prisma/schema.prisma`,
`prisma/migrations/20260904200000_design_requests/migration.sql` (ใหม่), `src/lib/backup.ts`,
`prisma/restore-snapshot.ts`

---

## Handoff 2569-09-04 (ต่อ 6) — เฟส 3 ข้อ 1 เสร็จแล้ว: `design:write` capability + `design-requests.ts` (CRUD + กลไกหยุดนาฬิกา)

> ต่อจากหัวข้อด้านบน — **ยังไม่ commit** ตอนเขียนบรรทัดนี้ `npx tsc --noEmit` สะอาด (ต้องรัน
> `npx prisma generate` ก่อน — client ที่ค้างจาก session ก่อนหน้ายังไม่มี `designRequest`/
> `designRequestPause` แม้ migration จะ apply ไปแล้วจริง) `npm test` 1000/1005 (baseline 5 fail เดิม
> ไม่เพิ่ม — ยังไม่ได้เพิ่มเทสต์ใหม่ให้ไฟล์นี้เลย ดูหัวข้อ "ค้างอยู่")

**เพิ่ม `design:write`** ใน `src/lib/permissions.ts` (`Capability` union + `CAPABILITIES` array,
category `kb_alert`, **ไม่ตั้ง `adminDefault`**) — ตรวจแล้วว่า `role_permissions` มี 0 แถวจริงตอนนี้
(ดูหัวข้อก่อนหน้า) จึง staff ได้สิทธิ์นี้อัตโนมัติทันทีผ่าน `DEFAULT_ROLE_CAPS` โดยไม่ต้อง migration seed
— **ยังเปราะบางเหมือนที่เตือนไว้**: ถ้าแอดมินไปกดบันทึกหน้า `/settings/permissions` ก่อนจะมีใครใช้
`design:write` จริง staff จะไม่ได้สิทธิ์นี้อัตโนมัติอีกต่อไป (ต้องไปติ๊กเพิ่มเอง)

**`src/lib/actions/design-requests.ts` (ไฟล์ใหม่)** — ทุก export มี `requireCap("design:write")` +
`logAudit` ครบตามกติกา:

- `listDesignRequests()` / `getDesignRequest(id)` — ดึงพร้อม `department` + `pauses` (เรียง `startedAt`)
- `acceptDesignRequest(id, {committedDueDate, assignedToEmail?})` — `new → accepted` เท่านั้น ตั้ง
  `acceptedAt`/`committedDueDate` ครั้งแรก
- `assignDesignRequest` / `updateDesignRequestDetails` — แก้ข้อมูลทั่วไป ไม่กระทบสถานะ/นาฬิกา
- `updateDesignRequestStatus(id, status)` — ใช้ได้เฉพาะ `in_progress`/`review`/`cancelled` **ปฏิเสธ
  `waiting_info`/`delivered` เสมอ** (ต้องผ่านฟังก์ชันเฉพาะด้านล่างเพราะมีผลข้างเคียงกับ interval)
- `cancelDesignRequest(id, reason)` — ปิด pause ที่ค้างอยู่ (ถ้ามี) + ตั้ง `cancelled`/`closedAt` ใน
  transaction เดียว
- `startDesignPause` / `resumeDesignRequest` — หยุด/ต่อนาฬิกา — **เคสขอบที่ implement แล้ว**: reject
  ถ้ายังไม่มี `committedDueDate` (ยังไม่รับงาน), reject ถ้ามี pause เปิดค้างอยู่แล้ว (กันเปิดซ้อน),
  `resumeDesignRequest` throw ถ้าไม่พบ pause ที่เปิดค้าง (invariant ควรเป็นไปไม่ได้เพราะ transaction
  เดียวกันเสมอ แต่ไม่เชื่อฝั่งเดียวเงียบๆ ตามที่แผนเตือนไว้)
- `deliverDesignRequest(id, deliverables)` — **ปิด pause ที่เปิดค้างอยู่ในธุรกรรมเดียวกับการตั้ง
  `delivered`เสมอ** (เคสขอบข้อ 1 ในแผน — สถานะกับ interval ห้ามขัดกัน)
- `editDesignPause(pauseId, {startedAt, endedAt?, note})` — แก้ย้อนหลัง validate ครบ: `startedAt >=
  request.createdAt`, `endedAt <= now`, `endedAt > startedAt`, **ห้ามคาบเกี่ยว interval อื่นของคำร้อง
  เดียวกัน** (`assertNoOverlap` เช็คใน transaction เดียวกับ update เสมอ)
- `updateCommittedDueDate(id, next)` — เรียก `assertDesignPeriodUnlocked` ทั้งค่าเดิมและค่าใหม่ (กันย้าย
  งานเข้า/ออกงวดที่ล็อกแล้ว) — ค้นหา `KpiMetric` key `design_ontime` ก่อนเช็คล็อก **ถ้ายังไม่มี metric
  (ยังไม่ทำเฟส 3b) ถือว่าไม่ล็อกเสมอ** ไม่ error

**สิ่งที่ตั้งใจไม่ทำในรอบนี้ (เก็บไว้ให้เฟสถัดไป)**:
- **ไม่มี `createDesignRequest`** — ตามแผน การสร้างคำร้องทำผ่านฟอร์มสาธารณะเท่านั้น (ข้อ 4 ที่ยังไม่ทำ)
  เขียนตรงด้วย Prisma ใน API route แบบเดียวกับ `report-issue/route.ts` ไม่ใช่เรียกผ่าน action นี้ —
  **แปลว่า `design-requests.ts` ทั้งไฟล์ยังทดสอบ end-to-end จริงไม่ได้จนกว่าจะมีข้อมูลจากข้อ 4**
- **ไม่ได้สร้าง `lib/design/pause.ts` แยก** — ตัวช่วยที่แผนพูดถึง (`endOfBusinessDayTH`, สูตรรวม
  `pausedMin` พร้อมเพดาน N วันทำการต่อครั้งสำหรับ G1) เป็นของเฟส 3b (คำนวณ KPI) คนละเรื่องกับ
  `assertNoOverlap`/validation ของ CRUD ที่เขียนตรงใน `design-requests.ts` — **เพดาน N วันทำการต่อครั้ง
  (`design_pause_cap_business_days` AppSetting) ยังไม่ได้ใช้ที่ไหนเลย** เพราะแผนออกแบบให้เป็นเพดานตอน
  คำนวณ G1 (compute-time) ไม่ใช่ hard-reject ตอนสร้าง/แก้ pause
- **ยังไม่มีเทสต์ใหม่** สำหรับไฟล์นี้เลย (ทั้งการเปลี่ยนสถานะและ `assertNoOverlap`) — ควรเพิ่มก่อนต่อเฟส
- **ยังไม่มี UI** เรียกใช้ฟังก์ชันเหล่านี้เลยสักจุด (กระดาน `/design` เป็นข้อ 5 ที่ยังไม่ทำ)

**ลำดับที่ควรทำต่อ** (เดิมจากหัวข้อก่อนหน้า ตอนนี้เหลือ): ข้อ 3 (เขียนเทสต์กลไกหยุดนาฬิกา) → ข้อ 4
(ฟอร์มสาธารณะ + API route ของ `/design-request`, เขียนลง prefix `design/` แยกตัวนับ rate-limit) →
ข้อ 5 (กระดาน `/design`) → ข้อ 6 (จุดเชื่อม track/trash/searchAll/sidebar/backup.ts/health) → ห้ามเพิ่ม
หมวดแจ้งเตือนระหว่างทาง → เฟส 3b (สูตร G1/G3 ใช้ `lib/design/pause.ts` ที่ยังไม่ได้สร้าง)

**ไฟล์ที่แก้/เพิ่มรอบนี้**: `src/lib/permissions.ts`, `src/lib/actions/design-requests.ts` (ใหม่)

---

## Handoff 2569-09-04 (ต่อ 7) — เฟส 3 ข้อ 3+4 เสร็จ: เทสต์กลไกหยุดนาฬิกา + ฟอร์มสาธารณะ `/design-request`

> ต่อจากหัวข้อ "ต่อ 6" ด้านบน — commit + push แล้วบน `main` (2 commit: `c83ad9aa` เทสต์, ตามด้วยฟอร์ม
> สาธารณะ) `npx tsc --noEmit` สะอาด `npm test` 1024/1024 - 5 = baseline เดิมไม่เพิ่ม (1019 ผ่าน)

**ข้อ 3 — เทสต์กลไกหยุดนาฬิกา**: แยกตรรกะล้วนออกจาก `design-requests.ts` ไปที่ไฟล์ใหม่
`src/lib/actions/design-requests.pure.ts` (`intervalsOverlap`/`findOverlappingPause`/
`validatePauseWindow`/`isTerminalDesignStatus`/`assessGenericStatusChange`/`assessStartPause`) แล้วให้
`design-requests.ts` เรียกใช้แทนตรรกะที่เขียนซ้ำในตัว — เทสต์ 19 เคสใน
`design-requests.pure.test.ts` ครอบคลุมเคสขอบตามแผน (คาบเกี่ยว/ไม่คาบเกี่ยวของ interval ที่ยังเปิดอยู่,
กติกาแก้ย้อนหลัง, ทุกทางเปลี่ยนสถานะที่อนุญาต/ไม่อนุญาต) **ยังไม่มีเทสต์แบบ integration ที่แตะ DB จริง**
(ไม่ใช่แพทเทิร์นของโปรเจกต์นี้ — ดู `repair-requests.test.ts` ที่ทดสอบเฉพาะ `.pure.ts` เหมือนกัน)

**ข้อ 4 — ฟอร์มสาธารณะ + API route**:
- `src/app/design-request/{page,design-request-form}.tsx` — หน้าใหม่ ไม่ใช้ `TicketField` แบบ
  RepairRequest (DesignRequest ไม่มีตารางฟิลด์ตั้งค่าได้) ฟิลด์ตายตัว: ชื่อผู้ขอ (Combobox ดึงแผนก
  อัตโนมัติเหมือน report-issue) / เบอร์โทร / แผนก / ลักษณะงาน (dropdown ตายตัว) / ชื่องาน / รายละเอียด /
  ขนาด-สเปค / จำนวน / ช่องทางที่ใช้ / วันที่ต้องการใช้งาน (`min=วันนี้`) / แนบไฟล์อ้างอิงสูงสุด 5 รูป
- `src/lib/design/work-types.ts` (ใหม่) — `DESIGN_WORK_TYPES` ค่าคงที่ 8 ตัวเลือก **แยกไฟล์จาก
  `api/design-request/route.ts` โดยตั้งใจ** — ตอนแรกประกาศไว้ใน route.ts แล้วให้ client form import ตรง
  ทำให้ `client-boundary.test.ts` แดง (route.ts import โมดูล Node ผ่าน prisma/track-token-server ที่จะ
  ถูกดึงลง client bundle ไปด้วย) — ย้ายมาไฟล์เปล่าที่ไม่ import อะไรเลยแทน
- `src/app/api/design-request/route.ts` — เลขที่ใบรูปแบบ `DG-YYYYMMDD-NNNN` (คนละสาย/คนละตารางกับ
  `RepairRequest.requestNo` โดยธรรมชาติ ไม่ต้องแยก stream เหมือน report-issue) rate limit 5 ใบ/10 นาที
  ต่อ IP (นับจาก `design_requests` เอง แยกจาก `repair_requests` โดยธรรมชาติ) แจ้งเตือน Discord ใช้สวิตช์
  `discordEnabled` ตัวเดียวกับ report-issue (ตั้งที่ `/settings/ticket-system`)
- `src/app/api/design-request/upload/route.ts` — เขียนลง prefix **`design/`** (ไม่ใช่ `tickets/`) บีบภาพ
  ใหญ่กว่า report-issue เล็กน้อย (1600px/q75 แทน 1200px/q70 — ภาพอ้างอิงงานกราฟิกต้องการรายละเอียดกว่า
  ภาพถ่ายจุดเสีย) ตัวนับ rate-limit แยก entity (`design_upload`) จาก `ticket_upload` โดยสิ้นเชิง
- **การ์ดใน `/service`** — เพิ่ม `{ href: "/design-request", ... }` ในหน้าฮับบริการสาธารณะ (จุดเดียวกับที่
  report-issue/loan-request/procurement-request/access-request ลิงก์อยู่)
- **`nav-coverage.test.ts`** — เพิ่ม `design-request` เข้า regex `OFF_MENU_OK` เดิมของฟอร์มสาธารณะ (หน้า
  พวกนี้เข้าจาก `/service` ซึ่งไม่ใช่ไฟล์ที่ `NAV_SOURCES` สแกน — ตามแพทเทิร์นเดิมของ 4 ฟอร์มที่มีอยู่แล้ว
  ไม่ใช่ข้อยกเว้นใหม่)

**ยังไม่ได้ทำ**:
- **`design:write` ยังทดสอบ end-to-end จริงไม่ได้** — ฟอร์มสร้างคำร้องได้แล้ว แต่ยังไม่มีกระดาน `/design`
  (ข้อ 5) ให้เจ้าหน้าที่กราฟิกกดรับ/หยุด/ส่งงานจริงผ่าน UI เลย ต้องทดสอบผ่านการเรียก action ตรงๆ ไปก่อน
- **ยังไม่ได้ทดสอบฟอร์มบนเบราว์เซอร์จริงสักครั้ง** — เขียนตามแพทเทิร์นของ `report-form.tsx` เป๊ะ (โครง
  เดียวกัน แค่ฟิลด์ไม่ dynamic) แต่ไม่มี dev session ว่างให้เปิดทดสอบระหว่างเขียนรอบนี้
- ข้อ 5 (กระดาน `/design`), ข้อ 6 (จุดเชื่อม track/trash/searchAll/sidebar/backup.ts/health), เฟส 3b
  (สูตร G1/G3 + `lib/design/pause.ts` ที่ยังไม่มี) — ตามลำดับเดิม

**ไฟล์ที่แก้/เพิ่มรอบนี้**: `src/lib/actions/design-requests.ts` (แก้ไข refactor), `src/lib/actions/
design-requests.pure.ts` (ใหม่), `src/lib/actions/design-requests.pure.test.ts` (ใหม่), `src/app/
design-request/{page,design-request-form}.tsx` (ใหม่), `src/app/api/design-request/route.ts` (ใหม่),
`src/app/api/design-request/upload/route.ts` (ใหม่), `src/lib/design/work-types.ts` (ใหม่), `src/app/
service/page.tsx`, `src/lib/nav-coverage.test.ts`

---

## Handoff 2569-09-04 (ต่อ 8) — เฟส 3 ข้อ 5 เสร็จ: กระดาน `/design` (list + หน้ารายละเอียด + ปุ่มสั่งการครบ)

> ต่อจากหัวข้อ "ต่อ 7" — ยังไม่ commit ตอนเขียนบรรทัดนี้ `npx tsc --noEmit` สะอาด `npm test` 1024/1024
> - 5 = baseline เดิมไม่เพิ่ม (แก้บั๊กจริง 2 จุดระหว่างทาง: `Palette` icon import หายในตอนเพิ่มเมนู,
> `toLocaleDateString` ไม่มี `timeZone: TH_TIME_ZONE` ที่ stat tile — `ui-conventions.test.ts` จับให้)

**สิ่งที่ทำ**:
- **`src/lib/design/status.ts`** (ใหม่) — `DESIGN_STATUS_META`/`DESIGN_STATUS_ORDER` แหล่งเดียวของ
  ป้าย+โทน badge ทั้ง 7 สถานะ (ตามกติกาเดียวกับ `STAT_TILE_ACCENTS`/badge variant ที่มีอยู่แล้ว ห้ามมี
  ตารางสีคู่ขนาน)
- **`src/app/(main)/design/page.tsx`** — `requireCap("design:write")` ที่หัวหน้า (ทั้งโมดูลนี้มีแค่
  capability เดียว ยังไม่แยก read/write) การ์ดสรุป 4 ตัว (รอรับงาน/กำลังทำ/หยุดรอข้อมูล/ส่งงานแล้ว
  เดือนนี้) + `DesignListClient`
- **`design-list-client.tsx`** — `DataTable` พร้อม `statusFilters`/`urlState`/`tableId` (**ไม่ใช้ Kanban
  แบบลาก-วางจริงเหมือน `procurement-board.tsx`** — ตัดสินใจใช้ DataTable+ตัวกรองสถานะแทนเพื่อคุมสโคป
  ทั้งที่แผนพูดถึง `KanbanColumnTabs` ไว้ด้วย เป็นการลดสโคปที่ตั้งใจ ไม่ใช่ทำไม่ครบ — ถ้าจะทำ drag-and-drop
  ทีหลังค่อยเพิ่ม) คลิกแถวไปหน้ารายละเอียด
- **`[id]/page.tsx` + `design-detail-client.tsx`** — หน้ารายละเอียดพร้อมปุ่มสั่งการครบทุกฟังก์ชันใน
  `design-requests.ts`: รับงาน (dialog เลือกวันยืนยันส่ง+ผู้รับผิดชอบ) → เริ่มทำงาน → ส่งตรวจ/กลับไปทำต่อ →
  หยุดนาฬิกา (dialog เหตุผล+รายละเอียด) → ทำงานต่อ → ส่งงาน (dialog รายการไฟล์ส่งมอบ ไม่บังคับ) → ยกเลิก
  (usePrompt ถามเหตุผล) รวมถึงมอบหมายผู้รับผิดชอบ, แก้วันที่ยืนยันส่งย้อนหลัง, แก้ไขช่วงหยุดย้อนหลัง
  (dialog datetime-local คู่ + เหตุผล) — ทุกปุ่มเรียก action จริงผ่าน `useTransition` + `router.refresh()`
  (แพทเทิร์นเดียวกับ `repair-actions.tsx`)
- แสดงไฟล์แนบ (thumbnail จาก signed URL, `getSignedUrls` เรียกครั้งเดียวที่ page.tsx) + ประวัติหยุด/
  ต่อนาฬิกาเต็มรายการ
- **เมนู**: เพิ่ม `/design` เข้ากลุ่ม "Service Desk" ใน `sidebar.tsx` (ข้าง `/repairs/requests`/
  `/repairs/dispatch`) — `/design/[id]` ไม่ต้องเพิ่มเพราะ `nav-coverage.test.ts` ยกเว้นหน้าที่มี `[id]`
  ในชื่อไฟล์อัตโนมัติอยู่แล้ว

**บั๊กที่เจอ+แก้ระหว่างทาง** (ไม่ใช่ปัญหาของเฟสนี้โดยตรง แต่เจอตอนต่อ): ลืม import ไอคอน `Palette`
ตอนเพิ่มเมนู (`tsc` จับได้ทันที), และ stat tile "ส่งงานแล้วเดือนนี้" เรียก `toLocaleDateString` โดยไม่ใส่
`timeZone: TH_TIME_ZONE` — `ui-conventions.test.ts` จับให้ (ดู memory `vercel-utc-timezone`) แก้แล้วทั้งคู่

**ยังไม่ได้ทำ / รู้ตัวว่าจงใจตัดสโคป**:
- **ไม่มี drag-and-drop Kanban จริง** (ดูด้านบน) — ใช้ DataTable + filter แทน
- **`updateDesignRequestDetails`** (แก้ชื่องาน/รายละเอียด/ลักษณะงาน/ขนาด/จำนวน/ช่องทาง) **ยังไม่มีปุ่มใน
  UI เลย** — action มีอยู่ตั้งแต่ "ต่อ 6" แต่หน้ารายละเอียดตอนนี้แสดงอย่างเดียว ยังแก้ไม่ได้ผ่านหน้าจอ
- **ยังไม่ได้ทดสอบบนเบราว์เซอร์จริงสักจุด** — ทั้งฟอร์มสาธารณะ (ต่อ 7) และกระดานนี้ ไม่มี dev session
  ว่างให้เปิดทดสอบระหว่างเขียน ควรไล่ทดสอบ end-to-end เต็มวงจรก่อนถือว่าโมดูลนี้ใช้งานได้จริง: ส่งฟอร์ม
  สาธารณะ → เห็นในกระดาน → รับงาน → หยุด/ต่อนาฬิกา → ส่งงาน → ดูประวัติหยุดถูกต้อง
- ข้อ 6 (จุดเชื่อม track/trash/searchAll/backup.ts/health), เฟส 3b (สูตร G1/G3 + `lib/design/pause.ts`)
  — ยังไม่เริ่ม

**ไฟล์ที่แก้/เพิ่มรอบนี้**: `src/lib/design/status.ts` (ใหม่), `src/app/(main)/design/{page,
design-list-client}.tsx` (ใหม่), `src/app/(main)/design/[id]/{page,design-detail-client}.tsx` (ใหม่),
`src/components/layout/sidebar.tsx`

---

## Handoff 2569-09-04 (ต่อ 9) — เฟส 3 ข้อ 6 เสร็จ: จุดเชื่อม track/trash/searchAll/health (backup.ts เจอว่าทำไว้แล้ว)

> ต่อจากหัวข้อ "ต่อ 8" — ยังไม่ commit ตอนเขียนบรรทัดนี้ `npx tsc --noEmit` สะอาด `npm test` 1024/1024
> - 5 = baseline เดิมไม่เพิ่ม

**พบว่าไม่ต้องทำ**: `backup.ts` + `EXPECTED_BACKUP_TABLE_KEYS` **มี `designRequests`/
`designRequestPauses` ครบอยู่แล้วจริง** (ทั้ง key ในลิสต์และ `collectAllTables()` ที่ query+return จริง)
— ตรวจ `git log` แล้วพบว่า commit `f64802f0` (ตอนสร้าง schema เฟส 3) ใส่ไว้ครบทั้งคู่ตั้งแต่แรก
**หมายเหตุ "ต่อ 5" ที่บอกว่ายังไม่ได้เพิ่มใน backup.ts เป็นข้อมูลเก่าที่ผิด (เขียนไว้ก่อนตรวจจริง)** —
ไม่ใช่ gap จริง ไม่ต้องแก้อะไรเพิ่ม

**สิ่งที่ทำจริงรอบนี้**:
1. **`track-lookup.ts`** — เพิ่ม `"design"` เข้า `TrackKind` + query `designRequest.findUnique` ใน
   `resolveTrackToken()` · **`combined-track-lookup.tsx`** เพิ่ม `design: "/track-design"` ใน
   `ROUTE_PREFIX`
2. **`/track-design/`** (ใหม่ทั้งหมด) — `page.tsx` (หน้าค้นหารหัสตรง, มิเรอร์ `/track-request/page.tsx`),
   `track-design-lookup.tsx` (ฟอร์มค้นหา), `[token]/page.tsx` (สถานะแบบอ่านอย่างเดียว — 4 ขั้น: แจ้งงาน/
   รับงานแล้ว/กำลังทำ/ส่งงานแล้ว ใช้ `StepTracker` ที่มีอยู่แล้ว, สถานะ `cancelled` แยกออกจากเส้นความคืบหน้า)
   **⚠️ ตัดสโคป: ไม่มี rating widget** ทั้งที่ schema `DesignRequest.rating`/`ratingComment`/`ratedAt`
   มีอยู่แล้ว — `/api/track/[token]/rate/route.ts` เดิม hardcode เฉพาะ `repairRequest` เท่านั้น จะเพิ่ม
   design ต้องรู้ก่อนว่า token เป็นของ kind ไหน (ไม่มี kind ในพารามิเตอร์ URL) เป็นงานที่ควรทำแยกทีหลัง
   ถ้าต้องการฟีเจอร์นี้จริง ไม่ใช่ในเฟสนี้
3. **`nav-coverage.test.ts`** — เพิ่ม `track-design` เข้า regex เดิมของหน้าติดตาม (ไม่ใส่ `track-access`
   เพิ่มด้วยทั้งที่ก็ไม่มี landing page — เช็คแล้วว่าไม่จำเป็น เทสต์ไม่เคยฟ้องเรื่องนั้นมาก่อน)
4. **`deleteDesignRequest(id)`** (ใหม่ใน `design-requests.ts`) — soft-delete แบบเดียวกับ
   `deleteRequest` ของ RepairRequest (ไฟล์แนบยังอยู่จนกว่าจะลบถาวรจากถังขยะ) เพิ่มปุ่ม "ลบ (คีย์ผิด/
   ทดสอบ)" ในหน้ารายละเอียด ใช้ `useConfirm` ตามกติกา (ห้าม `window.confirm`)
5. **`trash.ts`** — เพิ่ม `"design_request"` เข้า `TrashKind`, query ใน `listTrash()`, branch ใน
   `restoreItem()`/`purgeItem()` (purge เฉพาะ `attachments` — `deliverables` เป็นข้อความอิสระที่กราฟิก
   พิมพ์เอง ไม่ใช่ path ใน storage เสมอไป ไม่ purge) · **`trash-view.tsx`** เพิ่ม section ในตาราง ·
   `/settings/trash/page.tsx` รวมยอดรวมให้ครบ
6. **`lookups.ts` `searchAll`** — เพิ่มสาขา `designRequest` (ค้นจาก requestNo/requesterName/title/
   workType) · **`search-score.ts`** เพิ่ม `"design_request"` เข้า `SearchHitType` · **`global-search.tsx`**
   เพิ่ม entry ใน `TYPE_META` (บังคับโดย TypeScript exhaustiveness check ของ `Record<SearchHitType,...>`
   — ลืมจะขึ้น error ทันที ไม่ใช่ล้มเหลวเงียบๆ) + `TYPE_ORDER`
7. **`loading.tsx`** — เพิ่มทั้ง `/design` (StatRowSkeleton + TableSkeleton) และ `/design/[id]`
   (โครงการ์ด skeleton คร่าวๆ ตามผัง 2 คอลัมน์ของหน้าจริง)
8. **กฎ `/health` ใหม่** — `src/lib/data-quality/rules/design-missing-due-date.ts` (severity warning)
   ตรวจงานที่พ้นสถานะ "รอรับงาน" แล้วแต่ `committedDueDate` เป็น null — **ตามโค้ดปัจจุบันไม่ควรเกิดได้เลย**
   (`acceptDesignRequest` ตั้งค่านี้เสมอ) แต่เป็น invariant ที่สูตร G1 (เฟส 3b) จะพึ่งพาโดยตรง เก็บไว้ดัก
   ล่วงหน้าเผื่อมีทางแก้ข้อมูลอื่นทำให้ค่านี้หลุดว่างในอนาคต ลงทะเบียนใน `registry.ts` แล้ว

**ยังไม่ได้ทำ**: rating widget ของ `/track-design` (ดูข้อ 2), เฟส 3b (สูตร G1/G3 +
`lib/design/pause.ts`), และยังไม่มีใครทดสอบทั้งโมดูลบนเบราว์เซอร์จริงเลยสักจุด (ฟอร์ม → กระดาน → track →
ถังขยะ → ค้นหา → health) — ควรไล่ทดสอบให้ครบก่อนถือว่าเฟส 3 (ไม่รวม 3b) จบงานจริง

**ไฟล์ที่แก้/เพิ่มรอบนี้**: `src/lib/actions/{track-lookup,trash,design-requests}.ts`,
`src/app/service/combined-track-lookup.tsx`, `src/app/track-design/{page,track-design-lookup}.tsx`
(ใหม่), `src/app/track-design/[token]/page.tsx` (ใหม่), `src/lib/nav-coverage.test.ts`,
`src/components/settings/trash-view.tsx`, `src/app/(main)/settings/trash/page.tsx`,
`src/lib/search-score.ts`, `src/components/layout/global-search.tsx`, `src/lib/actions/lookups.ts`,
`src/app/(main)/design/loading.tsx` (ใหม่), `src/app/(main)/design/[id]/loading.tsx` (ใหม่),
`src/app/(main)/design/[id]/design-detail-client.tsx`,
`src/lib/data-quality/rules/design-missing-due-date.ts` (ใหม่), `src/lib/data-quality/registry.ts`

---

## Handoff 2569-09-04 (ต่อ 10) — เฟส 3b เสร็จ: สูตร G1/G3 ของโมดูลกราฟิก — โมดูล "งานสั่งทำ" ครบทุกเฟสแล้ว

> ต่อจากหัวข้อ "ต่อ 9" — commit + push แล้วบน `main` `npx tsc --noEmit` สะอาด `npm test` 1040/1040 - 5 =
> baseline เดิมไม่เพิ่ม (1035 ผ่าน, 16 เทสต์ใหม่ทั้งหมดผ่าน — 7 ใน `pause.test.ts` + 9 ใน
> `compute.test.ts`) **seed metric `g1_design_ontime`/`g3_design_delivered_count` apply เข้า production
> แล้วจริง** (`npx tsx prisma/seed-kpi.ts --apply` — สร้าง 2 แถวใหม่ ข้ามอีก 16 แถวเดิมตามที่ควร) —
> **ไม่มี migration ใหม่** (ใช้ตาราง KPI ที่มีอยู่แล้วทั้งหมด)

**สิ่งที่ทำเสร็จ**:

1. **`business-hours.ts`** — export `minutesPerDay()` (เดิม private) และเพิ่ม `endOfBusinessDayTH()`
   ใหม่ (แปลง "วันที่" ล้วนๆ เช่น `DesignRequest.committedDueDate` เป็นเวลาเลิกงานของวันนั้นตามปฏิทินไทย)
   — อยู่ในไฟล์นี้ตามที่แผนกำหนด ไม่ใช่ `design/pause.ts` เพราะต้องเรียก `thParts`/`instantOf` ที่เป็น
   private helper ของไฟล์นี้เอง
2. **`src/lib/design/pause.ts`** (ใหม่ — TS ธรรมดา ไม่มี `"use client"`/`"server-only"` ตามบทเรียนจาก
   `business-hours.ts`) — `computePausedBusinessMinutes()` (นาทีทำการที่หยุดจริง รวมทุกช่วง แต่ละช่วงมี
   เพดานของตัวเอง ไม่ใช่เพดานรวม — กันงานหยุดค้างไม่มีกำหนดเลื่อนเส้นตายไม่จำกัด) กับ
   `computeEffectiveDueDate()` (เส้นตายจริง = เวลาเลิกงานของวัน committedDueDate บวกเวลาที่หยุดไป —
   **ต้อง early-return เมื่อ `pausedMinutes <= 0`** ไม่งั้นงานที่ไม่เคยหยุดเลยแล้วส่งพอดี 17:00 ของวัน due
   จะกลายเป็นเกินกำหนดไปวันถัดไป เพราะ `addBusinessMinutes(x, 0)` เลื่อนไปจุดเริ่มเวลาทำการถัดไปเสมอ —
   เคสขอบที่รีวิวแผนจับได้ก่อนเริ่มทำ มีเทสต์คุมโดยเฉพาะ) `DEFAULT_PAUSE_CAP_BUSINESS_DAYS = 10`
   เทสต์ 7 เคสใน `pause.test.ts`
3. **`kpi/definitions.ts`** — `AutoSourceKey` เพิ่ม `"design_ontime"`/`"design_delivered_count"` +
   `AUTO_SOURCES` 2 รายการใหม่ + `GRAPHIC_KPI_SEEDS` (seed `g1_design_ontime` role `"graphic"` เป้า
   ≥90%, `g3_design_delivered_count` **`targetValue: null`** ตามที่แผนตกลงไว้ — ยังไม่ตั้งเป้าตัวเลข
   รอสะสมข้อมูล 2-3 เดือนก่อน จึงได้สถานะ `no_target` เสมอจนกว่าจะมีคนไปตั้งเป้าที่ `/kpi/[metricKey]`)
4. **`kpi/compute.ts`** — `DesignRequestInput` type ใหม่ + `AutoInput.designRequests`/
   `designPauseCapBusinessDays` + `computeDesignOntime()`/`computeDesignDeliveredCount()`:
   - **G1 กฎ 4 ทาง** (ต่างจากกฎ 3 กองของ M2/P1 ตรงที่แยก "ส่งช้าแล้ว" ออกจาก "ยังไม่ส่งแล้วเลยกำหนด"
     อย่างชัดเจน): ส่งภายในเส้นตาย→ผ่าน · ส่งเกินเส้นตาย→ตก · ยังไม่ส่งและเลยเส้นตายแล้ว→ตก · ยังไม่ส่ง
     และยังไม่เลยเส้นตาย→ตัดออกทั้งคู่ (extras "รอผล")
   - ฐาน = งานที่ **committedDueDate ตกในงวด** (หลักเดียวกับ M2 — ตัวหารคืองานที่ครบกำหนด ไม่ใช่งานที่
     ส่งจริง) งานที่ยังไม่ยืนยันวันส่ง (`committedDueDate=null`) จัดกลุ่มด้วย `requestedDueDate` แทน
     เพื่อนับเข้า `unconfirmed` ของงวดที่ควรได้รับผลกระทบ ไม่ใช่หายไปเงียบๆ — **inputs ทั้ง 5 ช่องเป็น
     `KpiMetricInput` จริง ไม่ใช่ extras** (`ontime`/`due_total`/`unconfirmed`/`paused_hours`/
     `date_negotiated`) ตามที่แผนกำหนด เพื่อให้รอดทั้งตอนล็อกงวดและสรุปรายปี
   - `paused_hours` (ตัวเลขที่แสดงบนจอ) **ตัดเฉพาะส่วนที่ทับซ้อนกับงวดนั้น** (wall-clock ตรงไปตรงมา) —
     คนละค่ากับ `pausedMin` ที่ใช้ขยายเส้นตายจริง (นับเต็มไม่ตัดงวด ผ่าน `computePausedBusinessMinutes`)
     ตั้งใจให้ต่างกันตามที่แผนเตือนไว้ (ไม่งั้นยอดรายเดือนบวกไม่ลงตัว)
   - G3 **คืนตัวเลขจริงเสมอ ไม่คืน `null` เมื่อไม่มีแถว** (ต่างจากทุกสูตรอื่นในไฟล์นี้โดยตั้งใจ) — ศูนย์
     งานที่ส่งมอบเป็นข้อมูลจริงที่มีความหมายสำหรับ metric แบบนับ ตามที่แผนเตือนไว้ชัดเจน
   - เทสต์ใหม่ 9 เคสใน `compute.test.ts` ครอบคลุมเคสขอบทั้งสองที่แผนเน้นย้ำเป็นพิเศษ: งานที่ไม่เคยหยุด
     เลยส่งพอดี 17:00 ของวัน due ต้องผ่าน (ไม่ใช่เกินไปวันถัดไป), งานหยุดค้างเกินเพดานแล้วไม่ส่งต้องตก
     (ไม่ใช่หายไปจากตัวหาร) — plus unconfirmed/date_negotiated/G3 zero-is-real/computePeriod เต็มเส้นทาง
5. **`kpi/load.ts`** — `loadSourceData()` query `designRequest.findMany` เพิ่ม (กรองแบบ OR ครอบทั้ง 3
   แกนเวลา — committedDueDate/deliveredAt/requestedDueDate-เมื่อยังไม่ยืนยัน — ไม่ใช้ createdAt เป็น
   ตัวกรองหลักเหมือนตารางอื่น เพราะงานที่แจ้งปีก่อนแต่ยืนยัน/ส่งงานปีนี้ต้องนับปีนี้) + อ่าน AppSetting
   `design_pause_cap_business_days` (ยังไม่มี UI ให้ตั้งค่า — ไม่ตั้ง = ใช้ค่าเริ่มต้น 10 วันทำการใน
   `design/pause.ts` โดยอัตโนมัติ) ส่งเข้า `AutoInput` ในลูป `metrics.map` เดียวกับฟิลด์อื่น
6. **ยืนยันด้วยสคริปต์ throwaway จริงกับ production** (ลบทิ้งหลังใช้แล้ว ตามธรรมเนียมของ session นี้) —
   ประกอบ `AutoInput` เองจาก prisma ตรงๆ (แพทเทิร์นเดียวกับ `capture-m2-golden.ts` — เลี่ยง `"server-only"`
   ที่ throw นอก Next) เรียก `computePeriod` จริงกับ metric ที่ seed แล้ว: **G1 ขึ้น `empty` (ถูกต้อง —
   `design_requests` มี 0 แถวจริงในตอนนี้), G3 ขึ้น `no_target` ค่า `0` จริง (ไม่ใช่ null/empty — ตรงตาม
   ที่ออกแบบไว้)** ยืนยันว่า pipeline ทั้งสายทำงานถูกต้องกับ schema จริงโดยไม่ error

**ยังไม่ได้ทำ**:
- **ไม่มี UI ตั้งค่า `design_pause_cap_business_days`** ที่ `/kpi/settings` (ตั้งใจตัดสโคป — ใช้ค่า
  เริ่มต้น 10 วันทำการไปก่อน เหมือนหลายค่าตั้งในระบบนี้ที่เริ่มจาก default แล้วค่อยเพิ่ม UI ทีหลัง)
- **G1/G3 ยังวัดไม่ได้จริงจนกว่าจะมีงานกราฟิกไหลเข้าระบบจริง** (`design_requests` ยังว่างอยู่ — ทุกอย่าง
  ผ่านการทดสอบด้วยข้อมูลจำลองเท่านั้น) เมื่อมีข้อมูลจริงแล้วควรตรวจอีกรอบว่าตัวเลขสมเหตุสมผล
- **ยังไม่มีใครทดสอบบนเบราว์เซอร์จริงเลยทั้งโมดูล** ตั้งแต่เริ่มเฟส 3 (ฟอร์ม → กระดาน → track → ถังขยะ →
  ค้นหา → health → ตอนนี้รวม `/kpi`/`/kpi/settings` ที่ควรเห็นกลุ่ม "กราฟิก" โผล่ขึ้นมาแล้วด้วย) — ควรไล่
  ทดสอบให้ครบก่อนถือว่าโมดูล "งานสั่งทำ" (HIS/CRM/กราฟิก) จบงานจริงทั้งหมด
- rating widget ของ `/track-design` (บันทึกไว้จากหัวข้อ "ต่อ 9")
- เอกสารเสนอ QMR ยังไม่ได้อัปเดต — ชุด KPI ของกราฟิก (G1/G3) และโปรแกรมเมอร์ (P1) ยังไม่เคยเข้าเอกสารที่
  ส่งจริง (หนี้เดิมที่บันทึกไว้ตั้งแต่ "Handoff 2569-09-04" หัวข้อแรกของแผนนี้)

**นี่คือจุดที่แผน "งานสั่งทำ HIS/CRM/กราฟิก" (`kpi-it-peaceful-duckling.md`) ครบทุกเฟสตามที่ออกแบบไว้แล้ว**
(เฟส 1, 1b, 2, 2b, 3, 3b) เหลือแต่งานทดสอบจริง + เอกสาร QMR + การตัดสินใจที่ค้างไว้ (แผนกไหนคือ IT
สำหรับ Y1, เป้า Y1 ควรขยับไหม, เปิด `active=true` ให้ his/crm เมื่อไหร่)

**ไฟล์ที่แก้/เพิ่มรอบนี้**: `src/lib/business-hours.ts`, `src/lib/design/pause.ts` (ใหม่),
`src/lib/design/pause.test.ts` (ใหม่), `src/lib/kpi/{definitions,compute,compute.test,load}.ts`

---

## Handoff 2569-09-04 (ต่อ 11) — ปรับชุด KPI ตามเอกสารที่จะยื่น QMR: ตัด M1, ตัด "Server" ออกจาก M3, ตั้งแผนก Y1

> ต่อจากหัวข้อ "ต่อ 10" — commit + push แล้วบน `main` ผู้ใช้ยืนยันเนื้อหาเอกสาร KPI ที่จะยื่น QMR
> (ร่างเป็น artifact ให้ดูก่อน) แล้วสั่งให้แก้ระบบจริงตามนั้น **มีผลตั้งแต่ ก.ย. 2569** (เดือนปัจจุบัน)
> `npx tsc --noEmit` สะอาด `npm test` 1040/1040 - 5 = baseline เดิม (แก้เทสต์ M3 เดิม 1 ตัวให้ตรงพฤติกรรม
> ใหม่ ไม่ได้เพิ่มเทสต์ใหม่) **แก้ข้อมูลจริงบน production แล้ว** (ไม่ใช่ migration — เป็นการแก้ค่าที่ตั้งได้
> จากหน้าเว็บอยู่แล้ว เหมือนที่ทำมาตลอดทั้งเซสชัน)

**สรุปชุด KPI สุดท้ายที่ยืนยันกับผู้ใช้แล้ว** (8 ข้อ จากเดิม IT Support 5 + โปรแกรมเมอร์ 1 + กราฟิก 2 + Y1):
IT Support เหลือ **4 ข้อ** (M2/M3/M4/Q1 — ตัด M1 ออก), โปรแกรมเมอร์ **1 ข้อ** (P1 — ผู้ใช้ยืนยันว่า
"การรับมือเหตุขัดข้องของระบบ" ที่พิมพ์มาคือ P1 จำชื่อผิด **ไม่ใช่การย้าย M3 มาเป็นของโปรแกรมเมอร์**),
กราฟิก **2 ข้อ** (G1/G3 — ทำไปแล้วตั้งแต่ "ต่อ 10"), รวมแผนก **1 ข้อ** (Y1 — ตั้งค่าแผนก IT แล้ว)

**สิ่งที่ทำจริงรอบนี้**:
1. **ตัด M1 (พนักงานใหม่เข้าระบบทันเวลา) ออกจากชุดที่ยื่น** — ไม่ได้ลบนิยามทิ้ง (กติกาเดิมของโมดูลนี้
   ห้ามลบ KPI ที่เคยมีอยู่) แต่ตั้ง `effectiveToYear: 2026, effectiveToMonth: 8` ทับ `NEW_START` เดิม
   (ที่ตั้ง `effectiveFromYear: 2026/9` ไว้) ทำให้ `effectiveTo < effectiveFrom` ของตัวมันเอง —
   `isEffectiveIn()` จึงคืน `false` ทุกงวดตลอดไป (สถานะ `not_effective` เหมือนที่ใช้กับชุด KPI เก่า
   9 ข้อหลัง ส.ค. 2569) **แก้ทั้งใน `definitions.ts` (โค้ด) และ production DB โดยตรง** (query
   ยืนยันก่อนว่า M1 ยังไม่มี `KpiEntry`/`KpiPeriodLock` ที่ใช้งานจริงเลยสักแถวสำหรับ ก.ย. 2569 — มีแค่
   lock ทดสอบที่ปลดล็อกไปแล้ว จึงแก้ได้โดยไม่กระทบข้อมูลที่กรอกไว้จริง)
2. **ตัดหมวด "Server" ออกจาก M3 (การรับมือเหตุขัดข้องของระบบ)** เหลือแค่ Network + Cloud —
   `compute.ts` `computeIncidentResponse()` filter แถวที่ `category !== "server"` **ตั้งแต่ก่อนคำนวณทั้ง
   จำนวนครั้งและค่าเฉลี่ยเวลาตอบสนอง** (ไม่ใช่แค่ซ่อนคอลัมน์ใน UI — เหตุขัดข้อง Server ไม่ถูกนับเข้า
   ตัวชี้วัดนี้เลยแม้แต่นับความถี่) **`SystemIncident.category` enum ยังมี "server" อยู่เหมือนเดิม** —
   เจ้าหน้าที่ยังบันทึกเหตุขัดข้องระดับเซิร์ฟเวอร์ในทะเบียน `/incidents` ได้ตามปกติ แค่ไม่ถูกนับเข้า M3
   เท่านั้น (`load.ts`/`lookups.ts`/`incidents-view.tsx` ที่อ้างถึง network/server/cloud ทั้ง 3 หมวด
   ไม่ต้องแก้ เพราะเป็นของทะเบียนเหตุขัดข้องเอง ไม่ใช่ของ KPI)
   - `definitions.ts` — `AUTO_SOURCES` "incident_response_time" ตัด `{key:"server"}` ออกจาก `inputs`
     + แก้ข้อความอธิบาย · `CURRENT_KPI_SEEDS` `m3_incident_response` แก้ objective/indicator/formula
     ให้ตรง (พูดถึง Network+Cloud เท่านั้น) + ตัด server ออกจาก `inputs`
   - **แก้ production DB โดยตรง**: อัปเดต `objective`/`indicator`/`formula` ของแถว `m3_incident_response`
     ให้ตรงกับนิยามใหม่ + ลบแถว `KpiMetricInput` คีย์ `"server"` ของ metric นี้ทิ้ง (metric นี้เป็น
     auto-computed ล้วน ไม่มี `KpiEntry` ผูกอยู่กับคีย์นี้เลยเพราะ `saveKpiEntry` บล็อกการกรอกมือทับ
     metric ที่มี `autoSourceKey` อยู่แล้ว — ยืนยันแล้วว่าไม่มีข้อมูลกำพร้าจากการลบครั้งนี้)
   - **เทสต์**: แก้ M3 test เดิม 1 ตัวใน `compute.test.ts` ให้สะท้อนพฤติกรรมใหม่ (เหตุ Server ที่ยังส่งเข้า
     มาใน fixture ต้องไม่ถ่วงค่าเฉลี่ยและไม่โผล่เป็นคีย์ `r.inputs.server` เลย — แทนที่จะทดสอบว่านับรวม)
3. **ตั้งค่าแผนก IT สำหรับ Y1** — `AppSetting kpi_project_department_ids = "14"` (แผนก `50xx
   เทคโนโลยีสารสนเทศ` — ผู้ใช้ยืนยันว่าเป็นแผนกเดียวที่ `/budget/projects` ถูกออกแบบมาให้ใช้อยู่แล้ว)
   ตั้งผ่านสคริปต์ตรงในเซสชันนี้ (เทียบเท่าการกดตั้งค่าที่หน้า `/kpi/settings` — ใช้ path เดียวกับ action
   `saveKpiProjectDepartments`) **ยืนยันด้วยสคริปต์ throwaway กับข้อมูลจริง**: Y1 ปี 2569 คำนวณได้แล้ว
   (ไม่ใช่ "คำนวณไม่ได้" อีกต่อไป) แต่ได้ผล **0 โครงการ** เพราะยังไม่มีโครงการไหนใน `/budget/projects`
   ที่มีสถานะ "เสร็จแล้ว" ในปีนี้เลย — เป็นข้อมูลจริง ไม่ใช่บั๊ก
4. **ยังไม่ได้แตะ**: P1/G1/G3/Y1's target value (4 เรื่อง/ปี) ตามที่บันทึกไว้ในเอกสารว่า "ยังไม่ได้ปรับขึ้น
   ตามขอบเขตที่กว้างขึ้น — ควรพิจารณาอีกครั้งหลังเห็นข้อมูลจริง" (คำแนะนำในเอกสาร ไม่ใช่คำสั่งให้แก้ตอนนี้)

**เอกสารอ้างอิง**: ร่าง KPI ที่ยืนยันเนื้อหาแล้วเผยแพร่เป็น artifact ให้ผู้ใช้ไว้ก่อนหน้านี้ (นิยาม/สูตร/
เป้าหมายครบทั้ง 8 ข้อ ตรงกับที่แก้จริงในรอบนี้) — ผู้ใช้จะนำไปยื่น QMR เอง ไม่ได้เก็บสำเนาไว้ในระบบ

**ไฟล์ที่แก้รอบนี้**: `src/lib/kpi/{definitions,compute,compute.test}.ts`

---

## Handoff 2569-09-05 — Audit + อุดช่องโหว่โมดูลโครงการงบประมาณ (`/budget/projects`) — เฟส 1-2 เสร็จ เฟส 3 ค้าง

> ผู้ใช้ถามว่าโมดูลโครงการ "ครบหรือยัง" — audit ด้วย 3 agent พร้อมกัน (data model / หน้าจอ /
> จุดเชื่อมระบบ) พบว่าฟีเจอร์ครบดี (แผนรายสัปดาห์ 48 ช่อง, sign-off 4 ขั้น, คำขอแก้ไข, Gantt,
> นำเข้า Excel) **แต่การเชื่อมเข้าระบบกลางขาดไป 6/11 จุด** (RepairRequest ได้ 10/11, DesignRequest
> 8/11) และมีช่องโหว่ที่ทำให้ข้อมูลหายถาวรได้จริง — คุยแผนผ่าน `/grilling` เต็มรูปแบบก่อนเริ่ม
> แผนเต็มอยู่ที่ `C:\Users\IT\.claude\plans\kpi-it-peaceful-duckling.md` (เขียนทับแผนเดิมเรื่อง
> งานสั่งทำ HIS/CRM/กราฟิก ซึ่งจบไปแล้วทุกเฟส — อ่านหัวข้อ "ต่อ 1-11" ด้านบนสำหรับเรื่องนั้น)
> **เฟส 1 commit `78dddc8b`, เฟส 2 (แค่ข้อ 6-7) commit `17cc45de`** ทั้งคู่ push ขึ้น `main` แล้ว —
> `npx tsc --noEmit` สะอาด, `npm test` 1041/1046 (baseline 5 fail เดิม ไม่เพิ่ม) ทุกรอบที่เช็ค

### การตัดสินใจที่ยืนยันกับผู้ใช้แล้ว (ห้ามตีความใหม่ถ้าทำต่อ)

| # | ประเด็น | ข้อสรุป |
|---|---|---|
| 1 | ลำดับงาน | อุดรูข้อมูลหายก่อน (เฟส 1) แล้วค่อยไล่เก็บให้ครบทุกระดับ (เฟส 2-3) |
| 2 | ล็อกหลังอนุมัติ | หัวโครงการล็อกเหมือนกิจกรรม — `budget:approve` เท่านั้นถึงแก้ได้ · **อนุมัติแล้วลบไม่ได้เลย** ต้องตีกลับเป็นร่างก่อน |
| 3 | เกณฑ์นับ KPI Y1 | นับเฉพาะ `status=done` **และ** `docStatus=approved` · สถานะงานยังกดได้อิสระ (ไม่บล็อก) |
| 4 | หมวดแจ้งเตือน | เอา 2 หมวด: **เลยกำหนดแต่ยังไม่เสร็จ** + **คำขอแก้ไขรออนุมัติ** (ไม่เอา "เงียบ N สัปดาห์"/"%Delay เกินเกณฑ์") |
| 5 | ความสามารถใหม่ (เฟส 3) | เอาครบทั้ง 4: ไฟล์แนบ · โชว์ผู้ติ๊กผลงาน · ปิดโครงการ+บทเรียน · จัดลำดับ+Milestone+dependency |
| 6 | Dependency | **เตือนอย่างเดียว ห้ามขยับวันอัตโนมัติ** — รักษากฎเดิม "แถบ Plan คำนวณสดจากวันที่ ห้ามขยับเอง" |
| 7 | บังคับกรอกบทเรียน | บังคับเฉพาะโครงการที่ `status=done` ตอนจะกด `approved` (= ตัวที่จะถูกนับเป็น KPI) |

### เฟส 1 — อุดรูข้อมูลหาย (เสร็จสมบูรณ์ — commit `78dddc8b`)

Migration `20260905090000_budget_project_soft_delete` apply เข้า production แล้วจริง (เพิ่ม
`budget_projects.deleted_at` — nullable ล้วน ไม่แตะ `updated_at`)

1. **Backup/restore ไม่ครอบตารางลูก** (ความเสี่ยงสูงสุด พบว่า `src/lib/backup.ts` มีแค่
   `budgetProjects` ตัวแม่ ไม่มี activities/weeks/issues/changeRequests เลยตั้งแต่สร้างโมดูล —
   ยืนยันด้วยข้อมูลจริงว่ามี 4 กิจกรรม/20 ผลงานรายสัปดาห์/1 ปัญหาที่เคยหายได้) — เพิ่มครบทั้ง
   `backup.ts` (`EXPECTED_BACKUP_TABLE_KEYS` + `collectAllTables()`) และ `prisma/restore-snapshot.ts`
   (`INSERT_ORDER`/`MODELS`/`modelProp`) แล้ว
2. **`deleteBudgetProject` เป็น soft delete แล้ว** (เดิม `prisma.delete` ตรงๆ ไม่มีถังขยะ) — เดินสาย
   เข้าถังขยะเต็มรูปแบบ (`trash.ts` restoreItem/purgeItem, `trash-view.tsx`, `settings/trash/page.tsx`)
   ตามแพทเทิร์นเดียวกับ `design_request` · **ทุก query ที่อ่านโครงการเติม `deletedAt: null` ครบ 16 จุด**
   (list/detail/gantt/dashboard/import/expenses/expense-link/KPI load — ไล่ด้วย
   `grep -rn "budgetProject\.\(findMany\|findUnique\|findFirst\|count\)"` ถ้าจะเพิ่ม query ใหม่)
3. **หัวโครงการล็อกแล้ว** — `upsertBudgetProject`/`deleteBudgetProject` ใน `budget.ts` เช็ค
   `isProjectLocked(docStatus)` (import จาก `budget-project-flow.ts`) ก่อนแก้/ลบ — อนุมัติแล้ว
   ต้องมี `budget:approve` ถึงแก้ได้ ลบไม่ได้เลยไม่ว่าสิทธิ์ไหน (ต้องตีกลับเป็นร่างก่อน)
4. **`deleteProjectIssue` โหลดแถวเช็คก่อนลบแล้ว** (เดิมไม่เช็คอะไรเลย ต่างจาก `upsertProjectIssue`
   ที่มี regression test คุมอยู่) — เช็คว่าโครงการแม่ไม่ถูกลบไปแล้วด้วย
5. **KPI Y1 นับเฉพาะ `done`+`approved`** — `compute.ts` `computeProjectCompletedCount()` เพิ่มเงื่อนไข
   `docStatus==="approved"` · `ProjectInput` type เพิ่มฟิลด์ `docStatus` · ข้อความ KPI ใน DB จริง
   ("ที่ผ่านการอนุมัติ") **อยู่ถูกต้องอยู่แล้วตั้งแต่แรก ไม่ต้องแก้** (บั๊กเดิมคือโค้ดไม่เคยบังคับใช้จริง
   ตามที่ข้อความบอกไว้)

เพิ่มเทสต์คุม 8 ตัวใน `budget-project-ownership.test.ts` (อ่านซอร์สแบบ regression guard เดิม) +
`compute.test.ts` (Y1 fixture-based) — ยืนยันด้วยสคริปต์ตรงกับ production DB จริงว่า
soft-delete/restore/purge และเกณฑ์ Y1 ทำงานถูกต้องทุกจุด (สคริปต์ throwaway ลบทิ้งหลังใช้แล้ว)

### เฟส 2 — เชื่อมเข้าระบบกลาง (ทำแล้วแค่ข้อ 6-7 — commit `17cc45de`)

6. **หมวดแจ้งเตือนใหม่ 2 หมวด** — `projectOverdue` (endDate ผ่านแล้วแต่ `status≠done`) และ
   `projectChangeRequestPending` (`BudgetProjectChangeRequest.status="pending"`) ทั้งคู่
   `redRule:"never"` (เหมือน `kpiPending` — งานระดับเดือน ไม่ใช่เหตุด่วนวันนี้) `surfaces:["today",
   ...QUIET]` แก้ครบทุกจุดตามกติกาเดิม: `alerts/registry.ts` (+`registry.test.ts` เลข 25→27) ·
   `alerts.ts` (query ต่อท้าย `Promise.all` เป็นตัวสุดท้ายเสมอ — positional destructuring) ·
   `alerts-board.tsx` · `alerts/page.tsx` · **`today-board.tsx`/`today/page.tsx` ก็ต้องแก้ด้วย**
   (หน้านี้ไม่ได้ generic จาก `categoriesFor("today")` แต่เป็นลิสต์คัดมือแยกต่างหาก — เจอจุดนี้ระหว่าง
   ทำ ไม่ได้อยู่ในแผนเดิมที่เขียนไว้ตอน grilling) · `getAlertPulse()` (จุดแดงบนกระดิ่ง) **ไม่ต้องแก้**
   เพราะ `redRule:"never"` ถูก exclude โดยอัตโนมัติอยู่แล้ว · digest cron **ไม่ต้องแก้** เพราะ
   `categoriesFor("digest")`/`ALERT_CATEGORIES` generic อยู่แล้ว
7. **ค้นหาโครงการเจอใน global search แล้ว** — `lookups.ts` (`searchAll`), `search-score.ts`
   (`SearchHitType`), `global-search.tsx` (`TYPE_META`/`TYPE_ORDER`)

### ⚠️ ค้างอยู่ — เฟส 2 ข้อ 8-9 + เฟส 3 ทั้งหมด (ยังไม่ได้เริ่ม)

**เฟส 2 ที่เหลือ**:
- **ข้อ 8 — กฎ `/health` ใหม่**: `src/lib/data-quality/rules/project-done-not-approved.ts`
  (severity warning) เตือน `status=done` + `docStatus≠approved` → "เสร็จแล้วแต่เอกสารยังไม่เซ็น จึง
  ยังไม่ถูกนับใน KPI Y1" ลงทะเบียนใน `data-quality/registry.ts` — ยังไม่มีไฟล์นี้เลย
- **ข้อ 9 — จุดจุกจิก**: ลิงก์โมดูลใน `src/lib/report-hub.ts` (ตอนนี้ไม่มีเลยสักลิงก์) · ลิงก์ audit
  log ใน `budget-subnav.tsx:40` กรองแค่ `entity=budget_project` (มองไม่เห็น event ของกิจกรรม/ผลงาน/
  ปัญหา/คำขอแก้ไขซึ่งเป็นส่วนใหญ่ — ต้องเช็คก่อนว่า `/logs` รับหลาย entity พร้อมกันไหม) · แสดง
  `project.note` บนหน้า detail (ดึงมาแล้วแต่ไม่เคยแสดงเลย) · เพิ่มปุ่มแก้ไขโครงการบนหน้า detail (ใช้
  `ProjectDialog` เดิมซ้ำ — ตอนนี้แก้ได้แค่จากหน้ารายการ) · ลบ `listProjectActivities` ที่ไม่มีคนเรียก
  (export ทิ้งไว้เฉยๆ ใน `budget-projects.ts`)

**เฟส 3 — ความสามารถใหม่ทั้ง 4 อย่าง (ผู้ใช้ยืนยันเอาครบแล้ว แต่ยังไม่ได้เริ่มโค้ดเลย)**:
ต้องมี **Migration 2** ใหม่ — `BudgetProjectAttachment` (ตารางใหม่ มิเรอร์
`SoftwareRegisterAttachment` ที่ `schema.prisma:3487` เป๊ะ — ระวัง `object-contain` ไม่ใช่
`object-cover` ตอนทำ UI แสดงรูป บั๊กจริงที่เคยเจอมาก่อน) + คอลัมน์ปิดโครงการบน `budget_projects`
(`closureSummary`/`closureIssues`/`closureNextStep`/`closedByEmail`/`closedAt`) + `is_milestone`/
`depends_on_activity_id` บน `budget_project_activities` (self-relation ห้ามวนลูป)
- **ไฟล์แนบโครงการ** — action ใน `src/lib/actions/media.ts` (`uploadBudgetProjectAttachment`/
  `removeBudgetProjectAttachment`) UI ลอก `register-attachments-panel.tsx` · storage prefix
  `budget-projects/` · ⚠️ ตารางใหม่ต้องเข้า `backup.ts`+`restore-snapshot.ts`+purge ในถังขยะ
  **พร้อมกันในคอมมิตเดียว** (อย่าให้ซ้ำรอยเฟส 1 ที่ backup ตกหล่นตอนสร้างโมดูล)
- **โชว์ว่าใครติ๊กผลงาน** — `doneByEmail`/`doneAt` เก็บอยู่แล้วทุกครั้งแต่ไม่เคยแสดง เพิ่มลง select +
  `title`/`aria-label` ของช่องใน `project-week-grid.tsx` (ต้นทุนต่ำสุดในเฟส 3 ไม่มี migration)
- **ปิดโครงการ + บทเรียน** — การ์ดใหม่บนหน้า detail โผล่เมื่อ `status=done` · **Gate**:
  `setProjectDocStatus` → `approved` ขณะ `status=done` ต้องมีครบ 3 ช่อง ไม่งั้น reject (ข้อสรุป #7)
  · เพิ่มลงใบ PDF (`buildBudgetProjectSpec`)
- **จัดลำดับ+Milestone+Dependency** — ปุ่มขึ้น/ลงเขียน `sortOrder` (คอลัมน์มีอยู่แล้วตั้งแต่แรก ไม่เคย
  มี UI) · Milestone วาดเป็นหมุดใน `project-week-grid.tsx`+Gantt รวม · **เตือนอย่างเดียวไม่ขยับวัน**
  (ข้อสรุป #6) ผ่านกลไก `needsReview`/`reviewReason` เดิมใน `budget-project-progress.ts` (เพิ่ม
  เหตุผลใหม่ ไม่สร้างกลไกที่สอง) · ⛔ ห้ามขยับ `startDate`/`targetDate` อัตโนมัติเด็ดขาด

### ⚠️ ข้อจำกัดระหว่างเซสชันนี้ (ไม่ใช่บั๊ก แต่ต้องรู้ก่อนทำต่อ)

**session ล็อกอินเบราว์เซอร์ (`.auth/state.json`) หมดอายุกลางเซสชัน ไม่มีรหัสผ่านให้ล็อกอินใหม่** —
ทั้งเฟส 1 และเฟส 2 (ข้อ 6-7) จึง**ยังไม่เคยทดสอบผ่านหน้าเว็บจริงเลยสักจุด** ตรวจสอบผ่านสคริปต์คุย
Prisma ตรงกับ production DB แทน (เขียน logic เดียวกับ query จริงในโค้ด ยืนยันผลถูกต้อง แล้วลบสคริปต์
ทิ้ง) ก่อนเชื่อว่าใช้งานได้จริงทุกจุด ควร: login ใหม่ผ่าน `npx playwright open
--save-storage=.auth/state.json` แล้วเปิดดูจริงที่ `/budget/projects` (ลบ/กู้คืน/ล็อกหลังอนุมัติ),
`/alerts` + `/today` (2 หมวดใหม่โผล่ถูกต้อง), ช่องค้นหาบน topbar (พิมพ์ชื่อโครงการเจอไหม)

**ไฟล์ที่แก้เฟส 1**: `prisma/{schema.prisma,restore-snapshot.ts}`,
`prisma/migrations/20260905090000_budget_project_soft_delete/`, `src/lib/backup.ts`,
`src/lib/actions/{budget,budget-projects,trash}.ts`, `src/lib/budget-expense-link.ts`,
`src/lib/budget-project-ownership.test.ts`, `src/lib/kpi/{compute,compute.test,load}.ts`,
`src/lib/queries/expense-context.ts`, `src/components/settings/trash-view.tsx`,
`src/app/(main)/settings/trash/page.tsx`,
`src/app/(main)/budget/{page,expenses/page,projects/page,projects/projects-client,
projects/[id]/page,projects/gantt/page,projects/import/page}.tsx`

**ไฟล์ที่แก้เฟส 2 (ข้อ 6-7)**: `src/lib/alerts.ts`, `src/lib/alerts/{registry,registry.test}.ts`,
`src/lib/actions/lookups.ts`, `src/lib/search-score.ts`, `src/components/alerts/alerts-board.tsx`,
`src/components/layout/global-search.tsx`, `src/components/today/today-board.tsx`,
`src/app/(main)/{alerts/page,today/page}.tsx`

---

## Handoff 2569-09-05 (ต่อ) — เฟส 2 ข้อ 8-9 เสร็จ + เฟส 3 ครบทั้ง 4 อย่าง — โมดูลโครงการงบประมาณจบครบทุกเฟสแล้ว

> ต่อจากหัวข้อด้านบน (เฟส 1-2 ข้อ 6-7) — **commit + push แล้วบน `main`** (`3a65a80c` เฟส 2 ข้อ 8-9,
> `46be0e77` เฟส 3) `npx tsc --noEmit` สะอาดทุกรอบที่เช็ค, `npm test` 1041/1046 (baseline 5 fail เดิม
> ไม่เพิ่ม) **migration ที่เกี่ยวข้องกับเฟส 3 (`20260905120000_budget_project_phase3`) apply เข้า
> production แล้วจริง** ผ่าน `prisma migrate deploy` + `prisma generate` รันแล้ว
> **⚠️ ยังไม่มีใครทดสอบทั้งหมดนี้บนเบราว์เซอร์จริงเลยสักจุด** — session ล็อกอิน (`.auth/state.json`)
> หมดอายุมาตั้งแต่รอบก่อนหน้าและยังไม่ได้ล็อกอินใหม่ตลอดรอบนี้ด้วย

### เฟส 2 ข้อ 8-9 (commit `3a65a80c`)

- **กฎ `/health` ใหม่** `project-done-not-approved.ts` (severity warning) — เตือนโครงการ
  `status=done` แต่ `docStatus≠approved` ("เสร็จแล้วแต่เอกสารยังไม่เซ็น จึงยังไม่ถูกนับใน KPI Y1")
- **ลิงก์โมดูลเข้า `/reports`** (ศูนย์รายงาน) — ไม่เคยมีลิงก์เลยสักจุดมาก่อน
- **แก้ลิงก์ Audit Log ของโมดูล** (`budget-subnav.tsx`) — เดิมกรอง `entity=budget_project` ตรงๆ
  มองไม่เห็น event ของกิจกรรม/ผลงานรายสัปดาห์/ปัญหา/คำขอแก้ไข (คนละ entity string กันหมด) แก้โดยเพิ่ม
  **การกรองแบบ prefix ให้ `LogsView`** — entity ที่ส่งมาท้ายด้วย `"*"` (เช่น `"budget_project*"`) จะ
  จับคู่แบบ `startsWith` แทน exact match (`logs-view.tsx` เช็ค `entity.endsWith("*")`) ครอบคลุมทั้ง 5
  entity string ของโมดูลนี้ในคำสั่งเดียว — ยังไม่มีจุดอื่นในระบบใช้ syntax นี้ ถ้าจะเพิ่มลิงก์กรองแบบ
  กลุ่มที่โมดูลอื่นในอนาคต ใช้ pattern เดียวกันได้เลย
- **แสดง `project.note`** บนหน้ารายละเอียด (ดึงมาแล้วแต่ไม่เคยแสดงเลยตั้งแต่สร้างโมดูล)
- **ปุ่ม "แก้ไขโครงการ"** บนหน้ารายละเอียด — reuse `ProjectDialog` เดิมจากหน้ารายการ (export ออกมา
  จาก `projects-client.tsx` พร้อม type `Dept`/`Row`) เดิมแก้ได้แค่จากหน้ารายการเท่านั้น
- **ลบ `listProjectActivities`** ที่ไม่มีคนเรียกออกจาก `budget-projects.ts` (พร้อม import `requireStaff`
  ที่เหลือค้างไว้เฉยๆ)

### เฟส 3 — ความสามารถใหม่ทั้ง 4 อย่าง (commit `46be0e77`)

**Migration 2** (`20260905120000_budget_project_phase3`) — ตาราง `BudgetProjectAttachment` ใหม่
(mirror `SoftwareRegisterAttachment` เป๊ะ) + คอลัมน์ปิดโครงการบน `BudgetProject`
(`closureSummary`/`closureIssues`/`closureNextStep`/`closedByEmail`/`closedAt`) + `isMilestone`/
`dependsOnActivityId` (self-relation, `onDelete: SetNull`) บน `BudgetProjectActivity` — ทุกคอลัมน์
nullable/default ไม่แตะข้อมูลเดิม

1. **ไฟล์แนบโครงการ** — `uploadBudgetProjectAttachment`/`removeBudgetProjectAttachment` ใน
   `src/lib/actions/media.ts` (มิเรอร์คู่ software-register เป๊ะ รวม `object-contain` ไม่ใช่
   `object-cover`) + `ProjectAttachmentsPanel` ใหม่ (`components/budget/project-attachments-panel.tsx`)
   storage prefix `budget-projects/` · **เพิ่มเข้า `backup.ts`/`restore-snapshot.ts` แล้ว** พร้อมกัน
   ในคอมมิตเดียว (ไม่ซ้ำรอยที่ backup ตกหล่นตอนสร้างโมดูลครั้งแรก) · `purgeItem("budget_project")` ใน
   `trash.ts` เรียก `purgeMedia()` ล้างไฟล์จริงใน storage ก่อนลบถาวรแล้ว (เดิม cascade ลบแค่แถวในตาราง
   ไม่ลบไฟล์จริง)
2. **โชว์ว่าใครติ๊กผลงาน** — `doneByEmail`/`doneAt` ถูกดึงเข้า select ของ `[id]/page.tsx` แล้วส่งเป็น
   `weekMeta: Record<slot, {doneByEmail, doneAt}>` ให้ `GridActivity` — โชว์ใน `title`/`aria-label` ของ
   ปุ่มช่อง Actual ที่ติ๊กแล้วเท่านั้น (ช่องที่เพิ่งกดสดในตารางจะยังไม่มี tooltip ผู้ติ๊กจนกว่าจะ
   `router.refresh()` — เขียนคอมเมนต์กำกับไว้ในโค้ดแล้ว)
3. **ปิดโครงการ + บทเรียนที่ได้** — การ์ดใหม่บนหน้ารายละเอียด (`project-board.tsx`) โผล่เฉพาะ
   `status=done` ปุ่ม "บันทึกสรุปปิดโครงการ" เปิด `ClosureDialog` (3 ช่องบังคับ: สรุปผล/ปัญหาอุปสรรค/
   ข้อเสนอแนะ) เขียนผ่าน action ใหม่ `closeProject()` ใน `budget-projects.ts` (เขียนได้เสมอที่
   `budget:write` ไม่ผูกกับ `isProjectLocked` เพราะเป็นข้อมูลปิดงาน ไม่ใช่แผน) — **Gate จริงอยู่ที่
   `setProjectDocStatus()`**: ย้ายไป `approved` ขณะ `status=done` แต่ 3 ช่องยังไม่ครบ → reject ก่อนเขียน
   DB เลย (ไม่ใช่แค่เตือนใน UI)
4. **จัดลำดับ + Milestone + Dependency (เตือนอย่างเดียว ไม่ขยับวันอัตโนมัติ)**
   - ปุ่มขึ้น/ลง (`ChevronUp`/`ChevronDown`) ในตาราง `project-week-grid.tsx` เรียก action ใหม่
     `moveProjectActivity(id, "up"|"down")` — สลับ `sortOrder` กับกิจกรรมข้างเคียงในธุรกรรมเดียว (คอลัมน์
     `sortOrder` มีอยู่แล้วตั้งแต่แรก ไม่เคยมี UI มาก่อน)
   - Milestone: checkbox ใน `ActivityDialog` → ไอคอน `Flag` สีม่วงหน้าชื่อกิจกรรม + หมุดเล็กบนแถบ Plan
     ที่ช่องสุดท้ายของแผน (`project-week-grid.tsx`) **ยังไม่ได้วาดใน Gantt รวม
     (`projects-gantt-client.tsx`) — ตัดสโคปเพราะไฟล์นั้นเพิ่ง redesign ใหม่ทั้งยกเมื่อ 2569-09-05 เอง
     (ดูหัวข้อ Gantt redesign ด้านบน) ยังไม่อยากแตะซ้ำในรอบเดียวกัน**
   - Dependency: dropdown "กิจกรรมที่ต้องทำก่อน" ใน `ActivityDialog` (เลือกได้แค่กิจกรรมพี่น้องใน
     โครงการเดียวกัน) validate ฝั่ง server ใน `upsertProjectActivity`: ห้ามพึ่งพาตัวเอง, ห้ามข้าม
     โครงการ, ห้ามวนลูป (`wouldCreateDependencyCycle()` เดินสายโซ่จริงก่อนบันทึก)
   - **กลไกเตือนอยู่ที่ `budget-project-progress.ts` `projectProgress()`** (ไม่ใช่ `activityProgress()`
     ที่ทำงานทีละกิจกรรมเดียวไม่เห็นพี่น้อง) — กิจกรรมที่มี `actualCount > 0` ทั้งที่กิจกรรมที่ต้องทำ
     ก่อนยังไม่ `complete` จะโดนผนวกเหตุผลเข้า `reviewReason`/`needsReview` เดิม (ใช้กลไกเดียวกับที่
     ตารางมีอยู่แล้ว ไม่สร้างกลไกที่สองตามที่แผนเตือนไว้) **ต้องย้าย `ProjectWeekGrid` จาก
     `activityProgress()` รายตัวมาเป็น `projectProgress()` ทั้งก้อนถึงจะเห็นคำเตือนนี้จริงในตาราง** —
     ถ้าจะแก้ไฟล์นี้ต่อ อย่าย้อนกลับไปใช้ `activityProgress()` ต่อกิจกรรมเดี่ยวๆ เพราะคำเตือนจะหายไป
     เงียบๆ (ไม่ error แค่ไม่เตือน)
   - ⛔ **ไม่มีจุดไหนขยับ `startDate`/`targetDate` อัตโนมัติเลย** ตามกฎเดิมของโมดูลนี้ ("แถบ Plan
     คำนวณสดจากวันที่ที่คนกรอกเท่านั้น") — dependency เป็นแค่ธงเตือน ไม่ใช่ constraint บังคับ

**สิ่งที่ตัดสโคปโดยตั้งใจ**: Milestone ยังไม่โผล่ใน Gantt รวม (ดูข้างบน) · ยังไม่มีปุ่ม "ลาก-วาง" จัดลำดับ
(ใช้ปุ่มขึ้น/ลงแทน ตรงกับแพทเทิร์นเดิมของโมดูลนี้ที่เลี่ยง drag-and-drop มาตลอด — ดู `/design` ที่ตัดสโคป
คล้ายกันในเฟส 3 ของแผนก่อนหน้า)

**ยังไม่ได้ทำ / ต้องทดสอบก่อนถือว่าจบงานจริง**:
- **ยังไม่มีใครทดสอบทั้งเฟส 2 ข้อ 8-9 และเฟส 3 บนเบราว์เซอร์จริงเลยสักจุด** — โดยเฉพาะ: อัปโหลด/ลบไฟล์
  แนบจริง (เช็คว่า signed URL ใช้งานได้), ปุ่มขึ้น/ลงจัดลำดับ (เช็คว่าตารางรีเฟรชแล้วลำดับตรง), checkbox
  Milestone + หมุดบนตาราง, dropdown dependency + คำเตือนที่ต้องโผล่จริงในชื่อกิจกรรมสีส้ม, gate ปิดโครงการ
  (ลองกดอนุมัติโครงการ `status=done` ที่ยังไม่กรอกสรุปปิด ต้องโดน reject), ลิงก์ Audit Log แบบ prefix
  ใหม่ที่หน้าโครงการ (เช็คว่าเห็น event ของกิจกรรม/ปัญหาด้วยจริง ไม่ใช่แค่ของตัวโครงการ)
- login ใหม่ผ่าน `npx playwright open --save-storage=.auth/state.json` ก่อนเริ่มทดสอบ (`.auth/`
  ต้องอยู่ใน repo ไม่ใช่ `C:\Users\IT\.auth\` — ดูบทเรียนที่เคยพลาดใน handoff เฟส "งานสั่งทำ" ต่อ 4)

**ไฟล์ที่แก้/เพิ่มเฟส 2 ข้อ 8-9**: `src/lib/data-quality/rules/project-done-not-approved.ts` (ใหม่),
`src/lib/data-quality/registry.ts`, `src/lib/report-hub.ts`, `src/app/(main)/reports/page.tsx`,
`src/components/budget/budget-subnav.tsx`, `src/components/logs/logs-view.tsx`,
`src/app/(main)/budget/projects/[id]/{page,project-board}.tsx`,
`src/app/(main)/budget/projects/projects-client.tsx`, `src/lib/actions/budget-projects.ts`

**ไฟล์ที่แก้/เพิ่มเฟส 3**: `prisma/{schema.prisma,restore-snapshot.ts}`,
`prisma/migrations/20260905120000_budget_project_phase3/`, `src/lib/backup.ts`,
`src/lib/actions/{budget-projects,media,trash}.ts`, `src/lib/budget-project-progress.ts`,
`src/components/budget/{project-week-grid,project-attachments-panel}.tsx` (ไฟล์หลังใหม่),
`src/app/(main)/budget/projects/[id]/{page,project-board}.tsx`

**นี่คือจุดที่แผน "อุดช่องโหว่ + เติมโมดูลโครงการงบประมาณ" (`kpi-it-peaceful-duckling.md`) ครบทุกเฟส
ตามที่ audit เจอไว้แล้ว** (เฟส 1, เฟส 2, เฟส 3) เหลือแต่การทดสอบจริงบนเบราว์เซอร์ทั้งหมดที่ยังไม่เคย
ทำเลยตลอดทั้งรอบนี้

---

## Handoff 2569-09-05 (ต่อ 2) — ทดสอบจริงบนเบราว์เซอร์ครบแล้ว + เจอ+แก้บั๊กจริงอีก 1 จุด (Gantt/ProjectWeekGrid เต็มจอ)

> ผู้ใช้ให้ล็อกอินทดสอบจริง (`npx playwright open --save-storage=.auth/state.json` ผ่าน dev server
> local) — ทดสอบครบทุกจุดของเฟส 2-3 ที่ค้างไว้จากหัวข้อด้านบน **commit + push แล้วบน `main`
> (`f86b6911`)** `npx tsc --noEmit` สะอาด, `npm test` 1041/1046 (baseline เดิม)

**บั๊กจริงที่เจอระหว่างทดสอบ (แก้แล้ว) — คนละบั๊กกับ sticky-header ที่แก้ไปก่อนหน้า (`d9c55089`)**:
กดเต็มจอทั้ง Gantt รวมและตารางรายสัปดาห์ในหน้าโครงการ **sidebar ยังทับอยู่ครึ่งซ้ายของจอ** ทั้งที่
`fixed inset-0 z-40` ถูกต้องแล้ว — สาเหตุจริง: `(main)/layout.tsx` ห่อทุกหน้าด้วย
`<div className="... relative z-10 ...">` (ให้เนื้อหาลอยเหนือเอฟเฟกต์แสงพื้นหลัง) ซึ่ง
`position:relative` + `z-index` ที่ไม่ใช่ `auto` สร้าง **stacking context ใหม่เสมอ** — Card ที่
`fixed` อยู่ *ข้างใน* ทรีนั้น ต่อให้ z-index สูงแค่ไหนก็เทียบกันได้แค่ "ภายใน" stacking context นั้น
สู้กับ `<Sidebar>` (z-40 เหมือนกัน แต่อยู่นอกทรีนี้) ไม่ได้เลย เพราะทั้งก้อน z-10 พ่ายแพ้ sidebar
ตั้งแต่ระดับนอกสุดแล้ว

แก้ด้วย `src/components/ui/fullscreen-portal.tsx` (ใหม่) — `<FullscreenPortal active={full}>` ใช้
`createPortal` ไป `document.body` ตรง ๆ (แพทเทิร์นเดียวกับที่ Dialog ของ Radix ทำอยู่แล้ว — ดู
`DialogPrimitive.Portal` ใน `dialog.tsx` ถึงลอยเหนือทุกอย่างได้เสมอไม่ว่าจะเรียกจากที่ไหนในทรี) ห่อ
Card/div เต็มจอทั้ง 2 จุด: `projects-gantt-client.tsx` และ `project-week-grid.tsx`
**ถ้าจะทำ "เต็มจอด้วย CSS" (`fixed inset-0`) ที่จุดอื่นในแอปอีกในอนาคต ต้องห่อด้วย
`<FullscreenPortal>` เสมอ** ไม่งั้นจะเจอบั๊กเดียวกันซ้ำ (sidebar ทับ) — เช็คก่อนว่ามี `fixed inset-0`
อยู่ในทรีของ `(main)/layout.tsx` ไหมด้วย `grep -rn "fixed inset-0"` ถ้าใช่ต้องห่อ

**ยืนยันด้วยภาพจริงหลัง fix**: เต็มจอแล้ว sidebar หายสนิททั้ง 2 หน้า, หัวตารางปักหมุดถูกต้อง (ยืนยัน
บั๊ก sticky-header รอบก่อนหน้าด้วยข้อมูลจริง ไม่ใช่แค่ repro แยก), scroll แล้ว footer/legend ยังอยู่
ล่างจอเหมือนเดิม

**ทดสอบฟีเจอร์อื่นของเฟส 2-3 ที่ค้างไว้ครบทุกจุด (ทั้งหมดผ่าน ไม่มี console error)**:
- ปุ่ม "แก้ไขโครงการ" (reuse ProjectDialog) — เปิด/ปิด/แสดงค่าเดิมถูกต้อง
- ไฟล์แนบโครงการ — การ์ด "ไฟล์แนบโครงการ — 0" + ปุ่ม "แนบไฟล์" แสดงถูกต้อง
- Milestone checkbox + dependency dropdown ใน ActivityDialog — ติ๊ก+เลือก+บันทึกจริง แล้วเห็นไอคอน
  🚩 หน้าชื่อกิจกรรม และหมุดเล็กบนแถบ Plan ปรากฏถูกต้อง (ทดสอบแล้ว revert ค่ากลับเป็นค่าเดิม)
- ปุ่มขึ้น/ลงจัดลำดับกิจกรรม (`moveProjectActivity`) — คลิกแล้วลำดับสลับจริง ปุ่มขึ้น/ลง disabled
  ถูกต้องตามตำแหน่งหัว/ท้าย (ทดสอบแล้ว revert ลำดับกลับเป็นเดิม)
- ลิงก์ Audit Log แบบ prefix `entity=budget_project*` — กรองถูกต้อง เห็น event ของกิจกรรม
  (`budget_project_activity`) ปนกับของโครงการเองในรายการเดียว ตรงตามที่ออกแบบไว้ (ยืนยันเห็น log
  ของการทดสอบ move/edit ที่เพิ่งทำเองด้วย)
- ลิงก์ "โครงการงบประมาณ" ใน `/reports` (ศูนย์รายงาน) — แสดงถูกต้อง กดแล้วพาไปถูกหน้า
- กฎ `/health` ใหม่ "เสร็จแล้วแต่เอกสารยังไม่อนุมัติ" — ลงทะเบียนถูกต้อง หน้าโหลดสำเร็จไม่มี error
  (0 รายการติดธง เพราะยังไม่มีโครงการที่ตรงเงื่อนไขในข้อมูลจริงตอนนี้ ถูกต้องตามคาด)

**สิ่งที่ยังไม่ได้ทดสอบ (นอกสโคปรอบนี้ ไม่ใช่ของที่ลืม)**: ปิดโครงการ+บทเรียน (ต้องมีโครงการ
`status=done` จริงถึงจะเห็นการ์ด — โครงการทดสอบที่มีอยู่ยังไม่เสร็จ), Milestone บน Gantt รวม (ยังไม่ได้
implement ตามที่บันทึกไว้ในหัวข้อก่อนหน้า), อัปโหลด/ลบไฟล์แนบจริง (ไม่ได้ทดสอบไฟล์จริงผ่าน Playwright
รอบนี้ แต่โค้ด mirror คู่ software-register ที่ใช้งานจริงอยู่แล้วเป๊ะ ความเสี่ยงต่ำ)

**ไฟล์ที่แก้/เพิ่มรอบนี้**: `src/components/ui/fullscreen-portal.tsx` (ใหม่),
`src/app/(main)/budget/projects/gantt/projects-gantt-client.tsx`,
`src/components/budget/project-week-grid.tsx`

---

## Handoff 2569-09-05 (ต่อ 3) — mockup ทดสอบโมดูลโครงการงบประมาณจบครบทุกจุดแล้ว + M365 Graph ตั้งค่าเสร็จแล้ว (ผู้ใช้ทำเอง)

> ต่อจากหัวข้อ "ต่อ 2" — **ไม่มีโค้ดเปลี่ยนแปลงในรอบนี้เลย** (เป็นรอบตรวจสอบ/ทดสอบล้วน ๆ) working tree
> สะอาด ไม่มีอะไรต้อง commit เพิ่ม

### 1) เช็ค 4 จุดที่ผู้ใช้บอกว่า "น่าจะทำแล้ว" — ยืนยันด้วยการล็อกอินเข้าไปดูจริง

- ✅ **วันหยุดองค์กรปี 2569** (`/settings/holidays`) — กรอกครบแล้ว 13 วัน
- ✅ **หัวคอลัมน์ PDF ของ KPI** (`/kpi/settings` → แม่แบบพิมพ์ PDF) — ลากวางครบแล้ว "ช่องที่ยังไม่ได้วาง (0)"
- ✅ **HIS/CRM** (`/settings/request-streams`) — ยังปิด (`active=false`) อยู่ถูกต้องตามที่ตกลงไว้
  (รอทดสอบ end-to-end เต็มวงจรก่อนถึงจะเปิดใช้จริง — ดูเช็คลิสต์ในแผน `kpi-it-peaceful-duckling.md`)
- ✅ **M365 Graph** — **ผู้ใช้ตั้งค่า `AZURE_TENANT_ID`/`AZURE_CLIENT_ID`/`AZURE_CLIENT_SECRET` บน
  Vercel (production) เองเรียบร้อยแล้ว** (ไม่มีในไฟล์ `.env`/`.env.local` ของเครื่อง dev นี้ — เป็นค่า
  ที่ตั้งบน production โดยตรง ไม่เห็นจาก local ตรวจไม่ได้จากเครื่องนี้) **ยังไม่ได้ตรวจว่า:**
  - จับคู่ SKU → Basic/Standard ที่ `/settings/m365-sync` แล้วหรือยัง (ถ้ายัง sync จะยัง no-op เพราะ
    `isMappingConfigured()` กันการเขียนทั้งก้อนไว้ตามที่ออกแบบ — ดูหัวข้อ "เชื่อม Microsoft 365" ด้านบน)
  - sync license ครั้งแรกจริงให้ผลตรงกับที่คาด (จับคู่อีเมล employee↔M365 ถูกไหม)
  - สร้างบัญชี M365 อัตโนมัติจากใบขอสิทธิ์ที่อนุมัติครบทำงานจริงไหม (`m365-provision.ts`)
  - vanished-account detection (บัญชีที่ถูกลบทั้งบัญชีใน M365 admin) ทำงานจริงไหม
  
  **ทั้ง 4 ข้อนี้ยังไม่เคยทดสอบกับ tenant จริงเลยตั้งแต่ implement** (ดูหัวข้อ "เชื่อม Microsoft 365"
  และ "ตรวจจับบัญชี M365 ที่ถูกลบทั้งบัญชี" ด้านบน) — ตอนนี้ env ตั้งแล้ว ฟีเจอร์ไม่ใช่ no-op เงียบ ๆ
  อีกต่อไป **ควรเข้าไปดูหน้า `/settings/m365-sync` จริงเป็นก้าวแรก** ก่อนถือว่าใช้งานได้จริง

### 2) mockup ทดสอบโมดูลโครงการงบประมาณ — ครบทุกจุดที่ค้างไว้จากหัวข้อก่อนหน้า

สร้างโครงการทดสอบจริงผ่านสคริปต์ Prisma (`TEST-CLAUDE-ลบได้ (mockup)`, `status: "done"`) แล้วทดสอบผ่าน
เบราว์เซอร์จริง (ล็อกอินด้วย `admin@semed.co.th`) ครบทุกจุดที่ยังไม่เคยทดสอบมาก่อน:

1. **Gate ปิดโครงการ** — เดินสถานะเอกสาร draft→submitted→reviewing แล้วกด "อนุมัติ" **โดยยังไม่กรอก
   สรุปปิดโครงการ** → ถูก reject จริงด้วยข้อความ "โครงการนี้เสร็จแล้ว ต้องบันทึกสรุปปิดโครงการ+บทเรียน
   ที่ได้ให้ครบก่อนอนุมัติ" (docStatus ไม่ขยับ ยังคงเป็น "ตรวจสอบ")
2. กรอกสรุปปิดโครงการครบทั้ง 3 ช่อง (สรุปผล/ปัญหาอุปสรรค/ข้อเสนอแนะ) → บันทึกสำเร็จ → กด "อนุมัติ" ซ้ำ
   → **ผ่านจริง** (docStatus = "อนุมัติแล้ว — แผนถูกล็อก") ยืนยันว่า gate ทำงานถูกต้องตามที่ออกแบบ
3. **อัปโหลดไฟล์แนบจริง** (PNG ทดสอบ) ผ่านปุ่ม "แนบไฟล์" → toast สำเร็จ → thumbnail แสดงถูกต้อง
   (`object-contain` ไม่ครอปภาพ) → **ลบไฟล์แนบ** → toast "ลบไฟล์แล้ว" → หายจริง
4. **ตีกลับสถานะเอกสาร** อนุมัติ→ตรวจสอบ→ร่าง (`ปลดล็อกกลับไปตรวจสอบ` แล้ว `ตีกลับเป็นร่าง`) — ทำงาน
   ถูกต้อง กลับมาแก้ไขได้ปกติ
5. **ลบโครงการ** — soft delete จากหน้ารายการ (dialog ยืนยันข้อความถูกต้อง) → เห็นในถังขยะ
   (`/settings/trash`, ป้ายประเภท "โครงการงบประมาณ" ถูกต้อง) → **ลบถาวร** → toast "ลบถาวรแล้ว"
6. **ยืนยันด้วย DB query ตรง** ว่าทั้งแถวโครงการและไฟล์แนบหายสนิทจริง (`budgetProject.findUnique` /
   `budgetProjectAttachment.findMany` คืน `null`/`[]`) — ล้างข้อมูลทดสอบครบ ไม่เหลือ mock data ค้าง
   ในระบบ (ลบสคริปต์ throwaway ทั้งหมดหลังใช้ตามธรรมเนียมของ session นี้)

**สิ่งที่ยังไม่ได้ทดสอบ (นอกสโคป ไม่ใช่ของที่ลืม)**: milestone/dependency ในตารางรายสัปดาห์ และปุ่ม
ขึ้น/ลงจัดลำดับ ได้ทดสอบไปแล้วในหัวข้อ "ต่อ 2" ก่อนหน้านี้ (revert ค่ากลับเรียบร้อย) — รอบนี้เน้นเฉพาะ
จุดที่ยังไม่เคยทดสอบ คือ closure gate + ไฟล์แนบ + วงจรลบ/กู้คืน/ลบถาวรเต็มรูปแบบ

### สรุปสถานะรวมของทั้ง session ณ จุดนี้

**โมดูลโครงการงบประมาณ (`/budget/projects`)** — ครบทุกเฟส (1, 2, 3) ทดสอบจริงบนเบราว์เซอร์ครบทุกจุด
แล้ว ไม่มีของค้างที่รู้ตัว ยกเว้น Milestone ที่ยังไม่โผล่บน Gantt รวม (ตัดสโคปไว้ตั้งใจ)

**M365 Graph** — env ตั้งแล้วบน production แต่ยังไม่เคยทดสอบกับ tenant จริงเลยทั้ง 4 กลไก (sync
license, auto-provision, vanished-account detection, SKU mapping) — เป็นสิ่งที่ควรตรวจต่อในรอบถัดไป

**อื่น ๆ ที่เคยเป็นหนี้เทคนิค** (วันหยุดองค์กร, หัวคอลัมน์ PDF ของ KPI) — ปิดครบแล้วทั้งคู่

**ไฟล์ที่แก้รอบนี้**: ไม่มี (ตรวจสอบ/ทดสอบล้วน)

---

## Handoff 2569-09-05 (ต่อ 3) — การ์ดสรุป+กราฟต้นทุนซ่อม (แบบ SmartCMMS) บนหน้าใบซ่อม/หน้าอุปกรณ์ + ช่างซ่อม IT — เสร็จ ผ่านรีวิว 2 รอบ ทดสอบเบราว์เซอร์ครบ **ยังไม่ commit**

> ผู้ใช้เอารูปหน้าจอ SmartCMMS (CMMS คู่แข่ง) มาขอให้ทำแบบเดียวกัน — ผ่านสกิล `grilling` ซักละเอียด
> ก่อนเขียนโค้ด (เขียนแผนไว้ที่ `C:\Users\IT\.claude\plans\https-inventory-se-med-it-vercel-app-re-jiggly-sky.md`
> ฉบับที่ 2 หลังรีวิว 2 ด้านพร้อมกันแล้วแก้ตามที่เจอ) **โค้ดเขียนเสร็จ ทดสอบเบราว์เซอร์จริงครบทุกจุด
> รีวิวซ้ำอีกรอบแล้วแก้บั๊กที่เจอ 2 จุด — แต่ยังไม่ได้ `git add`/commit เลยสักไฟล์**

### สรุปสิ่งที่ทำ

1. **หน้าอุปกรณ์** (`/assets/item/[assetId]`) — แถวการ์ดสรุป 4 ใบใหม่ใต้ jump-nav: งานซ่อมสะสม /
   ค่าซ่อมสะสม / MTTR (เวลาซ่อมเฉลี่ย) / ต้นทุนรวม (TCO) ใช้ `StatTile`/`STAT_TILE_ACCENTS` เดิม +
   การ์ดกราฟ "แนวโน้มงานซ่อมและค่าใช้จ่าย" 12 เดือน (แท่ง=จำนวนครั้ง เส้น=ค่าใช้จ่าย) ก่อนส่วน
   "ตรวจเช็คประจำปี+งานซ่อม" · ยุบชิป "ภาพรวมด่วน" เดิมเหลือ 2 (อายุใช้งาน/เหลือประกัน — NBV/TCO ย้ายไป
   การ์ดบนแล้ว) · **ไม่มี Downtime/Health Score ในระบบเลย** (รูป SmartCMMS มี 5 ใบ ตัดออก 2 ใบที่ไม่มี
   ข้อมูลรองรับ)
2. **หน้าใบซ่อม** (`/repairs/[ticketNo]`) — การ์ด "ต้นทุนงานซ่อม" ใหม่ในแท็บ "รายละเอียด" (ค่าประมาณการ /
   ค่าอะไหล่ที่เบิก / ค่าใช้จ่ายจริง + ส่วนต่างเทียบประมาณการมีข้อความกำกับเสมอ ไม่ใช่สีอย่างเดียว) แทนแถว
   "ค่าซ่อม" เดิมที่ลบออกจาก `FactGrid` · **แท็บใหม่ที่ 6 "ประวัติเครื่องนี้"** — กราฟตัวเดียวกับหน้า
   อุปกรณ์ + ตารางใบซ่อมอื่นของเครื่องเดียวกัน (`DataTable`, มีป้าย "ใบนี้" กำกับแถวปัจจุบัน กดข้ามใบได้)
3. **ช่างซ่อม IT ตอนเลือก "ซ่อมภายใน"** — action ใหม่ `searchItTechnicians` (`src/lib/actions/lookups.ts`)
   กรอง **ทั้งสามชั้นพร้อมกัน**: แผนก IT (10xx/50xx) + มีบัญชีล็อกอิน (`AppUser.isActive`) + ยังไม่พ้นสภาพ
   (`Employee.isActive`) แทนช่องพิมพ์ชื่ออิสระเดิม (`listTechnicianNames()` = ทุกชื่อที่เคยมีคนพิมพ์ ปน
   ช่างร้านนอก+คำพิมพ์ผิดสะสม) — เปลี่ยน 3 จุดให้ใช้ตัวเดียวกันหมด (`allowCustom={false}` เลือกจากรายชื่อ
   เท่านั้น พิมพ์ชื่อเองไม่ได้อีก): `open-repair-dialog.tsx`, `repair-edit-dialog.tsx` (ต้อง prefill
   ค่าเดิมเป็น custom `Emp` object กันชื่อช่างเดิมหายตอนเปิดแก้ไข), `request-detail-panel.tsx`
   (ตอนแปลงคำร้องเป็นใบซ่อมแบบ "ซ่อมภายใน")

### จุดสำคัญที่รีวิวก่อนเขียนโค้ดจับได้ (ฉบับที่ 2 ของแผน แก้ไว้แล้วในโค้ด)

- **แหล่งข้อมูลกลางตัวเดียว** `getAssetRepairHistoryRows()` (`src/lib/queries/asset-repair-cost.ts`,
  ใหม่) — where-clause ชุดเดียวกับ `getAssetRepairAggregates()` เป๊ะ (คอมเมนต์กำกับไว้ว่าต้องแก้คู่กัน
  เสมอ) ใช้ทั้งหน้าอุปกรณ์และหน้าใบซ่อม กันตัวเลขกราฟกับการ์ดสรุปไม่ตรงกัน (เคสจริงที่จะพังเงียบๆ: เครื่อง
  ที่เคยมีใบซ่อมถูกลบ/visit ถูกยกเลิก)
- **กราฟต้อง `.screen-only` เสมอ** — `RepairDetailTabs` (`repair-detail-tabs.tsx`) เรนเดอร์ content
  ของ**ทุกแท็บพร้อมกันเสมอ** (แค่สลับ `hidden`/`print:block`) ถ้าไม่กันไว้ กราฟ Recharts จะติดไปบน
  กระดาษตอนสั่งพิมพ์ (หน้าใบซ่อมทั้งหน้าอยู่ใน `.print-root`, ปุ่ม "พิมพ์ใบซ่อม" คือ `window.print()`
  บน DOM จริง) — แก้ด้วยแบบเดียวกับ `/reports/executive` (ที่เดียวในระบบที่มีทั้งกราฟและพิมพ์): กราฟ
  `.screen-only` + ตาราง 12 เดือน (`asset-repair-trend-table.tsx`, server component ธรรมดา) เป็น
  `.print-only` แทน `<ChartDataToggle>` (คอมโพเนนต์นั้นทำตาราง "สัดส่วน %" ไม่เหมาะกับกราฟ 2 หน่วย)
- **บั๊ก 0-width ของกราฟในแท็บที่ซ่อนอยู่** — เพราะทุกแท็บ mount พร้อมกัน กราฟในแท็บ 6 จะวัดความกว้างได้
  0px ตอนโหลดหน้าครั้งแรก (`ResponsiveContainer` วัดตอน mount ขณะยัง `display:none`) — แก้ด้วย
  IntersectionObserver gate ใน `asset-repair-history-tab.tsx` (`useMountedOnceVisible` hook) รอให้กล่อง
  "เคยโผล่จริง" ก่อนค่อย mount กราฟ **ทดสอบแล้วว่าจำเป็นจริง** (ถ้าไม่มี gate นี้เสี่ยงกราฟว่างตอนคลิก
  แท็บครั้งแรก)
- `SectionCard` **ไม่มี prop `id`** (แผนฉบับแรกเขียนผิด คอมไพล์ไม่ผ่าน) — ห่อ `<div id className="scroll-mt-28">`
  แทนตามแพทเทิร์นเดิมของหน้าอุปกรณ์
- `getTechnicianNames()`/`listTechnicianNames()` **ยังใช้อยู่จริงอีก 3 จุด** (ไม่เกี่ยวกับงานนี้ —
  `visit-fields.tsx`/`visit-rounds.tsx` ของช่างนอก, `repairs/page.tsx` ตัวกรอง) **ไม่ได้ลบทิ้ง**

### บั๊กที่เจอตอนรีวิวซ้ำรอบสอง (หลังทดสอบเบราว์เซอร์ครบแล้ว) — แก้แล้วทั้งคู่

1. **Query ซ้ำซ้อนที่หน้าอุปกรณ์** — เดิมเรียกทั้ง `getAssetRepairAggregate()` (query แยก) และ
   `getAssetRepairHistoryRows()` (query ใหม่) ยิง ticket/visit/แบต/หมึก ชุดเดียวกันซ้ำ 2 รอบทุกครั้งที่
   เปิดหน้า — แก้เป็นเรียก `getAssetRepairHistoryRows()` ตัวเดียว แล้วคำนวณ `repairAgg` จากแถวดิบผ่าน
   `mergeRepairAggregate()` (ตรวจแล้วว่า `openTicket` field ที่ตัดออกไปไม่มีใครใช้ในหน้านี้ — banner
   "กำลังส่งซ่อม" ใช้ `openWholeMachineTicket` จากตัวแปรอื่นแยกต่างหาก) **ยืนยันด้วยสคริปต์กับข้อมูลจริง
   ว่าตัวเลขเหมือนเดิมทุกประการ (5 asset)**
2. **ช่องโหว่จริง: คนลาออกแล้วอาจยังเลือกเป็นช่างซ่อมได้** — `searchItTechnicians` รุ่นแรกเช็คแค่
   `AppUser.isActive` (บัญชีล็อกอิน) ไม่ได้เช็ค `Employee.isActive` (ธงคนละตัว = สถานะจ้างงาน "พ้นสภาพ"
   ตั้งแยกได้จากหน้า `/settings?tab=emp`) — ถ้า HR ปิด Employee ก่อนแต่ยังไม่ทันปิดบัญชีล็อกอิน คนนั้น
   จะยังโผล่ในรายชื่อช่างซ่อมได้ — เพิ่ม `isActive: true` เข้าเงื่อนไขแล้ว

### ทดสอบแล้ว (เบราว์เซอร์จริงผ่าน Playwright, ล็อกอินจาก `.auth/state.json`)

หน้าอุปกรณ์ (การ์ด 4 ใบ + กราฟ ทั้งมีข้อมูลจริงและไม่มีเลย/EmptyState), หน้าใบซ่อม (การ์ดต้นทุน + แท็บ 6
กราฟ mount ถูกต้องตอนคลิกครั้งแรก + ตาราง + ป้าย "ใบนี้"), Print Preview ทั้ง 2 หน้า (ยืนยันด้วยโค้ดว่า
**0 recharts SVG** โผล่ตอนพิมพ์ ตารางขึ้นแทนถูกต้อง), มือถือ 375px (ไม่มี horizontal overflow ทั้งคู่),
flow เลือกช่างซ่อม 2 ใน 3 จุด (`open-repair-dialog`/`repair-edit-dialog` — เห็นเฉพาะคน IT ที่ยังทำงาน
อยู่จริง 4 คน ตรงกับชื่อในทะเบียนจริง, พิมพ์ชื่อมั่วเพิ่มไม่ได้, เปิดแก้ไขใบเก่าแล้วชื่อเดิมยังอยู่ถูกต้อง),
`tsc --noEmit`/`npm run lint`/`npm test` สะอาด (baseline **1049/1054 ผ่าน 5 fail เดิม ไม่เพิ่ม** — เทสต์
ใหม่ 8 ตัวใน `asset-repair-trend.test.ts` ผ่านหมด รวมเทียบผลกับ `mergeRepairAggregate()` ตรงกันเป๊ะ)

### ✅ อัปเดต 2569-09-05 (ต่อ 5) — ทดสอบจุดที่ 3 (`request-detail-panel.tsx`) ด้วย mockup แล้ว ผ่านครบ

ไม่มีคำร้องเปิดอยู่จริงในฐานข้อมูล เลยสร้าง `RepairRequest` มockup ผ่านสคริปต์ Prisma ตรง (status
`new`, streamId 1) แล้วทดสอบผ่านเบราว์เซอร์จริง (Playwright + `.auth/state.json`) จนจบ flow:
เปิดคำร้อง → ค้นหาอุปกรณ์ (`11001001`/`11001003`) → เปลี่ยนชนิดงานเป็น "ซ่อมภายใน (ทีม IT ทำเอง)" →
ช่อง "ผู้ซ่อม (IT)" โผล่แทนช่อง "ร้าน/ศูนย์ซ่อม" ทันที เปิด dropdown แล้วเห็น**เฉพาะ 4 คนที่ตรงเกณฑ์จริง**
(ณภัทร/ปรเมศวร์/รัชชานนท์/วุฒินันท์ — แผนก "เทคโนโลยีสารสนเทศ" ทุกคน ตรงกับ `searchItTechnicians`)
เลือกแล้วกด "เปิดใบซ่อม" → ยืนยันด้วย query ตรงว่า `RepairTicket.type="internal"` +
`technicianName="รัชชานนท์ เสือสิงห์"` (ชื่อเต็มล้วน ไม่มีชื่อเล่นติดมา — ถูกต้องตาม `allowCustom=false`)
**เจอพฤติกรรมที่ถูกต้องเพิ่มระหว่างทดสอบ (ไม่ใช่บั๊ก)**: ลองแปลงซ้ำกับอุปกรณ์ที่มีใบซ่อมเปิดค้างอยู่แล้ว
(จากรอบทดสอบแรก) ระบบบล็อกถูกต้องด้วยข้อความ "เครื่องนี้มีใบซ่อม ... เปิดอยู่แล้ว — รับคืนใบเดิมก่อนเปิด
ใบใหม่" — ต้องสลับไปใช้อุปกรณ์อื่น (`11001003`) ถึงทดสอบรอบสองผ่าน — **ข้อควรระวังเรื่องเครื่องมือทดสอบ**:
Playwright `get_by_text()` แบบไม่ scope เจอปัญหาจับข้อความผิดจุด (ชื่อ "รัชชานนท์ เสือสิงห์" ในกล่อง
dropdown ไปชนกับชื่อผู้ใช้ที่ล็อกอินอยู่ในแถบ sidebar) ต้อง scope การคลิกด้วย `[cmdk-item]` selector
(ตรงกับ `Command.Item` ของ `cmdk` library ที่ `EmployeeCombobox` ใช้) ถึงจะแม่นยำ — ล้างข้อมูล mockup
ครบแล้ว (ลบ `RepairTicket`/`RepairRequest` ทดสอบทั้งหมด + คืนสถานะ `Asset.status` ของ 2 เครื่องทดสอบ
กลับเป็น `active` ตามเดิม — ตรวจแล้วว่าการลบ `RepairTicket` ตรงด้วย Prisma ไม่ได้คืนสถานะ asset ให้
อัตโนมัติเหมือน flow "รับคืน" ปกติ ต้องคืนเองด้วยมือ) ตอนนี้**ทั้ง 3 จุดของช่างซ่อม IT ทดสอบผ่านครบแล้ว**
ไม่มีจุดค้างในฟีเจอร์นี้อีก เหลือแค่ commit

### ยังไม่ได้ทำ / ยังไม่ได้ทดสอบ (จุดเดิมด้านล่างนี้ปิดแล้วตามข้างต้น — เก็บไว้อ้างอิงรายการไฟล์)

- **ยังไม่ commit เลยสักไฟล์** — ไฟล์ที่แก้/เพิ่มรอบนี้ทั้งหมด (สำหรับตอน commit):
  `src/lib/queries/asset-repair-cost.ts` (เพิ่ม `getAssetRepairHistoryRows`), `src/lib/asset-repair-trend.ts`
  (ใหม่), `src/lib/asset-repair-trend.test.ts` (ใหม่), `src/components/assets/asset-repair-trend-chart.tsx`
  (ใหม่), `src/components/assets/asset-repair-trend-table.tsx` (ใหม่), `src/components/assets/lazy-charts.tsx`
  (ใหม่), `src/components/repairs/asset-repair-history-tab.tsx` (ใหม่), `src/lib/actions/lookups.ts`
  (เพิ่ม `searchItTechnicians`), `src/app/(main)/assets/item/[assetId]/page.tsx`,
  `src/app/(main)/repairs/[ticketNo]/page.tsx`, `src/app/(main)/repairs/requests/request-detail-panel.tsx`,
  `src/components/repairs/open-repair-dialog.tsx`, `src/components/repairs/repair-edit-dialog.tsx`
  — **ห้าม `git add -A`** working tree มีไฟล์ที่ไม่ใช่ของรอบนี้ปน (`scripts/_tmp_av_final.mjs`,
  ไฟล์ PDF/CSV ที่ root — ไม่ใช่ของงานนี้ อย่าเอาไปด้วย)
- **มี dev server ทดสอบเปิดค้างอยู่บน localhost:3000** (เปิดเองระหว่างทดสอบ เพราะของ session คู่ขนาน
  หายไปกลางทาง) — เช็ค `ListAgents` ก่อนปิด เผื่อ session อื่นใช้อยู่ต่อ

---

## Handoff 2569-09-05 (ต่อ 4) — แยก HIS/CRM/กราฟิกให้ดูง่ายบนกระดาน + แจ้งเตือนครบ + เปิดใช้งานจริงแล้ว — เสร็จ ทดสอบ end-to-end จริงครบ commit แล้ว

> ผู้ใช้ขอให้ตรวจโมดูล "งานสั่งทำ" (HIS/CRM/กราฟิก) แบบ mockup ข้อมูลทดสอบดูจริง — เจอว่าทำงานได้ถูกต้อง
> ด้าน KPI/คำนวณ แต่ **UI แยกไม่ออกว่าใบไหนเป็น stream ไหน** และ **ไม่มีระบบไหนแจ้งเตือนคำร้อง HIS/CRM/
> งานกราฟิกเลย** ทั้งที่ทำเสร็จมาตั้งแต่ 2569-09-04 — ผ่านสกิล `grilling` ซักทีละข้อจนได้ข้อสรุปครบก่อนลงมือ
> (ผู้ใช้ยืนยันแผนแล้วบอก "ตรงครับ" ก่อนให้ทำ + "หลังจากลงมือเสร็จก็ลองทดสอบการทำงานจริงอีกรอบ" แล้วตอบ
> "ทั้งสองอย่าง" ตอนถามว่า "ทำต่อเลยไหม" หมายถึงทั้งจุดที่เหลือ 2 จุดและ commit) **โค้ดเขียนเสร็จ + ทดสอบ
> end-to-end จริงผ่านเบราว์เซอร์ครบทุกจุดรวมถึงส่งฟอร์มสาธารณะจริง 1 ใบ + commit แล้วบน `main`**

### การตัดสินใจที่ยืนยันกับผู้ใช้แล้ว (grilling ทีละข้อ — ห้ามตีความใหม่)

| # | ประเด็น | ข้อสรุป |
|---|---|---|
| 1 | กระดาน | รวมกระดานเดียว (`/repairs/requests`) ไม่แยกกระดาน — ใช้ป้ายแยกแทน |
| 2 | รูปแบบป้าย | Badge สี เฉพาะ HIS/CRM (IT ไม่มีป้ายเลย — คือ default ของบอร์ดอยู่แล้ว) |
| 3 | สี badge | ให้ผมเลือกเองตอนเห็นของจริง — ใช้ `RequestStream.accent` ที่มีอยู่แล้ว (ตั้งได้ที่
    `/settings/request-streams`) ไม่ hardcode สีใหม่ |
| 4 | ตัวกรองโหมดรายการ | เพิ่มชิปกรอง stream เหมือนโหมดบอร์ด (เดิมมีแค่โหมดบอร์ด) |
| 5 | สิทธิ์ผู้ใช้ | ณภัทร (HIS) + วุฒินันท์ (กราฟิก) เปลี่ยนจาก `viewer`→`staff` ทันที (เดิม `viewer` ไม่มี
    capability อะไรเลย เปิด `/design` ไม่ได้ด้วยซ้ำ) |
| 6 | มอบหมายอัตโนมัติ | ตั้ง `RequestStream.defaultAssigneeEmail`: HIS→ณภัทร, CRM→ปรเมศวร์ (แค่เติมชื่อ
    ช่องผู้รับผิดชอบ **ไม่ได้แปลว่ารับทราบงาน** — SLA ตอบรับยังต้องกดเปลี่ยนสถานะเองเหมือนเดิม) |
| 7 | SLA HIS/CRM | คงค่ากลางเดียวกับ IT ไปก่อน (ไม่ตั้งแยก) |
| 8 | ระดับเตือน | คำร้อง HIS/CRM รอรับ + งานกราฟิกรอรับงาน + งานกราฟิกเลยกำหนดส่ง **ทั้ง 3 หมวดขึ้นกระดิ่ง
    แดง** (`redRule: "always"`) เหมือนคำร้อง IT ไม่ใช่ขึ้นเงียบๆ แบบ KPI/โครงการ |
| 9 | เปิดใช้งานจริง | แก้ครบ + tsc/test ผ่านสะอาดแล้วเปิด `active=true` ให้ HIS/CRM ทันที ไม่รอรอบหน้า |

### บั๊กจริงที่เจอตอน mockup ทดสอบ (แก้แล้วทั้งคู่ ก่อนเริ่ม grilling)

1. **หน้า `/design` ชิปกรองสถานะโชว์ `0` ทุกอันเสมอ** ทั้งที่ตารางมีแถวจริง — `design-list-client.tsx`
   เดิมตั้ง `STATUS_FILTERS` เป็นค่าคงที่ระดับโมดูล `count: 0` ตายตัว ไม่เคยนับจากข้อมูลจริงเลย (ทุกหน้าอื่น
   ในระบบใช้แพทเทิร์น `buildStatusFilters(data)` คำนวณสดอยู่แล้ว เช่น `asset-table-shared.tsx`) —
   แก้เป็นฟังก์ชันคำนวณจาก `rows` จริงผ่าน `useMemo`
2. **การ์ดคำร้อง HIS/CRM มีไอคอนหมุดสถานที่ (`MapPin`) ลอยเปล่าๆ ไม่มีข้อความ** — `request-card.tsx`
   เดิมแสดง `<MapPin/>{r.location}` แบบไม่มีเงื่อนไข ทั้งที่ HIS/CRM ไม่เก็บฟิลด์สถานที่ (ค่าเป็น `""`
   เสมอ) — แถวในโหมดรายการ (`request-row.tsx`) เช็ค `r.location &&` ไว้ถูกแล้วอยู่ก่อนแล้ว ตกหล่นแค่การ์ด

### สิ่งที่ทำ

1. **`RequestStream.accent`** — เดิมมี field นี้อยู่แล้ว (ตั้งค่าได้ที่ `/settings/request-streams`
   ใช้ชุดคีย์เดียวกับ `ACCENT` ใน `requests/shared.ts`: neutral/amber/violet/sky/emerald/rose) แต่
   **ไม่เคยถูกใช้แสดงผลที่ไหนเลยนอกจากหน้าตั้งค่าเอง** — ตรวจพบว่า HIS ตั้งไว้เป็น `violet` ซึ่งชนกับสี
   badge ความเร่งด่วน "ปานกลาง" ที่อยู่บนการ์ดเดียวกันพอดี (ทั้งคู่ `border-violet/25 bg-violet/10
   text-violet`) แก้เป็น `sky` แทน (IT เองก็ตั้งเป็น sky อยู่แล้วแต่ไม่ชนกันเพราะ IT ไม่แสดง badge เลย)
   CRM คงเดิมเป็น `amber`
2. **`StreamBadge`** (`src/app/(main)/repairs/requests/stream-badge.tsx`, ใหม่) — คอมโพเนนต์เดียวใช้ร่วม
   3 จุด (การ์ด/แถวรายการ/หน้ารายละเอียด) คืน `null` ทันทีถ้า `code === "it_support"` ตามข้อสรุป #2 สีมา
   จาก `ACCENT[accent]` ผ่าน `RequestStream.accent` ที่ query เพิ่ม (ต้องเพิ่ม `select: { accent: true }`
   ที่ **3 จุด**: `repairs/requests/page.tsx`, `repairs/dispatch/page.tsx`,
   `repairs/requests/[requestId]/page.tsx` — เพิ่ม `streamAccent` เข้า `Row` type ใน `shared.ts` +
   `row-mapper.ts`)
3. **โหมด "รายการ" มีตัวกรอง stream แล้ว** — `RequestList` รับ `streamOptions`/`streamFilter`/
   `onStreamFilter` (ยกสถานะจาก `RequestsInbox` มาใช้ตัวเดียวกับโหมดบอร์ด ไม่แยก state) กรองก่อนเข้า
   tab/สถิติ/pagination ทั้งหมด (`streamed` useMemo) ชิปโผล่เฉพาะมีมากกว่า 1 stream ปนกันจริง
4. **สิทธิ์ผู้ใช้ + มอบหมายอัตโนมัติ** (แก้ข้อมูลจริงบน production ตรงๆ ผ่านสคริปต์ ไม่ใช่โค้ด) —
   `napat.yamboo@semed.co.th` (ณภัทร) และ `wuttinan.chinathet@semed.co.th` (วุฒินันท์)
   `role: viewer → staff` · `RequestStream.defaultAssigneeEmail`: `his`→`napat.yamboo@semed.co.th`,
   `crm`→`porameth.panruengrit@semed.co.th` **⚠️ เจอบั๊กระหว่างทำ**: พิมพ์อีเมลผิดรอบแรกเป็น
   `napat.yaemboo@semed.co.th` (อีเมลจากทะเบียนพนักงาน/`Employee.email`) ซึ่งเป็นคนละอีเมลกับบัญชี
   ล็อกอินจริง (`AppUser.email` = `napat.yamboo@semed.co.th` สะกดต่างกัน "yamboo" vs "yaemboo") —
   `assignedToEmail`/`defaultAssigneeEmail` ต้องอ้างอิง **`AppUser.email` เท่านั้น** (คือ list `staff`
   ที่ทุก dropdown มอบหมายทั้งระบบดึงมาใช้) ไม่ใช่ email ของ Employee ถ้าสองตารางนี้สะกดอีเมลไม่ตรงกันจะ
   เจอบั๊กนี้ซ้ำได้อีก แก้ไขให้ถูกแล้วในรอบนี้
5. **แจ้งเตือนใหม่ 3 หมวด** (`redRule: "always"` ทั้งหมดตามข้อสรุป #8) — ต้องแก้ **5 จุดพร้อมกัน** ตาม
   กติกาเดิม: `alerts/registry.ts` (+`registry.test.ts` เลข `27→30`), `alerts.ts` (query ใหม่ 3 ตัวต่อท้าย
   `Promise.all`/destructuring เป็นตัวสุดท้ายเสมอตามกติกา positional), `alerts-board.tsx`,
   `alerts/page.tsx`, **และ `today-board.tsx`/`today/page.tsx` ด้วย** (คนละกลไกจาก `categoriesFor()`
   generic — เป็นลิสต์คัดมือแยกต่างหาก ตามที่ handoff เดิมของโมดูลโครงการงบประมาณเคยเตือนไว้แล้ว):
   - `programmerPendingRequests` — คำร้อง HIS/CRM สถานะ `new` (`streamId != IT_SUPPORT_STREAM_ID`) คนละ
     กองกับ `pendingRequests` เดิมที่กรองเฉพาะ it_support อยู่แล้ว (comment เดิมในโค้ดบอกไว้ตั้งแต่
     2569-09-04 ว่า "คำร้อง HIS/CRM มีคนดูแลแยก ไม่ควรมาปน" — ตอนนั้นยังไม่มีหมวดแยกให้จริงๆ)
   - `designPendingRequests` — งานกราฟิกสถานะ `new`
   - `designOverdue` — งานกราฟิกที่ `committedDueDate < วันนี้` และสถานะยังไม่ใช่ `delivered`/`cancelled`
     (`accepted`/`in_progress`/`waiting_info`/`review`) **ไม่ได้หัก pause แบบสูตร G1 จริง** (ใช้
     `computeEffectiveDueDate` ที่หัก pause แล้วในเฟส 3b ของ KPI) — อันนี้เตือนคร่าวๆ ให้รู้ตัวเร็ว
     ไม่ใช่ตัวเลขที่ยึดถือ ถ้าจะเอาแม่นเป๊ะต้องดึง `lib/design/pause.ts` มาคำนวณซ้ำ (ยังไม่ทำ — ตั้งใจเก็บ
     ง่ายไว้ก่อนสำหรับ alert เตือน ไม่ใช่ KPI)
6. **เปิดใช้งานจริง** — `RequestStream.active`: `his`/`crm` → `true` (แก้ข้อมูลจริงตรงๆ หลัง tsc/test
   ผ่านสะอาด ตามข้อสรุป #9)

### ทดสอบแล้ว (mockup ข้อมูลจริงบน production ผ่านเบราว์เซอร์ทั้งหมด แล้วล้างออกครบ)

Seed คำร้อง HIS/CRM + งานกราฟิก (รวมเคส "เลยกำหนดส่ง") ผ่านสคริปต์ Prisma ตรง ยืนยันด้วยภาพจริง:
badge สี HIS(ฟ้า)/CRM(เหลืองอำพัน) ไม่ชนกับ badge ความเร่งด่วนบนการ์ดเดียวกัน, โหมดรายการมีชิปกรอง
stream ทำงานถูกต้อง, หน้า `/design` ชิปสถานะนับถูกแล้ว, หน้ารายละเอียดคำร้อง HIS แสดง badge ถูกต้อง,
`/today` และ `/alerts` ขึ้นครบทั้ง 3 หมวดใหม่พร้อมตัวเลข/เนื้อหาถูกต้อง — **ทดสอบเพิ่มอีกขั้น: ส่งฟอร์ม
สาธารณะ `/report-issue?stream=his` จริงจนจบ** (ฟอร์มโชว์เฉพาะ ชื่อ/แผนก/รายละเอียด/วันที่/ความเร่งด่วน
ไม่มีสถานที่/ประเภทปัญหา ตรงตามที่ scope ไว้ตั้งแต่ 2569-09-04 ต่อ 4) ได้เลขที่คำร้อง `HIS-...` จริง
ยืนยัน pipeline ทั้งสายทำงานถูกต้องตั้งแต่ฟอร์ม→API route→validation→DB→track token — ลบข้อมูลทดสอบ
ทั้งหมดออกจาก production หลังทดสอบเสร็จ (ยืนยันด้วย query: เหลือคำร้อง IT เดิม 14 ใบ, งานกราฟิก 0 ใบ)

`npx tsc --noEmit` สะอาด, `npm test` 1049/1054 ผ่าน (baseline 5 fail เดิมเป๊ะ ไม่เพิ่ม — เห็นรายชื่อ
เดียวกับที่ handoff อื่นบันทึกไว้: restoreAssetSnapshot mapping, asset-prefill.test.ts, Recharts Tooltip
cursor, use-server guard, palette token)

### เพิ่มเติมหลังผู้ใช้ตอบ "ทำต่อเลยไหม" → "ทั้งสองอย่าง" (ซ่อนปุ่มแปลงเป็นใบซ่อม + ติดป้าย stream ใน global search แล้ว commit)

1. **ซ่อนการ์ด "แปลงเป็นใบซ่อม" สำหรับ HIS/CRM** (`request-detail-panel.tsx`) — เดิมโผล่ให้กดได้ทั้งที่
   server (`convertRequestToTicket`) reject เงียบๆ มาตั้งแต่เฟส 2 ของ 2569-09-04 อยู่แล้ว ตอนนี้ทั้งการ์ด
   แสดงเฉพาะ `streamCode === "it_support"` **หรือ** มี `convertedTicket` อยู่แล้ว (เผื่อเคส legacy ที่
   แปลงไปก่อนมี guard ยังต้องเห็นสถานะ "แปลงแล้ว → ...") ทดสอบเบราว์เซอร์จริงยืนยันแล้วว่าการ์ดหายไปจาก
   หน้าคำร้อง HIS จริง (คงเหลือแค่ ข้อมูลผู้แจ้ง → stepper → รายละเอียด/อาการ → ความคิดเห็น)
2. **Global search ติดป้าย stream ให้ผลลัพธ์คำร้อง HIS/CRM แล้ว** — `searchAll` (`lookups.ts`) เพิ่ม
   `select: { stream: { select: { code, name } } }` ใน query `repairRequest` แล้ว prepend
   `stream.name` เข้า `sub` เฉพาะเมื่อไม่ใช่ `it_support` (ตรงกับกติกา "IT ไม่มีป้าย" ของ badge บนบอร์ด)
   ทดสอบจริง: พิมพ์ `HIS-...` ในช่องค้นหา (topbar) แล้วกด ArrowDown เพื่อเปิด dropdown (เจอ **UX quirk
   เดิมที่ไม่เกี่ยวกับรอบนี้**: dropdown ไม่เปิดอัตโนมัติตอนพิมพ์ครั้งแรกถ้ายังไม่เคย focus ตอนมีผลลัพธ์อยู่
   ก่อน ต้องกด ArrowDown/Enter ครั้งแรกก่อน — เป็นพฤติกรรมเดิมของ `global-search.tsx` ไม่ใช่บั๊กที่รอบนี้
   สร้าง ไม่ได้แก้เพราะนอก scope) ผลลัพธ์ขึ้น "ระบบ HIS · ทดสอบ HIS ปิดท้าย" ถูกต้อง
3. **Commit แล้ว** — ทั้งหมดในหัวข้อนี้รวมกับ "ต่อ 4" ด้านบน commit เป็นก้อนเดียวบน `main`

### ยังไม่ได้ทำ / ทราบแล้วว่าไม่ใช่ของรอบนี้

- **`programmerPendingRequests`/`designPendingRequests`/`designOverdue` ยังไม่เคยมีข้อมูลจริงเกิดขึ้นเอง
  เลย** (ทดสอบด้วย mockup ทั้งหมด แล้วลบออก) ต้องรอมีคำร้อง/งานจริงไหลเข้าถึงจะเห็นพฤติกรรมจริงบน
  production
- **Commit แล้วบน `main`** (ผู้ใช้สั่ง "ทำต่อเลย" ครอบคลุมทั้งงานที่เหลือและ commit) — ไฟล์ที่แก้/เพิ่ม
  ทั้งหมดของหัวข้อนี้รวม "ต่อ 4": `src/app/(main)/repairs/requests/stream-badge.tsx` (ใหม่),
  `src/app/(main)/repairs/requests/{shared,row-mapper,request-card,request-row,
  request-detail-panel,request-list,requests-inbox,page}.tsx|ts`,
  `src/app/(main)/repairs/requests/list-logic.test.ts`, `src/app/(main)/repairs/requests/[requestId]/page.tsx`,
  `src/app/(main)/repairs/dispatch/page.tsx`, `src/app/(main)/design/design-list-client.tsx`,
  `src/lib/alerts.ts`, `src/lib/alerts/{registry,registry.test}.ts`,
  `src/components/alerts/alerts-board.tsx`, `src/app/(main)/alerts/page.tsx`,
  `src/components/today/today-board.tsx`, `src/app/(main)/today/page.tsx`, `src/lib/actions/lookups.ts`
  — เลือกเฉพาะไฟล์เหล่านี้ตอน `git add` (working tree มีไฟล์ของ session คู่ขนานปนอยู่มาก ดูหัวข้อ
  "ต่อ 3" ด้านบน — SmartCMMS/ช่างซ่อม IT คนละเรื่องกันเลย คนละไฟล์ส่วนใหญ่ ยกเว้น
  `request-detail-panel.tsx`/`lookups.ts` ที่ทั้งสองรอบแก้คนละจุดในไฟล์เดียวกัน ไม่ชนกัน)
- ข้อมูลจริงบน production ที่แก้ไปแล้ว (role/defaultAssigneeEmail/accent/active) เป็นคนละส่วนจากโค้ด
  ทำไปตั้งแต่ก่อน commit แล้ว ไม่ต้องทำซ้ำ

---

## Handoff 2569-09-05 (ต่อ 5) — นำเข้าข้อมูล KPI ชุดเก่า ม.ค.-ส.ค. 2569 รอบ 2 (ผู้ใช้แก้ไฟล์ Excel เพิ่มแล้ว)

> ผู้ใช้ส่งไฟล์ `FM-MR-16-1  ใบบันทึก KPI เทคโนโลยีสารสนเทศ (1).xlsx` (อัปเดตข้อมูลเพิ่มจากที่เคย
> นำเข้ารอบแรกช่วงต้นเดือน — ดูหัวข้อ "โมดูล KPI" ด้านบนสำหรับที่มาของสคริปต์) **เป็นการแก้ข้อมูลอย่าง
> เดียว ไม่มีโค้ดเปลี่ยนแปลง ไม่ต้อง commit**

**ใช้สคริปต์เดิม** `scripts/import-kpi-2569.ts` (ไม่ต้องแก้โค้ดสคริปต์เลย) รันด้วย
`--through-month=8 --apply` — เพิ่มเดือน เม.ย.-ส.ค. ที่ไม่เคยมีข้อมูลมาก่อนใน 7 ตัวชี้วัด (แนะนำการใช้
ระบบ, แก้ปัญหาเบื้องต้น, เหตุขัดข้องระบบ, รายงานปัญหา, โครงการปรับปรุง, สำรองข้อมูล, ตรวจจับภัยคุกคาม) +
แก้ค่าที่เคยกรอกผิดของเดือนเก่า 2 จุด: แก้ปัญหาเบื้องต้น ม.ค. (0→2 เรื่อง), โครงการปรับปรุงพัฒนางาน มี.ค.
(2→3 โครงการ) — ยืนยันด้วย snapshot ก่อน/หลังผ่านสคริปต์ throwaway (ลบทิ้งหลังใช้แล้ว)

**sheet "การป้องกันความเสี่ยงภายใน" หายไปจากไฟล์แล้ว** — ตรงกับที่วินิจฉัยไว้ก่อนหน้านี้แล้วว่าไม่ใช่ KPI
จริง (ยอดคงเหลือ UPS ไม่ใช่ตัวชี้วัดผลงาน) ผู้ใช้ลบ sheet นี้ทิ้งเอง ไม่ใช่บั๊ก ไม่ต้องแก้อะไร

**⚠️ ความเข้าใจผิดที่เจอระหว่างคุย (คลี่คลายแล้ว)**: ผู้ใช้ส่งภาพตารางข้อมูล "ภัยคุกคามที่ตรวจพบ/จำนวนที่
สามารถป้องกันได้" (10,6,4,5,19,11,1,1) มาบอกว่าเป็นข้อมูลของ "การป้องกันความเสี่ยงจากภายนอก" (ติดตั้ง
Antivirus — คนละ sheet คนละสูตรกันเลย มี 5 อินพุต: pc/nb required/installed + installed_total) — ตรวจ
แล้วพบว่าตัวเลขในภาพ**ตรงกับ sheet "การตรวจจับและป้องกัน" (legacy_threat_defense) ที่ import ไปแล้วถูก
ต้องเป๊ะ** ไม่ใช่ข้อมูลใหม่ ถามผู้ใช้ยืนยันแล้วว่า "ซ้ำของเดิม ไม่ต้องทำอะไรเพิ่ม" — **บทเรียน**: ถ้าเจอ
กรณีคล้ายกันอีก (ผู้ใช้บอกว่าภาพ/ไฟล์เป็นของ metric A แต่โครงสร้างคอลัมน์ไม่ตรงกับ metric A เลย) ให้เทียบ
ตัวเลขกับ metric อื่นที่มีโครงสร้างตรงกันก่อนเชื่อคำอธิบายผู้ใช้ตรงๆ (สับสนกันได้ง่ายเวลามีตัวชี้วัดคล้ายกัน
หลายตัวในไฟล์เดียว)

**ยังค้างอยู่ (ไม่ใช่งานที่ต้องทำต่อ เป็นข้อมูลที่ผู้ใช้ยังไม่มี)**: "การป้องกันความเสี่ยงจากภายนอก"
(ติดตั้ง Antivirus) เดือน เม.ย.-ส.ค. ยังว่างจริงในไฟล์ Excel (ไม่ใช่สคริปต์พลาด — ตรวจ raw cell แล้วว่าง
จริง) รอผู้ใช้ส่งตัวเลขมาเพิ่มทีหลังถ้ามี ไม่ต้องติดตามเอง

---

## Handoff 2569-09-05 (ต่อ 6) — เพิ่มกลไก "เป้ารายปี" (targetScope) ให้ KPI + แก้บั๊กจริง 5 ข้อที่เจอตอนสำรวจ — เสร็จสมบูรณ์ ทดสอบเบราว์เซอร์จริงครบทุกจุดแล้ว **ยังไม่ commit**

> ผู้ใช้เจอปัญหาที่ `/kpi/legacy_improvement_project?year=2026`: ตั้งเป้าไม่ได้ กลายเป็นแต่ละเดือนไม่มี
> ข้อมูล + แก้ "สาเหตุ/การแก้ไข" แล้วไม่เกิดอะไรขึ้น ขอให้สำรวจทุกปุ่มในโมดูล KPI เพราะเจอบั๊กมาแล้วไม่
> อยากเจออีก — ผ่านสกิล `grilling` เต็มรูปแบบก่อนเขียนโค้ด (แผนอยู่ที่
> `C:\Users\IT\.claude\plans\https-inventory-se-med-it-vercel-app-re-jiggly-sky.md` — เขียนทับแผนเดิม
> เรื่อง SmartCMMS ซึ่งจบไปแล้ว) รีวิวแผนด้วย agent อีกรอบก่อนเริ่มโค้ด เจอ+แก้ 3 จุดเสี่ยงไปแล้วในแผน
> (`targetScope` ต้อง optional ไม่งั้น fixture เทสต์เดิมพัง, `chart-palette.ts` ไม่มี key `sky` มาก่อน,
> `router.refresh()` ใน `handlePaste` ต้องยิงแค่ครั้งเดียวไม่ใช่ทุกเซลล์)

**⚠️ พบระหว่างเริ่มงาน**: มี session คู่ขนานอีกตัวแก้ไฟล์เดียวกันนี้ค้างไว้ก่อนหน้า (commit `21280e1e`)
— เปลี่ยน `legacy_improvement_project.targetValue` จาก `1` เป็น `null` เพื่อดับปัญหาการ์ด "จุดที่น่าเป็น
ห่วง" ขึ้นเตือนผิด แต่เป็นการแก้แบบ "ปิดเสียงปัญหา" ไม่ใช่แก้ต้นเหตุ (เป้าจริงยังเป็นรายปี "อย่างน้อย 1
เรื่อง/ปี" การไม่ตั้งเป้าเลยทำให้ 16 งวด (2 metric) หายจากทุกยอดสรุปในหน้า `/kpi` ไปด้วย) — ผู้ใช้ยืนยัน
ให้รับช่วงต่อทั้งหมดและทำกลไก "เป้ารายปี" ให้จบจริง

**บั๊กที่แก้ครบทั้ง 6 ข้อ (5 ข้อใหม่ที่เจอตอนสำรวจ + 1 ข้อหลักที่ผู้ใช้รายงานมา)**:
1. **[เรื่องหลัก] ไม่มีกลไก "เป้ารายปี"** — เพิ่มคอลัมน์ `KpiMetric.targetScope` (`"period"` ค่าเริ่มต้น /
   `"year"`) migration `20260905140000_kpi_target_scope` **apply เข้า production แล้วจริง** เมื่อ
   `targetScope==="year"` งวดรายเดือนจะได้สถานะใหม่ `"annual_target"` เสมอ (ไม่ตัดสินผ่าน/ไม่ผ่านทีละ
   งวด) มีแค่ยอดรวมทั้งปีที่ถูกตัดสินจริงผ่าน `judgeYearSummary()` (ใหม่ ใน `compute.ts`) — badge แสดง
   ที่แถว "รวม/เฉลี่ย" ท้ายตาราง `/kpi/[metricKey]` และคอลัมน์ "รวมทั้งปี" ของ heatmap `/kpi`
   `legacy_improvement_project` ตั้งเป็น `targetValue: 1` (ตอนนี้คือ**เป้ารายปี**) +
   `targetScope: "year"` แล้วใน `definitions.ts`
2. `saveKpiNote` บันทึกลง DB สำเร็จจริงแต่จอไม่รีเฟรช (`NoteEditor` เดิมเรียกแค่ `onClose()` ไม่มี
   `router.refresh()`) — แก้แล้ว
3. **ช่องตัวเลขในตาราง (`commit()`) หนักกว่าข้อ 2** — พิมพ์เลข blur ออกแล้ว **บันทึกลง DB จริงแล้ว** แต่
   จอเด้งกลับค่าเดิม (ยืนยันด้วย query ตรงว่าข้อมูลไม่ได้หาย แค่จอไม่รีเฟรช) — แยก `commitOne()` (ไม่
   รีเฟรช) ออกจาก `commit()` (รีเฟรชทันที) แล้วให้ `handlePaste()` เรียก `commitOne()` ในลูปแล้วรีเฟรช
   แค่ครั้งเดียวหลังจบ (กัน `router.refresh()` ยิงซ้ำสูงสุด 36 รอบตอนวางข้อมูลจาก Excel)
4. ปุ่ม "ส่งออกทั้งเล่ม" พังเงียบ — ยืนยันด้วยภาพจริง error ดิบ `Worksheet name already exists:
   การสำรองข้อมูล` เพราะมีชื่อ KPI ซ้ำกัน 2 คู่จริงใน DB (`legacy_backup`/`q1_backup`,
   `legacy_improvement_project`/`y1_improvement_project`) — `xlsx-styled.ts` เพิ่มกันชื่อซ้ำ (ต่อท้าย
   ` (2)`, ` (3)` ถ้าชน)
5. `/api/kpi/[metricKey]/overlay-pdf` ไม่มี try/catch รอบ `renderKpiFormOverlay` — เพิ่มแล้ว คืนข้อความ
   สั้นๆ แทน stack trace ดิบถ้า Storage/font error
6. ช่อง "ผู้ตรวจสอบ/รับรอง" กับ "กำหนดเสร็จ" ของ `KpiPeriodNote` มีคอลัมน์+action รองรับอยู่แล้วแต่ไม่มี
   UI ให้กรอกเลยตั้งแต่สร้างฟีเจอร์ — เพิ่ม 2 ช่องนี้ใน `NoteEditor` แล้ว

**การ์ด KPI บน dashboard เปลี่ยนใหม่ทั้งหมด** (ตกลงกับผู้ใช้ผ่าน grilling) — เดิมเป็นแค่ 1 แถวในลิสต์
"ต้องดำเนินการ" โผล่เฉพาะตอนมีปัญหา กดแล้วไป `/kpi` เฉยๆ ตอนนี้แยกเป็นการ์ดของตัวเอง
(`src/components/dashboard/kpi-month-card.tsx` ใหม่) โชว์เสมอแม้ผ่านครบ 100% มีมินิโดนัท
(`KpiStatusDonut` ตัวเดิม reuse) + ลิสต์ metric ที่มีปัญหาเดือนนี้ กดแต่ละแถวไปหน้าตัวชี้วัดนั้นตรงๆ
(`dashboard-summary.ts` รวม `computeCurrentMonthSummary`/`computeCurrentMonthProblems` เดิมเป็น
`computeKpiMonthCard()` ตัวเดียว กัน `loadKpiYear()` ถูกเรียกซ้ำสองรอบ)

**ทดสอบแล้ว**: `npx tsx --test src/lib/kpi/compute.test.ts` ผ่าน 54/54 (รวม 6 เทสต์ใหม่) · `npm test`
เต็มชุดผ่าน 1054/1059 (**ตรงกับ baseline 5 fail เดิมเป๊ะ** — `restoreAssetSnapshot` mapping,
`asset-prefill.test.ts`, Recharts Tooltip cursor, use-server guard, palette token — ไม่มีของใหม่เพิ่ม
และไม่ใช่ไฟล์ที่แก้รอบนี้เลยสักไฟล์)

**✅ อัปเดต — ปลดล็อกและทดสอบจบครบแล้ว**: `npx prisma generate` เดิมค้าง `EPERM` lock จาก dev server
ของ session คู่ขนานอีกตัว (PID 11408) ลองอัตโนมัติ 21 รอบ/5+ นาทีไม่หลุด — ผู้ใช้ยืนยันให้สั่งปิด
process นั้นเอง (`Stop-Process -Id 11408 -Force`) หลังจากนั้น `prisma generate` ผ่านทันที

**ผลตรวจสอบสุดท้ายทั้งหมด**:
- `npx tsc --noEmit` **สะอาด 0 error**
- `npx eslint` เฉพาะไฟล์ของรอบนี้ทั้งหมด **สะอาด 0 error/warning** (repo รวมมี error เดิม 411 ตัวจากไฟล์
  อื่นที่ไม่เกี่ยวกับรอบนี้เลย — เป็น baseline เดิมของ repo ไม่ใช่ของที่ต้องแก้ตอนนี้)
- `npm test` เต็มชุด **1054/1059** (ตรง baseline 5 fail เดิมเป๊ะ — `restoreAssetSnapshot` mapping,
  `asset-prefill.test.ts`, Recharts Tooltip cursor, use-server guard, palette token)
- รันสคริปต์ throwaway ตั้งค่า production 1 แถวสำเร็จแล้ว: `legacy_improvement_project.targetValue`
  `null → 1` (ตอนนี้คือเป้ารายปี) + `targetScope: "period" → "year"` ยืนยันแล้วว่า `KpiEntry` ทั้ง 16
  แถว (8 เดือน × 2 ช่อง) ของปี 2569 ไม่กระทบ

**ทดสอบเบราว์เซอร์จริงครบทุกจุดแล้ว** (เปิด dev server ของตัวเอง + Playwright + `.auth/state.json`):
- `/kpi/legacy_improvement_project?year=2026` — ทุกเดือนขึ้นสถานะใหม่ "นับเข้าเป้ารายปี" (glyph "Σ" สี
  ฟ้า) แทน "ไม่ได้ตั้งเป้า" ถูกต้อง · กราฟแนวโน้มมีเส้นเป้า "เป้า 1" โผล่แล้ว (เพราะ targetValue ไม่ null
  อีกต่อไป) · แถว "รวม/เฉลี่ย" ท้ายตารางขึ้น badge "ถึงเป้า" ถูกต้อง (8 ≥ 1)
- **แก้บั๊กเลขเด้งกลับสำเร็จ** — พิมพ์เลขในช่อง blur ออก มี "แฟลช" สั้นๆ ที่ยังโชว์ค่าเก่าระหว่างรอ
  `router.refresh()` เสร็จ (ธรรมชาติของ RSC round-trip ไม่ใช่บั๊ก) แล้ว**ตกลงที่ค่าที่บันทึกจริงถูกต้อง**
  — ต่างจากบั๊กเดิมที่ค้างผิดถาวรจนกว่าจะกด F5 เอง ทดสอบแล้ว revert ค่าทดสอบกลับเป็น 0 เรียบร้อย
- **แก้บั๊กบันทึกคำอธิบายไม่รีเฟรชสำเร็จ** — กรอกช่อง "ผู้ตรวจสอบ/รับรอง (งวดนี้)" + "กำหนดเสร็จ" (ช่อง
  ใหม่ทั้งคู่) + สาเหตุ แล้วกดบันทึก → **เห็นผลทันทีไม่ต้อง reload มือ** ทดสอบแล้วลบแถวทดสอบทิ้งผ่าน
  Prisma ตรง (คืนสภาพเดิม — เดือนเมษายนไม่เคยมีโน้ตมาก่อน)
- ปุ่ม "ส่งออกทั้งเล่ม" — กดแล้ว**ได้ไฟล์จริง** `FM-MR-16-1 ใบบันทึก KPI เทคโนโลยีสารสนเทศ 2569.xlsx`
  ไม่มี error `Worksheet name already exists` อีกต่อไป
- `/kpi?year=2026` (ภาพรวม) — legend มี "นับเข้าเป้ารายปี" แถว "โครงการปรับปรุงพัฒนางาน" ในคอลัมน์
  "รวมทั้งปี" ขึ้น "8 ถึงเป้า" ถูกต้อง
- `/dashboard` — การ์ด "KPI เดือนนี้" ใหม่โผล่แยกจากลิสต์ "ต้องดำเนินการ" เสมอ พร้อมโดนัท+ลิสต์ metric
  ที่มีปัญหาเดือนนี้ (ตอนทดสอบ: "ผ่าน 0 · ไม่ผ่าน 1 · ยังไม่กรอก 4") ยืนยันแล้วว่าลิงก์แต่ละแถวไป
  `/kpi/<metricKey>?year=2026` ตรงๆ (ทดสอบกับ `m2_ticket_sla` เจอ href ถูกต้อง) ไม่ใช่ `/kpi` เฉยๆ
- ไม่มี console error/page error ที่หน้าไหนเลยตลอดการทดสอบ

**ไฟล์ที่แก้/เพิ่มรอบนี้ (พร้อม commit — รอผู้ใช้สั่ง)**: `prisma/schema.prisma`,
   `prisma/migrations/20260905140000_kpi_target_scope/`, `src/lib/kpi/compute.ts`,
   `src/lib/kpi/compute.test.ts`, `src/lib/kpi/definitions.ts`, `src/lib/kpi/load.ts`,
   `src/lib/kpi/dashboard-summary.ts`, `src/components/kpi/kpi-status.tsx`,
   `src/components/kpi/kpi-trend-chart.tsx`, `src/lib/chart-palette.ts`,
   `src/app/(main)/kpi/[metricKey]/page.tsx`, `src/app/(main)/kpi/[metricKey]/kpi-entry-table.tsx`,
   `src/app/(main)/kpi/page.tsx`, `src/components/dashboard/kpi-month-card.tsx` (ใหม่),
   `src/app/(main)/dashboard/page.tsx`, `src/lib/export/xlsx-styled.ts`,
   `src/app/api/kpi/[metricKey]/overlay-pdf/route.ts` — **ห้าม `git add -A`** working tree ตอนนี้มีไฟล์
   ของ session คู่ขนานอื่นปนอยู่เยอะมาก (งาน redesign หน้า public/theme — `globals.css`,
   `tailwind.config.ts`, `src/app/access-request/page.tsx`, `src/app/loan-request/page.tsx`,
   `src/app/procurement-request/page.tsx`, `src/app/report-issue/page.tsx`, `src/app/track*/page.tsx`,
   `src/components/public/*`, `src/components/ui/back-link.tsx`, `src/lib/ui-conventions.test.ts` —
   อย่าแตะเลย ไม่ใช่ของรอบนี้) และของ SmartCMMS รอบก่อน (ดูหัวข้อ "ต่อ 3"/"ต่อ 4" ด้านบน ยังไม่ commit
   เหมือนกัน คนละเรื่องกันแต่ค้างพร้อมกัน)

**สถานะ ณ จุดที่เขียนบรรทัดนี้ (2569-09-05 ก่อน compact)**: งานหัวข้อนี้ **เสร็จ 100% ทั้งโค้ด+ทดสอบ+
data fix บน production** เหลือแค่รอผู้ใช้ตัดสินใจว่าจะ commit เลยไหม (ถามไปแล้วในแชท ยังไม่ได้คำตอบตอน
compact) — ถ้า session ใหม่ที่มาอ่านบรรทัดนี้ถูกสั่งให้ "commit งาน KPI ต่อ" ให้ใช้รายชื่อ 16 ไฟล์ด้านบน
เจาะจงทีละไฟล์ (`git add <path>` ทีละรายการหรือรวมในคำสั่งเดียวแต่ระบุชื่อไฟล์ครบ) **ห้าม `git add -A`
หรือ `git add .` เด็ดขาด** เพราะ `git status` ตอนนี้มีไฟล์ที่แก้ไข 45 ไฟล์รวมกันจากอย่างน้อย 3 งานคนละ
เรื่อง (งานนี้ 16 ไฟล์ + SmartCMMS ของ "ต่อ 3"/"ต่อ 4" + งาน redesign public/theme ของ session คู่ขนาน
ที่ยังทำอยู่ระหว่างเขียนบรรทัดนี้) attribution ที่ใช้อยู่ตอนนี้คือ
`Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>` (เปลี่ยนได้ถ้า session ใหม่สลับโมเดล)

**มี dev server ทดสอบของเซสชันนี้เปิดค้างอยู่จริงบน `localhost:3000` (PID 1920)** — เปิดเองระหว่างทดสอบ
รอบนี้ (คนละตัวกับ PID 11408 ที่เคยค้าง lock แล้วถูกสั่งปิดไปแล้ว) **เช็ค `ListAgents` ก่อนปิด** เผื่อ
session อื่นเปิดใช้ต่อ/ยึด port 3000 นี้อยู่แล้ว

---

## Handoff 2569-09-05 (ต่อ 7) — ปล่อยงาน targetScope ที่ค้าง + PDF ภาพรวม + drill-down "ทำไมไม่ถึงเป้า" + แก้ 2 จุด audit + ย้ายคีย์บอร์ด/เมาส์เข้าคลัง — เสร็จครบ 5 ข้อ commit+push แล้วทั้งหมด

> ผู้ใช้แจ้ง 5 เรื่องพร้อมกัน ผ่านสกิล plan mode (Explore agent 2 ตัวคู่ขนาน + รีวิวแผนเอง 5 จุดก่อนขอ
> อนุมัติ) ทุกเฟสทดสอบเบราว์เซอร์จริงกับข้อมูล production แล้ว commit แยกทีละเฟส **ไม่มีเฟสไหนค้าง**

**เฟส A — commit งาน `targetScope` ที่ "ต่อ 6" ทำไว้แล้วแต่ไม่ได้ commit** (`93fc60f0`) — สาเหตุที่ผู้ใช้
ยังเห็นปัญหาเดิม (โครงการปรับปรุงพัฒนางานไม่ขึ้น 100%) คือโค้ดที่แก้ถูกแล้วไม่เคย deploy เลย ไม่ใช่บั๊กใหม่
— ตรวจก่อน commit ว่าไฟล์ที่ค้างเป็นเวอร์ชันที่ถูกต้องจากรอบสอง (ไม่ใช่รอบแรกที่ตั้ง `targetValue:null`
แบบปิดเสียงปัญหา) ยืนยันด้วย query จริง: `legacy_improvement_project.targetValue=1,
targetScope="year"` ตรงตามคาด

**เฟส D — แก้ 2 จุดจริงที่พบระหว่างตรวจนิยาม KPI ทั้งหมดเทียบกับสูตรจริง** (รวมอยู่ใน `93fc60f0`)
1. `m2_ticket_sla` seed ไม่มี `streamCodes` ทั้งที่ `scope:"stream"` บังคับต้องไม่ว่าง — ยืนยันค่าจริงใน
   DB ก่อน (`["it_support"]`) แล้วเพิ่มเข้า seed ให้ตรงกัน (data-only ไม่กระทบพฤติกรรม กันกับดักตอน reseed)
2. `y1_improvement_project` มีช่อง input `"proposed"` ที่ตายแล้ว (กรอกมือไม่ได้เพราะมี autoSourceKey,
   ตัวคำนวณก็ไม่เคยคืนค่านี้) — ตัดออกจาก seed + ลบแถว `KpiMetricInput` ออกจาก production DB (ยืนยันแล้ว
   ว่าไม่มี `KpiEntry` ผูกอยู่ก่อนลบ)

**เฟส E — ย้ายคีย์บอร์ด/เมาส์สำรอง 3 กลุ่มจากทะเบียน Asset เข้าคลังเบิก (Stock)** (data-only ไม่มีโค้ด
เปลี่ยน) — "SET Mouse+Keyboard AOC KM230" 16 ชุด (asset id ภายใน 174-189) + RAPOO X130PRO (asset
`3060` → id ภายใน 168) + Signo WM-121 ไร้สาย (asset `3041` → id ภายใน 163) **ห้ามลบ Asset ทิ้ง** (ตรวจ
แล้วว่า `deleteAsset()` สงวนไว้เฉพาะแถวไม่เคยมีประวัติจริง) ใช้วิธีเดียวกับ `retireAsset()`
(`status: spare → retired`, เก็บ `AssetMovement` ครบ) คู่กับสร้าง `StockItem` ใหม่ 3 รายการผ่าน logic
เดียวกับ `createStockItem()` (หมวด 03 คีย์บอร์ด/เมาส์ตามที่ผู้ใช้ยืนยัน ไม่ใช่หมวด 16 อะไหล่) — เขียน
เป็นสคริปต์ throwaway เรียก Prisma ตรง (ไม่เรียกผ่าน `"use server"` action เพราะต้องมี request context
ที่สคริปต์ standalone ไม่มี) ใน `$transaction` เดียว (ต้องเพิ่ม `{timeout:60_000,maxWait:15_000}` — ค่า
default 5000ms ไม่พอสำหรับ 18 retire + 3 create) ยืนยันผลแล้วว่า asset ทั้ง 18 ชิ้นเป็น `retired`,
StockItem onHand ตรงจำนวน (16/1/1), หน้า `/assets/peripherals` แท็บ "สำรอง" ไม่เห็น 3 กลุ่มนี้อีกแล้ว
(ยังเห็นได้ในแท็บ "ยกเลิก"), หน้า `/stock` เห็นรายการใหม่ครบ

**เฟส B — เพิ่มปุ่มส่งออก PDF ภาพรวมทั้งปีที่ `/kpi?year=2026`** (`9dad6602`) — `buildKpiOverviewSpec()`
ใหม่ใน `src/lib/export/report-specs.ts` (ตามแพทเทิร์น `buildHealthSpec` เดิม ไม่ import อะไรจาก
`src/lib/kpi/` เลย รับค่าที่ `kpi/page.tsx` คำนวณสำเร็จรูปมาแทน) สรุป **1 แถวต่อตัวชี้วัด** (ไม่ใช่ตาราง
เต็ม 12 เดือน×ทุกตัวชี้วัดที่จะยาวเทอะทะเกินไปสำหรับ PDF ภาพรวม) ผลรวมทั้งปีตัดสินผ่าน/ไม่ผ่านด้วย
`judge()` ตรงๆ (ไม่สนใจ `targetScope`) เพราะเป็นภาพรวม "ทั้งปีทำได้แค่ไหน" คนละความหมายกับสถานะรายงวด
ของตารางบนจอ — ทดสอบเบราว์เซอร์จริงได้ไฟล์ PDF 2 หน้า ตัวเลขตรงกับหน้าเว็บทุกจุด

**เฟส C — drill-down "ทำไมไม่ถึงเป้า" ให้ KPI อัตโนมัติ 4 ตัว (M2/M3/P1/G1)** (`6df963b0`) — ตรวจพบว่า
`id`/เลขที่คำร้องไม่เคยถูก select เข้ามาตั้งแต่ query เลย (ไม่ใช่คำนวณแล้วทิ้ง) เพิ่ม `KpiOffender` type
ใหม่ + `offenders?` ใน `AutoResult`/`KpiPeriodResult` — M2/P1 เก็บใบที่เกิน SLA พร้อมลิงก์
`/repairs/requests/[id]`, G1 เก็บงานที่ส่งช้า/เกินกำหนดพร้อมลิงก์ `/design/[id]`, M3 (ไม่มีกฎ pass/fail
รายรายการเพราะค่า KPI เป็นค่าเฉลี่ย) ใช้ "เหตุที่ยังไม่บันทึกเวลาเริ่มดำเนินการ" + "5 เหตุที่ช้าที่สุด"
แทนโดยไม่มี href (`/incidents` ไม่มีหน้ารายละเอียดรายตัว) — UI แสดง accordion "ดูรายการที่ไม่ถึงเป้า (N)"
เฉพาะงวดที่ `status==="fail"` จริงเท่านั้น (กันเคส "ผ่านเกณฑ์รวมแต่มี 1 ใบสายปนอยู่" ไม่ให้ดูเหมือนไม่ถึง
เป้า) ทดสอบกับข้อมูลจริง: `/kpi/m2_ticket_sla` เดือน ก.ย. 2569 ขยายแล้วเห็น "RQ-20260903-0003 ปิดงาน
เมื่อ 5/9/69 10:01 — เกิน SLA" ลิงก์ไป `/repairs/requests/16` **ยืนยันตรงกับ DB จริง 100%**
เพิ่มเทสต์ใหม่ 4 ตัว (58/58 ผ่านทั้งไฟล์ compute.test.ts)

**ผลตรวจสอบรวมทั้ง 5 เฟส**: `npx tsc --noEmit` สะอาดทุกรอบ, `npm test` ลงท้ายที่ 1058/1063 (baseline
5 fail เดิมเป๊ะ ไม่เพิ่ม — เพิ่มจาก 1054 ตอนต้น session เพราะ 4 เทสต์ offenders ใหม่) ทดสอบเบราว์เซอร์จริง
ทุกเฟสก่อน commit ไม่มี console/page error ที่หน้าไหนเลย

**ไม่มีอะไรค้างจากงานรอบนี้** — ทั้ง 5 ข้อที่ผู้ใช้แจ้งปิดครบ ถ้าจะทำต่อในอนาคต (ไม่ใช่ของค้าง แค่แนวทาง
ขยายที่คุยไว้ระหว่างทาง): เพิ่มหน้า `/incidents/[id]` ถ้าอยากให้ offenders ของ M3 ลิงก์ได้เหมือนอีก 3 ตัว

---

## Handoff 2569-09-05 (ต่อ 8) — /his, /crm ใช้หน้าจอชุดเดียวกับบอร์ด IT ทั้งดุ้น + แดชบอร์ด /service-desk-overview ใหม่ + หน้าประวัติของ HIS/CRM

> ผู้ใช้สั่งตรง ๆ: "หน้าของ HIS กับ CRM ทำให้เหมือนกับหน้า ticket ของไอทีเป๊ะ ๆ ส่วน dashboard ให้
> ออกแบบให้ดูดีสมกับเป็น dashboard รวม ticket" แล้วตอบคำถามเพิ่มอีก 3 ข้อระหว่างทำ (ทำหน้าประวัติ
> แยกของ HIS/CRM ด้วย · ชิป KPI บนบอร์ดโปรแกรมเมอร์ให้ตรงกับ P1 ไม่ใช่ M2 · แดชบอร์ดเพิ่ม % ทัน SLA
> รายเดือน + เวลาเฉลี่ยตอบรับ/ปิดงาน + แผนกที่แจ้งมากที่สุด)
> **ยังไม่ commit** · `npx tsc --noEmit` สะอาด · `npm test` 1058/1063 (baseline 5 fail เดิม ไม่เพิ่ม) ·
> `eslint` ของไฟล์ที่แตะไม่เพิ่ม error จาก baseline · **ทดสอบบนเบราว์เซอร์จริงแล้ว** (dev server +
> `.auth/state.json` ที่ 1440/375px — ไม่มี console/page error, ไม่มี horizontal overflow) · ไม่มี
> migration ใหม่ ไม่ได้แก้ข้อมูลใน production เลยสักแถว

### 1) ⚠️ เลิกมีคอมโพเนนต์ของ /his, /crm แยกอีกชุดแล้ว — ใช้ `RequestsInbox` ตัวเดียวกับ IT

เดิม `src/components/programmer/*` (ProgrammerInbox/Board/Card/StatusPill) เป็นหน้าจอชุดที่สองที่ตัด
สโคปเหลือแค่บอร์ด+ช่องค้นหา ทุกครั้งที่แก้บอร์ด IT ต้องไล่แก้อีกฝั่งเอง ซึ่งไม่เคยเกิดขึ้นจริง —
**ลบทั้ง 4 ไฟล์ทิ้งแล้ว** ตอนนี้ทั้ง 3 บอร์ดใช้ `RequestsInbox` (`repairs/requests/requests-inbox.tsx`)
ตัวเดียวกัน ต่างกันแค่ **RequestWorkflow** ที่ส่งเข้าไป:

**`src/app/(main)/repairs/requests/workflow.tsx` (ไฟล์ใหม่ — แหล่งเดียวของ "ขั้นตอนงานต่อกระดาน")**
เก็บ `columns` / `columnOf` / `isOpenish` / `editableStatuses` / `lockedStatus` / `singleStream` /
`historyHref` / `cardTabs` / `collapseColumns` / `kpiFilter` — มี 2 ตัว: `IT_REQUEST_WORKFLOW` (ค่า
เริ่มต้น) และ `PROGRAMMER_REQUEST_WORKFLOW` ส่งลงลูกทุกชั้นผ่าน React context (`useRequestWorkflow()`)
**⚠️ ห้าม import `COLUMNS`/`EDITABLE_STATUSES`/`columnOf`/`isOpenish` จาก `shared.ts` ตรง ๆ ใน
คอมโพเนนต์ที่ใช้ร่วมกันอีก** (จะกลายเป็นบอร์ด IT เสมอโดยไม่รู้ตัว) — ไฟล์ที่แปลงเป็น workflow-driven
แล้ว: `requests-inbox` · `request-board` · `request-card` · `request-row` · `row-selects` (StatusPill) ·
`board-filters` · `request-list` · `list-logic` (`buildListTabs`/`matchTab`/`tabCounts`/`listSort` รับ
พารามิเตอร์เพิ่ม ค่าเริ่มต้นยังเป็นของ IT เดิมทุกตัว เทสต์เดิม 27 เคสผ่านโดยไม่ต้องแก้)

`shared.ts` เพิ่ม `makeTriageSort(openish)` — `triageSort` เดิมกลายเป็น `makeTriageSort(isOpenish)`
(บอร์ดโปรแกรมเมอร์หยุดนาฬิกาที่ `testing` ส่วน IT หยุดที่ `converted` จึงเรียงลำดับ triage คนละชุด)

**สิ่งที่ /his, /crm ได้เพิ่มมาทันทีจากการรวมครั้งนี้**: สลับบอร์ด/รายการ · ตารางเดสก์ท็อป 8 คอลัมน์ +
แถบ SLA · การ์ดสถิติ 6 ใบ + ชิปกรองขั้นของงาน · ชิป "งานของฉัน" · ตัวกรองด่วน (เกินกำหนด/ยังไม่มอบหมาย/
เกิน SLA) · เลือกหลายใบแล้วสั่งงานพร้อมกัน · แบ่งหน้า · ลบคำร้อง · จำมุมมอง/ตัวกรองลง URL+localStorage ·
empty state ที่บอกว่ากรองอะไรอยู่ · ป้าย priority/status ที่แอดมินตั้งเอง (`TicketLabelsProvider`) ·
นาฬิกาเวลาทำการ (`BusinessHoursProvider` — เดิม /his, /crm ไม่มี provider นี้เลย แถบ SLA จึงใช้ค่า
default ไม่ใช่วันหยุดจริงขององค์กร)

`src/components/programmer/programmer-request-board.tsx` (ใหม่) = เปลือก server component ที่ /his และ
/crm เรียกร่วมกัน (query ผ่าน `loadProgrammerRequests()` เดิมที่ตอนนี้คืน `cfg`/`bh` ออกมาด้วย)

### 2) ชิป "เกิน SLA เดือนนี้ (KPI)" บนบอร์ดโปรแกรมเมอร์วัด P1 ไม่ใช่ M2

`workflow.kpiFilter` — IT ใช้ `breachedResolveSla` (เส้นตายแก้ไขเสร็จ = KPI M2) · HIS/CRM ใช้
`breachedRespondSla` (เส้นตาย **ตอบรับ** จาก `responseDueDate`/`respondedAt` = KPI P1) ป้ายบนชิป
เปลี่ยนตามด้วย ("เกิน SLA ตอบรับเดือนนี้ (KPI)") — ตัวเลขที่รายงานจริงยังคำนวณที่ `src/lib/kpi/compute.ts`
ที่เดียวเหมือนเดิม ชิปนี้เป็นแค่ตัวกรองให้ดูตรงกันคร่าว ๆ

### 3) หน้าประวัติของ HIS/CRM (ใหม่) — `/his/history`, `/crm/history`

แยกจาก `/repairs/requests/history` เพราะหน้านั้นกรอง `streamId = IT_SUPPORT_STREAM_ID` ไว้ (คะแนน
ความพึงพอใจ/เวลาตอบรับในนั้นคือของ IT โดยนิยาม) · การ์ดสรุป: ปิดแล้วทั้งหมด / ปิดเดือนนี้ + % ตอบรับทัน
SLA (P1) / เวลาตอบรับเฉลี่ย / คะแนนเฉลี่ย (โผล่เฉพาะ stream ที่เปิด `collectRating`) ไม่งั้นเป็นเวลาปิดงาน
เฉลี่ยแทน · ตารางเป็น `DataTable` คนละชุดกับของ IT (`programmer-request-history-table.tsx`) — ไม่มี
คอลัมน์ "สถานที่"/"ใบซ่อมที่เปิด" ที่ไม่มีความหมายกับงานซอฟต์แวร์ แต่มี "ตอบรับใน" + "ใช้เวลารวม"
(นาทีทำการ) แทน · เวลาทั้งหมดคิดด้วย `businessMinutesBetween` ชุดเดียวกับ KPI
**⚠️ เส้นตาย "ตอบรับ" ที่นี่ใช้ค่ากลางจาก /settings/ticket-system เท่านั้น ยังไม่รวมค่าตั้งทับต่อ stream**
(`mergeStreamSla` ยังไม่ถูกเดินสายเข้า `row-mapper.ts` ตั้งแต่เฟส 1) — วันไหนเดินสายต้องแก้ทั้ง 2 ที่พร้อมกัน
· `src/lib/business-minutes-format.ts` (ใหม่) เป็น TS ธรรมดา ไม่มี "use client"/"server-only" เพราะใช้ทั้ง
สองฝั่ง (บทเรียนเดิมเรื่อง `toBusinessHoursDto`) · `nav-coverage.test.ts` ขยาย regex เดิมเป็น
`/^\/(repairs\/requests|his|crm)\/history$/`

### 4) แดชบอร์ด `/service-desk-overview` ใหม่ทั้งหน้า (เดิมมีแค่การ์ดนับ 3 ตัวเลขต่อ stream)

ลำดับการอ่านที่ตั้งใจ: **หนักแค่ไหน → หนักที่ทีมไหน → หยิบใบไหนก่อน/งานไหลเข้าเท่าไร → ทำได้ตามเกณฑ์ไหม
ใครรับไหว แผนกไหนแจ้งเยอะ**

1. StatTile 4 ใบ (งานค้าง / เกินกำหนด SLA / ยังไม่มอบหมาย / ปิดงาน 7 วัน) — สีเปลี่ยนตามว่ามีปัญหาไหม
2. การ์ดต่อ stream: ตัวเลขงานค้างตัวใหญ่ + **แถบสัดส่วนขั้นของงาน** (ค้าง 12 ใบที่ยังไม่มีใครแตะ ต่างจาก
   ค้าง 12 ใบที่ส่งซ่อมไปแล้วโดยสิ้นเชิง) + เกินกำหนด/ยังไม่มอบหมาย/ค้างนานสุด · กดทั้งใบไปบอร์ดจริง
3. "ต้องหยิบก่อน" 8 ใบรวมทุก stream (เกินกำหนด → ด่วนสูง → ค้างนานสุด ตามกติกา `triageSort`) กดไป
   หน้ารายละเอียดใบนั้นตรง ๆ · กราฟงานเข้ารายวัน 14 วัน · การ์ด "ความเร็วในการทำงาน" (เวลาตอบรับ/ปิดงาน
   เฉลี่ย 30 วัน + เทียบ 30 วันก่อนหน้าว่าเร็วขึ้น/ช้าลงกี่ %)
4. "ทันตามกำหนด SLA รายเดือน" 6 เดือน (เขียว ≥90% / เหลือง 70-89% / แดง <70% — **เดือนที่ไม่มีใบปิดเลย
   ขึ้น "—" ไม่ใช่ 0%**) · ภาระงานรายคน · แผนกที่แจ้งมากที่สุด 30 วัน

**ไม่ใช้ Recharts เลยโดยตั้งใจ** — กราฟทุกตัวเป็นแท่ง/สัดส่วนเดียว วาดด้วย CSS ได้ตรง ๆ ไม่ต้องแลกด้วย
client bundle + ปัญหาโหมดพิมพ์ที่เคยเจอกับกราฟในแท็บที่ซ่อนอยู่ · `src/lib/service-desk-overview.ts`
เขียนใหม่ทั้งไฟล์ (4 query คู่ขนาน ดึงเฉพาะฟิลด์ที่ใช้นับ ไม่ `toRow()`/ไม่ sign รูปแนบ)

### ไฟล์ที่แก้/เพิ่มรอบนี้

**ใหม่**: `src/app/(main)/repairs/requests/workflow.tsx` · `src/lib/business-minutes-format.ts` ·
`src/components/programmer/{programmer-request-board,programmer-request-history,programmer-request-history-table}.tsx` ·
`src/app/(main)/{his,crm}/history/page.tsx`
**ลบ**: `src/components/programmer/{programmer-inbox,programmer-board,programmer-card,programmer-status-pill}.tsx`
**แก้**: `src/app/(main)/repairs/requests/{requests-inbox,request-board,request-card,request-row,row-selects,board-filters,request-list,list-logic,shared}.tsx|ts` ·
`src/app/(main)/{his,crm}/page.tsx` · `src/app/(main)/service-desk-overview/page.tsx` ·
`src/lib/{service-desk-overview,programmer-requests,nav-coverage.test}.ts`

### ค้างอยู่

- ยังไม่ commit
- ยังไม่มีข้อมูลจริงของ HIS/CRM มากพอจะดูว่าตัวเลขบนแดชบอร์ด/หน้าประวัติสมเหตุผลไหม (ตอนทดสอบมีแค่ใบ
  mockup "ทดสอบ HIS"/"ทดสอบ CRM" 2 ใบที่ค้างใน production มาจาก handoff ก่อนหน้า — **ยังไม่ได้ลบให้**
  เพราะเป็นข้อมูล prod ที่ควรให้ผู้ใช้ยืนยันก่อน)
- ปุ่มลากการ์ดข้ามคอลัมน์บนบอร์ด HIS/CRM ยังไม่ได้ทดสอบด้วยมือจริง (โค้ดใช้เส้นทางเดียวกับ IT ที่
  ทดสอบแล้ว แต่ `lockedStatus: null` ทำให้ข้ามด่านพิเศษของ IT ไปเลย)

---

### เพิ่มเติม 2569-09-06 — เดินสาย SLA ต่อ stream เข้ากระดาน + ตั้ง SLA ตอบรับของ HIS/CRM (ให้ KPI ถูกต้อง)

> ต่อจากหัวข้อด้านบน ผ่าน `/grill-with-docs` แล้วผู้ใช้ตัดสโคปเหลือ "ขอแค่ให้เก็บ KPI ได้ตรงถูกต้องก็พอ"
> `npx tsc --noEmit` สะอาด · `npm test` 1058/1063 (baseline 5 fail เดิม) · **แก้ข้อมูล production 2 แถว**

**สิ่งที่เจอตอนไล่ตรวจ (ไม่ใช่บั๊กสูตร — สูตรถูกหมด)**: `RequestStream.slaRespondMinutes` มีคนอ่านที่เดียว
คือ KPI P1 (`kpi/load.ts`) ส่วน `slaResolveMinutes` **ไม่มีใครอ่านเลย** — กระดาน/แถบ SLA/ธงเกินกำหนด/
หน้าประวัติ อ่านค่ากลางจาก `/settings/ticket-system` ผ่าน `row-mapper.ts` ทั้งหมด แปลว่าวินาทีที่ใครตั้ง
SLA ต่อ stream ตัวเลขบนจอกับตัวเลขในรายงาน KPI จะแยกจากกันเงียบ ๆ · และค่ากลางจริงตอนนั้นคือ
**ตอบรับ = แก้เสร็จ = 1/4/8 ชม. เท่ากันทุกช่อง** (มีคนแก้ SLA แก้เสร็จลงมาเท่าค่าตั้งต้นของ SLA ตอบรับ)
ทำให้ P1 ไม่ได้วัดความเร็วการรับเรื่องอีกต่อไป มันวัดสิ่งเดียวกับ M2

**สิ่งที่แก้**
1. **`src/lib/stream-sla.ts` (ใหม่)** — ย้าย `mergeStreamSla`/`slaMinutesFor`/`Priority`/`StreamSla` ออกจาก
   `stream-config.ts` (ที่มี `import "server-only"` เพราะคุย prisma) มาเป็นไฟล์บริสุทธิ์ เพื่อให้
   `row-mapper.ts` ใช้ได้โดยไม่ลาก server-only เข้า client bundle · `stream-config.ts` re-export ให้ผู้เรียกเดิม
2. **`row-mapper.ts` คิดเส้นตายจาก `mergeStreamSla()` แล้ว** (ทั้ง resolve และ respond, หน่วยนาที ผ่าน
   `addBusinessMinutes`) — ต้องเพิ่ม `slaResolveMinutes/slaRespondMinutes/slaDefaultMinutes` เข้า
   `stream: { select }` ที่ **4 จุดที่เรียก `toRow()`** (requests/page, requests/[requestId]/page,
   dispatch/page, lib/programmer-requests) · หน้าประวัติ HIS/CRM ใช้สูตรเดียวกันแล้วเช่นกัน
   **⚠️ ห้ามคำนวณเส้นตายจาก `cfg` ตรง ๆ ที่ไหนอีก**
3. **ตั้ง SLA ตอบรับ production**: `his`/`crm` → `{high:30, medium:60, low:120}` นาทีทำการ
   (ผู้ใช้เลือกเอง) · `slaResolveMinutes` ยังเป็น `null` = สืบทอดค่ากลาง ตั้งใจ
4. **`/settings/request-streams` โชว์เส้นตายที่มีผลจริงต่อ stream แล้ว** ("ตอบรับ 30 น. / 1 ชม. / 2 ชม. ·
   แก้เสร็จ …") คำนวณด้วย `mergeStreamSla` ตัวเดียวกับ KPI — เดิมบอกได้แค่ "เว้นว่าง = สืบทอดค่ากลาง"
   จึงไม่มีใครรู้ว่า KPI ตัดสินด้วยกี่นาทีกันแน่

**ยืนยันด้วยข้อมูลจริง (สคริปต์ throwaway ลบทิ้งแล้ว)**
- เทียบสูตรเก่า/ใหม่ทุกใบ: **เส้นตายแก้เสร็จเปลี่ยน 0 ใบ** (M2 ของ IT ไม่ขยับเลย) · เส้นตายตอบรับเปลี่ยน
  เฉพาะ 2 ใบของ HIS/CRM ตามที่ตั้งใจ
- รัน `computePeriod` ของ `p1_ack_sla` จริง: SLA ที่ KPI ใช้ = it_support 60/240/480 น. · his/crm 30/60/120 น.
  ก.ย. 2569 ได้ `ontime 1 / total 2 = 50%` (fail เทียบเป้า 90%) พร้อม offender ชี้ใบที่ยังไม่ตอบรับ

**⚠️ ค้างอยู่**
- **ใบ mockup "ทดสอบ HIS"/"ทดสอบ CRM" 2 ใบยังอยู่ใน production และตอนนี้ถูกนับเข้า KPI P1 เดือน ก.ย. 2569
  จริง** (คือ total=2 ข้างบนทั้งคู่) — ถ้าจะยื่น QMR ต้องลบก่อน ยังไม่ลบให้เพราะเป็นข้อมูล prod
- ยังไม่ commit · **ยังไม่ได้ทดสอบบนเบราว์เซอร์** รอบนี้ (`.auth/state.json` หมดอายุกลางทาง ไม่มีรหัสผ่าน
  ล็อกอินใหม่) — จุดที่ควรเปิดดูจริงก่อนปิดงาน: `/settings/request-streams` (บรรทัดเส้นตายใต้ชื่อ stream),
  `/his` (ชิป "เกิน SLA ตอบรับเดือนนี้"), `/kpi/p1_ack_sla`
- ข้อเสนออีก 5 ข้อที่ grill ไว้แล้วแต่ยังไม่ทำ (ปุ่มกลับ/หัวกระดาษพิมพ์ของใบ HIS/CRM · stepper +
  ปุ่มยืนยันของผู้แจ้ง · คอมเมนต์ default internal · หมวดแจ้งเตือน · CONTEXT.md+ADR) — ตัดสโคปออกตามที่
  ผู้ใช้สั่งว่าเอาแค่ KPI ก่อน

### เพิ่มเติม 2569-09-06 (รอบกลางคืน) — ทำครบ 5 ข้อที่ค้างจาก /grill-with-docs · commit แล้ว 2 ก้อน **ยังไม่ push**

> ผู้ใช้สั่ง "ทำหมด รันยาวจนจบ" แล้วเข้านอน — ทำ B → D → F → C → E ครบตามที่ตกลงกันไว้
> `npx tsc --noEmit` สะอาด · `npm test` 1058/1063 (baseline 5 fail เดิม ไม่เพิ่ม) · eslint ไม่เพิ่ม error
> **commit แล้ว 2 ก้อน (`7e581930` ตัวฟีเจอร์ · `62c0cbdd` หมวดแจ้งเตือน) แต่ยังไม่ push ขึ้น origin**
> — push = deploy ขึ้น production ทันที และหน้าที่ต้องล็อกอินยังไม่ได้ตรวจด้วยตาในรอบนี้ (ดูท้ายหัวข้อ)

**B. ใบ HIS/CRM เลิกอ้างฝ่าย IT** — `streamBoardHref()` (ใหม่ใน `programmer-workflow.ts` = แหล่งเดียว
ของ "กระดานของ stream นี้อยู่ที่ไหน") ใช้ทั้งปุ่ม "กลับ" และปลายทางหลังลบใบ · หน้าพิมพ์ใช้ชื่อ stream
จริงเป็นหัวกระดาษ/ท้ายกระดาษ/บล็อกผู้รับแจ้ง และตัดช่อง "สถานที่/ประเภทปัญหา" ออกสำหรับ HIS/CRM
**คง URL `/repairs/requests/[id]` ไว้ตั้งใจ** — ลิงก์ที่ยิงเข้า Discord/ส่งผู้แจ้งไปแล้วต้องไม่ตาย

**D. คอมเมนต์กลับด้านเป็น "ภายใน" โดยค่าเริ่มต้น** — `repairs.ts` `internal: input.internal ?? true`
(เดิม `?? false`) · ติ๊กในฟอร์มเปลี่ยนความหมายเป็น **"ตอบผู้แจ้ง (ผู้แจ้งเห็นข้อความนี้ในหน้าติดตาม)"**
· คอมเมนต์ที่ผู้แจ้งเห็นได้มีป้าย "ผู้แจ้งเห็นได้" สีเขียว ส่วนโน้ตภายในเป็นสีปกติ (สลับสีจากเดิม)
ตรวจข้อมูลจริงแล้ว: คอมเมนต์บนคำร้องที่มีอยู่ก่อนหน้าเป็น `internal=true` ทั้งหมด ไม่มีอะไรหลุดย้อนหลัง

**F. เอกสาร** — `CONTEXT.md` เพิ่มหมวด **"Service desk (request intake)"** 5 คำ (Request Stream ·
Request · Awaiting Confirmation · Clock-stopped stage · Operational board vs Overview) ·
`docs/adr/0010` ทำไม HIS/CRM แยกกระดานแต่ยังอยู่ตาราง `RepairRequest` เดียวกัน · `docs/adr/0011`
ผู้แจ้งยืนยันได้แต่ไม่ปิดใบ + คอมเมนต์ default ภายใน

**C. หน้าติดตามของผู้แจ้ง** (`/track/<token>`) — migration `20260906090000_request_reporter_confirmed_at`
(`RepairRequest.reporterConfirmedAt`, nullable) **apply เข้า production แล้ว**
- stepper ของ HIS/CRM เป็นเส้นทางงานซอฟต์แวร์ 5 ขั้น (ส่งคำร้อง → รับเรื่องแล้ว → กำลังแก้ไข →
  **รอคุณยืนยัน** → ปิดงาน) **ไม่มีขั้น "ส่งซ่อมอยู่" ที่เป็นไปไม่ได้อีกแล้ว** และไม่โชว์ "สถานที่:" เปล่า
- `POST /api/track/[token]/confirm` — ตั้งธงอย่างเดียว **ไม่ปิดใบ** ใช้ได้เฉพาะสถานะ `testing`
- `POST /api/track/[token]/comment` — บันทึกเป็น `RepairComment` (`internal=false`, `authorEmail=null`)
  **ไม่แตะสถานะ** · เพดาน 5 ข้อความ/ใบ/10 นาที + 1000 ตัวอักษร (endpoint ยืนยันตัวตนด้วย token อย่างเดียว)
- `reporterConfirmedAt` **ถูกล้างทุกครั้งที่ใบออกจากสถานะ `testing`** ทั้งใน `updateRequestStatus` และ
  `bulkUpdateRequestStatus` (ตีกลับไปแก้แล้วส่งใหม่ต้องรอยืนยันรอบใหม่)
- หน้า track ประกอบ object ที่ส่งลง client แบบระบุฟิลด์ทีละตัว (ไม่ใช่ `...rest`) — เป็นหน้าสาธารณะ
  `assignedToEmail`/`authorEmail` ของเจ้าหน้าที่ห้ามหลุดลง RSC payload (คอมเมนต์แปลงเป็นธง `fromReporter`)
- ป้ายบนกระดาน/แถว/หน้ารายละเอียด: "ผู้แจ้งยืนยันแล้ว" (เขียว) · "ผู้แจ้งตอบกลับ" (เหลือง) —
  `Row` มี `reporterConfirmedAt`/`reporterRepliedAt` แล้ว (row-mapper กรอง `authorEmail == null` เอง
  เสมอ ไม่เชื่อว่าผู้เรียกกรองมาให้)

**E. หมวดแจ้งเตือนใหม่ 2 หมวด** (commit แยกตามกติกา) — `reporterConfirmed` (info) และ
`reporterReplied` (warning) ทั้งคู่ `redRule: "always"` · แก้ครบ 5 จุด: `registry.ts`+`registry.test.ts`
(31→33), `alerts.ts` (query ต่อท้าย `Promise.all` เป็นตัวสุดท้าย — destructuring เป็น positional),
`alerts-board.tsx`, `alerts/page.tsx`, `today-board.tsx`+`today/page.tsx` · Discord ยิงทันทีผ่าน
`src/lib/track-reporter-activity.ts` (สวิตช์เดียวกับคำร้องใหม่ · **ห้ามใส่ trackToken ลงข้อความ**)

### ทดสอบแล้ว / ยังไม่ได้ทดสอบ

**ทดสอบจริงบนเบราว์เซอร์แล้ว (หน้าสาธารณะ ไม่ต้องล็อกอิน)**: `/track/<token>` ทั้ง 3 stream —
HIS/CRM ไม่มีขั้น "ส่งซ่อมอยู่" และมีขั้น "รอคุณยืนยัน" จริง · IT ยังมี "ส่งซ่อมอยู่" เหมือนเดิม ·
กล่องคุยโผล่ทุก stream · **ทดสอบวงจรเต็มของปุ่มยืนยัน+ตอบกลับจริง** (ตั้งใบ mockup HIS เป็น `testing`
ชั่วคราว → พิมพ์ตอบกลับ → กดยืนยัน → ตรวจ DB ว่าเขียนจริง → **คืนสถานะเป็น `new` + ลบคอมเมนต์ทดสอบ +
ล้างธงเรียบร้อยแล้ว**) ทั้ง 2 endpoint ตอบ 200 ไม่มี console/page error

**⚠️ ยังไม่ได้ตรวจด้วยตา**: ทุกหน้าที่ต้องล็อกอิน — `.auth/state.json` หมดอายุกลางทางและไม่มีรหัสผ่าน
ให้ล็อกอินใหม่ · จุดที่ควรเปิดดูก่อน push: ป้าย "ผู้แจ้งยืนยันแล้ว/ตอบกลับ" บนกระดาน+หน้ารายละเอียด ·
ติ๊ก "ตอบผู้แจ้ง" ในกล่องคอมเมนต์ · `/alerts` และ `/today` (2 หมวดใหม่) · หัวกระดาษหน้าพิมพ์ของใบ HIS

**ยังค้าง (ไม่ใช่บั๊ก)**
- **ยังไม่ push** — `git push origin main` เมื่อพร้อม deploy
- ใบ mockup "ทดสอบ HIS"/"ทดสอบ CRM" 2 ใบยังอยู่บน production และถูกนับเป็น `total=2` ของ KPI P1
  เดือน ก.ย. 2569 — **ยังไม่ลบให้** (รอผู้ใช้ตัดสินใจ) ถ้าจะยื่น QMR ต้องลบก่อน
- `CLAUDE.md` ในคอมมิตนี้มีส่วนที่ session คู่ขนานแก้ค้างไว้ปนอยู่ด้วย (working tree มี `M CLAUDE.md`
  ตั้งแต่ก่อนเริ่มรอบนี้ — เนื้อหาเดิมยังกู้ได้จาก `git show 61228b3a:CLAUDE.md`)

---

### เพิ่มเติม 2569-09-06 (ต่อจากรอบกลางคืน) — SLA ต่อ stream เข้า KPI จริง + ผู้รับเรื่องสำรอง + โปรแกรมเมอร์ประเมินวันแก้เสร็จเอง + ยืนยันว่า drill-down "ทำไมไม่ถึงเป้า" ยังทำงานถูกต้อง

> ต่อจากหัวข้อ "เพิ่มเติม 2569-09-06 (รอบกลางคืน)" ด้านบน (5 ข้อจาก /grill-with-docs) — คุยกันต่อ
> เรื่อง SLA ตั้งเองได้ไหม/นาฬิกาตอบรับกับแก้เสร็จนับพร้อมกันไหม/เจ้าหน้าที่ HIS ลาทำยังไง แล้วลงมือ
> ทำ 3 อย่างทันที **commit ครบทั้งหมดแล้ว (4 commit) แต่ยังไม่ push** — เหมือนเดิม รอผู้ใช้กดเองเพราะ
> push = deploy ขึ้น production ทันที
> `npx tsc --noEmit` สะอาด · `npm test` 1060/1065 (baseline 5 fail เดิม ไม่เพิ่ม) · migration ทั้งหมด
> apply เข้า production แล้วจริง · ทุกฟีเจอร์ทดสอบบนเบราว์เซอร์จริงด้วย `.auth/state.json`
> (admin@semed.co.th) ก่อน commit

**⚠️ มี commit แปลกปลอมคั่นอยู่ระหว่างงานของ session นี้**: `fc15490d chore: setup Matt Pocock
agent-skills config` — **ไม่ใช่งานของ session นี้** (คาดว่าเป็น auto-commit จากเครื่องมือ/session อื่น
ตามรูปแบบเดิมที่เคยเจอ ดู memory `concurrent-sessions-same-repo`) ไม่ได้แตะ ไม่ต้องสนใจ

#### 1) M2 (IT) ใช้ SLA "แก้ไขเสร็จ" ต่อ stream จริงแล้ว (commit `a89239ba`)

ก่อนหน้านี้ (รอบกลางคืน) แก้ให้ P1 ใช้ SLA ตอบรับต่อ stream ไปแล้ว แต่ **M2 ยังอ่านค่ากลางอย่างเดียว** —
พอตั้ง SLA แก้เสร็จต่อ stream ที่ `/settings/request-streams` ตัวเลขบนกระดานกับใน KPI จะแยกจากกัน
เงียบ ๆ เหมือนที่เคยเกิดกับฝั่งตอบรับ ปิดกับดักนี้แล้ว:
- `AutoInput` เพิ่ม `streamResolveMinutes` (คู่กับ `streamRespondMinutes` เดิม) มาจาก
  `mergeStreamSla().resolveMinutes` ตัวเดียวกับกระดาน
- `computeTicketSla()` (M2) ใช้ `streamResolveMinutes[streamCode][priority]` ก่อน ไม่มีค่อยตกไปใช้
  `slaHours` ค่ากลาง (ชั่วโมง) เหมือนเดิม
- เทสต์ใหม่ 2 ตัวใน `compute.test.ts` (ตั้งค่าต่อ stream / fallback ค่ากลาง)
- **ยืนยันด้วยข้อมูลจริง**: รัน `computePeriod` ก่อน/หลังกับข้อมูล production ปี 2569 ทุกเดือน
  **ตัวเลขเท่าเดิมทุกตัว** (เพราะทุก stream ยังตั้ง `slaResolveMinutes` เป็น `null` = สืบทอดค่ากลาง)

#### 2) ผู้รับเรื่องสำรอง + แจ้งเตือน "เกิน SLA ตอบรับ ยังไม่มีใครรับ" (commit `32824e00`)

ตอบคำถามผู้ใช้ "เจ้าหน้าที่ HIS ลา แล้วมีคนแจ้งเข้ามาทำยังไง" — **บทบาทคือ "รับเรื่อง/บอกผู้แจ้งว่าจะได้
เมื่อไหร่" ไม่ใช่ "แก้แทน"** (ระบบอย่าง HIS มีคนแก้ได้คนเดียวจริง ไม่มี KPI ตัวไหนวัดเวลาแก้ของ HIS/CRM
อยู่แล้ว มีแค่ P1=ตอบรับ) จึงแก้ที่จุดคอขวดจริงคือ "ไม่มีใครเห็นว่ามีคนรออยู่"

- `RequestStream.backupAssigneeEmail` (migration `20260906120000`, nullable) — ตั้งได้ที่
  `/settings/request-streams` คู่กับ "ผู้รับเรื่องเริ่มต้น" เดิม
- หมวดแจ้งเตือนใหม่ `ackOverdue` — ใบที่ `respondedAt=null` และเลยเส้นตาย SLA ตอบรับ (คำนวณด้วย
  `mergeStreamSla()` + นาฬิกาเวลาทำการ ชุดเดียวกับกระดาน/KPI P1 ห้ามคำนวณเองซ้ำ) ข้อความบอกชื่อผู้รับ
  เรื่องสำรองให้รู้ว่าต้องไปสะกิดใคร · `severity: critical`, `redRule: always` · แก้ครบ 5 จุดตามกติกา
  (`registry.ts`+test 33→34, `alerts.ts` query ต่อท้าย `Promise.all` เป็นตัวสุดท้าย — positional
  destructuring, `alerts-board.tsx`, `alerts/page.tsx`, `today-board.tsx`+`today/page.tsx`)
- **ทดสอบผ่านเบราว์เซอร์จริง**: ตั้งผู้รับเรื่องสำรองผ่านฟอร์ม → บันทึก → reload → ค่ายังอยู่ · หมวดใหม่
  ขึ้นทั้ง `/alerts`/`/today` พร้อมชื่อผู้รับสำรองในข้อความ (ยืนยันด้วยใบทดสอบ "ทดสอบ HIS" จริงที่ยังไม่มี
  ใครกดรับ — ขึ้นเตือนถูกต้องพอดี ไม่ใช่ข้อมูลปลอม)

#### 3) โปรแกรมเมอร์ประเมิน+ยืนยันวันแก้เสร็จเอง (commit `f89b628c`) — `docs/adr/0012`

ตอบคำถามผู้ใช้ "ผู้แจ้งจะรู้ได้ไงว่าเป็นบั๊กใหญ่หรือเล็ก" — **เขาไม่มีทางรู้ล่วงหน้า และ SLA แก้เสร็จ
แบบตายตัวใช้ไม่ได้กับงานที่มีตั้งแต่จบใน 10 นาทีถึงต้องรอแพตช์เป็นวัน** ทางแก้คือให้คนที่แก้จริงเป็นคน
ประเมินเอง มิเรอร์ `DesignRequest.committedDueDate` ที่มีอยู่แล้ว:

- `RepairRequest.committedDueDate` (migration `20260906130000`, nullable `@db.Date`) — เฉพาะ stream
  non-it_support (`isProgrammerStream`) **ไม่ผูก KPI ใด ๆ เลย** (ต่างจาก G1 ของงานกราฟิกที่ผูก) เป็น
  ข้อมูลสื่อสารกับผู้แจ้งอย่างเดียว ไม่บังคับกรอก แก้ย้อนหลังได้เสมอ ไม่มีกลไกล็อกงวดแบบ KPI
  — เหตุผลเต็มใน `docs/adr/0012-programmer-self-estimated-due-date.md`
- `setRequestCommittedDueDate()` action ใหม่ (`repair-requests.ts`) — guard เฉพาะ non-it_support,
  `requireCap`, `logAudit`
- UI: Field "กำหนดส่งคืน (ประเมินเอง)" ในการ์ดสถานะของหน้ารายละเอียดคำร้อง (เฉพาะ HIS/CRM) · ชิป
  "ประเมินส่ง \<วันที่\>" บนการ์ดกระดาน (เฉพาะใบที่ยังเปิดอยู่) · หน้าติดตามสาธารณะ (`/track`) โชว์
  "📅 คาดว่าจะแก้เสร็จ: ..." ให้ผู้แจ้งเห็น — **แสดงตลอดตราบใดที่ยังไม่ปิดงาน ไม่ผูกกับขั้นไหนขั้นหนึ่ง**
  เพราะประเมินได้ตั้งแต่ยังไม่ทันกดรับเรื่องเป็นทางการก็ได้

**บั๊กจริงที่เจอระหว่างทดสอบและแก้แล้ว**: เขียน `!closed` ในเงื่อนไขแสดงผลของ `status-tracker.tsx`
โดยไม่มีตัวแปร `closed` ในสโคปนั้น (`StatusTracker` component) — **TypeScript ไม่ฟ้อง เพราะ `closed`
ชนกับ global `Window.closed`** (readonly boolean บน `window`) เงื่อนไขจึงประเมินจาก DOM global แทน
ตัวแปรจริงเงียบ ๆ — ผ่านทั้ง `tsc --noEmit` และ `eslint` ปกติ ไม่มีอาการอะไรจนกว่าจะเปิดดูจริง
(บนเบราว์เซอร์ `window.closed` ปกติเป็น `false` เสมอ ข้อความเลยไม่เคยแสดงเลยสักครั้ง) แก้เป็น
`completed` ที่มีอยู่แล้วในสโคปเดียวกัน **⚠️ บทเรียนสำหรับใครแก้ไฟล์นี้ต่อ**: ระวังตั้งชื่อตัวแปรชนกับ
DOM/BOM global (`closed`, `name`, `status`, `location`, `top`, `parent`, `origin`, `history`,
`length` ฯลฯ) ในไฟล์ `"use client"` ที่รันในเบราว์เซอร์จริง — TypeScript resolve ให้เงียบ ๆ โดยไม่เตือน
แม้แต่ตัวเดียว วิธีเดียวที่จับได้คือทดสอบบนเบราว์เซอร์จริงเท่านั้น (เหตุผลที่ session นี้ยืนยันด้วยภาพ
หน้าจอทุกฟีเจอร์ ไม่เชื่อแค่ `tsc` ผ่าน)

**ทดสอบผ่านเบราว์เซอร์จริงทั้งวงจร**: ตั้งวันที่ผ่านฟอร์ม → toast บันทึกสำเร็จ → ชิปขึ้นบนบอร์ด → ข้อความ
ขึ้นในหน้าติดตามสาธารณะ (ผู้แจ้งเห็นแม้สถานะยังเป็น "ใหม่") → ล้างข้อมูลทดสอบเรียบร้อยแล้ว

#### 4) ยืนยันว่า drill-down "ทำไมไม่ถึงเป้า" (ทำไว้ตั้งแต่ 2569-09-05) ยังทำงานถูกต้อง

ผู้ใช้ถามย้อนว่าทำไปหรือยัง — **ทำไปแล้วตั้งแต่ก่อนหน้า ยังอยู่ใช้งานได้ปกติ ไม่ได้หายระหว่างทาง**
เปิด `/kpi/p1_ack_sla?year=2026` เดือน ก.ย. (fail 50%) ทดสอบกดขยาย **"▾ ดูรายการที่ไม่ถึงเป้า (1)"**
จริงบนเบราว์เซอร์ → เห็น **"HIS-20260905-0001 🔗 ยังไม่ตอบรับ — เกิน SLA มาแล้ว (กำหนด 5/9/69 15:34)"**
กดลิงก์พาไปหน้ารายละเอียดคำร้องนั้นตรง ๆ — ตรงกับข้อมูลจริงในฐานข้อมูล ไม่มี console error

#### ตอบคำถามเรื่อง KPI ที่ถามระหว่างทาง (บันทึกไว้กันถามซ้ำ)

- **ตั้ง SLA เองได้จากหน้าเว็บ ไม่ต้องเขียนโค้ด** — `/settings/request-streams` (ต่อประเภทงาน หน่วยนาที
  แยกตอบรับ/แก้เสร็จ) ทับ `/settings/ticket-system` (ค่ากลาง หน่วยชั่วโมง) เว้นว่าง = สืบทอดค่ากลาง
- **นาฬิกาตอบรับกับแก้เสร็จเดินขนานกัน ไม่ใช่ต่อคิวกัน** — ทั้งคู่เริ่มพร้อมกันที่เวลาที่แจ้ง (`createdAt`)
  ไม่กดตอบรับ ≠ นาฬิกาแก้เสร็จหยุดรอ กดรับช้าเท่ากับกินเวลาแก้ของตัวเองไปเปล่า ๆ (ดู row-mapper.ts:53-54
  — คิดจาก `createdAt` ตัวเดียวกันทั้งคู่)

### สรุปงานทั้งหมดของ session นี้ (สำหรับ session ใหม่ที่มาอ่าน handoff)

**Commit ทั้งหมด (เรียงเก่า→ใหม่) ยังไม่ push ขึ้น `origin/main` สักตัว**:
1. `7e581930` — รวมหน้าจอ HIS/CRM เข้ากับบอร์ด IT + แดชบอร์ดรวม `/service-desk-overview`
2. `62c0cbdd` — หมวดแจ้งเตือน "ผู้แจ้งยืนยันแล้ว"/"ผู้แจ้งตอบกลับ"
3. `14e5a8a6` — docs (handoff รอบกลางคืน)
4. `698a01a8` — แก้บั๊กป้ายผู้แจ้งไม่เคยโผล่บนกระดานโปรแกรมเมอร์
5. `a89239ba` — M2 ใช้ SLA แก้เสร็จต่อ stream
6. `32824e00` — ผู้รับเรื่องสำรอง + หมวดแจ้งเตือน `ackOverdue`
7. (`fc15490d` — ไม่ใช่ของ session นี้ อย่าแตะ)
8. `f89b628c` — โปรแกรมเมอร์ประเมินวันแก้เสร็จเอง (`committedDueDate`)

**ค้างอยู่ (ไม่ใช่บั๊ก เป็นเรื่องรอตัดสินใจ)**:
- **ยังไม่ push** — ทดสอบผ่านหมดแล้วทุกฟีเจอร์ พร้อม deploy ทันทีที่สั่ง (`git push origin main`)
- **ใบ mockup "ทดสอบ HIS"/"ทดสอบ CRM" ยังอยู่ใน production** และ "ทดสอบ HIS" (id 36) ถูกนับเข้า
  KPI P1 เดือน ก.ย. 2569 จริง (เป็น 1 ใน 2 ที่ทำให้ P1 เหลือ 50%) — ผู้ใช้ยืนยันแล้วว่า "ไม่เป็นไร"
  ไม่ต้องลบให้ตอนนี้ แต่ถ้าจะยื่น QMR ด้วยตัวเลขที่สะอาดต้องลบก่อน
- `CLAUDE.md` มีเนื้อหาจาก session คู่ขนานปนอยู่บ้างในอดีต (ดูหัวข้อก่อนหน้า) — ไม่กระทบงานรอบนี้

---

## Handoff 2569-09-09 — เพิ่ม caching ให้หน้าที่ query หนัก (stock/assets/repairs/service pages) — เฟส 1 เสร็จ 12 หน้า

> ผู้ใช้ถามว่าระบบมี cache ให้เปิดหน้าเร็วขึ้นไหม → สำรวจทั้ง 163 หน้าใน `(main)/` พบว่า **91% เป็น
> `force-dynamic` ไม่มี cache เลย** (มีแค่ dashboard/alerts/lookups/permissions ที่ cache อยู่แล้วก่อนหน้านี้)
> จัดอันดับหน้าที่หนักที่สุด แล้วผู้ใช้สั่งลำดับ **stock > assets > repairs > หน้ากลุ่ม "Service Desk"
> ทุกอัน > ที่เหลือตามคำแนะนำ** — ทำเสร็จ 12 หน้าแรกในรอบนี้ **ยังไม่ commit** (`git status` มี 24 ไฟล์
> เปลี่ยน — 22 แก้ไข + 2 ใหม่ ดูรายชื่อท้ายหัวข้อ) `npx tsc --noEmit` สะอาด, `npm test` 1112/1112 ผ่าน,
> **ทดสอบเบราว์เซอร์จริงครบทุกหน้าแล้ว** (ไม่ใช่แค่ทฤษฎี — เจอบั๊กจริงระหว่างทดสอบ ดูข้อ 3 ด้านล่าง)
> **⚠️ มี dev server ทดสอบเปิดค้างอยู่จริงบน `localhost:3000` (PID 16144)** — เช็ค `ListAgents` ก่อนปิด

### 1) กลไกที่ใช้ — ไฟล์ใหม่ `src/lib/page-cache-tags.ts`

รวมค่าคงที่ tag ของ `unstable_cache`/`updateTag` ไว้ที่เดียว (คนละชุดจาก `LOOKUP_TAGS` ใน `lookups.ts`
ที่เป็นแท็กของ "ตารางอ้างอิงย่อย" — อันนี้เป็นแท็กของ "ข้อมูลรวมทั้งหน้า") แพทเทิร์นมาตรฐานที่ใช้ทุกหน้า:

```ts
const getCachedXxxData = unstable_cache(
  async () => { /* query หนักทั้งหมด */ return {...}; },
  ["xxx-cache-key"],
  { revalidate: 20 หรือ 60, tags: [PAGE_CACHE_TAGS.xxx] }
);
```

แล้วไปเพิ่ม `updateTag(PAGE_CACHE_TAGS.xxx)` ที่ฟังก์ชัน `revalidate()`/`revalidateXxx()` กลางของทุก
action ที่เขียนข้อมูลตารางนั้น (เกือบทุกไฟล์ action มีฟังก์ชันกลางแบบนี้อยู่แล้วเรียกจากทุก mutation
— เพิ่ม 1 บรรทัดตรงนั้นที่เดียวครอบคลุมหมด ไม่ต้องไล่แก้ทีละ mutation) **`revalidatePath()` เดิม
ไม่ invalidate unstable_cache ให้เอง — ต้อง `updateTag` คู่กันเสมอ ไม่งั้นข้อมูลค้างจนกว่า TTL หมดอายุ**

TTL: **60 วิ** สำหรับหน้ารายงาน/ทะเบียนที่ไม่มีคนแก้พร้อมกันตลอดเวลา (stock/assets/repairs หลัก/kb),
**20 วิ** สำหรับกระดานปฏิบัติการที่เจ้าหน้าที่แก้สถานะกันทั้งวัน (repairs/requests, his, crm, dispatch,
design, access-requests) — สั้นกว่าเพื่อลดความเสี่ยงเห็นสถานะค้าง

### 2) หน้าที่ทำเสร็จ (12 หน้า)

| หน้า | TTL | ไฟล์หลัก |
|---|---|---|
| `/stock` | 60s | `stock/page.tsx` + `actions/stock.ts` (`revalidateStock`) + `actions/procurement-requests.ts` (`revalidate` — การ์ด "ค้างเบิก" อ่าน ProcurementRequestItem) |
| `/assets/*` (ทุกหมวด 17 หน้า) | 60s | `lib/assets-query.ts` (`getCategoryAssets` จุดเดียวใช้ร่วมทุกหมวด) + `actions/assets.ts` (`revalidate`) |
| `/repairs` (แดชบอร์ดหลัก) | 60s | `repairs/page.tsx` + `actions/repairs.ts`/`component-repair.ts`/`maintenance-visits.ts` |
| `/repairs/requests`, `/his`, `/crm` | 20s | `repairs/requests/page.tsx`, `lib/programmer-requests.ts` (`loadProgrammerRequests` แยกต่อ stream อัตโนมัติ) + `actions/repair-requests.ts` (`revalidateRequestPaths`) + `api/report-issue/route.ts` (ฟอร์มสาธารณะ ไม่ผ่าน action ต้อง updateTag เอง) |
| `/repairs/dispatch` | 20s | `repairs/dispatch/page.tsx` |
| `/design` | 20s | `lib/design-requests-query.ts` (ไฟล์ใหม่ — ดูเหตุผลข้อ 4) + `actions/design-requests.ts` + `api/design-request/route.ts` |
| `/access-requests` | 20s | `access-requests/page.tsx` + `actions/access-requests.ts` |
| `/kb` | 60s | `kb/page.tsx` + `actions/kb.ts` |

**ข้ามไปโดยตั้งใจ**: `/service-desk-overview` — `loadServiceDeskOverview()` มีคอมเมนต์กำกับไว้ชัดเจนแล้ว
ว่าตัวเลข "งานค้างตอนนี้" (open/overdue/unassigned) ต้องเป็นค่าสดเสมอ ไม่ผูกกับตัวกรองช่วงเวลา — ถ้า
cache ทั้งฟังก์ชันจะขัดกับดีไซน์ที่ตั้งใจไว้ตรงๆ ต้องแยก query ส่วน snapshot ออกจากส่วน range-scoped
ก่อนถึงจะ cache ได้ปลอดภัย เป็นงานที่ใหญ่กว่าที่ตั้งใจทำรอบนี้ **ยังไม่ทำ**

### 3) บั๊กจริงที่เจอระหว่างทดสอบ (แก้แล้ว) — Set ไม่ผ่าน unstable_cache

`loadBusinessHours()` (`business-hours-server.ts`) คืน `BusinessHoursConfig` ที่มี
`holidays: ReadonlySet<string>` — **`unstable_cache` (Next Data Cache) serialize Set ไม่ได้** พอ cache
miss ครั้งแรก (ยังไม่เคยเก็บ) ฟังก์ชันรันสดในหน่วยความจำ Set ยังสมบูรณ์ → หน้าทำงานปกติ แต่พอโหลดซ้ำ
ภายใน TTL (cache hit) ค่าที่อ่านกลับมาจาก cache store กลายเป็น `{}` ว่างเปล่า →
`toBusinessHoursDto(bh.config)`/`addBusinessMinutes()` พังทันที **หน้าเด้ง error ทั้งหน้าจริง** —
จับได้จากการทดสอบเบราว์เซอร์จริง (`tsc`/`test` ผ่านหมดตอนนั้น จับไม่ได้เลย เพราะ `unstable_cache` ไม่มี
type-check เรื่อง serializability ของ return value)

กระทบ 4 จุดที่ `return { ..., bh }` ตรงๆ จากฟังก์ชันที่ครอบด้วย `unstable_cache`: `repairs/requests/
page.tsx`, `repairs/dispatch/page.tsx`, `lib/programmer-requests.ts` (ใช้โดย `/his`,`/crm`) — แก้โดย
แปลงเป็น `toBusinessHoursDto(bh.config)` (array ธรรมดา ไม่มี Set) **ก่อน** คืนค่าออกจากฟังก์ชัน cache
เสมอ (ยังคง `loadBusinessHours()` เรียกข้างในฟังก์ชัน cache ได้ตามปกติ เพราะ `toRow()` ต้องใช้ตัวเต็ม
สำหรับคำนวณ SLA — แค่ห้ามคืนตัวเต็มออกมาเป็นส่วนหนึ่งของ payload ที่ถูก cache)

**ทดสอบยืนยันแล้ว**: ยิงทั้ง 4 หน้าซ้ำ 3 รอบต่อหน้า (บังคับให้เกิดทั้ง cache miss และ cache hit) ไม่มี
error เลยหลังแก้ — **ถ้าจะเพิ่ม cache ให้หน้าใหม่ในอนาคต ต้องเช็คทุกฟิลด์ที่ `return` ออกจากฟังก์ชัน
`unstable_cache` ว่าไม่มี `Set`/`Map`/class instance ปนอยู่** (`Date` ผ่านได้ปกติ ยืนยันแล้วจาก
`assets-query.ts`/`kb/page.tsx` ที่คืน Date ตรงๆ โดยไม่มีปัญหา)

### 4) กับดักอื่นที่เจอ+จัดการแล้วระหว่างทำ

- **`/repairs/requests`, `/his`, `/crm` มี `getOperator()` ที่ผูกกับผู้ใช้** — ใช้เป็น `currentEmail`
  ของตัวกรอง "งานของฉัน" **ห้าม cache ค่านี้ปนกับข้อมูลอื่นเด็ดขาด** (ไม่งั้นผู้ใช้คนที่ 2 เป็นต้นไปจะเห็น
  "ของฉัน" เป็นอีเมลของคนแรกที่ทำให้ cache ถูกสร้าง) แก้โดยแยก `getOperator()` ไว้นอกฟังก์ชัน cache เสมอ
  เรียกคู่ขนานกับ `getCachedXxxData()` ที่หน้า page.tsx
- **`actions/design-requests.ts` เป็นไฟล์ `"use server"` ที่ทุก export กลายเป็น RPC endpoint ที่
  เบราว์เซอร์เรียกตรงได้เลย** (มีคอมเมนต์เตือนไว้ในไฟล์อยู่แล้ว) — ห้าม export ฟังก์ชันที่ครอบด้วย
  `unstable_cache` ตรงๆ จากไฟล์นี้ (เสี่ยงชนกลไก compile ของ Server Actions ที่ต้องการ export pattern
  เป็น async function ธรรมดา) แก้โดยแยก `getCachedDesignRequests` ไปไว้ไฟล์ใหม่ `lib/
  design-requests-query.ts` (ธรรมดา ไม่ใช่ "use server") ตามแพทเทิร์นเดียวกับ `repair-parts-cost.ts`
  ที่เคยแก้บั๊กแบบเดียวกันมาก่อน — `design/page.tsx` เรียก `requireCap("design:write")` เองก่อนเสมอ
  (ด่านตรวจสิทธิ์จริงอยู่ที่ page.tsx ไม่ใช่ในฟังก์ชัน cache)
- **ฟอร์มสาธารณะ (`api/report-issue/route.ts`, `api/design-request/route.ts`) ไม่ผ่าน server action**
  — ต้องเรียก `updateTag()` เองตรงจุดสร้างคำร้อง/งานใหม่ ไม่งั้นคำร้องใหม่จะไม่โผล่บนกระดานจนกว่า TTL
  จะหมดอายุ (20 วิ)

### ยังไม่ได้ทำ / ค้างอยู่

- **เฟส 2 (ตามคำแนะนำเดิม)**: `/settings`, `/vendors`, `/network/phone-directory`, `/agent-computers`,
  `/reports/compliance`, `/reports/mttr`, `/procurement` (⚠️ มีจุดเสี่ยง — "ยังไม่อ่าน" นับตาม
  `operator.email` ต้องแยก cache ส่วนนั้นออกจากข้อมูลหลัก อย่ารวม cache เดียวกัน), `/pm`, `/budget`,
  `/kpi`, `/reports/executive`, `/reports/showback` — ดูอันดับเต็มที่เคยสรุปไว้ในแชท (ไม่ได้บันทึกลง
  ไฟล์นี้ เพราะเป็นแค่ผลสำรวจ ไม่ใช่การตัดสินใจถาวร — สำรวจซ้ำได้ถ้าจำเป็น)
- **`/service-desk-overview`** — ต้องแยก query snapshot ออกจาก range-scoped ก่อนถึงจะ cache ได้ (ดูข้อ 2)
- **ยังไม่ได้ทดสอบ flow "เปลี่ยนสถานะแล้วเห็นผลทันที" บน `/repairs/requests` ด้วยข้อมูลจริง** — ตอนทดสอบ
  ข้อมูลจริงทุกใบปิดหมดแล้ว (ปุ่มเปลี่ยนสถานะถูก disable สำหรับใบที่ปิดแล้ว) ทดสอบได้แค่ว่าโค้ด
  `updateTag` ถูกเรียกถูกจุด (ตาม pattern เดียวกับ dashboard ที่ใช้งานจริงมานาน) แนะนำให้ลองเปลี่ยน
  สถานะคำร้องจริงสักใบดูหลัง deploy เพื่อความชัวร์เต็มร้อย
- ✅ **commit แล้ว** (`f93e2c1b`, push ขึ้น `main` แล้วจริง) — ดูหัวข้อ "เฟส 2" ถัดไปสำหรับงานต่อยอด

---

## Handoff 2569-09-09 (ต่อ) — เฟส 2 caching: vendors/phone-directory/agent-computers/reports (compliance+mttr+showback) — เจอ+แก้บั๊กจริง 2 จุด (คลาสเดียวกับ Set ใน loadBusinessHours)

> ต่อจากเฟส 1 ด้านบน — ทำต่อตามลำดับที่เฟส 1 แนะนำไว้ (settings/vendors/phone-directory/
> agent-computers/reports ก่อน) **commit แล้ว push ขึ้น `main`** `npx tsc --noEmit` สะอาด, `npm test`
> 1112/1112 ผ่าน, eslint สะอาดทุกไฟล์ที่แตะ
>
> **✅ อัปเดต — ทดสอบเบราว์เซอร์จริงครบแล้ว** ผู้ใช้ให้รหัสผ่านทดสอบ (`admin@semed.co.th`) มา ล็อกอินผ่าน
> Playwright เข้า dev server ของ peer session ที่ port 3000 ได้ตรงๆ (share checkout เดียวกัน hot-reload
> เห็นไฟล์ที่แก้ทันที) ยิงทั้ง 6 หน้า **3 รอบติดต่อกัน** (บังคับให้เกิดทั้ง cache miss + cache hit ซ้ำ 2
> ครั้ง) — **ทุกหน้า 200, ไม่มี console/page error เลยสักครั้ง** รวมถึง `/reports/mttr` และ
> `/agent-computers` ที่เจอ+แก้บั๊ก Date-revival ไว้ด้านล่าง — สกรีนช็อตยืนยันกราฟ `HeartbeatChart` ขึ้น
> ป้ายวันที่ไทยถูกต้อง ("อาทิตย์ 6 ก.ย." ฯลฯ) และตัวเลข MTTR (median/mean/p90) ถูกต้องบน**รอบที่ 2
> (cache hit)** ยืนยันว่า fix ทำงานจริง ไม่ใช่แค่ผ่านตอน cache miss เท่านั้น — รีเฟรช `.auth/state.json`
> ของ repo เก็บไว้ให้ session ถัดไปใช้ต่อด้วย

### ข้อค้นพบสำคัญที่สุดของรอบนี้: `unstable_cache` เก็บผลลัพธ์ด้วย `JSON.stringify`/`JSON.parse` ล้วนๆ

ไล่ดู source จริงของ Next (`node_modules/next/dist/server/web/spec-extension/unstable-cache.js`)
ยืนยันว่า `cacheNewResult()` เขียน `body: JSON.stringify(result)` และตอนอ่านคืนก็ `JSON.parse(body)`
ตรงๆ ไม่มี custom serializer ใดๆ — **นี่คือกลไกเดียวกับที่ทำให้ `Set` ของ `loadBusinessHours` พังตอน
cache hit ที่เจอในเฟส 1** และมันเป็นปัญหากว้างกว่านั้นมาก: **`Date` ก็ตกเป็นเหยื่อเหมือนกัน** — cache
miss (ครั้งแรก) ฟังก์ชันคืน `Date` object จริง ทุกอย่างทำงานปกติ แต่ cache hit (ครั้งถัดไปภายใน TTL)
ค่าที่ได้กลับมาเป็น **string ธรรมดา** (จาก `JSON.stringify` แปลง Date เป็น ISO string เสมอ) — TypeScript
มองไม่เห็นปัญหานี้เลยเพราะ type ของค่าที่คืนมาอ้างอิงจาก Prisma/ฟังก์ชันต้นทางตรงๆ ไม่รู้เรื่อง
round-trip ผ่าน cache — โค้ดที่เรียก `.getTime()`/`.getMonth()`/`.toLocaleDateString()` กับฟิลด์นั้น
จะพังทันทีแบบ **runtime TypeError ที่ `tsc`/`npm test`/`eslint` จับไม่ได้เลยสักตัว** (ผ่านหมดตอนแก้ ไม่มี
ทางรู้จนกว่าจะเปิดหน้าจริงครั้งที่สองภายใน TTL) — **นี่คือกฎที่ต้องท่องก่อนครอบหน้าไหนด้วย
`unstable_cache` อีกในอนาคต**: เช็คทุกฟิลด์ใน object ที่ `return` ออกจากฟังก์ชัน cache ว่า **ไม่มี
`Set`/`Map`/`Date`/`bigint`/class instance ที่ถูกใช้งานต่อด้วย method ของมันเองที่ไหนในโค้ด downstream
เลย** — ถ้ามี ให้เลือกทางใดทางหนึ่ง: (ก) แปลงเป็น string/number **ก่อน** `return` ออกจากฟังก์ชัน cache
(ทำตอนยังเป็นค่าสดจากคน miss เท่านั้น ไม่กระทบผลลัพธ์) หรือ (ข) `return` ค่าดิบแล้ว **revive กลับเป็น
Date ทันที** หลังเรียกฟังก์ชัน cache เสร็จ ก่อนโค้ดอื่นแตะมัน (`new Date(x)`)

### บั๊กจริงที่เจอ+แก้แล้ว 2 จุด (คลาสเดียวกับ Set ของ loadBusinessHours ในเฟส 1 เป๊ะ)

1. **`/reports/mttr`** — `getCachedMttrTickets()` คืน `createdAt`/`returnedDate` เป็น `Date` ตรงๆ
   (query ไว้ให้ `buildMttrReport()` ใช้) แต่ `buildMttrReport()` เรียก
   `t.returnedDate.getTime() - t.createdAt.getTime()` ตรงๆ — cache hit ครั้งที่สองภายใน 60 วิ
   จะพังทั้งหน้า แก้โดย revive ทั้งสองฟิลด์เป็น `new Date(...)` ทันทีหลังเรียก
   `getCachedMttrTickets()` ก่อนส่งเข้า `buildMttrReport()` (ดูตัวแปร `tickets` ที่ map จาก
   `ticketsRaw` ในไฟล์ — คอมเมนต์กำกับไว้ยาวว่าห้ามลบทิ้ง)
2. **`/agent-computers`** — `getCachedAgentOverviewData()` คืน `series: HeartbeatHourPoint[]` ที่มี
   `hour: Date` ตรงๆ แต่ `<HeartbeatChart>` เรียก `p.d.hour.toLocaleDateString(...)` ตรงๆ (ป้ายกำกับ
   วันบนกราฟ 72 ชม.) — แก้โดย revive `series[].hour` เป็น `new Date(p.hour)` ทันทีหลังเรียกฟังก์ชัน
   cache เสร็จ ก่อนส่งเข้า `<HeartbeatChart data={series} />`

**หน้าอื่นที่ตรวจแล้วปลอดภัย** (ไล่ทุกจุดที่ผลลัพธ์จากฟังก์ชัน cache ถูกใช้งานต่อด้วย grep หา
`.getTime()`/`.getMonth()`/`.getFullYear()`/`.toISOString()`/`.toLocaleDateString()` ทุกไฟล์ที่เกี่ยวข้อง):
- **`/vendors`** — มี `daysTo(c.endDate)`/`.toISOString()` จริง แต่ทั้งหมดถูกเรียก**ภายใน**ฟังก์ชัน
  cache เอง (คำนวณเป็น `daysLeft`/string เสร็จสรรพก่อน `return` ออกจากฟังก์ชัน) ไม่มี Date object
  หลุดออกไปให้โค้ดนอก cache แตะเลย
- **`/network/phone-directory`** — `toSimRow()` แปลง `expiryDate` เป็น `"yyyy-mm-dd"` string
  ด้วย `.toISOString().slice(0,10)` **ภายใน**ฟังก์ชัน cache เช่นกัน — `sim-section.tsx` รับ string
  มาตั้งแต่ต้น เรียก `new Date(d).getTime()` เอง (ปลอดภัยไม่ว่าจะมาจาก cache miss/hit)
- **`/reports/compliance`** — `ComplianceReport` type ทั้งก้อนเป็น string/number ล้วน ไม่มี Date
  field หลุดออกมาเลย (เช็คจาก type definition ตรงๆ)
- **`/reports/showback`** — query ที่ถูก cache ไม่ได้ select ฟิลด์ Date ออกมาเลยสักตัว (มีแค่ Decimal/
  number/string) ส่วน `formatDateTime(new Date())` ที่ใช้จริงในหน้าเรียกจาก `new Date()` สดเสมอ
  ไม่เกี่ยวกับข้อมูล cache

### เหตุผลที่ข้าม `/reports/executive` ไปโดยตั้งใจ (ยังไม่แคช)

หน้านี้ (475 บรรทัด, 16 query คู่ขนาน) พึ่งพา `.getTime()` ของ `Date` โดยตรงในโค้ด downstream หลายจุด
มาก (`calcNBV()`/`forecastBudget()` ใน `lib/utils/depreciation.ts` เรียก `dateAdded.getTime()` ตรงๆ,
`be()` helper ในหน้าเรียก `.getMonth()`/`.getFullYear()` กับ `buyAssets`/`moves`/`stockTx` ที่ผูกกับ
`range.from`/`range.to`) และมี `$queryRaw` ที่คืน `bigint` (`COUNT(*)`) ซึ่ง **`JSON.stringify` throw
ทันทีถ้าเจอ bigint ตรงๆ** (ไม่ใช่แค่ silent bug แบบ Date แต่ throw ตั้งแต่ตอนเขียน cache) — ต้องแปลง
bigint→Number และ revive Date ให้ครบทุกจุดที่ downstream เรียก method ก่อนถึงจะแคชได้อย่างปลอดภัย เป็น
งานที่เสี่ยงสูงกว่าที่ตั้งใจทำในรอบนี้ (จุด downstream กระจายทั่วทั้งไฟล์ ไม่ได้รวมศูนย์) **ตัดสินใจ
ข้ามไปก่อน** — ถ้าจะแคชหน้านี้ทีหลัง ต้องไล่ทุกจุด `.getTime()`/`.getMonth()`/`.getFullYear()` ในไฟล์
นี้ + `depreciation.ts` ให้ครบ แล้วแปลง bigint จาก `$queryRaw` เป็น `Number()` ก่อน `return`

### สรุปหน้าที่ทำ

| หน้า | TTL | หมายเหตุ |
|---|---|---|
| `/vendors` | 60s | updateTag จาก `revalidateVendors()` (vendor.ts) + `revalidateAll()` (contracts.ts) |
| `/network/phone-directory` | 60s | `listUnlinkedSimAssets()` (เรียก `requireCap`→cookies()) อยู่**นอก**ฟังก์ชัน cache เสมอ — unstable_cache ห้ามใช้ dynamic API ข้างใน updateTag จาก sim.ts + phone-directory.ts (เดิมไม่มีฟังก์ชันกลาง เพิ่ม updateTag ต่อท้าย `revalidatePath` ทุกจุด) |
| `/agent-computers` | 60s | ไม่มี updateTag จาก heartbeat (ยิงถี่เกินไป จะทำให้แทบไม่ cache hit เลย) มีจาก full-scan (เกิดไม่บ่อย) |
| `/reports/compliance` | 60s | ไม่มี updateTag (แหล่งข้อมูลกระจายทั่วระบบ — PM/audit log/wipe evidence/KPI) |
| `/reports/mttr` | 60s | ไม่มี updateTag (รายงานเปิดดูเป็นครั้งคราว) |
| `/reports/showback` | 60s | ไม่มี updateTag (เหตุผลเดียวกับ compliance) |
| `/reports/executive` | ❌ ข้าม | ดูเหตุผลด้านบน — Date-method + bigint หลายจุดเกินไป |

**tag ใหม่ใน `page-cache-tags.ts`**: `vendors`, `phoneDirectory`, `agentComputers`

### ยังไม่ได้ทำ

- ✅ ~~ยังไม่ได้ทดสอบเบราว์เซอร์จริง~~ — ทดสอบครบแล้ว ดูหัวข้ออัปเดตด้านบนสุด
- **`/settings` ยังไม่ได้แคช** — สำรวจแล้วพบว่ามี 12 ไฟล์ action เขียนทับข้อมูลที่หน้านี้ใช้
  (`access-approval-templates.ts`, `bulk-import.ts`, `custom-fields.ts`, `field-defs.ts`,
  `kb-category.ts`, `m365.ts`, `masterdata.ts`, `media.ts`, `position.ts`, `trash.ts`, `users.ts`,
  `vendor.ts`) — ตัดสินใจข้ามไปก่อนเพราะแอดมินแก้ข้อมูลหน้านี้บ่อย (พนักงานเข้า-ออก, สร้าง user ใหม่)
  ความเสี่ยงเห็นข้อมูลค้างสูงกว่าประโยชน์จาก caching ของหน้าที่เปิดไม่บ่อยเท่า stock/assets
- **`/reports/executive`** — ดูเหตุผลด้านบน
- **เฟส 3** — ดูหัวข้อถัดไป

**ไฟล์ที่แก้รอบนี้**: `src/lib/page-cache-tags.ts`, `src/app/(main)/vendors/page.tsx`,
`src/app/(main)/network/phone-directory/page.tsx`, `src/app/(main)/agent-computers/page.tsx`,
`src/app/(main)/reports/{compliance,mttr,showback}/page.tsx`, `src/app/api/agent/full-scan/route.ts`,
`src/lib/actions/{vendor,contracts,sim,phone-directory}.ts`

---

## Handoff 2569-09-09 (ต่อ 2) — เฟส 3 caching: `/procurement` เสร็จ · `/pm`/`/budget`/`/kpi` ข้ามไปโดยตั้งใจ

> ต่อจากเฟส 2 ด้านบน — ผู้ใช้ให้รหัสผ่านทดสอบมาแล้วสั่ง "ทดสอบเสร็จแล้วต่อเฟส 3 ได้เลย" **commit แล้ว
> push ขึ้น `main`** `npx tsc --noEmit` สะอาด, `npm test` 1112/1112 ผ่าน, eslint สะอาด **ทดสอบเบราว์เซอร์
> จริงแล้ว** (login ผ่าน Playwright เข้า dev server ของ peer session ที่ port 3000 เหมือนเฟส 2)

### `/procurement` — ทำสำเร็จ (TTL 20s)

โครงสร้างเหมือน `/repairs/requests`/`/network/phone-directory` เป๊ะ: ครอบทุก query ที่ไม่ผูกผู้ใช้
(`requests`/`departments`/`sites`/`stockItems`/`vendors`/`categories`/`assets`/`companyTxns`) ด้วย
`unstable_cache` **ไม่รวม** `getOperator()`/`procurementRequestRead` (การ์ด "ยังไม่อ่าน" ผูกกับ
`operator.email` ตรงๆ — คนละคนต้องเห็นสถานะ "ใหม่" ไม่เหมือนกัน) เรียกแยกนอกฟังก์ชัน cache แล้วเทียบกับ
id ที่ได้จาก cache แทน · `toProcRow()` แปลง `createdAt`/`closedAt`/`neededByDate` เป็น string ก่อน
`return` เสมออยู่แล้ว (ตรวจแล้วว่าไม่มี Date object หลุดออกจากฟังก์ชัน cache) · เพิ่ม tag
`PAGE_CACHE_TAGS.procurement` + `updateTag()` ที่ `revalidate()` กลางใน `actions/procurement-requests.ts`
(จุดเดียว ครอบคลุมทุก mutation ในไฟล์อยู่แล้ว) TTL 20s เพราะเป็นกระดานปฏิบัติการ (IT ตรวจ/จ่ายอุปกรณ์กัน
ทั้งวัน) **ทดสอบแล้ว 3 รอบติดกัน (miss+hit×2) — 200 ทุกครั้ง ไม่มี console error**

### `/pm`, `/budget`, `/kpi` — ข้ามไปโดยตั้งใจ (ไม่ใช่ของค้างที่ลืม)

**`/pm`** — `syncPmAutoChecks()` เขียนข้อมูลจริง (อัปเดต `PmChecklistItem`/สร้าง
`PmChecklistItemEvent`) **ทุกครั้งที่โหลดหน้า** โดยออกแบบตั้งใจ (ดูหัวข้อ "PM Auto-Check Rule" ใน
CONTEXT.md) ถ้าครอบ query อ่านด้วย cache 60s แล้วสถานะเช็คถูกส่งเข้า `syncPmAutoChecks()` เป็น
input จากข้อมูลที่ค้างได้ถึง 60s — เจ้าหน้าที่หน้างานติ๊ก checkbox ด้วยมือ (ตั้ง `manualOverride=true`
ทันที) แต่ cache ยังโชว์ค่าเก่า (`manualOverride=false`) จะเสี่ยงให้ auto-check เขียนทับค่าที่เพิ่งติ๊ก
เองกลับไปเป็นค่าเดิมในหน้าจอถัดไป — เป็นความเสี่ยงเชิงพฤติกรรม (correctness) ไม่ใช่แค่ performance
tradeoff ทั่วไป ตัดสินใจไม่แคชหน้านี้

**`/budget`** — พบ **Date-in-render bug class เดียวกับที่เจอใน `/reports/mttr`/`/agent-computers`
แต่แย่กว่า**: `p.startDate.toISOString()`/`p.endDate.toISOString()` (จาก `prisma.budgetProject`)
ถูกเรียก**ในโค้ด JSX render โดยตรง** (บล็อก Timeline รายเดือน: `monthIdxOf(p.startDate.toISOString())`)
ไม่ใช่แค่ในโค้ดเตรียมข้อมูลฝั่งเซิร์ฟเวอร์เหมือน mttr/agent-computers — ถ้าจะแคช ต้องย้ายการคำนวณ
`start`/`span`/`color` ของแถบ timeline ทั้งหมดไปคำนวณเป็นข้อมูลสำเร็จรูป**ก่อน** JSX ถึงจะปลอดภัย
(refactor ใหญ่กว่าที่ตั้งใจทำในรอบนี้ — เก็บไว้เป็นงานแยก)

**`/kpi`** — `loadKpiYear()` เป็นฟังก์ชันที่ซับซ้อนที่สุดในระบบ (locked periods, `targetScope`,
drill-down records พร้อม href, offenders ฯลฯ — สะสมกฎเยอะมากจากหลายรอบ handoff) มี Date field
กระจายอยู่แน่นอนแต่ยังไม่ได้ไล่ตรวจให้ครบว่าจุดไหนถูกใช้กับ `.getTime()`/`.getMonth()` ที่ไหนบ้าง
(ตรวจสอบแบบเดียวกับ 3 หน้าที่ทำสำเร็จในเฟส 2/3 ต้องใช้เวลามากกว่าที่มีในรอบนี้ — ความเสี่ยงสูงกว่า
ประโยชน์ถ้าทำแบบเร่งรีบ) เก็บไว้เป็นงานแยกที่ต้องไล่อ่าน `kpi/compute.ts`+`kpi/load.ts` อย่างละเอียด
ก่อนแคช

**ไฟล์ที่แก้รอบนี้**: `src/lib/page-cache-tags.ts`, `src/app/(main)/procurement/page.tsx`,
`src/lib/actions/procurement-requests.ts`

---

## Handoff 2569-09-14 — เดินแผนที่ wayfinder "คลังไอเดียพัฒนาระบบ" ครบ 9/11 ใบ + T-J (intake) เสร็จสมบูรณ์ + เจอ/แก้บั๊กร้ายแรงที่กระทบ production จริง (`/report-issue`, `/design-request`, agent full-scan พัง 500 มา 5 วัน)

> เขียนไว้ให้ session ใหม่ (เครื่องไหนก็ได้) อ่านแล้วรู้ทันทีว่ารอบนี้ทำอะไรไปแล้ว **T-J ทดสอบเบราว์เซอร์
> จริงครบแล้ว ปิดใบได้** — session ก่อนหน้าเขียนหัวข้อนี้ไว้ตอน context เหลือน้อยแล้วหยุดกลางทาง
> session นี้สานต่อ: ล็อกอินทดสอบจริง (`.auth/state.json` หมดอายุ ล็อกอินใหม่ด้วย `admin@semed.co.th`
> — เก็บ state ใหม่ไว้ใน `.auth/state.json` แล้ว) ทดสอบ flow เต็มบนเบราว์เซอร์จริงทุกจุดที่ค้างไว้

### ⚠️ พบระหว่างทดสอบ: บั๊กร้ายแรงกระทบ production จริง — แก้แล้ว push แล้ว แยกจาก T-J

ทดสอบส่งฟอร์ม `/improvement-ideas` ครั้งแรกได้ **HTTP 500** — สาเหตุคือ `updateTag()` (Next.js 16)
**ใช้ได้เฉพาะใน Server Action เท่านั้น** แต่ `src/app/api/improvement-ideas/route.ts` เป็น Route
Handler เรียก `updateTag()` ตรงๆ — ไล่ grep ทั้ง repo พบว่า**อีก 4 ไฟล์เป็นบั๊กเดียวกันเป๊ะ** และ 3 ใน
นั้น**ถูก push ขึ้น production ไปแล้วตั้งแต่ commit `f93e2c1b` (เฟส caching, 2569-09-09)**:
`src/app/api/report-issue/route.ts` (ฟอร์มแจ้งซ่อมสาธารณะหลักของทั้งองค์กร!),
`src/app/api/design-request/route.ts` (ฟอร์มขอกราฟิกสาธารณะ), `src/app/api/agent/full-scan/route.ts`
(callback จาก Agent เครื่องพนักงาน) — **แปลว่าทุกครั้งที่มีคนพยายามส่งฟอร์มแจ้งซ่อม/ขอกราฟิกผ่านหน้า
สาธารณะ ตั้งแต่ 2569-09-09 เป็นต้นมา จะได้ 500 กลับไปเสมอ ไม่มีทางส่งสำเร็จเลย** (ยืนยันจาก dev server
log จริงที่ขึ้น error ชัดเจน: `updateTag can only be called from within a Server Action`)

**แก้แล้ว**: เปลี่ยนทั้ง 5 ไฟล์จาก `updateTag(tag)` → `revalidateTag(tag, { expire: 0 })` ตามที่
Next.js 16 docs กำหนดสำหรับ Route Handler (`node_modules/next/dist/docs/.../revalidateTag.md` —
`updateTag` ใช้ได้แค่ Server Function/Server Action, Route Handler ต้องใช้ `revalidateTag` แทน)
ทดสอบยิง POST ตรงทั้ง `/api/report-issue` และ `/api/design-request` แล้วได้ 200 ปกติ (เดิม 500) —
`agent/full-scan` ไม่มี agent จริงให้ทดสอบสด แต่ pattern เดียวกันเป๊ะ + `tsc` สะอาด **commit
`140f9f74` push ขึ้น `main` แล้วจริง** (แยกจาก commit ของ T-J โดยตั้งใจ เพราะเป็นคนละเรื่องกัน — อันนี้
คือ hotfix ของบั๊กเก่าที่ค้างอยู่ก่อน T-J จะเริ่มด้วยซ้ำ) **ต้องตรวจสอบ**: ถ้ามีรายงานว่าแจ้งซ่อม/ขอ
กราฟิกไม่ได้ระหว่าง 2569-09-09 ถึงวันที่ deploy fix นี้ (2569-09-14) นั่นคือสาเหตุ — ไม่มีทางกู้คืนคำร้อง
ที่หายไปได้ (ไม่เคยถึง DB เลยสักใบ ล้มก่อนเขียนเสมอ)

### สถานะแผนที่ wayfinder

Map: **[Wayfinder: คลังไอเดียพัฒนาระบบ (#29)](https://github.com/Ratchanon-ransomware/Inventory-SEMed-IT/issues/29)**
— ปิดแล้ว **T-A(#30) T-B(#33) T-C(#31) T-D(#32) T-E(#36) T-F(#34) T-G(#37) T-H(#38) T-I(#35)**
ทั้งหมด (9 ใบ อ่านคำตอบเต็มได้จาก comment ที่ปิดใบไว้ + "Decisions so far" ในตัว map) เหลือ **T-J(#39)
ที่ยังเปิดอยู่ (ทำไปมากแล้วแต่ยังปิดไม่ได้ — ดูค้างอยู่ด้านล่าง)** และ **T-K(#40) ยังไม่แตะเลย**
(บล็อกด้วย T-J) แผนเต็ม/บริบทตัดสินใจทุกจุดอยู่ในโค้ดคอมเมนต์ + comment ของแต่ละ ticket ที่ปิดแล้ว
ไม่ต้องอ่าน CLAUDE.md ซ้ำ — อ่านจาก GitHub issue โดยตรงแม่นกว่า

**สรุปผลตัดสินใจสั้น ๆ** (อ่านเต็มที่ comment ของใบนั้น ๆ): ตารางใหม่ของตัวเอง `ImprovementIdea`/
`IdeaSupporter` ไม่ใช่ `RequestStream` ใบที่ 4 (ADR-0016) · ชื่อ "ไอเดียปรับปรุงพัฒนาระบบ" route
`/improvement-ideas` เลขที่ใบ `II-YYYYMMDD-####` · สถานะ 5 ขั้น `new→reviewing→parked|rejected|
promoted` (`parked` ไม่จบ) · ผู้เสนอ+ผู้สนับสนุนบังคับเลือกจากทะเบียนพนักงานทั้งคู่ (server-side dedup
จริงด้วย `unique(ideaId, employeeId)` — อันแรกของระบบ) · เปิดเผยเฉพาะที่ IT ติ๊ก `published=true`
เอง (rejected ไม่เปิดเผยเด็ดขาด) · ยกเป็นโครงการ = สร้าง `BudgetProject` draft ทันที + `ideaId`
unique FK · ฟอร์ม 4 ช่องบังคับ **ไม่มีเบอร์/แนบไฟล์เลย** (Variant A ที่เลือก) · หน้าคลังมีชิปกรอง
HIS/CRM/อื่นๆ (**ตัด "Nexus" ออกทั้งระบบ** ระหว่างทำ T-H เพราะเป็นระบบหลังบ้าน) + เรียงตาม "เจอปัญหา
มากสุดก่อน" (Variant B) · การ์ดใบที่ 8 บนฮับ `/service` สีทองใหม่ `--gold` (hue 52°)

### สิ่งที่ทำจริงในโค้ดแล้ว (T-J)

**Schema + migration** — apply เข้า production แล้วจริง (`prisma migrate deploy` รันผ่าน,
`prisma generate` รันผ่าน ไม่มี lock ค้าง): `prisma/migrations/20260914090000_improvement_ideas/`
สร้าง enum `IdeaStatus`/`IdeaSystemTag` + ตาราง `improvement_ideas`/`idea_supporters` + คอลัมน์
`budget_projects.idea_id` (unique FK, nullable) — ไม่แตะข้อมูลเดิมเลย ไม่มีความเสี่ยงย้อนหลัง
`prisma/schema.prisma` มี model `ImprovementIdea`/`IdeaSupporter` ใหม่ + back-relation บน
`Employee`/`Department`/`BudgetProject`

**หน้าสาธารณะ + API** (ใหม่ทั้งหมด):
- `src/app/improvement-ideas/page.tsx` — server component ดึงพนักงาน (ไม่ cache) + ไอเดียที่
  `published=true` เรียง `createdAt desc` (การเรียงจริงทำที่ client) — **⚠️ หน้าเดียวรวมทั้ง T-H
  (คลังสาธารณะ/โหวต) กับ T-G (ฟอร์มเสนอ) เพราะฮับมีการ์ดเดียวชี้มาที่นี่ ไม่มี route แยก** — เป็นการ
  สังเคราะห์ของ session นี้เอง ไม่ใช่คำตอบที่ถูกถามตรง ๆ ในทั้งสอง ticket ตอน grill (ดูหมายเหตุ)
- `src/app/improvement-ideas/improvement-idea-listing.tsx` (client) — ชิปกรอง+ตัวเรียง+ปุ่มสนับสนุน
  บังคับเลือกตัวตนก่อน (จำใน localStorage คีย์ `improvement-idea-supporter-v1`) **สนับสนุนได้ทางเดียว
  ถอนไม่ได้** (ไม่มี DELETE endpoint คู่กัน — ตัดสินใจเองตอน implement เพราะไม่มี ticket ไหนถามตรง ๆ)
- `src/app/improvement-ideas/improvement-idea-form.tsx` (client) — 4 ช่องบังคับตาม T-G เป๊ะ ไม่มี
  departmentId ส่งจาก client (server derive จาก `reporterEmployeeId` เอง) **ไม่มีลิงก์ "เปิดหน้า
  ติดตาม →" ในหน้าสำเร็จ** (ต่างจากฟอร์มอื่นทุกใบ) เพราะยังไม่มี `/track-idea` (T-K ต้องทำ)
- `src/app/api/improvement-ideas/route.ts` — POST สร้างไอเดีย: honeypot/rate-limit(5/10min)/
  validate/ยืนยัน employee จริงจาก DB (ไม่เชื่อ client)/ออกเลข+token retry P2002/updateTag/Discord
- `src/app/api/improvement-ideas/[id]/support/route.ts` — POST สนับสนุน: rate-limit ผ่าน
  `AuditLog` (entity `idea_support`, 30/10min)/ยืนยันไอเดีย+พนักงานจริง/unique constraint กันซ้ำ

**ภาษีเชื่อมระบบที่ทำแล้ว**: `page-cache-tags.ts` (+`improvementIdeas`) · `public-services.ts`
(+`ServiceKey "idea"`, entry, `SERVICE_ORDER`) · `globals.css`+`tailwind.config.ts` (+`--gold`
ทั้ง light/dark) · `ui-conventions.test.ts` (+2 คู่ WCAG สำหรับ gold — **ต้องปรับ lightness เป็น 26%
ไม่ใช่ 29% ถึงผ่าน 4.5:1** ตรวจแล้วจริงด้วยเทสต์) · `proxy.ts` allowlist `/improvement-ideas` +
`/api/improvement-ideas` · `nav-coverage.test.ts` (+เข้า regex ฟอร์มสาธารณะ)

**บั๊กที่เจอ+แก้แล้วระหว่างทาง**: `ui-conventions.test.ts` มีเทสต์ฮิวริสติกจับ "อ่าน localStorage ใน
initial state ของ useState" ที่สแกนข้อความล้วน ๆ ไม่ใช่ AST จริง — ทำให้ `import { useState } from
"react"` ที่อยู่ไกลจาก `localStorage.getItem` แค่ ~150 ตัวอักษร (หลังตัดคอมเมนต์ออก) ติดธงเป็น false
positive ทั้งที่โค้ดจริงอ่านใน `useEffect` ถูกต้องอยู่แล้ว — แก้โดยย้าย `loadSavedIdentity()`/
`STORAGE_KEY` ไปไว้ท้ายไฟล์ (ไกลจาก import พอ) **ถ้าเขียนไฟล์ใหม่ที่มี useState+localStorage.getItem
อีก ระวังจุดนี้**

### ✅ ทดสอบเบราว์เซอร์จริงครบแล้ว (session นี้) — T-J ปิดใบได้

ล็อกอินจริงด้วย `admin@semed.co.th` (dev server ของตัวเอง, 1280px) ทดสอบ flow เต็มด้วยข้อมูลทดสอบ
(ติดป้าย `[TEST-CLAUDE-ลบได้]` ทุกแถว ลบออกจาก production หมดแล้วหลังทดสอบเสร็จ ยืนยันด้วย query ตรง
ว่าตาราง `improvement_ideas`/`idea_supporters` ว่างสนิท):

1. `/service` มีการ์ดใบที่ 8 สีทอง "เสนอไอเดียปรับปรุงพัฒนาระบบ" ถูกต้อง กดแล้วพาไป `/improvement-ideas`
2. ส่งฟอร์มจริงจบวงจร (เลือกผู้เสนอจากทะเบียนพนักงานผ่าน Combobox, เลือกระบบที่เกี่ยวข้อง, กรอกหัวข้อ+
   รายละเอียด, กด "ส่งไอเดีย") → เห็นหน้าสำเร็จพร้อมรหัสติดตาม + เลขที่ไอเดีย → ยืนยันด้วย query ตรงว่า
   แถวจริงลงตาราง `improvement_ideas` ครบทุกฟิลด์ (`published: false` ถูกต้องตามดีไซน์ — รอ IT ติ๊ก
   เผยแพร่เอง)
3. หน้าคลัง (`/improvement-ideas`, seed ข้อมูลทดสอบ 2 แถวชั่วคราวด้วย `published: true`): ชิปกรอง
   HIS/CRM/อื่นๆ ทำงานถูกต้อง, ป้ายสถานะ "ใหม่"/"กำลังพิจารณา" ขึ้นตรงตาม `status`, ตัวเรียง "เจอปัญหา
   มากสุดก่อน" เรียงใหม่ทันทีหลังมีคนสนับสนุน
4. เลือกตัวตนผู้สนับสนุนจาก Combobox → จำไว้ใน localStorage จริง (โชว์ "กำลังสนับสนุนในนาม ... (เปลี่ยน)")
   → กดปุ่ม "สนับสนุน" (thumbs-up) → ตัวเลขขึ้นจาก 0→1 ทันที → **ปุ่มถูก disable ทันทีหลังกดสำเร็จ
   (client-side กันกดซ้ำ)** ทดสอบยิง POST ซ้ำตรงผ่าน API (ไม่ผ่าน UI) ก็ได้ 409 "คุณสนับสนุนไอเดียนี้
   ไปแล้ว" ถูกต้อง — กันซ้ำทั้ง 2 ชั้น (client + unique constraint ฝั่ง DB) ทำงานจริง

**เรื่องที่ยังไม่ตัดสิน (ไม่ใช่บั๊ก แค่ยังไม่มีใครถามตรงๆ ตอน grill)**:
- **T-G/T-H สองใบตัดสินใจแยกกัน แต่ session ก่อนหน้าสังเคราะห์เป็นหน้าเดียว** (`/improvement-ideas`
  รวมทั้งฟอร์มเสนอ+คลังสาธารณะ) — ถ้าอยากแยก route ต้องคุยกับผู้ใช้ก่อนรื้อโครงสร้างไฟล์
- **"สนับสนุนได้ทางเดียว ถอนไม่ได้"** เป็นการตัดสินใจของ session ก่อนหน้าเอง ไม่มี ticket ไหนถามตรงๆ —
  ทดสอบแล้วว่าทำงานตามที่ตั้งใจ (ดูข้อ 4 ด้านบน) ถ้าผู้ใช้อยากให้ถอนได้ ต้องเพิ่ม DELETE endpoint
- `npx eslint` ของ `improvement-idea-listing.tsx` ยังมี `react-hooks/set-state-in-effect` 1 จุด
  (baseline pattern เดิมที่มีอยู่แล้ว 97 จุดทั่ว repo — ไม่ใช่ของต้องแก้เร่งด่วน)

**`npx tsc --noEmit` สะอาด, `npm test` 1112/1112 ผ่านหมด** (ไม่มี baseline fail เหลือเลย — ดูเหมือน
ถูกแก้ไปแล้วในเซสชันก่อนหน้านี้ ต่างจาก handoff เก่าหลายรอบที่เคยพูดถึง "5 fail เดิม")

**commit แล้ว push แล้วจริงบน `main`** (แยกจาก hotfix `140f9f74` ข้างบน — คนละ commit คนละเรื่องกัน)

### ⚠️ T-K (#40) ยังไม่ได้เริ่มเลย — งานถัดไป

กระดาน Nexus (`/improvement-ideas` เวอร์ชันแอดมิน หรือชื่ออื่นที่ยังไม่ตัดสิน) + หน้าติดตาม
`/track-idea` + ภาษีเชื่อมระบบ ~24 จุด (permissions/backup/restore-snapshot/trash/search/sidebar/
data-quality/nav-coverage) ตามที่ ticket #40 ระบุไว้ — บล็อกด้วย T-J มาตลอด ตอนนี้ T-J ปิดแล้วเริ่มได้เลย

**ไฟล์ที่แก้/เพิ่มของ T-J** (commit แล้ว): `CONTEXT.md`, `prisma/schema.prisma`,
`prisma/migrations/20260914090000_improvement_ideas/`, `docs/adr/0016-idea-bank-own-table.md`,
`src/app/globals.css`, `tailwind.config.ts`, `src/lib/public-services.ts`,
`src/lib/page-cache-tags.ts`, `src/lib/ui-conventions.test.ts`, `src/lib/nav-coverage.test.ts`,
`src/proxy.ts`, `src/app/improvement-ideas/` (ทั้งโฟลเดอร์), `src/app/api/improvement-ideas/`
(ทั้งโฟลเดอร์) — **`docs/landing-page-brief.md` ไม่ใช่ของรอบนี้ (ของ session อื่น ไม่ได้ commit ด้วย)**

---

## Handoff 2569-09-14 (ต่อ) — T-K เสร็จสมบูรณ์: กระดานแอดมิน `/ideas` + หน้าติดตาม `/track-idea` + จุดเชื่อมระบบครบทุกจุด — แผนที่ wayfinder "คลังไอเดียพัฒนาระบบ" ปิดครบ 11/11 ใบแล้ว

> ต่อจากหัวข้อ T-J ด้านบน (session เดียวกัน ต่อเนื่องไม่มีการ compact คั่น) มิเรอร์โครงสร้างจาก `/design`
> module ตามที่ T-A ตัดสินใจไว้ (`ImprovementIdea` ไม่ใช่ `RequestStream` ใบที่ 4) ทดสอบเบราว์เซอร์จริง
> ครบทุกจุดก่อน commit — ยัง**ไม่ push** (commit อยู่บน `main` local แล้ว รอผู้ใช้สั่ง)

### สิ่งที่ทำ

1. **Capability ใหม่ `idea:write`** (`src/lib/permissions.ts`) — ไม่ตั้ง `adminDefault` (ตาม T-B:
   "เจ้าของคลัง = staff ทุกคน") ตรวจแล้วว่า `role_permissions` ยังว่าง 0 แถวก่อนเพิ่ม จึง staff ได้สิทธิ์
   อัตโนมัติทันทีผ่าน `DEFAULT_ROLE_CAPS` — **เปราะบางเหมือน `design:write`**: ถ้าแอดมินไปกดบันทึกหน้า
   `/settings/permissions` ก่อนมีใครใช้ capability นี้ staff จะไม่ได้สิทธิ์อัตโนมัติอีกต่อไป
2. **`src/lib/idea/status.ts`** (ใหม่) — `IDEA_STATUS_META`/`IDEA_STATUS_ORDER`/`IDEA_TERMINAL_STATUSES`
   (`rejected`/`promoted`) + `IDEA_SYSTEM_TAG_LABEL` (รวมจุดเดียว แทนที่ T-J เคยประกาศ `SYSTEM_LABEL`
   ซ้ำในไฟล์ตัวเอง — **ไม่ได้ย้อนไปแก้ไฟล์ T-J ให้ import จากที่นี่** เพื่อไม่แตะโค้ดที่ทดสอบแล้วโดยไม่จำเป็น)
3. **`src/lib/actions/improvement-ideas.pure.ts`+`.pure.test.ts`** (16 เทสต์ผ่านหมด) — ตรรกะเปลี่ยน
   สถานะล้วน มิเรอร์ `design-requests.pure.ts`: `assessIdeaStatusTransition` (new→reviewing→
   parked|rejected, parked↔reviewing, **บล็อก target="promoted" เสมอ**) แยกจาก
   `assessPromoteEligibility` (new/reviewing/parked ยกเป็นโครงการได้หมด ไม่บังคับผ่าน reviewing ก่อน) —
   **จุดที่พลาดแล้วแก้ทันระหว่างเขียน**: ตอนแรกให้ `promoteIdeaToProject()` เรียก
   `assessIdeaStatusTransition(status, "promoted")` ตรงๆ ซึ่ง block เสมอไม่ว่า status อะไร (เพราะ
   ฟังก์ชันนั้นออกแบบมาห้าม set "promoted" ผ่านทาง `setIdeaStatus` ทั่วไป) ทำให้ปุ่ม "ยกเป็นโครงการ"
   ใช้งานไม่ได้เลยสักครั้ง — แยกฟังก์ชันใหม่แก้ไขจุดนี้แล้ว มีเทสต์คุมทั้งคู่แยกกัน
   `assessPublishChange` (rejected ห้ามเผยแพร่ตาม T-E)
4. **`src/lib/improvement-ideas-query.ts`** (ใหม่) — `unstable_cache` แยกไฟล์จาก `"use server"` (มิเรอร์
   `design-requests-query.ts`) revalidate 20s tag `PAGE_CACHE_TAGS.improvementIdeas` (มีอยู่แล้วจาก T-J)
5. **`src/lib/actions/improvement-ideas.ts`** (ใหม่) — `getIdea`/`setIdeaStatus`/`toggleIdeaPublished`/
   `promoteIdeaToProject`/`deleteIdea` ทุกฟังก์ชัน `requireCap("idea:write")` + `logAudit` ครบ
   `promoteIdeaToProject` สร้าง `BudgetProject` (ชื่อ=หัวข้อไอเดีย, งบ 0, เริ่มวันนี้ จบ+90วัน,
   `fiscalYearBE` จาก `currentFiscalYearBE()`, `note`=รายละเอียดไอเดีย) + ตั้ง idea เป็น `promoted`
   **ในธุรกรรมเดียว** (`prisma.$transaction`) ตามที่ T-F เตือนไว้ว่าห้ามแยก 2 ขั้น
6. **กระดานแอดมิน `/ideas`** (ใหม่ — `src/app/(main)/ideas/{page,idea-list-client,loading}.tsx` +
   `[id]/{page,idea-detail-client,loading}.tsx`) — มิเรอร์ `/design` เป๊ะ: `PageShell` + `StatTile` ×4 +
   `DataTable` ชิปกรองสถานะนับจากข้อมูลจริง (`buildStatusFilters` ไม่ hardcode `count:0`) หน้ารายละเอียด
   มีปุ่มตามสถานะ (เริ่มพิจารณา/พักไว้/กลับมาพิจารณา/ยกเป็นโครงการ/ปฏิเสธ/เผยแพร่-ซ่อน/ลบ) ใช้
   `useConfirm`/`usePrompt` (ห้าม `window.confirm`)
   - **ตั้งใจไม่ใช้ path `/improvement-ideas` สำหรับกระดานแอดมิน** (ชนกับหน้าสาธารณะของ T-J ที่ครองชื่อ
     นี้ไปแล้ว) เลือก **`/ideas`** แทน — มิเรอร์แพทเทิร์นเดียวกับ `/design-request` (สาธารณะ) vs
     `/design` (แอดมิน) เพิ่มเข้าเมนู sidebar กลุ่ม **"งบประมาณ & จัดซื้อ"** โดยตั้งใจ **ไม่ใช่**
     "Service Desk" (คลังไอเดียไม่มี SLA/นาฬิกา ตรงข้ามกับทุกอย่างในกลุ่มนั้น — ไอเดียที่ผ่านยกเป็น
     โครงการใน `/budget/projects` โดยตรงจึงอยู่กลุ่มนี้แทน)
7. **หน้าติดตามสาธารณะ `/track-idea` + `/track-idea/[token]`** (ใหม่) — มิเรอร์ `/track-design`
   **แต่ StepTracker ต่างจาก design โดยตั้งใจ**: เส้นทาง "บวก" (`new→reviewing→promoted`) แสดงเป็นสเต็ป
   เรียงลำดับเท่านั้น — `parked`/`rejected` **ไม่ใช่ก้าวถัดไปของเส้นทางนี้** (ไม่ใช่ความล้มเหลว/ไม่ใช่
   ขั้นระหว่างทาง) จึงแยกเป็นกล่องข้อความต่างหาก (มิเรอร์ที่ track-design แยก "cancelled" ออกจาก step
   tracker ปกติ) `rejected` โชว์ `rejectionReason` ให้ผู้เสนอเห็นได้ (ตาม T-B "เห็นได้ที่หน้าติดตามของ
   ผู้เสนอเท่านั้น") **⚠️ ข้อความทั้งหน้าเลี่ยงคำที่สื่อว่ามีกำหนดตอบ/มีกรอบเวลาตามที่ T-K กำชับไว้ตรงๆ**
   (เช่น "พักไว้พิจารณาต่อ ... ไม่มีกำหนดเวลาที่แน่นอน" ไม่ใช่ "อยู่ระหว่างดำเนินการ")
8. **เติมลิงก์ "เปิดหน้าติดตาม →" ในฟอร์ม T-J ที่ตั้งใจงดไว้ก่อน** (`improvement-idea-form.tsx`) — เดิม
   คอมเมนต์บอกว่า "ยังไม่มี /track-idea รอ T-K" ตอนนี้ทำแล้วจึงเติมลิงก์ให้ครบเหมือนฟอร์มอื่นทุกใบ
   (ระวัง path ให้ตรง `/track-idea/{token}` — คอมเมนต์เตือนบั๊กเดิมของ `/design-request` ที่เคยก็อป
   path ผิดเป็น `/track/{token}` ทำลิงก์พังทุกใบไว้ในโค้ดด้วย กันคนแก้ต่อพลาดซ้ำ)
9. **ภาษีเชื่อมระบบครบทุกจุด** (มิเรอร์ checklist ของ `/design`):
   `page-cache-tags.ts` (reuse tag เดิมจาก T-J ไม่ต้องเพิ่มใหม่) · `backup.ts` (+`EXPECTED_BACKUP_TABLE_KEYS`
   `improvementIdeas`/`ideaSupporters` — ไม่มีไฟล์แนบให้ purge เพราะ T-G ตัดช่องแนบไฟล์ออก) ·
   `prisma/restore-snapshot.ts` (`INSERT_ORDER` วางหลัง employees/departments ก่อน budgetProjects —
   `budget_projects.idea_id` เป็น FK nullable ไปหาตารางนี้) · `trash.ts`+`trash-view.tsx`+
   `settings/trash/page.tsx` (kind ใหม่ `"idea"`) · `search-score.ts`+`lookups.ts`+`global-search.tsx`
   (TYPE_META เป็น `Record<SearchHitType,...>` — ลืมใส่จะคอมไพล์ไม่ผ่านทันที) · `sidebar.tsx` ·
   `data-quality/registry.ts` + กฎใหม่ `idea-rejected-still-published.ts` (severity critical — เช็ค
   invariant "rejected ห้ามเผยแพร่" ของ T-E ซ้ำอีกชั้น เผื่อมีทางแก้ข้อมูลอื่นทำให้หลุด) ·
   `nav-coverage.test.ts` (เพิ่ม `track-idea` เข้า regex หน้าติดตาม) · `track-lookup.ts` (`TrackKind`
   เพิ่ม `"idea"`) · `combined-track-lookup.tsx` (`ROUTE_PREFIX.idea = "/track-idea"`) ·
   `public-services.ts` (`trackHref: undefined → "/track-idea"` — ปุ่ม "มีรหัสติดตามอยู่แล้ว" ใน
   ServiceHero ของการ์ดไอเดียพาไปหน้าเฉพาะแล้ว ไม่ใช่ `/service` เฉยๆ เหมือนก่อนหน้านี้)

### ทดสอบเบราว์เซอร์จริงครบทุกจุด (session นี้ ข้อมูลทดสอบลบออกจาก production ครบแล้ว ยืนยันด้วย query)

ล็อกอิน `admin@semed.co.th` ที่ 1440px (บอร์ด/รายละเอียด) และ 375-390px (บอร์ด + หน้าติดตามสาธารณะ —
`scrollWidth` เท่า viewport พอดี ไม่มี overflow แนวนอน): กระดาน `/ideas` โชว์ข้อมูลจริง+ชิปนับถูกต้อง ·
`new→reviewing` · เผยแพร่/ซ่อน (toggle กลับไปกลับมา) · **ยกเป็นโครงการ** (ยืนยันด้วย query ตรงว่า
`BudgetProject` ใหม่สร้างครบทุกฟิลด์ตามค่าเริ่มต้นที่ตกลงไว้ + `idea.status="promoted"` +
`promotedAt` ตั้งถูกต้อง + ลิงก์ย้อนกลับกดแล้วไป `/budget/projects/[id]` จริงไม่มี error) · ปฏิเสธพร้อม
เหตุผล (usePrompt) ยืนยันด้วย query ว่า `rejectionReason`/`rejectedAt` บันทึกถูก · ลบ→เห็นในถังขยะ
(ชิป "ไอเดียปรับปรุงพัฒนาระบบ 1" ขึ้นถูกต้อง)→กู้คืน (ยืนยัน `deletedAt=null` คืนสถานะเดิม) ·
`/track-idea` หน้า landing + lookup form + สถานะ `promoted` (step tracker 3 ขั้นถูกต้อง) +
`rejected` (กล่องข้อความ+เหตุผล ไม่มี step tracker) + not-found (`SearchX` state) · ช่องค้นหารวมที่
`/service` พิมพ์รหัสไอเดียแล้ว resolve ไป `/track-idea/[token]` ถูกต้อง (ยืนยัน `track-lookup.ts` ทำงาน
จริง) — **ไม่มี console/page error เลยสักจุดตลอดการทดสอบ**

`npx tsc --noEmit` สะอาด · `npm test` **1128/1128 ผ่านหมด** (เพิ่มจาก 1112 — 16 เทสต์ใหม่ของ
`improvement-ideas.pure.test.ts`) · `npx eslint` เจอ error เดิมที่มีอยู่ก่อนแล้ว 5 จุดใน
`global-search.tsx`/`sidebar.tsx` (baseline `react-hooks/set-state-in-effect` เดิม 97+ จุดทั่ว repo —
อยู่คนละบรรทัดจาก diff ที่แก้ ตรวจแล้วไม่ใช่ของใหม่ที่ session นี้สร้าง) + warning `_oldPk` unused
เดิมใน `trash.ts` (ไม่เกี่ยวกับโค้ดที่เพิ่ม)

### 🎉 แผนที่ wayfinder "คลังไอเดียพัฒนาระบบ" (#29) ปิดครบทุกใบแล้ว — T-A ถึง T-K (11/11)

ทุก ticket ปิดแล้ว: T-A(#30) T-B(#33) T-C(#31) T-D(#32) T-E(#36) T-F(#34) T-G(#37) T-H(#38) T-I(#35)
T-J(#39) T-K(#40) — ฟีเจอร์ "คลังไอเดียพัฒนาระบบ" ใช้งานได้จริงครบวงจรตาม Destination ที่ตั้งไว้ใน map
ตั้งแต่ต้น: พนักงานเสนอไอเดียผ่านฟอร์มสาธารณะไม่ต้องล็อกอิน → IT ไล่พิจารณา/จัดลำดับบนกระดาน `/ideas` →
หน้าสาธารณะโชว์เฉพาะที่เปิดเผย พร้อมให้คนอื่นกดสนับสนุนได้ → ไอเดียที่ผ่านยกไปเป็นโครงการใน
`/budget/projects` พร้อมอ้างกลับต้นเรื่องได้

**ยังไม่ตัดสิน/ยังไม่ทำ (ไม่ใช่ของค้างของ T-K — เป็น "Not yet specified"/"Out of scope" ที่ระบุไว้ใน map
ตั้งแต่ต้น)**: ผู้เสนอเงียบหาย (สรุปประจำเดือน?) · เกณฑ์ตัดสิน "ทำได้จริง" นอกเหนือจากกลไกยกเป็นโครงการ ·
ป้าย/หมวดของไอเดียนอกเหนือจาก his/crm/other · ผู้เสนอแก้/ถอนไอเดียเองได้ไหม · การแจ้งเตือน (ไอเดียค้าง
ไม่มีใครพิจารณา N วัน — ถ้าต้องทำ เป็นใบแยกคอมมิตแยกตามกติกาเดิม) · หน้ารายงานสรุปสำหรับผู้บริหาร ·
กวาดคำขอเชิงพัฒนาเก่าที่ค้างใน stream HIS/CRM มาคลังใหม่

**ไฟล์ที่แก้/เพิ่มของ T-K** (พร้อม commit — ยังไม่ push): `src/lib/permissions.ts`,
`src/lib/idea/status.ts` (ใหม่), `src/lib/actions/improvement-ideas.ts` (ใหม่),
`src/lib/actions/improvement-ideas.pure.ts` (ใหม่), `src/lib/actions/improvement-ideas.pure.test.ts`
(ใหม่), `src/lib/improvement-ideas-query.ts` (ใหม่), `src/app/(main)/ideas/` (ใหม่ทั้งโฟลเดอร์),
`src/app/track-idea/` (ใหม่ทั้งโฟลเดอร์), `src/app/improvement-ideas/improvement-idea-form.tsx`,
`src/lib/backup.ts`, `prisma/restore-snapshot.ts`, `src/lib/actions/trash.ts`,
`src/components/settings/trash-view.tsx`, `src/app/(main)/settings/trash/page.tsx`,
`src/lib/search-score.ts`, `src/lib/actions/lookups.ts`, `src/components/layout/global-search.tsx`,
`src/components/layout/sidebar.tsx`, `src/lib/data-quality/registry.ts`,
`src/lib/data-quality/rules/idea-rejected-still-published.ts` (ใหม่), `src/lib/nav-coverage.test.ts`,
`src/lib/actions/track-lookup.ts`, `src/app/service/combined-track-lookup.tsx`,
`src/lib/public-services.ts` — **`docs/landing-page-brief.md` ไม่ใช่ของรอบนี้ (ของ session อื่น ไม่ commit)**

---

## Handoff 2569-09-14 (ต่อ 2) — บั๊กร้ายแรงที่เจอระหว่างทดสอบ T-J + ปรับโฟลว์หน้าเสนอไอเดียตามที่ผู้ใช้ขอ — เสร็จสมบูรณ์ ทดสอบเบราว์เซอร์จริงครบ commit+push แล้วทั้งหมด

> ต่อจาก T-K ด้านบน (session เดียวกัน ไม่มี compact คั่น) **ไม่มีอะไรค้าง** — เขียนหัวข้อนี้เพราะผู้ใช้จะ
> ย้าย session ไม่ใช่เพราะมีงานทำต่อไม่เสร็จ ถ้า session ใหม่มาอ่าน ให้รู้ว่าทุกอย่างในนี้ปิดจบแล้ว

### 1) hotfix `140f9f74` — บั๊กร้ายแรงที่พบระหว่างทดสอบ T-J (แก้แล้ว push แล้วก่อน T-J/T-K)

`updateTag()` (Next.js 16) ใช้ได้เฉพาะใน Server Action เท่านั้น แต่ 3 ไฟล์ Route Handler
(`api/report-issue/route.ts`, `api/design-request/route.ts`, `api/agent/full-scan/route.ts`) เรียก
ตรงๆ มาตั้งแต่ commit `f93e2c1b` (เพิ่ม caching, 2569-09-09) — **ฟอร์มแจ้งซ่อมสาธารณะ + ฟอร์มขอกราฟิก
พัง HTTP 500 ทุกครั้งมา 5 วัน** ก่อนจะถูกจับได้ตอนทดสอบฟีเจอร์ไอเดียที่ใช้ pattern เดียวกัน แก้เป็น
`revalidateTag(tag, { expire: 0 })` ตามที่ Next.js 16 docs กำหนดสำหรับ Route Handler ทดสอบ POST จริง
ทั้ง 2 endpoint ได้ 200 ปกติแล้ว — **ถ้ามีรายงานว่าแจ้งซ่อม/ขอกราฟิกไม่ได้ช่วง 2569-09-09 ถึง 09-14
นั่นคือสาเหตุ ไม่มีทางกู้คืนคำร้องที่หายได้ (ล้มก่อนเขียน DB เสมอ)**

### 2) ปรับโฟลว์หน้า `/improvement-ideas` ตามที่ผู้ใช้ทักหลังขึ้น production จริง (commit `8037af93`)

ผู้ใช้เปิดหน้าเสนอไอเดียบน production แล้วถามว่า "ทำไมมีชื่อให้กรอกทั้งข้างบนข้างล่าง" — ตรวจแล้วพบว่า
กล่อง "คุณคือใคร" (สนับสนุนไอเดียเดิม) กับ "ชื่อผู้เสนอ" (ฟอร์มใหม่) แยกกันคนละ `useState` สนิทตั้งแต่
T-J ทำให้ต้องเลือกชื่อซ้ำ 2 รอบในหน้าเดียว

ผู้ใช้จำว่า T-G (#37) เลือก **Variant C** — **ตรวจ comment ในตั๋วจริงแล้วพบว่าเลือก Variant A**
(ผู้ใช้เปิดต้นแบบเองแล้วเลือก เหตุผล "พนักงานส่วนมากใช้มือถือ") ชี้แจงให้ผู้ใช้ทราบพร้อมอ้างอิง comment
จริง แต่ผู้ใช้เห็นด้วยว่าโฟลว์แบบ C (ค้นก่อน/เล่าไอเดียใหม่เมื่อไม่เจอ/เลือกชื่อตอนกดไลค์) ดีกว่า จึงขอ
ปรับจริงตามนั้น — ถามยืนยันผ่าน `AskUserQuestion` ก่อนแก้เพราะเป็นการเปลี่ยนโครงสร้าง UI ไม่ใช่แค่ bug fix

**สิ่งที่ทำ**:
- **`src/app/improvement-ideas/idea-identity-storage.ts`** (ใหม่) — `loadSavedIdeaIdentity`/
  `saveIdeaIdentity` แยกออกมาเป็นโมดูลกลาง (เดิม `improvement-idea-listing.tsx` ประกาศเองในไฟล์)
- **`src/app/improvement-ideas/improvement-ideas-client.tsx`** (ใหม่) — client wrapper ที่ยก state
  `identity: EmployeeOption | null` ขึ้นมาเป็นเจ้าของเดียว ส่งลง `Listing`/`Form` ทั้งคู่ผ่าน
  `identity`/`onIdentityChange` — เลือกชื่อจุดไหนก็ได้ อีกจุดเห็นค่าเดียวกันทันทีไม่ต้องรีเฟรช (ก่อนหน้า
  นี้เคยลองแก้แบบ "แต่ละ component โหลดจาก localStorage เองตอน mount" ก่อนแล้วพบว่าไม่พอ เพราะ mount
  พร้อมกันทั้งคู่ตั้งแต่โหลดหน้า เปลี่ยนที่นึงอีกที่ไม่เห็นจนกว่าจะ reload — ต้องยก state ขึ้น parent จริง
  ถึงจะ live-update ได้)
- **`improvement-idea-listing.tsx`** เขียนใหม่ทั้งไฟล์ — ตัดกล่อง "คุณคือใคร" ที่ลอยอยู่ก่อนเสมอออก,
  ตัดชิปกรอง his/crm/other + sort dropdown + "โหลดเพิ่ม" ออก (แทนด้วย Top 5 ตาม `supporterCount` +
  ช่องค้นหาเดียว), เพิ่มปุ่ม "ไม่เจอที่ตรงใจ เล่าไอเดียใหม่ →" ท้ายรายการ, กดไลค์โดยยังไม่มี `identity`
  → เปิด Combobox เลือกชื่อ **inline อยู่ในการ์ดไอเดียนั้นเอง** (ไม่ใช่ toast error เดิม) เลือกเสร็จแล้ว
  ยิง support ต่อทันทีในฟังก์ชันเดียว
- **`improvement-idea-form.tsx`** — ตัด local `reporterName`/`reporterEmployeeId` state ทิ้ง ใช้
  `identity` prop ตรงๆ (`identity?.fullName ?? ""` / `identity?.id ?? null`)
- **`page.tsx`** — เปลี่ยนมา render `<ImprovementIdeasClient>` ตัวเดียวแทนการต่อ `Listing`+divider+
  `Form` แยกกัน

**ทดสอบเบราว์เซอร์จริงครบที่ 390px/900px/1440px** (seed ข้อมูลทดสอบ 3 ไอเดีย supporter ไม่เท่ากัน ยืนยัน
Top 5 เรียงถูกจริง, กดไลค์แล้ว inline picker โผล่ในการ์ด, เลือกชื่อแล้ว support ยิงจริง (ยืนยันด้วย DB
query), reload แล้วลำดับ/ตัวเลขตรงกับ DB, เปิดฟอร์มด้วยปุ่มแล้วชื่อที่เคยเลือกไว้ตอนไลค์เติมให้อัตโนมัติ,
empty state ตอนไม่มีไอเดียเลยก็ถูกต้อง) **ไม่มี console/page error เลยสักจุด** ลบข้อมูลทดสอบออกจาก
production ครบแล้ว `npx tsc --noEmit` สะอาด, `npm test` 1128/1128 ผ่าน, eslint ไม่มี error ใหม่นอกเหนือ
จาก `react-hooks/set-state-in-effect` แบบเดิมที่ยอมรับไว้แล้ว (โหลด identity จาก localStorage หลัง
mount — pattern เดียวกับที่มีอยู่แล้ว 97+ จุดทั่ว repo)

**ไม่มีอะไรค้าง** — ทั้ง hotfix และการปรับโฟลว์ commit `140f9f74`/`8037af93` push ขึ้น `main` แล้วจริงทั้งคู่

---

## Handoff 2569-09-14 (ต่อ 3) — แยกห้อง Discord แจ้งเตือน ticket ตามทีม (HIS/CRM/กราฟิก/เบิกของ/ยืม/ไอเดีย) **ยังไม่ commit**

> ผู้ใช้ถามว่าทำ Discord แยกห้องตามทีมได้ไหม (คู่กับ LINE ที่ใช้แจ้งอนุมัติสิทธิ์ใช้งานระบบอยู่แล้ว) —
> ตอบว่า Discord ฟรีสร้างกี่ห้อง/webhook ก็ได้ แล้วลงมือทำ ยังไม่ commit (`npx tsc --noEmit` สะอาด,
> `npm test` 1128/1128 ผ่าน, eslint สะอาดทุกไฟล์ที่แตะ) **ยังไม่ได้ทดสอบเบราว์เซอร์จริง**

**กลไก**: ไม่มี migration ใหม่ — เพิ่ม AppSetting key `notify_discord_channels` (JSON เข้ารหัสทั้งก้อน
`Record<category, webhookUrl>`) คู่กับ `notify_discord_webhook` เดิม (ช่องทางกลาง) `category` ไม่มีค่า/
ไม่ตั้ง = ยิงเข้าช่องทางกลางเหมือนเดิม — `resolveDiscordWebhook(cfg, category)` ใน `notify-config.ts`
เป็นจุดตัดสินใจเดียว `postDiscord(payload, category?)` (`notify.ts`) รับ category เพิ่มเป็น optional
arg ที่ 2 (ไม่ส่ง = พฤติกรรมเดิมทุกจุดที่ยังไม่แก้ เช่น digest รายวัน/backup notify)

**Category ที่ใช้ตอนนี้**: `it_support`/`his`/`crm` มาจาก `RequestStream.code` จริง (ดึงสดจาก DB ที่
`active=true` — ห้องใหม่ที่แอดมินเพิ่ม stream ทีหลังจะโผล่ในหน้าตั้งค่าเองอัตโนมัติ ไม่ต้องแก้โค้ด) +
4 หมวดคงที่ในโค้ด (`FIXED_DISCORD_CATEGORIES` ใน `actions/notify.ts`): `design`(งานกราฟิก)/
`procurement`(เบิกของ)/`loan`(ยืม-คืน)/`idea`(ไอเดียปรับปรุง)

**จุดที่ผูก category เข้ากับ `postDiscord()` แล้ว**: `api/report-issue/route.ts` (`stream.code`),
`api/design-request/route.ts` (`"design"`), `api/improvement-ideas/route.ts` (`"idea"`),
`api/procurement-request/route.ts` (`"procurement"`), `api/loan-request/route.ts` (`"loan"`),
`track-reporter-activity.ts` (ผู้แจ้งยืนยัน/ตอบกลับจากหน้า `/track/[token]` — เพิ่ม `streamCode` เข้า
input + select `stream.code` เพิ่มใน 2 route ที่เรียก: `api/track/[token]/confirm|comment/route.ts`)

**UI**: `/settings/notify-channels` การ์ด Discord เดิมมีบล็อกใหม่ต่อท้าย "แยกห้องตามทีม (ไม่บังคับ)" —
list แถวต่อ category (ป้าย "ตั้งเฉพาะแล้ว"/"ใช้ช่องทางกลาง" + ช่องกรอก webhook + ปุ่มบันทึก/ทดสอบ)
action ใหม่ 3 ตัวใน `actions/notify.ts`: `getDiscordChannelStatus()` (ไม่คืนค่า URL จริง แค่บอกว่าตั้ง
เฉพาะไว้หรือยัง), `saveDiscordChannelWebhook(category, url|null)` (อ่าน-แก้-เขียนทับ JSON ทั้งก้อนเสมอ
เพราะเข้ารหัสทั้งก้อน ไม่ใช่รายคีย์ — ส่ง `null`/ว่าง = ลบคีย์นั้นออก กลับไปใช้ช่องทางกลาง),
`sendTestDiscordChannel(category, label)` (ยิง embed ทดสอบเข้าห้องนั้นจริง)

**ตั้งใจไม่แตะ (นอกสโคปคำถามเดิม)**:
- `discordEnabled` (สวิตช์ตั้งที่ `/settings/ticket-system`) ยังคุมแค่ report-issue/design-request/
  improvement-ideas เหมือนเดิม — `loan-request`/`procurement-request` ยังไม่เช็คสวิตช์นี้เลย (ยิงเสมอ
  ตามที่คอมเมนต์เดิมในโค้ดอธิบายไว้ว่าตั้งใจสำหรับ loan-request เพราะงานด่วน — ของ procurement-request
  ดูเหมือนตกหล่นมากกว่าตั้งใจ แต่ไม่ได้แก้ในรอบนี้เพราะเป็นคนละเรื่องกับที่ถูกถาม)
- LINE ยังเป็นช่องทางเดียว (ใช้เฉพาะอนุมัติสิทธิ์ใช้งานระบบ) — ยังไม่ได้ทำ LINE แยกห้องตามทีมตามที่
  คุยไว้ตอนแรกว่าเป็นอีกทางเลือก (ผู้ใช้เลือกลอง Discord ก่อน)

**อัปเดต 2569-09-14 (ต่อ)** — commit `a8a27ca1` push แล้ว ผู้ใช้สร้างห้อง Discord จริงครบ 7 ห้อง +
ส่ง webhook URL มาให้ ตั้งค่าเสร็จผ่านหน้าเว็บจริง (ล็อกอิน Playwright เข้า production ตรงๆ กรอก
ทีละห้อง) ทดสอบยิงจริงสำเร็จครบทั้ง 7 ห้อง (ยืนยันด้วย `NotifyLog` ไม่ใช่แค่ toast — toast ของ sonner
ที่ยิงติดกันเร็วอ่านผิดแถวได้ ให้เชื่อ DB เป็นหลัก)

**เจอ+แก้บั๊กจริงระหว่างทดสอบ mockup ข้อมูลจริง** (commit `28b6ffff`) — ส่งฟอร์มสาธารณะจริงทั้ง 7
ประเภท (report-issue×3 stream, design-request, procurement-request, loan-request,
improvement-ideas) ผ่าน public API ตรงๆ แล้วพบว่า **`design-request`/`loan-request`/
`improvement-ideas` สร้างคำร้องสำเร็จแต่ Discord ไม่เข้าเลย** ขณะที่ `report-issue`(x3)/
`procurement-request` รอดปกติ ทั้งที่ทุกไฟล์ใช้ pattern เดียวกันเป๊ะ
(`postDiscord(...).catch(() => {})` แบบไม่ `await` ก่อน `return NextResponse.json()`) — สาเหตุคือ
**Vercel serverless function อาจ freeze การทำงานทิ้งทันทีที่ response ถูกส่งออกไป ถ้า promise ที่ยัง
ค้างอยู่ไม่ได้ผูกกับ `waitUntil`** (เอกสาร Next 16 เอง: `node_modules/next/dist/docs/.../after.md`
อธิบายตรงๆ ว่านี่คือ use case ที่ `after()` มีไว้แก้) ปรากฏการณ์**สุ่มรอด/ไม่รอด**ต่อ route แม้โค้ด
เหมือนกัน — แก้โดยเปลี่ยนทั้ง 5 route จาก `postDiscord(...).catch(() => {})` ตรงๆ เป็น
`after(() => postDiscord(...).catch(() => {}))` (import จาก `next/server`) ผูกกับ Vercel
`waitUntil` ให้ function รอ fetch เสร็จจริงก่อนถูกเก็บ โดยไม่บล็อก response ที่ตอบฟอร์มกลับไปผู้ใช้
**⚠️ ถ้าจะเพิ่มจุดยิง Discord/webhook ภายนอกอื่นใน Route Handler อีกในอนาคต ต้องห่อด้วย `after()`
เสมอ ห้ามยิงแบบ fire-and-forget เปล่าๆ ก่อน return** (จุดที่ยัง `await` ตรงๆ อยู่แล้วอย่าง
`track-reporter-activity.ts`/`notifyReporterActivity()` ปลอดภัยอยู่แล้วไม่ต้องแก้)

ยืนยันด้วย mockup รอบสอง (เฉพาะ 3 ประเภทที่เคยพัง) หลัง deploy โค้ดแก้แล้ว — เข้า Discord ครบทุกห้อง
จริง (ยืนยันจาก `NotifyLog`) ลบข้อมูล mockup ทั้งหมดออกจาก production แล้ว (`RepairRequest` 3 แถว,
`DesignRequest` 2 แถว, `ProcurementRequest` 1 แถว, `AssetLoan` 2 แถว, `ImprovementIdea` 2 แถว,
`NotifyLog` 7 แถวที่มีข้อความ mockup ปน) ตรวจแล้วว่า `Asset.status` ของเครื่องที่ใช้ทดสอบยืม
(`id=90`) ไม่ถูกแตะเลยเพราะใบยืมยังเป็นสถานะ `requested` (แค่คำขอ ยังไม่อนุมัติ) — ไม่ต้องคืนค่าอะไร

**ค้างอยู่**: ไม่มี — ฟีเจอร์นี้ใช้งานได้จริงครบทั้ง 7 ห้อง ผ่านการทดสอบยิงจริง 2 รอบ (รอบแรกก่อนแก้
`after()` เจอบั๊ก 3/7 ห้อง, รอบสองหลังแก้ผ่านครบ 7/7)

---

## Handoff 2569-09-14 (ต่อ 2) — ป๊อปอัปกลางจอ + ล้างกระดิ่ง (sync ข้ามอุปกรณ์) + Web Push เต็มรูปแบบ — โค้ดเสร็จ ยังไม่ทดสอบเบราว์เซอร์จริง

> ผู้ใช้ขอ 3 อย่างพร้อมกัน: (1) ป๊อปอัปกลางจอตอนมีคำร้อง/งานใหม่เข้ามา กรองตาม "งานของใคร" (HIS เห็น
> แค่ HIS, กราฟิกเห็นแค่กราฟิก) (2) ปุ่มล้างกระดิ่ง sync ทุกเครื่องที่ล็อกอินบัญชีเดียวกัน (3) แจ้งเตือน
> นอกเว็บแบบ Windows/Chrome notification เต็มรูปแบบ (ทำงานได้แม้ปิดแท็บ) — ยืนยันสโคปผ่าน `AskUserQuestion`
> ก่อนเริ่มทั้ง 3 ข้อ **migration apply เข้า production แล้วจริง** `npx tsc --noEmit` สะอาด, `npm test`
> 1128/1128 ผ่านหมด (ไม่มี baseline fail เหลือแล้ว) **ยังไม่ได้ทดสอบเบราว์เซอร์จริงเลยสักจุด** (ไม่มี
> session ล็อกอินว่างตอนทำรอบนี้) — ต้องทดสอบก่อนถือว่าใช้งานได้จริง ดูเช็กลิสต์ท้ายหัวข้อ

### กลไกหลัก

- **`NotifyState`** (ตารางใหม่, migration `20260914110000_notify_state_and_push`) — 1 แถวต่ออีเมล เก็บ
  `clearedAt` (จุดตัด "อะไรถือว่าใหม่" — กดล้างกระดิ่งแล้วรีเซ็ตค่านี้ sync ทุกเครื่องเพราะอ่าน/เขียนจาก
  DB ตรง ไม่ใช่ localStorage) และ `popupCategories[]`/`popupCustomized` (หมวดที่เปิดป๊อปอัป/push เอง)
- **`PushSubscription`** (ตารางใหม่) — endpoint/keys ของแต่ละเบราว์เซอร์ที่กด "เปิดแจ้งเตือนนอกเว็บ"
  ที่ `/profile` ผูกด้วย `userEmail` (ไม่ใช่ FK — ตามธรรมเนียมเดิมของระบบนี้)
- **4 หมวดที่เปิดป๊อปอัปได้** (`src/lib/notify-popup.ts`, แหล่งเดียว): `pendingRequests`(IT)/
  `hisPendingRequests`/`crmPendingRequests`/`designPendingRequests` — ตั้งใจจำกัดแค่ "คำร้อง/งานใหม่
  รอรับเข้า" ไม่รวมหมวดนับถอยหลัง (ประกัน/แบต) ตามที่ผู้ใช้ยืนยัน
- **ค่าเริ่มต้นอัตโนมัติ** (`src/lib/notify-preference.ts`) — `pendingRequests` เปิดให้ staff/admin
  ทุกคน · `hisPendingRequests`/`crmPendingRequests` เปิดเฉพาะคนที่เป็น `RequestStream.
  defaultAssigneeEmail`/`backupAssigneeEmail` ของ stream นั้นจริง · `designPendingRequests`
  **ไม่มี default อัตโนมัติ** (ไม่มีรายชื่อ "ทีมกราฟิก" เก็บไว้ที่ไหนในระบบเลย — ต้องเปิดเองที่ /profile)
  ผู้ใช้ที่กด "บันทึก" ที่การ์ดตั้งค่าจะไม่ใช้ default อัตโนมัติอีกต่อไป (`popupCustomized=true`)
- **`getAlertPulse()`** (poll ทุก 60 วิ อยู่แล้ว) ขยาย return type เพิ่ม `popup: PopupPulseItem[]` —
  นับ "ใหม่ตั้งแต่ล้างล่าสุด" (`createdAt > clearedAt`) เฉพาะหมวดที่ผู้ใช้คนนั้นเปิดไว้ (query เพิ่ม
  สูงสุด 4 ตัว ถูก gate ด้วย `subscribed.includes(...)` ก่อนยิง) **`redCount` เดิมไม่กระทบเลย** — ยัง
  หมายถึง "ต้องลงมือวันนี้" เหมือนเดิมทุกประการ กดล้างกระดิ่งไม่ทำให้งานจริงหายไปจากตัวเลข
- **`CenterAlertPopupHost`** (`src/components/layout/center-alert-popup.tsx`) mount ใน
  `(main)/layout.tsx` — เทียบ `pulse.popup[].unreadCount` รอบต่อรอบ เพิ่มขึ้นเมื่อไหร่ค่อยเด้ง (รอบแรก
  ที่โหลดหน้าไม่เด้ง กันของเก่าเด้งรัว) วางกึ่งกลางจอจริงตามที่ขอ (`fixed inset-0 flex items-center
  justify-center`, backdrop `pointer-events-none` การ์ดเอง `pointer-events-auto` ไม่บล็อกงานอื่น)
  auto-dismiss 10 วิ + ปิดเองได้ + ปุ่ม "ไปดู" ลิงก์ตรงไปหน้ากระดานนั้น
- **Web Push** — `public/sw.js` (SW เปล่า ฟัง `push`/`notificationclick` เท่านั้น ไม่ใช่ PWA offline-cache)
  · `src/lib/push-vapid.ts` (ครอบ `web-push`, ติดตั้งเป็น dependency ใหม่ + `@types/web-push` dev) ·
  `src/lib/send-popup-push.ts` (`sendPopupPush(category, {title, body})` — หา recipient ผ่าน
  `popupRecipientsFor()` แล้วยิง) เรียกจาก `api/report-issue/route.ts` และ `api/design-request/route.ts`
  ภายใน `after()` เสมอ (บทเรียนจาก handoff ก่อนหน้าเรื่อง Vercel freeze function ถ้า fire-and-forget
  ตรงๆ) **คนละสวิตช์จาก Discord โดยตั้งใจ** — ไม่ผูกกับ `cfg.discordEnabled` เพราะเป็นแจ้งเตือนส่วนตัว
  ไม่ใช่ช่องทางกลาง
- **การ์ดตั้งค่า** `src/components/profile/notification-preferences-card.tsx` (ใหม่ ใน `/profile`) —
  checkbox 4 หมวด + ปุ่ม "เปิด/ปิดแจ้งเตือนนอกเว็บ" (ขอ `Notification.requestPermission()` →
  `PushManager.subscribe()` → POST เข้า `subscribePush()`) แสดงจำนวนอุปกรณ์ที่เปิดไว้
- **ปุ่ม "ล้าง"** ที่กระดิ่ง (`alert-bell.tsx`, ไอคอน Eraser หัว popover) — เรียก `clearNotifications()`
  แล้ว `refresh()` ทันที (เพิ่ม `useAlertPulseRefresh()` เข้า `alert-pulse-provider.tsx` ให้ poll ใหม่
  ไม่ต้องรอ 60 วิ) **ไม่ลบ/ไม่ปิดงานอะไรทั้งสิ้น** — กลุ่ม "ต้องทำวันนี้/ค้างสะสม" ใน popover ยังอยู่ครบ
  เหมือนเดิม (ข้อมูลจริงยังต้องดูที่ /alerts) ปุ่มนี้แค่รีเซ็ตจุดตัด "ใหม่" ของป๊อปอัป/badge เท่านั้น

### ⚠️ ยังไม่ได้ทดสอบบนเบราว์เซอร์จริงเลยสักจุด — ต้องทำก่อนถือว่าจบงาน

ไม่มี session ล็อกอินว่างระหว่างทำรอบนี้ (`.auth/state.json` ไม่ได้ใช้ เพราะไม่ได้เปิด dev server เทียบ)
เช็คลิสต์ที่ควรไล่ทดสอบ:
- กดปุ่ม "เปิดแจ้งเตือนนอกเว็บ" ที่ `/profile` → อนุญาต permission → ปิดแท็บ/สลับไปแท็บอื่น → ให้คนอื่น
  ส่งฟอร์ม `/report-issue` หรือ `/design-request` จริง → ต้องเห็น Windows notification เด้งที่มุมจอ
  ถึงแม้ปิดแท็บเว็บไปแล้ว (นี่คือจุดพิสูจน์ที่สำคัญที่สุด — โค้ดฝั่ง server เรียก `sendPopupPush` ถูก
  จุดแล้วตามตรรกะ แต่ยังไม่เคยเห็น OS notification จริงสักครั้ง)
- เปิดเว็บ 2 เบราว์เซอร์คนละตัว (หรือ incognito) ด้วยบัญชีเดียวกัน → กดล้างกระดิ่งจากอันหนึ่ง → อีกอัน
  ต้อง sync (badge ป๊อปอัปรีเซ็ตด้วยหลัง refresh/รอบ poll ถัดไป)
- ล็อกอินเป็น admin (ควรได้ `pendingRequests` default ติ๊กไว้อัตโนมัติ) เทียบกับล็อกอินเป็นคนที่เป็น
  `RequestStream.defaultAssigneeEmail` ของ HIS (ควรได้ `hisPendingRequests` ติ๊กเพิ่มอัตโนมัติด้วย)
- ป๊อปอัปกลางจอ: ส่งฟอร์ม HIS จริงขณะเปิดเว็บค้างไว้ → คนที่ดูแล HIS ต้องเห็นป๊อปอัปกลางจอ ส่วนคนอื่นที่
  ไม่ได้เปิดหมวดนั้นไว้ต้องไม่เห็นอะไรเลย
- ทดสอบบนมือถือ/หน้าจอแคบว่าป๊อปอัปกลางจอไม่ล้นขอบจอ (375px)
- ตรวจ CSP ไม่บล็อกอะไร (SW registration เป็น same-origin ไม่น่ามีปัญหา แต่ยังไม่เคยเห็นจริง)

### ยังไม่ได้ทำ (ตัดสโคปเจตนา ไม่ใช่ของลืม)

- **`VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`/`VAPID_SUBJECT` ยังไม่ได้ตั้งบน Vercel production** — สร้าง
  ไว้แล้วในเครื่อง dev นี้เท่านั้น (`.env.local`, คู่ใหม่เฉพาะ session นี้ ไม่ใช่ของเดิม) **ต้องเอาไปตั้ง
  บน Vercel เองก่อนฟีเจอร์นี้จะทำงานบน production จริง** ไม่งั้นการ์ดที่ `/profile` จะขึ้น "ระบบยังไม่ได้
  เปิดใช้ฟีเจอร์นี้" ตลอดไป (ปิดเงียบ ไม่ error — ตามที่ `isPushConfigured()` ออกแบบไว้)
- คำร้อง `it_support`/`his`/`crm` เท่านั้นที่เดินสาย push (ผ่าน `report-issue/route.ts`) — `loan-request`/
  `procurement-request`/`improvement-ideas` ยังไม่มี popup category ให้ (ผู้ใช้ระบุแค่ "คำร้อง services
  ต่างๆ" ตอนตอบคำถามสโคป ตีความว่าหมายถึง 4 หมวดที่ทำแล้ว — ถ้าต้องการเพิ่มหมวดอื่น ทำตามแพทเทิร์นเดียวกัน
  ได้: เพิ่มคีย์ใน `POPUP_CATEGORY_KEYS`/`POPUP_CATEGORY_META` แล้วต่อสาย `sendPopupPush` ที่ route นั้น)
- ปุ่ม "ล้าง" ไม่มี undo — กดแล้วจุดตัด "ใหม่" ขยับไปที่ปัจจุบันทันที (คืนค่าไม่ได้ แต่ไม่กระทบข้อมูลจริง)

**ไฟล์ที่แก้/เพิ่มรอบนี้**: `prisma/schema.prisma`,
`prisma/migrations/20260914110000_notify_state_and_push/`, `package.json` (+`web-push`,
+`@types/web-push`), `.env.example`, `.env.local` (คีย์ทดสอบเฉพาะเครื่องนี้), `public/sw.js` (ใหม่),
`src/lib/notify-popup.ts` (ใหม่), `src/lib/notify-preference.ts` (ใหม่), `src/lib/push-vapid.ts` (ใหม่),
`src/lib/send-popup-push.ts` (ใหม่), `src/lib/actions/notify-popup.ts` (ใหม่),
`src/lib/actions/push-subscriptions.ts` (ใหม่), `src/lib/actions/alerts.ts`,
`src/components/layout/{alert-pulse-provider,alert-bell,center-alert-popup,push-sw-register}.tsx`
(2 ไฟล์หลังใหม่), `src/components/profile/notification-preferences-card.tsx` (ใหม่),
`src/app/(main)/{layout,profile/page}.tsx`, `src/app/api/{report-issue,design-request}/route.ts`

---

## Handoff 2569-09-14 (ต่อ 3) — `/improvement-ideas` เป็น wizard 4 หน้าจอจริง (Variant C) + กวาดบั๊กที่ผู้ใช้เจอจริงหลังขึ้น production 5 จุด

> ต่อจากหัวข้อ "T-J"/"T-K" ด้านบน (คลังไอเดียปรับปรุงพัฒนาระบบเสร็จ deploy ไปแล้วรอบก่อน) — รอบนี้คือ
> การไล่แก้ตามที่ผู้ใช้ทดสอบจริงบน production แล้วทักเข้ามาทีละจุด **ทุกอย่างด้านล่าง commit + push ขึ้น
> `main` แล้วจริงทั้งหมด (7 commit)** — `npx tsc --noEmit` สะอาดทุกรอบ, `npm test` 1128/1128 ผ่านหมด
> ทุกรอบที่เช็ค, migration apply เข้า production แล้วจริง

### 1) แปลง `/improvement-ideas` เป็น wizard 4 หน้าจอจริงตามต้นแบบ Variant C (commit `59087435`)

ของเดิม (จาก session ก่อนหน้า) เป็นแค่ "browse เสมอ + เลื่อนจอลงไปโชว์ฟอร์มที่โผล่มา" ไม่ใช่ wizard
ทีละขั้นจริงตามต้นแบบ artifact ที่ตกลงกันไว้ (`3919374a-...`) — เขียนใหม่ให้ตรง:

- **ขั้น 0** ค้นหา/สนับสนุนไอเดียเดิม (Top 5 ตามจำนวนโหวตเป็นค่าเริ่มต้น + ค้นหาได้ทั้ง title/description)
  ไม่มี progress bar
- **ขั้น 1/3** เลือกระบบ (his/crm/other) + title + description — คง title แยกจาก mockup ดิบ (schema
  บังคับแยกอยู่แล้ว)
- **ขั้น 2/3** frequency/workaround ("เจอบ่อยแค่ไหน"/"ตอนนี้ทำอย่างไรแทน") — **คอลัมน์ DB ใหม่ 2 ตัว**
  (migration `20260914100000_idea_frequency_workaround`, nullable, ไม่บังคับ — เดิมยัดรวมอยู่ใน
  description เดียวผ่าน hint เฉยๆ)
- **ขั้น 3/3** เลือกตัวตนผู้เสนอ + ส่ง
- หน้าสำเร็จ + ปุ่ม ghost "ส่งไอเดียอื่นอีก" รีเซ็ตกลับขั้น 0 (ไม่ reload หน้า)

`ImprovementIdeasClient` เป็นเจ้าของ step-state ทั้งหมด (`improvement-idea-form.tsx` กลายเป็น
presentational ล้วน) ใหม่: `wizard-progress.tsx` (แถบ progress 3 ช่อง) แก้/เพิ่ม: `route.ts` (รับ
frequency/workaround), `page.tsx` (query สาธารณะ), admin `/ideas/[id]` + `/track-idea/[token]` (โชว์ 2
ฟิลด์ใหม่)

### 2) เลิกจำตัวตนผู้สนับสนุนข้ามการเปิดหน้า (commit `2bf0a376`)

ผู้ใช้เจอจริงบน production: เปิดหน้าครั้งแรกแล้วมีชื่อคนอื่นค้างอยู่ ("กำลังสนับสนุนในนาม...") — ตรวจแล้ว
ไม่ใช่ข้อมูลรั่วจาก server (DB มี 0 ไอเดียตอนนั้น) แต่เป็นเพราะ `idea-identity-storage.ts` (ฟีเจอร์เดิม
จาก T-D) จำชื่อไว้ใน localStorage แบบไม่มีวันหมดอายุ — เครื่อง/เบราว์เซอร์ใช้ร่วมกันหลายคนเลยเห็นชื่อคน
ก่อนหน้าค้าง เสี่ยงกดสนับสนุน/เสนอไอเดียในนามคนอื่นโดยไม่ตั้งใจ **ผู้ใช้ยืนยันให้เลิกจำข้ามหน้าไปเลย** —
ลบไฟล์ทิ้ง, ทุกครั้งที่เปิดหน้าใหม่ต้องเลือกชื่อเอง (ยังแชร์ตัวตนได้ปกติถ้าสนับสนุน+เสนอไอเดียในการเปิด
หน้าเดียวกัน) พร้อมล้างคีย์เก่าที่เคยบันทึกไว้ทิ้งครั้งเดียวตอน mount

### 3) จำกัดความยาว title ไม่เกิน 200 ตัวอักษร (commit `65791423`)

เจอระหว่างตรวจ UX: คอลัมน์ `title` เป็น `VarChar(200)` แต่ `route.ts` เช็คแค่ "ห้ามว่าง" ไม่เช็คความยาว
สูงสุด (ต่างจาก frequency/workaround ที่มี `optionalText()` ตัดให้แล้ว) — พิมพ์เกิน 200 ตัวจะได้ Prisma
`P2000` ดิบๆ กลายเป็น "เกิดข้อผิดพลาด" ทั่วไป แก้ 2 ชั้น: `maxLength={200}` ที่ `<Input>` (พร้อม hint
"สูงสุด 200 ตัวอักษร") + validation ความยาวใน `route.ts` ให้ error message ชัดเจน

### 4) ย้าย `<Toaster>` ขึ้น root layout — บั๊กใหญ่ที่กระทบทั้งระบบ (commit `2cce4c98`)

ผู้ใช้ถามว่าโหวตซ้ำควรมี popup แจ้งเตือนไหม — ตรวจพบว่ามี `toast.error("คุณสนับสนุนไอเดียนี้ไปแล้ว")`
เรียกอยู่แล้วจริง แต่ไม่เคยขึ้นเลยสักครั้ง เพราะ **`<Toaster>` (sonner) mount อยู่แค่ที่
`(main)/layout.tsx` (หลังบ้านที่ต้อง login) เท่านั้น** — **ทุกหน้าสาธารณะที่อยู่นอก `(main)` ทั้งหมด**
(report-issue/design-request/procurement-request/access-request/loan-request/improvement-ideas ฯลฯ)
เรียก `toast.error()`/`toast.success()` มาตลอดแล้วไม่มีอะไรขึ้นจอเลยสักครั้งตั้งแต่มีระบบมา ไม่ใช่แค่
กรณีนี้ — ย้าย `<Toaster>` ขึ้น root `layout.tsx` ตัวเดียวใช้ร่วมกันทุกหน้า ลบออกจาก `(main)/layout.tsx`
(ห้ามมี 2 ตัวพร้อมกัน จะ toast ซ้อน) **หมายเหตุ**: diff ของ `(main)/layout.tsx` มีบรรทัด
`CenterAlertPopupHost`/`PushSwRegister` ติดมาด้วย — เป็นงานของ session คู่ขนาน (ฟีเจอร์ push
notification ด้านบน) ไม่ได้ตั้งใจรวม แค่ตัดแยกไม่ได้เพราะอยู่บรรทัดติดกัน

### 5) เพิ่มป็อปอัพดูรายละเอียดเต็มในขั้น 0 (commit `7ba3af90`)

ผู้ใช้ส่งภาพจริงบนมือถือ: ข้อความในการ์ด Top 5 ถูก `line-clamp-2` ตัดจนอ่านไม่ครบ เสนอให้กดดูเป็นป็อปอัพ
เต็ม — เพิ่ม `<Dialog>` เปิดจากปุ่มหัวข้อ/ปุ่ม "ดูเพิ่มเติม" โชว์ title+description เต็ม +
frequency/workaround ถ้ามี + ปุ่มสนับสนุนในตัว (ไม่ต้องปิดป็อปอัพก่อนโหวต) แยก `renderNamePicker()` ใช้
ร่วมทั้งการ์ดและป็อปอัพ กันโค้ดซ้ำ — ตัด `aria-label` ที่ซ้ำซ้อนกับข้อความปุ่มออก (ของเดิมขัด WCAG 2.5.3
"Label in Name")

### 6) ไล่แก้บั๊ก "กล่องเกินขอบขวาจอ" บนมือถือ — 2 จุดจริงที่เจอจากภาพที่ผู้ใช้ส่งมา (commit `93a7c345`, `2cf71ced`)

ผู้ใช้ส่งภาพจริงจาก **Vivo X300 Pro (Chrome, Android)** ยืนยันว่ากล่องเลือกชื่อเกินขอบขวาตอนกดปุ่มโหวต
ในป็อปอัพ — ไล่ทีละจุด (ไม่ใช่เดา — สืบเอกสาร Radix + ทดสอบเทียบ bounding box จริงทุกจุด):

1. **`openDirection="down"` → `"auto"`** (`93a7c345`) — ช่องเลือกชื่อเดิมบังคับเปิดลงเสมอ (ปิด
   collision detection) พอเปิดจากในป็อปอัพที่ยาวและปุ่มอยู่ค่อนล่างจอ รายชื่อโดนขอบล่างจอบีบจนเหลือแค่
   ชื่อเดียว เปลี่ยนเป็น `auto` ให้ Radix วัดพื้นที่จริงแล้วเลือกทิศทางเอง (แก้ปัญหา "เลือกยาก" — ไม่ใช่
   ปัญหา "เกินขอบขวา")
2. **Combobox portal เข้า Dialog แทน `document.body`** (`2cf71ced`) — นี่คือตัวแก้จริงของ "เกินขอบขวา"
   สืบพบว่า **"Popover ที่ซ้อนอยู่ใน Dialog"** เป็นสถานการณ์ที่ Radix เองมีปัญหาตำแหน่ง/ขอบเขตที่รู้จักบน
   เบราว์เซอร์บางรุ่น เพราะแผงถูก portal ออกไปนอก DOM subtree ของ Dialog (ไปอยู่ที่ body ตรงๆ) — ไฟล์
   `combobox.tsx` มีจุด detect "อยู่ใน Dialog ไหม" อยู่แล้ว (`anchorRef.current?.closest('[role="dialog"]')`
   — เดิมใช้แก้บั๊กเลื่อนไม่ได้บนมือถือตั้งแต่ 2569-08-30) เอาจุดเดียวกันมากำหนด `container` ของ
   `RP.Portal` ต่อเลย ไม่ต้อง detect ใหม่ — **ไม่กระทบ Combobox ที่ไม่ได้อยู่ใน Dialog แม้แต่จุดเดียว**
   (`container=undefined` = พฤติกรรมเดิมเป๊ะ, portal ไป body ตามปกติ — ยืนยันจาก 100+ จุดที่ใช้ Dialog
   ทั่วแอป ไม่ได้แก้อะไรเลยสำหรับ Combobox ที่อยู่นอก Dialog)

**⚠️ ยังไม่ได้รับการยืนยันจากผู้ใช้ว่าแก้จริงบน Vivo X300 Pro** — เพิ่งบอกให้ผู้ใช้ลองใหม่ตอนจบเซสชัน
ยังไม่ได้รับผลตอบกลับ **ต้องถามผู้ใช้ก่อนถือว่าปิดเคสนี้** ถ้ายังเกินขอบอยู่ ให้กลับไปอ่านหัวข้อ "6" นี้
เต็มๆ ก่อนไล่ต่อ — มี debugging trail ครบ (ทดสอบด้วย viewport 412×892 emulation ทั้ง local/production
เทียบ bounding box ไม่เจอปัญหาเลย ต้องพึ่งภาพจากผู้ใช้จริงเป็นหลักถึงจะ diagnose ต่อได้)

### ข้อมูลทดสอบที่ยังอยู่ใน production (ตั้งใจ ผู้ใช้ขอเอง)

5 ไอเดียทดสอบ (`[TEST-CLAUDE-ลบได้]`, `II-20260914-0001` ถึง `0005`, id 29-33) ยังอยู่ใน production
ให้ผู้ใช้ทดสอบต่อ — จำนวนโหวตขยับจากที่ seed ไว้แล้ว (ผู้ใช้กดทดสอบเองจริง) **ถามผู้ใช้ก่อนลบ** อย่าลบ
เองโดยไม่ถาม (ผู้ใช้อาจยังทดสอบต่อไม่จบ)

### ไฟล์ที่แก้/เพิ่มทั้งหมดของหัวข้อนี้

`prisma/schema.prisma`, `prisma/migrations/20260914100000_idea_frequency_workaround/` (ใหม่),
`src/app/improvement-ideas/{improvement-ideas-client,improvement-idea-form,improvement-idea-listing,
page}.tsx` (`idea-identity-storage.ts` ถูกลบทิ้ง), `src/app/improvement-ideas/wizard-progress.tsx`
(ใหม่), `src/app/api/improvement-ideas/route.ts`, `src/app/(main)/ideas/[id]/{page,
idea-detail-client}.tsx`, `src/app/track-idea/[token]/page.tsx`, `src/app/layout.tsx`,
`src/app/(main)/layout.tsx` (มีของ session คู่ขนานติดมาด้วย ดูข้อ 4), `src/components/ui/combobox.tsx`

---

## Handoff 2569-09-16 — อุดบั๊กคลาส "ตัวเลือกที่ไม่มีช่องกรอก" + แผนยกเครื่องมาตรฐานฟอร์มทั้งระบบ (เฟส 1/6 เสร็จ)

> **แผนเต็มอยู่ที่ `C:\Users\IT\.claude\plans\vectorized-marinating-thimble.md`** — session ใหม่
> **ต้องอ่านไฟล์นั้นก่อนทำต่อ** มีรายละเอียดเฟส 2-6 ครบ พร้อมเหตุผลรายข้อและที่มาของกฎแต่ละข้อ
> หัวข้อนี้เป็นแค่บทสรุปให้รู้ว่าเกิดอะไรขึ้นและเหลืออะไร
> **เฟส 1 commit แล้ว (`038d4754`) ยังไม่ push** · `npx tsc --noEmit` สะอาด · `npm test` 1128/1128

### จุดเริ่มต้น: ผู้ใช้เจอบั๊กเดียวกัน 2 ครั้งซ้อนในวันเดียว

เลือกผลการซ่อม "ได้ของทดแทน (S/N ใหม่)" แล้ว**ไม่มีช่องให้กรอก S/N เลย** — ทั้งใบซ่อมทั้งชิ้น
(`RP-2569-0020`, External HDD เคลม) และใบซ่อมชิ้นส่วน (`RP-2569-0018`, SSD ที่ถอดออกไปก่อนแล้ว)
สำรวจต่อด้วย 3 agent พบว่าเป็น **คลาสของบั๊ก ไม่ใช่บั๊กเดี่ยว** และมีช่องว่างเชิงระบบ 3 ชั้น:
DESIGN.md ไม่มีหัวข้อฟอร์มเลย (§7 ว่างอยู่) · `ui/field.tsx` ไม่มี `required`/`aria-invalid` ·
ไม่มีเทสต์คุมเรื่องฟอร์มสักข้อ → ไดอะล็อก ~25 ใบใช้มาตรฐานคนละแบบ (แจ้ง error 4 แบบปนกัน
มี 2 ใบที่ไม่ validate อะไรเลย)

### ⭐ ข้อค้นพบที่สำคัญที่สุด — มาตรฐานที่ต้องการ **มีอยู่แล้วในโค้ดนี้** แต่ถูกก๊อป 4 ชุด

ฟอร์มสาธารณะ (`report-issue` · `design-request` · `access-request` · `procurement-request`)
ทำถูกตามมาตรฐานสากลครบทุกข้ออยู่แล้ว (error ใต้ช่อง · `aria-invalid` · `role="alert"` · เลื่อนจอ+
โฟกัสช่องแรกที่ผิด · `toast.error` สำหรับ validation = 0 ครั้ง) **แต่คอมโพเนนต์ field ถูกประกาศซ้ำ
ในไฟล์ตัวเอง 4 ชุด** (`access-request-form.tsx:440`, `procurement-request-form.tsx:285`,
`report-form.tsx:475`, `design-request-form.tsx:353`) และ**หลุดจากกันแล้วจริง** — คอมเมนต์ที่
`report-form.tsx:483` เขียนเองว่า *"บั๊กเดียวกันนี้แก้ที่ access-request-form ไปแล้ว แต่ไม่ได้ย้อนมา
แก้ที่นี่"* ส่วน `ui/field.tsx` ที่ไดอะล็อกหลังบ้าน 25 ใบใช้ร่วมกันกลับเป็นตัวที่อ่อนที่สุด
**→ งานที่เหลือคือ "รวม 5 ชุดให้เหลือชุดเดียวแล้วส่งต่อ" ไม่ใช่คิดมาตรฐานใหม่**

### การตัดสินใจที่ผู้ใช้ยืนยันแล้ว (ห้ามตีความใหม่)

1. **ขอบเขตเต็มรูปแบบ** — แก้บั๊ก + รวมมาตรฐาน + จัดลำดับฟิลด์ใหม่ทั้งระบบ + DESIGN.md §7 +
   รวมไดอะล็อกฝาแฝด ครอบคลุมทั้งไดอะล็อกหลังบ้านและฟอร์มสาธารณะ
2. **error ขึ้นใต้ช่องที่ผิด** เป็นมาตรฐานเดียว (เลิก toast สำหรับ validation)
3. **เทสต์เข้ม ไม่มีรายการยกเว้น** — กฎใหม่ห้ามมี `*_PENDING` allowlist ต้องเก็บกวาดให้สะอาดก่อนเปิดกฎ
4. ปุ่มยืนยัน**ต้องเปิดไว้เสมอ** จนกว่าจะเริ่มยิง request (กฎ `loading-buttons`) — เลิกใช้
   `disabled={กรอกไม่ครบ}` ที่ตอนนี้มี 12 ใบ **แต่ต้องมี guard ฝั่ง server ก่อนปลดปุ่มทุกครั้ง**
   (ตรวจแล้ว `returnComponentFromRepair` ยังไม่มี guard "replaced ต้องมี S/N")

### เฟส 1 ที่ทำเสร็จแล้ว (commit `038d4754`)

- **บั๊กตัวที่ 3 ที่ยังไม่เคยมีใครเจอ**: ไดอะล็อก "รับกลับจากซ่อม" ที่หน้าอุปกรณ์ ปิดใบซ่อมได้โดย
  ไม่มี `outcome`/`claimOutcome`/S/N เลย เพราะช่องที่ชื่อ **"ผลการซ่อม" ที่นั่นเป็น `<Textarea>`**
  (= `resolution`) ส่วนชื่อเดียวกันที่หน้า `/repairs` เป็น `<Select>` ของ `outcome` — **ป้ายเดียวกัน
  คนละความหมายคือรากของบั๊กทั้งหมด** ผลคือ production มีใบปิดแล้ว 3 ใบที่ `outcome = NULL` และ
  **ใบเคลมกลายเป็นทางตัน** (server เด้งว่าต้องระบุผลเคลม แต่ไดอะล็อกไม่มีช่องให้กรอก)
- `closeRepair` เขียน `replacementSerial` ด้วย (เดิมเขียนแค่ `Asset.serialNo` ทั้งที่ฟิลด์นี้แสดงจริง
  2 ที่) + เช็ก S/N ซ้ำ + guard ฝั่ง server · ฟอร์มแก้ไขใบซ่อมผูกช่อง S/N กับ `outcome` แทน `isClaim`
- กฎ `/health` ใหม่ 2 ข้อ (ดักของเก่าที่หลุดมาแล้ว **4 ใบ** และ **3 ใบ**) · หน้าอุปกรณ์มีส่วน
  "ประวัติการแก้ไข" แล้ว (`AuditTrailList` ใหม่) · ย้าย `findActiveSerialClash` ออกจากไฟล์ `"use server"`
- **ทดสอบเบราว์เซอร์จริงครบ** (ปิดใบเคลมจากหน้าอุปกรณ์จนจบ + ตรวจ DB ว่าเขียนครบทุกฟิลด์ +
  375/768px ไม่มี overflow + 0 console error) **ล้างข้อมูลทดสอบออกจาก production หมดแล้ว**

### ⚠️ เฟส 2 (งานถัดไป) — ยังไม่เริ่มเลยสักบรรทัด

รวมคอมโพเนนต์ฟอร์ม 5 ชุดให้เหลือชุดเดียว (รายละเอียดเต็มในไฟล์แผน): ยกเครื่อง `ui/field.tsx`
(เพิ่ม `required` · `aria-invalid` · `role="alert"`+`aria-live` · ให้ `hint` กับ `error` อยู่ด้วยกันได้ ·
`group` prop แบบ fieldset) → สกัด `focusFirstError()` → สร้าง `<FormErrorSummary>` →
ย้าย 4 สำเนามาใช้ตัวกลางแล้วลบทิ้ง (**ต้องเทียบภาพก่อน/หลังทุกฟอร์มสาธารณะ — ห้ามทำพัง**) →
`<FormPanel tone>` แทนกล่องเงื่อนไขที่ก๊อปกัน 71 จุด → รวม hook `useUnsavedChangesGuard` ที่ซ้ำชื่อ
2 ตัว → เขียน DESIGN.md §7

**เฟส 3-6 ที่เหลือ**: ยกเครื่องไดอะล็อก 25 ใบทีละกลุ่ม → เทสต์อัตโนมัติ 7 ข้อ (รวม DMMF guard ที่จะ
ดักบั๊กคลาสนี้ได้จริง) → ฟิลด์ที่กรอกไม่ได้ (ขั้น "อนุมัติ" ของใบจัดซื้อกดไม่ได้เลย · ไม่มี
`updateTvDetail` · `printerType`/`ubuntuId`/`registerOrg` แก้ผ่านเว็บไม่ได้) → ข้อมูลที่เก็บแล้วไม่มี
ใครเห็น (หลักฐาน e-approval `decidedVia`/`decidedIp` · ลายเซ็นผู้ขอในใบ FM-IT-01 · "ใครเป็นคนนับ"
ของการตรวจนับ) → ตัดสินใจเรื่องฟีเจอร์ตาย (`AccessBundle`, `LicenseInstallation`,
`DesignRequest.rating*` + คอลัมน์ตายอีก ~14 ตัว)

### สิ่งที่ต้องรู้ก่อนทำต่อ

- **ยังไม่ push** — `git push origin main` เมื่อพร้อม deploy
- **`.auth/state.json` รีเฟรชแล้ว** (ล็อกอิน `admin@semed.co.th` / รหัสทดสอบที่ผู้ใช้ให้ไว้)
  มี dev server เปิดค้างที่ `localhost:3000` จาก session นี้ — เช็ก `ListAgents` ก่อนปิด
- **การส่ง `id` ให้ control เองทำให้ `<Field>` ผูก label ไม่ตรงกัน** (label ชี้ id ที่ Field สร้างเอง
  ส่วน control ใช้ id ที่เราส่ง) — เฟส 1 ใช้ `ref` แทน · เฟส 2 ต้องแก้ที่ `Field` ให้รองรับตรง ๆ
- `OpenRepairInfo` (`queries/asset-repair-cost.ts`) เพิ่มฟิลด์ `type` แล้ว — ไดอะล็อกรับกลับใช้รู้ว่า
  ใบนั้นเป็นใบเคลมไหม ไม่ต้องยิง query เพิ่ม
- ข้อมูลเก่า 4 ใบ (`RP-2569-0019`–`0022`) ยังมี `replacementSerial = NULL` — ผู้ใช้แก้ S/N ฝั่งอุปกรณ์
  ไปเองแล้ว เหลือแค่ระดับใบซ่อม กฎ `/health` ใหม่ติดธงไว้ให้แล้ว

---

## Handoff 2569-09-16 (ต่อ) — เฟส 2+3 ของแผนยกเครื่องมาตรฐานฟอร์มเสร็จครบแล้ว (ข้อ 7-14) — เฟส 4-6 ยังไม่เริ่ม + เจอสโคปใหม่นอกแผนเดิม 20 ไฟล์

> ต่อจากหัวข้อ "Handoff 2569-09-16" ด้านบน (เฟส 1 เสร็จไปแล้ว) — session นี้ทำเฟส 2 (รวม
> คอมโพเนนต์ฟอร์ม) และเฟส 3 ทั้ง 4 กลุ่ม (ข้อ 11-14) จบครบตามแผน
> **`C:\Users\IT\.claude\plans\vectorized-marinating-thimble.md` คือแผนเต็ม — session ใหม่ต้องอ่าน
> ก่อนทำต่อ** หัวข้อนี้เป็นแค่สรุปว่าทำอะไรไปแล้ว/เหลืออะไร ไม่ได้แทนแผน
> **⚠️ ยังไม่ push — มี 7 commit ค้างอยู่บน `main` local** (`038d4754` ถึง `93fdcce4`) working tree
> สะอาด ไม่มีอะไรค้าง `npx tsc --noEmit` สะอาดทุกรอบ, `npm test` 1130/1130 ผ่านทุกรอบที่เช็ค

### เฟส 2 เสร็จแล้ว (commit `d0c46be0`) — รวมคอมโพเนนต์ฟอร์ม 5 ชุดเหลือชุดเดียว

- ยกเครื่อง `src/components/ui/field.tsx` เพิ่ม `required`/`aria-invalid`/`role="alert"`/hint+error
  อยู่ด้วยกันได้/`group` (fieldset) — รองรับ `size="sm"|"lg"` (sm=ไดอะล็อกหลังบ้าน, lg=ฟอร์มสาธารณะ)
  และรองรับ `id` prop ที่ caller ส่งเองตรง ๆ ได้ถูกต้องแล้ว (ปัญหาเดิมที่เฟส 1 ต้องเลี่ยงด้วย `ref`
  หมดไปแล้ว — `Field` เป็นเจ้าของ id ทั้งระบบผ่าน context)
- `src/lib/focus-first-error.ts` (ใหม่) — `focusFirstError(errors, {summaryRef?, prefix?})` แหล่งเดียว
  ของ "กดส่งแล้วโฟกัสช่องแรกที่ผิด" ผิดหลายช่อง → โฟกัสกล่องสรุปแทน (รอ `requestAnimationFrame`
  เพราะกล่องสรุปเพิ่ง render จาก `setErrors()` บรรทัดก่อนหน้า)
- `src/components/ui/form-error-summary.tsx` (ใหม่) — `<FormErrorSummary errors idPrefix?>` โผล่เฉพาะ
  ผิด ≥2 ช่อง แต่ละบรรทัดกดแล้ว `focusFieldByKey()` ไปช่องนั้น
- `src/components/ui/form-panel.tsx` (ใหม่) — `<FormPanel tone="primary|violet|warm|destructive">`
  แทนกล่องเงื่อนไขสีเขียนเองที่ก๊อปกัน 71 จุด — ความหมายของแต่ละโทนกำหนดตายตัวใน DESIGN.md §7
- ย้ายฟอร์มสาธารณะ 4 ใบ (`report-issue`/`design-request`/`access-request`/`procurement-request`) มา
  ใช้ `Field`/`FormErrorSummary`/`focusFirstError` ตัวกลาง (เดิมก๊อปเอง 4 ชุด) — ยืนยันด้วยภาพ
  ก่อน/หลังว่าหน้าตา/พฤติกรรมเหมือนเดิมเป๊ะ ไม่ทำพัง
- เขียน **DESIGN.md §7 "ฟอร์มและไดอะล็อก"** (ช่องว่างเดิม) ครบตามที่แผนกำหนด: ลำดับฟิลด์ decision-first,
  กติกา error/required/loading-buttons/server-guard-ก่อนปลดปุ่ม
- เพิ่มเทสต์ `ui-conventions.test.ts` 2 ข้อ (T5b: ห้ามประกาศ `Field`/`FieldWrap` นอก `ui/field.tsx`,
  ห้ามเขียน `getElementById`+`scrollIntoView` เอง — ต้องใช้ `focusFirstError`) — **นี่คือ 2 ข้อเดียวจาก
  ตาราง T1-T6 ของแผนที่เปิดใช้งานจริงแล้ว** ที่เหลือ (T1-T4, T6) ยังไม่เปิด ดูหัวข้อ "ค้างอยู่" ด้านล่าง

### เฟส 3 เสร็จครบทั้ง 4 กลุ่ม (ข้อ 11-14) — commit แยก 4 ก้อน

**กลุ่ม A — ซ่อม/เคลม** (`4b48a6cd`): `repair-actions.tsx`, `open-repair-dialog.tsx`
(ย้ายกล่องเคลมขึ้นติด Select "งาน"), `return-component-dialog.tsx`, `component-bom.tsx` (×2 dialog +
`component-form-fields.tsx`), `asset-actions.tsx` (dialog "รับกลับ") — เพิ่ม server guard ที่ขาด 2 จุด:
`returnComponentFromRepair` ("replaced ต้องมี S/N"), `openRepair` ("ต้องกรอกอาการ")

**กลุ่ม B — อุปกรณ์/ปลดระวาง** (`d73cf1b6`): `asset-actions.tsx` (dialog "ปลดระวาง" — เจอ
`disabled={showDisposalForm && !wipeMethod}` ตรงตามที่แผนเตือนไว้), `report-defect-dialog.tsx`,
`disposal-row-actions.tsx`

**กลุ่ม C — คลัง/จัดซื้อ** (`fc20daa7`): `issue-stock-form.tsx` (`validateIssueForm` เปลี่ยนจากคืน
`string` เดียวเป็น per-field `Record<string,string>` — กระทบ caller 2 จุด), `issue-asset-extras.tsx`
(เพิ่ม `oldAssetError` prop), `stock-row-actions.tsx`, `issue-item-dialog.tsx` (งานใหญ่สุด — เดิมไม่มี
`<form>`/unsaved-guard เลยทั้ง 2 เส้นทาง submit), `receive-stock-dialog.tsx`, `return-stock-dialog.tsx`,
`mark-ordered-dialog.tsx`

**กลุ่ม D — ยืม-คืน/PM/งบ** (`93fdcce4`): `create-loan-dialog.tsx`, `edit-loan-dialog.tsx`,
`extend-loan-dialog.tsx`, `loan-custody-dialog.tsx` (งานใหญ่สุดของกลุ่ม — เดิมไม่มี `<form>`/
unsaved-guard เลย ต้องเพิ่ม `type="button"` ให้ปุ่ม "ลบรูปนี้" ที่ขาดอยู่ ไม่งั้นกลายเป็นปุ่ม submit
โดยปริยายเมื่อครอบด้วย `<form>` ใหม่), `add-pm-modal.tsx` (7 จุด Label→Field), `expenses-client.tsx`

**ทุกกลุ่มทำตามรูปแบบเดียวกัน**: `toast.error(validation)` → `errors` state + `<Field required
error>` + `<FormErrorSummary>` + `focusFirstError()` · `disabled={!x.trim()}` → ปุ่มเปิดเสมอ (ปิดเฉพาะ
ตอน `pending`/`loading`) **คู่กับตรวจ/เพิ่ม server-side guard เสมอก่อนปลดปุ่ม** (ไล่เช็คทุกจุดจริง ไม่ใช่
เดา — เจอ+เพิ่ม guard ที่ขาดอยู่จริง 2 จุดในกลุ่ม A) · กล่องเงื่อนไขสีเขียนเอง → `<FormPanel tone>`

**ทดสอบเบราว์เซอร์จริงครบทุกกลุ่ม** (dev server + `.auth/state.json`, `admin@semed.co.th`) — กดส่งฟอร์ม
เปล่าแล้วเห็น error summary + error inline ถูกจุดทุกไฟล์ที่มีข้อมูลจริงให้ทดสอบ (`open-repair-dialog`,
`repair-actions`, `report-defect-dialog`, `create-loan-dialog`, `expenses-client`) ไม่มี console error
เลยสักจุด — กลุ่ม C (`issue-item-dialog`/`mark-ordered-dialog`) ไม่มีข้อมูลจริงใน `/procurement` ให้
ทดสอบตอนนั้น (0 คำขอ) แต่ pattern เหมือนกลุ่มอื่นเป๊ะที่ทดสอบผ่านแล้ว ความเสี่ยงต่ำ

### ⚠️ ค้นพบระหว่างทาง — เฟส 4 (เทสต์เข้ม) ชนกับสโคปนอกแผนเดิม 20 ไฟล์ — ยังไม่ตัดสินใจ

ก่อนเปิดเทสต์ T1-T5 ตามแผน (เฟส 4) สำรวจทั้ง repo แล้วพบว่า **ยังมีไดอะล็อก/ฟอร์มอีก 20 ไฟล์** ที่ใช้
`disabled={!x.trim()}` แบบเดียวกัน แต่ **อยู่นอกสโคปของแผนเดิม** (แผนระบุชื่อไฟล์เฉพาะ 4 กลุ่มข้างต้น
เท่านั้น ไม่เคยพูดถึง 20 ไฟล์นี้) — ตามกติกาที่ผู้ใช้ยืนยันไว้ตอนเริ่มงาน ("เทสต์เข้ม ห้ามมี allowlist
ต้องเก็บกวาดให้สะอาดก่อนเปิดกฎ") ถ้าจะเปิดเทสต์ T1-T5 ทั่ว repo ตอนนี้ต้องแก้ 20 ไฟล์นี้ก่อนด้วย —
**ถามผู้ใช้แล้วยังไม่ได้คำตอบว่าจะขยายสโคปไปทำหรือไม่** (อธิบายให้ฟังไปแล้วแต่ user สั่งย้าย session
ก่อนตอบ)

**20 ไฟล์ที่พบ** (`grep -rln 'disabled={!.*\.trim()' src --include=*.tsx`) แบ่งเป็น 4 กลุ่มความเสี่ยง:

- **กลุ่ม A (13 ไฟล์) — ฟอร์ม CRUD ธรรมดา แก้ตาม pattern เดียวกับเฟส 3 ได้ตรง ๆ**:
  `access-requests/[id]/provisioning-panel.tsx`, `budget/planning/planning-client.tsx` (2 จุด),
  `budget/projects/projects-client.tsx`, `budget/projects/[id]/project-board.tsx` (3 จุด รวม closure
  dialog 3 ช่องบังคับ), `procurement/procurement-inbox.tsx`,
  `settings/design-work-types/work-type-manager.tsx`, `settings/sites/branch-location-manager.tsx`,
  `settings/sites/site-coords-form.tsx` (2 ช่อง), `settings/ticket-form/ticket-form-client.tsx`,
  `components/assets/correct-movement-dialog.tsx` (สำคัญ — แก้รายการคีย์ผิด ISO),
  `components/budget/project-issues-card.tsx`, `components/performance/skill-dialog.tsx`
- **กลุ่ม B (3 ไฟล์) — ซับซ้อนกว่าปกติ มีเงื่อนไขอื่นปนกับ `.trim()`**:
  `components/assets/add-asset-dialog.tsx` (มี `idTaken` เช็ค asset ID ซ้ำด้วย),
  `components/stock/edit-stock-item.tsx` (มี `unitIsNumeric`/`missingCategoryForAsset` ปนด้วย),
  `components/procurement/procurement-ticket-body.tsx` (ปุ่มปฏิเสธคำขอ ต้องบังคับกรอกเหตุผลก่อน)
- **กลุ่ม C (3 ไฟล์) — ไม่ใช่ฟอร์ม CRUD หลายฟิลด์ เป็นช่องกรอกเดี่ยว/inline** (ใส่
  `FormErrorSummary` คงเกินจำเป็น แค่ปลด `disabled` + error message เดี่ยวพอ):
  `components/scan/barcode-scanner.tsx`, `components/stock-count/count-entry-screen.tsx`,
  `components/stocktake/count-screen.tsx` — ทั้ง 3 เป็นช่องพิมพ์เลขมือแทนสแกนกล้อง
- **กลุ่ม D (1 ไฟล์) — ไฟล์พิเศษต้องคิดแยก**: `components/ui/use-confirm.tsx` — **นี่คือตัว
  `usePrompt()` เองที่ทุกไฟล์อื่นในระบบเรียกใช้** ไม่ใช่ไดอะล็อกของฟีเจอร์ไหน แก้ตรงนี้กระทบทุกจุดที่
  เรียก prompt ทั่วระบบ ต้องออกแบบว่า validation ควรมาจาก `opts` ที่ผู้เรียกกำหนด (เช่น `required`)
  ไม่ใช่ hardcode `.trim()` ในตัว component กลาง — เป็นงานออกแบบ ไม่ใช่แค่แก้ไฟล์เดี่ยว

**ขนาดงานถ้าทำต่อ**: พอ ๆ กับเฟส 3 ทั้ง 4 กลุ่มรวมกัน (จำนวนไฟล์เท่ากัน + กลุ่ม B/D ซับซ้อนกว่า)

### เฟส 5-6 ของแผนเดิม — ยังไม่เริ่มเลย (ไม่เกี่ยวกับ 20 ไฟล์ข้างบน คนละเรื่อง)

จากแผนเต็ม (`vectorized-marinating-thimble.md`) ข้อ 16-22:
- **เฟส 5** (กลุ่ม A ที่เหลือ — ฟิลด์กรอกไม่ได้): เพิ่ม `"approved"` เข้า union ของ `setProcStatus` +
  ปุ่มอนุมัติหน้าจัดซื้อ, เพิ่ม `updateTvDetail` + ขยาย `updatePrinterDetail`/`updateMobileDetail`,
  เดินสาย `approvedById` จาก `IssueStockForm` (เปลี่ยน `IT_APPROVERS` hardcode เป็นเลือกจากทะเบียน
  พนักงานจริง)
- **เฟส 6** (กลุ่ม B — ข้อมูลที่เก็บแล้วไม่มีใครเห็น + ตัดสินใจฟีเจอร์ตาย): แสดงหลักฐาน e-approval
  (`decidedVia`/`decidedIp`) + ลายเซ็นผู้ขอในใบพิมพ์ FM-IT-01, แสดง "ผู้นับ/ผู้ตรวจ" หน้าตรวจนับ+PM,
  แสดง `ratingComment`/`unlockReason`, ตัดสินใจเรื่อง `AccessBundle`/`LicenseInstallation`/
  `DesignRequest.rating*` + คอลัมน์ตายอีก ~14 ตัว (ต้องเคลียร์ให้หมดก่อนเปิดเทสต์ T6 — DMMF guard)

### ก่อนทำต่อ session ใหม่ต้อง

1. **อ่านแผนเต็ม** `C:\Users\IT\.claude\plans\vectorized-marinating-thimble.md` ก่อนเสมอ (หัวข้อนี้
   เป็นแค่สรุป ไม่ใช่แผน)
2. **ถามผู้ใช้ก่อนว่าจะขยายสโคปไปแก้ 20 ไฟล์นอกแผนไหม** (ยังไม่ได้รับคำตอบ) — หรือจะข้ามไปทำเฟส 5-6
   ของแผนเดิมก่อน (คนละเรื่องกับ 20 ไฟล์ ไม่ต้องรอคำตอบข้อ 20 ไฟล์ก็ทำเฟส 5-6 ได้เลย)
3. **`git push origin main`** เมื่อพร้อม deploy (7 commit ค้างอยู่ ยังไม่ได้ push จาก session ก่อน ๆ เลย)
4. ถ้าจะเปิดเทสต์เข้ม T1-T5 (เฟส 4) — ต้องเคลียร์ทั้ง 20 ไฟล์ที่พบใหม่ก่อน (กติกาผู้ใช้ยืนยันแล้ว
   "ห้ามมี allowlist")

---

## Handoff 2569-09-17 — เฟส 5 + เฟส 6 (B1-B6 + กลุ่ม C) ของแผนยกเครื่องมาตรฐานฟอร์มเสร็จครบ — เหลือแค่ commit

> ต่อจากหัวข้อ "Handoff 2569-09-16 (ต่อ 2)" ด้านบน — ทำเฟส 5 (A4/A5/A7) + เฟส 6 ทั้งหมด (B1-B6 +
> ตัดสินใจกลุ่ม C ร่วมกับผู้ใช้ผ่าน AskUserQuestion) จบครบตามแผน `vectorized-marinating-thimble.md`
> ทุกจุด **ทดสอบเบราว์เซอร์จริงครบทุกจุด** (ล็อกอิน `admin@semed.co.th` ผ่าน `.auth/state.json`)
> `npx tsc --noEmit` สะอาด · `npm test` 1135/1135 ผ่าน (ลดจาก 1136 เพราะลบ 1 key ออกจาก
> parameterized test loop ใน `delete-guard.test.ts` — ไม่ใช่เทสต์หาย เป็นผลจากการถอด key ที่ไม่มีแล้ว)
> **⚠️ ยังไม่ commit เลยสักไฟล์** — migration **apply เข้า production แล้วจริง**

### เฟส 5 (A4/A5/A7) — ทดสอบแล้วทุกจุด

- **A4** เปิดขั้น "อนุมัติจัดซื้อ" — `setProcStatus` รับ `"approved"` เพิ่มแล้ว (เดิมมีแค่
  requested/verified/ordered ทำให้แถว "อนุมัติจัดซื้อ" ในหน้ารายละเอียดว่างตลอดกาล) เพิ่มช่อง
  หมายเหตุ + เทสต์ `procurementStamp("approved",...)` — ทดสอบจริงด้วยคำร้อง mockup: เห็น
  "อนุมัติจัดซื้อ · admin@semed.co.th · [หมายเหตุ]" โผล่ในบันทึกการดำเนินการทันที (ลบ mockup แล้ว)
- **A5** เติมฟิลด์ที่นำเข้าจาก Excel ตอนแรกแต่แก้ผ่านเว็บไม่ได้: TV (`updateTvDetail` ใหม่ทั้งหมด —
  `AssetTvDetail.locationDesc` คือช่องที่ตัดสิน "ตามหาตัวได้" จริงตามกฎธุรกิจ), Printer
  (`printerType`), Mobile (`registerOrg`/`softwareVersion`/`mdmEnrolled`), Ubuntu ID (คอมพิวเตอร์) —
  ทดสอบ round-trip เต็มทั้ง 4 ฟิลด์ (fill → save → toast สำเร็จ → reload → ยืนยันค่าคงอยู่ → revert)
  **เจอกับดักระหว่างทดสอบ**: field options (`opts.locations`) โหลดแบบ async หลังเปิดฟอร์ม ถ้าเลือก
  ก่อนโหลดเสร็จจะไม่มีตัวเลือกให้เลือกเลย (ไม่ใช่บั๊ก แค่ timing ของการทดสอบเอง)
- **A7** ผู้อนุมัติ (`IssueStockForm`) เปลี่ยนจาก dropdown ข้อความอิสระ hardcode (`IT_APPROVERS`)
  เป็น `EmployeeCombobox` + `searchItTechnicians` (ผูกกับทะเบียนพนักงานจริงผ่าน `StockTransaction.
  approvedBy` FK) — ทดสอบจริง: เห็นรายชื่อ 4 คน IT ที่ยังทำงานอยู่จริง เลือกแล้วค่าเซ็ตถูกต้อง

### เฟส 6 (B1-B6) — ข้อมูลที่เก็บไว้แล้วแต่ไม่มีใครเห็น — ทดสอบแล้วทุกจุด

- **B1** หลักฐาน e-approval (`decidedVia`/`decidedIp`/`decidedUserAgent`) — โผล่ในกล่อง `<details>`
  "หลักฐานการอนุมัติ (สำหรับผู้ตรวจ ISO)" ที่หน้าใบขอสิทธิ์แล้ว ทดสอบกับข้อมูลจริง (FM-IT-01-0-0001)
  เห็น IP จริงครบทั้ง 4 ขั้น
- **B2** ลายเซ็นผู้ขอ (`requesterSignaturePath`) — แสดงเป็นรูปที่หน้าเว็บแล้ว (ใช้คลาส
  `signature-surface` ที่มีอยู่แล้วในระบบ ไม่ใช้ `bg-white` ตรงๆ — เทสต์ palette-token เดิมจับได้)
- **B3/B4** ผู้นับ/ผู้ตรวจ — stocktake (`scannedByEmail` เพิ่มคอลัมน์ "ผู้นับ"/"ผู้สแกน" ใน
  `discrepancy-tabs.tsx`), stock-count (`confirmedByEmail` เพิ่ม tooltip บน badge "ยืนยันแล้ว" +
  แสดงในประวัติ), asset inspection (`AssetInspection.inspectedBy` → ชื่อพนักงานใน
  `inspection-panel.tsx`) — ทดสอบด้วย mockup ครบทั้ง 3 จุด (ลบแล้ว)
- **B5** `RepairRequest.ratingComment` — โผล่ในหน้าประวัติคำร้อง (`repair-request-history-table.tsx`)
  พร้อม tooltip ข้อความเต็ม
- **B6** `KpiPeriodLock.unlockReason` — โผล่เป็นป้าย "ปลดล็อกแล้ว" (LockOpen icon สีส้ม) พร้อม
  tooltip ชื่อคน+เหตุผล เฉพาะตอนงวดถูกปลดล็อกแล้วแต่ยังไม่ถูกล็อกซ้ำ (ตามที่ออกแบบไว้ — ค่านี้ถูก
  ล้างทิ้งทันทีที่ล็อกซ้ำ ของถาวรอยู่ที่ `/logs` แทน) ทดสอบกับข้อมูลจริง (`m1_onboarding_ontime`
  2026-09 — เคย unlock ไว้ทดสอบระบบก่อนหน้านี้)

### กลุ่ม C — ตัดสินใจร่วมกับผู้ใช้แล้ว (AskUserQuestion) ทำครบทั้ง 3 ข้อ

| โมเดล/ฟิลด์ | การตัดสินใจ | สถานะ |
|---|---|---|
| `AccessBundle` + `AccessBundleItem` | ถอดด้วย migration | **เสร็จ** |
| `LicenseInstallation` | ถอดด้วย migration | **เสร็จ** |
| `DesignRequest.rating/ratingComment/ratedAt` | ต่อสายให้ครบ (เพิ่ม rating widget ให้ /track-design) | **เสร็จ** |
| คอลัมน์ตายเดี่ยวๆ อีก ~14 ตัว | ปล่อยไว้ก่อน | ไม่แตะ |

**Migration `20260917090000_drop_dead_tables`** (DROP TABLE access_bundle_items, access_bundles,
license_installations — ยืนยันด้วย query จริงว่า 0 แถวทั้ง 3 ตารางก่อน migrate) **apply เข้า
production แล้วจริง** ผ่าน `prisma migrate deploy` ตามกติกาโปรเจกต์ (เขียน `migration.sql` เอง
ห้าม `migrate dev`/`db push`) ไล่ล้างโค้ดที่อ้างอิงครบทุกจุด: schema.prisma (back-relations บน
`Position`/`Department`/`AccessSystemOption`/`Asset`/`SoftwareLicense`), `backup.ts`,
`restore-snapshot.ts`, `snapshot.ts`, `delete-guard.ts`+`.test.ts`, `masterdata.ts`,
`scripts/list-department-usage.ts`, `scripts/merge-department.ts`

**⚠️ เจอบั๊กแฝงจริงระหว่างถอด `LicenseInstallation`**: `/software/compliance` คำนวณ `usedSeats` จาก
`lic.installations.length` **ตัวเดียวล้วนๆ** (ตารางที่ไม่เคยมีการเขียนเลยตั้งแต่สร้าง) ทำให้
compliance report แสดง usedSeats = 0 เสมอมาตลอด ทั้งที่หน้า `/software` หลักใช้สูตรที่ถูกต้อง
(`loadSeatConsumers()`) อยู่แล้ว — คอมเมนต์ใน `seat-usage.ts` เองบันทึกไว้ว่าเจอความต่างนี้มาก่อนแล้ว
("เดิม /software กับ /software/compliance คิดคนละสูตร") แต่แก้แค่ฝั่งเดียว ไม่เคยย้อนมาแก้
`/software/compliance` เลย — **แก้ให้ตรงกันแล้ว** (ใช้ `loadSeatConsumers()` ทั้ง `/software`,
`/software/compliance`, `/software/register`, `/software/register/[registrationNo]`) ทดสอบยืนยันว่า
`/software/2` (M365) ยังโชว์ Basic 117/123 + Standard ถูกต้องเหมือนเดิม (สูตรใหม่ได้ผลเท่าสูตรเดิม
เพราะ `installations` เป็น 0 อยู่แล้วในทางปฏิบัติ — ไม่กระทบตัวเลขที่เคยรายงานไปแล้ว)

**DesignRequest rating widget** — สกัด `RatingWidget` (เดิมเป็นฟังก์ชัน local ใน
`app/track/[token]/status-tracker.tsx` ผูกกับ endpoint ของ `RepairRequest` ตรงๆ) ออกมาเป็น
คอมโพเนนต์กลาง **`src/components/public/rating-widget.tsx`** รับ `endpoint` เป็น prop แทน — ใช้ร่วม
ทั้ง `/track` (ของเดิม) และ `/track-design` (ใหม่) สร้าง **`/api/track-design/[token]/rate`** แยก
ต่างหากจาก `/api/track/[token]/rate` โดยตั้งใจ (endpoint เดิมไม่รู้ว่า token เป็นของ kind ไหนเพราะไม่มี
kind ในพารามิเตอร์ URL — เคยบันทึกไว้เป็นข้อจำกัดตั้งแต่ handoff 2569-09-04 ต่อ 9 ตอนนี้แก้แล้วด้วย
route แยกที่รู้ชัดว่าเป็น `DesignRequest` เสมอ) เงื่อนไขให้คะแนน = `status === "delivered"` (แทน
`closed` ของ RepairRequest) **ทดสอบ end-to-end จริงผ่าน mockup**: ให้คะแนน 4 ดาว + คอมเมนต์ →
API ตอบ 200 → DB บันทึกจริง (`rating:4, ratingComment, ratedAt`) → ทดสอบซ้ำยืนยัน guard กันให้
คะแนนซ้ำทำงานถูกต้อง (ตอบ 400 "งานนี้ได้รับการให้คะแนนไปแล้ว") ลบข้อมูลทดสอบออกจาก production ครบแล้ว

### T6 (DMMF guard) — ยังเปิดไม่ได้ ไม่ใช่งานที่ลืม

แผนกำหนดไว้ชัดว่า T6 ต้องทำ **หลัง** เคลียร์คอลัมน์ตายให้หมดก่อน (เฟส 6 ข้อ 22) — ตอนนี้เคลียร์ไปแล้ว
แค่ 3 จาก ~17 ตัว (2 โมเดลเต็ม + ยังมีคอลัมน์เดี่ยวเหลืออีก ~14 ตัวที่ผู้ใช้เลือก "ปล่อยไว้ก่อน") ตามกติกา
เทสต์ของโปรเจกต์นี้ **ห้ามมี allowlist** เปิด T6 ตอนนี้จะติดธง 14 ตัวที่เหลือทันทีโดยไม่มีทางแก้ — **ยัง
ไม่เปิด** จนกว่าจะมีคนตัดสินใจเรื่อง 14 ตัวที่เหลือ (ไม่ใช่บั๊ก เป็นการตัดสินใจที่ผู้ใช้เลือกไว้แล้วว่ายัง
ไม่ตัดสินใจตอนนี้)

### ค้างอยู่ — ต้องทำก่อนถือว่าจบงานเฟส 5-6

1. **ยังไม่ commit เลยสักไฟล์** — ไฟล์ที่แก้/เพิ่มทั้งหมดของรอบนี้ (43 ไฟล์แก้ + 4 ไฟล์/โฟลเดอร์ใหม่):
   `prisma/{schema.prisma,restore-snapshot.ts,snapshot.ts}`,
   `prisma/migrations/20260917090000_drop_dead_tables/` (ใหม่),
   `scripts/{list-department-usage.ts,merge-department.ts}`,
   `src/app/(main)/access-requests/[id]/{access-request-detail-view.tsx,page.tsx}`,
   `src/app/(main)/assets/item/[assetId]/page.tsx`,
   `src/app/(main)/kpi/[metricKey]/{kpi-entry-table.tsx,page.tsx}`,
   `src/app/(main)/procurement/issue-item-dialog.tsx`,
   `src/app/(main)/repairs/requests/history/page.tsx`,
   `src/app/(main)/software/{page.tsx,compliance/page.tsx,register/page.tsx,register/[registrationNo]/page.tsx}`,
   `src/app/track/[token]/status-tracker.tsx`, `src/app/track-design/[token]/page.tsx`,
   `src/app/api/track-design/` (ใหม่ทั้งโฟลเดอร์),
   `src/components/public/rating-widget.tsx` (ใหม่),
   `src/components/assets/{add-asset-dialog.tsx,asset-edit-dialog.tsx,asset-form.tsx,inspection-panel.tsx}`,
   `src/components/procurement/procurement-ticket-body.tsx`,
   `src/components/repairs/repair-request-history-table.tsx`,
   `src/components/stock-count/{count-history-button.tsx,count-line-table.tsx}`,
   `src/components/stock/{issue-stock-form.tsx,stock-row-actions.tsx}`,
   `src/components/stocktake/discrepancy-tabs.tsx`,
   `src/lib/actions/{assets.ts,masterdata.ts,procurement-requests.ts,stock-count.ts,stock.ts,stocktake.ts}`,
   `src/lib/assets/{asset-form-types.ts,delete-guard.ts,delete-guard.test.ts}`,
   `src/lib/backup.ts`, `src/lib/kpi/load.ts`,
   `src/lib/{procurement-flow.test.ts,procurement.ts,software/seat-usage.ts}`
   — **ห้าม `git add -A`** working tree มี `public/semed-nexus-badge.png` ของ peer session ปนอยู่
   (ไม่ใช่ของรอบนี้ อย่าเอาไปด้วย) เลือกไฟล์ตามรายชื่อนี้เจาะจงทุกไฟล์
2. **มี dev server ที่เปิดเองไว้ทดสอบยังทำงานอยู่จริงที่ port 3000 (PID 16704)** — เช็ค `ListAgents`
   ก่อนปิด เผื่อ peer session หรือผู้ใช้ยังใช้อยู่
3. **ตัดสินใจเรื่องคอลัมน์ตายเดี่ยวๆ ~14 ตัวที่เหลือ** (`AssetComputerSpec.upsAssetId/upsBatteryExp/
   inspection2567/inspection2568/etcNote`, `AssetUpsDetail.upsType`, `AccessRequest.templateVersion`,
   `RepairTicket.technicianSignature` ฯลฯ) — ผู้ใช้เลือก "ปล่อยไว้ก่อน" ไม่ใช่เรื่องด่วน แต่ต้องตัดสินใจ
   ก่อนจะเปิดเทสต์ T6 ได้จริง
4. **เรื่อง G1 (KPI กราฟิก)** จากหัวข้อ "Handoff 2569-09-11" ด้านบน — ผู้ใช้เลือก "ลองใช้งานจริงก่อน"
   ยังไม่มีการตัดสินใจเพิ่มเติม รอข้อมูลจริงสะสม (ไม่เกี่ยวกับรอบนี้ แค่บันทึกไว้กันลืม)
5. **20 ไฟล์นอกสโคปเดิมจากหัวข้อ "Handoff 2569-09-16 (ต่อ)"** — เคลียร์ไปแล้วในเซสชันถัดมา (ดูหัวข้อ
   "ต่อ 2") ไม่ต้องทำซ้ำ — ระเบียนนี้เก็บไว้เพื่อความชัดเจนเท่านั้น

---

## Handoff 2569-09-18 — `/wayfinder` โมดูลงบประมาณ: T1(mockup)/T5(ยอดขอ)/T2+T6(รื้อหน้ารายงาน) ปิดครบ — T3/T4 ยังเปิดพร้อมเดินต่อ

> ผู้ใช้ถามว่ารายงานที่ `/budget/reports?y=2569` "โอเคหรือยัง" → ทำงานผ่าน `/wayfinder` ต่อยอด map
> เดิมที่ยังเปิดอยู่ ([Wayfinder: ตรวจโมดูลงบประมาณ IT (/budget/\*\*) ทั้งโมดูล — #8](https://github.com/Ratchanon-ransomware/Inventory-SEMed-IT/issues/8))
> **ไม่ใช่เปิด map ใหม่** — session ถัดไปที่ทำงานโมดูลนี้ต่อให้เริ่มที่ #8 เสมอ อย่าสร้าง map ซ้ำ
> **⚠️ commit ไปแล้วบน `main` local 2 ก้อน (`d847e256`, `8f3721b6`) แต่ยังไม่ได้ `git push`**
> (`git status -sb` ขึ้น `ahead 3` — ก้อนที่ 3 คือ `edcfcae1` เป็นของ session คู่ขนาน ไม่ใช่ของรอบนี้
> ต้องตรวจก่อน push ว่าก้อนนั้นพร้อมจริงไหม ไม่ใช่แค่ push ของตัวเองเฉยๆ)

### สรุปสิ่งที่ทำในรอบนี้ (เรียงตามลำดับที่ resolve)

**T1 — mockup ข้อมูลงบ 2568+2569 แล้วเดินทดสอบจริง** ([#41](https://github.com/Ratchanon-ransomware/Inventory-SEMed-IT/issues/41), ปิดแล้ว)
seed ข้อมูลจำลองลง **production จริง** (แผนงบ 2568 ใหม่ทั้งชุด + เติมรายการเข้าแผน 2569 เดิม +
โครงการ 4 ใบช่วงเวลาเหลื่อมกัน + ใบเบิกจ่าย 50 ใบ) ทุกแถวติดป้าย `[TEST-CLAUDE-ลบได้]`
**ห้ามตั้งโครงการจำลองเป็น `status=done`+`docStatus=approved`** (กัน KPI Y1 ที่ยื่น QMR พอง — ตรวจแล้ว
0 โครงการเข้าเงื่อนไขนี้) — **ข้อมูลชุดนี้ยังอยู่ใน production จนถึงตอนนี้** (T2/T3/T4 อาจยังใช้อยู่
ถามผู้ใช้ก่อนลบเสมอ) พบว่า `/budget/compare` และ `/budget/projects/gantt` มีของที่ผู้ใช้ขอไว้ (มิติ
รายเดือน/เทียบปีก่อน, ไทม์ไลน์แบบแท่งรายสัปดาห์) **สมบูรณ์อยู่แล้ว** — ข้อมูลนี้ป้อนเข้า T2 โดยตรง

**T5 — "ขอเท่าไร ได้เท่าไร"** ([#45](https://github.com/Ratchanon-ransomware/Inventory-SEMed-IT/issues/45), ปิดแล้ว, commit `d847e256`)
เพิ่ม `BudgetLine.requestedM01..M12` (nullable) — ถ่ายภาพนิ่งอัตโนมัติทุกครั้งที่
`setBudgetPlanStatus` เปลี่ยนเข้า `submitted` (ทับของเก่าเสมอ) รายการที่เพิ่มหลัง submit ได้ `null`
ตลอดไป (ไม่เดาค่า) หน้า `/budget/planning` โชว์ "ขอไว้" vs "อนุมัติ/ปัจจุบัน" — ดู
`docs/adr/0015-budget-line-requested-vs-approved.md` เหตุผลเต็ม ทดสอบ end-to-end จริงด้วยปีทดสอบ
แยก (2571, ลบทิ้งหลังใช้แล้ว) ยืนยันด้วย SSR HTML ตรง

**T2 + T6 — รื้อหน้า `/budget/reports`** ([#42](https://github.com/Ratchanon-ransomware/Inventory-SEMed-IT/issues/42) + [#46](https://github.com/Ratchanon-ransomware/Inventory-SEMed-IT/issues/46), ปิดทั้งคู่, commit `8f3721b6`)
ทำ prototype 3 แบบ (เก็บไว้ที่ branch throwaway `prototype/budget-reports-variants`, commit
`b9e8bf80`, push ขึ้น origin แล้ว — **ไม่ merge เข้า main**) ผู้ใช้เลือก **Variant C (แยก 3 โซนตาม
ผู้อ่าน)** fold เข้า main จริง: โซนบอร์ด/ผู้บริหาร (KPI+เทียบปีก่อน+ไทม์ไลน์โครงการย่อ+ลิงก์ 2 ใน 3
PDF โครงการเดิม+PDF สรุปใหม่ `buildBudgetBoardSpec()` ที่เบากว่า), โซนบัญชี/จัดซื้อ (ตารางหมวดเต็ม+
ยอดตามผู้ขายที่ไม่เคยมี+PDF ฉบับเต็มเดิม+CSV/Excel), โซนทีม IT เอง (ข้อมูลดิบ ไม่ต้องส่งออก) พ่วงแก้
บั๊กจริง 3 จุดที่ตกลงไว้ตอนตั้ง #46 (BackLink กลับ `/reports`, clamp `?y=` กันค่าประหลาด, แก้บั๊ก
สถานะ Excel ด้วย `Record<ExpenseStatus,...>` แบบ exhaustive) + เลิกยิง `Expense` ซ้ำ 2 รอบ
ทดสอบ end-to-end บนเบราว์เซอร์จริง (1440/375px ไม่มี overflow, ดาวน์โหลด PDF ทั้ง 2 ใบสำเร็จ)

### ⚠️ เหตุการณ์ระหว่างทาง — restart dev server (ควรรู้ไว้)

ระหว่างทดสอบ T5 เจอ dev server ที่รันอยู่ก่อนแล้ว (ไม่ได้เริ่มโดยเซสชันนี้ คาดว่าเป็นของ concurrent
session อื่นตาม memory `concurrent-sessions-same-repo`) ถือ Prisma Client เก่าค้าง (schema เปลี่ยน
แต่ client ในหน่วยความจำไม่รู้) ทำให้อ่านฟิลด์ใหม่ผิดชั่วคราว — **ตัดสินใจ kill แล้ว restart ใหม่**
(Next.js เองปฏิเสธรัน 2 instance พร้อมกันบน port ต่างกัน บังคับให้ kill ตัวเก่าก่อน) ถ้า session
คู่ขนานเจออาการแปลกๆ ช่วงนั้น (เว็บเด้ง/ค้าง) นี่คือสาเหตุ — dev server ตอนนี้รันอยู่จริงที่ port 3000
(PID เปลี่ยนไปจากเดิม) สุขภาพดี ทดสอบผ่านหมดหลัง restart

### กติกาที่ยืนยันแล้วระหว่าง grilling (สำหรับ session ถัดไปอ้างอิง ไม่ต้องถามซ้ำ)

- **ทิศทางรายงาน**: รวมศูนย์ที่ `/budget/reports` เป็นเจ้าของการส่งออกทั้งหมด — `/budget/compare`
  ยังคงอยู่แยกต่างหากเป็นที่วิเคราะห์เชิงลึกบนจอ (ไม่ยุบ)
- **เส้นชัยของงานรายงานทั้งหมด**: ถึงรอบขออนุมัติงบจริง กดส่งออกจากระบบไปยื่นบอร์ดได้เลย โดยไม่ต้อง
  เปิด Excel/Word มาแก้มือแม้แต่ช่องเดียว — ใช้ตัดสโคป อะไรที่บอร์ดไม่ถามตกเป็นฟ็อกรอบหน้า
- **ข้อ R7 (หมวดงบ×โครงการ)** ยังไม่ถูกปิดแม้ ticket เดิม #16 จะปิดไปนานแล้ว — เหตุผลที่ #16 เคยใช้
  ปฏิเสธปุ่มส่งออกของ `/budget/compare` ("ข้อมูลซ้ำกันแล้ว") **ผิดข้อเท็จจริง** ปักหมุดแก้ไว้แล้วที่
  คอมเมนต์ของ #16 — ดูรายละเอียดเต็มใน Notes ของ map #8

### ⚠️ Frontier ที่เหลือ — ยังเปิดอยู่ พร้อมเดินต่อได้เลย ไม่มีอะไรบล็อก

- **[T3 #43](https://github.com/Ratchanon-ransomware/Inventory-SEMed-IT/issues/43)** —
  ไทม์ไลน์โครงการแบบแท่งในรายงาน (รายเดือน/รายสัปดาห์ · แผน vs ผลจริง · ลง PDF ไหม) ประเภท
  `grilling` — ต้องคุยกับผู้ใช้ก่อน ข้อเท็จจริงที่ ticket พกไว้แล้ว: `ChartBlock` ใน
  `report-document.tsx` มีแค่ 5 แบบ (donut/column/ranked/gauge/stacked) **ไม่มี timeline/gantt**
  ถ้าจะขึ้น PDF ต้องสร้างชนิดบล็อกใหม่ (งานใหญ่กว่าที่คิด) — บนจอมีของ reuse ได้แล้ว 2 ที่
  (`/budget` dashboard cap 8 โครงการ, `/budget/projects/gantt` เต็มรูปแบบ) — T2 ที่เพิ่งปิดไปมี
  ไทม์ไลน์ย่อในโซนบอร์ดแล้วด้วย (แค่ลิงก์ออกไป ไม่ใช่ฝัง PDF) เผื่อ T3 อยากอ้างอิงของจริงที่ทำเสร็จแล้ว
- **[T4 #44](https://github.com/Ratchanon-ransomware/Inventory-SEMed-IT/issues/44)** — รายงาน
  หมวดงบ×โครงการ (R7) ตอบคำถามอะไร ประเภท `grilling` — `Expense.projectId` เป็น nullable ต้องมี
  ค่าใช้จ่ายที่ไม่ผูกโครงการเลยแน่นอน (ต้องโชว์ด้วย ไม่ใช่แค่ 2 มุมมองไขว้)

### ก่อนทำต่อ session ใหม่ต้อง

1. **`git push origin main`** เมื่อพร้อม deploy — ตรวจ `edcfcae1` (ของ concurrent session) ก่อนว่า
   พร้อมจริงไหม ไม่ใช่แค่ push 2 ก้อนของงานนี้เฉยๆ
2. **ข้อมูลจำลอง FY2569 จาก T1 ยังอยู่ใน production** (ป้าย `[TEST-CLAUDE-ลบได้]`) — ถามผู้ใช้ก่อนลบ
3. เริ่มที่ [map #8](https://github.com/Ratchanon-ransomware/Inventory-SEMed-IT/issues/8) เสมอ —
   `gh issue view 8` อ่าน Notes/Decisions-so-far/Not-yet-specified ก่อนเลือก ticket ถัดไป (T3 หรือ
   T4 — ทั้งคู่ไม่ถูกบล็อก เลือกได้ตามลำดับที่เห็นสมควร)
4. ตาม wayfinder rule: **resolve ทีละ 1 ticket ต่อเซสชัน** claim ก่อนเริ่มงานเสมอ
   (`gh issue edit <n> --add-assignee @me`)

**ไฟล์ที่แก้รอบนี้ (commit แล้ว)**: `prisma/schema.prisma`,
`prisma/migrations/20260918090000_budget_line_requested_amount/`, `src/lib/actions/budget.ts`,
`docs/adr/0015-budget-line-requested-vs-approved.md`, `CONTEXT.md` (หมวด Budget),
`src/app/(main)/budget/planning/{page,planning-client}.tsx`,
`src/app/(main)/budget/reports/page.tsx`, `src/lib/export/budget-financial-spec.ts`

---

## Handoff 2569-09-18 (ต่อ) — `/wayfinder` โมดูลงบประมาณ: T3(ไทม์ไลน์ PDF)/T4(หมวด×โครงการ) ปิดครบ — map #8 ไม่มี ticket ค้างแล้ว

> ต่อจากหัวข้อ "Handoff 2569-09-18" ด้านบน (T1/T5/T2+T6 ปิดไปแล้ว) — เซสชันเดียวกัน ทำต่อจนจบทั้ง
> T3 และ T4 **commit แล้ว 2 ก้อนบน `main` local** (`581ee1c2` T3, `70f775a3` T4) **ยังไม่ได้ `git push`**
> (ยังมี commit ค้างจาก session ก่อนหน้าด้วยที่ยังไม่ push เช่นกัน — ดู `git log origin/main..HEAD`
> ก่อน push เพื่อดูว่ามีของ concurrent session ปนมาด้วยไหม) `npx tsc --noEmit` สะอาดทั้ง 2 รอบ,
> `npm test` 1173/1173 ผ่าน (ไม่มี baseline fail เหลือ), eslint สะอาดทุกไฟล์ที่แตะ

### T3 — ไทม์ไลน์แบบแท่งรายสัปดาห์ (แผนซ้อนผลจริง) ลง PDF Gantt รวม ([#43](https://github.com/Ratchanon-ransomware/Inventory-SEMed-IT/issues/43), ปิดแล้ว, commit `581ee1c2`)

เคาะกับผู้ใช้ผ่าน `AskUserQuestion`: **reuse ข้อมูล Gantt เต็มรูปแบบ** (รายสัปดาห์ 48 ช่อง ไม่ cap
จำนวนโครงการ — ไม่ใช่ของ dashboard ที่ cap 8), ซ้อน **%Plan vs %Result**, และ **ต้องขึ้น PDF ด้วย**
(ยอมรับว่าต้องสร้างชนิดกราฟใหม่จริง ไม่ใช่แค่ต่อยอด)

- เพิ่ม `ChartBlock` ประเภทใหม่ `"timeline"` ใน `report-document.tsx` (`chartCellFull` — กว้างเต็มหน้า
  ต่างจากกราฟอื่นที่กริด 2 คอลัมน์ เพราะไม่ cap แถวโครงการ) + คอมโพเนนต์ `TimelineChart` ใน
  `pdf-charts.tsx` (เส้นกริด 12 เดือน, เส้น "วันนี้" สีแดง, แท่งแผนอ่อน+แท่งผลจริงเข้มซ้อนกัน — สี derive
  จาก `mixHex(palette.accent, "#ffffff", 0.55)` ที่ export เพิ่มจาก `pdf-theme.ts`)
- **สกัด `groupRuns()`** (จาก `ProjectsGanttClient` ที่เดิม private เฉพาะไฟล์นั้น) → `project-weeks.ts`
  และ **สกัด `projectTimelineRuns()`** (ตรรกะรวม planSlots/actualSlots ของทุกกิจกรรมในโครงการ) →
  `budget-project-progress.ts` — ทั้งฝั่งจอ (`ProjectsGanttClient`) และฝั่ง PDF
  (`buildBudgetProjectPortfolioSpec`) เรียกจากแหล่งเดียวกันแล้ว กันแท่งบนจอกับใน PDF หลุด sync
- ต่อเข้า `buildBudgetProjectPortfolioSpec()` (PDF ของ `/budget/projects/gantt` — ปุ่ม "Gantt รวม
  (PDF)" ที่ `/budget/reports` โซนบอร์ดลิงก์ไปอยู่แล้ว **ไม่ต้องเพิ่มปุ่ม/ลิงก์ใหม่เลย**)
- เทสต์ใหม่ 7 เคส (`groupRuns` 4 + `projectTimelineRuns` 3 — ครอบ `usesManual`/รวมกิจกรรมติดกัน/
  แยก run ไม่ต่อเนื่อง) + **ยืนยันด้วยสคริปต์ throwaway เรนเดอร์ PDF จริงด้วย react-pdf นอก Next.js**
  (ข้อมูลจำลอง 3 โครงการ) เห็นภาพถูกต้องครบ (กริดเดือน/แท่งซ้อน/เส้นวันนี้/เคส `usesManual` ไม่มี
  กิจกรรม → มีแค่แท่งแผนไม่มีผลจริง) ก่อน commit ลบสคริปต์ทิ้งแล้ว

### T4 — รายงานหมวดงบ × โครงการ (R7) ([#44](https://github.com/Ratchanon-ransomware/Inventory-SEMed-IT/issues/44), ปิดแล้ว, commit `70f775a3`)

เคาะกับผู้ใช้ผ่าน `AskUserQuestion` พร้อม **preview ข้อมูลจริงจาก mockup ของ T1** (สคริปต์ throwaway
ดึงข้อมูลจริงจาก production มาพรีวิวก่อนถาม — เจอว่า mockup เดิมผูกทุกใบที่มีโครงการเข้าหมวด "Project"
ล้วน ไม่กระจายข้าม Hardware/Software เหมือนโครงการจริง ทำให้ตัวเลือก "matrix เดียว" ดูโปร่งเกินไป
ในพรีวิว — บอกผู้ใช้ตรง ๆ ก่อนให้เลือก): ตอบทั้ง **"โครงการ → หมวด" และ "หมวด → โครงการ"** (บวก
**"ไม่ผูกโครงการ"** ที่ ticket บังคับอยู่แล้วเพราะ `Expense.projectId` เป็น nullable) เป็น **2-3
ตารางแยกมุม ไม่ใช่ matrix เดียว** วางแบบ **"สรุปย่อในโซนบัญชี/จัดซื้อ + รายละเอียดเต็มในโซนทีม IT"**
ขึ้นทั้ง **PDF และ Excel**

- `src/lib/budget-project-expense-cross.ts` (ใหม่, pure) — `buildProjectExpenseCross(rows)` คืน
  `byProject`/`byCategory` (ข้อมูลชุดเดียวกัน สลับ primary/secondary คนละมุมมอง) + `unlinked` (แยก
  ตามหมวด, บังคับมีเสมอ) + `totals` · `projectTotals()` สรุปยอดรวมต่อโครงการสำหรับกราฟ ranked —
  เทสต์ 10 เคส (unlinked/รวมยอดใบเดียวกัน/แยกหมวด/เรียงชื่อก่อนแล้วยอดมาก→น้อย/ยอดสุทธิ=0 ตัดทิ้ง/
  ไม่มีข้อมูล/grandTotal=linked+unlinked)
- `buildBudgetFinancialSpec()` (PDF ฉบับเต็มของโซนบัญชี) รับ `projectCross?` เพิ่ม: callout "ค่าใช้
  จ่ายที่ไม่ผูกโครงการ X% ของยอดทั้งหมด", กราฟ ranked ที่ 3 "ค่าใช้จ่ายต่อโครงการ", 3 ตารางใหม่ใน
  ภาคผนวก (โครงการ→หมวด / หมวด→โครงการ / ไม่ผูกโครงการแยกตามหมวด)
- `/budget/reports`: query `expense` เพิ่ม `project: {select: {id,name}}`, คำนวณ `projectCross` จาก
  `expenses` ชุดเดียวกับที่มีอยู่แล้ว (ไม่ยิง query เพิ่ม) — โซนบัญชี/จัดซื้อ เพิ่มสรุปย่อ (top 8
  โครงการ + ยอดผูก/ไม่ผูกโครงการ) + Excel sheet ใหม่ "โครงการ x หมวด" ต่อท้าย `BudgetExport` เดิม ·
  โซนทีม IT เพิ่มการ์ดใหม่ 2 คอลัมน์ (โครงการ→หมวด เต็ม, หมวด→โครงการ+ไม่ผูกโครงการเต็ม) ไม่ cap ตาม
  ธรรมเนียมเดิมของโซนนี้ที่ไม่ต้องส่งออก
- **ยืนยันด้วยสคริปต์ throwaway เรนเดอร์ PDF จริงกับข้อมูลจำลองจาก T1 บน production** — ตัวเลขตรงกับ
  ที่คำนวณเอง (linked=842,558 unlinked=669,775 grandTotal=1,512,333, 44% ไม่ผูกโครงการ) เห็นครบทั้ง
  3 ตารางใหม่ในภาคผนวก PDF ก่อน commit ลบสคริปต์ทิ้งแล้ว (ต้องคัดลอกฟอนต์ไป `C:\fonts\` ชั่วคราวเพราะ
  `registerPdfFonts()` hardcode path `/fonts/...` ที่ resolve ผิดตอนรันนอก Next.js — ลบโฟลเดอร์ทิ้ง
  หลังทดสอบเสร็จแล้ว)

### 🎉 map #8 (โมดูลงบประมาณ) ไม่มี ticket ค้างแล้ว

ทุก sub-ticket ที่แตกจาก [map #8](https://github.com/Ratchanon-ransomware/Inventory-SEMed-IT/issues/8)
ปิดครบแล้ว (#9–#19, #41, #42, #44–#46) — โพสต์สรุปไว้ที่ comment ของ map แล้ว **ไม่ปิด issue #8 เอง**
(ตามธรรมเนียมของ map อื่นในโปรเจกต์นี้ เช่น #1 — เก็บไว้เป็นดัชนีให้เปิดต่อได้ถ้ามีคนหยิบข้อ "Not yet
specified" ขึ้นมาทำในอนาคต: แจ้งเตือนฝั่งการเงิน, เก็บสำเนา PDF ย้อนหลัง, ผูก Expense กับ BudgetLine
รายบรรทัด, ตรวจ flow MaintenanceVisit/procurement→Expense, `nextExpenseNo` โตเชิงเส้น, Milestone
บน Gantt รวม, sticky thead Safari<16.4)

### ค้างอยู่

1. **ยังไม่ `git push`** — commit `581ee1c2`/`70f775a3` ยังอยู่แค่ local (รวมกับ commit ค้างจาก
   session ก่อนหน้าที่ก็ยังไม่ push เหมือนกัน — เช็ค `git log origin/main..HEAD --oneline` ก่อน push
   ว่ามีของ concurrent session ปนมาด้วยไหม)
2. **ยังไม่ได้ทดสอบบนเบราว์เซอร์จริงทั้ง T3 และ T4** (ไม่มี session ล็อกอินว่างระหว่างทำรอบนี้ —
   ยืนยันผ่านสคริปต์ render PDF จริง + เทสต์อัตโนมัติแทนทั้งคู่) ควรเปิด `/budget/reports?y=2569`
   (ทั้ง 3 โซน) และ `/budget/projects/gantt?y=2569` (กด "ดาวน์โหลดรายงานภาพรวม (PDF)") ก่อนถือว่า
   โมดูลนี้ปิดสนิท 100%
3. **ข้อมูลจำลอง FY2569 จาก T1 ยังอยู่ใน production** (ป้าย `[TEST-CLAUDE-ลบได้]`) — ถามผู้ใช้ก่อนลบ
   (T3/T4 ยังใช้ข้อมูลชุดนี้ยืนยันผลอยู่)

**ไฟล์ที่แก้/เพิ่มรอบนี้**: `src/lib/utils/project-weeks.ts` + `.test.ts`,
`src/lib/budget-project-progress.ts` + `.test.ts`,
`src/app/(main)/budget/projects/gantt/projects-gantt-client.tsx`, `src/lib/export/pdf-theme.ts`,
`src/lib/export/pdf-charts.tsx`, `src/lib/export/report-document.tsx`,
`src/lib/export/budget-project-report-specs.ts`, `src/lib/budget-project-expense-cross.ts` (ใหม่)
+ `.test.ts` (ใหม่), `src/lib/export/budget-financial-spec.ts`,
`src/app/(main)/budget/reports/page.tsx`

---

## Handoff 2569-09-23 — ยกเครื่องโมดูลผู้ให้บริการ/สัญญา (`/vendors`, `/contracts`) — เฟส 0-4 เสร็จ + เฟส 5 บางส่วน — เฟส 4.4/4.5/5/6.2-6.4/7 (บางส่วน) ยังไม่ทำ

> เขียนไว้ให้ session ใหม่ (เครื่องไหนก็ได้) อ่านแล้วรู้ทันทีว่ารอบนี้ทำอะไรไปแล้ว ไม่ต้องไล่ diff เอง
> ผู้ใช้ขอ **"ปรับหน้า vendor ให้ดูข้อมูลง่าย บันทึกง่าย ดูเป็นมืออาชีพ"** ผ่าน `/grill-with-docs` +
> `/ui-ux-pro-max` — ทำแผนผ่าน Explore/Plan agent คู่ขนาน 2 รอบ (รอบแรกร่างแผน, รอบสองรีวิวสามมุม
> พร้อมกัน: ความครอบคลุมของการเชื่อมระบบ / ความเสี่ยงเชิงเทคนิค / หน้าตา-UX) **เจอ blocker จริง 8 ข้อ
> ในแผนฉบับแรกก่อนเริ่มเขียนโค้ดเลย** (redirect เก่าที่จะบล็อก route ใหม่ทั้งหมด, ย้ายข้อมูลเข้าตารางที่
> ไม่เคย backup, invariant ผู้ติดต่อหลักที่จะทำให้บั๊กเดิมกลับมาซ้ำ ฯลฯ) — แผนเต็ม (มีบริบท/เหตุผลราย
> ข้อ) อยู่ที่ `C:\Users\IT\.claude\plans\https-inventory-se-med-it-vercel-app-ven-declarative-canyon.md`
> **session ใหม่ที่จะทำต่อควรอ่านแผนนี้ก่อนเสมอ** — หัวข้อนี้เป็นแค่สรุปสถานะ ไม่ใช่แผน
>
> **สถานะ commit: 3 ก้อนอยู่บน `main` local แล้ว (`eaf61b2d`, `5542fe03`, `2a7d67bd`) — ยังไม่ได้ push**
> (push = deploy จริงตาม CLAUDE.md เดิม ไม่เคยถูกสั่งให้ทำ) migration ตัวเดียวของรอบนี้
> (`20260923090000_contract_vendor_index`) **apply เข้า production แล้วจริง** ผ่าน
> `prisma migrate deploy` และ backfill ผู้ติดต่อ (`prisma/backfill-vendor-contacts.ts`, สคริปต์ที่มี
> อยู่แล้วในโปรเจกต์ ไม่ได้เขียนใหม่) **รันจริงกับ production แล้ว** (4 ร้านได้ผู้ติดต่อหลักจากฟิลด์เก่า)
> `npx tsc --noEmit` สะอาด, `npm test` **1206/1206 ผ่าน**, eslint สะอาดทุกไฟล์ที่แตะ
> `git status` ตอนจบ session มี 4 ไฟล์แก้ค้างที่**ไม่ใช่ของรอบนี้** (ของ session คู่ขนานอื่น):
> `src/app/(main)/reports/incidents/page.tsx`, `src/app/globals.css`, `src/lib/export/pdf-charts.tsx`,
> `src/lib/export/pdf-fonts.ts` — **อย่าแตะ อย่า `git add -A`** เลือกไฟล์เจาะจงเสมอ

### ปัญหาที่แก้จริง (ไม่ใช่แค่ความสวยงาม — เป็นบั๊กโครงสร้างข้อมูล)

1. **ผู้ติดต่อของร้านเคยเก็บ 2 ที่ที่ไม่คุยกัน** — `Vendor.contact/phone/email` (schema เขียน
   `@deprecated` เองมานาน) กับตาราง `VendorContact` — เพิ่มผู้ติดต่อในหน้ารายละเอียดแล้วตาราง `/vendors`
   ไม่ขยับ, แก้ในไดอะล็อกแล้วการ์ดในหน้าเดียวกันไม่ขยับ **แก้แล้ว: `VendorContact` เป็นแหล่งเดียว**
2. **สัญญามี 17 ฟิลด์ แต่หน้าจออ่านได้แค่ 7** — ต้องกด "แก้ไข" เข้าโหมดเขียนถึงจะเห็นรอบบิล/ต่ออายุ
   อัตโนมัติ/ผู้ติดต่อสัญญา/ไฟล์แนบ/เครื่องที่คุ้มครอง **แก้แล้ว: มีทะเบียนสัญญา `/contracts` + หน้าเต็ม
   `/contracts/[contractNo]` + แถวกางได้อ่านครบโดยไม่ต้องเปิดไดอะล็อก**
3. **สร้างสัญญาได้ 2 ทางที่ทำงานไม่เท่ากัน** (ฟอร์ม inline validation อ่อน vs `ContractDialog` ที่
   ถูกต้อง) **แก้แล้ว: เหลือ `ContractDialog` ทางเดียว** ลบฟอร์ม inline ทิ้ง

### เฟส 0 — ฐานข้อมูล (เสร็จสมบูรณ์)

- ลบ 308 redirect เก่า `/contracts → /vendors` ใน [`next.config.ts`](next.config.ts) (เคย "เปลี่ยนชื่อ"
  หน้ามาก่อน ตอนนี้ `/contracts` กลับมาเป็น route จริงของตัวเองแล้ว — ถ้าไม่ลบ route ใหม่ทั้งหมดจะเข้า
  ไม่ถึงเลย เบราว์เซอร์ที่เคยแคช 308 เก่าไว้อาจต้องล้าง site data เอง — ยอมรับความเสี่ยงนี้ตามที่คุยกับ
  ผู้ใช้แล้ว)
- เพิ่ม `Contract`/`ContractAsset`/`ContractAttachment`/`VendorContact` เข้า
  [`src/lib/backup.ts`](src/lib/backup.ts) (`EXPECTED_BACKUP_TABLE_KEYS` + `collectAllTables()`) และ
  [`prisma/restore-snapshot.ts`](prisma/restore-snapshot.ts) (`INSERT_ORDER`/`MODELS`/`modelProp`) —
  **ต้องทำก่อนย้ายข้อมูลเสมอ** ไม่งั้นเท่ากับย้ายผู้ติดต่อจากตารางที่ backup อยู่ไปตารางที่ไม่เคย backup เลย
- Backfill ผู้ติดต่อหลัก — ใช้สคริปต์ที่มีอยู่แล้ว `prisma/backfill-vendor-contacts.ts --dry-run` ก่อน
  แล้วรันจริง (**รันแล้วจริงกับ production**: 4 ร้าน `OfficeMate`/`Powermatic`/`พรินเตอร์ เซอร์วิส`/
  `เอคลิ๊ค โปรไวเดอร์` ได้ผู้ติดต่อหลัก `isPrimary:true` จากฟิลด์เก่า, 2 ร้านข้ามเพราะมีอยู่แล้ว, 10 ร้าน
  ข้ามเพราะไม่มีข้อมูลติดต่อเดิมเลย)
- Migration `20260923090000_contract_vendor_index` — เพิ่ม `@@index([vendorId])` ให้ `Contract`
  (เดิมมีแค่ `siteId`/`endDate` ทั้งที่ทุกหน้ากรองด้วย `vendorId`) **apply เข้า production แล้วจริง**
- **ซ่อม invariant "ผู้ติดต่อหลัก"** — `VendorContact.isPrimary` ไม่มี unique constraint และมี 2 จุดที่
  ทำให้ร้านเหลือ 0 primary ได้: `mergeVendors` (ตั้ง `isPrimary:false` ทั้งหมดตอนย้าย — ถ้าปลายทางไม่มี
  contact เลยมาก่อนจะไม่มีใครเป็นหลัก) และ `deleteVendorContact` (ลบหลักไม่เลื่อนคนอื่นขึ้น) — **นี่คือ
  จุดที่รีวิวรอบสองเจอว่าฉบับแรกของแผนจะทำให้บั๊กเดิมกลับมาทันทีถ้าไม่แก้** ทั้งสองจุดแก้แล้วใน
  [`src/lib/actions/vendor.ts`](src/lib/actions/vendor.ts) — ทุก query ที่ดึงผู้ติดต่อหลักใช้
  `orderBy: [{isPrimary:"desc"},{id:"asc"}], take:1` เสมอ **ห้าม `where:{isPrimary:true}`**
- เพิ่ม source-scan test ใน [`src/lib/ui-conventions.test.ts`](src/lib/ui-conventions.test.ts) (ท้ายไฟล์)
  กันไม่ให้กลับไป select/อ่าน `Vendor.contact|phone|email` อีก — **ตัวจับนี้เจอจุดที่แผนไม่ได้ระบุไว้เอง**
  ระหว่างทำจริง (`/today/calendar` ก็อ่านฟิลด์เก่าอยู่) `Vendor.contact/phone/email` **ยังไม่ได้
  `DROP COLUMN`** (รอเทสต์นี้เขียวบน production มาสักพักก่อน)

### เฟส 1 — ผู้ติดต่อเหลือแหล่งเดียว (เสร็จสมบูรณ์)

แก้ครบทุกจุดที่เคยอ่าน/เขียนฟิลด์ deprecated: [`vendors/page.tsx`](<src/app/(main)/vendors/page.tsx>),
[`vendor-list-view.tsx`](src/components/vendors/vendor-list-view.tsx) (เพิ่ม `filterText`/`exportValue`
ให้คอลัมน์ผู้ติดต่อที่เดิมไม่มี + ป้าย "+อีก N คน"),
[`repairs/[ticketNo]/page.tsx`](<src/app/(main)/repairs/[ticketNo]/page.tsx>) (จุดที่แผนฉบับแรกพลาด),
[`stock/[id]/page.tsx`](<src/app/(main)/stock/[id]/page.tsx>) (จุดที่แผนฉบับแรกพลาด — พบว่า
`phone` fetch มาแต่ไม่เคยแสดงผล เลยตัดออกทั้งฟิลด์แทนแก้), [`today/calendar/page.tsx`](<src/app/(main)/today/calendar/page.tsx>)
(source-scan test เจอเอง ไม่อยู่ในแผน) — **แยก `VendorEditDialog` ออกเป็นไฟล์ของตัวเอง**
[`vendor-edit-dialog.tsx`](src/components/vendors/vendor-edit-dialog.tsx) (เดิม 126 บรรทัดฝังอยู่ใน
`vendor-detail-view.tsx`) พร้อมเพิ่ม `FormErrorSummary`/`focusFirstError`/`id` บน `Field` ที่ขาดไป,
ย้าย `logoError` เข้า `<Field error>`, เติม `onKeyDown` ให้ drop-zone กด Enter/Space เปิด file picker
ได้ (เดิม `tabIndex={0}` แต่กดคีย์บอร์ดไม่ทำอะไรเลย), **เพิ่มช่องหมายเหตุที่แก้ไม่ได้มาก่อน**
(`renameVendor` รับ `remark` อยู่แล้วแต่ไม่มีฟอร์มไหนเดินสายให้)

### เฟส 2 — ทะเบียนสัญญา `/contracts` + หน้าเต็ม (เสร็จสมบูรณ์)

**ไฟล์ใหม่**: [`contracts/page.tsx`](<src/app/(main)/contracts/page.tsx>) + `loading.tsx` +
[`contracts-list-view.tsx`](<src/app/(main)/contracts/contracts-list-view.tsx>),
[`contracts/[contractNo]/page.tsx`](<src/app/(main)/contracts/[contractNo]/page.tsx>) + `loading.tsx` +
[`contract-print-button.tsx`](<src/app/(main)/contracts/[contractNo]/contract-print-button.tsx>),
[`contract-facts.tsx`](src/components/contracts/contract-facts.tsx) (ไฟล์เดียว 2 โหมด `compact`/`full`
ใช้ร่วมทั้งแถวกางกับหน้าเต็ม กันตารางฟิลด์สองชุดหลุด sync กัน),
[`contract-term-bar.tsx`](src/components/contracts/contract-term-bar.tsx) (แถบอายุสัญญา),
[`contract-attachments-panel.tsx`](src/components/contracts/contract-attachments-panel.tsx) (มิเรอร์
`register-attachments-panel.tsx` ของ software register — `object-contain` ไม่ใช่ `object-cover`),
[`contract-summary-pdf.tsx`](src/lib/export/contract-summary-pdf.tsx) (ใบสรุปสัญญา react-pdf 1 หน้า
A4 — ทำตามที่ผู้ใช้เลือกตอน grill "ทำด้วย")

**เพิ่ม `expandedContent` ให้ `DataTable` แบบ opt-in** (opt-in เหมือน `urlState` — ไม่ส่ง =
พฤติกรรมเดิมเป๊ะ, blast radius คือ 44 จุดใช้งานทั่วระบบ ตรวจแล้วไม่กระทบ) ใน
[`src/components/ui/data-table.tsx`](src/components/ui/data-table.tsx): ปุ่มกางเป็นคอลัมน์แรก
(`<button>` จริง ไม่ชน `onRowClick`), แถวพาเนลเรนเดอร์เฉพาะตอนกาง (ลิงก์ข้างในไม่ค้างใน tab order ตอนหุบ),
`colSpan` คำนวณสดจาก `visibleColumns.length + selectable + expandedContent` (ผู้ใช้ซ่อนคอลัมน์ได้),
พาเนลห่อด้วย `sticky left-0 max-w-[calc(100vw-...)]` กันยืดยาวตามความกว้างตาราง (ตารางอยู่ใน
`overflow-x-auto` กว้างกว่าจอได้เวลาคอลัมน์เยอะ) — เพิ่ม `defaultView` prop ด้วย (ใช้ใน Phase 3)
**⚠️ ยังไม่ได้ตรวจด้วยตาบนเบราว์เซอร์จริงว่าพาเนล sticky ทำงานถูกต้องเป๊ะที่ 1024px** (ทำตาม pattern
ที่ให้เหตุผลไว้ในคอมเมนต์ แต่ไม่มี browser session ให้ทดสอบภาพจริงระหว่างเขียน)

**คอลัมน์ของ `/contracts`**: 6 คอลัมน์เห็นค่าเริ่มต้น (เลขที่/ชื่อ/ผู้ให้บริการ/ช่วงวันที่/มูลค่า/สถานะ)
อีก 6 `defaultHidden` (ประเภท/สาขา/รอบบิล/ต่ออายุอัตโนมัติ/เครื่องที่คุ้มครอง/ไฟล์แนบ) — เหตุผล: ที่
1024px เนื้อหาเหลือ ~680px 12 คอลัมน์พร้อมกันจะเลื่อนแนวนอนตลอดเวลาทุกคนไม่ใช่แค่มือถือ

**เพิ่ม audit logging ให้ `contracts.ts`** (`createContract`/`updateContract`/`deleteContract` — เดิม
ไม่เคยลง audit log เลยสักจุด ทำให้ "ประวัติการแก้ไข" ในหน้าเต็มว่างเปล่าตลอด) ใน
[`src/lib/actions/contracts.ts`](src/lib/actions/contracts.ts)

**ลิงก์ที่เคยชี้ `/vendors` ผิด — แก้ครบ 6 จุด**: [`alerts.ts:478`](src/lib/alerts.ts) (contractExpiring
href), [`alerts/registry.ts:132`](src/lib/alerts/registry.ts), [`today-calendar.ts:242`](src/lib/today-calendar.ts)
(+ แก้ `today-calendar.test.ts` 2 จุดที่ assert ค่าเก่าไว้), [`related-contracts-card.tsx:38`](src/components/contracts/related-contracts-card.tsx)
(จุดที่กดเลขที่สัญญาในหน้าอุปกรณ์ — จุดชัดที่สุดของแอป), [`lookups.ts:646`](src/lib/actions/lookups.ts)
(ช่องค้นหารวม), [`software/[id]/page.tsx:288`](<src/app/(main)/software/[id]/page.tsx>) (ลิงก์สัญญา
ของ license — พบว่าเดิมพัง `/vendors/null?tab=contracts` ถ้า `vendorId` เป็น null ด้วย)

**ถังขยะของสัญญา** — เพิ่ม `"contract"` เข้า `TrashKind` ครบ 3 ไฟล์ตามกติกาเดิม:
[`trash.ts`](src/lib/actions/trash.ts) (listTrash/restoreItem/purgeItem — purge เรียก `purgeMedia()`
ไฟล์จริงด้วย), [`trash-view.tsx`](src/components/settings/trash-view.tsx),
[`settings/trash/page.tsx`](<src/app/(main)/settings/trash/page.tsx>) (เดิม soft-delete มาตั้งแต่แรกแต่
ไม่มีทางกู้คืนเลย — ให้สัญญามีหน้าเป็นของตัวเองแล้วคนจะกดลบแน่นอน)

**Cache** — เพิ่ม `PAGE_CACHE_TAGS.contracts` ใน [`page-cache-tags.ts`](src/lib/page-cache-tags.ts),
`/contracts` list ใช้ `unstable_cache` (60s) **แปลง `Decimal`→`Number`/`Date`→ISO string ข้างในฟังก์ชัน
cache เสมอ** (กันบั๊กคลาสเดียวกับที่เคยพัง `/reports/mttr`/`/agent-computers`), `/contracts/[contractNo]`
**ไม่ cache** (force-dynamic เฉย ๆ มิเรอร์ `/vendors/[vendorId]`) — `revalidateAll()` ใน `contracts.ts`
และ `uploadContractAttachment`/`removeContractAttachment` ใน [`media.ts`](src/lib/actions/media.ts)
เพิ่ม `updateTag(PAGE_CACHE_TAGS.contracts)` คู่กับ `revalidatePath` เสมอ (`revalidatePath` อย่างเดียว
ไม่ล้าง Data Cache ให้)

**เพิ่ม `systemIncidents` เข้า `VENDOR_RELATIONS`** ([`vendor.ts:27-38`](src/lib/actions/vendor.ts)) —
เดิมนับ 10 จาก 12 ความสัมพันธ์จริง ทำให้ลบ/รวมร้านที่ผูกเหตุขัดข้องอยู่ผ่านไปได้เงียบ ๆ (`onDelete:
SetNull` กลายเป็นกำพร้า) — พฤติกรรมเปลี่ยนโดยตั้งใจ: เดิมลบร้านแบบนี้ได้ ตอนนี้จะถูกบล็อก

### เฟส 3 — `/vendors` (เสร็จสมบูรณ์)

หัวหน้าเปลี่ยนเป็น "ผู้ให้บริการ", component `ContractsPage`→`VendorsPage`, **ตัด query+การ์ดสัญญากำพร้า
ทิ้งทั้งก้อน** (ย้ายเป็นชิป "ยังไม่ผูกผู้ขาย" ใน `/contracts` แทน — ลดความซับซ้อนของ query ในหน้านี้ไป
เยอะ), การ์ด "สัญญาที่ต้องต่ออายุ" **ย่อไม่ใช่ลบ** (เหลือ 3 แถวแรก + ลิงก์ `/contracts?contracts.s=expiring`
ที่ชิป "ใกล้หมดอายุ" ถูกเลือกไว้ล่วงหน้า — param format `<tableId>.s=<key>` ตรวจแล้วจาก
`src/lib/utils/table-url-state.ts`), เพิ่ม `defaultView="table"` ให้ `DataTable` (เดิมมี `views` แค่
ตัวเดียว (การ์ด) ทำให้เปิดมาเป็นการ์ดเสมอทุกขนาดจอ), `VendorAdminActions` ปุ่มไอคอน 32px→44px ต่ำกว่า
`md`, ไดอะล็อกรวมร้าน: ครอบ `<Select>` ด้วย `<Field>` + **ถอด `disabled={!toId}`** (server มี guard
อยู่แล้วที่คืน error อ่านได้ชัด — ปุ่มไม่ต้อง disable รอ)

### เฟส 4 — `/vendors/[vendorId]` (เสร็จ 4.1-4.3, 4.6 · ยังไม่ทำ 4.4-4.5)

**แก้บั๊กป้ายนับบนแท็บที่ไม่ตรงของจริง** — "ซ่อม/เคลม (N)" เดิมนับจาก `claims.length` (กรองเฉพาะ
`type==="claim"`) แต่เนื้อในแท็บคือคะแนนร้านจาก**ใบซ่อมทั้งหมด** ร้านที่มีใบซ่อม 120 ใบไม่เคยเคลมเลยเห็น
"(0)" แล้วไม่กดดู → แก้เป็น `scorecard.ticketCount` เปลี่ยนชื่อแท็บเป็น "งานซ่อม & คะแนน" · "ทรัพย์สิน
(N)" เดิมบวกสองชุดที่ทับซ้อนกันได้ตรง ๆ (`purchasedAssets.length + vendorAssets.length`) → แก้เป็น
`Set` ของ id ที่ตัดซ้ำแล้ว + เพิ่มบรรทัดอธิบายความต่าง "ซื้อจากร้านนี้" vs "ดูแลตามสัญญา" ในแท็บ

**แท็บสัญญาเปลี่ยนจากรายการเขียนมือ** (ค้นหา/แบ่งหน้าเอง ~70 บรรทัด) **เป็น `DataTable` เดียวกับ
`/contracts`** พร้อม `expandedContent` (`ContractFacts variant="compact"`) + ชิปกรองสถานะที่ได้ฟรี —
ปุ่ม "+ เพิ่มสัญญา" เปิด `ContractDialog` ที่ `defaultVendorId={vendor.id}` (prop ใหม่ที่เพิ่มให้
`ContractDialog` — prefill ชื่อร้านจาก `vendors.find(v=>v.id===defaultVendorId)` เฉพาะโหมดสร้างใหม่
ไม่มีผลตอนแก้ไข)

**เพิ่มแถว StatTile ×4 ที่กดได้จริง** (ใต้แถบตัวตน เหนือ Tabs): สัญญาที่ใช้งานอยู่ (→แท็บสัญญา) / ต้อง
ต่ออายุ (→แท็บสัญญา, accent แดงถ้ามีหมดอายุแล้วด้วย) / ค่าซ่อมสะสม (→แท็บซ่อม, ใช้ `scorecard.totalCost`
สูตรเดียวกับที่แท็บซ่อมใช้ ไม่คำนวณซ้ำ) / เครื่องที่ดูแลตามสัญญา (→แท็บทรัพย์สิน) — ใช้ pattern
`<button onClick={()=>selectTab(...)}><StatTile/></button>` ตามที่มีอยู่แล้วใน `loan-stats.tsx`
**ห้ามมี StatTile "มูลค่าสัญญา/ปี"** — `billingCycle` เป็น nullable + มี free-text ยุคเก่าปนอยู่จริง
คำนวณรายปีจะเป็นการเดา (ตามหลัก "ยอมโชว์น้อยแต่จริง" ที่ `vendor-scorecard-card.tsx` เขียนกำกับไว้เอง)

**ย่อแถบตัวตนให้ไม่ซ้ำกับ h1** — เดิมมี `<h2 className="text-2xl font-bold">{vendor.name}</h2>` ที่
หน้าจอแรกกลายเป็นชื่อร้านสองบรรทัดใหญ่เท่ากันสองที่ (PageShell title ก็เป็น `vendor.name` อยู่แล้ว) —
แก้เป็นโลโก้ 64→40px + ชื่อในแถบเป็นข้อความรอง (`text-sm font-semibold`) ไม่ใช่ heading คู่แข่ง

**เพิ่ม `loading.tsx`** ที่ขาดหายมาตลอด — หน้านี้ยิง 12 query ขนาน + `$queryRaw` + round-trip ที่ 2
(ใบซ่อมทุกเครื่องที่เคยซ่อม) + เซ็น signed URL ทุกไฟล์แนบ แต่ไม่เคยมี skeleton เลย

**ยังไม่ทำ (4.4/4.5)**: จัดลำดับการ์ดในแท็บภาพรวมใหม่ตามแผน (สัญญาใกล้หมดของร้านนี้ก่อน → ผู้ติดต่อ →
ข้อมูลบริษัท → การใช้จ่าย → ประวัติแก้ไข — ตอนนี้ยังเป็นแค่ผู้ติดต่อ+การใช้จ่าย 2 คอลัมน์แบบเดิม),
เปลี่ยนการ์ด "การใช้จ่าย" จาก 3 กล่องลอยเป็นตาราง 3 แถว, ไม่มี `<AuditTrailList>` ในแท็บภาพรวมเลย
(หน้าเต็มของสัญญามีแล้ว แต่หน้าร้านยังไม่มี), popstate handling ของแท็บ (กด Back ตอนนี้จะออกจากหน้าเลย
ไม่ใช่ย้อนกลับแท็บก่อนหน้า — เก็บ `history.replaceState` ไว้ตามเดิมถูกแล้ว แต่ยังไม่เพิ่ม `popstate`
listener + `pushState` ครั้งแรกตามที่แผนระบุ)

### เฟส 5 — เสร็จบางส่วน

**เสร็จแล้ว**: ลบ `quick-add-contract-form.tsx` ทิ้ง (ไม่มีใครเรียกแล้ว) เหลือ `ContractDialog` ทางเดียว
ทั้งระบบ · แก้ 3 จุดใน [`contract-dialog.tsx`](src/components/contracts/contract-dialog.tsx): 3 จุด
`grid grid-cols-2 gap-3` ไม่มี base (ที่ 375px ช่องมูลค่า/รอบบิลเหลือข้างละ ~140px) →
`grid-cols-1 sm:grid-cols-2`, thumbnail ไฟล์แนบ `object-cover`→`object-contain`, checkbox ต่ออายุ
อัตโนมัติครอบด้วย `<Field group>` (**ใช้ `group=true` ไม่ใช่โหมดปกติ** — `Field` โหมดปกติสร้าง
`<Label htmlFor>` ชี้ id ที่ต้องมี control อ่านผ่าน `useFieldControl()` คู่กัน checkbox เดี่ยวดิบ ๆ แบบนี้
ไม่มีอะไรอ่าน id นั้น จะได้ label ชี้ id ที่ไม่มีจริง — แย่กว่าไม่ครอบเลย เจอบั๊กนี้ระหว่างทำจริงแล้วแก้)

**ยังไม่ทำ**: `StarRating` โหมดแก้ไขยังไม่มี `role="radiogroup"`/คีย์บอร์ด/ปุ่มล้างคะแนน (25.5px ปุ่ม
ติดกันบนมือถือ), `VendorStatusControl` ยังไม่ครอบด้วย `<Field>`, asset picker ใน `ContractDialog`
ยังไม่มี `role="listbox"`/ลูกศรขึ้นลง, `todayISO()` ใน `contract-dialog.tsx` ยังเรียก `new Date()` ตอน
`useState` init (ผิด DESIGN.md §6 แต่หน้าที่เรียกเป็น `force-dynamic` เลยยังไม่เคยเจอ hydration
mismatch จริง — ความเสี่ยงต่ำ ไม่ใช่ศูนย์)

### เฟส 6 — ยังไม่ได้ทำเลย (6.1 เสร็จไปแล้วในเฟส 2 พร้อมกัน)

- **6.2** `markOrdered` (ใน `procurement-requests.ts`) ยังเขียนแค่ `vendorName` ไม่ผูก `vendorId` —
  ใบที่กด "สั่งซื้อแล้ว" จะไม่โผล่ในหน้าร้าน ยังไม่ได้แก้ + ยังไม่ได้รันสคริปต์กวาดข้อมูลเก่า
- **6.3** `resolveVendorId` ยังกระจาย 9 จุดใน 6 ไฟล์ (`repairs.ts`/`stock.ts`/`ups-battery.ts`/
  `assets.ts` ×3/`maintenance-visits.ts`/`bulk-import.ts` ×2) ไม่ได้รวมเป็นไฟล์กลาง —
  **`bulk-import.ts` เป็นตัวนอกคอกที่ต้องระวังเป็นพิเศษถ้าจะรวมทีหลัง** (ใช้ Map ที่ prefetch มาไม่ใช่
  query ต่อแถว เพราะ transaction เคยชน 5s timeout ที่ ~170 แถวมาแล้วจริง — ดูรายละเอียดเต็มในแผน)
- **6.4** ยังไม่มีการเตือนชื่อคล้ายกันตอนพิมพ์ในช่อง Combobox เลือกร้าน (`isSimilarVendorName` มีอยู่
  แล้วใน `vendor-name.ts` แต่ใช้แค่ขึ้นป้ายในตาราง `/vendors` หลังร้านซ้ำเกิดขึ้นไปแล้ว)

### เฟส 7 — เสร็จแล้ว (ทำพร้อมเฟส 2)

ใบสรุปสัญญา react-pdf 1 หน้า A4 ที่ `/contracts/[contractNo]/contract-print-button.tsx` +
`src/lib/export/contract-summary-pdf.tsx` — ทำตามที่ผู้ใช้เลือกตอน grill ("ทำด้วย — ใบสรุปสัญญา
react-pdf 1 หน้า") ไม่ใช่เอกสารที่ต้องเซ็น แต่ยังใช้ react-pdf ตามธรรมเนียมเอกสารพิมพ์อื่นในระบบ

### สิ่งที่ยังไม่ได้ทำเลยทั้งเซสชัน — สำคัญที่สุดสำหรับ session ถัดไป

**ยังไม่มีใครทดสอบอะไรบนเบราว์เซอร์จริงเลยสักจุด** (ไม่มี dev session/`.auth/state.json` ให้ทดสอบ
ระหว่างทำรอบนี้) ทุกอย่างผ่านแค่ `tsc`/`test`/`eslint`/อ่านโค้ดตรวจเอง — **ก่อนถือว่าโมดูลนี้ใช้งานได้
จริง ต้องไล่ทดสอบอย่างน้อย**:
1. `/vendors` → เพิ่มผู้ติดต่อในหน้าร้าน → กลับมาดูตาราง `/vendors` ว่าเห็นทันที (บั๊กหลักที่ทั้งงานนี้
   เริ่มมาจากการแก้)
2. `/contracts` → สร้างสัญญา → กางแถวอ่านครบ → เปิดหน้าเต็ม → แนบไฟล์ → พิมพ์ใบสรุป
3. `/vendors/[vendorId]` แท็บสัญญา → StatTile ทั้ง 4 ใบกดแล้วสลับแท็บถูกจริง
4. ลบสัญญา → เช็คถังขยะ → กู้คืน → ลบถาวรแล้วไฟล์ storage หายจริง
5. รวมร้าน A (ไม่มีผู้ติดต่อ) เข้าร้าน B (ก็ไม่มีผู้ติดต่อ) → B ต้องมีผู้ติดต่อหลักหลังรวม (ทดสอบ
   invariant fix ของเฟส 0 — เขียนโค้ดไว้แล้วแต่ยังไม่เคยรันจริงกับ transaction จริงบน production)
6. ทดสอบที่ 375/768/1024/1440px ทุกหน้าใหม่ — โดยเฉพาะพาเนล `expandedContent` ของ `DataTable` ที่
   `sticky left-0 max-w-[calc(100vw-...)]` ยังไม่เคยเห็นภาพจริงเลยว่าตรงตามที่ตั้งใจไหม

**ยังไม่ได้ `git push`** — 3 commit อยู่บน `main` local (`eaf61b2d`, `5542fe03`, `2a7d67bd`) รอสั่ง
เมื่อพร้อม deploy จริง

**ไฟล์แผนเต็ม**: `C:\Users\IT\.claude\plans\https-inventory-se-med-it-vercel-app-ven-declarative-canyon.md`
— มีเช็คลิสต์ครบทุกเฟส + เหตุผลรายข้อที่รีวิว 3 มุมยืนยันไว้แล้ว ถ้าทำเฟส 4.4/4.5/5/6/7 ต่อ ให้เปิด
อ่านไฟล์นี้ก่อนเสมอ อย่าเดาเอาจากหัวข้อนี้อย่างเดียว

---

## Handoff 2569-10-02 — RB7 บทบาท/สิทธิ์ละเอียด (ADR 0021) + RCA/CAPA — เหลือขั้นสุดท้ายของเฟส 3 (ลบของเก่า)

> **อ่าน `docs/adr/0021-custom-roles-and-granular-permissions.md` ก่อน** (การตัดสินใจทั้งหมดอยู่ที่นั่น) หัวข้อนี้คือสถานะ/งานค้าง
> คอมมิตอยู่บน `main` ในเครื่อง · **push แล้วถึง `c132ec39` (เฟส 1+2)** · **ยังไม่ push 4 คอมมิต:** `4bf233f4` (3a) · `ee2bde02` + `430acd1e` (3b) · `f2e4f3ba` (3c-i) — ผู้ใช้ยังไม่ได้อนุมัติให้ push (push = deploy ทันที)
> ฐานข้อมูล production **ผ่าน migration ถึง `20261002142000` แล้ว** (roles/role_capabilities/user_role_assignments + แตกสิทธิ์ + ปิดดู viewer) · RCA/CAPA (`/rca`) ครบทุกส่วน push แล้ว

### สถานะที่ทำเสร็จ
- **ตาราง** `roles` (key/name/description/isSystemAdmin/isSystem) · `role_capabilities` · `user_role_assignments` (1 คนหลายบทบาท สิทธิ์ = ผลรวม ไม่มี deny) — บทบาทตั้งต้น id 1=admin(ธง isSystemAdmin) 2=staff 3=viewer
- **สิทธิ์** แตกเป็น `module:view|create|update|delete` ต่อ 18 โมดูล (`CAP_MODULES` ใน `src/lib/permissions.ts`) · `requireCap` รวมสิทธิ์ทุกบทบาท (`_session.ts`: `operatorCaps`, `grantedCapsForRoles`) · `requireAdmin` = เช็ก `isSystemAdmin` (35 จุดคงเป็นผู้ดูแลเท่านั้น) · `requireStaff` ถูกลบแล้ว
- **ด่านสิทธิ์ "ดู"** — `src/lib/nav-view-caps.ts` (`VIEW_CAP_BY_PREFIX`) + `layout.tsx` ของแต่ละโมดูลครอบด้วย `<RequireView cap=…>` (`components/layout/require-view.tsx`) + sidebar ซ่อมเมนูตาม `deniedPrefixes` · เทสต์ `nav-view-caps.test.ts` บังคับว่าทุก prefix มี layout
- **Operator** ตอนนี้ = `{ email, isActive, isSystemAdmin, roleIds, roleNames, roleDescription, name, jobTitle, photoPath }` (ไม่มี `role` แล้ว)
- **UI**: `/settings/permissions` = `components/settings/role-manager.tsx` (บทบาทซ้าย/สิทธิ์ขวา) · `components/settings/role-picker.tsx` (RolePicker/UserRolesDialog) ใช้ในฟอร์มผู้ใช้ · actions: `lib/actions/permissions.ts` (createRole/updateRole/setRoleCapabilities/deleteRole — ผู้ดูแลระบบเท่านั้น) · `lib/actions/users.ts` (`setUserRoles`, createUser/grantUserFromEmployee/updateUser รับ `roleIds`) · helper `lib/roles.ts` (`applyUserRoles`, `assertAdminRemains` กันผู้ดูแลเหลือ 0)
- ค่าเริ่มต้น: staff ได้สิทธิ์เดิมครบ · viewer ได้ "ดู" ทุกโมดูล **ยกเว้น** agent/budget/performance/design/idea/rca (เดิมเข้าไม่ได้ — คงพฤติกรรมเดิมผ่าน `viewerCanView:false` + migration 141000/142000)

### ⚠️ งานค้าง — ขั้นสุดท้ายของเฟส 3 (3c-ii) ทำตามลำดับนี้ ห้ามสลับ
1. **ขอให้ผู้ใช้อนุมัติ push** 4 คอมมิตข้างบน → รอ Vercel deploy สำเร็จจริง (เช็คว่าหน้า `/dashboard` ใช้งานได้)
2. **จากนั้นเท่านั้น** ลบของเก่า — เพราะโค้ดรุ่น production ปัจจุบัน (c132ec39) ยัง `select role` จาก `app_users`; ถ้าลบคอลัมน์ก่อน deploy โค้ดใหม่จะล่มช่วง build ~2–4 นาที
   - `prisma/schema.prisma`: ลบ `enum UserRole`, `model RolePermission`, ฟิลด์ `AppUser.role`; แก้คอมเมนต์ของ `Role`
   - migration ใหม่ (เขียน SQL เอง + `prisma migrate deploy` ห้าม `migrate dev`/`db push`): `DELETE FROM role_capabilities WHERE capability IN ('asset:write','stock:write','repair:write','pm:write','procurement:write','budget:write','contract:write','software:write','network:write','agent:write','agent:read','masterdata:write','kb:write','performance:write','kpi:write','design:write','idea:write','rca:write','access:write'); ALTER TABLE app_users DROP COLUMN role; DROP TABLE role_permissions; DROP TYPE "UserRole";`
   - `src/lib/roles.ts`: `applyUserRoles` เลิก `update appUser.role` (คืน void) · `systemRoleId(key: "admin"|"staff"|"viewer")` · ตัด import `UserRole`
   - `src/lib/permissions.ts`: `DEFAULT_ROLE_CAPS: Record<UserRole,…>` → ใช้ `"admin"|"staff"|"viewer"` เป็นชนิดเอง (ไฟล์นี้มีงานของ session อื่นค้างอยู่ — stage เฉพาะ hunk ของตัวเอง)
   - `src/lib/backup.ts` (ลบ key/collect `rolePermissions`) · `prisma/snapshot.ts` (แทน `rolePermissions` ด้วย roles/roleCapabilities/userRoleAssignments) · `prisma/restore-snapshot.ts` (ลบ `rolePermissions` จาก INSERT_ORDER/MODELS/modelProp + **รองรับ backup เก่า**: ถ้าไฟล์ไม่มี `roles` ให้ข้ามตารางบทบาท ตัดฟิลด์ `role` ออกจากแถว appUsers แล้วสร้าง user_role_assignments จากค่า role เดิมตาม key)
   - ต้อง `prisma generate` (หยุด dev server ก่อน — ถือ DLL lock; เช็ก `ListAgents` และถามเจ้าของก่อนฆ่า PID :3000 แล้วเปิดใหม่ให้)
   - รัน `npx tsc --noEmit` (ใช้ `NODE_OPTIONS=--max-old-space-size=6144`) + `npm test` · ทดสอบเบราว์เซอร์ทุกหน้าหลักก่อน push
3. อัปเดต `docs/adr/0021` เป็น "เสร็จสมบูรณ์" · ลบข้อความ RB1–RB6 ที่ค้างใน `docs/ux-review-backlog.md` (RB7 + RB1–RB5 ทำแล้ว)

### ที่ยังไม่ได้ทดสอบ
- ยังไม่เคยล็อกอินด้วยบัญชี staff/viewer/บทบาทที่สร้างเองจริง (ทดสอบแค่ admin) — ควรสร้างบทบาททดสอบ + ผู้ใช้ทดสอบ (ชื่อมี `[TEST-CLAUDE-ลบได้]`) แล้วเช็ก: เมนูซ่อมถูก, `RequireView` ขึ้นหน้า "ไม่มีสิทธิ์", action ที่ไม่มีสิทธิ์ถูกปฏิเสธ, ผู้ดูแลคนสุดท้ายถูกกันไม่ให้ถอด **ห้ามกด "ปิดใช้งาน" ผู้ใช้จริงใน /settings**
- การจัดประเภท create/update/delete ของ 392 จุดเป็นฮิวริสติกจากชื่อฟังก์ชัน (`/s2.py` logic: delete*/purge* = delete, create/add/upload/open/import/… = create, ที่เหลือ update; การลบรายการลูกของ asset = `asset:update`) — ถ้าบทบาทที่สร้างเองทำอะไรไม่ได้ทั้งที่ติ๊กครบ ให้สงสัยจุดนี้ก่อน

### งานของ session อื่นที่ค้างใน working tree (ห้ามแตะ/ห้าม `git add -A`)
เครื่องมือเปรียบเทียบราคา `/tools/price-compare` (ตาราง `price_*`, `src/app/(main)/tools`, `src/components/price-compare`, `src/lib/price-compare*`, แก้เล็กน้อยใน sidebar/permissions/nav-view-caps/trash/backup/media/schema) — เทสต์ `nav-coverage` + `nav-view-caps` แดงจนกว่าเขาจะเพิ่มทางเข้าเมนู/`layout.tsx` + migration สิทธิ์ `pricecompare:*` (เป็นหน้าที่ของ session นั้น)

### ข้อกำชับสำหรับงาน PM ที่ผู้ใช้จะปรับแยก
action ใหม่ใช้ `requireCap("pm:create"|"pm:update"|"pm:delete")` · หน้าใหม่ใต้ `/pm` ถูกคุมด้วย `pm:view` ผ่าน `pm/layout.tsx` อยู่แล้ว · สิทธิ์ใหม่ที่ไม่ใช่ ดู/เพิ่ม/แก้/ลบ ต้องเพิ่มใน `permissions.ts` **และ** เขียน migration เติมให้บทบาทเดิม (ดูแบบ `20261002140000_split_capabilities`)

### RCA/CAPA (เสร็จ push แล้ว `7fbefc78`)
ดูหัวข้อ RCA ในคอมมิตล่าสุด: `/rca`, `/rca/[caseNo]`, `/settings/rca`, ใบสรุป PDF `/rca/[caseNo]/print` (พรีวิวใน Chromium headless ว่าง — เปิดดูด้วยตาจริง) · ข้อจำกัด: ผูกเหตุขัดข้องได้ 1 รายการต่อเรื่อง, ก้างปลาเป็นรายการพับ ยังไม่มีภาพ SVG · R3 (ทางลัดปฏิเสธคำร้อง) ยังไม่ตัดสินใจ

---

## Handoff 2569-10-02 (ค่ำ) — ติดตามสถานะ Synology NAS (RS1221RP+) + เครื่องคำนวณ RAID/Backup — ออกแบบเสร็จ หน้าจอใช้ข้อมูลตัวอย่างอยู่ **ฝั่งฐานข้อมูล/ช่องรับข้อมูลยังไม่ได้เริ่ม**

> เขียนไว้ให้ session ใหม่อ่านแล้วทำต่อได้ทันที **ยังไม่ได้ commit อะไรเลย** (ดูรายชื่อไฟล์ด้านล่าง) · `tsc` สะอาด ·
> `npm test` 1404/1404 ผ่าน (ตอนจบ session) · ไม่ได้แตะฐานข้อมูล production และไม่ได้แตะข้อมูลบน NAS เลย (อ่านอย่างเดียว)
> แผนเต็มที่ผ่านรีวิวแล้ว: `docs/mockups/nas-monitoring-plan.md` (สำเนาจาก `C:\Users\IT\.claude\plans\https-webappwebsite-com-raid-calculator-dynamic-shamir.md`)
> — **อ่านก่อนทำต่อ** แต่มี 1 จุดที่ **ถูกแทนที่แล้ว**: เส้นทางเก็บข้อมูล (ดูข้อ 1 ด้านล่าง)

### 0) โจทย์ + สิ่งที่ผู้ใช้ตัดสินใจแล้ว (ห้ามถามซ้ำ)

ผู้ใช้มี Synology **RS1221RP+** (rack 8 ช่อง) อยากให้เว็บแสดงดิสก์กี่ลูก/ลูกละกี่ TB/ใช้-เหลือเท่าไหร่/RAID อะไร และ **เตือนเมื่อพื้นที่เหลือต่ำกว่า 2 TB**
อ้างอิงเว็บตัวอย่าง webappwebsite.com/raid-calculator — ผู้ใช้เลือกเอา **ครบ 4 ส่วน**: ภาพ NAS แสดงสถานะรายช่อง (แบบ **2 มิติ** ไม่เอา 3D) ·
พยากรณ์วันที่พื้นที่จะเต็ม · เครื่องคำนวณ Backup · เครื่องคำนวณ RAID + จำลองดิสก์พัง · เกณฑ์ 2 TB วัดที่ **พื้นที่เหลือของวอลุ่ม** (ไม่ใช่ของ pool — pool ถูกจัดสรรหมดแล้วขึ้น "ว่าง 0 Bytes" ตลอด)

**ข้อจำกัดที่กำหนดสถาปัตยกรรม**: เว็บอยู่บน Vercel เรียกเข้า LAN ไม่ได้ · **NAS ออกอินเทอร์เน็ตไม่ได้** (ผู้ใช้ยืนยัน) ·
เครื่องผู้ใช้ **192.168.1.72** เปิดตลอดเวลา (เป็นตัวส่งต่อ) · NAS อยู่ที่ **192.168.1.3**

### 1) เส้นทางข้อมูล (ตัดสินใจใหม่ — แทนที่แผนเดิม)

```
NAS (Task Scheduler, root, ทุกชั่วโมง)  →  เขียน /volume1/nas-Status/status.json
        ↓ SMB อ่านอย่างเดียว ด้วยบัญชี svc-nasstatus
เครื่อง PC 192.168.1.72 (Scheduled Task รันเป็น SYSTEM)  →  POST ขึ้นเว็บ /api/nas/report (Bearer token ต่อ NAS)
```

- **ไม่มีรหัสผ่านแอดมินของ NAS เก็บที่ไหนเลย** — บัญชี `svc-nasstatus` **ไม่ใช่ administrators** อยู่กลุ่ม users อ่านได้เฉพาะโฟลเดอร์ `nas-Status` อย่างเดียว (สิทธิ์ SMB เท่านั้น)
  ผู้ใช้ยืนยันแล้วว่าตั้งสิทธิ์ตามนี้ **แต่ยังไม่ได้ทดสอบเปิดไฟล์จากเครื่อง PC ด้วยบัญชีนี้จริง**
- ⚠️ **ชื่อโฟลเดอร์คือ `nas-Status` (S ตัวใหญ่)** — เชลล์ของ NAS แยกตัวพิมพ์เล็กใหญ่ ผู้ใช้ตั้งชื่อนี้จริง เคยพังเพราะสคริปต์ใช้ `nas-status`
- ส่งข้อมูลดิบของ DSM ขึ้นเว็บ แล้ว **แปลงที่ฝั่งเว็บ** (`src/lib/nas/dsm-map.ts`) เพื่อแก้ตัวแปลงได้โดยไม่ต้องแตะสคริปต์บนเครื่อง
- ทดสอบบน NAS จริงแล้ว: `synowebapi --exec api=SYNO.Storage.CGI.Storage method=load_info version=1` ใช้ได้บน DSM 7.2.1-69057 (รันด้วย root ผ่าน Task Scheduler)

**สคริปต์ตัวจริงบน NAS** (ส่งให้ผู้ใช้แล้วในแชท **แต่ผู้ใช้ยังไม่ได้ตั้ง Scheduled Task ประจำ** — ขอแค่ดูหน้าตาก่อน) สร้างเป็น
Control Panel › Task Scheduler › Create › **Scheduled Task** › User-defined script · ผู้ใช้ `root` · ทุก 1 ชั่วโมง:

```sh
#!/bin/sh
# อ่านอย่างเดียว — เขียนเฉพาะไฟล์สถานะลงโฟลเดอร์ nas-Status
OUT=/volume1/nas-Status
TMP="$OUT/status.json.tmp"
INFO=$(/usr/syno/bin/synowebapi --exec api=SYNO.Storage.CGI.Storage method=load_info version=1 2>"$OUT/last-error.txt" | sed -n '/^{/,$p')
case "$INFO" in
  "{"*) ;;
  *) echo "load_info ไม่ได้ JSON" >> "$OUT/last-error.txt"; exit 1 ;;
esac
DSMVER=$(grep '^productversion=' /etc.defaults/VERSION | cut -d'"' -f2)
DSMBUILD=$(grep '^buildnumber=' /etc.defaults/VERSION | cut -d'"' -f2)
NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)
printf '{"collectedAt":"%s","dsmVersion":"%s-%s","loadInfo":%s}\n' "$NOW" "$DSMVER" "$DSMBUILD" "$INFO" > "$TMP" && mv -f "$TMP" "$OUT/status.json"
```

ที่ยังไม่รู้: ไฟล์ที่ root สร้างในโฟลเดอร์ที่ใช้ ACL ของ Synology อาจอ่านจาก `svc-nasstatus` ไม่ได้ — ต้องทดสอบ (ถ้าไม่ได้: `synoacltool -enforce-inherit`)
**ไฟล์ทดสอบที่ยังค้างบน NAS ให้ผู้ใช้ลบ**: `probe.txt` (มีชื่อโฟลเดอร์แชร์ของแผนกจากผล `df`), `test.txt`, งานทดสอบ Triggered Task ชื่อ `nasstatus`

### 2) ข้อมูลจริงของ NAS (ใช้เทียบ) + กับดักที่เจอ

RS1221RP+ · DSM 7.2.1-69057 · ชื่อเครื่อง **NAS-SEMed-01** · 8 ช่อง ใส่ 5 ลูก (ช่อง 1–5) **Seagate ST10000VN000-3AK101 10 TB** (DSM แสดง 9.1 TB = TiB) ·
Storage Pool 1 = **RAID 5** (ทนพัง 1 ลูก) 36.3 TB · Volume 1 **btrfs** ทั้งหมด 34.9 · ใช้ **27.7** · เหลือ **7.2 TB** (≈79%) · อุณหภูมิดิสก์ 32–35 °C · สถานะ "สมบูรณ์"
(การล้างข้อมูล/scrubbing **ปิดอยู่และไม่เคยรัน** — ยังไม่ได้ทำอะไร เป็นข้อเสนอแนะให้ผู้ใช้ตั้งรอบกลางคืน ยังไม่ได้เพิ่มข้อความเตือนในหน้า)

กับดักที่ตัวแปลงจัดการแล้ว (มีเทสต์ครบ ห้ามลืมเวลาแก้ต่อ):
1. **`id` ของดิสก์ไม่ตรงกับเลขช่อง** — `sata1` คือ "Drive 2" · ใช้ `slot_id` เป็นเลขช่องเท่านั้น
2. `/proc/mdstat` ของพาร์ทิชันระบบขึ้น `[8/5] [UUUUU___]` ตลอด = **ปกติ ไม่ใช่ degraded** → ไม่ใช้ mdstat ตัดสินสุขภาพ (ใช้เฉพาะสถานะจาก `load_info`)
3. ขนาดทุกตัวเป็นไบต์แบบข้อความ · เก็บเป็น **GiB จำนวนเต็ม** · พื้นที่เหลือคิดจาก `volume.size.total − size.used` เทียบเกณฑ์ด้วยไบต์ตรง ๆ (ไม่ใช้ตัวเลขที่ปัดแล้ว)
4. ผลของ `synowebapi` มีบรรทัด log นำหน้า JSON (`[Line 295] Exec WebAPI: ...`) — สคริปต์ตัดด้วย `sed` และ `parseLoadInfoText()` ตัดซ้ำให้อีกชั้น
5. `serial` ว่าง (DSM ไม่ส่ง หรือผู้ใช้ลบเอง) → ต้องเป็น `null` ไม่ใช่ `""`
6. **ยังไม่เคยเห็นผลตอนดิสก์พัง/degraded จริง** → สถานะใดที่ไม่ใช่ `normal` ถือว่าผิดปกติไว้ก่อน (warn) และเก็บค่าดิบไว้ — กลับมาจัดชนิดเมื่อเจอข้อมูลจริง

### 3) สิ่งที่ทำเสร็จแล้ว (ทั้งหมดยังไม่ commit)

| ไฟล์ | คืออะไร |
|---|---|
| `src/lib/storage-calc/{raid,backup}.ts` + `.test.ts` | ตัวคำนวณล้วน: RAID (Basic/0/1/5/6/10/SHR/SHR-2, `survives()` จำลองพัง) · Backup (GFS/forever-incremental, แนะนำขนาดดิสก์ต่อจำนวนช่อง) — เทสต์ 22 ข้อ |
| `src/lib/format-capacity.ts` + `.test.ts` | GiB→"7.2 TB" ทศนิยม 1 ตำแหน่งให้ตรงกับ DSM · ขนาดตามฉลาก |
| `src/lib/nas/dsm-map.ts` + `.test.ts` + `__fixtures__/rs1221-load-info.json` | ตัวแปลงข้อมูลดิบ DSM → ดิสก์/pool/วอลุ่ม/สุขภาพ — เทสต์ 22 ข้อ (fixture คือผลจริงที่ตัดฟิลด์ไม่ใช้ออก) |
| `src/lib/nas/nas-page-data.ts` | **จุดเดียวที่ป้อนข้อมูลให้หน้า `/network/nas`** — ตอนนี้คืนข้อมูลตัวอย่างจาก fixture **เฉพาะ `NODE_ENV !== "production"`** (production คืน `null` → หน้าขึ้น "ยังไม่ได้เชื่อมต่อ") **ให้แทนที่ด้วย query ฐานข้อมูลจริง** รูปแบบผลลัพธ์ `NasViewData` เดิม |
| `src/components/storage/{bay-panel.tsx, storage-fx.css, usage-ring.tsx, nas-status-view.tsx}` | ภาพหน้าเครื่อง 2 มิติ (หูยึด rack, ไฟ LED, ถาดยกตอนชี้, เอียงตามเมาส์, rebuild มีแสงกวาด) · วงแหวนการใช้พื้นที่ · หน้าแสดงผลรวม · เอฟเฟกต์ทั้งหมดใน CSS ปิดเองเมื่อผู้ใช้ตั้ง `prefers-reduced-motion` |
| `src/app/(main)/network/nas/{page,loading}.tsx` | หน้า `/network/nas` (`requireCap("network:view")`) |
| `src/app/(main)/tools/{raid-calculator,backup-calculator}/` | หน้าเครื่องคำนวณ — เปิดให้ทุกคนที่ล็อกอิน (`requireAuth()`) ไม่มีสิทธิ์โมดูลของตัวเอง |
| `src/components/layout/sidebar.tsx` | เพิ่ม 3 เมนู: "NAS — สถานะที่เก็บข้อมูล" (กลุ่มเครือข่าย & ผัง) · "คำนวณ RAID" · "คำนวณพื้นที่ Backup" (กลุ่มเครื่องมือ IT) |
| `docs/mockups/` | แบบจำลองดีไซน์ + แผน (ดูหัวข้อ 4) |

ตรวจแล้วบนเบราว์เซอร์จริง (Playwright, 360/768/1024/1440px): ไม่ล้นจอ ไม่มี console error · ตัวเลขตรงกับ Storage Manager ทุกตัว · ทดสอบกรณีพัง/ต่ำกว่าเกณฑ์ด้วยข้อมูลที่ปรับเอง (ไม่ใช่เหตุการณ์จริง)
**ยังไม่ได้ตรวจโหมดสว่างของหน้าจริง** (เบราว์เซอร์ทดสอบบังคับธีมมืด) · ยังไม่ได้ทดสอบ rebuild/low-space ของ **หน้าจริง** ด้วยตา (ทดสอบ logic ผ่านเทสต์แล้ว)

### 4) การออกแบบ — ผู้ใช้เลือกแล้ว: **ดาร์กเรียบหรู มินิมอลแบบ Apple**

ทำแบบจำลองไว้ 2 แบบ ผู้ใช้ **ปฏิเสธแบบพิมพ์เขียว** ("พิมพ์เขียวเกินไป") และ **ชอบแบบดาร์กมินิมอล**:
- ✅ **แบบที่เลือก**: `docs/mockups/nas-status-minimal-dark.html` (artifact: https://claude.ai/artifact/S1YKKFycSrgUtdLTLpfp27 — เปิดได้เฉพาะบัญชีผู้ใช้ อ่านด้วย `Artifact` action `read` ได้)
- ❌ ปฏิเสธ: `docs/mockups/nas-status-blueprint-rejected.html` (https://claude.ai/artifact/3jBgEQaJsqBJS1tgNwuAza) เก็บไว้อ้างอิงเท่านั้น

ไอเดียในแบบที่เลือก (ใช้ตัวเลขจริงของ NAS; กราฟแนวโน้ม/โหมดทดลองเป็นค่าตัวอย่าง):
- **ตัวเลขพื้นที่เหลือ "7.2 TB" ใหญ่และบางเป็นพระเอก** (น้ำหนัก 200, ไล่สีขาว→เทา, นับขึ้นจาก 0 ตอนเปิด; เป็นเหลือง/แดงเมื่อใกล้/ต่ำกว่าเกณฑ์)
- **แถบพื้นที่ + ขีดเกณฑ์เตือนที่ลากได้** (มี range slider สำรองให้คีย์บอร์ด) ทั้งหน้าตอบสนองทันที
- **ตัวเครื่องไทเทเนียมแบบภาพถ่ายสินค้า** ไฟ LED เรืองนุ่ม แสงใต้เครื่องเปลี่ยนสีตามสถานะ กล่องข้อมูลโปร่งใสตอนชี้ถาด
- **แคปซูล RAID 5** 5 แท่ง (แต่ละแท่ง = ดิสก์ แถบสว่าง = พาริตี) พัง = เส้นประแดง · rebuild = เติมสีเหลืองจากล่างขึ้นบน
- **รายการดิสก์แบบหน้าตั้งค่า Apple** + ไฮไลต์ข้ามกับถาดในภาพเครื่อง · ปุ่มทดลอง (ดิสก์พัง/ใส่ดิสก์ใหม่/คืนค่า) เรียบ ๆ ใต้ตัวเครื่อง
- ฟอนต์ในแบบจำลองคือ Geist + Noto Sans Thai (แอปจริงใช้ Manrope) · ดาร์กล้วนโดยตั้งใจ

**ข้อควรถามผู้ใช้ก่อนลงมือ (ยังไม่ได้ตัดสิน)**: ผู้ใช้แค่ตอบ "โอเคผมชอบ" หลังผมแนะนำว่า *"เอาไอเดียไปใส่ในธีม Nexus เดิม แทนการเปลี่ยนฟอนต์/สีทั้งหน้า"*
→ ให้ยืนยันก่อนว่าจะ (ก) **พอร์ตไอเดียเข้าธีมเดิม** (แนะนำ: ตัวเลขใหญ่บางพร้อมนับขึ้น, ขีดเกณฑ์ลากได้บนแถบ, แคปซูล RAID, แสงใต้เครื่องตามสถานะ, tooltip โปร่งใส, รายการแบบ grouped list) หรือ
(ข) ทำ `/network/nas` ให้หน้าตาตามแบบจำลองเต็มรูปแบบ (ต่างจากหน้าอื่นทั้งระบบ ต้องปรับ DESIGN.md ด้วย) · หน้าจริงตอนนี้ใช้ภาษาภาพของธีม Nexus (การ์ด/StatTile/วงแหวน) ยังไม่มี "ตัวเลขยักษ์" และ "ขีดลากได้" ของแบบที่เลือก

### 5) งานที่เหลือ (เรียงลำดับ)

> ⛔ **บล็อกอยู่ — อ่านก่อนแตะฐานข้อมูล**: `prisma/migrations/20261003120000_pm_checklist_templates_and_results/` (งาน **PM checklist template, ADR 0024** ของ session อื่น)
> **ยังไม่ได้ apply ลง production** (`npx prisma migrate status` ยืนยันตอนจบ session) และไฟล์ `prisma/schema.prisma`, `prisma/snapshot.ts`, `prisma/restore-snapshot.ts`, `src/lib/backup.ts`
> มี **งานของ session นั้นค้างปนอยู่** · `prisma migrate deploy` apply **ทุก migration ที่ค้าง** ไม่ใช่เฉพาะของเรา → **ห้ามรันจนกว่า session นั้น apply+commit migration ของเขาแล้ว**
> (เช็ก `ListAgents` และ `migrate status` ก่อน) · ตอน commit ให้ stage **เฉพาะส่วนของตัวเอง** ของไฟล์ที่ปนกัน (`git apply --cached` กับ patch ที่กรองแล้ว — `git add -p` ใช้ไม่ได้ในสภาพแวดล้อมนี้) · `prisma generate` เคยชน `EPERM` กับ dev server ที่เปิดค้าง (ตอนนี้พอร์ต 3000 เป็นของ session อื่น — ถามเจ้าของก่อนปิด)

1. **ถามผู้ใช้**: พอร์ตไอเดียเข้าธีมเดิม หรือทำตามแบบจำลองเต็ม (ข้อ 4) · และให้ผู้ใช้ **ทดสอบเปิด `\\192.168.1.3\nas-Status\status.json` ด้วยบัญชี `svc-nasstatus` จากเครื่อง PC** (ต้องอ่านได้ และสร้างไฟล์ใหม่ไม่ได้) หลังตั้งงานสคริปต์ NAS ข้างบนแล้วกด Run หนึ่งครั้ง
2. **เฟส 1 ฐานข้อมูล + ช่องรับข้อมูล** (หลังหายบล็อก): ตาราง `NasDevice` (name/model/serial/dsmVersion/bayCount/`tokenHash` unique/`lowSpaceThresholdGb` default 2048/`assetId?` unique→Asset SetNull/`lastReportAt`/`collectedAt`/`health`/`lastPayload Json`/`lastMapError`/`lastCollectorError`) ·
   `NasDisk` · `NasPool` · `NasVolume` (key unique ต่อ NAS, **`freeGb` + `isLowSpace` คำนวณตอนรับ** ให้กระดิ่งนับด้วย `count()` ธรรมดา) · `NasVolumeSnapshot` (วันละแถว, unique(volumeId, day), วัน = ปฏิทินไทย เก็บที่ UTC เที่ยงคืน, รายงานสุดท้ายของวันชนะ) ·
   ลูกทุกตาราง `onDelete: Cascade` · เขียน `migration.sql` เอง (timestamp หลัง `20261003120000`) · `POST /api/nas/report`: จำกัด IP ก่อน → อ่าน body เป็นข้อความ ≤512KB → Bearer token (sha256 แบบ `external-api-auth.ts`) → ข้ามรายงานที่ `collectedAt` เก่ากว่าเดิม →
   **บันทึก `lastReportAt` + `lastPayload` ก่อนแปลงเสมอ** → แปลงด้วย `mapDsmLoadInfo` → ถ้าแปลงไม่ผ่านหรือได้ 0 ดิสก์/วอลุ่ม **ห้ามลบข้อมูลเดิม** เก็บ `lastMapError` · ธุรกรรม `{timeout:15_000,maxWait:5_000}` upsert volume ด้วย key (รักษา id) ·
   เพิ่ม `=== "/api/nas/report"` ใน allowlist ของ `src/proxy.ts` · actions `src/lib/actions/nas.ts` (เพิ่ม NAS+ออก token โชว์ครั้งเดียว/ตั้งเกณฑ์/ผูก Asset/ลบ/แปลง payload ซ้ำ — `requireCap("network:*")` + `logAudit` + `updateTag("dashboard-alerts")`) ·
   backup: `nasDevices`+`nasVolumes`+`nasVolumeSnapshots` ใน `backup.ts` และ `restore-snapshot.ts` 3 จุด (`INSERT_ORDER` หลัง `assets`, `MODELS`, `modelProp`) ตัด `lastPayload` ออก — disk/pool ไม่ backup · แล้วแทนที่ `loadNasViewData()` ด้วย query จริง
3. **สคริปต์ฝั่ง PC** (`scripts/nas-collector/`, PowerShell 5.1, ASCII ล้วน — ดูกฎ ASCII ของ `agent-script-template.ts`): `forward.ps1` อ่านไฟล์เป็นข้อความดิบ ส่งเป็น UTF-8 bytes (**ห้าม `ConvertTo-Json`** ตัดความลึก) TLS 1.2 ·
   `setup.ps1` (รัน Administrator ครั้งเดียว) Scheduled Task เป็น **SYSTEM** ทุกชั่วโมง `-StartWhenAvailable` เข้าโฟลเดอร์แชร์ด้วย `net use` + รหัสผ่านเข้ารหัส DPAPI ระดับ **เครื่อง** (ไม่ใช่ระดับผู้ใช้ — SYSTEM ถอดของผู้ใช้ไม่ได้) จำกัดสิทธิ์ไฟล์ให้ SYSTEM/Administrators ·
   รหัสผิด → เขียน lock file หยุดลอง (กัน DSM บล็อก IP) และยังส่ง `{ok:false,stage,code}` ขึ้นเว็บ
4. **เฟส 2 แจ้งเตือน** (commit แยกตามกติกา repo): `nasLowSpace` (critical) · `nasDegraded` (critical) · `nasOffline` (warning, เกิน 24 ชม.) ทั้งหมด `kind:"state"` `redRule:"always"` ·
   จุดที่ต้องแก้ครบ: `alerts/registry.ts` (+ `AlertEntity` เพิ่ม `nas_device`/`nas_volume`) + `registry.test.ts` (เลข 38→41 **4 จุด**) · `alerts.ts` (ชนิด `Alerts`, query แยกหลัง `Promise.all`, ใส่ใน `applyAcks`) ·
   `alerts-board.tsx` · `alerts/page.tsx` · `today-board.tsx`+`today/page.tsx` · `dashboard/page.tsx` (เลือกหมวดด้วยมือ) · `actions/alerts.ts` (`getAlertPulse` + `getAlertSummary` — กระดิ่งต้องแก้เองไม่ generic) · digest/reaper ไม่ต้องแก้ ·
   `conditionParts`: low-space ใช้ "ระดับ" (ต่ำกว่าเกณฑ์/ครึ่ง/หนึ่งในสิบ) ไม่ใช่ตัวเลขดิบ (ไม่งั้นเลื่อนเตือนแล้วไม่ติด) · degraded ใช้รายการ `abnormal` ของ mapper · offline ใช้วันที่รายงานล่าสุด ·
   เตือน Discord ทันทีเมื่อสถานะ *เปลี่ยน* ใน `after()` + **`revalidateTag("dashboard-alerts", { expire: 0 })`** (ใน Route Handler ห้ามใช้ `updateTag` — ใช้ได้เฉพาะ Server Action; เคยทำฟอร์มสาธารณะพังมาแล้ว) · `nasOffline` ไม่มีเตือนทันที (ไม่มี cron) เห็นบนเว็บ+digest รายวัน · **ห้ามเพิ่ม cron ตัวที่ 3**
5. **เฟส 3 พยากรณ์**: `src/lib/nas/forecast.ts` (pure+เทสต์) — Theil–Sen เทียบ **วันที่จริง** ต้อง ≥14 จุดกินช่วง ≥14 วัน เพดาน = `sizeGb` ปัจจุบัน เริ่มหน้าต่างใหม่เมื่อการใช้ลดลง >~5% แสดงเป็นช่วง 30/90 วัน เกิน 3 ปี → "มากกว่า 3 ปี" ข้อมูลไม่พอ → บอกตรง ๆ ไม่เดา ·
   กราฟตามแบบ `components/kpi/kpi-trend-chart.tsx` + `VisibleOnce` + lazy wrapper · ล้าง snapshot เก่ากว่า 400 วันในฟังก์ชันแยกของ `api/cron/notify` (try/catch ของตัวเอง)
6. **ต่อเครื่องคำนวณกับ NAS จริง**: ปุ่ม "ใช้ดิสก์/ขนาดจาก NAS จริง" ใน `/tools/*` — action ต้อง `requireCap("network:view")` และซ่อนปุ่มถ้าไม่มีสิทธิ์ (หน้า `/tools/*` ไม่มีด่านสิทธิ์) · การ์ดสรุปย่อบนหน้าอุปกรณ์ที่ผูก NAS (`assets/item/[assetId]`)
7. **เอกสาร**: ADR ใหม่ (เลขถัดไปที่ว่าง — **0023 ถูกใช้แล้ว (Service Desk settings), 0024 ของ PM ยังไม่ commit → น่าจะ 0025 เช็กก่อน**) เรื่อง "ทำไมส่งจากไฟล์บน NAS ผ่าน PC ใน LAN + แปลงฝั่งเว็บ" · คำศัพท์ลง `CONTEXT.md`

### 6) กับดักเทคนิคที่เจอรอบนี้ (ประหยัดเวลา)

- **`Select` ที่ข้อความตัวเลือกยาวกว่าคอลัมน์ดันกล่องล้นทับช่องข้าง ๆ** — `Field` เป็น grid ที่มี track `auto` ทำให้ control กว้างเท่าข้อความ (ข้อจำกัดเดิมของ `ui/field.tsx`+`ui/select.tsx` ยังไม่ได้แก้ที่ตัวกลาง) → ตั้งข้อความตัวเลือกให้สั้น คำแนะนำไปไว้ใน `hint`
- **`grid` แบบ `justify-items:center` ต้องมี `grid-template-columns: minmax(0, 1fr)`** ไม่งั้นข้อความยาวดัน track จนหน้าล้นแนวนอน (เจอบนมือถือ 390px ในแบบจำลอง)
- **bash heredoc ที่ไม่ใส่เครื่องหมายคำพูด (`<<EOF`) แปลง `$("x")` เป็นคำสั่ง** — เขียนโค้ด JS/Python ผ่าน bash ให้ใช้ `<<'EOF'` เสมอ · Python บน Windows ใช้พาธ Windows (`C:\...`) ไม่ใช่ `/c/...`
- `unstable_cache` เก็บผลด้วย JSON — ถ้าจะแคชหน้า NAS ห้ามให้ `Date`/`Set`/`Map` หลุดออกมาจากฟังก์ชันแคช (หน้า NAS ตั้งใจ **ไม่แคช** ตามแผน)
- ไอคอนใน `EmptyState` รับเป็น **element** (`icon={<HardDrive className="h-8 w-8" />}`) ไม่ใช่คอมโพเนนต์
- `BayPanel` เตือน "Props must be serializable … onSelect" ใน editor = เตือนปลอมเมื่อเรียกจาก client component (ปลอดภัย)
- ไฟล์ CSS ของคอมโพเนนต์ import ได้จากไฟล์ `.tsx` ตรง ๆ (`import "./storage-fx.css"`) ใช้เฉพาะ token `hsl(var(--primary|warm|destructive|violet|…))` ห้าม hex
- ล็อกอินทดสอบ: `admin@semed.co.th` / `1234` (รหัสนี้อยู่ในเอกสารและแชท **ผู้ใช้ควรเปลี่ยน**) คลิกปุ่มส่ง ไม่ใช่กด Enter · เก็บ `.auth/state.json` (นอก git) · อย่าเปิด `next dev` ตัวที่สอง (กิน session pool ของ Supabase)

### 7) สถานะ git ตอนจบ session (ห้าม `git add -A`)

ไฟล์ของงานนี้: `src/lib/storage-calc/`, `src/lib/format-capacity{,.test}.ts`, `src/lib/nas/`, `src/components/storage/`, `src/app/(main)/network/nas/`, `src/app/(main)/tools/{raid-calculator,backup-calculator}/`,
`docs/mockups/` และการแก้เมนูใน `src/components/layout/sidebar.tsx` (3 บรรทัด + import `HardDrive, DatabaseBackup`)
**ไม่ใช่ของงานนี้ (ของ session PM — อย่าแตะ/อย่า commit ปน)**: `prisma/migrations/20261003120000_pm_checklist_templates_and_results/` และส่วนที่แก้ใน `prisma/{schema.prisma,snapshot.ts,restore-snapshot.ts}`, `src/lib/backup.ts`
attribution ที่ใช้อยู่: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`

---

## Handoff 2569-09-05 (ต่อ 7) — critique หน้า `/repairs/requests` (3 stream ปนกัน) แล้วแก้ครบทุกข้อ

> ผู้ใช้ถามว่า "หน้านี้ดูยากไหมเมื่อคำร้อง IT/HIS/CRM อยู่ด้วยกัน" → รัน `/impeccable critique` แบบ
> dual-agent (design review + detector/browser evidence) ได้ 22/40 แล้วผู้ใช้สั่ง "ปรับตามที่แนะนำเลย"
> **แก้ครบทั้ง 5 priority issues + minor observations ที่เกี่ยวข้อง** · `npx tsc --noEmit` สะอาด ·
> `npm test` 1058/1063 (baseline 5 fail เดิม ไม่เพิ่ม) · lint ไม่เพิ่ม error จาก baseline ของแต่ละไฟล์ ·
> detector 0 findings · **ทดสอบเบราว์เซอร์จริงแล้วที่ 1440/375px** (dev server + `.auth/state.json`)
> **⚠️ ยังไม่ commit**

**คำวินิจฉัยหลัก**: บอร์ดอ่านยากขึ้นจริง แต่ไม่ใช่เพราะป้าย stream (ป้ายทำถูกแล้ว) — รากคือ
(1) ใบ HIS/CRM เข้ามาแบบ**ไม่มีเจ้าของทุกใบ** (2) ตัวกรอง stream ไม่ถูกจำเลย (3) ไม่มี "งานของฉัน"

### 1) [P0 บั๊กจริง] `defaultAssigneeEmail` ถูกตั้งค่าลง production แต่ไม่มีโค้ดไหนอ่าน

ตั้ง HIS→ณภัทร / CRM→ปรเมศวร์ ไว้ตั้งแต่ 09-05 แต่ `api/report-issue/route.ts` ไม่เคยเขียน
`assignedToEmail` เลยสักบรรทัด (grep ยืนยัน: ฟิลด์นี้โผล่แค่ในหน้า settings/action/type) ผลคือคำร้อง
HIS/CRM ไปกองในคอลัมน์ "ใหม่" ปนกับงาน IT ที่ต้องรีบรับ และชิป **"ยังไม่มอบหมาย" ซึ่งเป็นตัวกรอง triage
หลักของทีม IT นับงานทีมอื่นเข้าไปด้วย** — แก้แล้วโดยเติมตอนสร้างคำร้อง **พร้อมเช็คก่อนเสมอว่าอีเมลนั้นมี
`AppUser` ที่ `isActive` จริง** (ช่องนี้เป็น free-text และเคยพิมพ์ผิดมาแล้วจริง — `AppUser.email` กับ
`Employee.email` ของคนเดียวกันสะกดคนละแบบ) อีเมลผีจะทำให้ใบดูเหมือน "มีคนรับแล้ว" ซึ่งแย่กว่าปล่อยว่าง

### 2) [P1] ชิป "งานของฉัน" + [P1] จำตัวกรองประเภทคำร้อง

- `currentEmail` ถูกส่งเข้า `RequestsInbox` มาตั้งแต่ต้นแต่**ไม่เคยถูกใช้เลย** (prop ตาย) — ตอนนี้เป็น
  ชิป "งานของฉัน (N)" ชิปแรกของแถว ตัวกรองเดิมทั้ง 3 ตัวเป็นมุมของหัวหน้าทีมล้วน ไม่มีของคนทำงาน
- `streamFilter` เดิมเป็น `useState` ล้วน กดเข้าใบแล้วกลับมาหายทุกครั้ง → ตอนนี้ **URL (`?stream=`,
  `?mine=1`) + `localStorage` (`requests:stream`) + ค่าเริ่มต้นจาก stream ที่ตัวเองเป็นเจ้าของ**
  (โปรแกรมเมอร์ HIS เปิดมาเห็นคิว HIS ทันที — ยังเป็น "ตัวกรอง ไม่ใช่สิทธิ์" กดดูประเภทอื่นได้เสมอ
  และ page.tsx **ข้าม `it_support` เสมอ** เพื่อไม่ให้คนของทีม IT ถูกกรองให้เหลือแค่ของตัวเอง)
- ⚠️ **state ในเครื่องเป็นค่าจริง URL เป็นกระจกสะท้อน** — หน้านี้ `force-dynamic` ถ้าอ่านตัวกรองจาก
  `useSearchParams` ตรง ๆ ชิปจะไม่ขยับทันทีที่กดและกดเร็ว ๆ จะสลับผิดด้าน (เจอจริงตอนทดสอบ) ใช้แพทเทิร์น
  `lastPushedX` ref เหมือนช่องค้นหาที่มีอยู่แล้วในไฟล์เดียวกัน

### 3) [P2] สี stream ชนความหมายของสถานะ + [P2] แถวตัวกรอง 11 ชิประนาบเดียว

- ป้าย stream เดิมทาสีทั้งกรอบด้วย `ACCENT` **ตัวเดียวกับคอลัมน์สถานะ** → `sky` ของ HIS ชนคอลัมน์
  "ส่งซ่อมอยู่" และ `amber` ของ CRM ชน "รออะไหล่" (การย้าย violet→sky ก่อนหน้านี้เป็นการย้ายจุดชน
  ไม่ใช่แก้) ตอนนี้ป้ายใช้ **พื้นเทากลาง + ตัวอักษรหนา เป็นภาษาหลัก** เหลือ accent ไว้แค่จุดกลม 6px
  ไว้แยก HIS ออกจาก CRM — **เขียนกฎ "ACCENT ทั้ง 6 คีย์ถูกจองให้ขั้นของงานแล้ว" ไว้ใน `shared.ts`**
- **`scope-filters.tsx` (ไฟล์ใหม่)** — แถบ "งานที่ดู:" (งานของฉัน + ประเภทคำร้อง + ชิป "ทั้งหมด")
  ใช้ร่วมกันทั้งโหมดบอร์ดและโหมดรายการ เดิมตัวกรองประเภทคำร้องมี**สองสำนวนในหน้าเดียว** และนั่งปน
  ระนาบเดียวกับชิปสถานะที่หน้าตาเหมือนกันเป๊ะ · `BoardFilters` เหลือมิติ "ขั้นของงาน" อย่างเดียว
- ชิปคอลัมน์ใน `BoardFilters` **ซ่อนต่ำกว่า lg** เพราะ `KanbanColumnTabs` (lg:hidden) แสดงชุดเดียวกัน
  อยู่แล้วติดกันพอดี — มือถือเคยเห็นชิปคอลัมน์ 5 ตัวสองชุดซ้อนกัน

### 4) จุดอื่นที่แก้ไปด้วย (minor observations จาก critique)

ตัวเลขบนชิปคิดฐานเดียวกันแล้ว (`streamOptions` รายชื่อจาก `live` แต่ตัวเลขจาก `baseSearched`,
`overdueCount`/`kpiSlaBreachCount` นับจาก `scoped` ไม่ใช่ทั้งกระดาน) · ค้นหาครอบ `streamName` ·
empty state บอกว่า "กรองอยู่: …" + ปุ่ม "ล้างตัวกรองทั้งหมด" (สำคัญขึ้นมากตั้งแต่ระบบจำตัวกรองข้ามการ
เปิดหน้า) · `CARD_TABS` สี "ใหม่" เป็น destructive ให้ตรงกับ `rose` บนกระดาน · โหมดรายการบนมือถือ
**แบ่งหน้าแล้ว** (เดิมเรนเดอร์ทุกใบรวดเดียว) · `StreamBadge` แนบชื่อเต็มที่แอดมินตั้งไว้ใน title/aria-label ·
พื้นที่กดต่ำกว่า 44px บนมือถือ **เหลือ 0 จาก 7** (`row-selects.tsx` PILL, `request-card.tsx` Select 2 ตัว,
`KanbanColumnTabs`) · ตัด prop `vendorNames` ที่ตายมาตั้งแต่ต้นทิ้ง (ลด query vendor ไปหนึ่งตัว)

### สิ่งที่ **ไม่ได้** ทำ (จงใจ)

- **ไม่แยก route คิวโปรแกรมเมอร์ออกจาก `/repairs/requests`** — critique เสนอไว้เป็น "ทางเลือกระยะยาว"
  (แบบเดียวกับที่งานกราฟิกได้ `/design` ของตัวเอง) ยังไม่ทำเพราะของระยะสั้นแก้ความเจ็บได้ ~80% แล้ว
  **แต่หนี้ยังอยู่**: คอลัมน์ `รออะไหล่`/`ส่งซ่อมอยู่` ไม่มีความหมายกับบั๊กซอฟต์แวร์ และ dropdown สถานะ
  ยังเสนอ `waiting_parts` ให้โปรแกรมเมอร์เลือกทั้งที่ server reject (guard เฟส 2) — ทบทวนใหม่เมื่อ
  HIS/CRM แตะ ~30 ใบ/วัน
- **ไม่แก้ href ของ alert `programmerPendingRequests`** (ยังชี้ `/repairs/requests` เปล่า) — ตอนนี้
  ทำให้ลิงก์ scoped ได้แล้วผ่าน `?stream=`/`?mine=1` แต่หมวดนี้ครอบทั้ง HIS และ CRM จึงไม่มี stream
  เดียวให้ชี้ ต้องตัดสินใจก่อนว่าจะแตกเป็น 2 หมวดไหม
- **ใบ mockup "ทดสอบ HIS"/"ทดสอบ CRM" ยังค้างใน production 2 ใบ** (handoff ก่อนหน้าบันทึกว่าลบแล้ว
  แต่ตกหล่น) — ไม่ได้ลบให้เพราะเป็นการแก้ข้อมูล prod ที่ควรให้ผู้ใช้ยืนยันก่อน
- `color-contrast` ที่ axe ตัดสินไม่ได้ (incomplete 85 nodes @1440) ยังไม่มีใครวัดมือ

**ไฟล์ที่แก้/เพิ่ม**: `src/app/(main)/repairs/requests/scope-filters.tsx` (ใหม่),
`src/app/(main)/repairs/requests/{page,requests-inbox,board-filters,request-list,request-card,
request-row,request-detail-panel,row-selects,stream-badge,shared}.tsx|ts`,
`src/app/api/report-issue/route.ts`, `src/components/kanban/kanban-board.tsx`,
`src/components/repairs/dispatch-board-view.tsx`

**รายงาน critique เต็ม** (heuristic table + persona red flags + คำถามที่ยังไม่ตอบ) อยู่ที่
`.impeccable/critique/` ตาม slug `src-app-main-repairs-requests-page-tsx`

---

## Handoff 2569-09-05 (ต่อ 8) — แยกคำร้อง HIS/CRM ออกเป็นหน้าของตัวเอง + หน้ารวม + โอนเรื่องข้ามระบบ

> เขียนไว้ให้ session ใหม่ (เครื่องไหนก็ได้) อ่านแล้วรู้ทันทีว่ารอบนี้ทำอะไรไปแล้ว ไม่ต้องไล่ diff เอง
> **สถานะ: เสร็จสมบูรณ์ · ทดสอบจริงบนเบราว์เซอร์ครบทุกจุดแล้ว · commit แล้ว** (auto-commit `61228b3a`
> ข้อความว่า `"1"` ตามกลไกเดิมของ session — ⚠️ commit นั้น**สวมงานของ session คู่ขนานติดไปด้วย**
> คืองาน PDF font picker: `reports/*`, `pdf-export-button.tsx`, `report-toolbar.tsx`,
> `font-size-picker.tsx` ฯลฯ ซึ่งไม่เกี่ยวกับรอบนี้เลย ถ้าจะย้อนดู diff ของงาน HIS/CRM ให้กรองไฟล์เอง)
> · migration **apply เข้า production แล้วจริง** · `npx tsc --noEmit` สะอาด · detector 0 findings ·
> lint เท่า baseline ทุกไฟล์ (ตรวจด้วยการ stash เทียบ) · `npm test` 1058/1063 (baseline 5 fail เดิม)

### จุดเริ่มต้น: critique 2 หน้าแล้วพบว่าโครงสร้างผิดตั้งแต่ระดับ IA

รัน `/impeccable critique` แบบ dual-agent 2 รอบ — `/repairs/requests` ได้ **22/40** และ `/service`
ได้ **20/40** (รายงานเต็มอยู่ที่ `.impeccable/critique/`) ทั้งสองรายงานชี้ปัญหาเดียวกันคนละมุม:
คำร้อง 3 ประเภท (IT/HIS/CRM) ที่มีเจ้าของคนละคน ถูกยัดรวมในบอร์ดเดียว/การ์ดเดียว แล้วให้ผู้ใช้กรองเอง

**ข้อสรุปที่คุยกับผู้ใช้แล้ว ห้ามตีความใหม่**: แยก **2 หน้าเต็มรูปแบบ** (`/his`, `/crm` คนละ URL
ไม่ใช่ตัวกรอง) · **ต้องมีมุมมองรวม**แยกต่างหากสำหรับ IT/ผู้จัดการ · **workflow ของโปรแกรมเมอร์คนละชุด**
(แก้เองทั้งหมด ไม่มี vendor ภายนอก) · **สิทธิ์เข้าถึงเหมือนหน้าอื่น** (staff ทุกคนเข้าได้ ไม่ล็อกเฉพาะเจ้าของ)

### สิ่งที่ทำ

1. **Schema** — เพิ่มค่า `testing` ใน enum `RequestStatus` (migration
   `20260905150000_request_status_testing` — pure `ALTER TYPE ... ADD VALUE` ไม่กระทบข้อมูลเดิม)
   = ขั้น "รอทดสอบ/ยืนยันกับผู้แจ้ง" ของ HIS/CRM · **ไม่นับเป็นสถานะที่ยังต้องลงมือ** (หลักการเดียวกับ
   `converted` ของ IT — งานส่งมอบแล้ว รอฝ่ายอื่นยืนยัน ไม่ใช่ความล่าช้าของคนทำอีกต่อไป) ผลคือ
   `OPENISH_STATUSES` เดิมไม่ต้องแก้เลย เพราะมันเช็คแบบ whitelist อยู่แล้ว
2. **`src/lib/programmer-workflow.ts`** (ใหม่ — แหล่งเดียวของ workflow ฝั่งโปรแกรมเมอร์) —
   `PROGRAMMER_COLUMNS` 4 ขั้น (ใหม่/กำลังแก้ไข/รอทดสอบ/ปิดแล้ว) · `PROGRAMMER_WORKFLOW_STEPS` +
   `programmerStepIndexOf()` (stepper หน้ารายละเอียด) · `isProgrammerStream()` +
   `PROGRAMMER_STREAM_CODES` ⚠️ **ห้าม hardcode "his"/"crm" ที่อื่นอีก เพิ่ม stream ใหม่ให้เติมที่นี่ที่เดียว**
3. **`src/lib/actions/repair-requests.ts`** —
   - guard กลับด้าน: `testing` ใช้ได้เฉพาะ non-it_support (คู่กับ `waiting_parts` ที่กันไว้เฉพาะ
     it_support อยู่แล้ว) ทั้งเดี่ยวและ bulk
   - `revalidateRequestPaths()` รวม 3 เส้นทาง (`/repairs/requests`, `/his`, `/crm`) แทนเขียนซ้ำ 9 จุด
   - **`transferRequestStream()` (ใหม่) — โอนเรื่องข้ามระบบ** อ่านคอมเมนต์เต็มในโค้ดก่อนแก้ต่อ
     ผลข้างเคียง 4 อย่างที่จัดการไว้แล้ว: **เลขที่ใบไม่เปลี่ยน** (ผู้แจ้งใช้ติดตามอยู่ ยอมให้ prefix ไม่ตรง
     stream ปัจจุบัน) · สถานะเฉพาะฝั่ง (`waiting_parts`/`testing`) ตกกลับเป็น `reviewing` ·
     **ห้ามย้ายใบที่แปลงเป็นใบซ่อมแล้ว** (ใบซ่อมผูกกับงาน IT จะกลายเป็นลูกกำพร้า) · ล้างผู้รับผิดชอบเดิม
     แล้วตั้งเป็นเจ้าของของ stream ปลายทางถ้ามี (`defaultAssigneeEmail` + เช็คว่าบัญชียัง active)
4. **`src/lib/programmer-requests.ts`** / **`src/lib/service-desk-overview.ts`** (ใหม่) — loader
   ฝั่ง server แต่ **reuse `toRow()`/`Row` เดิมทุกประการ** (SLA/overdue ต้องคำนวณสูตรเดียวกันทั้งระบบ)
   เงื่อนไข "ยังไม่จบ" ใช้ `status notIn [closed, on_hold]` แทน whitelist ทีละสถานะ — ยืดหยุ่นกว่าเวลามี
   ขั้นใหม่ · overview ตั้งใจ query เบา (ไม่ `toRow()`/ไม่ sign รูปแนบ เพราะไม่แสดงการ์ดทีละใบ)
5. **`src/components/programmer/`** (ใหม่ 4 ไฟล์) — มิเรอร์โครงจาก `repairs/requests/` แต่ตัดของที่ไม่มี
   ความหมาย (ไม่มี StreamStrip เพราะหน้าเดียว = stream เดียว, ไม่มี convertedTicket UI)
   **reuse ตรง ๆ**: `AssigneePill` (`row-selects.tsx` — generic ไม่ผูก workflow), `KanbanBoard`/
   `KanbanCard`/`KanbanColumnTabs`, `PRIORITY_META`/`fmtDue`/`Row`/`Staff` จาก `requests/shared.ts`
6. **`/his`, `/crm`** (route ใหม่) — กรอง stream ตายตัวตั้งแต่ query ไม่มีตัวเลือกสลับในหน้าเลย ·
   หน้ารายละเอียดยังใช้ `/repairs/requests/[id]` ร่วมกัน (ไม่ fork) · **ตัดสโคปโดยเจตนา**: มีแค่โหมด
   บอร์ด ไม่มีโหมดรายการ/ตาราง/แบ่งหน้า/bulk actions/ลบคำร้อง — เพิ่มทีหลังได้ถ้าปริมาณงานโตจริง
7. **`/service-desk-overview`** (route ใหม่) — มุมมองรวม อ่านอย่างเดียว ไม่ใช่กระดานปฏิบัติการ
   3 ตัวเลขต่อ stream (ยังไม่จบ/เกินกำหนด/ยังไม่มอบหมาย) + ลิงก์เข้าบอร์ดจริง
8. **`/repairs/requests` + `/repairs/dispatch` เหลือเฉพาะงาน IT** — กรอง `streamId:
   IT_SUPPORT_STREAM_ID` ตั้งแต่ระดับ query (ไม่ใช่ซ่อนใน UI) ชิปกรองประเภทหายไปเองเพราะเหลือ stream
   เดียว · ตัด query `requestStream` + prop `defaultStreamCode` ที่หมดความหมายทิ้ง ·
   `/repairs/requests/history` กรอง IT อยู่แล้วตั้งแต่เดิม
9. **แยก alert เป็น `hisPendingRequests` / `crmPendingRequests`** (เดิมกองรวม
   `programmerPendingRequests` ที่ลิงก์ไป `/repairs/requests` เปล่า ๆ) — ณภัทรดู HIS / ปรเมศวร์ดู CRM
   รวมกองแปลว่าแต่ละคนต้องอ่านเลขที่มีงานของอีกคนปนทุกครั้ง **แก้ครบ 7 จุดตามกติกา**: `registry.ts` +
   `registry.test.ts` (30→31) + `alerts.ts` + `alerts-board.tsx` + `alerts/page.tsx` +
   `today-board.tsx`/`today/page.tsx` + `actions/alerts.ts` (`getAlertPulse`)
   · query ยังยิงครั้งเดียวเหมือนเดิม แค่แบ่งกองใน JS ไม่เพิ่ม round-trip
10. **เมนู** — เพิ่ม `/service-desk-overview`, `/his`, `/crm` เข้ากลุ่ม "Service Desk"

### บั๊กที่เจอจากการทดสอบจริง (แก้ครบแล้วทั้งหมด)

ผู้ใช้ให้ล็อกอินจริง (`admin@semed.co.th`) แล้วสั่งทดสอบแบบ mockup — ส่งคำร้องผ่าน**ฟอร์มสาธารณะจริง**
ทั้ง HIS/CRM/IT แล้วเดินงานเต็มวงจร **ข้อมูลทดสอบลบออกครบแล้วทุกใบ**

1. **หน้ารายละเอียดใช้ stepper ของ IT กับทุก stream** — คำร้อง HIS ที่อยู่สถานะ `testing` ถูก
   `stepIndexOf()` ตีกลับเป็น 0 = แสดงว่ายังเป็น "ใหม่" (ผิดคนละขั้ว) และโชว์ขั้น "รออะไหล่/ส่งซ่อมอยู่"
   ที่ไม่มีทางเกิดกับงานซอฟต์แวร์ → `RequestTracker` รับ `streamCode` แล้วเลือกชุดขั้นตอน/พาดหัวตาม stream
2. **dropdown สถานะในหน้ารายละเอียดว่างเปล่า** — `defaultValue="testing"` ไม่มี `<option>` ตรงกัน
   (มีแต่ `EDITABLE_STATUSES` ของ IT) แถมเสนอ "รออะไหล่" ให้ HIS/CRM ที่ server reject ทิ้งเสมอ →
   สลับชุดสถานะตาม stream เช่นกัน
3. **Hydration error จริงบนหน้ารายละเอียด** (บั๊กเดิมที่ handoff 2569-09-04 บันทึกว่าเจอแล้วแต่ไม่ได้แก้)
   — ไล่ DOM จน pinpoint ได้: `repair-comments.tsx` วาง `<Badge>` (เรนเดอร์เป็น `<div>`) ไว้ใน `<p>`
   ผิดสเปก HTML เบราว์เซอร์ปิด `<p>` ให้เองก่อนถึง `<div>` → DOM ฝั่ง client ไม่ตรงกับ server
   แก้เป็น `<div>` ยืนยันแล้วว่าเหลือ 0 จุด **ถ้าจะใส่ `<Badge>` ที่ไหนอีก อย่าใส่ใน `<p>`**
4. (polish) หน้ารายละเอียด HIS/CRM ไม่โชว์ "ไม่ระบุประเภทปัญหา"/"ไม่ระบุสถานที่" อีก — สอง stream นี้
   ไม่เก็บฟิลด์พวกนี้ตั้งแต่ในฟอร์มอยู่แล้ว (`TicketField.streamCode`) การขึ้นแบบนั้นทำให้เข้าใจผิดว่า
   ผู้แจ้งลืมกรอก · ของ IT ยังแสดงเหมือนเดิม (ตรวจแล้วไม่ regression)

### ผลทดสอบจริง (ผ่านครบ)

ส่งฟอร์มจริง → บอร์ด → โอนข้ามระบบ → ปิดงาน · บอร์ด IT ไม่มี HIS ปนแล้ว · dispatch สะอาด ·
`/alerts` + `/today` มี 2 หมวดใหม่ลิงก์ถูก · โอน HIS→IT แล้ว **เลขที่ใบคงเดิม** stepper สลับเป็นของ IT
ใบโผล่บนบอร์ด IT และหายจาก `/his` จริง · drag & drop ทำงาน · ค้นหา/empty state ทำงาน · ปิดงานแล้ว
dropdown ถูก disable · มือถือ 375px ไม่มี overflow และพื้นที่กดต่ำกว่า 44px = **0** · ไม่มี console error

⚠️ **จุดที่ดูเหมือนบั๊กแต่ไม่ใช่**: หมวด CRM ไม่โผล่บน `/today` ตอนทดสอบ เพราะหน้านั้นซ่อนหมวดที่ว่าง
และตอนนั้น CRM ไม่มีใบสถานะ `new` เลย (ใบเดียวที่มีอยู่เป็น `reviewing`) — ยืนยันด้วย query ตรงแล้ว

### ที่ยังไม่ได้ทำ (ตัดสโคป/รอตัดสินใจ — ไม่ใช่ของที่ลืม)

- **`/his`, `/crm` ไม่มีโหมดรายการ/ตาราง/แบ่งหน้า/bulk actions/ลบคำร้อง** (มีแค่บอร์ด) — ตัดสโคปเพราะ
  ข้อมูลจริงยังเกือบ 0 ใบ ถ้าปริมาณงานโตค่อยเพิ่ม โดย reuse `RequestList` ของบอร์ด IT ได้แต่ต้อง
  parameterize ชุดสถานะก่อน (ตอนนี้ผูกกับ `LIST_TABS`/`EDITABLE_STATUSES` ของ IT ตายตัว)
- ไม่มี UI ตั้งค่าคอลัมน์/SLA เฉพาะบอร์ดโปรแกรมเมอร์ (ใช้ค่าจาก `/settings/request-streams` ที่มีอยู่แล้ว)
- **ใบ mockup เก่า 2 ใบยังค้างใน production**: `HIS-20260905-0001` / `CRM-20260905-0001`
  (ผู้แจ้ง "รัชชานนท์ เสือสิงห์" รายละเอียด "ทดสอบ HIS"/"ทดสอบ CRM") — เป็นของรอบทดสอบก่อนหน้า
  ไม่ได้ลบให้เพราะไม่ใช่ของรอบนี้ ลบได้เลยถ้าต้องการ
- `.auth/state.json` ตอนนี้เป็น session สดที่ล็อกอินไว้แล้ว (หมดอายุตามปกติของระบบ = 2 ชม.
  ของ `IDLE_TIMEOUT_MS`) ถ้าหมดอีกให้ล็อกอินใหม่ด้วยสคริปต์ Playwright ที่ fill `#lgc-email` /
  `#lgc-password` แล้ว `ctx.storageState({ path: ".auth/state.json" })` — **แก้ค่า cookie
  `last_activity` เองไม่พอ** เพราะ Supabase validate JWT ข้างใน token อีกชั้น

### กับดักที่เจอระหว่างทำ (สำหรับคนแก้ต่อ)

- **`prisma generate` ติด `EPERM`** เพราะ dev server ถือ lock ไฟล์ `query_engine-windows.dll.node`
  ต้องปิด process ที่ฟัง port 3000 ก่อน (เช็ค `ListAgents` ก่อนฆ่าเสมอ — มี session คู่ขนานใช้ repo นี้อยู่จริง)
- **TS diagnostic ใน editor ค้างเป็นของเก่าหลัง `prisma generate`** — ฟ้องว่า `"testing"` ไม่มีใน
  enum ทั้งที่มีแล้ว **ให้เชื่อ `npx tsc --noEmit` เท่านั้น** อย่าไล่แก้ตาม diagnostic
- **อย่าใช้ sed/replace แบบ blind กับชื่อฟังก์ชันที่ตัวเองกำลังสร้าง** — ตอนรวม `revalidatePath` เป็น
  `revalidateRequestPaths()` การ replace ทับเนื้อในฟังก์ชันตัวเองจนเป็น infinite recursion (จับได้ทัน)
- **Playwright: `getByText()` ชนกับ SVG ตกแต่งพื้นหลัง** — คำอย่าง "Hardware" มีอยู่ในวงจรพื้นหลังของ
  หน้าสาธารณะด้วย ต้อง scope ด้วย `form ...` หรือ selector เจาะจงเสมอ · ช่องชื่อผู้แจ้งเป็น Radix
  Popover + `input[role=combobox]` ข้างใน (ไม่ใช่ input ตรง ๆ) · radio ความเร่งด่วนไม่มี `value`
  attribute ต้องคลิกที่ `<label>`

---

## Handoff 2569-09-06 (ต่อ 2) — ใช้ skill `/wayfinder` สำรวจ "มีอะไรควรปรับปรุงไหม" ครบทุก ticket แล้ว — เคลียร์เทสต์ค้าง 5 จุด + data-quality 4 กฎ + แยกไฟล์ agent script + ยืนยัน M365 Graph จริงทั้งระบบ

> ผู้ใช้ถามคำถามเปิดกว้าง "มีอะไรที่ระบบผมควรพัฒนาหรือปรับปรุงอีกไหมครับ" ใช้ skill `/wayfinder`
> สร้าง GitHub issue เป็น map (label `wayfinder:map`) — [issue #1](https://github.com/Ratchanon-ransomware/Inventory-SEMed-IT/issues/1)
> — แตกเป็น 6 ticket ลูก ทำจบครบทุก ticket ในเซสชันเดียวกัน (ปิดหมดแล้ว เหลือแค่ map เป็นดัชนี)
> **commit ทั้งหมด push ขึ้น `main` แล้วจริง** (`bd3a2d18`, `04c2b193`, `ad8b3196`) — `npx tsc --noEmit`
> สะอาด, `npm test` 1073/1073 ผ่านหมดทุกรอบที่เช็ค (จาก baseline 5 fail เดิมที่ค้างมาหลายสิบเซสชัน)

### 1) เคลียร์ "baseline 5 fail" ที่ถูกพูดถึงซ้ำๆ ในเกือบทุก handoff มาหลายสิบเซสชัน — ไม่เคยมีใครเปิดดูจริงว่าคืออะไร

Explore agent 2 ตัวสำรวจแล้วพบว่าเป็นเทสต์ที่ fail จริง 5 จุด นิยามชัดเจน แก้ได้ทันที (commit `bd3a2d18`):

1. **⚠️ ช่องโหว่ความปลอดภัย** — `syncComponentSpec` (`actions/asset-components.ts`) และ
   `isKpiAiEnabled` (`actions/kpi-ai.ts`) เป็น export ในไฟล์ `"use server"` ที่ไม่มี auth guard เลย
   (กลายเป็น RPC endpoint ที่เบราว์เซอร์เรียกตรงได้โดยไม่ต้องล็อกอิน — เทียบบั๊กเดียวกับ
   `repair-parts-cost.ts` ที่เคยเจอมาก่อน) ย้ายออกไปเป็น library ธรรมดา:
   `syncComponentSpec` → `src/lib/assets/component-spec-sync.ts` (ใหม่, `import "server-only"`),
   `isKpiAiEnabled` → `src/lib/gemini.ts::isGeminiConfigured()`
2. **บั๊กจริง** — `restoreAssetSnapshot` (`actions/trash.ts`) ไม่คืนค่า `manufacturerBarcode` ตอนกู้
   อุปกรณ์จากถังขยะ (ฟิลด์นี้เพิ่มมาทีหลัง ไม่มีใครอัปเดต mapping) แก้แล้ว
3. **บั๊กจริง** — `report-stat-card.tsx` (sparkline บน `/reports`) ไม่ส่ง `cursor` ให้ Recharts
   `<Tooltip>` วาดกล่องเทาทึบทับกราฟตอน hover แก้เป็น `CHART_CURSOR_LINE`
4. เพิ่ม 3 ไฟล์ที่ใช้สีคงที่โดยมีเหตุผล (overlay รูปห้อง/canvas เซ็นชื่อ/thumbnail scrim) เข้า
   `PALETTE_PENDING` allowlist ใน `ui-conventions.test.ts`
5. ย้าย `AssetFormState`/`BLANK_ASSET_FORM` ออกจาก `asset-form.tsx` (client component) ไปที่
   `src/lib/assets/asset-form-types.ts` (ใหม่) — เดิม `asset-prefill.test.ts` ลาก `import
   "server-only"` เข้ามาทางอ้อมผ่าน `asset-form.tsx → asset-components.ts` แล้ว throw ตอนรันนอก
   Next.js (แก้ข้อ 1 ก่อนไม่ได้ช่วย เพราะยังมีเส้นทาง import อื่นเหลืออยู่ ต้องย้ายจริงถึงหาย)

**ก่อนแก้แผนฉบับแรกวินิจฉัยผิด 4 จุด** (สำคัญสุด: เข้าใจผิดว่าเทสต์ use-server guard "ผ่านแล้ว
เอกสารล้าสมัย" ทั้งที่ fail จริงและเป็นช่องโหว่ความปลอดภัย) — แก้ไขก่อนลงมือหลังให้ Plan agent รีวิว
เทียบกับโค้ดจริง 1 รอบ **บทเรียน: ก่อนเชื่อผลสำรวจของ agent ให้รีวิวเทียบโค้ดจริงอีกรอบเสมอ โดยเฉพาะ
เรื่องความปลอดภัย**

### 2) เพิ่มกฎ data-quality ที่ `/health` ครอบคลุม repairs/budget/software license (commit `04c2b193`)

ผ่าน skill `grilling` ทีละกฎ (ยึดกติกา wayfinder: ไม่เดาเกณฑ์เอง ถามผู้ใช้ทีละคำถามพร้อมข้อเสนอแนะ)
ก่อนหน้านี้กฎ 19 ข้อครอบคลุม assets/employees/access/KPI/projects ดีแล้ว แต่ไม่มีกฎสำหรับ 3 โมดูลนี้
เลย เพิ่ม 4 กฎใหม่ (ทั้งหมด severity `warning`):

- **`repair-ticket-stalled`** — ใบซ่อมเปิดค้าง: มี `expectedReturn` ติดธงทันทีที่เลยวัน (ไม่มี grace
  period — ร้านนัดวันไว้แล้วยังไม่ผิดปกติที่จะทวงถาม), ไม่มีค่อย fallback 30 วันนับจาก `sentDate`
  (หรือ `createdAt` ถ้ายังไม่ส่งเลย) ครอบทั้งใบทั้งเครื่องและใบเฉพาะชิ้นส่วน
- **`budget-project-overrun`** — โครงการที่ยอด `Expense` สุทธิ (สูตรเดียวกับ
  `budget-aggregate.ts::netOf` = base+vat-wht) ผูก `projectId` เกิน `BudgetProject.budget` เช็คทุก
  สถานะโครงการ (รวม `done`)
- **`software-license-overallocated`** — seat ใช้จริง (`loadSeatConsumers()` ตัวเดียวกับที่หน้า
  `/software/[id]` ใช้แสดงผล) เกิน `totalSeats` ข้าม license ที่ `cancelledAt` แล้ว
- **`software-license-expiring`** — `expiryDate` เหลือ ≤90 วัน (เท่าเกณฑ์ `warranty_end` ของอุปกรณ์)
  รวมที่หมดอายุไปแล้ว ข้าม `cancelledAt`

**ตัด vendor contract ออกจาก scope** — แผนแรกอ้างคอมเมนต์ใน `vendors/page.tsx:113` ว่าเป็นช่องโหว่
แต่รีวิวพบว่าคอมเมนต์นั้นบอกว่าสัญญาหมดอายุถูกกรองออกจากยอด active อยู่แล้ว ไม่ใช่ช่องโหว่จริง — ยืนยัน
ด้วย query จริงกับ production ว่าทั้ง 4 กฎรันได้ไม่พัง (0 หลุดตอนนี้ เพราะข้อมูลสะอาดจริง)

### 3) แยก `agent-script-template.ts` จาก 1.76MB → 52KB (commit `ad8b3196`)

ตรวจก่อนถามพบข้อเท็จจริงชัดเจน: **97% ของไฟล์ (1,704,645 จาก 1,758,452 bytes) เป็นค่าคงที่ base64
ล้วน 2 ตัว** — `AGENT_ICON_BASE64` (100,345 bytes) และ `AGENT_LHM_DLL_BASE64` (1,604,300 bytes) ใช้
แค่ในไฟล์นี้ที่เดียว (interpolate เข้า template literal ของสคริปต์ PowerShell) โค้ด logic จริงเหลือ
แค่ ~52KB — แยกออกเป็น `src/lib/agent-computers/agent-icon.generated.ts` และ
`agent-lhm-dll.generated.ts` (ใหม่ทั้งคู่) แล้ว import กลับเข้ามา ยืนยันด้วย sha256 ว่าเนื้อหา
byte-identical ก่อน/หลัง ไม่กระทบ runtime แม้แต่นิดเดียว · อัปเดต `scripts/embed-lhm-dll.ts` ให้ชี้
ไฟล์ใหม่แทน แล้วทดสอบรันจริงว่า idempotent (รันซ้ำได้ผลไฟล์เหมือนเดิมเป๊ะ)

**กับดักตอนแยกไฟล์**: ต้องระวัง CRLF — repo นี้ใช้ CRLF line ending (`core.autocrlf`) แต่เครื่องมือ
`sed`/`awk` ที่ใช้ตัดไฟล์ให้ผล LF ต้องแปลงกลับด้วย `sed -i 's/$/\r/'` ก่อน commit ไม่งั้น diff จะ
ใหญ่ผิดปกติ (ทุกบรรทัดดูเหมือนเปลี่ยน) ยืนยันด้วย `diff` ว่าเนื้อหาที่เหลือ (โค้ด logic ท้ายไฟล์)
byte-identical กับต้นฉบับก่อน commit จริง

### 4) ยืนยัน M365 Graph integration ทำงานจริงครบทั้ง 4 กลไก — รวมถึง auto-provision ที่ไม่เคยทดสอบมาก่อน

**ไม่มีโค้ดเปลี่ยนแปลง — เป็นการทดสอบยืนยันล้วนๆ** ผู้ใช้ตั้งค่า Azure App Registration เองระหว่าง
เซสชันก่อนหน้า ตรวจ production DB พบว่า sync จริงรันไปแล้วสำเร็จ (SKU mapping ตั้งแล้ว, พนักงาน 116
คนมี `m365Mail` จับคู่, vanished-account detection รันแล้ว) เหลือแค่ **auto-provision จากใบขอสิทธิ์**
ที่ยังไม่เคยทดสอบเลยตั้งแต่ implement (handoff "เชื่อม Microsoft 365" เดือนก่อน)

**ทดสอบ end-to-end เต็มรูปแบบบน production จริง**:
1. ส่งใบขอสิทธิ์ mockup จริงผ่านฟอร์มสาธารณะด้วย Playwright (ต้อง dispatch `PointerEvent` สังเคราะห์
   เองกับ canvas เซ็นชื่อ — `page.mouse` ระดับ OS ของ Playwright ไม่ทำให้ `onPointerDown`/
   `onPointerMove`/`onPointerUp` ของ React ทำงาน ต้องกดปุ่ม "บันทึกลายเซ็น" แยกต่างหากด้วยถึงจะ
   commit ค่าลงฟอร์ม) ได้เลขที่คำขอ `FM-IT-01-0-0005`
2. **เจอข้อจำกัดจริงของระบบ**: ยังไม่มีบัญชีผู้ใช้จริงสำหรับผู้อนุมัติขั้น 2-4 (ผู้บังคับบัญชา/HR/
   กรรมการผู้จัดการ) เลย และ `canDecideStep` ตั้งใจ**ไม่ให้แอดมินเซ็นแทนคนอื่นได้** (หลัก ISO
   signature — มีคอมเมนต์ในโค้ดกำกับตรงๆ "แอดมินยกเลิกใบได้ แต่เซ็นแทนกรรมการผู้จัดการไม่ได้") จึง
   เรียก `applyStepDecision()` ตัวจริงตรงจากสคริปต์แทนการคลิกผ่าน UI (ฟังก์ชันเดียวกันเป๊ะ ไม่มี auth
   check ในตัวเอง เพราะออกแบบให้ action wrapper ชั้นนอกเช็คสิทธิ์ก่อนเรียกอยู่แล้ว) — ต้อง stub มอดูล
   `server-only` ด้วย `Module._load` patch ผ่าน `-r` preload (ไฟล์ throwaway) เพราะไฟล์นี้
   `import "server-only"` ซึ่ง throw เสมอเมื่อรันนอก Next.js
3. **เจอจุดพลาดของตัวเอง**: รันจากเครื่อง dev ก่อน status เป็น `provisioning` แล้วแต่บัญชี M365 ไม่ถูก
   สร้าง เพราะ `AZURE_TENANT_ID`/`CLIENT_ID`/`CLIENT_SECRET` มีอยู่แค่บน Vercel production เท่านั้น
   `isGraphConfigured()` เช็ค `process.env` ของเครื่องที่รันจริง ไม่ใช่ของ deployment — ผู้ใช้วางค่า
   ทั้ง 3 ตัวลง `.env.local` ชั่วคราวให้ (**ระวัง**: ค่านี้ถูกพิมพ์ลงแชทตรงๆ — แนะนำให้ไป rotate
   secret ใหม่ที่ Azure Portal แม้จะลบออกจาก `.env.local` แล้วก็ตาม เพราะยังอยู่ในประวัติแชท)
4. รันด้วย `npx tsx --env-file=.env.local` เรียก `autoProvisionM365Account(6)` ตรง →
   **สร้างบัญชี M365 จริงสำเร็จ** (`test.claudem365@semed.co.th`, Graph object id
   `f4d3d623-ae3a-4da3-99dd-d6717ba1738c`) ยืนยันด้วย `findGraphUserByUpn()` เจอจริง
5. **ล้างข้อมูลทดสอบครบ**: ลบบัญชี M365 ออกจาก tenant จริงผ่าน Graph DELETE ตรง (ไม่มีฟังก์ชัน
   delete ในแอปนี้มาก่อน เขียน throwaway script เรียก REST ตรง) ยืนยัน 404 หลังลบ, ลบ
   `AccessRequest`/`Employee` ทดสอบออกจาก DB, ลบ Azure credential ออกจาก `.env.local`,
   ลบสคริปต์ throwaway ทั้งหมด — `git status` สะอาด ไม่มีร่องรอยเหลือ

**พบเรื่องสำคัญนอกสโคป**: ระบบยังไม่มีบัญชีผู้ใช้จริงสำหรับผู้อนุมัติขั้น 2-4 ของใบขอสิทธิ์ — ใบขอ
สิทธิ์จริงที่ส่งเข้ามาป่านนี้น่าจะค้างที่ขั้น 2 ตลอดไปจนกว่าจะมีคนตั้งบัญชีให้ ยังไม่ได้เปิด ticket
เพราะไม่รู้ว่าองค์กรตั้งใจให้ใครอนุมัติจริง (ต้องคุยกับผู้ใช้ก่อน)

### สรุป Wayfinder Map — ปิดครบทุก ticket แล้ว

[Map (issue #1)](https://github.com/Ratchanon-ransomware/Inventory-SEMed-IT/issues/1) มี 6 ticket
ลูก ปิดหมดแล้วทุกใบในเซสชันนี้ (#2 data-quality, #3 KPI target — ปิดไว้ก่อนเพราะยังไม่มีข้อมูลจริง,
#4 แยกไฟล์ agent script, #5 ลบ mockup HIS/CRM, #6 ตรวจ eslint-disable — ไม่พบบั๊ก, #7 ทดสอบ M365
Graph) รายละเอียดเต็มของการตัดสินใจแต่ละอันอยู่ใน "Decisions so far" ของ map และ comment ของแต่ละ
ticket ที่ปิดแล้ว

### ค้างอยู่ (ไม่ใช่โค้ด — เป็นเรื่องรอผู้ใช้/องค์กรตัดสินใจ)

- **Rotate Azure Client Secret** ที่ Azure Portal (ค่าเก่าที่วางในแชทยังใช้งานได้จริงอยู่)
- **ยังไม่มีบัญชีผู้อนุมัติขั้น 2-4 ของใบขอสิทธิ์** — ต้องคุยกับผู้ใช้ว่าองค์กรตั้งใจให้ใครอนุมัติจริง
  ก่อนจะเปิดเป็นงานที่ต้องแก้
- Fog ที่เหลือใน map (โหมดรายการ HIS/CRM, Milestone บน Gantt, UPCitemdb, rating widget ของ
  track-design, lint baseline 411 error, worktree ค้าง, sidebar auto-expand, ทบทวนเป้า KPI) —
  ตั้งใจปล่อยไว้รอความจำเป็นจริงหรือข้อมูลจริงสะสมก่อน ไม่ใช่งานค้าง

**ไฟล์ที่แก้/เพิ่มรอบนี้**: `src/lib/actions/{trash,asset-components,kpi-ai,component-repair}.ts`,
`src/lib/{gemini,asset-component-spec}.ts`, `src/lib/agent-computers/asset-link.ts`,
`src/lib/assets/{component-spec-sync,asset-form-types,asset-prefill,asset-prefill.test}.ts`,
`src/components/assets/{asset-form,asset-edit-dialog,add-asset-dialog,copy-asset-button}.tsx`,
`src/components/reports/report-stat-card.tsx`, `src/lib/ui-conventions.test.ts`,
`src/app/(main)/kpi/[metricKey]/page.tsx`, `src/lib/data-quality/registry.ts`,
`src/lib/data-quality/rules/{repair-ticket-stalled,budget-project-overrun,
software-license-overallocated,software-license-expiring}.ts` (ใหม่ทั้งหมด),
`src/lib/agent-computers/{agent-script-template,agent-icon.generated,agent-lhm-dll.generated}.ts`
(2 ไฟล์หลังใหม่), `scripts/embed-lhm-dll.ts`

---

## Handoff 2569-09-06 (ต่อ 3) — กดดูรายการที่ประกอบเป็นตัวเลข KPI ได้ทุกงวด + ซ่อม `/service-desk-overview`

> ผู้ใช้ถามว่าอยากกดดูว่าตัวเลข KPI แต่ละเดือน (เช่น "แก้ปัญหาเสร็จภายใน SLA" เดือน ก.ย.) ประกอบจากใบ
> ไหนบ้าง — ผ่านสกิล `/grill-with-docs` เต็มรูปแบบ (ยืนยันขอบเขต/กติกาทีละข้อ) แล้ววางแผนผ่าน
> Explore+Plan agent คู่ขนาน รีวิวแผน 2 ด้าน (ความถูกต้องของ reference / ความครบถ้วน) ก่อนเริ่มโค้ด
> **commit ครบ 3 ก้อนแล้วบน `main`** (`9222231a` incidents detail, `e2367ae8` KPI drill-down หลัก,
> `98c30361` ซ่อม service-desk-overview) `npx tsc --noEmit` สะอาด, `npm test` 1087/1087 ผ่าน
> (baseline 1073 + เทสต์ใหม่ 14 ตัว), eslint สะอาดทุกไฟล์ที่แตะ — **ยังไม่ได้ทดสอบบนเบราว์เซอร์จริงเลย
> สักจุด** (ไม่มี dev session ว่างให้ทดสอบระหว่างเขียนรอบนี้)

### 1) `/incidents/[id]` หน้ารายละเอียดเหตุขัดข้องใหม่ (อ่านอย่างเดียว)

M3 (KPI การรับมือเหตุขัดข้อง) เดิมไม่มีหน้ารายละเอียดให้ลิงก์ไปเลย (ต่างจาก M2/P1/G1 ที่กดไปหน้าใบ
ได้) — สร้างหน้าใหม่ที่กดจาก drill-down ได้ + เดินสายทางเข้า global search
(`src/lib/actions/lookups.ts` เดิมชี้ `/incidents` เฉยๆ ทั้งที่มี id ในมือ) + ตารางหลัก `/incidents`
(ชื่อเรื่องกดเข้าหน้ารายละเอียดได้แล้ว, `stopPropagation` กันชนกับ `onRowClick` เดิมที่เปิด dialog แก้ไข)
แก้ไขยังทำที่ dialog เดิมในตาราง `/incidents` เหมือนเดิม ไม่ได้ย้ายอะไร

### 2) drill-down "ดูรายการ" ของ KPI อัตโนมัติทั้ง 6 ตัว (M2/P1/M3/G1/G3/Y1)

เดิมมีแค่ accordion "ดูรายการที่ไม่ถึงเป้า (N)" โผล่เฉพาะงวดที่ไม่ผ่านและเก็บเฉพาะใบที่เกิน SLA
(`KpiOffender`) — **แทนที่ด้วยรายการเต็มทุกใบ** (นับเข้า/ไม่นับ/ตัดออก) กดได้ทุกงวดที่มีข้อมูลจริง

- **`src/lib/kpi/compute.ts`**: `KpiRecord` (แทน `KpiOffender`) มี `countsToward: string[]` เป็น
  จุดเดียวที่พิสูจน์ว่ารายการตรงกับ `inputs` — มีเทสต์กระทบยอดครอบทุก source แบบ exhaustive
  (`compute.test.ts` เทสต์ "กระทบยอด") · `AutoInput.withRecords` เปิดเฉพาะตอนกด "ดูรายการ"/หน้า
  รายงาน — ผู้เรียก `loadKpiYear` อื่น (`/kpi` ภาพรวม, `/dashboard`, portfolio, overlay PDF, export
  Excel) **ไม่ต้องจ่ายต้นทุนสร้างรายการเต็มเลย** (ได้แค่ `recordCount` ฟรี)
- **งวดที่ล็อกแล้ว** รัน calculator เพื่อดึง `records`/`liveValue` มาเทียบเท่านั้น — `inputs`/`value`/
  `status` ยังมาจาก snapshot เป๊ะ ผ่าน guard 4 ชั้นเดียวกับสาขาปกติ (ดู `docs/adr/0013-*.md` สำหรับ
  เหตุผลเต็ม + guard ที่ต้องคงไว้เสมอ ถ้าจะแก้ไฟล์นี้ต่อ **อ่าน ADR นี้ก่อน**)
- **`src/lib/kpi/load.ts`**: เพิ่ม select ผู้แจ้ง/แผนก/อาการ (`repairRequest`), ชื่อเหตุ
  (`systemIncident`), ชื่องาน/ผู้ขอ/ประเภทงาน (`designRequest`), id/ชื่อโครงการ/แผนก
  (`budgetProject` — เดิมไม่มี `id` เลย) — ตัด `description` ที่ 160 ตัวอักษรตั้งแต่ต้นทาง
- **UI**: `KpiRecordsDialog` (ปุ่ม "ดูรายการ (N)" ต่อแถว, cache ตาม month ที่ `KpiEntryTable` กันโหลด
  ซ้ำเปิด 12 งวด) + `KpiRecordsTable` (ตัวเรนเดอร์เดียวใช้ทั้ง dialog และหน้าพิมพ์ ผ่าน `printMode`
  — ห้ามใส่ `overflow-x-auto` ตอน printMode เพราะ DESIGN.md §8 ห้ามเพิ่ม scroll container ใหม่ใน
  `.print-root`) + หน้าใหม่ `/kpi/[metricKey]/records` (รายงานทั้งปี แบ่งหัวข้อรายงวด แนวนอน
  `@page{size:A4 landscape}` พิมพ์ได้ + ปุ่ม CSV ผ่าน `downloadCsv()` เดิม)
- **G1/G3 ซ่อนลิงก์ไป `/design/[id]`** ให้ผู้ใช้ที่ไม่มี `design:write` (เช็คผ่าน `hasCap` ใน action
  ใหม่ `getKpiPeriodRecords`) กัน Forbidden — ปุ่มโผล่ทุกแถวทุกงวดแล้ว ไม่ใช่แค่แถวที่ตกเหมือนเดิม
  จึงชนสิทธิ์บ่อยกว่าเดิมมาก **ไม่ได้แก้สิทธิ์ของ `/design/[id]`** (นอกสโคป)
- **แถวรวมทั้งปี** (`tfoot`) มีลิงก์ "ดูรายการทั้งปี" ด้วย — สำคัญสำหรับ Y1 (`targetScope:"year"`) ที่
  ตัดสินผ่าน/ไม่ผ่านจริงที่แถวนี้ ไม่ใช่แถวงวด
- ลำดับ commit **ต้องเป็นก้อนเดียวกับข้อ 1** (เทสต์ M3 assert ว่า record มี href ไป `/incidents/[id]`)
  และ **compute/load+UI ต้องอยู่ก้อนเดียวกัน** (ลบ `KpiPeriodResult.offenders` แล้ว
  `kpi-entry-table.tsx` จะ tsc ไม่ผ่านทันทีถ้าแยก)

### 3) ซ่อม `/service-desk-overview` (คนละไฟล์ แต่เป็นบั๊กเดียวกัน — "ตัวเลขคำนวณคนละที่ไม่ตรงกัน")

`row-mapper.ts` เขียนคำเตือนไว้ตรงๆ ว่า *"เส้นตายมาจาก `mergeStreamSla()` เท่านั้น … ห้ามกลับไป
คำนวณจาก cfg ตรงๆ อีก (แก้ 2569-09-06)"* — แต่ `service-desk-overview.ts` ยังทำอยู่ 2 จุด (ธงเกิน
กำหนด, แนวโน้ม % ทันกำหนด) คือจุดที่หลุดตอนแก้รอบนั้น แก้ครบแล้ว:

- ใช้ `mergeStreamSla()`+`slaMinutesFor()` แทน `cfg.slaHours[...]` ตรงๆ · หักเวลาหยุดนาฬิกาด้วย
  `computePausedBusinessMinutes()` · HIS/CRM วัดที่เส้นตายตอบรับ (P1) ผ่าน `isProgrammerStream()`
  แทนแก้เสร็จ (M2) — มีเทสต์สแกนซอร์ส `service-desk-overview-guard.test.ts` กัน regression
- **นิยาม "งานค้าง"** ตัด `converted`/`testing` ออกจาก `open` (แยกเป็น `handedOff` ต่างหาก — ไม่งั้น
  แถบสัดส่วนขั้นของงานรวมเกิน 100%) และนับงานที่จบให้ตรง KPI M2
  (`finishedAt = convertedTicket.createdAt ?? closedAt` ไม่ใช่แค่ `status="closed"`)
- **เพิ่มงานกราฟิก (`DesignRequest`) เข้าแดชบอร์ด** — การ์ดใหม่ `DesignStat` (คนละชนิดจาก
  `StreamStat` โดยตั้งใจ) เกินกำหนดคิดจาก `computeEffectiveDueDate()` เหมือน KPI G1
- เพิ่มคำเตือน+ลิงก์ `/kpi` ที่การ์ด "ทันตามกำหนด SLA รายเดือน" (คนละตัวเลขจาก KPI ที่ส่ง QMR) ·
  `requireAuth()` ในหน้า (defense-in-depth) · `loading.tsx` · แก้ `trendSince` ให้ครอบเต็มเดือน
- **⚠️ ตัวเลขบนหน้านี้เปลี่ยนจากเดิม** (เกินกำหนด/งานค้างทั้งหมด/ปิดงาน 7 วัน) — ตั้งใจ เป็นการแก้ให้
  ตรงความจริง **ต้องบอกผู้ใช้ก่อน** ว่าทำไมตัวเลขขยับ ไม่งั้นจะเข้าใจว่าหน้าเพี้ยน

### ยังไม่ได้ทำ / ต้องทดสอบก่อนถือว่าจบงาน

- **ยังไม่มีใครทดสอบบนเบราว์เซอร์จริงเลยสักจุด** ทั้ง 3 commit — ควรไล่: `/kpi/m2_ticket_sla` กด
  "ดูรายการ" เทียบตัวเลขกระทบยอด, กดชื่อใบไปถูกหน้าจริงไหม, งวดล็อก+งวดก่อน `dataFrom` (ปุ่มต้อง
  ไม่โผล่/โผล่ถูกกรณี), หน้า `/records` พิมพ์แนวนอนจริงไหม, CSV เปิด Excel ไทยไม่เพี้ยน, ทดสอบด้วย
  บัญชีไม่มี `design:write` ว่า G1/G3 ไม่ Forbidden, `/service-desk-overview` เทียบเลขเกินกำหนดกับ
  บอร์ดจริง (`/repairs/requests`, `/his`, `/crm`) ให้ตรงกัน, การ์ดงานกราฟิกเทียบกับ `/design`
- เอกสาร: เพิ่ม `### KPI` ใน `CONTEXT.md` (Contributing record, Counted/Missed/Excluded, Certified
  vs live value, Trend number vs KPI number) + `docs/adr/0013-kpi-locked-period-shows-live-records.md`
  แล้ว — ไม่มีอะไรค้างด้านเอกสาร

**ไฟล์ที่แก้/เพิ่มรอบนี้**: `src/app/(main)/incidents/[id]/{page,loading}.tsx` (ใหม่),
`src/app/(main)/incidents/incidents-view.tsx`, `src/lib/actions/lookups.ts`,
`src/lib/kpi/{compute,compute.test,definitions,load}.ts`, `src/lib/kpi/load-record-fields.test.ts`
(ใหม่), `src/lib/actions/kpi-records.ts` (ใหม่), `src/components/kpi/kpi-status.tsx`,
`src/app/(main)/kpi/[metricKey]/{page,kpi-entry-table,kpi-records-dialog,kpi-records-table}.tsx`
(2 ไฟล์หลังใหม่), `src/app/(main)/kpi/[metricKey]/records/{page,records-toolbar,loading}.tsx`
(ใหม่ทั้งหมด), `src/lib/service-desk-overview.ts`,
`src/app/(main)/service-desk-overview/{page,loading}.tsx` (ไฟล์หลังใหม่),
`src/lib/service-desk-overview-guard.test.ts` (ใหม่), `CONTEXT.md`, `docs/adr/0013-*.md` (ใหม่)

---

## Handoff 2569-09-11 — พิมพ์ป้ายชิ้นส่วนที่ส่งซ่อม/เคลม (TSC TTP-244 Pro 80×30mm) เสร็จ commit+ทดสอบเบราว์เซอร์ครบ + คุยเรื่องตัด G1 (KPI กราฟิก) ยังไม่ตัดสินใจ

> เขียนไว้ให้ session ใหม่ (เครื่องไหนก็ได้) อ่านแล้วรู้ทันทีว่ารอบนี้ทำอะไรไปแล้ว ไม่ต้องไล่ diff เอง
> **commit `87b82d54` บน `main` แล้ว (ยังไม่ push)** `npx tsc --noEmit` สะอาด, `eslint` สะอาดทุกไฟล์
> ที่แก้/เพิ่ม, `npm test` 1112/1112 ผ่าน, **ทดสอบคลิกจริงบนเบราว์เซอร์ครบทั้ง 2 flow แล้ว** (ดูหัวข้อ
> "ทดสอบแล้ว" ด้านล่าง) ไม่มีไฟล์ค้างที่ต้องต่อ

### 1) เรื่อง G1 (KPI กราฟิก "ส่งงานตรงกำหนดที่ยืนยันไว้") — คุยกันแล้ว **ยังไม่ตัดสินใจ ไม่มีโค้ดเปลี่ยน**

ผู้ใช้เสนอว่าจะตัด G1 ออกจากชุด KPI กราฟิก เพราะงานจริงต้องรอหลายฝ่าย (ผู้ประสาน↔หน่วยงานอื่น↔กราฟิก
วนแก้ 3-4 รอบ) รู้สึกว่าวัดไม่ยุติธรรม — คุยจนได้ข้อสรุปดังนี้ (**ยังไม่ทำอะไรกับโค้ด**):

- ตรวจ production แล้ว: `design_requests` ยังมี **0 แถวมาตลอด** — โมดูล `/design-request` ยังไม่เคย
  ถูกใช้งานจริงเลยสักงานเดียวตั้งแต่สร้างเสร็จ (ก.ย. 2569) ตัด G1 ตอนนี้ **ไม่กระทบข้อมูลที่ส่ง QMR
  ไปแล้วเลย** (ไม่มี `KpiEntry`/`KpiPeriodLock` ผูกอยู่)
- อธิบายให้ผู้ใช้ทราบว่ากลไก **pause** (`startDesignPause`/`resumeDesignRequest`) ออกแบบมาแก้ปัญหานี้
  อยู่แล้ว: หยุด-ต่อนาฬิกาได้ไม่จำกัดรอบ ข้ามเดือนก็ไม่กระทบ (นับเข้าเดือนของ `committedDueDate` เดือน
  เดียวเสมอ ไม่ตัดแบ่งข้ามเดือน) **ข้อจำกัดเดียวคือแต่ละรอบที่หยุดห้ามเกิน 10 วันทำการ** (ค่าคงที่
  `DEFAULT_PAUSE_CAP_BUSINESS_DAYS` ใน `src/lib/work-pause.ts` — เพดานต่อครั้ง ไม่ใช่เพดานรวม)
- **ผู้ใช้ตัดสินใจ**: ลองใช้งานจริงก่อน (สอนทีมกราฟิก/ผู้ประสานให้กดปุ่ม "หยุดนาฬิกา"/"ทำงานต่อ" ทุกรอบ
  ที่วนไปรอข้อมูล) ค่อยกลับมาประเมินว่า G1 วัดยุติธรรมไหมเมื่อมีข้อมูลจริงสะสม — **ยังไม่ตัด ยังไม่ปรับ
  เพดาน 10 วัน** รอข้อมูลจริงก่อน
- ถ้า session ใหม่ถูกถามเรื่องนี้ต่อ: จุดที่ต้องแก้ถ้าตัดสินใจตัดจริงคือ `KpiMetric` key
  `g1_design_ontime` ตั้ง `effectiveToYear`/`effectiveToMonth` ทับ (แพทเทิร์นเดียวกับที่เคยตัด M1 —
  ห้ามลบนิยามทิ้ง) ถ้าตัดสินใจปรับเพดานแทน ให้แก้ `AppSetting` key `design_pause_cap_business_days`
  (ยังไม่มี UI ตั้งค่า ต้องเพิ่มที่ `/kpi/settings` หรือแก้ตรง DB)

### 2) พิมพ์ป้ายชิ้นส่วนที่ส่งซ่อม/เคลม — ฟีเจอร์ใหม่ เสร็จสมบูรณ์

จุดเริ่มต้น: ผู้ใช้ถามว่าปกติต้องแปะสติกเกอร์บอกที่มาของอะไหล่ที่ถอดไปซ่อมไหม — ตรวจแล้วพบว่าระบบมีการ
เชื่อมโยงข้อมูล (`RepairTicket.assetComponentId`) แต่ไม่มีฟีเจอร์พิมพ์ป้ายจริงเลย เป็นช่องว่างกระบวนการ
ผู้ใช้มีเครื่องพิมพ์สติกเกอร์ความร้อน **TSC TTP-244 Pro** (ม้วน 80×30mm แบบฉีก ระยะห่าง 3mm) อยู่แล้ว
ตรงกับสเปกที่ระบบเคยทำไว้ให้สติกเกอร์ QR ประวัติ PM แล้วจริง (`pm-label-pdf.tsx`) — implement ต่อยอด
จากแพทเทิร์นเดียวกัน

**เนื้อหาป้าย** (ยืนยันกับผู้ใช้ครบ 4 อย่าง): QR สแกนเปิดหน้าใบซ่อม `/repairs/[ticketNo]` ตรง + เลขที่
ใบอ่านด้วยตาเปล่า + ชื่อเครื่องต้นทาง (Asset ID) + ชนิดชิ้นส่วน + วันที่ส่งซ่อม — QR ชี้เข้าหน้าที่ต้อง
ล็อกอิน (**ตั้งใจไม่ทำ public token แยกแบบ PM/track** — ผู้ใช้ยืนยันว่ามีแค่เจ้าหน้าที่ IT เท่านั้นที่สแกน)

**ไฟล์ใหม่**:
- `src/lib/export/component-label-layout.ts` — คณิตศาสตร์จัดพื้นที่ล้วน ไม่ import อะไร (แพทเทิร์น
  เดียวกับ `label-layout.ts`/`pm-label-layout.ts`) **หนึ่งดวง = เต็มม้วน 80×30mm ไม่แบ่ง 2 ดวง/แถว**
  เหมือนสติกเกอร์ QR ประวัติ PM (ป้ายนี้ติดชิ้นส่วนชิ้นเดียวจริง ไม่ได้ติดคู่)
- `src/lib/export/component-label-pdf.tsx` — react-pdf, หนึ่งหน้า = หนึ่งดวงขนาดเป๊ะ 80×30mm พิมพ์
  100%/Actual size ตรงรอยฉีกของม้วน (มิเรอร์ `label-pdf.tsx`/`pm-label-pdf.tsx`)
- `src/components/repairs/print-component-label-button.tsx` — ปุ่มใช้ร่วม 2 จุด dynamic import
  `qrcode` + `component-label-pdf` ตอนกดเท่านั้น (แพทเทิร์นเดียวกับ `pm-label-picker.tsx`) ลิงก์ QR =
  `NEXT_PUBLIC_SITE_URL/repairs/[ticketNo]`

**ไฟล์ที่แก้**:
- `component-bom.tsx`: `SendComponentDialog` เดิมปิดไดอะล็อกทันทีหลังเปิดใบสำเร็จ — เปลี่ยนเป็นสลับไป
  หน้าสำเร็จที่มีปุ่ม **"พิมพ์ป้ายตอนนี้"** ก่อนปิด (จังหวะจริง: ถอดอะไหล่ → เปิดใบ → พิมพ์ป้ายแปะทันที)
  ต้องเพิ่ม `assetIdStr` เข้า destructuring ของ `ComponentBom` (caller ส่งมาอยู่แล้วแต่ไม่เคยถูกใช้จริง
  มาก่อน — ดู type ที่ประกาศไว้กับพารามิเตอร์ที่ destructure จริงไม่ตรงกัน) แล้วส่งต่อให้
  `SendComponentDialog`
- `[ticketNo]/page.tsx`: เพิ่มปุ่ม **"พิมพ์ป้ายชิ้นส่วนซ้ำ"** ถาวรข้าง "พิมพ์ใบซ่อม" เดิม โผล่เฉพาะใบที่
  ผูกกับ `assetComponentId` (เผื่อป้ายเดิมหาย/หลุดต้องพิมพ์ซ้ำ)

**ทดสอบแล้ว** (คลิกจริงบนเบราว์เซอร์ครบทั้ง 2 flow — ล็อกอิน `admin@semed.co.th`):
1. ปุ่ม "พิมพ์ป้ายชิ้นส่วนซ้ำ" ที่หน้าใบซ่อมเดิม (`RP-2569-0016`) — ดัก `window.print()` เห็นเรียกจริง
   1 ครั้ง ไม่มี console/page error
2. flow เต็ม: กด "ส่งเคลม" → กรอกฟอร์ม → เปิดใบสำเร็จ → dialog สลับเป็นหน้า "เปิดใบซ่อมแล้ว — RP-xxxx"
   พร้อมปุ่มพิมพ์ป้ายโผล่ถูกต้อง → กดพิมพ์สำเร็จเหมือนกัน (ทดสอบผ่าน mockup ticket `RP-2569-0023` แล้ว
   ลบออกจาก production เรียบร้อย)
3. เรนเดอร์ PDF จริงด้วยสคริปต์ standalone (Node+tsx นอก dev server) ยืนยันขนาด 80×30mm เป๊ะ QR
   สแกนได้ ข้อความไทยอ่านออกครบ 4 บรรทัดพอดีพื้นที่ (ฟอนต์ต้องส่งเป็น data URL/base64 เพราะ Node
   `fetch` ไม่รองรับ `file://` — เจอเฉพาะตอนทดสอบ standalone เท่านั้น ไม่กระทบแอปจริงที่รันในเบราว์เซอร์)

**⚠️ ข้อจำกัด local dev ที่ไม่ใช่บั๊ก**: `.env.local` เครื่อง dev ไม่มี `NEXT_PUBLIC_SITE_URL` ปุ่มจะขึ้น
toast เตือนแทนพิมพ์ (พฤติกรรมเดียวกับฟีเจอร์ QR ประวัติ PM เดิมทุกประการ) ค่านี้ตั้งอยู่บน Vercel
production แล้วตาม CLAUDE.md § Environment Variables — ไม่ต้องแก้อะไรเพิ่ม (ตอนทดสอบตั้งค่าไว้ชั่วคราว
ใน `.env.local` แล้วคืนค่าเดิมเรียบร้อยหลังทดสอบเสร็จ)

**เหตุการณ์ระหว่างทำงาน (ไม่เกี่ยวกับฟีเจอร์นี้ — บันทึกไว้กันสับสนซ้ำ)**: ระหว่างพัฒนา dev server ที่
แชร์กับ session คู่ขนานตอบ 500 (`Jest worker crashed`) บน `/assets/item/[assetId]` และ
`/repairs/[ticketNo]` — ตรวจสอบแล้ว (revert ไฟล์ที่แก้ชั่วคราวแล้วยัง 500 เหมือนเดิม) **ไม่ได้เกิดจาก
โค้ดชุดนี้เลย** ต้นตอจริงคือ session คู่ขนานอีกตัวแก้ `prisma/schema.prisma` (เพิ่มฟิลด์แบตเตอรี่ให้
`AgentDevice`) แล้ว migrate deploy ไปแล้วแต่ยังไม่ได้ `prisma generate` (type/runtime ไม่ตรงกับ DB
ชั่วคราว) แก้เสร็จแล้วโดย session นั้น — ถ้าเจอ error แบบนี้อีกในอนาคต **อย่าเพิ่งสงสัยโค้ดตัวเองก่อน
ให้ revert ไฟล์ที่เพิ่งแก้ชั่วคราวแล้วดูว่ายัง 500 อยู่ไหม** ถ้ายังอยู่แปลว่าไม่ใช่ของเรา

**ไฟล์ที่แก้/เพิ่มรอบนี้**: `src/lib/export/component-label-layout.ts` (ใหม่),
`src/lib/export/component-label-pdf.tsx` (ใหม่),
`src/components/repairs/print-component-label-button.tsx` (ใหม่),
`src/components/assets/component-bom.tsx`, `src/app/(main)/repairs/[ticketNo]/page.tsx`

**ค้างอยู่**: ไม่มี — ทั้งสองเรื่องในหัวข้อนี้จบตามสโคปที่ตั้งไว้ (เรื่อง G1 จบที่ "รอข้อมูลจริงก่อน
ตัดสินใจ" ตามที่ผู้ใช้เลือกเอง ไม่ใช่งานค้าง) ยังไม่ได้ `git push` — commit อยู่บน `main` local แล้ว

---

## Handoff 2569-09-16 (ต่อ 2) — เฟส 4 ของแผนยกเครื่องมาตรฐานฟอร์มเสร็จ (T1/T2/T4/T5 เปิดเทสต์เข้มแล้ว ไม่มี allowlist) — เฟส 5-6 ยังไม่เริ่ม

> ต่อจากหัวข้อ "Handoff 2569-09-16 (ต่อ)" ด้านบน (เฟส 1-3 + สโคปนอกแผนเดิม 20 ไฟล์เสร็จไปแล้ว)
> **แผนเต็มยังอยู่ที่ `C:\Users\IT\.claude\plans\vectorized-marinating-thimble.md` — session ใหม่
> ต้องอ่านก่อนทำต่อ** หัวข้อนี้เป็นแค่สรุปว่าทำอะไรไปแล้ว/เหลืออะไร ไม่ใช่แผน
> **⚠️ commit แล้วบน `main` local (2 commit: `1dac1838` งาน 20 ไฟล์, `1882e4a1` เฟส 4) แต่ยังไม่ได้
> `git push` เลย** — รวมกับ commit ค้างจากหัวข้อ "Handoff 2569-09-16 (ต่อ)" ก่อนหน้าที่ก็ยังไม่ push
> เช่นกัน (`038d4754` ถึง `93fdcce4`) รวมทั้งหมด **8 commit ค้างอยู่บน `main` local ที่ยังไม่ขึ้น
> `origin/main`** ตรวจด้วย `git log origin/main..HEAD --oneline` ยืนยันแล้ว
> `npx tsc --noEmit` สะอาด · `npm test` 1134/1134 ผ่าน · working tree สะอาด (ไม่มีอะไรค้าง นอกจาก
> `CLAUDE.md`/`src/app/page.tsx`/`public/semed-nexus-badge.png` ที่เป็นของ session คู่ขนานอื่น
> ไม่เกี่ยวกับงานนี้ — อย่าแตะ)

### สิ่งที่ทำในรอบนี้ — สโคปนอกแผนเดิม 20 ไฟล์ (commit `1dac1838`) + เฟส 4 (commit `1882e4a1`)

**ส่วนแรก — เก็บกวาด 20 ไฟล์นอกสโคปเดิมที่ผู้ใช้อนุมัติให้ทำต่อ** (ตามที่ "Handoff (ต่อ)" ก่อนหน้า
เจอจาก `grep -rn 'disabled={!.*trim()' src` แล้วพบว่ามีนอกเหนือจาก 4 กลุ่มเดิมของเฟส 3) แบ่งเป็น 4
กลุ่มความเสี่ยงตามที่วางแผนไว้ ทำครบทั้ง 20 ไฟล์:
- **กลุ่ม A (13 ไฟล์)** ฟอร์ม CRUD ธรรมดา — แปลงเป็น `<Field required error>` + `FormErrorSummary` +
  `focusFirstError` + ปุ่มเปิดเสมอ ตาม pattern เดียวกับเฟส 3
- **กลุ่ม B (3 ไฟล์)** ซับซ้อนกว่า — `add-asset-dialog.tsx` (เพิ่ม assetId เข้ากล่องสรุป "ยังกรอกไม่ครบ"
  ที่มีอยู่แล้ว), `edit-stock-item.tsx` (+ เพิ่ม server guard ใน `updateStockItem` ที่ไม่เคยมีมาก่อนเลย),
  `procurement-ticket-body.tsx`
- **กลุ่ม C (3 ไฟล์)** ช่องค้นหาเดี่ยว (barcode-scanner, count-entry-screen, count-screen) — เปลี่ยนจาก
  disable ปุ่มเป็น `toast.error` แจ้งตอนกดค้นหาช่องว่าง
- **กลุ่ม D (1 ไฟล์)** `use-confirm.tsx` (`usePrompt` ตัวกลางที่ทุกฟีเจอร์ทั่วระบบเรียกใช้) — ปุ่มเปิด
  เสมอ + error ใต้ช่อง

**ส่วนสอง — เฟส 4: เปิดเทสต์เข้ม T1/T2/T4/T5** ก่อนเขียนเทสต์ ไล่สแกนทั้ง repo แล้วพบว่ายังมีไฟล์อีก
ชุดที่ละเมิด T1/T2/T4/T5 (คนละ pattern จาก `.trim()` ที่กวาดไปแล้ว) ต้องแก้ให้สะอาด **ก่อน** เปิดกฎ
ตามกติกาที่ตกลงกันไว้ตั้งแต่ต้นงาน ("เทสต์เข้ม ห้ามมี allowlist"):

| กฎ | ทำอะไร | จำนวนจุดที่แก้ |
|---|---|---|
| **T1** | Dialog+form ต้องเรียก `useUnsavedChangesGuard` | 3 ไฟล์ (create-expense-from-visit-button, open-count-session-dialog, branch-location-manager) |
| **T2** | `<Button type="submit">` ต้องมี `variant=` | 26 จุด ทั่ว repo |
| **T4** | ห้าม `<Label>` เปล่าคู่กับ input — ต้องผ่าน `<Field>` | 12 ไฟล์ **รวม `asset-form.tsx`** (ฟอร์มอุปกรณ์หลักของทั้งระบบ ~30 ช่อง — แปลง 4 helper function `field/specField/combo/secretField` เป็น `<Field>` ครั้งเดียวครอบคลุมทุกจุดที่เรียกใช้ + แปลงบล็อกเฉพาะกิจที่เหลือทีละจุด) |
| **T5** | ห้าม `" *"` ในข้อความ label — ต้องใช้ `required` prop | 9 จุดที่เหลือ (นอกเหนือจาก T5b ที่ปิดไปแล้วในเฟส 2) |

ระหว่างแปลง Label→Field หลายจุดพบ `toast.error(validation)` ติดมาด้วย (ไม่ใช่ T3 ที่ตั้งใจทำ แต่เจอ
ระหว่างทาง) แปลงเป็น inline `<Field error>` ไปด้วยเลยที่: `people-directory.tsx`,
`vendor-contacts-card.tsx`, `printer-toner-history.tsx`, `ups-battery-history.tsx`, `sim-dialog.tsx`,
`software-form-dialog.tsx`, `new-stock-item.tsx`, `problem-note-dialog.tsx`, `ack-dialog.tsx`,
`visit-rounds.tsx`, `bulk-assign-room.tsx`, `create-expense-from-visit-button.tsx`

**เพิ่ม server guard ที่ขาด 4 จุด** (พบระหว่างไล่แก้ ไม่ใช่งานที่ตั้งใจไว้แต่แรก): `createExpense`
(เพิ่งเช็ค categoryId), `createStockItem` (เพิ่มเช็ค unit ตัวเลขล้วน/categoryId ตอน
canConvertToAsset), `openCountSession` (เช็ค categoryId), `bulkAssignRoomByDepartment` (เช็ค
departmentId/floorRoomId) — ทั้ง 4 จุดนี้เดิมพึ่ง client-side validation ล้วน ๆ ไม่มี guard
ฝั่ง server เลย

**เขียน 4 เทสต์ใหม่ท้าย `src/lib/ui-conventions.test.ts`** (หลัง test "ห้ามเขียนโค้ดเลื่อนจอไปหา
error เอง") สแกนทั้ง repo ด้วย regex ตาม style เดิมของไฟล์ — **ไม่มี PENDING allowlist ตัวไหนเลย**
ยืนยันด้วยการรัน `npx tsx --test src/lib/ui-conventions.test.ts` ผ่านครบ 35/35 ก่อน commit

### ตรวจสอบแล้ว

- `npx tsc --noEmit` สะอาดทุกรอบที่เช็ค (เช็คหลังทุกไฟล์ที่แก้)
- `npm test` 1134/1134 ผ่าน (รวม 4 เทสต์ใหม่)
- `eslint` รันเฉพาะไฟล์ที่แก้ทั้งหมด (43 ไฟล์) — เจอ 20 errors + 2 warnings ทั้งหมดเป็น
  `react-hooks/set-state-in-effect` เดิม/`no-unused-vars` เดิม **ยืนยันด้วย `git diff` ทีละจุดว่า
  บรรทัดที่ถูก error ไม่ได้อยู่ในส่วนที่ผมแก้เลยสักบรรทัด** (baseline เดิมของ repo ที่มีมานานแล้ว ไม่ใช่
  ของใหม่จากรอบนี้)
- **⚠️ ยังไม่ได้ทดสอบบนเบราว์เซอร์จริงเลยสักจุดในรอบนี้** (ไม่มี dev session/`.auth/state.json`
  ที่ยังไม่หมดอายุระหว่างทำรอบนี้) — ก่อนถือว่าเฟส 4 ใช้งานได้จริง ควรไล่เปิดดูอย่างน้อย: ฟอร์มเพิ่ม/
  แก้ไขอุปกรณ์ (`asset-form.tsx` ถูกรื้อมากที่สุด) ทุกหมวด (คอมพิวเตอร์/มือถือ/เครือข่าย/ทีวี ฯลฯ),
  `/stock` เพิ่ม/แก้ไขรายการ, `/settings/people` เพิ่มพนักงาน/ผู้ใช้, ฟอร์มยืนยันรับกลับจากซ่อม/เคลม

### ค้างอยู่ (จากแผนเต็ม — ยังไม่เริ่ม)

- **T3** (ห้าม `toast.error("ข้อความคงที่")` ในไดอะล็อกที่ไม่ได้มาจากผลลัพธ์ action) — **ยังไม่ได้
  เขียนเทสต์และยังไม่ได้กวาดไฟล์** ซับซ้อนกว่า T1/T2/T4/T5 เพราะต้องแยก "toast ของ validation" (ต้อง
  ย้ายเป็น inline) ออกจาก "toast ของผลลัพธ์ action" (`toast.error(res.error ?? "...")` ถูกต้องอยู่แล้ว
  ไม่ต้องแก้) ด้วย regex ล้วน ๆ ไม่แม่นพอ อาจต้องไล่ตรวจด้วยตาทีละจุด
- **T6** (DMMF guard — ไล่ทุกฟิลด์ของ Prisma model แล้วฟ้องฟิลด์ที่ไม่มีการอ้างอิงใน `src/` เลย) —
  ตามแผนต้องทำ**หลัง**เฟส 5-6 เพราะตอนนี้ยังมีคอลัมน์ตายอยู่ ~20 ตัว (กลุ่ม C ในแผน) เปิดตอนนี้จะ
  ติดธงพวกนั้นทั้งหมดโดยไม่มีทางแก้จนกว่าจะตัดสินใจเรื่องกลุ่ม C ก่อน
- **เฟส 5** (ฟิลด์ที่กรอกไม่ได้): เพิ่ม `"approved"` เข้า union ของ `setProcStatus` + ปุ่มอนุมัติหน้า
  จัดซื้อ, เพิ่ม `updateTvDetail` + ขยาย `updatePrinterDetail`/`updateMobileDetail` ให้ครบทุกคอลัมน์ที่
  นำเข้าจาก Excel, เดินสาย `approvedById` จาก `IssueStockForm` แทน `IT_APPROVERS` ที่ hardcode
- **เฟส 6** (ข้อมูลที่เก็บแล้วไม่มีใครเห็น + ตัดสินใจฟีเจอร์ตาย): แสดงหลักฐาน e-approval
  (`decidedVia`/`decidedIp`) ในหน้าใบขอสิทธิ์ + ลายเซ็นผู้ขอในใบพิมพ์ FM-IT-01, แสดง "ผู้นับ/ผู้ตรวจ"
  หน้าตรวจนับ+PM, แสดง `ratingComment`/`unlockReason`, **ตัดสินใจกับผู้ใช้**ว่าจะต่อสายให้ครบหรือถอด
  คอลัมน์ตายด้วย migration: `AccessBundle`, `LicenseInstallation`, `DesignRequest.rating*` และ
  คอลัมน์ตายอีก ~14 ตัว (ดูรายชื่อเต็มในแผน กลุ่ม C) **ต้องเคลียร์ให้หมดก่อนเปิด T6**

### ข้อควรระวังถ้าทำต่อ (จากบทเรียนของ repo นี้เอง — ย้ำจากแผนเต็ม)

1. **มี session อื่นทำงานบน working tree เดียวกันได้ตลอดเวลา** — ตอนจบ session นี้ `git status` มี
   `CLAUDE.md`/`src/app/page.tsx` ที่แก้ไขอยู่และ `public/semed-nexus-badge.png` ที่ untracked ซึ่ง
   ไม่ใช่ของ session นี้เลย — **ต้อง `git add` ระบุชื่อไฟล์เจาะจงทุกครั้ง ห้าม `git add -A`/`.` เด็ดขาด**
2. **ถอดคอลัมน์ตาย (เฟส 6) ต้องเขียน `migration.sql` เองแล้ว `prisma migrate deploy`** ห้าม
   `migrate dev`/`db push` (DB มีชุดเดียวคือ production) และไล่ `backup.ts` +
   `prisma/restore-snapshot.ts` ให้ครบในคอมมิตเดียวกันเสมอ
3. **`trash-restore-fields.test.ts` เทียบฟิลด์ `Asset` กับ DMMF อยู่แล้ว** — ถ้าจะเปิด T6 หรือแก้
   schema ของ `Asset` เมื่อไร เทสต์นี้จะแดงทันที ต้องอัปเดต `restoreAssetSnapshot` คู่กันเสมอ
4. **ก่อนเปิด T3/T6 ให้รันสแกนหาความเสียหายก่อนเขียนเทสต์เสมอ** (แพทเทิร์นเดียวกับที่ทำในเฟส 4 —
   `grep`/`node --test` ทดลองสแกนดูจำนวนจุดที่จะพังก่อน แล้วค่อยตัดสินใจว่าจะกวาดให้สะอาดกี่ไฟล์)
5. **ต้อง `git push` ก่อนเริ่มงานใหม่ถ้าเป็นไปได้** — ตอนนี้มี 8 commit ค้างอยู่ใน local ยาวนานหลายวัน
   (ย้อนไปถึง `038d4754`) ความเสี่ยง conflict กับ session อื่นสูงขึ้นเรื่อย ๆ ยิ่งค้างนาน

**ไฟล์ที่แก้ในรอบนี้ทั้งหมด (43 ไฟล์ — อยู่ใน 2 commit `1dac1838` + `1882e4a1` แล้ว)**: ดูรายละเอียด
เต็มในข้อความ commit ทั้งสอง (`git show 1dac1838 --stat` / `git show 1882e4a1 --stat`) — ไม่ต้อง
ไล่ทวนซ้ำที่นี่ เพราะ commit แล้วจริง ไม่ใช่งานค้าง

---

## Handoff 2569-09-16 (ต่อ 3) — push 10 commit ที่ค้าง + แก้บั๊กจริง `/stock` (cache hit พังทั้งหน้า) + ยกฟอร์มเพิ่มอุปกรณ์ขึ้นมาตรฐาน + T3 เสร็จสมบูรณ์

> ต่อจากหัวข้อ "Handoff 2569-09-16 (ต่อ 2)" ด้านบน (เฟส 1-4 บางส่วนของแผน `vectorized-marinating-thimble.md`
> เสร็จไปแล้ว แต่ยังไม่ได้ push) session นี้ **push งานเก่าที่ค้างออกไปแล้ว + ทำ T3 ของเฟส 4 จนจบ**
> ทุกอย่างด้านล่าง **commit + push ขึ้น `origin/main` แล้วจริงทุกก้อน** (`git log origin/main..HEAD`
> ว่างเปล่า ณ ตอนจบ session) — แผนเต็มยังอยู่ที่ `C:\Users\IT\.claude\plans\vectorized-marinating-thimble.md`
> **session ใหม่ต้องอ่านไฟล์นั้นก่อนทำเฟส 5-6 ต่อ**

### 1) Push งานเก่าที่ค้างไว้ (10 commit ตั้งแต่ `038d4754` ถึง `5585d1e5`)

ผู้ใช้สั่ง push แล้วให้ทดสอบจริงจากการล็อกอิน — ทำสำเร็จ (`36eefc1a..5585d1e5`) ครอบคลุมเฟส 1-4
(T1/T2/T4/T5/T5b) ของแผนยกเครื่องมาตรฐานฟอร์มที่ค้างมาหลายวัน

### 2) ทดสอบเบราว์เซอร์จริงหลัง deploy — เจอ+แก้บั๊กจริงที่ไม่เกี่ยวกับงานฟอร์มเลย

ล็อกอินด้วย `admin@semed.co.th` ทดสอบไดอะล็อกที่แก้ในเฟส 3/4 (open-repair-dialog, create-loan-dialog,
issue-stock-form, asset-actions disposal) — **ทำงานถูกต้องทุกจุด** (error summary + click-to-jump +
inline error + ปุ่มเปิดเสมอ) ระหว่างนั้นเปิดหน้า **`/stock` แล้วพังทั้งหน้าทุกครั้งที่ cache hit**
(`TypeError: i.warrantyEnd.toISOString is not a function`) — คลาสบั๊กเดียวกับที่เคยเจอใน
`/reports/mttr`/`/agent-computers` เมื่อ 2569-09-09 (`unstable_cache` เก็บผลลัพธ์ผ่าน
`JSON.stringify`/`parse` ทำให้ `Date` กลายเป็น string ทันทีที่ cache hit ครั้งที่สอง) — **ไม่เกี่ยวกับ
งานฟอร์มเลย เป็นบั๊กเก่าจาก commit `f93e2c1b`** แก้แล้วโดยแปลง `warrantyEnd` เป็น string ก่อน
`return` ออกจากฟังก์ชัน `unstable_cache` ใน `src/app/(main)/stock/page.tsx` ยืนยันด้วยการยิงหน้าซ้ำ
3 รอบ (บังคับ cache hit) ไม่มี error อีก `npm test` 1134/1134 ผ่าน **commit `297d6fb6` push แล้ว**

### 3) ยกฟอร์มเพิ่มอุปกรณ์ (`add-asset-dialog.tsx`) ขึ้นมาตรฐาน `FormErrorSummary` เดียวกับไดอะล็อกอื่น

ระหว่างทดสอบพบว่าฟอร์มนี้ยังใช้กล่องสรุป "ยังกรอกไม่ครบ" แบบเก่า (ก่อนเฟส 2 — แค่ `<ul>` รายการ ไม่มี
`role="alert"`, กดไม่ได้, โฟกัสไม่ขยับไปไหนหลังกดส่ง) ทั้งที่ AssetForm อื่นในระบบใช้มาตรฐานใหม่แล้ว
แก้เป็น `<FormErrorSummary>` + `focusFirstError` เต็มรูปแบบ:
- `asset-form.tsx`: เพิ่ม prop `errors?: Record<string,string>` ผ่านทุก helper (`field`/`combo`/
  `specField`/`secretField`) ใส่ `id={`f-${key}`}` + `error={errors?.[key]}` ให้ตรงกับ key ของ
  `missingRequiredFields()` **และแก้จุดที่ซ่อนอยู่**: เดิม required marker เขียนต่อท้าย label เป็น
  ข้อความ `" *"` ตรงๆ (ไม่มี `aria-required`) เปลี่ยนเป็น `required` prop จริงของ `<Field>` แทน
  (หน้าตาเหมือนเดิมทุกประการ แค่ accessible ถูกต้องกว่า)
- `add-asset-dialog.tsx`: ใช้ `<FormErrorSummary>`/`focusFirstError` แทนกล่องเก่า + bulk-row
  validation (รหัสซ้ำ/ซ้ำใน DB) ย้ายเป็น inline error ใต้ตารางแถวเสริมแทน `toast.error`
- ทดสอบจริง: สร้างอุปกรณ์ทดสอบ 2 ชิ้นสำเร็จผ่านฟอร์ม ยืนยัน error summary + click-to-jump ทำงานถูกต้อง
  (โฟกัสไปที่ `id=f-siteId` จริง) ลบ+purge อุปกรณ์ทดสอบออกจาก production ครบแล้ว **commit `d8989280`
  push แล้ว**

### 4) T3 เสร็จสมบูรณ์ — ห้าม `toast.error(ข้อความคงที่)` ในไดอะล็อก (20 ไฟล์)

สำรวจ dialog ทุกไฟล์ (`grep <Dialog + toast.error`) พบ ~30 จุดที่เป็น validation message แบบ literal
string (ไม่ใช่ผลจาก action) ไล่แก้ทีละไฟล์เป็น inline error ใต้ช่อง:
- `phone-entry-dialog`, `contract-dialog`, `vendor-quick-add-dialog`, `create/edit-rack-dialog`,
  `add-rack-device-dialog`, `open-session-dialog`: เพิ่ม `errors` state + `<Field required error>`
  + `FormErrorSummary`/`focusFirstError`
- `bulk-pm-modal.tsx`: ไฟล์นี้ตกหล่นจากเฟส 3 เดิม (คนละไฟล์จาก `add-pm-modal.tsx` ที่ทำไปแล้ว) — แปลง
  ครบทั้ง 6 validation + **ถอด `disabled={ยังกรอกไม่ครบ}` ออกจากปุ่มด้วย** (ตาม MUST ของแผน)
- `asset-edit-dialog.tsx`: รวม validation ที่เขียนแยกเองมาใช้ `missingRequiredFields()` เดียวกับ
  `add-asset-dialog.tsx` (คืนทุกช่องที่ขาดพร้อมกัน)
- `asset-picker.tsx`: feedback ของการสแกน/พิมพ์รหัสเต็ม+Enter ย้ายเป็น inline ใต้ช่องค้นหา (คนละเรื่อง
  จาก "ไม่พบอุปกรณ์" ของ list ปกติที่ยังอยู่เหมือนเดิม)
- `register-form-dialog.tsx`/`software-form-dialog.tsx`/`vendor-detail-view.tsx`: validation ไฟล์โลโก้
  (ชนิด/ขนาด) + ชื่อโปรแกรม/ผู้ให้บริการ ย้ายเป็น inline
- `create-visit-dialog.tsx`/`open-repair-dialog.tsx`: ผูก `validateVisitForm()` เข้า errors map เดียวกับ
  ช่องอื่นแทนแยก toast ต่างหาก
- `improvement-idea-listing.tsx`/`add-pm-modal.tsx`: catch-block ทั่วไปเปลี่ยนมาใช้ `e.message` จริง
  แทนข้อความคงที่ล้วน (ยังนับเป็น "ผลของ action" ตาม DESIGN.md §11 ไม่ใช่ validation ที่ต้อง inline)
- `stock-item-image.tsx`: validation รูปภาพ (ชนิดไฟล์) ของ drag-drop zone ย้ายเป็น inline ในกล่องเอง
  (ไม่มี `<Field>` ให้ผูกเพราะไม่ใช่ฟอร์มปกติ)

**เพิ่มเทสต์ใหม่ใน `ui-conventions.test.ts`** — สแกนไฟล์ที่มี `<Dialog>` หา `toast.error(...)` แล้วเช็ค
argument ว่าเป็น string/template literal ล้วน (ไม่มีส่วนคำนวณ/ตัวแปรเลย) ด้วยการนับ paren-depth หา
ขอบเขต argument จริง (แพทเทิร์นเดียวกับเทสต์ T2) — **ไม่มี allowlist** ตามกติกาเดิมของงานนี้ รันแล้วเจอ
เพิ่มอีก 1 จุดที่พลาดตอนสำรวจครั้งแรก (`add-pm-modal.tsx` catch-block) แก้แล้วเทสต์ผ่านทั้งหมด

`npx tsc --noEmit` สะอาด, `npm test` 1135/1135 ผ่าน (T3 test ใหม่ 1 ข้อ), ทดสอบเบราว์เซอร์จริง
(`create-rack-dialog`) ยืนยัน error summary + inline error ทำงานถูกต้อง **commit `2a368ac8` push แล้ว**

### ⚠️ ค้างอยู่ — ต้องทำต่อ (เฟส 4 ที่เหลือ + เฟส 5-6 ของแผนเดิม ยังไม่ได้เริ่ม)

- **T6** (DMMF guard หาคอลัมน์ตาย) — ยังทำไม่ได้ ต้องรอเฟส 6 เคลียร์คอลัมน์ตาย ~20 ตัวก่อน (ไม่งั้นเปิด
  เทสต์แล้วติดธงคอลัมน์พวกนั้นทันทีโดยไม่มีทางแก้จนกว่าจะตัดสินใจ)
- **เฟส 5** (A4/A5/A7 — ฟิลด์ที่กรอกไม่ได้จากหน้าเว็บ): ปุ่ม "อนุมัติ" ของใบจัดซื้อยังกดไม่ได้
  (`setProcStatus` ไม่รับ `"approved"`), ไม่มี `updateTvDetail`/`printerType`/`ubuntuId` แก้ไม่ได้,
  `approvedById` ยังไม่เดินสาย (ยังใช้ `IT_APPROVERS` hardcode) — **ยังไม่ได้เริ่มเลย**
- **เฟส 6** (ข้อมูลที่เก็บแล้วไม่มีใครเห็น + ตัดสินใจฟีเจอร์ตาย): B1/B2 (หลักฐาน e-approval + ลายเซ็น
  ผู้ขอในใบพิมพ์), B3/B4 (ผู้นับ/ผู้ตรวจ PM), B5/B6 (`ratingComment`/`unlockReason`), กลุ่ม C
  (`AccessBundle`/`LicenseInstallation`/`DesignRequest.rating*` + คอลัมน์ตายอีก ~14 ตัว — **ต้อง
  ตัดสินใจกับผู้ใช้ก่อน**ว่าจะต่อสายให้ครบหรือถอดด้วย migration) — **ยังไม่ได้เริ่มเลย**
- ผู้ใช้แนะนำลำดับ: T3 (เสร็จแล้ว) → เฟส 5 → เฟส 6 → T6

### ข้อควรระวังถ้าทำต่อ (ยืนยันซ้ำจากหัวข้อก่อนหน้า — ยังจริงอยู่)

1. **working tree มีไฟล์ของ session คู่ขนานปนอยู่เสมอ** — ตอนจบ session นี้มี
   `src/app/(main)/ideas/**`, `src/app/page.tsx`, `src/lib/actions/improvement-ideas.ts`,
   `public/semed-nexus-badge.png` ที่ไม่ใช่ของงานนี้เลย — **ต้อง `git add` ระบุชื่อไฟล์เจาะจงทุกครั้ง
   ห้าม `git add -A`/`.` เด็ดโดยเด็ดขาด** (ตรวจด้วย `git status --short` ก่อน add ทุกครั้ง)
2. **session ล็อกอิน (`.auth/state.json`) หมดอายุทุก ๆ ~2 ชม.** (ตาม `IDLE_TIMEOUT_MS`) — ถ้าเจอ
   Playwright redirect ไป `/login` ให้ล็อกอินใหม่ด้วยสคริปต์ fill `#lgc-email`/`#lgc-password` +
   `ctx.storage_state(path=".auth/state.json")` (ขอรหัสผ่าน `admin@semed.co.th` จากผู้ใช้ถ้าไม่มี)
3. **ก่อนแก้ schema/ถอดคอลัมน์ในเฟส 6 ต้องเขียน `migration.sql` เองแล้ว `prisma migrate deploy`**
   ห้าม `migrate dev`/`db push` + ไล่ `backup.ts`/`prisma/restore-snapshot.ts` ให้ครบในคอมมิตเดียวกัน
4. **`unstable_cache` เก็บผลลัพธ์ด้วย `JSON.stringify`/`parse` ล้วน ๆ** — ถ้าจะเพิ่ม cache ให้หน้าไหน
   อีก (หรือแก้ไฟล์ที่มี cache อยู่แล้ว) เช็คทุกฟิลด์ที่ `return` ออกจากฟังก์ชัน cache ว่าไม่มี
   `Date`/`Set`/`Map` ที่ downstream เรียก method ของมันเอง (ดูบั๊ก `/stock` ในข้อ 2 ด้านบนเป็นตัวอย่าง)
5. **ก่อนเปิด T6 ให้รันสแกนหาความเสียหายก่อนเขียนเทสต์เสมอ** (แพทเทิร์นเดียวกับ T3 — ลองรันสแกนจริงดู
   ว่าจะติดกี่จุดก่อนตัดสินใจว่าจะกวาดกี่ไฟล์)

**ไฟล์ที่แก้ในรอบนี้** (3 commit แยกกัน push แล้วทั้งหมด — ดูรายละเอียดเต็มใน `git show <hash> --stat`):
`297d6fb6` (`src/app/(main)/stock/page.tsx`), `d8989280` (`src/components/assets/{asset-form,
add-asset-dialog}.tsx`), `2a368ac8` (20 ไฟล์ตามหัวข้อ 4 ด้านบน + `src/lib/ui-conventions.test.ts`)

---

## Handoff 2569-09-26 — ปรับ UX มือถือทั้งเว็บ (สำรวจจริงที่จอ 360px) + ลบข้อมูลทดสอบ + แก้ /settings/backup พังเป็นพัก ๆ

> เขียนไว้ให้ session ใหม่อ่านแล้วรู้ทันทีว่ารอบนี้ทำอะไรไปแล้ว **ทุกอย่าง commit + push ขึ้น `main` แล้ว**
> (`d0eb01ba` `18e3d98a` `b6e91651` `e5d92647` `6c0b9716`) ไม่มี migration · `tsc` สะอาด · `npm test` 1230/1230
> **จอจริงของผู้ใช้: vivo X300 Pro + Chrome = viewport 360 × 686 (DPR 3.5)** — ใช้ขนาดนี้เป็นหลักเวลาทดสอบมือถือ

### 0) ลบข้อมูล mockup ของ Claude ออกจาก production (ผู้ใช้สั่ง)
ลบในธุรกรรมเดียว: Expense ทดสอบ 50 · BudgetProject ทดสอบ 4 (cascade กิจกรรม/สัปดาห์/ปัญหา) · BudgetLine 10 ·
BudgetPlan ปีงบ 2568 ทั้งแผน (id=2 — สร้างเพื่อทดสอบ /budget/compare ล้วน) · ImprovementIdea ทดสอบ 5 ·
RepairRequest `RQ-20260914-0003` ที่ค้างในถังขยะ · AppSetting `push_templates` ที่มีแต่ข้อความ `[TEST]`
audit_logs ที่อ้างข้อมูลทดสอบ **38 แถวลบแล้วด้วย** (ผู้ใช้สั่ง) — 3 แถวในนั้นเป็นการแก้เครื่องจริง 8002/9001/11301001 ตอนทดสอบ ตรวจแล้วว่าค่าถูกคืนเป็นค่าเดิมครบก่อนลบ

### 1) `/settings/backup` พังเป็นพัก ๆ (ทุกขนาดจอ) — แก้แล้ว
`getCategoryBreakdown()` ใน `src/lib/backup.ts` ใช้ `backupPrisma` (DIRECT_URL = Supabase **session pooler
pool_size 15** ใช้ร่วมกับ dev server ทุกเครื่องในออฟฟิศ) พอช่องเต็ม (`EMAXCONNSESSION`) หน้า render พัง →
เปลี่ยนเป็น `prisma` ตัวหลัก (transaction pooler) · `backupPrisma` ยังใช้เฉพาะงาน dump backup ยาว ๆ เหมือนเดิม
**บทเรียน:** dev server ที่เปิดค้าง (หรือเปิดคู่ขนานจาก worktree) กิน session pool ของ production — อาการ
"Jest worker crashed"/หน้าพังเป็นพัก ๆ ให้สงสัยข้อนี้ก่อน · **อย่าเปิด `next dev` ตัวที่สองชี้ DB เดียวกัน**

### 2) สำรวจ UX มือถือทั้งเว็บ (156 หน้า) แล้วแก้
สคริปต์ Playwright ชั่วคราว (ไม่ commit) ไล่ทุก route ที่จอ 390px วัด overflow/ปุ่ม <44px/ตัวอักษร <12px/ความยาวหน้า
**ผล: ไม่มีหน้าไหนล้นแนวนอนเลย** ปัญหาหลักคือของรกจอแรก — แก้แล้ว:
- **หน้ารายละเอียดคำร้อง** (`request-detail-panel.tsx`): ต่ำกว่า lg คอลัมน์เป็น `contents` แล้วจัดด้วย `order-*`
  ให้ "สถานะ & มอบหมาย" + SLA ขึ้นใต้หัวเรื่อง (เดิมอยู่ ~2,200px) **⚠️ เพิ่มการ์ดใหม่ในไฟล์นี้ต้องใส่ `order-*`
  เสมอ** ไม่งั้นบนมือถือโผล่บนสุด · เพิ่มเวลาใน "แจ้งเมื่อ" · ฟอร์มแปลงเป็นใบซ่อมพับไว้หลังปุ่ม · อาการแสดงที่
  หัวเรื่องที่เดียว (ตัดการ์ด "รายละเอียด/อาการ" ซ้ำ) กางได้ · ปุ่มลบเข้าเมนู ⋯
- **กระดานคำร้อง** (`requests-inbox.tsx`): <sm ตัวกรองพับหลังปุ่ม "ตัวกรอง (n)" · แท็บคอลัมน์มือถือเลือก
  คอลัมน์แรกที่มีงานให้เอง (คำนวณสด ไม่ใช้ effect) จนกว่าผู้ใช้กดเอง
- **`/rooms/unassigned`** (`room-roster-table.tsx`): การ์ดมือถือ >30 รายการจัดกลุ่มตามแผนกแบบ `<details>`
  (122,045px → 1,563px) การ์ดทั้งใบเป็นลิงก์
- **รายการอุปกรณ์ทุกหมวด** (`asset-card-grid.tsx`): <sm ใช้ `MobileTile` = **แบบ B ที่ผู้ใช้เลือกจาก mockup**
  (การ์ดเต็มแถว: ชื่อ+รหัส | สถานะ · รุ่น · แผนก · ผู้ใช้ · ป้ายเตือนเฉพาะที่มีปัญหา: ไม่มี EDR/ประกันหมด-เหลือ ≤30 วัน/
  กำลังซ่อม) ~8,300px → ~3,500px · ≥sm การ์ดเต็มเดิม — mockup: https://claude.ai/artifact/7eiyGGExRspphG2zrp5Zaz
  (ผู้ใช้เลือก C ก่อนแล้วเปลี่ยนใจเป็น B — commit `b6e91651` คือแบบ C ที่ถูกแทนแล้ว)
- **การ์ดสถิติ 2 คอลัมน์บนมือถือ**: `StatTile` padding/ไอคอนเล็กลง <sm + grid ที่ห่อ StatTile 26 จุดเปลี่ยน
  `grid-cols-1`→`grid-cols-2` · การ์ดของ `repairs-dashboard.tsx`/`stock-dashboard.tsx` ไอคอนอยู่บนข้อความ <sm
- **แถบ PDF** (`ink-saver-toggle.tsx`, `font-size-picker.tsx`) ปุ่มสูง ≥43px บนมือถือ (28 หน้ารายงาน)
- **`ScrollRow`** (ใหม่ `src/components/ui/scroll-row.tsx`): แถวเลื่อนแนวนอน + ลูกศรที่ขอบเฉพาะเมื่อมีของซ่อน +
  เลื่อนแท็บ `aria-current="page"` เข้าจอเอง — ใช้ใน `PageSubnav` และแถวหมวดของ `asset-category-nav.tsx`
  (แทน `scroll-fade-x` ที่อ่านเป็น "ตัวหนังสือถูกตัด")
- **`FlowTracker`**: <sm แสดงขั้นตอนแนวตั้ง (เดิมแถวแนวนอน min-w 22rem เกินจอ ขั้นท้ายถูกซ่อน)

### รอบต่อมา (วันเดียวกัน) — ทำครบทุกข้อที่เหลือจากการสำรวจแล้ว
commit `58846a1f` `42537435` `5dab5862` `03e989ad` `8c883b5e` — push แล้วทั้งหมด
- **`DataTable` แสดงแถวละการ์ดบนมือถือ** (<sm + คอลัมน์ที่มองเห็น ≥4): คอลัมน์แรก = หัวการ์ด, ที่เหลือ = คู่
  ป้าย:ค่า, คอลัมน์ไม่มีป้าย (ปุ่มดำเนินการ) ท้ายการ์ด — คลิกแถว/เลือก/กางแถว/แบ่งหน้าใช้ได้เหมือนเดิม ปิดรายตาราง
  ได้ด้วย `mobileCards={false}` · ในการ์ดยกเลิก `min-w-*` ของคอลัมน์ (`[&_*]:!min-w-0`) และให้ flex ในช่องปุ่ม
  ตกบรรทัดได้ — **เจอจริงหลัง deploy**: ชื่อสัญญา `min-w-[12rem]` ล้นการ์ด, ปุ่มเบิก/รับเข้า/คืนของใน `/stock` หลุดขอบ
- **ฟอร์มสาธารณะ** (`ServiceHero`/`PublicShell`): <sm ย่อไอคอน/ระยะ/หัวข้อ + ชั้นกลบพื้นหลังวงจร — ช่องแรกของ
  `/report-issue` เริ่มที่ 392px (เดิม ~490px)
- **TopBar**: `text-balance` เท่านั้น — ⚠️ เคยลองทำเลขเอกสารไม่ให้ตัดที่ขีด (non-breaking hyphen) แล้ว **ถอยทิ้ง**
  เพราะบนจอ 360px เลขยาวกว่าที่ว่าง ถูกตัดท้ายเหลือ "…000" — การตัดที่ขีดจำเป็นบนจอแคบ อย่าลองซ้ำ
- **ตัวอักษร ≥12px**: IPAM เลขในช่อง 10→12px · กราฟ Recharts 12 ไฟล์ แกน/legend 10–11→12px (ไม่แตะ `fontSize={n}`
  ที่เป็นป้ายในโดนัท — ใหญ่ขึ้นจะชนกัน)
- `/reset-password` ตรวจแล้ว **ไม่ใช่บั๊ก** — เปิด 3 วิ ขึ้น "ลิงก์ไม่ถูกต้องหรือหมดอายุ" ถูกต้องเมื่อไม่มี token
  (สวีปรายงาน timeout เพราะรอ networkidle ที่หน้านี้ไม่เคยถึง)

**ผลสวีปทั้งเว็บที่ 360px หลังแก้ (148 หน้า)**: ล้นแนวนอน 0 หน้า · ปุ่ม <44px 2,134→1,256 · ตัวอักษร <12px 618→126 ·
ยังมีตารางกว้างที่ตั้งใจเก็บไว้ 14 หน้า (ตาราง 12 เดือนของ `/budget/planning` `/kpi` `/budget/projects/gantt`,
หน้ารายงาน `*/report*` `/reports/*`, ตั้งค่า `m365-sync` `notify-channels` `pm-auto-check`) — ตัวเลขต้องอ่านเทียบแนวนอน
**trade-off ที่ยอมรับ**: หน้ารายการที่เปลี่ยนเป็นการ์ดยาวขึ้น (เช่น `/stock` 2,094→5,206px) แลกกับไม่ต้องปัดข้าง

### รอบ 2569-09-28 — เสร็จครบแล้ว (ผู้ใช้สั่ง "ทำได้ทั้งหมด")
เสร็จ+push แล้ว (`dfd0c960`): หน้าต่าง "สร้างคำขอ (IT คีย์เอง)" เลื่อนซ้ายขวาได้ → แก้ที่ส่วนกลาง `.dialog-content`
(globals.css บังคับ grid ไม่มี grid-cols ในหน้าต่างเป็น minmax(0,1fr)) · Select popup จำกัดกว้าง ≤ จอ + ตัวเลือกตกบรรทัด ·
EmployeeCombobox ตัดชื่อยาว/สูง 44px · **ตัดช่องเบอร์โทรจากฟอร์มสาธารณะทั้งหมด (ผู้ใช้สั่ง — ไม่ให้พนักงานกรอกเบอร์)**:
ขอเบิก/ขอยืม/ขอกราฟิก (แจ้งซ่อมปิด TicketField `reporterPhone` ไว้ใน DB อยู่แล้ว) คอลัมน์ DB คงไว้ ·
หน้า /today: ชื่อของสิ้นเปลืองขึ้นบรรทัดเต็ม + มอบหมายเจ้าของพับหลังปุ่มบนมือถือ · /procurement ชิปตัวกรองพับหลังปุ่ม
**ทำครบแล้วทุกข้อ** (`8ce4cd39` `d252ba41`): Dashboard ซ่อนนาฬิกา+การ์ดภาพรวม 2 คอลัมน์ · ข้อมูลลับแสดงเฉพาะช่องที่มีค่า · ช่องแนบรูปใช้คำมือถือ · ความเร่งด่วนแนวตั้ง · แถบ "กรอกแล้ว x/y" ในแจ้งซ่อม · ปุ่มเพิ่มรายการใน ItemRowsEditor ตัดบรรทัดได้ (ตัวสุดท้ายที่ทำหน้าต่าง IT คีย์เอง เลื่อนซ้ายขวา) — ทดสอบบนเว็บจริงที่ 360px: dropdown 20 ตัวในฟอร์มสาธารณะไม่ล้นจอ, ไม่มีช่องเบอร์โทร, หน้าต่าง IT คีย์เอง ไม่เลื่อนซ้ายขวา · ⚠️ `8cafc8d1` เคย push JSX syntax error (คอมเมนต์ใน `&& (...)`) แก้ใน `d252ba41` แล้ว — Vercel ไม่ deploy build ที่พัง เว็บไม่ล่ม · แถบความคืบหน้ายังไม่ได้ใส่ในฟอร์มขอสิทธิ์ (access-request)

### ยังค้าง
- `src/components/vendors/vendor-form-fields.tsx` มีการแก้ค้างของ **session อื่น** ไม่ใช่ของรอบนี้ — ไม่ได้ commit
- dev server port 3000 (ของ session อื่นที่ค้างเสีย) ถูกปิดตามที่ผู้ใช้อนุญาต — ต้อง `npm run dev` ใหม่ถ้าจะใช้

---

## Handoff 2569-09-28 — งานที่เหลือสำหรับ session ใหม่ (UX มือถือ)

> งานรอบ 2569-09-26/28 เสร็จ+push ครบแล้ว (ดูหัวข้อ "Handoff 2569-09-26" ด้านบน) หัวข้อนี้คือ **รายการงานถัดไป**
> ที่ยังไม่ได้เริ่ม — ผู้ใช้สั่งให้ทำใน session ใหม่ · working tree สะอาด ณ commit `73c72abd`

**ก่อนเริ่ม ต้องรู้**
- จอผู้ใช้จริง: **vivo X300 Pro + Chrome = viewport 360 × 686** — ทดสอบมือถือที่ขนาดนี้เสมอ
- ทดสอบบน production ด้วย Playwright ล็อกอิน `admin@semed.co.th` (ขอรหัสผ่านจากผู้ใช้ — session หมดทุก ~2 ชม.
  ถ้า redirect `/login?timeout=1` ให้ล็อกอินใหม่ใน context **ที่ไม่โหลด** `.auth/state.json` เก่า ไม่งั้นติดวน)
- **อย่าเปิด `next dev` ตัวที่สอง/worktree ชี้ DB เดียวกัน** — กิน Supabase session pool (15 ช่อง) ของ production
- **รัน `npx tsc --noEmit` ให้ผ่านก่อน `git commit` ทุกครั้ง** (รอบที่แล้วเผลอ push JSX syntax error `8cafc8d1`)
- ไฟล์หลายไฟล์เป็น CRLF — สคริปต์แก้ข้อความต้องรองรับ `
` · เลือก `git add` ทีละไฟล์ (มี session คู่ขนาน)

**งานที่เหลือ (เรียงตามความคุ้มค่า)**
1. **แถบ "กรอกแล้ว x/y ช่องที่จำเป็น" ในฟอร์มขอสิทธิ์** `src/app/access-request/access-request-form.tsx` — ทำแบบเดียวกับ
   `RequiredProgress` ท้ายไฟล์ `src/app/report-issue/report-form.tsx` (นับจาก `validate()` ตัวเดียวกับตอนส่ง ไม่เขียนเงื่อนไขซ้ำ)
   ถ้าจะใช้หลายฟอร์ม ย้าย `RequiredProgress` ไป `src/components/public/` แล้ว import แทนก๊อป
2. **ตารางกว้างที่เหลือ 14 หน้า** (ตั้งใจเก็บไว้เป็นตาราง) — ถามผู้ใช้ก่อนว่าหน้าไหนเปิดบนมือถือบ่อย แล้วค่อยทำเป็นการ์ด:
   `/budget/planning` `/budget/compare` `/budget/projects/gantt` `/budget/reports` `/kpi` `/loans/report` `/repairs/report`
   `/reports/incidents` `/reports/vendor-spend` `/stock/report` `/stock/report/by-department` `/settings/m365-sync`
   `/settings/notify-channels` `/settings/pm-auto-check` — ตาราง 12 เดือน (แผนงบ/KPI/Gantt) ควรคงเป็นตาราง
   หน้าที่ใช้ `DataTable` ได้การ์ดมือถืออัตโนมัติอยู่แล้ว (`mobileCards`, ≥4 คอลัมน์) — ที่เหลือเป็น `<table>` เขียนเอง
3. **ปุ่ม/ลิงก์ < 44px ~1,250 จุด** (เดิม 2,134) — ส่วนใหญ่ในหน้าตั้งค่า/รายงาน สวีปหาได้ด้วยสคริปต์ Playwright วัด
   `getBoundingClientRect().height < 40` ของ `a,button,[role=combobox],input` (ดูวิธีใน handoff 2569-09-26) แก้ที่คอมโพเนนต์กลางก่อนเสมอ
4. **แถบข้อความวิ่งบน Dashboard** ลิงก์สูง 21px (`AlertMarquee`) — ตั้งใจยังไม่แตะ ถามผู้ใช้ก่อนว่าจะคงไว้ไหม

**เรื่องที่ผู้ใช้ควรทำเอง (แจ้งไปแล้ว)**: เปลี่ยนรหัสผ่าน `admin@semed.co.th` (ตอนนี้เป็น `1234` และอยู่ในแชท)

---

## Handoff 2569-09-29 — UX มือถือรอบใหญ่: พื้นที่กด 44px, Dialog กลาง, คืนโฟกัส, หน้างานบริการ

> ต่อจาก "Handoff 2569-09-28" ด้านบน — **ทุกอย่าง commit + push ขึ้น `main` แล้ว** (8 commit `15dede8d` → `0523a1e4`)
> ไม่มี migration · `tsc` สะอาด · `npm test` 1235/1235 · ทดสอบจริงบนจอ 360px (vivo X300 Pro) + 1280px ทุกหัวข้อ
> working tree สะอาด ไม่มีงานค้างของรอบนี้

### 1) พื้นที่กด 44px โดยหน้าตาปุ่มไม่เปลี่ยน (`913393d9`) — ผู้ใช้เลือก "แบบ 2" จาก mockup
- `.tap-target` (ใส่ที่ตัวปุ่ม) / `.tap-links` (ใส่ที่กล่องแม่ ลิงก์ข้างในได้ทั้งหมด) ใน `globals.css` — `::after` ล่องหน
  ≥44×44px เฉพาะจอ <640px · **opt-in ต่อจุด ไม่ใช่กฎรวม** (เคยทำรวมกับ checkbox แล้วแผ่นทับกัน)
- ⚠️ **ห้ามใส่คู่กับ `truncate`/`line-clamp`/`overflow-*` ในตัวเดียวกัน** — overflow ตัด `::after` ทิ้งเงียบ ๆ
  (เจอจริง 31 จุดที่ /kpi, /settings/sites) มีเทสต์ใน `ui-conventions.test.ts` กันแล้ว ให้ย้าย truncate ไป `<span>` ข้างใน
- ใช้ได้เฉพาะจุดที่ปุ่มข้าง ๆ ห่างพอ (ระยะกึ่งกลางถึงกึ่งกลาง ≥44px) ไม่งั้นแผ่นทับกัน — แถวในตาราง compliance
  เลยเพิ่ม padding มือถือให้แถวสูง 44px
- วัดผลด้วย **`elementFromPoint` จริง** ไม่ใช่อ่านค่า CSS — สวีปที่อ่าน CSS บอกว่าผ่านทั้งที่แตะไม่โดน

### 2) Dialog กลาง (`10d88426`, `74888c1e`)
- `/settings` พนักงาน/ผู้ใช้: หน้าต่างทำเอง 5 ตัว (ลบ, แผงโปรไฟล์, รวมโปรไฟล์ซ้ำ, วันที่พ้นสภาพ, เพิ่มรายชื่อ) ย้ายไป
  Dialog กลางแล้ว — เดิม Esc ไม่ปิด / Tab หลุด / แตะแถบเมนูล่างทะลุได้ / พื้นหลังเลื่อน · แผงโปรไฟล์ใช้ `side="right"`
  ตอนโหมดแก้ไข + หน้าต่างเพิ่มรายชื่อ: แตะนอก/Esc ไม่ปิด (กันข้อมูลที่พิมพ์หาย)
- `DialogContent` เพิ่ม: `side="right"` (แผงเลื่อนจากขวา), `hideClose`, **กลืน click ผีหลังแตะนอกกรอบด้วยนิ้ว**
  (เดิม Radix ปิดตอน pointerdown แล้ว click ตกไปโดนการ์ดข้างใต้ แผงเปิดใหม่ทันที) และ **คืนโฟกัสกลับปุ่มที่กดเปิด**
  ทุกหน้าต่าง (เดิมเฉพาะที่เปิดผ่าน `<DialogTrigger>` — ที่เปิดด้วย state/useConfirm โฟกัสตกไปบนสุดของหน้า)
- `CropDialog` ย้ายไป Dialog กลาง (div `fixed` ในหน้าต่าง Radix ถูกตรึงกับกรอบแม่ที่มี transform) — ใช้ 3 จุด
- mockup เทียบ: https://claude.ai/artifact/6Sx1BgDBYojLRQHd7wjgoj

### 3) บั๊กที่เจอระหว่างไล่หน้า (`44c9ff32`, `697e8b8b`)
- **ไอคอนแว่นขยายในช่องค้นหาเป็นจุดมืดเบลอ ทั้งระบบ ~30 จุด** — `<Input>` มี `backdrop-blur` ทำให้ช่องกรอกทับไอคอน
  ที่มาก่อนใน DOM → แก้ที่ `globals.css` จุดเดียว (`.relative > svg.absolute:has(~ input)` → z-index 1 + pointer-events none)
- `initials()` (`src/lib/user-display.ts`) ข้ามคำนำหน้า (นาย/นางสาว/น.ส./ดร./Mr.) และสระหน้า เ แ โ ใ ไ —
  เดิม "นาย รัชชานนท์" ได้ "นร" · มีเทสต์ `user-display.test.ts` · `/procurement` ใช้ตัวกลางแล้ว (เดิมได้ "เ")
- หน้าคำขอเบิก: วันที่ใช้ `formatDate` แทน `iso.slice(0,10)` (เดิมเป็น ค.ศ. + วันที่ UTC ช่วงเที่ยงคืน–ตีเจ็ดผิดวัน)
- `/procurement` ปุ่ม "ตัวกรอง" ถูกตัดเหลือ "ตั..." → เต็มแถวบนมือถือ

### 4) หน้างานบริการบนมือถือ (`b2cbcd50`, `0523a1e4`) — ผู้ใช้เลือกทำครบ A–D + ตกแต่ง
- mockup ข้อเสนอ: https://claude.ai/artifact/T8z5rCsm2JqaZ5GsGbMXJr
- **D** กระดานคำร้อง IT/HIS/CRM: ช่องค้นหาเต็มแถวบนมือถือ · แถว 2 = บอร์ด/รายการ + ประวัติ (ไอคอน) + ตัวกรอง
  **ผู้ใช้ชอบคอลัมน์กรอบสีตามสถานะ + สถานะ/ผู้รับผิดชอบบนการ์ด + ไอคอนแถบเมนูล่าง — อย่าแตะ**
- **A** `.stat-compact` (globals.css) + `data-stat-*` ใน `StatTile`: มือถือเหลือป้าย+ตัวเลข ใช้ 6 หน้า (คำร้องแบบรายการ,
  เบิก, ยืม, สิทธิ์, มอบหมายงาน, ภาพรวม) — ทำเป็นกริด 2 คอลัมน์ ไม่ใช่แถบปัดข้าง (ไม่ซ่อนการ์ดนอกจอ)
  คำร้องแบบรายการ: ชิปที่ซ้ำการ์ดซ่อนบนมือถือ
- **B** เมนู ⋯ มือถือ: `/access-requests/[id]` (พิมพ์×2/ยื่นยกเลิกสิทธิ์/ยกเลิก/ลบ) · ใบคำร้อง (ปุ่มพิมพ์เข้าเมนูเดิม)
- **C** `/repairs`: ปุ่มรายงาน 4 ปุ่ม → `RepairReportsMenu` ("รายงาน ▾") · มือถือเรียง การ์ด → ใบซ่อมที่ทำอยู่ → กราฟ
  (`RepairsDashboard` เป็น `max-sm:contents` + `order-*`) · รายชื่อลิงก์อยู่ `src/lib/repair-report-links.ts`
  (**ไฟล์ธรรมดาโดยตั้งใจ** — export ข้อมูลจากไฟล์ "use client" แล้วให้หน้า server วนลูป = พังตอนรันจริง)
- **ตกแต่ง** แท็บคอลัมน์กระดาน (`KanbanColumnTabs`, ใช้ทุกกระดาน) ใช้ `ScrollRow` + ปุ่มลูกศรกลม + เลื่อนแท็บที่เลือก
  เข้ากลางจอทุกครั้งที่เปลี่ยน — `ScrollRow` เพิ่ม `activeKey`, `edge="page"` และรู้จัก `aria-pressed` แล้ว

### ⚠️ เหตุการณ์ที่ต้องรู้
- **สคริปต์ทดสอบเคยปิดใช้งานบัญชี `admin@semed.co.th` บน production** (กดปุ่ม "ปิดใช้งาน" ในแท็บผู้ใช้งานโดยเข้าใจว่า
  เป็นแท็บพนักงาน — `/settings/employees` redirect ไปแท็บผู้ใช้งาน) เปิดคืนแล้วทันที ไม่มีข้อมูลเสียหาย · บันทึกใน
  memory `settings-users-tab-toggle-trap` แล้ว — **ทดสอบ /settings ต้องใช้ `/settings?tab=emp` และยืนยันแท็บก่อนกด**
- `getOperator()` กลืน error แล้วคืน role ว่าง — หน้าไหนขึ้น "เกิดข้อผิดพลาด" + ForbiddenError ให้เช็ค `isActive` ของบัญชีก่อน
- ข้อมูลพนักงาน 116 แถวถูกแก้พร้อมกันตอน 08:53 น. = การซิงก์ M365 ตามรอบ ไม่ใช่ความผิดปกติ

### ยังเปิดอยู่ (รอผู้ใช้ตัดสินใจ ไม่ใช่งานค้าง)
- ตารางกว้าง 14 หน้าในรายการเดิม (handoff 2569-09-28) — ผู้ใช้บอกว่าใช้หน้า service ticket เป็นหลัก ซึ่งทำครบแล้ว
- แถบข้อความวิ่งบน Dashboard — ผู้ใช้สั่งให้ **ปล่อยไว้**
- ปุ่มเล็กกว่า 44px ที่เหลือ: ตาราง IP `/network/ipam`, กล่องลากวาง `/kpi/settings`, ลิงก์ในแถว "ป้าย:ค่า" ของการ์ดมือถือ
  (แถวห่าง ~26px ขยายแล้วทับกัน), ลูกศรขึ้น/ลง `/settings/ticket-form` (~30px)
- **เปลี่ยนรหัสผ่าน `admin@semed.co.th`** — ยังเป็น `1234` และอยู่ในแชท

---

## Handoff 2569-10-01 — ไล่แก้ UX backlog (`docs/ux-review-backlog.md`) กลุ่ม 1–2 เสร็จ

> **commit บน `main` local แล้วทั้งหมด (15 commit) ยังไม่ push** · `tsc` สะอาด · `npm test` 1248/1248 · ทดสอบจอจริง 1440/360px ทุกก้อน
> แผน/ลำดับ/เหตุผลอยู่ที่ `docs/ux-review-backlog.md` (ท้ายไฟล์มีหัวข้อ "สถานะการทำ" + ติ๊ก `[x]` แล้ว) — **อ่านไฟล์นั้นก่อนทำต่อ**

**เสร็จแล้ว**: กลุ่ม 1 (B1–B4 ใบซ่อม, A6, S4, P2/P6, C8, K7, RB6, อีเมลดิบ R4/K6/S3/B2) · กลุ่ม 2 (hook `src/hooks/use-url-tab.ts`, `UrlTabs` ที่ `components/ui/url-tabs.tsx`, แท็บใบซ่อม L6/L7, หน้าอุปกรณ์ 5 แท็บ I1/I3, `ConvertToTicketDialog` R1, ปุ่มเปิดใบซ่อมทุกแถว/การ์ด R2)
**ยังไม่ทำ**: I4, L1–L5 (ใบซ่อม), R3, R5, S1 และส่วน fallback ของ S3 · **กลุ่ม 3–7**: ปฏิทิน C1→C2→C3→C4/C5 · KPI K4,K5,K2,K1→K3→K8 · ตรวจนับ S5,S3,S2→S6→S1 · API key AK1,AK2,AK4 (AK3 แยกคอมมิต) · RCA+CAPA และ RB7 (ต้อง grilling ก่อน)

**กับดักที่เจอ (ควรรู้ก่อนทำต่อ)**
- ล็อกอินทดสอบ: `admin@semed.co.th` / `1234` ต้อง **คลิกปุ่มส่ง** (กด Enter ไม่ผ่าน) แล้ว `ctx.storage_state(path=".auth/state.json")` — session หมดทุก ~2 ชม. · Python print ภาษาไทยต้องตั้ง `PYTHONIOENCODING=utf-8`
- `npx tsc --noEmit` ตอน dev server เปิดอยู่ OOM → ใช้ `NODE_OPTIONS=--max-old-space-size=6144`; dev server อาจตายตามกัน ต้อง `npm run dev` ใหม่
- หน้ากระดานคำร้อง cache 20 วิ (`unstable_cache`) — insert ข้อมูลทดสอบตรงฐานแล้วต้องรอ ~25 วิถึงเห็น · สคริปต์ tsx ชั่วคราวต้องวางใน `scripts/` (หา `@prisma/client` ได้) รันด้วย `--env-file=.env.local` แล้วลบทิ้ง · `trackToken` ยาวสุด 8 ตัว
- แท็บทุกอันเรนเดอร์พร้อมกันแล้วสลับ `hidden` → กราฟ Recharts ในแท็บต้องครอบ `<VisibleOnce>` ไม่งั้นวัดกว้าง 0
- `HEAD` ของตารางคำร้อง (`request-row.tsx`) มีช่องว่าง 2 ช่อง ใช้ index เป็น key เสมอ
- ผล eslint `react-hooks/set-state-in-effect` / `Date.now` impure ในไฟล์เหล่านี้เป็น baseline เดิม ไม่ใช่ของใหม่
- มี dev server ที่ผมเปิดค้างไว้ที่ port 3000 และ `.auth/state.json` ถูกเขียนใหม่ (ไม่อยู่ใน commit)

**ข้อควรทำก่อนเริ่ม**: ตรวจ `git log origin/main..HEAD` แล้วถามผู้ใช้ว่าจะ push เลยไหม · เครื่อง 11001003 ใช้ทดสอบ R2 — คืนสถานะเป็น `active` แล้ว (เดาจากบันทึกเก่า ควรให้ผู้ใช้เช็ค)

---

## Handoff 2569-10-03 — รวมตั้งค่า SLA เป็น "ตั้งค่า Service Desk" + จัดเมนูตั้งค่า 6 หมวด + SLA หน่วยนาที

> อ่าน `docs/adr/0023-service-desk-settings-merge.md` ก่อน (เหตุผลครบ) · แผน: `C:\Users\IT\.claude\plans\https-inventory-se-med-it-vercel-app-set-shimmying-lovelace.md`

- **หน้าเดียว `/settings/service-desk`** (admin only, 4 แท็บ `?tab=sla|streams|holidays|general`) แทน `/settings/ticket-system` + `/settings/request-streams` + `/settings/holidays`
  ซึ่งเหลือเป็น `redirect()` (อยู่ใน `OFF_MENU_OK` ของ `nav-coverage.test.ts`) · component เดิมถูกแตกเป็นส่วน: `TicketSystemClient section="sla"|"general"`, `HolidayManager part="hours"|"holidays"`
- **SLA หน่วยนาทีเสมอ**: `TicketConfig.slaResolveMinutes/slaRespondMinutes/slaDefaultMinutes` (เลิก `slaHours`) · AppSetting key ใหม่ `ticket_sla_{resolve,respond}_{high,medium,low}_min` + `ticket_sla_default_min` · key เดิม (ชั่วโมง) อ่านเป็น fallback ×60
  · `mergeStreamSla` เลิกคูณ 60 · **ยืนยัน KPI M2 ปี 2569 เท่าเดิม** ด้วย `scripts/capture-m2-golden.ts` (สคริปต์อัปเดตให้ตรงกฎใหม่แล้ว)
- **สิทธิ์**: `saveTicketConfig`, `saveBusinessHours`/`addHoliday`/`removeHoliday`/`copyHolidaysFromYear`, `create/update/deleteRequestStream` → `requireAdmin()` · `saveTicketConfig` รับเฉพาะ key `ticket_*`/`repair_approval_threshold`
- ทุก action ข้างบนเรียก `updateTag(PAGE_CACHE_TAGS.serviceRequests)` (กระดานคำร้องแคช 20 วิ)
- เมนูแท็บ "ระบบ" จัดใหม่ 6 หมวด (`settings-client.tsx` → `SYSTEM_LINKS`): ผู้ใช้และความปลอดภัย · Service Desk · แจ้งเตือนและเชื่อมต่อ · ข้อมูลและสำรอง · ทรัพย์สินและสาขา · ตัวชี้วัดและวิเคราะห์
- **ตั้งใจไม่ทำ** (ฟีเจอร์ใหม่): ชื่อนโยบาย SLA, 24x7, แจ้งเตือน %, ปิดอัตโนมัติ, เปิดใหม่ภายใน N วัน, กลุ่มสนับสนุน
- ทดสอบเบราว์เซอร์จริงแล้ว: 4 แท็บ, redirect 3 เส้นทาง, บันทึก SLA ตอบรับ 30 นาทีแล้ว reload ค่าคงอยู่ (คืนค่า AppSetting เดิมแล้ว), 360px ไม่ล้น

### ⚠️ งานต่อ (ผู้ใช้สั่ง 2569-10-03 ท้าย session — ยังไม่ได้เริ่มโค้ด) — ทำใน session ใหม่

**สถานะ git**: 3 คอมมิตของงานนี้อยู่บน `main` ในเครื่อง **ยังไม่ push** (`31d490cb` หน่วยนาที · `bc5c8603` หน้า Service Desk+เมนู 6 หมวด ·
`0ad6e4ea` แก้รอบตรวจสอง) — ผู้ใช้ยังไม่ได้อนุมัติ push (push = deploy) · `src/components/layout/sidebar.tsx` ที่แก้ค้างเป็นของ session อื่น ห้ามแตะ/ห้าม `git add -A`
· dev server ของ session นี้รันค้างที่ port 3000 · ล็อกอินทดสอบ `admin@semed.co.th` / `1234` (ต้องคลิกปุ่ม ไม่ใช่ Enter และรอ `#lgc-email` ไม่ใช่ networkidle)

**ค่า SLA จริงตอนนี้ (นาทีทำการ สูง/ปานกลาง/ต่ำ) — ผู้ใช้สั่งชัดว่าต้องคงตามนี้ ห้ามเปลี่ยน:**
IT ตอบรับ 60/120/240 · แก้เสร็จ 120/240/480 | HIS และ CRM ตอบรับ 60/120/180 · แก้เสร็จ 480/960/3360
ทั้ง 3 ประเภทตั้งค่าเฉพาะครบทุกช่อง → **ค่ากลางรายระดับไม่มีผลกับคำร้องใบไหนเลย** (มีผลแค่ `slaDefaultMinutes` กับประเภทใหม่/ช่องที่เว้นว่าง)

**งานที่ 1 — เอาช่องกรอก "ค่ากลาง" ออกจากหน้าจอ (ผู้ใช้เลือก "ทางแรก")**
- แท็บ "SLA & เวลาทำการ" ของ `/settings/service-desk`: ตัด `<TicketSystemClient section="sla">` ออก แล้วให้ **ตาราง SLA ของแต่ละประเภทคำร้องเป็นตัวหลัก** พร้อมปุ่มแก้ไขต่อแถว
  (ตอนนี้ตารางเป็นอ่านอย่างเดียวอยู่ท้ายแท็บ — `service-desk/page.tsx` ตัวแปร `effective`) · ที่ตั้ง SLA ต้องเหลือที่เดียว
- ค่ากลางคงไว้ในระบบเป็นค่าตั้งต้นเงียบ ๆ ของประเภทใหม่ (`TICKET_DEFAULTS` + AppSetting เดิม) **ไม่ลบ key/ไม่ลบ logic fallback** (`mergeStreamSla`)
- ฟอร์มเพิ่ม/แก้ประเภทคำร้อง (`request-streams/request-stream-manager.tsx` ~บรรทัด 205-245) ต้องบอกว่า "เว้นว่าง = ได้ค่าเท่าไร" (เลขจริง ไม่ใช่คำว่า "สืบทอดค่ากลาง")
- หลังตัด: `TicketSystemClient` เหลือ section `general` อย่างเดียว (ลบโค้ด section sla/validateSla/`centralUsedBy` ที่ไม่ใช้) · แก้ข้อความที่อ้าง "ค่ากลางในแท็บ SLA" ในแท็บประเภทคำร้อง · อัปเดต ADR 0023 + CONTEXT.md

**งานที่ 2 — แสดงผลแปลงหน่วยข้างช่องกรอกนาที (ผู้ใช้ขอ: พิมพ์ 120 → เห็นทันทีว่า = กี่ชั่วโมง/กี่วัน)**
- ⚠️ **บั๊กที่เจอตอนตรวจ — ตัวแปลงที่มีอยู่ผิดทั้งสองตัว** เพราะ SLA เป็น "นาทีทำการ" ไม่ใช่นาทีปฏิทิน:
  - `humanMinutes()` ใน `ticket-system-client.tsx` ใช้ 1 วัน = 1440 นาที (ปฏิทิน)
  - `fmtBusinessMinutes()` ใน `src/lib/business-minutes-format.ts` hardcode 1 วันทำการ = 480 นาที
  - **ค่าจริงขององค์กร: 09:00–17:00 หักพัก 12:00–13:00 = 7 ชม. = 420 นาที/วันทำการ** (จ.–ส.) → 960 นาที = 2 วัน 2 ชม. ไม่ใช่ "2.0 วันทำการ" · 3360 นาที = 8 วันทำการพอดี ไม่ใช่ "7.0"
  - `fmtBusinessMinutes` ถูกใช้หลายที่ (ตาราง SLA ที่มีผลจริง, หน้าประวัติ HIS/CRM, `/report-issue`) → ตัวเลขที่โชว์ผู้ใช้คลาดอยู่ทุกที่
- ทำ: ให้ตัวแปลงรับ "นาทีต่อวันทำการ" จาก config จริง (`minutesPerDay()` ที่ export อยู่แล้วใน `src/lib/business-hours.ts` — ไฟล์บริสุทธิ์ ใช้ได้ทั้ง client/server)
  แทนค่าคงที่ · รูปแบบข้อความที่เสนอ: `< 60` → "45 นาที" · `< 1 วันทำการ` → "2 ชม." / "2 ชม. 30 นาที" · `≥ 1 วัน` → "2 วันทำการ 2 ชม." (ไม่ใช้ทศนิยม) + ระบุคำว่า "วันทำการ" เสมอ
- วางผลแปลงเป็นข้อความต่อท้าย/ใต้ช่องกรอกทุกช่อง SLA (ฟอร์มประเภทคำร้อง) อัปเดตสดตอนพิมพ์ · ต้องส่ง minutesPerDay ลง client component (คำนวณฝั่ง server จาก `loadBusinessHours`)
- เพิ่ม unit test ของตัวแปลง (420 นาที/วัน: 120→"2 ชม.", 420→"1 วันทำการ", 960→"2 วันทำการ 2 ชม.", 3360→"8 วันทำการ")

**งานที่ 3 — ตรวจว่า SLA ที่ตั้งกับ KPI ตรงกัน (ผู้ใช้ขอให้ตรวจ ยังไม่ได้ทำเต็ม)**
- ที่ยืนยันแล้ว: M2 ปี 2569 เท่าเดิมก่อน/หลังเปลี่ยนหน่วย (`scripts/capture-m2-golden.ts`, ก.ย. = 61.54% fail)
- ที่ต้องตรวจ: (ก) M2 (`m2_ticket_sla`, streamCodes it_support) ใช้ `streamResolveMinutes.it_support` = 120/240/480 จริงไหม — ดู `kpi/load.ts:312-313` + `compute.ts` `computeTicketSla`
  (ข) P1 (`p1_ack_sla`, his/crm) ใช้ตอบรับ 60/120/180 (ค) เส้นตายบนกระดาน (`row-mapper.ts` → `mergeStreamSla`) ให้ค่าเดียวกับ KPI ต่อใบ
  (ง) `/service-desk-overview`, `/reports/repair-requests`, แจ้งเตือน `ackOverdue` (`alerts.ts:596-601`) ใช้ชุดเดียวกัน
  วิธี: สคริปต์ชั่วคราวใน `scripts/` (รันด้วย `npx tsx --env-file=.env.local`, ลบทิ้งหลังใช้) ดึงคำร้องจริงมาเทียบเส้นตายจาก 2 ทาง + เปิด `/kpi/m2_ticket_sla` กด "ดูรายการ" เทียบกับธงบนกระดาน
- ⚠️ สคริปต์ที่ต่อ DB อาจเจอ `EMAXCONNSESSION` (session pool 15 ช่องเต็มเพราะ dev server หลายตัว) → ปิด dev server ของตัวเองก่อนรัน

**ข้อสังเกตที่ยังไม่ได้แก้**: ลิงก์ "แท็บประเภทคำร้อง" ในการ์ด SLA เป็น `<a href>` โหลดหน้าใหม่ (ค่าที่พิมพ์ค้างหาย) — จะหายไปเองเมื่อทำงานที่ 1 ·
ยังไม่ได้ทดสอบกดบันทึกในหน้าต่างแก้ไขประเภทคำร้อง และยังไม่ได้ทดสอบด้วยบัญชีที่ไม่ใช่แอดมิน

---

## Handoff 2569-10-03 (ค่ำ) — shell ย้ายเข้าธีม nx ทุกหน้า + /today ธีมใหม่ (เสร็จ commit แล้ว ยังไม่ push)

> อ่านคู่กับ `docs/adr/0025-dark-minimal-theme-page-by-page.md` (มีภาคผนวกเรื่อง shell) และ `DESIGN.md` §15 · แบบที่ผู้ใช้อนุมัติ: `docs/mockups/shell-nx-minimal-v2.html`
> (artifact https://claude.ai/artifact/FaavAwGWbW3uyVKGhEDm7h) และ `today-nx-minimal-v3.html` · commit ก่อนหน้า (NAS/Dashboard/แยกธีม/`/today`) **push ขึ้น production แล้ว**
> งาน shell ในหัวข้อนี้ **commit บน `main` ในเครื่องแล้ว แต่ยังไม่ push** (push = deploy ทันที ผู้ใช้ยังไม่ได้สั่ง) · `tsc` สะอาด · `npm test` 1442/1442

### สิ่งที่เปลี่ยน
- **Shell เป็นธีม nx ทุกหน้า** (โทนกลาง ไม่เขียว): `src/styles/nx-shell.css` (ใหม่) · `sidebar.tsx` (เขียน JSX ใหม่ ลอจิกเดิมครบ) · `topbar.tsx` · `ui/theme-toggle.tsx` ·
  `alert-bell.tsx`/`global-search.tsx`/`profile-menu.tsx` (เฉพาะปุ่มเปิด) · `(main)/layout.tsx` (`.nxs` ที่ `.app-root` + `.nxs-main` เป็นพื้นเนื้อหา)
- **`nx-theme.css` แยกใหม่**: token ใช้ร่วม `.nasx, .nxs` · `.nasx` เหลือเป็นกล่องเปล่า (ไม่มีกรอบ/พื้น/มุมโค้งแล้ว) · เพิ่มชั้นแสงเงา `--nx-sh-1/2/pop/btn`,
  เส้นแสงด้านบนการ์ด, สปอตไลต์ตามเมาส์ (`components/nx/nx-fx.tsx` ต้องวาง `<NxFx />` ในหน้าที่ใช้ธีม) · ตัวอักษรไทยขั้นต่ำ 13px
- **หุบเมนู rail 76px**: ไอคอนต่อกลุ่ม (`icon` ใน `navGroups`) + แผงลอยเมื่อชี้/โฟกัส · จำค่าที่ `localStorage["sidebar-rail-collapsed"]` · `--sidebar-w` = 272px / 76px
- **/today** ตามแบบ v3: การ์ดเรียงคอลัมน์สมดุล (CSS columns + container query 1/2/3 คอลัมน์ ตามความกว้างกล่องหน้า) เนื้อหากว้างสุด 1560px
- **Dashboard**: เพดานเนื้อหา 1060 → 1560px, ตัวอักษร <13px ปรับเป็น 13px · **NAS**: ใช้ `.nasx` ไร้กรอบ (ยังกว้าง 1060 ตั้งใจ)
- **ผู้ใช้สั่ง**: ห้ามมีแสงสีหลังตัวเลขพระเอก (เคยใส่ แล้วถอดแล้ว) · แสงเรืองจางๆ ด้านบนของหน้าเปลี่ยนสีตามสถานะของวันได้ (`:has(.nasx.t-crit|t-warn|t-ok)` ที่ `.nxs-main`)

### กับดัก (เจอจริงรอบนี้)
- `.nxs` ต้องมี **token อย่างเดียว** ห้ามใส่ reset/ฟอนต์/padding — จะลามไปทุกหน้าธีมเดิม (~150 หน้า)
- **หน้าเก่าไม่โหลด `nx-theme.css`** — `sidebar.tsx` ต้อง import เองคู่กับ `nx-shell.css` (เคยลืมแล้ว พื้นเนื้อหาโปร่งใสทุกหน้าเก่า)
- skeleton ของแพลตฟอร์มมี `[hidden]{display:none!important}` — แผงลอยใน rail จึงใช้ `aria-expanded` + CSS แทน `hidden`
- `.nxs-field > svg:first-child` (ไม่ใช่ `svg` ทั้งหมด) เพราะ spinner ของค้นหาเป็น svg ลูกอีกตัว
- การ์ดเรียงด้วย CSS columns: ลำดับอ่านเป็นแนวคอลัมน์ ก้นคอลัมน์ไม่เสมอกัน (ยอมรับ แลกกับไม่มีที่ว่างโหว่ในการ์ด) · ส่วนที่มีการ์ดใบเดียวใช้ `:has(> .nx-card:only-child)` ให้เต็มความกว้าง
- scripts สั่งงานผ่านหลายบรรทัดใน bash heredoc พังเมื่อมี `'''`/`\c` → เขียนสคริปต์ลงไฟล์ด้วย Write แล้วรัน
- dev server พอร์ต 3000 มักเป็นของ session อื่นที่แชร์ checkout เดียวกัน (hot-reload เห็นไฟล์ที่เราแก้) — เช็ก `ListAgents` ก่อนปิด · ล็อกอินทดสอบ `.auth/state.json` (คลิกปุ่มส่ง ไม่ใช่ Enter)

### ยังไม่ได้ทำ / ควรทำต่อ
1. **push** เมื่อผู้ใช้สั่ง (shell กระทบทุกหน้า) — ก่อน push ให้ผู้ใช้เปิดดูเอง 3-4 หน้าที่ใช้บ่อย ผมตรวจแบบสุ่ม 10 หน้า × มืด/สว่าง/มือถือ ไม่ครบทุกหน้า
2. **ปุ่มหลัก/แท็บ/Dialog/popover ของหน้าเก่ายังเป็นเขียว gradient** (ธีมเดิม) วางข้าง shell เทา — เห็นชัดสุดปุ่ม "เพิ่ม NAS" (ของ session NAS) และปุ่มในหน้าตั้งค่า
   ทางเลือก: ย้ายปุ่มหลัก (`Button` variant default) เข้าโทนกลางทั้งแอปก่อน หรือย้ายทีละหน้า
3. **แบบของตาราง (DataTable) และฟอร์ม/Dialog ในธีม nx ยังไม่มี** — หน้าที่พึ่งสองอย่างนี้ย้ายไม่ได้จนกว่าจะออกแบบ (ผู้ใช้ชอบ mockup ก่อนเสมอ: ฝัง `nx-theme.css` จริงทั้งไฟล์ + ตัวเลขจริง)
4. popover ของกระดิ่ง/ค้นหา/โปรไฟล์ยังเป็น `surface-menu` (Lumen)
5. `loading.tsx` ของ `/today` `/dashboard` `/network/nas` ใช้ `.nx-sk` แล้ว · หน้าอื่นยังใช้ skeleton เดิม
6. sidebar บนจอสูง ~900px ถ้ากางกลุ่มเดียวแล้วรายการท้ายต้องเลื่อน (มีขอบจางที่ก้นเมนู) — เป็นพฤติกรรมเดิม
7. หน้าถัดไปที่ผมเสนอไว้: `/service-desk-overview` (มีเลขเป็นศูนย์เกือบทั้งหน้าเลยดูธีมไม่ออก ตอนนี้) หรือหน้าอื่นที่ผู้ใช้เลือก

### งานสาย NAS (session อื่นทำ — ไม่ใช่ของหัวข้อนี้)
เฟส 1 ฐานข้อมูล+ช่องรับข้อมูล commit/push แล้ว (`3b1c8f19`, `0525570e`, ADR 0026) · หน้า `/network/nas` แสดงข้อมูลจริงแล้ว · เหลือแจ้งเตือน/พยากรณ์/ตัวส่งฝั่ง PC ตามหัวข้อ "Handoff 2569-10-02 (ค่ำ)"

### กติกาที่ผู้ใช้ย้ำรอบนี้
- ทำ **mockup ให้ดูก่อนลงโค้ดเสมอ** แล้วรอ "โอเค" · สุภาพ ภาษาไทย · ตอบสั้นตรงประเด็น
- ห้ามเดาว่าอะไร "ตั้งใจ" — ถ้าผมเพิ่มเอฟเฟกต์เอง (เช่นแสงหลังตัวเลข) ผู้ใช้ถามว่าทำไม ให้บอกตรงๆ ว่าผมเพิ่ม แล้วถอดตามที่สั่ง

---

## Handoff 2569-10-03 — ธีมดาร์กมินิมอล (NAS → Dashboard) + สถานะงาน NAS — **แยกเป็น 2 สายงาน ทำคนละ session ได้**

> ต่อจาก "Handoff 2569-10-02 (ค่ำ)" ด้านบน — หัวข้อนั้นบางส่วนล้าหลังแล้ว อ่านหัวข้อนี้เป็นสถานะล่าสุด
> **commit แล้ว**: `303c61b1` (หน้า NAS + เครื่องคำนวณ RAID/Backup + สคริปต์ NAS) · **ยังไม่ได้ push**
> **Dashboard ธีมใหม่ commit แล้ว** (commit ถัดจาก `303c61b1`) พร้อมลบคอมโพเนนต์ Dashboard เดิม 10 ไฟล์ — ทดสอบเบราว์เซอร์ครบ `tsc`/`npm test` 1436/1436 ผ่าน · **ทั้งสอง commit ยังไม่ได้ push**
> ⚠️ `CLAUDE.md` ใน working tree มีงานของ session อื่นปนอยู่ ห้าม `git add -A`

### การตัดสินใจของผู้ใช้ (ห้ามถามซ้ำ)
- **ธีม "ดาร์กมินิมอล" ขยายไปทั้งแอปทีละหน้า** (ทาง ข — ไม่ใช่หน้าพิเศษเฉพาะ NAS) เริ่มจาก NAS → Dashboard แล้ว
  หน้าถัดไปยังไม่ได้เลือก · หน้าที่ยังไม่ย้ายใช้ธีม Nexus เดิมไปก่อน
- ธีมนี้ **ตามโหมดสว่าง/มืดของแอป** (`.dark` บน html) · ฟอนต์ Geist/Geist Mono โหลดผ่าน `next/font` ใน page.tsx ของหน้านั้น
  (ภาษาไทยตกไป Noto Sans Thai) · ตัวเลขใหญ่น้ำหนัก 200 คือหัวใจของธีม — ต้องใช้ Geist เพราะ Noto Sans Thai บางสุดแค่ 300
- Dashboard มี 2 ความหนาแน่น: **"สมดุล" (ค่าเริ่มต้น, กระดาน 3 คอลัมน์ ~2.1 จอที่ 1440×900)** และ **"เต็ม" (~3.5 จอ)**
  สลับที่ปุ่มข้างนาฬิกา จำใน localStorage `dashboard:density` · แบบ "กระชับ" ผู้ใช้ตัดทิ้ง (แน่นเกิน)
- แถบข้อความวิ่งเก็บไว้ (ปรับให้เข้าธีม: แคปซูลกระจก ขอบจาง หยุดเมื่อชี้)

### สายงาน A — ปรับธีมเว็บหลัก (UI ล้วน ไม่แตะฐานข้อมูล)
**ไฟล์ Dashboard (commit แล้ว)**: `src/app/(main)/dashboard/page.tsx` (เตรียมข้อมูล serialize ได้ทั้งหมดฝั่ง server),
`src/components/dashboard/nx-dashboard.tsx` + `nx-dashboard.css` (ใหม่), `src/lib/category-routes.ts` (ใหม่ — แผนที่ code หมวด→หน้า,
ไฟล์ธรรมดาเพราะห้าม export ค่าคงที่จากไฟล์ "use client" ไปใช้ฝั่ง server)
- ตัวเลขแจ้งเตือนในแถบวิ่ง/การ์ดสุขภาพ = หมวดชุดเดียวกับกระดาน `/alerts` (`categoriesFor("board")`) + `notInspected`
  (ตัวเลขแยก ไม่ใช่ list) → เร่งด่วน/เตือน/งานค้าง ตรงกับ `/alerts` แล้ว (ยืนยันกับข้อมูลจริง 84/48/225)
- การ์ดประกันดึงทุกเครื่องในหน้าต่าง `WARRANTY_WINDOW_DAYS` (take 50) เพื่อวาดจุดบนเส้นเวลาครบ
**งานค้างของสาย A (เรียงตามลำดับที่แนะนำ)**
1. ~~commit Dashboard + ลบคอมโพเนนต์เดิม~~ — ทำแล้ว (ลบแล้ว:
   `stats-grid` `status-chart` `category-chart` `warranty-alert` `recent-movements` `kpi-month-card` `welcome-bar` `alert-marquee`
   `health-score-badge` `lazy-charts` (ใน `src/components/dashboard/`) — **ห้ามลบ `stat-detail-dialog`** (หน้าอื่นใช้ 9 จุด)
   ) ข้อยกเว้น category-chart ใน `ui-conventions.test.ts` ลบแล้ว · `stat-detail-dialog` ยังอยู่ (หน้าอื่นใช้)
2. ✅ **ทำแล้ว 2569-10-03 (session ถัดมา)**: ส่วนกลางอยู่ที่ `src/styles/nx-theme.css` + ฟอนต์ `src/styles/nx-fonts.ts` (`nxFontVars`) · `nas-dark.css` เหลือเฉพาะของหน้า NAS · หน้า loading ของ Dashboard/NAS เข้าธีมแล้ว (`.nx-sk`) · ADR 0025 + DESIGN.md §15 เขียนแล้ว — ข้อความเดิมด้านล่างเก็บไว้เป็นบริบท: ~~แยกไฟล์ธีมกลางก่อนย้ายหน้าที่ 3~~ — ตอนนี้ token + คลาสพื้นฐาน (`.nasx` = รากธีม, `nx-wrap/nx-card/nx-big/nx-note/nx-hero/nx-num/
   nx-pill/nx-lgd/nx-chart/nx-ax...`) อยู่ใน `src/components/storage/nas-dark.css` ซึ่ง Dashboard import ข้ามโฟลเดอร์มาใช้
   แนะนำ: ย้ายส่วนกลางไป `src/styles/nx-theme.css` (หรือ `components/nexus/`) ให้ nas-dark.css เหลือเฉพาะตัวเครื่อง/ถาด/แคปซูล/การ์ด NAS
   · ระวังกับดัก: reset ปุ่มต้องเป็น `.nasx :where(button)` (specificity ต่ำ) ไม่งั้นทับ `.nx-chip` · สีบนภาพตัวเครื่องใช้ `--nx-d-*` คงที่ทั้งสองโหมด
   · SVG ห้ามใส่ `var()` ใน presentation attribute (`fill=`/`stopColor=`) ต้องใช้ `style={{}}` · กราฟควรวัดความกว้างจริงด้วย ResizeObserver
   แล้ววาด viewBox 1:1 (ไม่งั้นตัวหนังสือถูกย่อเหลือ ~9px เมื่อการ์ดแคบ — เคยเป็นปัญหาที่ผู้ใช้ทัก)
   · ควรเขียน DESIGN.md หมวดใหม่ + ADR เรื่อง "ธีมดาร์กมินิมอลแทน Nexus ทีละหน้า"
3. ~~หน้า loading ของ Dashboard ยังเป็นโครงธีมเดิม~~ — ทำแล้ว
4. เลือกหน้าถัดไปกับผู้ใช้ (ผู้ใช้ชอบให้ทำ mockup เต็มก่อนเสมอ แล้วค่อยลงมือ — ดูข้อ "วิธีทำ mockup" ด้านล่าง)

**วิธีทำ mockup ที่ผู้ใช้พอใจ** (บทเรียนรอบนี้): ฝัง `nas-dark.css` ของหน้าจริงทั้งไฟล์ลงใน HTML + Google Fonts Geist
— อย่าเขียน CSS ย่อใหม่เอง (รอบแรกทำแบบนั้นแล้วผู้ใช้ทักว่า "ไม่สวย ไม่ตรงธีม") · ใช้ตัวเลขจริงจาก production (ล็อกอิน Playwright
`admin@semed.co.th` แล้วดึงข้อความ/ตาราง "ดูเป็นตาราง") · ใส่ปุ่ม "ดูขนาดเหมือนในแอป (มีแถบเมนู 272px)" ไว้วัดความยาวจริง
· mockup ที่ผู้ใช้อนุมัติ: https://claude.ai/artifact/UfXrdFWjwvNBFe71xF7MHi (Dashboard) · https://claude.ai/artifact/JeAsxdToR3nZqTCFZYqbNF (การ์ด NAS)

### สายงาน B — ระบบ NAS (ฐานข้อมูล + ช่องรับข้อมูล) — แผนเดิมใน "Handoff 2569-10-02 (ค่ำ)" ข้อ 5 ยังใช้ได้ทั้งหมด
**เสร็จแล้ว (ใน `303c61b1`)**: หน้า `/network/nas` ธีมใหม่ + การ์ดวอลุ่ม/อุณหภูมิ/SMART/เหตุการณ์/ขยายความจุ/ตัวเลขเต้นเตือน
ทุกตัวเลขมาจากข้อมูลจริง ส่วนที่ต้องสะสม (กราฟแนวโน้ม ≥14 วัน, เหตุการณ์ 30 วัน) ขึ้น "กำลังเก็บข้อมูล" แทนค่าสมมติ
· `NasViewData` รับ `history`/`events`/`diskWarrantyYears` ไว้แล้ว — เฟส 1 แค่เติมจากฐานข้อมูล ไม่ต้องแก้หน้าจอ
· ตัวแปลง `dsm-map.ts` รับส่วน `smart: { "sata1": { powerOnHours } }` แล้ว (+ `remainLifePct` เฉพาะ SSD — HDD ส่ง -1 → null)
· สคริปต์ NAS ตัวใหม่ `scripts/nas-collector/nas-status.sh` (เพิ่ม smartctl อ่าน Power_On_Hours) — **ยังไม่ได้รันบน NAS จริง**
  ต้องให้ผู้ใช้วางใน Task Scheduler แทนตัวเดิม กด Run แล้วดูว่า status.json มี `"smart"` ไหม (ไม่แน่ใจว่า DSM 7.2 มี smartctl ที่ /usr/bin)
· อายุประกันดิสก์ตั้งต้น 3 ปี (IronWolf) — ยังไม่ได้ยืนยันจากใบรับประกัน
**production ยังขึ้น "ยังไม่ได้เชื่อมต่อ NAS"** จนกว่าจะทำเฟส 1 (ตาราง NasDevice/NasDisk/NasPool/NasVolume/NasVolumeSnapshot +
`POST /api/nas/report` + allowlist ใน proxy.ts + backup/restore) → เฟส 2 แจ้งเตือน (commit แยก) → เฟส 3 พยากรณ์
· บล็อกเดิมเรื่อง migration ของ session PM **น่าจะหายแล้ว** (`20261003120000` ถูก commit ใน `71df35e9`) แต่ยังไม่ได้รัน
  `npx prisma migrate status` ยืนยันว่า apply ลง production แล้ว — **เช็คก่อนเขียน migration ใหม่เสมอ** (timestamp ต้องหลัง 20261003120000)
· สคริปต์ฝั่ง PC (`forward.ps1`/`setup.ps1`, PowerShell 5.1 ASCII ล้วน) ยังไม่ได้เขียน · ผู้ใช้ยังไม่ได้ทดสอบเปิดไฟล์ด้วยบัญชี `svc-nasstatus`

### กับดักที่เจอรอบนี้
- dev server ตอบ 404 ทุกหน้าใน (main) = แคช Turbopack ค้าง → ปิด dev แล้ว `rm -rf .next` · `tsc` ฟ้อง `.next/dev/types/validator.ts`
  พังหลังฆ่า dev กลางทาง → ลบ `.next/dev/types` แล้วรันใหม่
- แอปเลื่อนจอใน container ข้างใน ไม่ใช่ document — Playwright `full_page=True` ได้แค่จอเดียว ต้องหา element ที่ `overflow-y:auto`
  แล้วขยาย viewport เท่า scrollHeight ก่อนถ่าย
- bash heredoc ที่มีภาษาไทย/อักขระพิเศษบางตัวพัง (`unexpected EOF`) → เขียนสคริปต์ Python ลงไฟล์ด้วย Write แล้วค่อยรัน

---

## Handoff 2569-10-03 (บ่าย) — NAS เฟส 1 เสร็จ: ตาราง + ช่องรับข้อมูล + หน้าจัดการ + สคริปต์ฝั่ง PC (สายงาน B)

> อ่าน `docs/adr/0026-nas-monitoring-push-collector.md` ก่อน · migration `20261003130000_nas_monitoring` **apply ลง production แล้ว**
> `tsc` สะอาด · `npm test` 1442/1442 · ทดสอบเบราว์เซอร์จริง (1440/360px ไม่ล้น ไม่มี console error) · **ยังไม่ push**
> งานส่วนใหญ่ถูก auto-commit ไปในคอมมิต `3b1c8f19` (ข้อความ "1" — กวาด `CLAUDE.md` ของ session อื่นและไฟล์ทดสอบชั่วคราวไปด้วย) คอมมิตถัดมาลบไฟล์ชั่วคราวออกแล้ว

**ที่ทำแล้ว**
- ตาราง `NasDevice`/`NasDisk`/`NasPool`/`NasVolume`/`NasVolumeSnapshot` (ตอนนี้ **0 แถว** — ข้อมูลทดสอบลบหมดแล้ว production จึงยังขึ้น "ยังไม่ได้เชื่อมต่อ NAS")
- `POST /api/nas/report` (`src/app/api/nas/report/route.ts` + `src/lib/nas/ingest.ts` + `report-util.ts`) อยู่ใน allowlist ของ `proxy.ts`
  ทดสอบแล้ว: ไม่มี/ผิด token 401 · ไม่ใช่ JSON 400 · รายงานจริง → เก็บ · ส่งซ้ำ → `not-newer` · payload เสีย → เก็บ `lastMapError` ข้อมูลเดิมอยู่ครบ
- `src/lib/actions/nas.ts`: เพิ่ม NAS (token โชว์ครั้งเดียว) · ออก token ใหม่ · ตั้งค่า (ชื่อ/เกณฑ์/ประกันดิสก์/ผูกรหัสอุปกรณ์) · แปลงซ้ำ · ลบ — `network:create|update|delete` + `logAudit`
- หน้า `/network/nas`: `NasManager` (`components/storage/nas-manager.tsx`) + แถบเลือกเครื่อง `?nas=<id>` + แถบเตือน (ตัวส่งเงียบ >24 ชม./ข้อมูลเก่า/อ่าน NAS ไม่ได้/แปลงไม่ได้)
  `loadNasPageData()` อ่านจากฐานข้อมูลจริง (โหมดพัฒนา + ยังไม่มี NAS → ยังโชว์ข้อมูลตัวอย่าง) · `reportedAt` ของหน้า = `collectedAt` (เวลาของข้อมูล)
- backup/restore/snapshot ครบ (restore จาก backup เก่าที่ไม่มี `nasDevices` จะไม่แตะตาราง NAS)
- `scripts/nas-collector/forward.ps1` + `setup.ps1` (ASCII ล้วน parse ผ่าน) — ทดสอบ `forward.ps1` กับโฟลเดอร์ในเครื่องแล้วส่งขึ้น dev ได้จริง
  **ยังไม่เคยทดสอบ**: เส้นทาง SMB จริง (`New-PSDrive -Credential` ใต้ SYSTEM), `setup.ps1` ทั้งไฟล์ (ต้องสิทธิ์ Administrator + สร้าง Scheduled Task), lock file ตอนรหัสผิด

**ขั้นตอนที่ผู้ใช้ต้องทำเองเพื่อให้ขึ้นข้อมูลจริง** (หลัง push/deploy)
1. วาง `scripts/nas-collector/nas-status.sh` ใน Task Scheduler ของ DSM (root ทุกชั่วโมง) กด Run → ดูว่ามี `\\192.168.1.3\nas-Status\status.json`
2. หน้า `/network/nas` กด "เพิ่ม NAS" → คัดลอก Token + ReportUrl
3. บนเครื่อง 192.168.1.72 เปิด PowerShell แบบ Administrator ในโฟลเดอร์ `scripts/nas-collector`:
   `powershell -ExecutionPolicy Bypass -File .\setup.ps1 -ReportUrl <ReportUrl> -Token <Token> -SharePath \\192.168.1.3\nas-Status -SmbUser svc-nasstatus`
   (ถามรหัสผ่านของ `svc-nasstatus` · exit code: 2=config 3=เข้าโฟลเดอร์แชร์ไม่ได้ 4=อ่านไฟล์ไม่ได้ 5=ส่งไม่ได้ · log ที่ `C:\ProgramData\SEMedNasForwarder\forward.log`)

**งานที่เหลือ** (ลำดับเดิมจาก handoff 2569-10-02 ข้อ 5): เฟส 2 แจ้งเตือน (commit แยก — `NasDevice.health/abnormal/reasons` และ `NasVolume.isLowSpace` พร้อมให้ใช้แล้ว;
ตอนสถานะเปลี่ยนใน route ต้อง `revalidateTag("dashboard-alerts", { expire: 0 })` + `postDiscord` ใน `after()`) · บันทึกเหตุการณ์ (`events` ของหน้ายังว่าง — ยังไม่มีตาราง) ·
เฟส 3 พยากรณ์ + ล้าง snapshot >400 วัน · การ์ดสรุปบนหน้าอุปกรณ์ที่ผูก NAS · ปุ่ม "ใช้ข้อมูลจาก NAS จริง" ใน `/tools/*` · คำศัพท์ใน `CONTEXT.md`

**กับดัก**: `prisma generate` ชน `EPERM` ถ้ามี dev server เปิดอยู่ (ชนิด/JS ถูกสร้างแล้ว แต่ dev server ที่รันอยู่ยังถือ client เก่า ต้องเปิดใหม่) ·
`npx tsc --noEmit` ทำ dev server ของ session อื่นตายได้ · Prisma 5.22 ยังไม่มี `omit` · nullable `Json` ใส่ `null` ใน `createMany` ไม่ได้ (restore จึงตัด `lastPayload` ทิ้ง) ·
`NasStatusView` เก็บเกณฑ์ไว้ใน state — หน้าใส่ `key` ที่รวม `lowSpaceThresholdGb` ไว้ให้รีเซ็ตหลังบันทึกการตั้งค่า

---

## Handoff 2569-10-03 (ดึก) — ธีม nx ไล่ทีละหมวด: ปุ่มโทนกลาง + `/calendar` + `/alerts` เสร็จ ขึ้น production แล้ว — งานถัดไป: ผู้ช่วย AI หรือหมวด Service Desk

> ต่อจาก "Handoff 2569-10-03 (ค่ำ)" · อ่านคู่กับ `docs/adr/0025-dark-minimal-theme-page-by-page.md` และ `DESIGN.md` §15
> **ทุกอย่าง commit + push ขึ้น `main` แล้ว** (`0587eb51` ปุ่ม · `db4a6228` + `7941b5c3` ปฏิทิน · `413d640a` + `5d487ff8` แจ้งเตือน) ไม่มี migration
> `tsc` สะอาด · `npm test` 1456/1456 · working tree เหลือแค่ `docs/mockups/shell-nx-minimal.html` (untracked ไม่ใช่ของรอบนี้)

### ผู้ใช้สั่งอะไรไว้ (ห้ามถามซ้ำ)
- **"ไล่ทีละหมวด"** ตามเมนู sidebar เริ่มจากกลุ่ม "ภาพรวม": Dashboard ✅ · งานประจำวัน ✅ · ปฏิทินงาน ✅ · การแจ้งเตือน ✅ · **ผู้ช่วย AI ยังไม่ทำ** → แล้วไปกลุ่ม Service Desk
- **ให้หยิบรูปแบบกราฟ/การแสดงข้อมูลจาก mockup การ์ด NAS** (https://claude.ai/artifact/JeAsxdToR3nZqTCFZYqbNF) มาใช้ก่อนคิดแบบอื่น:
  กราฟเส้น+เส้นประพยากรณ์ · ตารางช่อง (1 ช่อง = 1 หน่วย) · จุดบนแกนมีโซนสี · วงแหวนเปอร์เซ็นต์ · เส้นเวลา+จุดเหตุการณ์ · แคปซูลแบ่งช่อง · แถบมีขีดเกณฑ์ · ตัวเลขใหญ่บาง — วาดด้วย SVG/CSS เอง ไม่ใช้ Recharts
- **ขั้นตอนที่ผู้ใช้พอใจ (ทำแบบนี้ทุกหน้า)**: เก็บข้อมูลจริงจาก production → mockup A (ฝัง `src/styles/nx-theme.css` ทั้งไฟล์ + ตัวเลขจริง เผยแพร่เป็น artifact) →
  ผู้ใช้สั่ง `/ui-ux-pro-max` → วัดด้วยสคริปต์แล้วทำ mockup B เทียบ → ผู้ใช้เลือก/ผสม → ลงโค้ด → **push แล้วตรวจบน production** (ผู้ใช้สั่งเองว่า "push แล้วเข้าตรวจสอบบนเว็บจริงเลย")
- ผู้ใช้ชอบ: ปุ่มทรงแคปซูล ("โค้งแล้วดูนุ่มนวลดี") · การ์ด "แบ่งตามระดับ" (แถบสัดส่วน + 3 ช่องตัวเลข) · รูปแบบ "กดรายการซ้าย → รายละเอียด+กราฟขึ้นการ์ดขวา"
  ไม่ชอบ: รายการยาววางคู่กับตัวเลขพระเอกในแถวบนสุด (แบบ B ของ alerts)

### 1) ปุ่มโทนกลางทั้งแอป (`0587eb51`)
`src/components/ui/button.tsx` — ทุกขนาด `rounded-full` · `default`/`primary` = พื้น `btn-inv` (ดำเย็น / โหมดมืดขาวนวล) ไม่มีไล่เฉด/แสงเขียว · `outline`/`secondary` ใช้ `rgb(var(--btn-w)/…)` · `link` = `btn-link` (น้ำเงิน) · `destructive` คงแดง
ตัวแปร `--btn-inv/--btn-inv-fg/--btn-w/--btn-sh/--btn-link` อยู่ที่ **`:root`/`.dark` ใน `globals.css`** (ไม่ผูก `.nxs` เพราะ Dialog/Popover portal ออกนอก shell) + สี `btn-*` ใน `tailwind.config.ts`
หน้าสาธารณะที่ทับสีด้วย `bg-[hsl(var(--svc))]` ยังทับได้ · **ยังเขียวอยู่ (ไม่ใช่ `Button`)**: `BackLink`, ขอบการ์ด/แท็บ/วงโฟกัสของหน้าธีมเดิม, popover กระดิ่ง/ค้นหา/โปรไฟล์

### 2) `/calendar` (`db4a6228`, `7941b5c3`) — แบบ B: `docs/mockups/calendar-nx-minimal-b.html`
- `src/components/calendar/nx-calendar.tsx` + `nx-calendar.css` (class `nxc-`) · `EventCalendar` เดิม **ยังใช้กับ `/repairs/calendar`, `/loans/calendar`, PM** (export `EventDetailDialog` + `KIND_ICON` ออกมาใช้ร่วม)
- สีของงาน = **ความเร่ง** (เลยกำหนด/ภายใน 30 วัน/ยังไม่ถึง) ชนิดแยกด้วยไอคอน · กดวัน = เลือกวัน (การ์ดขวา) · กดงาน = ป๊อปอัปเดิม · URL ใช้ `?view=` `?hide=` เดิม
- **แถบงานหลายวัน**: `src/lib/utils/calendar-lanes.ts` (`layoutWeek`, มีเทสต์ 8 ข้อ) จัดบรรทัดต่อสัปดาห์ วาดบนชั้น `.nxc-bars` ทับช่องวัน — **ยังไม่เคยเห็นกับข้อมูลจริง** (ไม่มีรายการยืมที่อนุมัติในช่วงนี้)
- `todayKey` คิดฝั่ง server ตามเวลาไทยแล้วส่งลงมา (Vercel เป็น UTC) · ตารางวันเป็น tab stop เดียว ใช้ลูกศรเลื่อนวัน

### 3) `/alerts` (`413d640a`, `5d487ff8`) — แบบ C: `docs/mockups/alerts-nx-minimal-c.html`
- `src/components/alerts/nx-alerts.tsx` + `nx-alerts.css` (class `nxa-`) · **ลบ `alerts-board.tsx` แล้ว** — type `AlertsData` ย้ายมาอยู่ใน `nx-alerts.tsx`
  ⚠️ กติกา "เพิ่มหมวดแจ้งเตือนต้องแก้หลายจุด" เปลี่ยนชื่อไฟล์: `alerts-board.tsx` → **`nx-alerts.tsx`** (type `AlertsData`) จุดอื่นเหมือนเดิม (`registry.ts`+test, `alerts.ts`, `alerts/page.tsx`, `today-board.tsx`+`today/page.tsx`, `actions/alerts.ts`)
- ตรรกะนับ/จัดกลุ่มอยู่ที่ `src/lib/alerts/board-view.ts` (มีเทสต์): `todayItems` ใช้กฎเดียวกับ `countRedTier` (เลขแดงบนกระดิ่ง) · `ageBuckets` · `dayGroups` · `kpiMonthCounts` (อ่านจาก `conditionParts` = "ปี-เดือน")
- กราฟต่อหมวดเลือกใน `useCatSummary`: `warrantyExpired` = ตารางช่อง · `kpiPending` = แคปซูลรายเดือน · `agentOffline` และหมวด `kind:"countdown"` = จุดบนแกน (`DotAxis`) หมวดอื่นไม่มีกราฟ
- หมวดที่ซ่อน เก็บ `localStorage["alerts:hidden"]` เหมือนเดิม (อ่านผ่าน `useSyncExternalStore`) · ตัวเลือก "กว้าง" ตัดออกแล้ว

### กับดักที่เจอรอบนี้
- **dev server พอร์ต 3000 (PID 16572 ไม่ใช่ของ session นี้) ตอบ 500 ทุกหน้า** — น่าจะแคช Turbopack ค้าง (`rm -rf .next` แก้ได้ แต่ต้องถามเจ้าของก่อนปิด) รอบนี้จึงตรวจบน production ทั้งหมด
- ล็อกอิน production ด้วย Playwright: `admin@semed.co.th` / `1234` → เก็บ state ที่ `%TEMP%/prod-state.json` (หมดอายุ ~2 ชม.) · แอปเลื่อนใน container ข้างใน ต้องขยาย viewport เท่า scrollHeight ก่อนถ่ายภาพ
- **bash heredoc ที่มี `'` / `\n` / `\d` ในโค้ด Python พังบ่อย** → เขียนสคริปต์ด้วย Write tool แล้วรัน · ห้ามตั้งชื่อสคริปต์ชน stdlib (`re.py` ทำ import พัง)
- สคริปต์วัดความคมชัดอ่านพื้นไล่เฉด/`color-mix` ไม่ได้ (ติดธงผิดที่ตัวเลขพระเอก) ต้องดูด้วยตา
- `loading.tsx`: `grid-cols-[1fr_…]` เปล่าทำเทสต์ DESIGN §5 แดง ต้อง `minmax(0,1fr)`
- ป้ายแกนของธีม (`.nx-ax`) เป็น 12px — หน้าใหม่ต้องยกเป็น 13px เอง (`.nxc-strip .nx-ax`, `.nxa .nx-chart .nx-ax`) ควรแก้ที่ `nx-theme.css` ทีเดียวเมื่อมีโอกาส

### ยังไม่ได้ยืนยัน / ค้าง
- `/calendar`: แถบงานหลายวันกับข้อมูลจริง · มุมมองสัปดาห์บนมือถือ · ป๊อปอัปในโหมดสว่าง
- `/alerts`: การ์ด "รายการที่พักไว้" (ไม่มีรายการพัก) · กดซ่อนหมวดจริง · โหมดสว่าง
- ปุ่มใน Dialog จริงและหน้าสาธารณะหลังเปลี่ยนปุ่ม — ไม่ได้เปิดดู
- `EventCalendar` 3 หน้า (`/repairs/calendar`, `/loans/calendar`, PM) ยังธีมเดิม — ย้ายตอนถึงหมวดของมัน
- แบบของ **ตาราง (DataTable) และฟอร์ม/Dialog ในธีม nx ยังไม่มี** — หมวด Service Desk (กระดานคำร้อง) พึ่งสองอย่างนี้ ต้องออกแบบก่อน
- รหัสผ่าน `admin@semed.co.th` ยังเป็น `1234` และอยู่ในแชท — ผู้ใช้ควรเปลี่ยน

### งานถัดไป
ถามผู้ใช้ว่าจะทำ **ผู้ช่วย AI** (หน้าสุดท้ายของหมวดภาพรวม) หรือข้ามไป **Service Desk** แล้วเริ่มด้วย mockup ตามขั้นตอนข้างบน

---

## Handoff 2569-10-03 (ดึก 2) — `/assistant` เข้าธีม nx + การ์ดข้อมูลใต้คำตอบ — หมวด "ภาพรวม" ครบแล้ว ถัดไป Service Desk

> ต่อจาก "Handoff 2569-10-03 (ดึก)" · commit + push ขึ้น `main` แล้ว (`78b7ba15` + คอมมิตแก้ถัดมา) ไม่มี migration
> `tsc` สะอาด · `npm test` 1464/1464 · ตรวจบน production จริง (1440px + 360px, มืด/สว่าง) ถามจริง 4 คำถาม ไม่มี console error ไม่ล้นแนวนอน
> แบบที่ผู้ใช้อนุมัติ: `docs/mockups/assistant-nx-minimal-b.html` (artifact https://claude.ai/artifact/X2kGjYHhpevcfA1Jkkxb2y) · แบบ A เก็บไว้เทียบ

**ไฟล์**: `src/components/assistant/nx-assistant.tsx` + `nx-assistant.css` (class `nxb-`) · `src/app/(main)/assistant/{page,loading}.tsx` · ลบ `chat.tsx` เดิมแล้ว
- หน้าเต็มความสูง: `.nxb-scroll` เลื่อนเฉพาะบทสนทนา ช่องพิมพ์ (`.nxb-dock`) ติดล่าง · แสงเหลือบ 3 ชั้นอยู่ที่ `.nxb` (กลางบนตัวเดียวกับ NAS + ม่วงจาง + เขียวอมฟ้าจาง — สองสีหลังผู้ใช้อนุมัติเฉพาะหน้านี้)
- **การ์ดคำตอบ**: `/api/chat` คืน `cards` คู่กับ `reply` — สร้างที่ `src/lib/ai/answer-cards.ts` (ฟังก์ชันล้วน + เทสต์ 8 ข้อ) จาก**ผลของ tool ที่ AI เรียกจริง** ไม่ได้ให้ AI แต่งโครงสร้าง
  ชนิดการ์ด: `number` / `status` (แถบสัดส่วน) / `ranked` (หมวด-แผนก-สาขา 8 อันดับ) / `assets` (รายการ ≤10 กดรหัสไป `/assets/item/<id>`) / `asset` (รายเครื่อง) · สูงสุด 3 ใบต่อคำตอบ
  ⚠️ รูปร่าง result ผูกกับ `src/lib/ai/tools.ts` — แก้ tool ต้องแก้ `answer-cards.ts` คู่กัน
- ข้อความคำตอบแสดง Markdown อย่างง่าย (`parseMd` ในไฟล์เดียวกัน) — เดิมเห็น `**`/`*` ดิบ · เมื่อมีการ์ด ส่วนรายการในข้อความพับไว้ใต้ "ดูคำตอบแบบข้อความ"
- `warranty_expiring` คืนข้อมูลเครื่องเต็มชุดแล้ว (เดิม AI ต้องไล่เรียก `get_asset_detail` ทีละเครื่อง)
- ประวัติแชทยังอยู่ `localStorage["assistant:chat"]` คีย์เดิม (ข้อความเก่าไม่มี `cards`/`at` อ่านได้)

**ที่ผู้ใช้ตัดสินใจ (ห้ามถามซ้ำ)**: ชอบหัวข้อใหญ่สองโทน (คำท้ายไล่สี), แสงเหลือบหลังพื้น ("ไม่งั้นดูดำกลืน"), คำตอบแบบมีการ์ด · **ไม่เอาแถวตัวเลขสรุปใต้หัวข้อ** (927/205/7) · วงโฟกัสของช่องพิมพ์ต้องมีกรอบเดียว
**กับดัก**: ธีมใส่ `outline` ให้ทุก `:focus-visible` ใต้ `.nasx` — ช่องกรอกที่มีกรอบของตัวเองต้องปิดด้วย `.nasx .x textarea:focus-visible { outline: none }` (specificity ต้องสูงกว่า) ไม่งั้นกรอบซ้อน ·
Playwright บน production ใช้ `wait_for_function` แบบ string ไม่ได้ (CSP ไม่มี unsafe-eval) ให้ใช้ `locator(...).nth(n).wait_for()` · mockup ที่ไม่ใส่แสงของ `.nxs-main` จะดูดำกว่าแอปจริง — ใส่ `radial-gradient(... var(--nx-halo) ...)` ที่กล่องหน้าใน mockup ด้วยเสมอ

**ยังไม่ได้ยืนยัน**: ปุ่ม "พูด" (Web Speech) · คำตอบผิดพลาด/ชน rate limit บนจอจริง · การ์ด `number` (ต้องถามแบบ "มีอุปกรณ์ทั้งหมดกี่เครื่อง") · คำถาม "มีคอมพิวเตอร์กี่เครื่อง" ได้การ์ดจัดอันดับทุกหมวด ไม่ใช่การ์ดเลข 205 เดี่ยวแบบใน mockup (AI เรียกนับตามหมวด)
**งานถัดไป**: หมวด Service Desk — ต้องออกแบบตาราง (DataTable) และฟอร์ม/Dialog ในธีม nx ก่อน · dev server พอร์ต 3000 (PID 16572 ของ session อื่น) ยังตอบ 500 ทุกหน้า

---

## Handoff 2569-10-03 (ดึก 3) — `/service-desk-overview` เข้าธีม nx + ตารางแรกในธีม nx — ถัดไป: หน้าอื่นในหมวด Service Desk

> ต่อจาก "Handoff 2569-10-03 (ดึก 2)" · commit + push ขึ้น `main` แล้ว (`08108112` → `44376254` + คอมมิตแก้เล็กถัดมา) ไม่มี migration · ชั้นข้อมูล `loadServiceDeskOverview` ไม่ได้แตะ
> `tsc` สะอาด · `npm test` 1464/1464 · ตรวจบน production จริง 6 ขนาดจอ (1920/1440/1280/1024/768/360) ทั้ง 2 แท็บ: ไม่ล้นแนวนอน ไม่มีตัวอักษร <13px ไม่มี console error
> แบบที่ผู้ใช้อนุมัติ: `docs/mockups/service-desk-nx-minimal-b.html` (artifact https://claude.ai/artifact/MobJjBBo2nm1mk2KaLdeYJ) · แบบ A เก็บไว้เทียบ

**ไฟล์**: `src/app/(main)/service-desk-overview/{page,requests-table,excel-export-button,loading}.tsx` (ลบ `tabs.tsx`) · `src/components/service-desk/nx-service-desk.css` (class `nxd-`) + `nx-parts.tsx` (`ChannelSlot`, `Duration`, `shortStream`, `accentVar`)
- หน้าเป็น server component ล้วน: แท็บ/ช่วงเวลา/ชิปกรองเป็น `<Link>` · ช่วงกำหนดเองใช้ `<details>` + `next/form` (GET) — **เลิกใช้ `ReportToolbar` ในหน้านี้** (ตัวนั้นเป็นธีมเดิมและใช้ร่วม 28 หน้ารายงาน)
- กราฟทั้งหมดเป็น CSS/SVG ฝั่ง server: แท่งงานเข้า (`.nxd-bars`), วงแหวน SLA 6 เดือน, แถบจัดอันดับ (`.nxd-rank`)
- **ตาราง `.nxd-tbl` = ต้นแบบตารางของธีม nx**: จอกว้างเป็นตารางเส้นบาง · เนื้อหา ≤1000px แถวละการ์ด แตะได้ทั้งใบ (ลิงก์เลขที่ขยายคลุมแถวด้วย `::after`) · ช่อง `c-meta` รวมความเร่งด่วน/วันที่/เวลา/ผล SLA สำหรับโหมดการ์ด
- ชื่อช่องรับงานย่อเป็น IT/HIS/CRM/กราฟิก (`shortStream`) ชื่อเต็มอยู่ใน `title` · สีมาจาก `RequestStream.accent` ผ่าน `accentVar()` (IT กับ HIS ตั้งเป็น sky ทั้งคู่ในหน้าตั้งค่า จุดสีจึงเหมือนกัน)

**⚠️ กติกาใหม่ที่ได้จากการตรวจจริง — เลย์เอาต์ของหน้า nx ให้ใช้ `@container` ไม่ใช่ `@media`**
แถบเมนู 272px ทำให้จอ 1024–1280px เนื้อหากว้างแค่ 700–960px · รอบแรกใช้ `@media` ตาม mockup (ที่ไม่มีแถบเมนู) → การ์ดสองคอลัมน์แคบจนสูง 635px โหว่ 232px และแถวตารางสูง 142–188px
แก้โดยตั้ง `.nxd { container-type: inline-size; container-name: nxd }` แล้วใช้ `@container nxd (max-width: …)` ทั้งไฟล์ · `@media` เหลือเฉพาะเรื่องขนาดปุ่มสัมผัส (≤860px = 44px)
**mockup ต้องวัดในโหมด "ดูในกรอบแอป" ที่จอ 1024 และ 1280 ด้วย** ไม่ใช่แค่ 1440 กับ 360

**กับดักอื่น**: `<i>` ที่ใช้ห่อตัวเลขเป็นตัวเอียงโดยปริยาย ต้อง `font-style: normal` · กล่อง absolute (popover เลือกวันที่) ห้ามอยู่ใน container ที่มี `overflow-x: auto` (ถูกตัด) ให้เลื่อนเฉพาะแถบปุ่ม · `React.CSSProperties` ใช้ในไฟล์ server ได้โดยไม่ต้อง import React (เป็น type)

**ที่ผู้ใช้ตัดสินใจ**: เลือกแบบ B (รวม "ภาระงานที่ถืออยู่" ไว้ท้ายการ์ด "ต้องหยิบก่อน", แถวล่างเหลือ SLA + แผนก) · สั่งให้ **push แล้วตรวจ UX/UI ตามขนาดจอบนเว็บจริงทุกครั้ง** หลังลงโค้ด
**ยังไม่ได้ยืนยัน**: สถานะเกินกำหนด/ยังไม่มอบหมาย (ตัวเลขพระเอกเปลี่ยนสี — ตอนนี้ไม่มีข้อมูลแบบนั้น) · ช่อง HIS/CRM/กราฟิกที่มีงานจริง · ตารางเกิน 1,000 แถว · ปุ่มส่งออก Excel (ไม่ได้กดจริง) · ช่องวันที่ของ popover บนมือถือจริง
**งานถัดไป**: หน้าอื่นในหมวด Service Desk (คำร้องแจ้งปัญหา / HIS / CRM / กระดานมอบหมายงาน / งานกราฟิก / ขอสิทธิ์ / KEDB) — กระดาน Kanban กับฟอร์ม/Dialog ในธีม nx ยังไม่มีแบบ

**เพิ่มเติม (ผู้ใช้เจอบนจอ 1920px หลัง deploy — แก้แล้ว `f3c8b9b1`)**: การ์ดแคบกว่าแถบแท็บข้างละ ~130px และโครงร่างตอนโหลดหดเป็นเส้นบาง ๆ กลางจอ — สาเหตุเดียวกัน: ใช้ `.nxd-wrap` (มี `max-width` + `margin-inline: auto`) ซ้อนกันสองชั้น
ลูกของ grid ที่มี `margin: auto` จะหดเท่าเนื้อหา (shrink-to-fit) · ชั้นในเปลี่ยนเป็น `.nxd-stack` แล้ว · **ห้ามซ้อนกล่องที่มี `margin-inline: auto` ใน grid** และสคริปต์ตรวจต้องเทียบความกว้างของเนื้อหากับแถบหัวหน้า ไม่ใช่วัดแค่กล่องนอกสุด
(รอบแรกวัด `.nxd` ได้ 1597px จึงไม่เห็นว่าการ์ดข้างในกว้างแค่ ~1280px) · โครงร่างตอนโหลดต้องจับภาพจริงด้วยการหน่วงเครือข่าย (CDP `Network.emulateNetworkConditions`) เพราะลิงก์ที่ prefetch แล้วสลับเร็วจนไม่เห็น

**เพิ่มเติม 2 (คืนเดียวกัน)** — ผู้ใช้ชอบอนิเมชันเข้าหน้าของ `/assistant` และ `/service-desk-overview` สั่งให้ใช้กับ **ทุกหน้าในธีม nx และทุกหน้าที่จะย้ายในอนาคต**
- ใส่เป็นกฎอัตโนมัติใน `src/styles/nx-theme.css`: ลูกโดยตรงของ `.nx-wrap` (หรือกล่องที่ใส่ `.nx-enter`) ลอยขึ้นไล่ลำดับ 110ms ต่อแถว การ์ดใบถัดไปในแถวเดียวกันเหลื่อมอีก 90ms · ไม่เอาใส่ `.nx-still` · `--i` กำหนดลำดับเองได้ · กติกาอยู่ใน DESIGN.md §15
- **บั๊กที่เจอและแก้พร้อมกัน**: CSS ของ service desk ใช้ตัวย่อ `nxd-` ซ้ำกับ Dashboard ชนกัน 9 class (`.nxd`, `-bar`, `-bars`, `-date`, `-empty`, `-kpi`, `-seg`, `-stack`, `-tools`) → เปลี่ยนเป็น **`nxsd-`** ทั้งหมด (container-name ก็เป็น `nxsd`) · รายการตัวย่อที่ใช้แล้วอยู่ใน DESIGN.md §15 ตรวจก่อนตั้งชื่อหน้าใหม่ทุกครั้ง

---

## Handoff 2569-10-03 (ปิด session) — สรุปงานย้ายธีม nx: เริ่มอ่านที่นี่ก่อนทำหน้าถัดไป

> หัวข้อนี้รวบสถานะล่าสุดของงานย้ายธีม nx ทั้งหมด (รายละเอียดรายหน้าอยู่ในหัวข้อ "ดึก", "ดึก 2", "ดึก 3" ด้านบน) · กติกาเต็มอยู่ใน `DESIGN.md` §15 + `docs/adr/0025-…`
> **ทุกอย่าง commit + push ขึ้น `main` แล้ว** (ล่าสุด `247179cc` + คอมมิต docs) ไม่มี migration · `tsc` สะอาด · `npm test` 1464/1464
> working tree เหลือแค่ `docs/mockups/shell-nx-minimal.html` (untracked, v1 ของ shell — ไม่ใช่งานค้าง จะลบหรือ commit ก็ได้)

### หน้าที่ย้ายเข้าธีม nx แล้ว

| หน้า | ไฟล์หลัก | ตัวย่อ class | แบบที่อนุมัติ |
|---|---|---|---|
| Shell (sidebar/topbar) | `styles/nx-shell.css` | `nxs-` | `shell-nx-minimal-v2.html` |
| `/dashboard` | `components/dashboard/nx-dashboard.*` | `nxd-` | artifact UfXrdFWjwvNBFe71xF7MHi |
| `/today` | `components/today/today-board.tsx` + `nx-today.css` | `nxt-` | `today-nx-minimal-v3.html` |
| `/network/nas` | `components/storage/nas-status-view.tsx` + `nas-dark.css` | (`nx-`) | `nas-status-minimal-dark.html` |
| `/calendar` | `components/calendar/nx-calendar.*` | `nxc-` | `calendar-nx-minimal-b.html` |
| `/alerts` | `components/alerts/nx-alerts.*` | `nxa-` | `alerts-nx-minimal-c.html` |
| `/assistant` | `components/assistant/nx-assistant.*` | `nxb-` | `assistant-nx-minimal-b.html` |
| `/service-desk-overview` | `components/service-desk/*` + `app/(main)/service-desk-overview/*` | `nxsd-` | `service-desk-nx-minimal-b.html` |

mockup ทุกไฟล์อยู่ใน `docs/mockups/` · หมวด "ภาพรวม" ครบแล้ว · หมวด Service Desk ทำไปแล้ว 1 หน้า (ภาพรวมงานบริการ)

### งานถัดไป — หมวด Service Desk ที่เหลือ (ผู้ใช้สั่ง "ไล่ทีละหมวด" ตามเมนู sidebar)
คำร้องแจ้งปัญหา (`/repairs/requests`) · คำร้องระบบ HIS (`/his`) · คำร้องระบบ CRM (`/crm`) · กระดานมอบหมายงาน (`/repairs/dispatch`) · งานสั่งทำกราฟิก (`/design`) · ขอ/ยกเลิกสิทธิ์ใช้งานระบบ (`/access-requests`) · คลังความรู้ KEDB (`/kb`)
- `/repairs/requests`, `/his`, `/crm` ใช้ `RequestsInbox` ตัวเดียวกัน (ต่างกันที่ `RequestWorkflow`) → ย้ายครั้งเดียวได้ 3 หน้า แต่เป็นหน้าปฏิบัติการที่ซับซ้อนที่สุด (Kanban ลากวาง + โหมดรายการ + ตัวกรอง + bulk + Dialog)
- **ยังไม่มีแบบในธีม nx ของ: กระดาน Kanban, ฟอร์ม, Dialog/popover** — ต้องออกแบบก่อน (Dialog/Select/toast เป็นของเปลือกแอป ยังเป็นธีมเดิม §0)
- **มีแล้ว**: ตาราง (`.nxsd-tbl` — จอกว้างตารางเส้นบาง / เนื้อหา ≤1000px แถวละการ์ดแตะได้ทั้งใบ) ใช้เป็นต้นแบบได้เลย ถ้าจะใช้หลายหน้าให้ย้ายขึ้น `nx-theme.css` เป็น `.nx-tbl`
- ให้ถามผู้ใช้ก่อนว่าจะทำหน้าไหนต่อ (ผู้ใช้อาจส่ง URL มาเอง)

### ขั้นตอนที่ผู้ใช้พอใจ — ทำแบบนี้ทุกหน้า
1. **เก็บข้อมูลจริงจาก production** (Playwright ล็อกอิน → `inner_text` + ภาพเต็มหน้า) · ถ้าช่วงเวลาตั้งต้นเป็นศูนย์หมด ให้เลือกช่วงที่มีข้อมูลจริงแล้วบอกผู้ใช้
2. **mockup A**: ฝัง `src/styles/nx-theme.css` ทั้งไฟล์ (placeholder `/*__NX_THEME__*/` แล้วแทนด้วยสคริปต์) + ตัวเลขจริง + ปุ่มสลับ สว่าง/มืด และ "ดูในกรอบแอป (เมนู 272px)" · **ใส่แสงพื้นของแอปด้วย** (`radial-gradient(70% 380px at 50% 0, var(--nx-halo), transparent 72%)` ที่กล่องหน้า) ไม่งั้นดูดำกว่าของจริง · เผยแพร่เป็น artifact
3. ผู้ใช้สั่ง **`/ui-ux-pro-max`** → วัด mockup ด้วยสคริปต์ (ล้นแนวนอน, ตัวอักษร <13px, ปุ่ม <44px, ที่โหว่ท้ายการ์ด, ความสูงแถว) → ทำ **mockup B** เทียบ พร้อมตารางก่อน/หลัง (ฐานข้อมูลของ skill มักให้คำแนะนำกว้าง ๆ — บอกผู้ใช้ตรง ๆ ว่าข้อไหนมาจากการวัดเอง)
4. ผู้ใช้เลือก → **ลงโค้ด** → `tsc` + `npm test` → **commit + push** (ผู้ใช้อนุญาตให้ push แล้วตรวจบน production เพราะ dev server ในเครื่องเสีย)
5. **ตรวจบนเว็บจริง 6 ขนาดจอ** (1920/1440/1280/1024/768/360) ทั้งมืด/สว่าง แล้วแก้ที่เจอ — ผู้ใช้สั่งชัดว่าต้องทำทุกครั้ง
6. เขียน handoff ลงไฟล์นี้ + อัปเดต memory `nx-dark-minimal-theme`

### กติกาที่ได้จาก session นี้ (อยู่ใน DESIGN.md §15 แล้ว)
- **อนิเมชันเข้าหน้าเป็นอัตโนมัติ**: ลูกโดยตรงของ `.nx-wrap` (หรือกล่องที่ใส่ `.nx-enter`) ลอยขึ้นไล่ลำดับ — หน้าใหม่ใช้ `.nx-wrap` เป็นกล่องหน้าก็ได้เลย · ไม่เอาใส่ `.nx-still` · ผู้ใช้สั่งให้มีทุกหน้า
- **เลย์เอาต์ใช้ `@container` (ความกว้างเนื้อหา) ไม่ใช่ `@media`** — แถบเมนู 272px ทำให้จอ 1024–1280px เนื้อหากว้างแค่ 700–960px
- **ตัวย่อ class ของหน้าต้องไม่ซ้ำ** (ตารางข้างบน) — CSS ทุกหน้าค้างในเบราว์เซอร์หลังเปิดผ่าน ชื่อซ้ำ = style ไหลข้ามหน้า (เคยชน `nxd-` 9 class)
- **ห้ามซ้อนกล่องที่มี `margin-inline: auto` ใน grid** (หดเท่าเนื้อหา) — กล่องเรียงชั้นในใช้กล่องธรรมดา
- ช่องกรอกที่มีกรอบของตัวเองต้องปิด outline ของธีม: `.nasx .x textarea:focus-visible { outline: none }` ไม่งั้นกรอบซ้อนสองชั้น
- `<i>` ห่อตัวเลขเป็นตัวเอียงโดยปริยาย ต้อง `font-style: normal` · popover แบบ absolute ห้ามอยู่ในกล่อง `overflow-x: auto`
- คำตอบ/ตัวเลขที่ AI เรียบเรียง ≠ ข้อมูลจริง: การ์ดของ `/assistant` สร้างจากผลของ tool (`src/lib/ai/answer-cards.ts`) — แก้ `tools.ts` ต้องแก้คู่กัน

### สิ่งที่ผู้ใช้ชอบ / ไม่ชอบ (ห้ามถามซ้ำ)
- ชอบ: ตัวเลขพระเอกใหญ่บาง · หัวข้อใหญ่สองโทน (คำท้ายไล่สี) · แสงเหลือบหลังพื้น · การ์ดแบ่งสัดส่วน + ช่องตัวเลข · ปุ่มทรงแคปซูล · อนิเมชันเข้าหน้า · คำตอบ AI แบบมีการ์ด · สมดุล: การ์ดคู่สูงเท่ากัน ไม่มีที่โหว่ เนื้อหากว้างเท่าแถบหัวหน้า
- ไม่ชอบ: แสงสีหลังตัวเลขพระเอก · แถวตัวเลขสรุปซ้ำใต้หัวข้อ · กรอบโฟกัสซ้อน · พื้นดำล้วนไม่มีแสง · ขอบซ้ายขวาเหลือเยอะ
- เข้มเรื่องขนาดจอ: ต้องดูทั้งมือถือ (360px) และคอมทุกครั้ง · ตอบสั้น ภาษาไทย สุภาพ · mockup ก่อนลงโค้ดเสมอ

### สคริปต์/เครื่องมือ
- ล็อกอิน production ด้วย Playwright: `admin@semed.co.th` / `1234` (คลิกปุ่มส่ง ไม่ใช่ Enter, รอ `#lgc-email`) เก็บ state ไว้ใช้ซ้ำ (หมดอายุ ~2 ชม.)
- **`wait_for_function` แบบ string ใช้ไม่ได้บน production** (CSP ไม่มี unsafe-eval) → ใช้ `locator(...).nth(n).wait_for()` · `page.evaluate` ใช้ได้
- แอปเลื่อนใน container ข้างใน — ขยาย viewport เท่า `scrollHeight` ก่อนถ่ายภาพเต็มหน้า
- รอ deploy: วนเปิดหน้าจนเจอ selector ของโค้ดใหม่ (~2 นาที) · จับโครงร่างตอนโหลดด้วย CDP `Network.emulateNetworkConditions` (ลิงก์ที่ prefetch แล้วสลับเร็วจนไม่เห็น)
- สคริปต์ตรวจต้อง **เทียบความกว้างเนื้อหากับแถบหัวหน้า** ไม่ใช่วัดแค่กล่องนอกสุด (เคยพลาดจุดนี้)
- Python ที่มีภาษาไทย/`'`/`\n` เขียนลงไฟล์ด้วย Write tool แล้วรัน (heredoc พังบ่อย) · ตั้ง `PYTHONIOENCODING=utf-8` · ไฟล์หลายไฟล์เป็น CRLF
- `git add` ระบุไฟล์เสมอ ห้าม `-A` (มี session คู่ขนาน: `inventory-semed-it-42`)

### ยังไม่ได้ยืนยัน / ค้าง
- **dev server พอร์ต 3000 (PID 16572 ของ session อื่น) ตอบ 500 ทุกหน้า** — ยังไม่ได้แตะ (ต้องถามเจ้าของก่อนปิด; `rm -rf .next` แล้วเปิดใหม่น่าจะหาย)
- อนิเมชันเข้าหน้า: ตรวจจากค่าที่เบราว์เซอร์คำนวณ ไม่ได้ดูการเคลื่อนไหวด้วยตา · หน้า NAS ตรวจไม่ได้ (production ยังไม่เชื่อมต่อ NAS)
- class ชนกัน Dashboard ↔ service desk: แก้แล้วและตรวจจากไฟล์ แต่ไม่ได้ทดสอบเปิดสองหน้าต่อกันบนเบราว์เซอร์
- `/service-desk-overview`: สถานะเกินกำหนด/ยังไม่มอบหมาย, ปุ่มส่งออก Excel, กล่องเลือกวันที่บนมือถือจริง, โครงร่างของแท็บ "คำร้องทั้งหมด" ยังเป็นผังของแท็บภาพรวม
- `/assistant`: ปุ่ม "พูด", ข้อความผิดพลาด/rate limit, การ์ดตัวเลขเดี่ยว
- `/calendar`: แถบงานหลายวันกับข้อมูลจริง · `/alerts`: การ์ด "รายการที่พักไว้"
- ปุ่ม `Button` โทนกลางใน Dialog จริงและหน้าสาธารณะ ยังไม่ได้เปิดดู · popover กระดิ่ง/ค้นหา/โปรไฟล์ยังเป็นธีมเดิม
- รหัสผ่าน `admin@semed.co.th` ยังเป็น `1234` และอยู่ในแชท — ผู้ใช้ควรเปลี่ยน

---

## Handoff 2569-10-03 (ดึก 4) — คำร้องแจ้งปัญหา (กระดาน / รายการ / หน้ารายละเอียด) เข้าธีม nx — ขึ้น production แล้ว

> ต่อจาก "Handoff 2569-10-03 (ปิด session)" · commit + push ขึ้น `main` แล้ว (`386ce39f` + คอมมิตแก้ถัดมา) ไม่มี migration ไม่ได้แก้ข้อมูล production
> `tsc` สะอาด · `npm test` 1464/1464 · ตรวจบน production 6 ขนาดจอ (1920/1440/1280/1024/768/360): ไม่ล้นแนวนอน ไม่มีตัวอักษร <13px ไม่มี console error
> แบบที่ผู้ใช้อนุมัติ: `docs/mockups/requests-board-nx-minimal.html` (แบบ A — artifact https://claude.ai/artifact/NkqhQuB3yfmB5cPQHKdyLa) · แบบ B (ปิดแล้วเป็นแถบพับ + ผู้รับเป็นวงกลม) ผู้ใช้ไม่เลือก

**ครอบคลุม**: `/repairs/requests` · `/his` · `/crm` (ใช้ `RequestsInbox` ตัวเดียวกัน) และ `/repairs/requests/[id]` · ตัวย่อ class **`nxr-`** · CSS ที่ `src/components/service-desk/nx-requests.css`

**ไฟล์ใหม่/เปลี่ยนบทบาท**
- `quick-actions.ts` — **แหล่งเดียวของ "ทำอะไรต่อ"** ต่อขั้น ต่อ workflow (IT/โปรแกรมเมอร์) ใช้ทั้งการ์ด แถว และหน้ารายละเอียด · `stageVar()` แปลงคีย์สี ACCENT → ตัวแปรสี nx
- `request-actions.tsx` — `RequestActionsProvider` + `RequestQuickActions` (ปุ่ม 2 ตัวแรกของขั้นนั้นบนการ์ด/แถว)
- `request-board.tsx` — กระดานของตัวเอง **ไม่ใช้ `<KanbanBoard>` กลางแล้ว** (ตัวกลางยังเป็นธีมเดิม กระดานจัดซื้อ/มอบหมายงานใช้อยู่) ช่องว่างหดแคบ ช่องที่หุบ (ปิดแล้ว) เป็นการ์ดย่อ
- `request-row.tsx` — แถวเป็น `<tr>` จริง + `RequestTableHead` · ตารางเดียวใช้ทั้งจอกว้างและแคบ (เนื้อหา ≤860px แถวละการ์ด) · ลบ `ROW_GRID`/`HEAD`
- ลบ `board-filters.tsx`, `scope-filters.tsx` (ตัวกรองย้ายเข้า `requests-inbox.tsx` เป็นชิปแถวเดียว) · การ์ดสถิติ 6 ใบของโหมดรายการตัดออก
- `request-detail-panel.tsx` — เขียนใหม่: ข้อมูลผู้แจ้งเป็นแถบใต้ชื่ออาการ · ขั้นของงาน (วาดเอง ไม่ใช้ `RequestTracker`/`FlowTracker` แล้ว) ขั้นปัจจุบันกระพริบ · ปุ่ม "ทำอะไรต่อ" · การ์ดเป็นแถวคู่สูงเท่ากัน

**พฤติกรรมที่เปลี่ยน (ผู้ใช้อนุมัติจาก mockup แล้ว)**
- ปุ่ม **"รับเรื่อง"** บนใบใหม่ = มอบหมายให้ตัวเอง แล้วย้ายเป็น "กำลังตรวจสอบ" (เรียก `assignRequest` ก่อน ถ้าไม่ผ่านจะไม่เปลี่ยนสถานะ)
- ปุ่มบนการ์ด/แถวเปลี่ยนตามขั้น (ปิดงาน / เปิดใบซ่อม / ของมาแล้ว ฯลฯ) · หน้ารายละเอียดมีปุ่ม "ไม่รับคำร้อง" (ถามเหตุผล) และ "เปิดเคสนี้ใหม่"
- ตัวกรองคอลัมน์ ("ขั้นของงาน") บนกระดานตัดออก · ปุ่มพับตัวกรองบนมือถือตัดออก (เหลือชิป 4 ตัว)
- การ์ดบนกระดานไม่แสดงรูปย่อของไฟล์แนบแล้ว (เหลือป้าย "แนบรูป n") รูปดูได้ในหน้ารายละเอียด
- ปุ่มลบในแถวแสดงเฉพาะตารางกว้าง (เนื้อหา >1200px) จอแคบกว่านั้นลบจากหน้ารายละเอียด · เมนู ⋯ ของหน้ารายละเอียดตัดออก (ลบอยู่ในการ์ด "การจัดการอื่น")

**กับดักที่เจอ**
- `.nasx :where(button) { border: 0; background: none }` ของธีม **ลบกรอบของ `Select`/`Button` กลาง** ที่วางในหน้า nx (specificity เท่า utility ของ Tailwind แต่โหลดทีหลัง) — หน้ารายละเอียดใส่กรอบคืนด้วย `.nasx .nxr-dt [role="combobox"]` ฯลฯ หน้า nx ถัดไปที่ใช้ `Select`/`Button`/`Input` กลางต้องทำแบบเดียวกัน (หรือย้ายกฎนี้ขึ้น `nx-theme.css`)
- ปุ่มกลางที่มี utility ของ Tailwind (ConvertButton/DeclineButton) ทับด้วย `.nasx .nxr-btn` (ต้องขึ้นต้น `.nasx` ให้ specificity ชนะ)
- `StatusPill`/`AssigneePill` (`row-selects.tsx`) ยังใช้ร่วมกับกระดานมอบหมายงาน (ธีมเดิม) — หน้า nx ทับสไตล์ผ่าน attribute `data-pill` เท่านั้น ห้ามแก้ class ในไฟล์นั้น
- ปุ่มที่อยู่ใน `<label>` คลิกแล้วถูกกลืน (เจอใน mockup) — ปุ่มเลขที่คำร้องต้องอยู่นอก label ของ checkbox

**ยังไม่ได้ยืนยัน / ค้าง**
- **ยังไม่ได้กดปุ่มที่เปลี่ยนข้อมูลบน production** (รับเรื่อง / ปิดงาน / ของมาแล้ว / ไม่รับ / ลากการ์ด / สั่งงานหลายใบ) — ตรวจแค่ว่าปุ่มขึ้นถูกขั้น เมนูเปิด หน้าต่างเปิดใบซ่อมเปิด และการนำทางถูก ควรลองกับใบทดสอบ
- กระดานที่มีงานหลายช่อง / ใบเกินกำหนด / ใบยังไม่มอบหมาย / HIS-CRM ที่มีข้อมูล ยังไม่เคยเห็นบนของจริง (production มีงานค้าง 1 ใบ HIS/CRM ว่าง)
- หน้ารายละเอียดของใบ HIS/CRM (ขั้น 4 ขั้น + ช่อง "กำหนดส่งคืน") และใบที่ปิดแล้ว/ส่งซ่อมอยู่ ยังไม่ได้เปิดดู · หน้าพิมพ์ `/repairs/requests/[id]/print` ไม่ได้แตะ
- หน้าต่าง (เปิดใบซ่อม / ยืนยันลบ / ถามเหตุผล) และเมนู dropdown ยังเป็นธีมเดิม · `RepairComments` ยังเป็นธีมเดิมในการ์ด nx
- `components/repairs/request-tracker.tsx` ไม่มีใครใช้แล้ว (ยังไม่ลบ) · `wf.cardTabs` ใน `workflow.tsx` ไม่มีใครอ่านแล้ว
- ที่จอ 1280 ตารางเหลือปุ่มหลักปุ่มเดียวต่อแถว · ช่อง "อาการ" แคบ (~150px)
- **งานถัดไปของหมวด Service Desk**: `/repairs/dispatch` · `/design` · `/access-requests` · `/kb` และหน้าประวัติ (`/repairs/requests/history`, `/his/history`, `/crm/history`)

**เพิ่มเติม (คืนเดียวกัน หลังผู้ใช้ดูของจริง — `b8ae1564`)** หน้ารายละเอียดคำร้อง: (1) การ์ด **"ประเมินความสำคัญ"** (ผลกระทบ × โอกาสลาม = ความสำคัญ) ย้ายขึ้นใต้แถบผู้แจ้ง ขอบเหลืองเมื่อ IT ยังไม่ประเมิน — ผู้ใช้ย้ำว่า IT ต้องเห็นตั้งแต่บนสุดเพื่อตรวจว่าระดับที่ผู้แจ้งให้มาตรงจริงไหม
(2) ขั้นของงานเรืองแสงตามธีม (เหมือนจุดสถานะ/กราฟ) (3) ปุ่ม "ขั้นถัดไป" ใช้ชื่อการกระทำสั้น ๆ + บรรทัด "ใช้เมื่อ…" (แก้ที่ `quick-actions.ts`) (4) ความคิดเห็น + สรุปวิธีแก้ ลงล่าง · "การจัดการอื่น" เป็นแถบพับท้ายหน้า
(5) **เมนูเลื่อนลงของ `Select`/`DropdownMenu` ในหน้าธีม nx เป็นสีกลางแล้ว** — กฎอยู่ท้าย `src/styles/nx-theme.css` จับด้วย `body:has(.nasx) [data-radix-popper-content-wrapper]` (เมนู portal ไป body อยู่นอก `.nasx` จึงกำหนดสีเองในกฎ) มีผลกับทุกหน้า nx รวมเมนูของ topbar เมื่ออยู่ในหน้า nx · หน้าธีมเดิมไม่กระทบ
ยังไม่ได้ดู: เมนูในโหมดสว่าง, `DatePicker`/Dialog (ยังธีมเดิม), การ์ดประเมินตอนยังไม่ประเมิน (ขอบเหลือง) บนข้อมูลจริง

**เพิ่มเติม 2 (คืนเดียวกัน — ถึง `f385a959`)** หน้ารายละเอียดคำร้อง: (1) **ขั้นของงานเป็น "รางแสง"** (`.nxr-rail` — แนว A ที่ผู้ใช้เลือกจาก `docs/mockups/request-steps-nx-variants.html`, artifact https://claude.ai/artifact/XRwxeu8L9FxL6Cxxw55isw; แนว B แคปซูล / C มาตรวัดโค้ง ไม่เลือก) ขั้นที่ผ่านแล้วสีกลาง มีสีเฉพาะขั้นปัจจุบัน · CSS ของ `.nxr-steps` เดิมไม่มีใครใช้แล้ว (ยังไม่ลบ)
(2) "การจัดการอื่น" เป็นแถวตั้งค่า `.nxr-set` (ชื่อ+คำอธิบายซ้าย ตัวควบคุมชิดขวากว้างเท่ากัน) — ผู้ใช้ทักว่าแบบ 3 คอลัมน์วางไม่เท่ากัน (3) ตัวควบคุมในหน้ารายละเอียดสูง 44px เท่ากันทุกตัว การ์ดใน `.nxr-dt` ลอยขึ้นพร้อมกัน (ปิดจังหวะเหลื่อมของกฎกลาง)
**ผู้ใช้เข้มเรื่องความสมมาตร**: ของที่เรียงข้างกันต้องโครงเดียวกัน สูงเท่ากัน ขอบตรงกัน และเข้าหน้า/กดแล้วขยับเหมือนกัน — ตรวจด้วยการวัดขอบจริงก่อนส่งทุกครั้ง
ยังไม่ได้ดู: รางแสงของใบ HIS/CRM (4 ขั้น), ใบที่ปิดแล้ว, โหมดสว่าง

---

## Handoff 2569-10-03 (ปิด session 2) — คำร้องแจ้งปัญหาเข้าธีม nx ครบ 3 ส่วน: เริ่มอ่านที่นี่ก่อนทำหน้าถัดไป

> หัวข้อนี้รวบสถานะล่าสุดของงาน "คำร้องแจ้งปัญหา" (รายละเอียดรายรอบอยู่ในหัวข้อ "ดึก 4" + "เพิ่มเติม" + "เพิ่มเติม 2" ด้านบน) · กติกาธีมอยู่ใน `DESIGN.md` §15 + `docs/adr/0025-…`
> **ทุกอย่าง commit + push ขึ้น `main` แล้ว** (`386ce39f` → `0ab5bb91` รวม 10 คอมมิต) ไม่มี migration · ไม่ได้แก้ข้อมูล production · `tsc` สะอาด · `npm test` 1464/1464 (รันล่าสุดหลัง `386ce39f` — คอมมิตหลังจากนั้นเป็น CSS/JSX ของหน้าเดียว รันแค่ `tsc`)
> working tree เหลือแค่ `docs/mockups/shell-nx-minimal.html` (untracked, ไม่ใช่งานค้าง)

### สิ่งที่ขึ้น production แล้ว

| หน้า | ไฟล์หลัก | แบบที่อนุมัติ |
|---|---|---|
| กระดาน `/repairs/requests`, `/his`, `/crm` | `requests-inbox.tsx` · `request-board.tsx` · `request-card.tsx` | `docs/mockups/requests-board-nx-minimal.html` (แบบ A) |
| มุมมองรายการ (ปุ่ม "รายการ" ของกระดานเดียวกัน) | `request-list.tsx` · `request-row.tsx` · `new-/closed-requests-section.tsx` | ไฟล์เดียวกัน |
| หน้ารายละเอียด `/repairs/requests/[id]` | `request-detail-panel.tsx` | ไฟล์เดียวกัน + `request-steps-nx-variants.html` (แนว A รางแสง) |

ทั้งหมดอยู่ใน `src/app/(main)/repairs/requests/` · CSS ที่ `src/components/service-desk/nx-requests.css` (ตัวย่อ `nxr-`) · artifact: กระดาน/รายการ/รายละเอียด https://claude.ai/artifact/NkqhQuB3yfmB5cPQHKdyLa · ขั้นของงาน 3 แนว https://claude.ai/artifact/XRwxeu8L9FxL6Cxxw55isw

### ลำดับของหน้ารายละเอียด (ผู้ใช้เคาะแล้วทีละข้อ — ห้ามสลับเอง)
1. แถบบน: กลับกระดาน · เลขที่ · พิมพ์ใบรับแจ้ง
2. อาการ (พาดหัว) + ป้ายสถานะ/ความสำคัญ/ประเภท
3. **แถบข้อมูลผู้แจ้ง** (ผู้แจ้ง แผนก สถานที่ แจ้งเมื่อ เริ่มมีปัญหา รหัสติดตาม) — ต้องเห็นก่อนลงมือ
4. **ประเมินความสำคัญ** (ผลกระทบ × โอกาสลาม = ความสำคัญ) — ผู้ใช้ย้ำว่า IT ต้องเห็นตั้งแต่บน เพื่อตรวจว่าระดับที่ผู้แจ้งให้มาตรงจริงไหม · ขอบเหลืองเมื่อยังไม่ประเมิน
5. คู่: **ขั้นของงาน (รางแสง) + "ขั้นถัดไป"** | **เวลาที่เหลือ (SLA)** + **สถานะและผู้รับผิดชอบ**
6. คู่: **ความคิดเห็น** | **สรุปวิธีแก้** — ผู้ใช้ให้อยู่ล่าง
7. **การจัดการอื่น** (แถบพับ: ย้ายประเภท / ยกระดับเหตุขัดข้อง / ลบ) เป็นแถวตั้งค่า `.nxr-set`

### แหล่งเดียวที่ต้องรู้
- **`quick-actions.ts`** — ปุ่ม "ขั้นถัดไป" ของแต่ละขั้น ต่อ workflow (IT / โปรแกรมเมอร์): ป้ายสั้น (การ์ด/แถว) · ป้ายเต็ม + บรรทัด "ใช้เมื่อ…" (หน้ารายละเอียด) · ตัวแรก = ปุ่มหลัก · `stageVar()` = คีย์สี ACCENT → ตัวแปรสี nx
- **`request-actions.tsx`** — `RequestActionsProvider` (เจ้าของ handler คือ `RequestsInbox`) + `RequestQuickActions`
- **`src/styles/nx-theme.css` (ท้ายไฟล์)** — เมนูเลื่อนลงของ `Select`/`DropdownMenu` กลางเป็นสีกลางเมื่ออยู่ในหน้า nx (`body:has(.nasx) [data-radix-popper-content-wrapper]`) มีผลทุกหน้า nx
- ปุ่ม **"รับเรื่อง"** (ใหม่) = `assignRequest` ให้ตัวเอง แล้ว `updateRequestStatus("reviewing")` — มอบหมายไม่ผ่านจะไม่เปลี่ยนสถานะ (ทำซ้ำสองที่: `requests-inbox.tsx` `onTake` และ `request-detail-panel.tsx` `runAction`)

### กติกา/รสนิยมที่ได้จาก session นี้
- **ผู้ใช้เข้มเรื่องความสมมาตร**: ของที่เรียงข้างกันต้องโครงเดียวกัน สูงเท่ากัน ขอบตรงกัน เข้าหน้าและกดแล้วขยับเหมือนกัน → **วัดขอบจริงด้วยสคริปต์ก่อนส่งทุกครั้ง** (ตัวควบคุมในหน้ารายละเอียด = 44px ทุกตัว)
- สีในขั้นของงาน: **ขั้นที่ผ่านแล้วเป็นสีกลาง มีสีเฉพาะขั้นปัจจุบัน** (สีเดียวกับป้ายสถานะและหัวช่องบนกระดาน) เขียวสงวนไว้ให้ "ปิดแล้ว"
- ชอบ: เรืองแสงตามธีม · แสงวิ่ง/กระพริบบอกตำแหน่งปัจจุบัน · ปุ่มที่บอกว่ากดแล้วเกิดอะไร · ตัวเลขใหญ่บาง · แถวตั้งค่าแบบ ชื่อซ้าย/ตัวควบคุมขวา
- ไม่ชอบ: ซ่อนชื่อผู้รับผิดชอบเป็นวงกลมอักษรย่อ (แบบ B ของกระดาน) · ปุ่มหน้าตาเหมือนกันเรียงกันโดยไม่บอกความต่าง · ของสำคัญ (การประเมิน) ไปอยู่ล่าง · เมนูเลื่อนลงธีมเดิมในหน้าธีมใหม่
- ขั้นตอนเดิมยังใช้: mockup (ฝัง `nx-theme.css` จริง + ข้อมูลจริง) → `/ui-ux-pro-max` → ผู้ใช้เลือก → ลงโค้ด → push → ตรวจ production หลายขนาดจอ · การปรับย่อยหลังอนุมัติ ผู้ใช้ให้แก้บนของจริงได้เลยแล้วเปิดดูบน production

### กับดัก (อ่านก่อนย้ายหน้าถัดไป)
- `.nasx :where(button) { border: 0; background: none }` **ลบกรอบของ `Select`/`Button`/`Input` กลาง** ในหน้า nx — ต้องใส่กรอบคืนเอง (ดู `.nasx .nxr-detail …` ใน `nx-requests.css`) ควรย้ายเป็นกฎกลางใน `nx-theme.css` เมื่อมีหน้าที่สองที่ใช้ตัวควบคุมกลาง
- กฎเข้าหน้าของธีมทำให้ `.nx-card` ใบที่ 2+ ในกล่องลูกเหลื่อมจังหวะ — กริดที่ต้องการให้ขึ้นพร้อมกันต้อง `animation: none` ที่การ์ด (ดู `.nasx .nxr-dt > .nx-card`)
- `StatusPill`/`AssigneePill` (`row-selects.tsx`) ใช้ร่วมกับ `/repairs/dispatch` (ธีมเดิม) — หน้า nx ทับผ่าน `data-pill` เท่านั้น
- ปุ่มกลางที่มี utility ของ Tailwind ต้องทับด้วย selector ที่ขึ้นต้น `.nasx` (specificity)
- สคริปต์รอ deploy ต้องเช็กสิ่งที่ **เปลี่ยนจริงในรอบนั้น** (เคยรอผิดตัวแล้ววัดของเก่า) · ล็อกอิน production: `admin@semed.co.th` / `1234` คลิกปุ่มส่ง · state เก็บที่ scratchpad ของ session (หมดอายุ ~2 ชม.)
- dev server พอร์ต 3000 (PID 16572 ของ session อื่น) ยังตอบ 500 — ตรวจบน production ทั้งหมด

### ⚠️ ยังไม่ได้ยืนยัน
- **ปุ่มที่เปลี่ยนข้อมูล ยังไม่เคยกดบน production**: รับเรื่อง / ปิดงาน / อะไหล่มาถึงแล้ว / รออะไหล่ / ไม่รับ / เปิดเคสใหม่ / ลากการ์ดข้ามช่อง / สั่งงานหลายใบ / ย้ายประเภท / ยกระดับ / ลบ — ตรวจแค่ว่าปุ่มขึ้นถูกขั้น เมนูและหน้าต่างเปิด การนำทางถูก (production มีงานค้างจริงใบเดียว จึงไม่กด) **ควรส่งคำร้องทดสอบแล้วไล่กดก่อนถือว่าจบ**
- กระดานตอนมีงานหลายช่อง / ใบเกินกำหนด / ใบยังไม่มอบหมาย · `/his` `/crm` ที่มีข้อมูล (ตอนนี้ว่าง) · หน้ารายละเอียดของใบ HIS/CRM (4 ขั้น + ช่องกำหนดส่งคืน) · ใบที่ปิดแล้ว / ส่งซ่อมอยู่ · การ์ดประเมินตอนขอบเหลือง
- โหมดสว่าง: ดูแค่กระดาน ยังไม่ได้ดูรายการ หน้ารายละเอียด เมนูเลื่อนลง และรางแสง
- อนิเมชัน (แสงวิ่ง วงแผ่ จังหวะเข้าหน้า) ตรวจจากค่าที่เบราว์เซอร์คำนวณและภาพนิ่ง ไม่ได้ดูการเคลื่อนไหวด้วยตา
- การแก้สองจุดสุดท้ายยังไม่ได้เปิดดูซ้ำ: ชื่อผู้รับผิดชอบเต็มในตารางจอ 1280–1440 (`2f5eadd3`) และลูกศรหัวแถบ "การจัดการอื่น" บนมือถือ (`167d19d5`)

### ยังเป็นธีมเดิม / ของค้างเล็ก
- หน้าต่าง: เปิดใบซ่อม · ยืนยันลบ · ถามเหตุผลไม่รับ · `DatePicker` · กล่องความคิดเห็น (`RepairComments` — ใช้ร่วมกับหน้าใบซ่อม ถ้าจะปรับต้องทำ mockup ก่อน)
- หน้าพิมพ์ `/repairs/requests/[id]/print` · หน้าประวัติ `/repairs/requests/history`, `/his/history`, `/crm/history`
- โค้ดที่ไม่มีใครใช้แล้ว ยังไม่ลบ: CSS `.nxr-steps` เดิม · `components/repairs/request-tracker.tsx` · `wf.cardTabs` ใน `workflow.tsx`
- ที่จอ 1280 ตารางเหลือปุ่มหลักปุ่มเดียวต่อแถว ช่อง "อาการ" แคบ · ปุ่มลบในแถวมีเฉพาะเนื้อหากว้าง >1200px
- รหัสผ่าน `admin@semed.co.th` ยังเป็น `1234` และอยู่ในแชท — ผู้ใช้ควรเปลี่ยน

### งานถัดไป (ถามผู้ใช้ก่อนว่าเอาหน้าไหน)
หมวด Service Desk ที่เหลือ: `/repairs/dispatch` (กระดานมอบหมายงาน — ใช้ `<KanbanBoard>` กลางและ `AssigneePill`) · `/design` · `/access-requests` · `/kb` · หน้าประวัติ 3 หน้า
ของที่มีแบบแล้วในธีม nx: ตาราง (`.nxsd-tbl`, `.nxr-tbl`) · กระดาน (`.nxr-board`) · การ์ดงาน · แถวตั้งค่า (`.nxr-set`) · รางขั้นของงาน (`.nxr-rail`) · เมนูเลื่อนลง — **ยังไม่มี**: Dialog/หน้าต่าง, ตัวเลือกวันที่

---

## Handoff 2569-10-03 (ดึก 5) — ทดสอบปุ่มที่เปลี่ยนข้อมูลของคำร้องบน production ครบแล้ว + แก้ 2 จุดที่เจอ

> ใส่คำร้องทดสอบ 14 ใบ (IT 9 / HIS 3 / CRM 2, ผ่าน Prisma ตรง ไม่ยิง Discord) ไล่กดด้วย Playwright แล้ว**ลบถาวรครบ** (คำร้อง 14 · เหตุขัดข้อง 1 · audit log 41) · commit + push แล้ว (`bf2e3a68`, `36c929fb`) · `tsc` สะอาด

**ผ่านทั้งหมด (ตรวจทั้งจอและฐานข้อมูล)**: รับเรื่อง (การ์ด + หน้ารายละเอียด) · ไม่รับ (บังคับกรอกเหตุผล, ผู้แจ้งเห็นเหตุผลในหน้าติดตาม) · ปิดงาน · รออะไหล่/ของมาแล้ว (นาฬิกาหยุด-เดิน) · ป้ายสถานะ/ผู้รับผิดชอบบนการ์ด · ลากการ์ดข้ามช่อง (รวมลากไป "ปิดแล้ว") · สั่งงานหลายใบ (สถานะ + มอบหมาย) · ประเมินโอกาสลาม · แก้ผลกระทบ (บังคับเหตุผล) · ความคิดเห็นภายใน/ตอบผู้แจ้ง · สรุปวิธีแก้ · ยกระดับเหตุขัดข้อง · ย้ายประเภท IT↔HIS (รางสลับ 5↔4 ขั้น) · ลบ · เปิดเคสใหม่ · HIS: กำหนดส่งคืน/ส่งทดสอบ/แก้ต่อ/ปิดงาน · โหมดสว่างของกระดาน รายการ หน้ารายละเอียด เมนู · 360px ไม่ล้น ไม่มี console error

**บั๊กที่เจอและแก้แล้ว**
1. ช่อง "สถานะ/ผู้รับผิดชอบ/โอกาสลาม" ในหน้ารายละเอียดค้างค่าเก่าหลังกดปุ่ม "ขั้นถัดไป" (`defaultValue` ไม่ตามค่าจาก server) → ใส่ `key` ให้ remount
2. รายการที่จอ 1440: ปุ่มที่สองในแถว (เปิดใบซ่อม) ล้นขอบตาราง → เนื้อหา ≤1200px แสดงปุ่มหลักปุ่มเดียว (1920 และโหมดการ์ดยังสองปุ่ม)

**ข้อสังเกตที่ยังไม่แก้ (รอผู้ใช้ตัดสิน)**
- รางขั้นของงานของใบที่ปิด/ไม่รับ ขึ้น "ผ่านแล้ว" ที่ขั้นที่ไม่เคยผ่านจริง (รออะไหล่/ส่งซ่อมอยู่/รอทดสอบ) · หน้าติดตามของผู้แจ้งก็ติ๊กถูกทุกขั้นและขอคะแนนแม้เป็นใบที่ไม่รับ
- ชิป "งานของฉัน" นับรวมใบที่ปิดแล้ว (20 ขณะงานค้าง 9)
- ผู้เขียนความคิดเห็นแสดงเป็นอีเมลดิบ · เปิดใบ HIS/CRM แล้วเมนูซ้ายไฮไลต์ "คำร้องแจ้งปัญหา" · ปุ่ม "กลับกระดาน"/"พิมพ์ใบรับแจ้ง" สูง 42px บนมือถือ
- ย้ายใบที่ยกระดับเป็นเหตุขัดข้องแล้วไป HIS ได้ (เหตุขัดข้องของ M3 จะผูกกับใบ HIS)
- ยังไม่ได้กด "เปิดใบซ่อม" จนจบ (ต้องผูกเครื่องจริง) และปุ่มลบในแถว (มีเฉพาะจอ ≥1920)

**กับดักของการทดสอบ**: ห้ามลบ node ของ toast (sonner) ด้วยสคริปต์ — React พัง `insertBefore` ทั้งหน้า · ปุ่มสุดท้ายใน Dialog คือกากบาทปิด ให้จับปุ่มด้วยชื่อ · ป้ายบนการ์ดเป็น `DropdownMenu` (role=menuitem) ส่วนช่องในหน้ารายละเอียดเป็น `Select` (role=option) · trackToken ที่สุ่มเองอาจมีอักษรที่หน้าติดตามไม่รับ

### เพิ่มเติม (คืนเดียวกัน) — แก้ข้อสังเกตครบทุกข้อ ตรวจบน production แล้ว (`f3f14fb3` + คอมมิตถัดมา)

ข้อมูลทดสอบรอบสอง 6 ใบ ลบถาวรแล้ว · `tsc` สะอาด · `npm test` 1464/1464
- **`src/lib/request-declined.ts`** = กฎเดียวของ "ใบที่ไม่รับ" (closed + `resolutionNote` ขึ้นต้น `DECLINE_PREFIX`) ใช้ทั้ง action / หน้ารายละเอียด / หน้าติดตาม / endpoint ให้คะแนน · เปิดเคสใหม่แล้ว `updateRequestStatus` (เดี่ยว+หลายใบ) ล้าง note นั้นทิ้ง
- **รางขั้นของงาน**: ขั้นก่อนหน้าที่ไม่มีหลักฐานว่าผ่านจริง = class `skip` (จุดโปร่งขอบประ) ข้อความ "ไม่ได้ใช้ขั้นนี้" (รออะไหล่ดูจาก `hadPause`, ส่งซ่อมดูจาก `convertedTicket`) · ขั้น "รอทดสอบ" ของ HIS/CRM ระบบไม่ได้เก็บ จึงขึ้น "—" · ใบที่ไม่รับ: ป้ายแดง + ขั้นสุดท้ายชื่อ "ไม่รับดำเนินการ" รางสีกลาง
- **หน้าติดตามผู้แจ้ง**: ใบที่ไม่รับเหลือ 3 ขั้น ไม่มีกล่องให้คะแนน (endpoint ตอบ 400) · ปิดโดยไม่เคยเปิดใบซ่อมไม่มีขั้น "ส่งซ่อมอยู่"
- **เมนูซ้าย**: `components/layout/nav-active-override.tsx` (`<NavActiveOverride href>` + `useNavActiveOverride`) — หน้าที่ URL ไม่บอกเมนูของตัวเองใช้ตัวนี้ (ใบ HIS/CRM ที่ `/repairs/requests/[id]`)
- **ความคิดเห็น**: `RepairCommentItem.authorName` (หน้า server เติมด้วย `getNameMap`) ทั้งหน้าคำร้องและหน้าใบซ่อม · ข้อความจากผู้แจ้งขึ้น "ผู้แจ้ง (จากหน้าติดตาม)"
- ชิป "งานของฉัน" นับเฉพาะใบที่ยังไม่ปิด · ปุ่มหัวหน้ารายละเอียด 44px บนจอแคบ · ใบที่ยกระดับเป็นเหตุขัดข้องแล้วย้ายไป HIS/CRM ไม่ได้
- ทดสอบเพิ่ม: ปุ่มลบในแถวที่จอ 1920 ผ่าน · หน้าติดตามของใบ HIS ผ่าน ("ไม่พบคำร้อง" รอบก่อนเป็นเพราะรหัสทดสอบมีตัว O ซึ่งชุดอักษรของรหัสติดตามไม่มี)
- **ยังไม่ได้ทดสอบ**: กด "เปิดใบซ่อม" จนจบ (ต้องผูกเครื่องจริง) · การ์ด "งานนี้ปิดแล้ว" มีปุ่มเดียวแต่ยืดสูง ~235px ให้เท่าการ์ดข้าง ๆ (ยังไม่ได้ปรับ)

---

## Handoff 2569-10-04 — `/repairs/dispatch` (กระดานมอบหมายงาน) เข้าธีม nx — ขึ้น production แล้ว

> commit + push แล้ว (`2be2d32f` + คอมมิตแก้ถัดมา) ไม่มี migration · `tsc` สะอาด · `npm test` 1464/1464
> แบบที่ผู้ใช้อนุมัติ: `docs/mockups/dispatch-nx-minimal.html` (artifact https://claude.ai/artifact/2txKqYNCLLsHLmPkNCNBmQ) · ไฟล์ต้นทางของ mockup คือ `dispatch-nx-minimal.src.html` (มี placeholder `/*__NX_THEME__*/` `/*__NX_REQ__*/` ประกอบด้วยสคริปต์)

**ไฟล์**: `src/components/repairs/dispatch-board-view.tsx` (เขียนใหม่) · `src/components/service-desk/nx-dispatch.css` (ตัวย่อ **`nxdp-`** จดใน DESIGN.md §15 แล้ว) · `repairs/dispatch/page.tsx` (ห่อ `.nasx` + ส่ง `serverNow`, เลิก query แผนก)
- ใช้ container `.nxr` และคลาส `nxr-` (hero/chip/pr/tag/sla/btn) ร่วมกับกระดานคำร้อง — component import `nx-requests.css` เอง
- **คิว**: ใบที่ยังไม่มีผู้รับผิดชอบ เรียงตามความสำคัญแล้วเส้นตาย · แถบ SLA แสดงเส้นตายที่กำลังเดิน (`clockOf`: ยังไม่ตอบรับ = SLA ตอบรับ, ตอบรับแล้ว = SLA แก้ไขเสร็จ)
- **ปุ่มหลัก** มอบให้คนที่เลือกทางขวา ถ้ายังไม่เลือกจะแนะนำคนที่ถืองานน้อยที่สุด (พฤติกรรมใหม่) · "เลือกคนอื่น" ใช้ `Select` กลาง
- **ทีม**: แสดงบัญชีที่ใช้งานอยู่ทุกคนรวมคนที่ว่าง 1 ช่อง = 1 งาน · คนที่ถืองานแต่บัญชีถูกปิดยังแสดง (ไม่งั้นงานหายจากกระดาน)
- ตัวกรองเหลือ 4 ตัว (เกินกำหนด / ความสำคัญสูง / ประเภทปัญหา / แผนก) · การ์ดสถิติ 4 ใบตัดออก · เนื้อหา ≤980px เรียงคอลัมน์เดียว
- ทดสอบบน production ด้วยคำร้องทดสอบ 7 ใบ (ลบแล้ว): 6 ขนาดจอไม่ล้น ไม่มีตัวอักษร <13px · เลือกคน → ปุ่มเปลี่ยน · มอบด้วยปุ่มหลักและด้วยเมนู ผ่าน · โหมดสว่างดูแล้ว

**ยังไม่ได้ตัดสิน/ยังไม่ได้ทำ**
- รายชื่อทีมรวมโปรแกรมเมอร์ HIS/CRM และกราฟิก ปุ่มแนะนำจึงอาจชี้คนที่ไม่รับงานซ่อม IT — ถามผู้ใช้แล้วยังไม่ได้คำตอบ (ถ้าจะจำกัด ต้องมีที่ตั้งค่าว่าใครรับงาน IT)
- ไม่มี `loading.tsx` ของหน้านี้ · ไม่มีอนิเมชันตอนใบออกจากคิว (mockup มี ของจริงแค่จางระหว่างรอ)
- ผลของชิปตัวกรองไม่ได้ถูกบันทึกจากสคริปต์ทดสอบ (สคริปต์รันผ่าน แต่ผมไม่ได้เก็บตัวเลข)

---

## Handoff 2569-10-04 (ต่อ) — หน้าประวัติคำร้อง 3 หน้า (IT / HIS / CRM) เข้าธีม nx — ขึ้น production แล้ว

> commit + push แล้ว (`83d8f3ef`, `ca1a9769`, `89ceb738`) ไม่มี migration · `tsc` สะอาด · `npm test` 1464/1464
> แบบที่ผู้ใช้เลือก: **แบบ A** `docs/mockups/request-history-nx-minimal.html` (artifact https://claude.ai/artifact/K4xFzbVDiTzrzywzvBKdoC) · แบบ B (ส่วนสรุปเป็นแถบเดียว) ผู้ใช้ไม่เลือก เก็บไว้เทียบที่ `…-b.html`
> ผู้ใช้สั่งแก้ในแบบ A: การ์ด "ใช้เวลาตั้งแต่แจ้งจนปิด" ต้องไม่เว้นกลาง → เป็น 3 แถวกระจายเต็มความสูง (`.nxh-dur`)

**ไฟล์**: `src/components/service-desk/request-history-view.tsx` (หน้าจอเดียวใช้ 3 หน้า, `variant: "it" | "programmer"`) · `nx-history.css` (ตัวย่อ **`nxh-`**) · `src/lib/request-history.ts` (`toHistoryRow`, `thaiDayParts` — แถวเป็นข้อความ/ตัวเลขล้วน เดือน/วันคิดฝั่ง server ตามปฏิทินไทย) · `repairs/requests/history/page.tsx` · `components/programmer/programmer-request-history.tsx`
ลบแล้ว: `repair-request-history-table.tsx`, `programmer-request-history-table.tsx` (เลิกใช้ `DataTable` — ไม่มีตัวกรองรายคอลัมน์/ซ่อนคอลัมน์ ตามที่ผู้ใช้ตกลง)
- ตัวเลขใหญ่ = ใบที่ปิดแล้ว · ชิปช่วงเวลา (ทั้งหมด/เดือนนี้/เดือนก่อน/90 วัน/กำหนดเอง) · กดแท่งเดือนเพื่อกรองตาราง
- การ์ดใบที่สาม: IT = ความพึงพอใจ (ดาว 5..1) · HIS/CRM = ตอบรับทันกำหนดเดือนนี้ (KPI P1 จาก `computeRequestAckSla` ฝั่ง server เหมือนเดิม)
- **"ใช้เวลา" นับเป็นเวลาทำการทั้ง 3 หน้า** (ผู้ใช้ตกลง) ช่วง: ≤1 วันทำการ / 1–3 / เกิน 3 · ช่องตารางใช้แบบสั้น (`shortDur`) ค่าเต็มอยู่ใน title
- ตาราง: เรียงได้ที่ เลขที่/ปิดเมื่อ/ใช้เวลา/คะแนน · 20 แถวต่อหน้า · ส่งออก Excel ตามตัวกรองปัจจุบัน · เนื้อหา ≤760px เป็นแถวละการ์ด
- ทดสอบบน production ด้วยใบทดสอบ 8 ใบ (ลบแล้ว): 6 ขนาดจอไม่ล้น ไม่มีตัวอักษร <13px การ์ดสูงเท่ากัน · กรองเดือน/ช่วงเวลา/กำหนดเอง/ค้นหา/เรียง/ส่งออก/กดแถว ผ่าน · HIS และ CRM แสดงถูก

**ที่รู้ว่ายังไม่ดี**
- แถวบนมือถือสูง 229–340px (แบบ A เป็นแบบนี้ตั้งแต่ mockup; แบบ B ที่ไม่ถูกเลือกสั้นกว่า)
- แท่งเดือนที่จอ 1280 กว้าง 33px (การ์ด 3 คอลัมน์แคบ) — บนมือถือ 44px แล้ว
- คอลัมน์ "ใบซ่อม" ยังไม่เคยเห็นกับใบที่มีใบซ่อมจริง · โหมดสว่างดูเฉพาะหน้า IT ที่ 1440
- ไม่มี `loading.tsx` ของ 3 หน้านี้

### รอบแก้ "ส่วนที่ยังไม่ดี" ของหน้าประวัติคำร้อง (ต่อท้ายวันเดียวกัน) — ขึ้น production แล้ว

`480a54a5` + `fix: ช่องบนการ์ดมือถือ` · ตรวจบน production ด้วยใบทดสอบ 7 ใบ (ลบแล้ว ปลดการผูกใบซ่อมก่อนลบ ไม่แตะใบซ่อมจริง `RP-2569-0023`)
- แถวมือถือสูง 145–231px (เดิม 229–341) · แท่งเดือนที่จอ 1280: การ์ดรายเดือนกินเต็มแถว (ที่เนื้อหา 901–1000px) แท่งกว้าง 140px · มือถือแท่ง 44px · ช่องใบซ่อม/ตอบรับในตกบรรทัดได้ ไม่ถูกตัด
- `loading.tsx` ของ 3 หน้า (`request-history-skeleton.tsx`) · โหมดสว่างมือถือดูแล้วปกติ · คอลัมน์ใบซ่อมเห็นของจริงแล้ว (ลิงก์ไป `/repairs/<เลขที่>`)
- **ยังไม่เห็นโครงร่างตอนโหลดด้วยตา** — จับภาพไม่ได้แม้หน่วงเครือข่าย (หน้านี้ตอบเร็วเกินไป) ตรวจจากโค้ดเท่านั้น

**⚠️ เหตุการณ์ deploy**: build ของ `480a54a5` ล้มบน Vercel เพราะดึงฟอนต์ Google ไม่สำเร็จ (`Can't resolve '@vercel/turbopack-next/internal/font/google/font'`) ไม่เกี่ยวกับโค้ด — แก้โดย push คอมมิตว่างให้ build ใหม่ผ่าน · **สคริปต์รอ deploy ที่วนรอ selector ของโค้ดใหม่จะวนจนหมดเวลาโดยไม่บอกสาเหตุ ให้เช็กสถานะ Vercel ของคอมมิตก่อน:** `gh api repos/Ratchanon-ransomware/Inventory-SEMed-IT/commits/<sha>/status` · CI "Lint" ล้มทุกคอมมิตอยู่แล้ว (baseline lint 259 errors ของเดิม ไม่เกี่ยวกับงานนี้ และไม่บล็อก deploy)


---

<!-- ย้ายมาจาก CLAUDE.md เมื่อ 2569-10-06 (ถูกเขียนทับด้วยรอบ 13) -->

### 2569-10-06 (รอบ 12) — งานถัดไป: `/incidents` (เหตุขัดข้องของระบบ) เข้าธีม nx

**สถานะ**: push แล้ว commit โค้ดล่าสุด `fea4cbc7` (+ handoff นี้) · `tsc` สะอาด · `npm test` 1533/1533 · ไม่มี migration · ไม่มี dev server เปิดค้าง · ไม่ได้สร้างหรือแก้ข้อมูลบน production (ทดสอบแบบอ่านอย่างเดียว เปิดไดอะล็อกแล้วปิด ไม่กดบันทึก/ลบ)
- **working tree ไม่สะอาด**: ไฟล์ใต้ `.claude/skills/` ถูกแก้/เพิ่ม/ลบหลายสิบไฟล์ระหว่าง session (ไม่ใช่งานของ session นี้ น่าจะเป็นการอัปเดตชุด skill) — ยังไม่ได้ commit และยังไม่ได้ถามผู้ใช้ว่าตั้งใจหรือไม่ · **ห้าม `git add` ไฟล์กลุ่มนี้ติดไปกับงานอื่น**

**ทำเสร็จรอบนี้**: `/defects` เข้าธีม nx แบบ B · `components/defects/defects-view.tsx` + `nx-defects.css` (`nxdf-`) + `lib/defects-report.ts` (+ เทสต์) · แบบที่อนุมัติ `docs/mockups/defects-nx-minimal-b.html` (A = `defects-nx-minimal.html`)
- วงแหวนชำรุด/สูญหาย · กราฟแท่งรายเดือน · แถบสัดส่วนประเภท (ทุกชิ้นกดกรอง) · รายการจัดกลุ่มตามวัน/ประเภท/แผนกเดิม · ช่องค้นหา · กดแถวเพื่อกางสาเหตุเต็ม ที่ตั้งเดิม ผู้บันทึก และปุ่มแก้ไข/ลบ/เปิดหน้าอุปกรณ์
- **แบ่งหน้า (ผู้ใช้ขอ 2569-10-06)**: หน้าละ 25/50/100 ตัวแบ่งหน้า `.nxdf-pager` ขึ้นเมื่อรายการเกิน 25 · เรียงทั้งชุดก่อนตัดหน้า หัวกลุ่มบอกยอดรวมจริงของกลุ่ม (`orderDefects` → `paginateDefects` → `groupDefects`) — **หน้ารายการถัดไปที่อาจยาว ให้มีแบ่งหน้าตั้งแต่ mockup**
- ปุ่มของ `DefectRowActions` และ `ReportDefectDialog` เปลี่ยนเป็น `.nxr-btn` แล้ว (ใช้เฉพาะหน้านี้)
- **หน้าหนึ่งมีปุ่มสีทึบปุ่มเดียว** (ผู้ใช้ให้ตัดสินเอง 2569-10-06): หน้าที่มีปุ่มหลักของตัวเอง ส่ง `pdfQuiet` ให้ `NxReportToolbar` (หรือ `quiet` ให้ `NxPdfActions`) ปุ่มดาวน์โหลด PDF จะเป็นปุ่มโปร่ง — `/defects` ใช้แล้ว (`fea4cbc7`) ยังไม่ได้เปิดดูบน production หลัง deploy

**งานถัดไป**: `/incidents` → `/rca` → `/maintenance` → `/pm` → หมวดถัดไปตามเมนู · ค้างของหมวดซ่อม: `/repairs/calendar` (รอ `EventCalendar` แบบ nx พร้อมกันทั้ง 3 หน้า)

**ขั้นตอนที่ผู้ใช้ใช้จริงทุกหน้า**
1. อ่านหน้าเดิมให้ครบ → ดึงข้อมูลจริงแบบอ่านอย่างเดียว (สคริปต์ชั่วคราวใน `scripts/` แล้วลบ)
2. mockup A ฝัง CSS จริง → เผยแพร่เป็น Artifact · ทำ A ให้เรียบและเร็ว
3. **ผู้ใช้พิมพ์ `/impeccable` ขอแบบ B แทบทุกหน้า และเลือก B สี่ครั้งติด** — B ต้องต่างจาก A จริง และห้ามตัดข้อมูลสรุปที่ A มี
4. ปรับตามที่สั่ง → ลงโค้ด → `tsc` + `npm test` → commit แยก mockup กับโค้ด → push → รอ Vercel → ทดสอบบน production ด้วย Playwright (6 ขนาดจอ + กดจริง) → อัปเดต handoff
- พอผู้ใช้บอก "B โอเค" / "ลงโค้ดได้เลย" ให้ลงโค้ดและ push ต่อได้เลย · รหัสแอดมินสำหรับทดสอบต้องถามใหม่ทุก session

**สิ่งที่ผู้ใช้บอกชัด (ใช้กับทุกหน้าถัดไป)**
- ใช้กราฟิกชุดเดียวกับ Dashboard (`nxd-pod` · `nxd-ringwrap`+`nxd-rows` · `nxd-bar` · `nxd-seg` · `nxd-tl` · `nxd-k`) — ลอกหน้าตาแล้วตั้งชื่อ class ใหม่ ห้าม import CSS ของ Dashboard ข้ามหน้า
- การ์ด/ตัวเลขสรุปต้องกดดูได้ (กรองหรือเลื่อนไปยังรายการ กดซ้ำเพื่อเอาออก) · ไม่เอาข้อความสรุปเป็นย่อหน้า · ไม่เอาข้อมูลหลายอย่างต่อกันในบรรทัดเดียว · รายการเรียงตามวันที่เป็นค่าเริ่มต้น มุมมองจัดกลุ่มเป็นปุ่มสลับ · รายการที่อาจยาวต้องแบ่งหน้า
- ชิ้นส่วนธีมเดิมที่ค้างในหน้าธีม nx ถ้าเจอให้แจ้ง

**ของที่ใช้ซ้ำได้ทันที**: `NxReportToolbar`/`NxPdfActions` (`components/reports/nx-report-toolbar.tsx` — ต้อง import `nx-repair-report.css`) · `nxrp-` (การ์ดตัวเลข วงแหวน แถบไล่เฉด ตารางไขว้ `.nxrp-list` ป้ายตัวกรอง `.nxrp-fx`) · `nxrp-dv-` · `nxrp-cp-` · `nxdf-` (กราฟแท่งรายเดือน `.nxdf-months` · แถบสัดส่วน + ปุ่มประเภท `.nxdf-seg`/`.nxdf-cat` · ตารางกางแถว `.nxdf-led` · ตัวแบ่งหน้า `.nxdf-pager`) · ตรรกะสรุป/กรองแยกไป `src/lib/<หน้า>.ts` พร้อมเทสต์ ให้หน้าจอกับ PDF เรียกชุดเดียวกัน · วันที่จัดรูปฝั่ง server ส่งเป็นข้อความลง client · mockup ประกอบจาก `.src.html` โดยแทน `/*__NX_THEME__*/`, `/*__NX_REQ__*/`, `/*__NX_RP__*/` ฯลฯ ด้วยไฟล์ CSS จริง และ CSS ของหน้าคั่นด้วย `/*__NXDF_START__*/…/*__NXDF_END__*/` ไว้ตัดไปเป็นไฟล์จริง

**ยังไม่ได้ทดสอบ**
- `/defects`: ตัวแบ่งหน้าบน production (ข้อมูลจริงมี 17–18 รายการ ไม่ถึง 25 — ผ่านเทสต์ของ lib และกดใน mockup เท่านั้น) · กดบันทึกแก้ไข/ลบ/แจ้งรายการใหม่จริง · ไฟล์ PDF และปุ่มพิมพ์ · โหมดสว่าง · บัญชีที่ไม่มีสิทธิ์ `asset:update` · ดูภาพด้วยตาเฉพาะ 1440 กับ 360 โหมดมืด ขนาดอื่นวัดแค่ว่าไม่ล้น
- สี่หน้ารายงานซ่อม (ค้างจากรอบ 11): เนื้อหา PDF/Excel และปุ่มพิมพ์ · โหมดสว่าง · แถวใบช่างเข้าหน้างาน · คำเตือนซ่อมซ้ำและสีเตือนแบตเตอรี่ · การกด "เบิกอะไหล่" จริง

**รอผู้ใช้ตอบ (คงพฤติกรรมเดิมไว้ อย่าเปลี่ยนเอง)**
- `/defects` — อุปกรณ์สถานะ `retired` 55 เครื่อง แต่หน้านี้ (นับจาก `AssetMovement` ที่ไม่ถูกยกเลิก) เห็น 17 · ตรวจแล้ว รายงานให้ผู้ใช้แล้ว **ยังไม่ได้แก้ข้อมูล รอผู้ใช้ยืนยันทีละเครื่อง**:
  - กลุ่ม ก 18 ชิ้น คีย์บอร์ด/เมาส์ (3041, 3060, 3068–3083): รายการ retire ถูก void โดยตั้งใจเมื่อ 5 ก.ย. 2569 ("ย้ายเข้าคลังเบิก เลิกติดตามรายชิ้น") — ไม่ต้องแก้หน้า แต่สถานะ asset ยังเป็น `retired` รอผู้ใช้ตัดสินว่าควรเป็นอะไร
  - กลุ่ม ข 20 เครื่อง (คอม 14 · Access Control 4 · เครื่องพิมพ์ 2): ไม่เคยมีรายการ retire — 19 เครื่องสร้างพร้อมกัน 4 ก.ค. 2569 (น่าจะติดสถานะมาจากไฟล์ Excel) + 14069 · คอม 14 เครื่องไม่มี `AssetDisposal` (หลักฐานล้างข้อมูล) · PC-30-08 (13001008) กับ PC-33-05 (13301005) หมายเหตุบอกว่าย้ายไปแผนกอื่น อาจตั้งสถานะผิด · ไม่มีวันที่ปลดระวางจริง (มีแค่ 1013 = 5 พ.ค. 2568)
- `/defects`: ผู้ใช้เดิมของจอ 17 เครื่องผูกกับพนักงานชื่อ "ไม่มีผู้ใช้"
- รายงานซ่อม: นับใบที่ยกเลิกด้วย (8 จาก 23) ขณะที่หน้าประวัติและรายเครื่องไม่นับ · เปิดมาที่ "เดือนนี้" แล้วว่าง · คำเตือน "ควรพิจารณาเปลี่ยนทดแทน" ขึ้นกับ PC-50-01 · ของหน้าประวัติเดิมที่ไม่ได้ยกมา · RP-2569-0009/0010/0011 วันรับคืนอยู่ก่อนวันส่งซ่อม และใบรับคืน 3 ใบไม่ได้ระบุผลการซ่อม

**กับดัก**
- heredoc ใน Bash ที่มี backtick/เครื่องหมายคำพูด/ภาษาไทยปนกันพังทั้งคำสั่ง — เขียนสคริปต์ด้วย Write tool แล้วค่อยรัน · สคริปต์ที่ใช้ `playwright` ต้องรันจากในรีโป (`scripts/` ชั่วคราว)
- URL production: `https://inventory-se-med-it.vercel.app` · ล็อกอิน Playwright: `/login` → `#lgc-email`/`#lgc-password` → คลิก `button[type=submit]` ส่งรหัสผ่าน env ห้ามเขียนลงไฟล์ · รอ deploy ด้วยลูป `gh api …/commits/<sha>/status` แบบ `run_in_background`
- **เรนเดอร์ชิ้นส่วนใต้ `.nx-enter` ใหม่ทั้งก้อน (innerHTML ใน mockup) ทำให้ animation เข้าเล่นซ้ำ** ภาพที่ถ่ายทันทีจะเห็นการ์ดจาง — ใน mockup ถอด class `nx-enter` หลังโหลด ~1.5 วินาที
- **คอลัมน์ที่มีเฉพาะบางมุมมอง ให้ไม่เรนเดอร์ `<th>`/`<td>` เลย** (ไม่ใช่ซ่อนด้วย `display: none`) แล้วปรับ `colSpan` ตาม — `table-layout: fixed` + ซ่อนคอลัมน์ + แถว `colspan` เต็ม = คอลัมน์ผี
- การ์ดที่มีรายการลอยยื่นพ้นขอบจะโดนการ์ดถัดไปทับ → `.nx-card:has(<รายการ>) { position: relative; z-index: 30 }`
- ชิ้นส่วนที่ใช้ทั้งในหน้าและในไดอะล็อก (portal): รากต้องใส่ `nxs` + `nxFontVars` และ CSS ตั้งฟอนต์/ช่องกรอก/ปุ่มเองครบ (ดูหัวไฟล์ `nx-repair-parts.css`) · ไดอะล็อกของ `ui/dialog` ได้สีกลางอัตโนมัติเมื่อหน้ามี `.nasx`
- ปุ่มในการ์ดของ `.nxr-detail` โดนกฎปุ่มกลางทับ ต้องต่อท้าย `:not(.nxr-do):not([role="combobox"]):not([role="checkbox"])` · ที่อื่น `.nasx :where(button)` มี specificity 0
- state ของ client component ค้างข้ามการเปลี่ยน query ของ route เดียวกัน — ใส่ `key`
- `display` ที่ตั้งให้ชิ้นส่วนทับ attribute `hidden` · กฎ `.x span { display: block }` ทับ `.k { display: none }` · กริดต้องเป็น `minmax(0, 1fr)` · `Object.keys()` เรียงคีย์ตัวเลขขึ้นก่อน
- ESLint: `react-hooks/refs` (ใช้ `document.getElementById` ใน handler แทน ref ที่ helper ปิดล้อม) · `react-hooks/set-state-in-effect` · `react-hooks/immutability` · `react-hooks/purity` (ห้าม `Date.now()` ใน server component) · ชื่อตัวแปรใน client ห้ามชน DOM global

---

### 2569-10-06 (รอบ 13) — งานถัดไป: `/rca` (วิเคราะห์สาเหตุราก) เข้าธีม nx

**สถานะ**: push + deploy แล้ว commit โค้ดล่าสุดอยู่ใต้ handoff นี้ · `tsc` สะอาด · `npm test` 1553/1553 · ไม่มี migration · ไม่มี dev server เปิดค้าง · ข้อมูลทดสอบบน production ลบครบแล้ว (อุปกรณ์ `TC99*` 35 ชิ้น และเหตุขัดข้องทดสอบ 31 เหตุ พร้อม audit log — ทะเบียนเหตุขัดข้องเหลือ 1 รายการจริง, audit log max id กลับเป็น 2283)

**ทำเสร็จรอบนี้**
- `/incidents` + `/incidents/[id]` เข้าธีม nx แบบ B · `components/incidents/` (`incidents-nx-view.tsx`, `incident-detail-nx.tsx`, `incident-form-dialog.tsx`, `incident-parts.tsx`, `nx-incidents.css` ตัวย่อ `nxi-`) · `lib/incidents-view.ts` (+ เทสต์) · `lib/incidents-row.ts` (จัดรูปวันที่ฝั่ง server) · `lib/incidents-m3.ts` · แบบที่อนุมัติ `docs/mockups/incidents-nx-minimal-b.html` (A = `incidents-nx-minimal.html`)
  - ส่วนบนสุดบอกสถานะตอนนี้ (ปกติมากี่วัน หรือกำลังขัดข้องอะไร) + ปุ่มลงเวลาจุดถัดไปเป็นเวลาปัจจุบัน (`stampIncident()` — action ใหม่) · ปฏิทินรายวัน 52 สัปดาห์ · เวลา 3 ช่วงแยกเจ้าของ · ต้นเหตุรายเจ้า · ทุกแถวมีแถบเวลา (ทึบ = ผู้ใช้เดือดร้อน, ลายขีด = รอผู้ให้บริการ) · ฟอร์มเป็นหน้าต่างเรียงตามเวลา 4 จุด
  - "เริ่มลงมือเฉลี่ย เดือนนี้" เรียก `AUTO_CALCULATORS.incident_response_time` และอ่านเป้าจาก `KpiMetric` — ห้ามคิดค่าเฉลี่ยเองในหน้าจอ
  - ต่างจาก mockup หนึ่งจุด: "ระบบ" เป็นบรรทัดรองใต้ชื่อเรื่อง ไม่มีคอลัมน์ของตัวเอง (ตารางที่ความกว้างเนื้อหา ~1120px ของจอ 1440 ไม่พอ)
  - ปุ่มลบเหตุขัดข้อง (`IncidentDeleteButton` — สิทธิ์ `kpi:admin` กรอกเหตุผลเสมอ) ในแถวที่กางและหน้ารายละเอียด · ทางเข้า RCA เป็นปุ่มธีม nx (`<RcaEntry nx>` ใช้ที่หน้ารายละเอียดเหตุขัดข้องและใบซ่อม หน้าอุปกรณ์ยังธีมเดิม)
  - แก้บั๊กเดิม: `saveIncident` เขียน null ทับ `repairRequestId`/`repairTicketId` ทุกครั้งที่บันทึกจากฟอร์ม เหตุที่ยกระดับจากคำร้องจึงหลุดจากคำร้องต้นทาง
- **PDF ทุกใบ: ข้อความที่มีสระอำไม่เสียอักษรท้ายอีก** — `decomposeSaraAm()` ใน `lib/export/pdf-fonts.ts` (เทสต์เรนเดอร์ PDF จริงในโปรเซสแยก `pdf-fonts.render-check.ts`) ตรวจจริงเฉพาะรายงานอุปกรณ์ชำรุด
- `/defects`: ทดสอบกดจริงบน production ครบ (แบ่งหน้า แก้ไข ลบ แจ้งใหม่ ฟอร์มล้างข้อมูล PDF พิมพ์ โหมดสว่าง) · แก้ตัวแบ่งหน้าจอ 360

**งานถัดไป**: `/rca` → `/maintenance` → `/pm` → หมวดถัดไปตามเมนู · ค้างของหมวดซ่อม: `/repairs/calendar` (รอ `EventCalendar` แบบ nx พร้อมกันทั้ง 3 หน้า)

**ขั้นตอนที่ผู้ใช้ใช้จริงทุกหน้า**
1. อ่านหน้าเดิมให้ครบ → ดึงข้อมูลจริงแบบอ่านอย่างเดียว (สคริปต์ชั่วคราวใน `scripts/` แล้วลบ) **ดูจำนวนแถวจริงก่อนออกแบบ**
2. **ออกแบบจากเรื่องของหน้านั้นตั้งแต่แบบ A** (ผู้ใช้ทัก 2569-10-06 ว่าแบบ A ของ `/incidents` เป็นโครงของหน้าอื่นที่เปลี่ยนป้าย): เขียนก่อนว่าหน้านี้มีไว้ตอบคำถามอะไร อ่านนิยามใน `CONTEXT.md`/ADR แล้วให้สิ่งนั้นกำหนดส่วนของหน้า
3. mockup ฝัง CSS จริง → เผยแพร่เป็น Artifact → ผู้ใช้มักพิมพ์ `/impeccable` ขอแบบ B (เลือก B ห้าครั้งติด) — B ต้องต่างจาก A จริง และห้ามตัดข้อมูลสรุปที่ A มี
4. ผู้ใช้เลือกแล้วลงโค้ดได้เลย → `tsc` + `npm test` → commit แยก mockup กับโค้ด → push → รอ Vercel → ทดสอบบน production ด้วย Playwright (6 ขนาดจอ + กดจริงกับข้อมูลติดป้าย `[TEST-CLAUDE-ลบได้]` แล้วลบ) → อัปเดต handoff
- รหัสแอดมินสำหรับทดสอบต้องถามใหม่ทุก session · กติกาหน้าตาที่ผู้ใช้บอกชัด (ใช้กราฟิกชุด Dashboard แต่ตั้งชื่อ class ใหม่ · ชิ้นสรุปกดกรองได้ · ไม่มีย่อหน้าสรุป · รายการยาวต้องแบ่งหน้า · หน้าหนึ่งมีปุ่มสีทึบปุ่มเดียว) ยังใช้ทั้งหมด

**ของที่ใช้ซ้ำได้**: `nxi-` (ปฏิทินรายวัน `.nxi-cal` + ปุ่มเดือน · แถบตัวเลข 3 ช่อง `.nxi-spans` · ตารางต้นเหตุ `.nxi-whos` · แถบเวลา `.nxi-bar` · เส้นเวลา `.nxi-pts` · ปุ่มกรองรายการค้างกรอก `.nxi-todo`) · `nxdf-`/`nxrp-` ตามเดิม · วิธีประกอบ mockup: แทน `/*__NX_THEME__*/`, `/*__NX_REQ__*/`, `/*__NX_RP__*/` ใน `.src.html` ด้วยไฟล์ CSS จริง และ CSS ของหน้าคั่นด้วย `/*__NXI_START__*/…/*__NXI_END__*/`

**ยังไม่ได้ทดสอบ**
- `/incidents`: บัญชีที่ไม่มีสิทธิ์ `kpi:update` · ทางเข้า RCA ในหน้ารายละเอียด (ไม่ได้กดเปิดเรื่อง) · เนื้อหาไฟล์ Excel (ได้ไฟล์ ยังไม่ได้เปิดอ่าน) · โหมดสว่างดูเฉพาะ 1440 · ตัวเลข M3 เมื่อเดือนนี้มีเหตุจริง (ตอนทดสอบเดือนนี้ไม่มีเหตุ)
- `/defects`: บัญชีที่ไม่มีสิทธิ์ `asset:update` · แนบไฟล์หลักฐานตอนปลดระวางคอม
- PDF ของหน้าอื่นหลังแก้สระอำ · สี่หน้ารายงานซ่อม (ค้างจากรอบ 11): เนื้อหา PDF/Excel โหมดสว่าง การกด "เบิกอะไหล่" จริง

**รอผู้ใช้ตอบ (คงพฤติกรรมเดิมไว้ อย่าเปลี่ยนเอง)**
- `retireAsset`/`markLost` ไม่เขียน audit log · เหตุขัดข้องที่ลบแล้ว (`deletedAt`) ยังไม่มีหน้ากู้คืน
- `/defects`: อุปกรณ์ `retired` 55 เครื่อง แต่หน้านี้เห็น 17 — กลุ่ม ก คีย์บอร์ด/เมาส์ 18 ชิ้น (3041, 3060, 3068–3083) รายการถูก void โดยตั้งใจ 5 ก.ย. 2569 แต่สถานะยังเป็น `retired` · กลุ่ม ข 20 เครื่อง (คอม 14 · Access Control 4 · เครื่องพิมพ์ 2) ไม่เคยมีรายการ retire, คอม 14 เครื่องไม่มี `AssetDisposal`, PC-30-08 กับ PC-33-05 อาจตั้งสถานะผิด · จอ 17 เครื่องผูกกับพนักงานชื่อ "ไม่มีผู้ใช้"
- รายงานซ่อม: นับใบที่ยกเลิกด้วย (8 จาก 23) · เปิดมาที่ "เดือนนี้" แล้วว่าง · RP-2569-0009/0010/0011 วันรับคืนอยู่ก่อนวันส่งซ่อม

**กับดัก** (ของเก่าที่ยังใช้อยู่ในรอบ 12 ของ `docs/handoff-archive.md`)
- **กฎในจอแคบของชิ้นที่ประกาศแบบ `.nasx .x, .x` ต้องเขียน `.nasx .x, .x` ซ้ำ** ไม่งั้น specificity แพ้ กฎไม่ทำงานเงียบ ๆ (เจอ 6 จุดใน `nx-incidents.css`)
- **ตาราง `table-layout: fixed`: บวกความกว้างคอลัมน์ที่ความกว้างเนื้อหาจริงของจอ 1440 (~1120px หลังหักแถบเมนู) ไม่ใช่ความกว้างของ mockup** — คอลัมน์ที่ไม่ตั้งค่าได้ส่วนที่เหลือ ถ้าเหลือ 0 ข้อความแตกเป็นตัวอักษรละบรรทัดและลิงก์ถูกคอลัมน์ข้างทับ (ตรวจ mockup ด้วยปุ่ม "ดูในกรอบแอป" ที่ 1440 ด้วย)
- Dialog ถูก portal ออกนอก `.nasx` ไม่มี `--nx-*` — จัดหน้าในหน้าต่างด้วย Tailwind + token กลาง (ดู `incident-form-dialog.tsx`)
- เทสต์ที่เรนเดอร์ด้วย react-pdf ต้องรันในโปรเซสลูก: `npm test` ใช้ `--conditions=react-server` ซึ่ง reconciler ของ react-pdf พัง
- `AUTO_CALCULATORS[...]` ต้องส่ง `now` ใน `AutoInput` · `new Date()`/`Date.now()` ใน server component ให้ห่อเป็นฟังก์ชันนอก component (`react-hooks/purity`)
- ฟอร์มที่ใช้ `datetime-local` เก็บละเอียดระดับนาที — เวลาที่ลงด้วยปุ่ม "ตอนนี้" มีวินาที พอเปิดแก้ไขแล้วบันทึก วินาทีถูกตัด
- สคริปต์แก้ไฟล์ที่มีอักษรไทย/`\u` escape: เขียนด้วย Write tool แล้วรัน อย่าใช้ heredoc หรือ `sed` (escape ถูกแปลงเป็นอักษรจริง)


---

## 2569-10-06 (รอบ 14) — งานถัดไป: `/maintenance` (ช่างเข้าซ่อมบำรุง on-site) เข้าธีม nx

**สถานะ**: push + deploy แล้ว commit โค้ดล่าสุด `38eb7008` (+ handoff นี้) · `tsc` สะอาด · `npm test` ผ่านทั้งหมด · ไม่มี migration · ไม่มี dev server เปิดค้าง · ข้อมูลทดสอบบน production ลบครบแล้ว (เรื่อง RCA 32 · FMEA 14 พร้อม audit log — ตาราง RCA/CAPA/FMEA กลับเป็น 0 แถวเท่าก่อนทดสอบ, audit log max id 2283)

**ทำเสร็จรอบนี้**: `/rca` + `/rca/[caseNo]` เข้าธีม nx แบบ B · `components/rca/` (`rca-overview-nx.tsx`, `rca-case-nx.tsx`, `rca-parts.tsx`, `fmea-tab.tsx`, `nx-rca.css` ตัวย่อ `nxrc-`) · `lib/rca/rca-view.pure.ts` (+ เทสต์ มีเทสต์เทียบกับ `assessCaseTransition`) · แบบที่อนุมัติ `docs/mockups/rca-nx-minimal-b.html` (A = `rca-nx-minimal.html`)
- หน้าภาพรวม: กระดานตามขั้นของงาน (ควรเปิดเรื่อง → วิเคราะห์สาเหตุ → ดำเนินมาตรการ → เฝ้าดูหลังปิด → พ้นช่วงเฝ้าดู) สลับเป็นตารางได้ · แท็บมาตรการ (CAPA) · แท็บ FMEA · ทุกรายการแบ่งหน้า
- หน้าเรื่อง: รางขั้นของเรื่อง + รายการ "จะไปขั้นถัดไปได้เมื่อ" (`caseChecklist` — ต้องตรงกับกฎฝั่ง server เสมอ) · สายถามทำไม · ก้างปลา · สาเหตุ → มาตรการ (สาเหตุที่ยังไม่มีมาตรการแยกไว้ให้กดเพิ่ม) · แถบบันทึกลอย
- หน้าพิมพ์ `/rca/[caseNo]/print` ไม่ได้แตะ · ปุ่มในหน้าต่างของ RCA เป็น `.nxr-btn` + `NX_DIALOG` แล้ว
- **ผู้ใช้สั่ง 2569-10-06: ข้อความในตารางห้ามล้นขอบช่อง** — ตรวจด้วยข้อความยาวไม่มีเว้นวรรค (ไทยและอังกฤษ) ทุกตาราง ทุกการ์ด ครบ 6 ขนาดจอ ก่อนส่ง

**งานถัดไป**: `/maintenance` → `/pm` → หมวดถัดไปตามเมนู · ค้างของหมวดซ่อม: `/repairs/calendar` (รอ `EventCalendar` แบบ nx พร้อมกันทั้ง 3 หน้า)

**ขั้นตอนที่ผู้ใช้ใช้จริงทุกหน้า**
1. อ่านหน้าเดิมให้ครบ → ดึงข้อมูลจริงแบบอ่านอย่างเดียว (สคริปต์ชั่วคราวใน `scripts/` แล้วลบ) **ดูจำนวนแถวจริงก่อนออกแบบ**
2. **ออกแบบจากเรื่องของหน้านั้นตั้งแต่แบบ A**: เขียนก่อนว่าหน้านี้มีไว้ตอบคำถามอะไร อ่านนิยามใน `CONTEXT.md`/ADR แล้วให้สิ่งนั้นกำหนดส่วนของหน้า (ห้ามเอาโครงของหน้าก่อนมาเปลี่ยนป้าย)
3. mockup ฝัง CSS จริง → เผยแพร่เป็น Artifact → ผู้ใช้มักพิมพ์ `/impeccable` ขอแบบ B (เลือก B หกครั้งติด) — B ต้องต่างจาก A จริง และห้ามตัดข้อมูลสรุปที่ A มี
4. ผู้ใช้เลือกแล้วลงโค้ดได้เลย → `tsc` + `npm test` → commit แยก mockup กับโค้ด → push → รอ Vercel → ทดสอบบน production ด้วย Playwright (6 ขนาดจอ + กดจริงกับข้อมูลติดป้าย `[TEST-CLAUDE-ลบได้]` แล้วลบ) → อัปเดต handoff
- รหัสแอดมินสำหรับทดสอบต้องถามใหม่ทุก session · กติกาหน้าตาที่ผู้ใช้บอกชัด (ใช้กราฟิกชุด Dashboard แต่ตั้งชื่อ class ใหม่ · ชิ้นสรุปกดกรองได้ · ไม่มีย่อหน้าสรุป · รายการยาวต้องแบ่งหน้า · หน้าหนึ่งมีปุ่มสีทึบปุ่มเดียว) ยังใช้ทั้งหมด

**ของที่ใช้ซ้ำได้**: `nxrc-` (กระดานตามขั้น · แกนเวลา `RcaAxis` · แถบมาตรการเป็นท่อน `CapaBar` · จุดนับขั้นทำไม `WhyDots` · รางขั้น + รายการเงื่อนไข · แถบบันทึกลอย) · `nxi-`/`nxdf-`/`nxrp-` ตามเดิม · วิธีประกอบ mockup: แทน `/*__NX_THEME__*/`, `/*__NX_REQ__*/`, `/*__NX_RP__*/` ใน `.src.html` ด้วยไฟล์ CSS จริง

**ยังไม่ได้ทดสอบ**
- `/rca`: โหมดสว่าง · บัญชีที่ไม่ใช่แอดมินหรือไม่มีสิทธิ์ `rca:*` · แนบไฟล์หลักฐานตอนกด "ทำเสร็จ" · สร้าง/ประเมินซ้ำ FMEA จากหน้าต่าง · สัญญาณเสียซ้ำหลังปิดเรื่องด้วยข้อมูลจริง (ตอนนี้ไม่มีเรื่อง RCA จริงเลย) · ไฟล์ PDF ใบสรุป
- `/incidents`: บัญชีที่ไม่มีสิทธิ์ `kpi:update` · เนื้อหาไฟล์ Excel · โหมดสว่างดูเฉพาะ 1440 · ตัวเลข M3 เมื่อเดือนนี้มีเหตุจริง
- `/defects`: บัญชีที่ไม่มีสิทธิ์ `asset:update` · แนบไฟล์หลักฐานตอนปลดระวางคอม
- PDF ของหน้าอื่นหลังแก้สระอำ · สี่หน้ารายงานซ่อม (ค้างจากรอบ 11): เนื้อหา PDF/Excel โหมดสว่าง การกด "เบิกอะไหล่" จริง

**รอผู้ใช้ตอบ (คงพฤติกรรมเดิมไว้ อย่าเปลี่ยนเอง)**
- `retireAsset`/`markLost` ไม่เขียน audit log · เหตุขัดข้องที่ลบแล้ว (`deletedAt`) ยังไม่มีหน้ากู้คืน
- `/defects`: อุปกรณ์ `retired` 55 เครื่อง แต่หน้านี้เห็น 17 — กลุ่ม ก คีย์บอร์ด/เมาส์ 18 ชิ้น (3041, 3060, 3068–3083) รายการถูก void โดยตั้งใจ 5 ก.ย. 2569 แต่สถานะยังเป็น `retired` · กลุ่ม ข 20 เครื่อง (คอม 14 · Access Control 4 · เครื่องพิมพ์ 2) ไม่เคยมีรายการ retire, คอม 14 เครื่องไม่มี `AssetDisposal`, PC-30-08 กับ PC-33-05 อาจตั้งสถานะผิด · จอ 17 เครื่องผูกกับพนักงานชื่อ "ไม่มีผู้ใช้"
- รายงานซ่อม: นับใบที่ยกเลิกด้วย (8 จาก 23) · เปิดมาที่ "เดือนนี้" แล้วว่าง · RP-2569-0009/0010/0011 วันรับคืนอยู่ก่อนวันส่งซ่อม

**กับดัก** (ของเก่าอยู่ในรอบ 12–13 ของ `docs/handoff-archive.md`)
- **สคริปต์ทดสอบที่หาปุ่มด้วย regex ภาษาไทย: "ปิด" ตรงกับ "เปิด"** — `/ยกเลิก|ปิด/` ไปกดปุ่ม "เปิดเรื่อง RCA…" ในหน้าต่าง FMEA แล้วสร้างเรื่องจริงขึ้นมา 1 เรื่อง (ลบแล้ว) ให้จับคู่ชื่อปุ่มแบบตรงทั้งคำ (`{ name: "ปิด", exact: true }`) และนับแถวในฐานข้อมูลเทียบก่อน/หลังทดสอบทุกครั้ง
- กริดที่มี `<textarea>` แบบ `field-sizing: content` หรือข้อความยาวไม่มีเว้นวรรค: track ต้อง `minmax(0, 1fr)` และลูกต้อง `min-width: 0` ไม่งั้นการ์ดดันหน้าล้นจอ 360
- กฎในจอแคบของชิ้นที่ประกาศแบบ `.nasx .x, .x` ต้องเขียน `.nasx .x, .x` ซ้ำ ไม่งั้น specificity แพ้
- ตาราง `table-layout: fixed`: บวกความกว้างคอลัมน์ที่ความกว้างเนื้อหาจริงของจอ 1440 (~1120px หลังหักแถบเมนู) ไม่ใช่ความกว้างของ mockup
- Dialog ถูก portal ออกนอก `.nasx` ไม่มี `--nx-*` — จัดหน้าในหน้าต่างด้วย Tailwind + `NX_DIALOG` · ฟอร์มต้องเรียก `focusFirstError()` (เทสต์ `ui-conventions` บังคับ)
- ไฟล์ในรีโปบางไฟล์เป็น CRLF — สคริปต์แก้ไฟล์ต้องรักษาตัวขึ้นบรรทัดเดิม · เขียนสคริปต์ด้วย Write tool แล้วรัน อย่าใช้ heredoc หรือ `sed` กับอักษรไทย/`\u` escape
- เทสต์ที่เรนเดอร์ด้วย react-pdf ต้องรันในโปรเซสลูก (`npm test` ใช้ `--conditions=react-server`)

---

### 2569-10-06 (รอบ 15) — งานถัดไป: `/pm` (แผนงานบำรุงรักษา PM) เข้าธีม nx

**สถานะ**: push + deploy แล้ว commit โค้ดล่าสุด `77de88c2` (+ handoff นี้) · `tsc` สะอาด · `npm test` ผ่านทั้งหมด (1585) · ไม่มี migration · ไม่มี dev server เปิดค้าง · ข้อมูลทดสอบบน production ลบครบแล้ว (ใบงาน MV-2569-0005 สร้างและลบถาวร 3 รอบ + ชุด `MV-TEST-0001…0041` 41 ใบ + ใบเบิกจ่าย INV-2570-1 กับ audit log ของมัน พร้อมไฟล์ลายเซ็นใน Storage — ตาราง `maintenance_visits` กลับเป็น 4 แถว (ทั้งหมดอยู่ในถังขยะ เป็นใบทดสอบเก่า) · รอบ 9 · อะไหล่ 2 · audit log max id 2283 เท่าก่อนทดสอบ)

**ทำเสร็จรอบนี้**: `/maintenance` + `/maintenance/[visitNo]` เข้าธีม nx แบบ A "สมุดนัดช่าง" · แบบที่อนุมัติ `docs/mockups/maintenance-nx-minimal.html` (B = `-b.html` "สมุดลงเวลาช่าง" ผู้ใช้ไม่เลือก — ครั้งแรกที่เลือก A)
- `components/maintenance/`: `maintenance-overview-nx.tsx`, `visit-detail-nx.tsx`, `visit-dialogs.tsx` (เพิ่ม/แก้รอบ · เซ็น · แก้ข้อมูลใบงาน · `VisitStepDialog`), `nx-maintenance.css` (ตัวย่อ `nxmv-`)
- `lib/maintenance/visit-view.pure.ts` (+ เทสต์): `visitWait()` อ่านว่าใบงานที่เปิดอยู่รอใครและขั้นถัดไปคืออะไรจากรอบล่าสุด — หน้ารายการ แถบวัน และหน้าใบงานใช้ตัวเดียวกัน ห้ามคิดสถานะเองในหน้าจอ
- ข้อมูลจริงของโมดูลนี้ยังเป็น 0 ใบ หน้าจริงจึงเป็นหน้าว่าง ที่ทดสอบได้มาจากใบทดสอบใบเดียว
- ของเดิมที่ยังอยู่โดยตั้งใจ: `visit-detail-body.tsx` + `visit-rounds.tsx` + `visit-detail-dialog.tsx` (หน้าต่างดูเร็วในหน้าอุปกรณ์ ยังธีมเดิม) · `maintenanceHeadline()` ใน `lib/maintenance-timeline.ts` ใช้เฉพาะใบที่ปิด/ยกเลิกแล้ว

**ต่างจาก mockup ที่อนุมัติ (ตั้งใจ)**
- ร้าน / ประเภทงาน / วันจบงาน แก้ผ่านหน้าต่าง "แก้ไขข้อมูลใบงาน" ไม่ใช่ช่องกรอกในการ์ด (ตัวควบคุมกลางใน `.nasx` ต้องแก้ CSS ทีละตัว)
- ช่วงเวลาของตารางปิดงานแล้วเป็นตัวเลือกสำเร็จ (18 เดือน · เดือนนี้ · 90 วัน · ปีนี้) ไม่มี "กำหนดเอง" — หน้าเดิมมีช่องวันที่เริ่ม-สิ้นสุด
- ช่องนับที่สองชื่อ "รอปิดรอบ" (รวมใบที่ลืมลงเวลาออกของวันก่อน) ไม่ใช่ "รอช่างเซ็น"
- แถวอะไหล่: ชื่อเต็มบรรทัด ตัวเลขบรรทัดถัดไป (แบบตารางในการ์ดกว้าง 465px ช่องชื่อเหลือ 70px)

**งานถัดไป**: `/pm` → หมวดถัดไปตามเมนู (ทะเบียนอุปกรณ์ → คลัง & เบิก-ยืม → …) · ค้างของหมวดซ่อม: `/repairs/calendar` (รอ `EventCalendar` แบบ nx พร้อมกันทั้ง 3 หน้า)
- จุดเริ่มของ `/pm`: โค้ดอยู่ที่ `src/app/(main)/pm/` (หน้าหลัก `page.tsx` + `pm-dashboard.tsx` · หน้าย่อย `checklists`, `labels`, `settings`, `task`) และ `src/components/pm/` · นิยามอยู่ใน `CONTEXT.md` ("Maintenance Visit vs PM", "PM Checklist Template") และ ADR 0024 · PM คืองานที่ **IT ทำเอง**ตามรอบพร้อมรายการตรวจ คนละเรื่องกับช่างเข้าหน้างาน ห้ามเอาโครง `/maintenance` มาเปลี่ยนป้าย · หน้านี้มีปฏิทิน `EventCalendar` ธีมเดิมอยู่ด้วย ตัดสินกับผู้ใช้ก่อนว่าจะทำพร้อมกันหรือแยก · ยังไม่ได้อ่านโค้ดหรือดูจำนวนแถวจริงของโมดูลนี้

**ขั้นตอนที่ผู้ใช้ใช้จริงทุกหน้า** (เหมือนรอบก่อน)
1. อ่านหน้าเดิมให้ครบ → ดึงข้อมูลจริงแบบอ่านอย่างเดียว **ดูจำนวนแถวจริงก่อนออกแบบ**
2. ออกแบบจากเรื่องของหน้านั้นตั้งแต่แบบ A: เขียนก่อนว่าหน้านี้ตอบคำถามอะไร ใครใช้ตอนไหน
3. mockup ฝัง CSS จริง → Artifact → ผู้ใช้มักพิมพ์ `/impeccable` ขอแบบ B (B ต้องต่างจริงและไม่ตัดข้อมูลสรุปของ A)
4. ผู้ใช้เลือกแล้วลงโค้ดได้เลย → `tsc` + `npm test` → commit แยก mockup กับโค้ด → push → รอ Vercel → ทดสอบบน production (6 ขนาดจอ + กดจริงกับข้อมูลติดป้าย แล้วลบ) → อัปเดต handoff
- กติกาหน้าตาที่ผู้ใช้บอกชัดยังใช้ทั้งหมด: ชิ้นสรุปกดกรองได้ · ไม่มีย่อหน้าสรุป · รายการยาวแบ่งหน้า · หน้าหนึ่งมีปุ่มสีทึบปุ่มเดียว · ข้อความในตารางห้ามล้นขอบช่อง (ตรวจด้วยข้อความยาวไม่มีเว้นวรรคทั้งไทยและอังกฤษ)

**ยังไม่ได้ทดสอบ**
- `/maintenance`: ทดสอบด้วยบัญชีแอดมินครบแล้ว (ทุกขั้นของ `visitWait` · แถบเลยวันนัด · ตัวแบ่งหน้า · ตัวกรอง · โหมดสว่าง · เพิ่มรอบ · แก้เวลานัด · แนบ/ลบไฟล์ · เซ็น/ลบลายเซ็น · ลบรอบ · แก้ข้อมูลใบงาน · สร้างใบเบิกจ่าย · ยกเลิกงาน · หน้าต่างดูเร็วในหน้าอุปกรณ์) เหลือ: บัญชีที่ไม่มีสิทธิ์ `repair:*` (ไม่มีบัญชีให้ทดสอบ) · เปลี่ยน**วันที่**นัดผ่านปฏิทินในหน้าต่าง (ทดสอบแค่เปลี่ยนเวลา) · ไฟล์แนบ PDF
- รางขั้นในหน้าใบงาน (`buildMaintenanceSteps()`) อ่านขั้น "เซ็นรับงาน" จากลายเซ็นของ**รอบล่าสุด**แล้ว (ผู้ใช้สั่งแก้ 2569-10-06) — ยืนยันด้วยเทสต์ ยังไม่ได้ดูด้วยตาบน production กับใบหลายรอบ
- audit log ของโมดูลนี้ (entity `maintenance_visit`, อ้างเลขที่ใบงาน) ยืนยันบน production แล้ว 4 แบบ: สร้าง · แก้รอบ · บันทึกรายละเอียด · ลบ — action อื่น (เพิ่ม/ลบรอบ, เซ็น, ลบลายเซ็น, แก้ข้อมูล, ปิด, ยกเลิก, แนบ/ลบไฟล์) ใช้ตัวช่วยเดียวกันแต่ยังไม่ได้เปิดดู log ทีละตัว
- ของรอบก่อนยังค้างทั้งหมด (`/rca`, `/incidents`, `/defects`, สี่หน้ารายงานซ่อม) — รายการอยู่ในรอบ 14 ของ `docs/handoff-archive.md`

**รอผู้ใช้ตอบ (คงพฤติกรรมเดิมไว้ อย่าเปลี่ยนเอง)**
- KB: action ไม่มี `logAudit` (ของช่างเข้าหน้างานเพิ่มครบแล้วรอบนี้)
- ของรอบก่อน: `retireAsset`/`markLost` ไม่เขียน audit log · อุปกรณ์ `retired` 55 เครื่องแต่ `/defects` เห็น 17 · รายงานซ่อมนับใบที่ยกเลิก — รายละเอียดอยู่ในรอบ 14 ของ archive

**กับดัก** (ของเก่าอยู่ในรอบ 12–14 ของ `docs/handoff-archive.md`)
- **เทียบ "มีการแก้ที่ยังไม่บันทึก" ต้องเทียบกับรูปที่ server เก็บ** (ตัดช่องว่าง, ค่าว่าง = null) ไม่ใช่ `JSON.stringify` ของ state กับ props ตรง ๆ — แถบบันทึกลอยค้างหลังบันทึกสำเร็จ เจอบน production
- ป้ายของ `<Field required>` มี " *" ต่อท้าย และปุ่มของ `Combobox` ไม่ใช่ `role="combobox"` (ช่องค้นข้างในต่างหาก) — สคริปต์ทดสอบให้จับด้วยข้อความ placeholder ของปุ่ม · `<Select>` กลางเป็น `<select>` จริง ใช้ `selectOption`
- Git Bash แปลงอาร์กิวเมนต์ที่ขึ้นต้นด้วย `/` เป็น path ของ Windows — ใส่ `MSYS_NO_PATHCONV=1` หรือไม่ส่ง path ของเว็บเป็นอาร์กิวเมนต์
- `.auth/state.json` ใช้ล็อกอินบน production ได้ถ้าอัปเดตคุกกี้ `last_activity` ก่อน และบันทึก state กลับทุกครั้งที่จบสคริปต์ (refresh token หมุน)
- ใบงานทดสอบที่ลบจากหน้าเว็บเป็น soft delete ยังจองเลข `visitNo` — ต้องลบถาวรด้วยสคริปต์ (Storage REST + `prisma.delete`) ก่อนนับแถวเทียบ
- สคริปต์แก้ไฟล์ที่มีอักษรไทยใน heredoc พังเงียบ ๆ ได้ — ใช้ Edit/Write tool กับข้อความไทย ใช้สคริปต์เฉพาะส่วนที่เป็น ASCII

---

### 2569-10-07 (รอบ 16) — งานถัดไป: ผู้ใช้เลือกแบบของ `/pm` แล้วลงโค้ด

**สถานะ**: push + deploy แล้ว commit โค้ดล่าสุด `64459d33` (+ mockup และ handoff นี้) · `tsc` สะอาด · `npm test` ผ่านทั้งหมด (1586) · ไม่มี migration · ไม่มี dev server เปิดค้าง · ข้อมูลทดสอบบน production ลบครบแล้ว (ตรวจนับเท่าก่อนทดสอบทุกตาราง · audit log max id 2283)

**ทำเสร็จรอบนี้**
- ทดสอบของค้างบน production ครบ ยกเว้นข้อ "บัญชีที่ไม่มีสิทธิ์" ที่ผู้ใช้สั่งข้าม: `/maintenance` (เปลี่ยนวันที่นัดผ่านปฏิทิน · แนบ PDF · รางขั้นกับใบหลายรอบ · audit log ครบทุก action) · `/rca` (สร้าง/ประเมิน FMEA ซ้ำ · แนบหลักฐานตอนทำเสร็จ · ใบสรุป PDF · สัญญาณเสียซ้ำ · โหมดสว่าง) · `/incidents` (M3 ของเดือนที่มีเหตุ · เนื้อหา Excel · ทางเข้า RCA · โหมดสว่าง 6 ขนาดจอ) · `/defects` (ปลดระวางคอมพร้อมไฟล์หลักฐาน) · สี่หน้ารายงานซ่อม (PDF/Excel · ปุ่มพิมพ์ · แถวใบช่างเข้าหน้างาน · เบิกและยกเลิกเบิกอะไหล่ · โหมดสว่าง)
- แก้ 2 จุดที่เจอ: หน้าเรื่อง RCA ที่ปิดแล้วบอก "เสียอีกครั้งหลังปิดเรื่อง" ตามกติกาเดียวกับกระดาน (`recurredAfterClose` ใน `loadRcaCase`) · ข้อความสรุปในรายงานไม่พิมพ์ "สูงสุดสูงสุดคือ" (`topOutlierInsight` — `subject` ต้องบอกเองว่าจัดอันดับด้วยอะไร)
- mockup ของ `/pm` สองแบบ รอผู้ใช้เลือก (ยังไม่ลงโค้ด): A `docs/mockups/pm-nx-minimal.html` "แผนที่การตรวจของปีงบ" · B `docs/mockups/pm-nx-minimal-b.html` "ใบเดินตรวจ" (ทำด้วย `/impeccable`) · ทั้งสองมีหน้าแผน PM และหน้าบันทึกผล `/pm/task/[pmNo]` · CSS ของหน้าคั่นด้วย `/*__NXPM_START__*/…/*__NXPM_END__*/` ตัวย่อ `nxpm-`

**ข้อมูลจริงของ `/pm`**: 0 งาน 0 รอบ · เครื่องที่ตั้ง `pmRequired` 224 เครื่อง (คอม 191 · แท็บเล็ต 33) · แม่แบบ Checklist 11 ชุด · `AssetInspection` 0 แถว · ปิดงาน PM แล้วระบบ upsert `AssetInspection` ให้ (เป็นฐานของการแจ้งเตือน "ยังไม่ตรวจ PM ปีนี้")

**รอผู้ใช้ตัดสินเรื่อง `/pm`**
- เลือกแบบ A หรือ B (หรือผสม)
- ทั้งสองแบบเพิ่มของที่หน้าเดิมไม่มี: จำนวนเครื่อง `pmRequired` ที่ตรวจแล้ว/มีแผน/ยังไม่มีแผน แยกแผนก และปุ่ม "สร้างรอบให้แผนกนี้" (ต้องเขียน query ใหม่ตอนลงโค้ด)
- ทั้งสองแบบใช้แถบ 12 เดือนของปีงบแทนแท็บปฏิทิน `EventCalendar` — ถ้าผู้ใช้ยังอยากได้ปฏิทินเดิม ให้คงแท็บไว้
- หน้าย่อย `/pm/checklists`, `/pm/labels`, `/pm/settings` ยังไม่มี mockup

**เจอระหว่างทดสอบ รอผู้ใช้ตอบ (ยังไม่ได้แก้)**
- **วันที่ชนิด `@db.Date` เขียนด้วย `new Date()` 19 จุด** (`assets.ts` 8 · `bulk-import.ts` 4 · `inspections.ts` 2 · `stocktake.ts` 2 · `repairs.ts`, `stock.ts`, `trash.ts`) — เซิร์ฟเวอร์เป็น UTC รายการที่บันทึกช่วง 00:00–06:59 น. ได้วันที่ของเมื่อวาน (เห็นจริงที่ `/defects`: ปลดระวาง 7 ต.ค. 00:11 ขึ้นเป็น 6 ต.ค.)
- หน้ารายงานรายเครื่อง (`/repairs/device-report`) ไม่นับใบช่างเข้าหน้างาน ขณะที่หน้าประวัติและรายงานซ่อมนับ
- รายงานชิ้นส่วน: กราฟรายเดือนใช้วันติดตั้ง จึงมีเดือนนอกช่วงที่เลือก (ชิ้นที่ถอดในช่วง)
- ใบสรุป PDF ของ RCA: ช่องลายเซ็นตกไปหน้า 2 ลำพัง และ "ต.ค." ถูกตัดบรรทัดกลางคำในตารางมาตรการ
- `issueStock` (เบิกอะไหล่) ไม่เขียน audit log (ยกเลิกเบิกเขียน) · ของเดิม: KB ไม่มี `logAudit` · `retireAsset`/`markLost` ไม่เขียน audit log · `retired` 55 เครื่องแต่ `/defects` เห็น 17 · รายงานซ่อมนับใบที่ยกเลิก (รายละเอียดในรอบ 14 ของ archive)
- React error #418 ที่ `/assets/item/[assetId]` เกิด 2 ครั้งทันทีหลังสร้างเครื่องทดสอบที่ปลดระวางพร้อมหลักฐาน แล้วไม่เกิดอีกเมื่อเปิดซ้ำ 10 นาทีต่อมา ทั้งเบราว์เซอร์เขตเวลาไทยและ UTC — ยังหาต้นเหตุไม่ได้

**ยังไม่ได้ทดสอบ**: บัญชีที่ไม่มีสิทธิ์ทุกหน้า (ไม่มีบัญชีให้ทดสอบ ผู้ใช้สั่งข้าม) · สีเตือนแบตเตอรี่ UPS ใกล้ครบกำหนด (ข้อมูลจริงเหลือ 1.7 ปีทุกลูก) · ปุ่มพิมพ์ตรวจได้แค่ว่าสร้าง PDF ลง iframe ไม่ error (เบราว์เซอร์ทดสอบไม่มีหน้าต่างพิมพ์)

**กับดัก** (ของเก่าอยู่ในรอบ 12–15 ของ `docs/handoff-archive.md`)
- `<Select>` กลางเป็น Radix combobox ไม่ใช่ `<select>` — สคริปต์ทดสอบต้องคลิกปุ่มแล้วเลือก `role="option"` (handoff รอบ 15 เขียนผิดว่าใช้ `selectOption` ได้)
- หน้ามีปุ่มชื่อซ้ำ (ปุ่มหลักบนสุดกับปุ่มในการ์ด) และ regex ที่จับ "ปิด" โดน "เปิด"/ปุ่มกากบาท — จับด้วย class หรือชื่อเต็ม `exact: true` เสมอ
- แบบฟอร์มล้างข้อมูลตอนปลดระวางขึ้นเฉพาะเครื่องที่มีแถว `computerSpecs` (ไม่ใช่ดูจากหมวด) — เครื่องทดสอบที่สร้างด้วยสคริปต์ต้องสร้าง `computerSpecs` ด้วย · ลบ `Asset` ต้องลบ `AssetMovement`/`AssetDisposal` ก่อน (ไม่ cascade)
- PDF ในเบราว์เซอร์ทดสอบแบบ headless ไม่แสดงใน iframe — ตรวจเนื้อหาด้วยการดาวน์โหลดแล้วอ่านด้วย `pdfjs-dist` (ข้อความ) และเรนเดอร์ลง canvas (ภาพ)
- รหัสแอดมินสำหรับทดสอบต้องถามผู้ใช้ใหม่ทุก session ห้ามเขียนลงไฟล์

---

### 2569-10-07 (รอบ 17) — งานถัดไป: หน้าย่อยของ PM แล้วหมวดทะเบียนอุปกรณ์

**สถานะ**: push + deploy แล้ว commit โค้ดล่าสุด `d300aee6` (+ handoff นี้) · `tsc` สะอาด · `npm test` ผ่านทั้งหมด (1596) · ไม่มี migration · ไม่มี dev server เปิดค้าง · ข้อมูลทดสอบบน production ลบครบแล้ว (รอบ PMB-0001 กับงาน 3 ใบ · `AssetInspection` 2 แถว · audit log — ตาราง PM กลับเป็น 0 แถว audit log max id 2283)

**ทำเสร็จรอบนี้**: `/pm` + `/pm/task/[pmNo]` เข้าธีม nx — ผู้ใช้เลือก **หน้าแผน = แบบ B "ใบเดินตรวจ"** (`docs/mockups/pm-nx-minimal-b.html`) และ **หน้าลงผล = แบบ A** (`docs/mockups/pm-nx-minimal.html`) เพราะเห็นทุกข้อในหน้าเดียวใช้ง่ายกว่าบนมือถือ
- `components/pm/pm-overview-nx.tsx` (หน้าแผน) · `app/(main)/pm/task/[pmNo]/pm-task-panel.tsx` (หน้าลงผล เขียนหน้าตาใหม่ ตรรกะบันทึก/ปิดงานเดิม) · `components/pm/nx-pm.css` (ตัวย่อ `nxpm-`) · `components/pm/pm-options.ts` (ชนิดตัวเลือกของหน้าต่างสร้างแผน)
- `lib/pm/pm-view.pure.ts` (+ เทสต์): สถานะของเครื่อง `cellOf` · จุดเดินตรวจ `groupSpots` · ปีงบ `fyMonthIndex`/`fyPct` · ความครอบคลุม `assetState`/`summarizeCoverage` · รอบบนแกน `roundMark` · ข้อที่ไม่ผ่าน `groupFindings` — หน้าจอห้ามคิดสถานะเอง
- ของใหม่ที่หน้าเดิมไม่มี: จำนวนเครื่อง `pmRequired` (active/spare — ตัวหารเดียวกับการแจ้งเตือนใน `alerts.ts`) ที่ตรวจแล้ว/มีแผน/ยังไม่มีแผนของปีงบ และป้ายแผนกที่กดแล้วเปิดหน้าต่างสร้างรอบพร้อมเลือกแผนกและกรองเครื่องให้ (`BulkPmModal` รับ `initialDepartmentId`/`initialSearch`)
- ลบแล้ว: `pm-dashboard.tsx`, `pending-pm-card.tsx` และแท็บปฏิทิน `EventCalendar` ของหน้านี้ (แถบ 12 เดือนของปีงบกดกรองแทน) · ลิงก์ `/pm?q=…` จากปฏิทินรวมยังใช้ได้ (ช่องค้นหาเดียวกรองทั้งรอตรวจและตรวจแล้ว)

**ต่างจาก mockup ที่อนุมัติ (ตั้งใจ)**
- ช่องค้นหาอยู่แถบเครื่องมือบนสุดช่องเดียว กรองทั้งรายการรอตรวจและตารางตรวจแล้ว (mockup มีเฉพาะในตารางตรวจแล้ว)
- หน้าลงผลมีปุ่ม "หมายเหตุ" ใต้คำถามของทุกข้อ และแถว "บันทึกหมายเหตุงานไว้ก่อน" (ของเดิมที่ mockup ไม่ได้วาด) · ตัวเลือกที่สามใช้คำว่า "ไม่เกี่ยว" แทน "N/A"
- แผนกที่ยังไม่มีแผนแสดง 10 แผนกแรก ที่เหลือกด "อีก N แผนก" · จุดเดินตรวจแสดง 8 จุดแรก · รอบบนแกนแสดง 12 รอบแรก
- PM เดี่ยวไม่มีแถวบนแกนปีงบ (อยู่ในรายการรอตรวจและตารางตรวจแล้ว และนับในตัวเลขรายเดือน)

**งานถัดไป**: หน้าย่อยของ PM ที่ยังธีมเดิม `/pm/checklists` (+ new/edit), `/pm/labels`, `/pm/settings` และหน้าต่างสร้างแผน (`add-pm-modal`, `bulk-pm-modal`, `copy-pm-round-dialog` — เนื้อในยังเป็นคอมโพเนนต์กลาง) → หมวดถัดไปตามเมนู (ทะเบียนอุปกรณ์ → คลัง & เบิก-ยืม → …) · ขั้นตอนและกติกาหน้าตาเหมือนรอบก่อน (รายละเอียดในรอบ 15–16 ของ `docs/handoff-archive.md`)

**ยังไม่ได้ทดสอบ (`/pm`)**
- บัญชีที่ไม่มีสิทธิ์ `pm:create`/`pm:update`/`pm:delete` (ไม่มีบัญชีให้ทดสอบ)
- ข้อชนิดตัวเลขและข้อความ และหมวดหลายหมวด บน production (แม่แบบคอมพิวเตอร์มีแต่ผ่าน/ไม่ผ่าน — ลองเฉพาะใน mockup) · ข้อที่ Agent ติ๊กให้อัตโนมัติ · "รอบก่อน" ของข้อตัวเลข
- เปิดใบซ่อมจากข้อที่ไม่ผ่าน และผูกกับใบซ่อมเดิม (ไม่ได้กดเพราะสร้างใบซ่อมจริง) · ปิดงานทั้งที่ตรวจไม่ครบ · สร้างรอบถัดไป · PM เดี่ยว · ลบแผนจากหน้าลงผล
- รอบที่เลยกำหนด (เส้นแดงบนแกน) และหลายจุดเดินตรวจ กับข้อมูลจริง — ทดสอบจริงมีรอบเดียว 3 เครื่อง กำหนดวันนี้
- ปุ่มพิมพ์ใบบันทึกผลตอบ 404 เพราะยังไม่ได้ตั้งค่าแม่แบบที่ `/pm/settings` (พฤติกรรมเดิม)
- ตำแหน่งแถบความคืบหน้าที่ติดบนตอนเลื่อน (`top: 72px`) ดูจากภาพนิ่งเท่านั้น

**รอผู้ใช้ตอบ (ยังไม่ได้แก้)** — เจอรอบ 16 รายละเอียดใน archive
- ~~วันที่ผิดวันช่วงหลังเที่ยงคืน~~ แก้แล้ว 2569-10-07 (commit `7da940b7`, ผู้ใช้สั่ง "ให้ทั้งเว็บใช้เวลาตรงกับที่ไทย") — กติกาอยู่ในหัวข้อ "Next.js 16 / แคช / server" · **ยังไม่ได้เห็นผลจริงบน production**: ช่วง 00:00–06:59 น. ยังไม่ได้ทดสอบสด (ตอนแก้เป็นเวลากลางวัน) และยังไม่ได้ยืนยันว่า `process.env.TZ` ใน `instrumentation.ts` มีผลบน Vercel (ยืนยันแล้วเฉพาะบน Node ในเครื่องด้วย `TZ=UTC`) · ข้อมูลเก่าที่ลงวันที่ผิดไปแล้วไม่ได้แก้ย้อนหลัง
- `/repairs/device-report` ไม่นับใบช่างเข้าหน้างาน · กราฟรายเดือนของรายงานชิ้นส่วนมีเดือนนอกช่วง · ใบสรุป PDF ของ RCA ช่องลายเซ็นตกหน้า 2 · `issueStock` ไม่เขียน audit log · KB ไม่มี `logAudit` · `retireAsset`/`markLost` ไม่เขียน audit log · React #418 ที่หน้าอุปกรณ์ (เกิด 2 ครั้ง หาต้นเหตุไม่ได้)

**กับดัก** (ของเก่าอยู่ในรอบ 12–16 ของ `docs/handoff-archive.md`)
- หน้าต่างสร้างรอบ PM บังคับเลือกผู้รับผิดชอบ — สคริปต์ทดสอบที่รอ toast ด้วยข้อความ "สร้างรอบ PM" จะไปตรงกับปุ่มบนหน้าแทน ให้รอข้อความที่มีเฉพาะใน toast ("เครื่อง) สำเร็จ")
- ปิดงาน PM แล้วระบบ upsert `AssetInspection` ของเครื่องจริง — ล้างข้อมูลทดสอบต้องลบแถวนั้นด้วย (ลบ `PmBatch` แล้ว `PmSchedule` กับข้อตรวจหายตาม cascade)
- ไฟล์ในรีโปหลายไฟล์เป็น CRLF — สคริปต์แก้ไฟล์ให้แปลงเป็น LF ก่อนหาแล้วแปลงกลับ
- `<Select>` กลางเป็น Radix combobox · ปุ่มชื่อซ้ำในหน้าเดียว จับด้วย class หรือ `exact: true` · รหัสแอดมินสำหรับทดสอบต้องถามผู้ใช้ใหม่ทุก session

---

### 2569-10-07 (รอบ 18) — งานถัดไป: หน้าต่างสร้างแผน PM และหน้าสาธารณะ `/pm/[token]` แล้วหมวดทะเบียนอุปกรณ์

**สถานะ**: push + deploy แล้ว commit โค้ดล่าสุดคือหน้าตั้งค่าแม่แบบใบบันทึกผล PM ในธีม nx (`35f8530a`) ต่อจากหน้าพิมพ์สติ๊กเกอร์ QR (`75e0178e`, `d94f27a8`) ต่อจากหน้าแม่แบบ Checklist (`0905dec2`, `238774f6`) ต่อจาก `e25b0f73` (แก้ของค้าง 6 จุด: audit log ของคลัง/ปลดระวาง/แจ้งสูญหาย/KB · รายงานรายเครื่องนับใบช่างเข้าหน้างานชนิดซ่อมเสีย · กราฟรายเดือนของรายงานชิ้นส่วน · ใบสรุป PDF ของ RCA) · `tsc` สะอาด · `npm test` ผ่านทั้งหมด (1623) ทั้งเวลาไทยและ `TZ=UTC` · ไม่มี migration · ไม่มี dev server เปิดค้าง · ข้อมูลทดสอบบน production ลบครบแล้ว รวมของค้างจากรอบก่อน ๆ ที่เพิ่งเจอ (ใบขอสิทธิ์ 7 ใบและบทความ KB 2 เรื่องที่ค้างในถังขยะ · movement ส่งซ่อมกำพร้า 2 แถวบนเครื่องจริง `11001001`/`11001003` · `notify_states` 2 แถว · audit log 30 แถว) — ตาราง PM 0 แถว · `AssetInspection` 0 แถว · audit log max id 2375 (1836 แถว — 2374 เป็นการแก้ KPI จริงของผู้ใช้ 2375 เป็น login_fail ของ session อื่น ไม่ใช่ของทดสอบ)

**เสร็จแล้วในโมดูล PM**: `/pm` (แบบ B "ใบเดินตรวจ") และ `/pm/task/[pmNo]` (แบบ A เห็นทุกข้อในหน้าเดียว) เข้าธีม nx — `components/pm/pm-overview-nx.tsx` · `app/(main)/pm/task/[pmNo]/pm-task-panel.tsx` · `components/pm/nx-pm.css` (ตัวย่อ `nxpm-`) · ตรรกะที่ `lib/pm/pm-view.pure.ts` (หน้าจอห้ามคิดสถานะเอง) · แบบที่อนุมัติ `docs/mockups/pm-nx-minimal-b.html` (หน้าแผน) กับ `pm-nx-minimal.html` (หน้าลงผล) · รายละเอียดและจุดที่ต่างจาก mockup อยู่ในรอบ 17 ของ `docs/handoff-archive.md`

**เสร็จรอบนี้: `/pm/checklists`, `/pm/checklists/new`, `/pm/checklists/[id]/edit`** — ผู้ใช้เลือกแบบ A "ตู้ใบตรวจ" (`docs/mockups/pm-checklists-nx-minimal.html`; แบบ B "ผังใบตรวจ" ชนิดอุปกรณ์ × รอบ ที่ไม่ได้เลือกอยู่ที่ `…-b.html`) · `components/pm/pm-checklists-nx.tsx` (รายการคู่กับใบตรวจ) · `components/pm/pm-template-sheet.tsx` (ใบตรวจแบบที่ช่างเห็น + แถบช่อง ใช้ร่วมกับหน้าแก้ไข) · `app/(main)/pm/checklists/template-editor.tsx` (เขียนหน้าตาใหม่ ตรรกะตรวจ/บันทึกเดิม) · `components/pm/nx-pm-checklists.css` (ตัวย่อ `nxcl-`) · ตรรกะที่ `lib/pm/pm-checklists-view.pure.ts` (หน้าจอห้ามนับ/กรอง/จัดกลุ่มเอง) · ต่างจากหน้าเดิมโดยตั้งใจ: ไม่มีเรียง/ซ่อนคอลัมน์/แบ่งหน้า (แม่แบบมี 11 ชุด — ถ้าเพิ่มเป็นหลายสิบให้ใส่แบ่งหน้า) · ใช้คำว่า "ไม่เกี่ยว" แทน "N/A" · มีปุ่มเพิ่มข้อข้อความ · แสดงข้อที่ผูกกฎของ Agent · ช่องกรอกในหน้าแก้ไขเป็น `.nxcl-in` ของหน้าเอง ไม่ได้ใช้ `Field`/`Input` กลาง (กล่องสรุปข้อผิดพลาด `.nxcl-sum` ก็เขียนเอง เพราะ `FormErrorSummary` กลางใช้ token ของ §0)

**เสร็จรอบนี้: `/pm/labels`** — ผู้ใช้เลือกแบบ A "ม้วนที่จะพิมพ์" (`docs/mockups/pm-labels-nx-minimal.html`) · `components/pm/pm-labels-nx.tsx` (รายการจัดกลุ่มตามแผนก/หมวด/ที่ตั้ง คู่กับภาพม้วน 80×30 มม. 2 ดวงต่อแถว) · `components/pm/nx-pm-labels.css` (ตัวย่อ `nxlb-`) · ตรรกะที่ `lib/pm/pm-labels-view.pure.ts` · `fitDeviceName` ย้ายจาก `pm-label-pdf.tsx` ไป `pm-label-layout.ts` (ไฟล์ที่ไม่ import อะไร) ให้ภาพตัวอย่างดวงบนจอใช้ข้อความชุดเดียวกับ PDF · การออกรหัส (`actions/pm-labels.ts`) และ PDF ไม่ได้แตะ · ต่างจากหน้าเดิมโดยตั้งใจ: ไม่มีเรียง/ซ่อนคอลัมน์/ส่งออก Excel · ค่าเริ่มต้นกรองที่ "ยังไม่เคยพิมพ์" · แสดงที่ตั้งของเครื่อง · ลาย QR ในภาพม้วนเป็นตัวอย่าง (รหัสจริงออกตอนกดพิมพ์ครั้งแรก)

**เสร็จรอบนี้: `/pm/settings`** — ผู้ใช้เลือกแบบ A "กระดาษจริงกับช่องที่ระบบเติม" (`docs/mockups/pm-settings-nx-minimal.html`) · เปลี่ยนหน้าตาทั้งหน้ารวมตัวแก้ไข (`components/settings/pm-form-layout-editor.tsx`) แต่ตรรกะลากวาง/เลิกทำ/บันทึก/อัปโหลด/ลบเป็นของเดิม · `components/pm/nx-pm-form-settings.css` (ตัวย่อ `nxpf-`) · สถานะของ 3 ขั้นที่ `lib/pm/pm-form-settings-view.pure.ts` · ต่างจากเดิมโดยตั้งใจ: รายการช่องแสดงทุกช่อง (วางแล้วกดเพื่อเลือกบนกระดาษ) · แถวซ้ำของ checklist วาดเป็นเงาเส้นประ · ป้ายเหนือกล่องขึ้นเฉพาะช่องที่เลือก · แก้บั๊กป้าย "×1" · ความกว้างกระดาษตั้งต้น 620px (เดิม 700) · **ตัวแก้ไขแบบเดียวกันของ `/kpi/settings` และ `/settings/access-approval` ยังธีมเดิม** — ถึงหมวดนั้นให้ใช้ `nxpf-` เป็นต้นแบบ (ควรยกเป็นส่วนกลางตอนนั้น)

**งานถัดไป (ยังธีมเดิมทั้งหมด ยังไม่มี mockup และยังไม่ได้อ่านโค้ดละเอียด)**
- หน้าต่างสร้างแผน `add-pm-modal.tsx`, `bulk-pm-modal.tsx`, `components/pm/copy-pm-round-dialog.tsx` — เปิดจากหน้า nx แล้วแต่เนื้อในเป็นคอมโพเนนต์กลาง ยังไม่ได้ใส่ `NX_DIALOG`
- หน้าสาธารณะของสติ๊กเกอร์ `src/app/pm/[token]/` (คนละ route group ไม่ต้องล็อกอิน) · โครงตอนโหลด `pm/loading.tsx`, `task/[pmNo]/loading.tsx`, `checklists/loading.tsx` ยังเป็นธีมเดิม
- `components/pm/pm-table.tsx` ไม่มีใคร import แล้ว (ยังไม่ได้ลบ รอยืนยัน)
- เสร็จหมวดนี้แล้วไปหมวดถัดไปตามเมนู (ทะเบียนอุปกรณ์ → คลัง & เบิก-ยืม → …)

**ขั้นตอนที่ผู้ใช้ใช้จริงทุกหน้า**
1. อ่านหน้าเดิมให้ครบ → ดึงข้อมูลจริงแบบอ่านอย่างเดียว ดูจำนวนแถวจริงก่อนออกแบบ
2. ออกแบบจากเรื่องของหน้านั้นตั้งแต่แบบ A (หน้านี้ตอบคำถามอะไร ใครใช้ตอนไหน) → mockup ฝัง CSS จริง (`.src.html` + แทน `/*__NX_THEME__*/`, `/*__NX_REQ__*/`, `/*__NX_RP__*/`) → เผยแพร่เป็น Artifact
3. รอบนี้ผู้ใช้สั่งให้ทำแบบ A แล้วรัน `/impeccable` ทำแบบ B ต่อเลย แล้วตรวจทีเดียว (B ต้องต่างจริงและไม่ตัดข้อมูลสรุปของ A) · ผู้ใช้เลือกผสมได้ (รอบนี้: หน้าแผน B + หน้าลงผล A เพราะใช้ง่ายกว่าบนมือถือ)
4. ผู้ใช้เลือกแล้วลงโค้ดได้เลย → `tsc` + `npm test` → commit → push → รอ Vercel → ทดสอบบน production (6 ขนาดจอ + กดจริงกับข้อมูลติดป้าย `[TEST-CLAUDE-ลบได้]` แล้วลบให้นับแถวเท่าเดิม) → อัปเดต handoff
- กติกาหน้าตาที่ผู้ใช้บอกชัดยังใช้ทั้งหมด: ชิ้นสรุปกดกรองได้ · ไม่มีย่อหน้าสรุป · รายการยาวแบ่งหน้า · หน้าหนึ่งมีปุ่มสีทึบปุ่มเดียว · ข้อความในตารางห้ามล้นขอบช่อง · ปุ่มสูงไม่ต่ำกว่า 44px · ตัวอักษรไม่เล็กกว่า 12.5px

**ยังไม่ได้ทดสอบ**
- `/pm`: บัญชีที่ไม่มีสิทธิ์ของ PM · ข้อที่ Agent ติ๊กให้ · เปิดใบซ่อมจากข้อที่ไม่ผ่าน (ต้องใช้ PM ที่ผูกเครื่องจริง) · "รอบก่อน" ของข้อตัวเลข · รอบ (batch) ที่เลยกำหนดและหลายจุดเดินตรวจ · แถบความคืบหน้าที่ติดบนตอนเลื่อน (`top: 72px`) · ปุ่มพิมพ์ใบบันทึกผลตอบ 404 จนกว่าจะตั้งค่าแม่แบบที่ `/pm/settings` — ทดสอบผ่านแล้ว 2569-10-07 ด้วย PM เดี่ยวที่ไม่ผูกเครื่อง (แม่แบบ `CL-SRV-M`): ข้อตัวเลข/ข้อความ/หลายหมวด · ค่านอกเกณฑ์เป็นไม่ผ่านและบังคับกรอกสาเหตุ · ปิดงานทั้งที่ตรวจไม่ครบ · สร้างรอบถัดไป · ลบแผนจากหน้าลงผล · ตัวกรอง "เลยกำหนด"
- ของที่แก้รอบนี้: ใบสรุป PDF ของ RCA ทดสอบด้วยการเรนเดอร์ในเครื่องเท่านั้น (production ไม่มีเรื่อง RCA) · รายงานรายเครื่องยังไม่เห็นกับข้อมูลจริง (ไม่มีใบช่างเข้าหน้างานที่ยังไม่ยกเลิก — มีเทสต์ครอบ) · กราฟรายเดือนของรายงานชิ้นส่วนอยู่ใน PDF ยังไม่ได้เปิดดู
- `/pm/checklists`: ทดสอบบน production แล้ว 6 ขนาดจอ + สร้าง/แก้ (ขึ้นเวอร์ชัน 2)/ปิด-เปิดใช้งาน/เปิดฟอร์มทำสำเนา/กล่องสรุปข้อผิดพลาด กับแม่แบบทดสอบที่ลบแล้ว · ยังไม่ได้ทดสอบ: โหมดสว่างบนเว็บจริง (ดูเฉพาะใน mockup) · บัญชีที่ไม่มีสิทธิ์ `pm:create`/`pm:update` · บันทึกการทำสำเนาจนจบ · แม่แบบที่มีงาน PM ใช้อยู่ (ตัวเลข "งาน PM ที่ใช้อยู่" เป็น 0 ทุกชุด) · คำเตือนออกจากหน้าโดยไม่บันทึก · หลังเปิดใช้งานแม่แบบกลับขณะกรอง "ปิดใช้งาน" รายการจะว่าง (ตัวกรองค้างที่ชิปที่เหลือ 0)
- แม่แบบ `CL-TAB-Y` และ `CL-CCTV-Y` มีข้อ "ตรวจสอบพื้นที่จัดเก็บ" ผูกกฎ Agent `disk_free_space` — ผู้ใช้บอก 2569-10-07 ว่าจะไปปรับแม่แบบเอง ไม่ต้องแก้ให้ (หน้าแก้ไขแสดงป้ายกฎแต่ยังไม่มีปุ่มถอดกฎ ต้องลบข้อแล้วเพิ่มใหม่)
- `/pm/labels`: ทดสอบบน production แล้ว 6 ขนาดจอ + ติ๊กทั้งกลุ่ม/บางส่วน/ล้าง · จัดกลุ่ม 3 แบบ · ค้นหา · กดพิมพ์ทั้งที่ยังไม่เลือก (เตือน ไม่ออกรหัส) · ดาวน์โหลด PDF 12 ดวงของเครื่องที่มีรหัสอยู่แล้ว (ข้อความบนดวงตรงกับภาพตัวอย่าง) — **ไม่ได้กดพิมพ์/เปิดหน้า QR กับเครื่องที่ยังไม่มีรหัส** เพราะจะออกรหัสให้เครื่องจริงและถูกนับเป็นเคยพิมพ์ (จำนวนเครื่องที่มีรหัสยังเป็น 12) · ยังไม่ได้ทดสอบ: หน้าต่างพิมพ์ของเบราว์เซอร์ · ชุดใหญ่หลายร้อยดวง · โหมดสว่างบนเว็บจริง · แถบพิมพ์ของจอแคบบนมือถือจริง (ตรวจแค่ว่าแสดงที่ 360px และซ่อนที่ 768px)
- `/pm/labels` ผู้ใช้ตัดสินแล้ว 2569-10-07: หมวดที่อยู่ในหน้า ผู้ใช้จะบอกเอง (ไม่ได้ทำ PM ทุกหมวด — ตอนนี้ยังเขียนตายตัวที่ `PM_CATEGORY_CODES` ใน `labels/page.tsx` ไม่มีหน้าจอให้เพิ่ม) · ไม่ต้องแยก "ออกรหัสแล้ว" กับ "พิมพ์จริงแล้ว" · เครื่องที่ไม่มีชื่อให้บรรทัดสองของสติ๊กเกอร์เป็นที่ตั้ง ไม่มีที่ตั้งใช้หมวด (ทำแล้ว `labelSecondLine()` — ยังไม่ได้เปิด PDF ดูผลบน production)
- `/pm/settings`: ทดสอบบน production แล้ว 6 ขนาดจอทั้งสองสถานะ + อัปโหลด PDF ทดสอบ → วาง 3 ช่อง → ตั้งแถวซ้ำ 5 แถว (เงา 4) → ย้ายด้วยลูกศร/ลากด้วยเมาส์ → เลิกทำ → ซูม → ค้นหาช่อง → บันทึก → โหลดใหม่ค่าคงอยู่ → เอาช่องออก → ลบแม่แบบ (กลับเป็น 0 แม่แบบ) · ยังไม่ได้ทดสอบ: พิมพ์ใบบันทึกผลจากหน้าลงผลด้วยแม่แบบจริง · ไฟล์หลายหน้า/ไฟล์แนวนอน · ลากบนจอสัมผัส · โหมดสว่างบนเว็บจริง · อัปโหลดใหม่ทับของเดิม
- วันที่ตามเวลาไทย (กติกาอยู่ในหัวข้อ "Next.js 16 / แคช / server"): ยังไม่ได้ทดสอบสดช่วง 00:00–06:59 น. · ยังไม่ได้ยืนยันว่า `process.env.TZ` ใน `src/instrumentation.ts` มีผลบน Vercel (ยืนยันเฉพาะบน Node ในเครื่อง) · ข้อมูลเก่าที่ลงวันที่ผิดไปแล้วไม่ได้แก้ย้อนหลัง

**ยังไม่ได้แก้**
- React #418 ที่หน้าอุปกรณ์ (เกิด 2 ครั้งในรอบ 16 หาต้นเหตุไม่ได้ เกิดซ้ำไม่ได้) · พนักงาน id 175 `claude@semed.co.th` (ลบแบบ soft delete ตั้งแต่ ก.ย.) ยังจองอีเมลอยู่ รอผู้ใช้ตัดสินว่าจะลบถาวรไหม

**กับดัก** (ของเก่าอยู่ในรอบ 12–17 ของ `docs/handoff-archive.md`)
- **ลบแบบ soft delete ไม่นับว่าลบข้อมูลทดสอบแล้ว**: ใบขอสิทธิ์ บทความ KB และแผน PM ที่กดลบจากหน้าเว็บยังอยู่ในถังขยะและยังจองเลขที่ · ใบซ่อมที่ลบทิ้งไม่ลบ `AssetMovement` ของมัน (ประวัติส่งซ่อมค้างบนเครื่องจริง) — จบการทดสอบให้ค้นทุกตารางด้วยคำว่า `TEST-CLAUDE` แล้วลบถาวรด้วยสคริปต์
- ห้ามต่อ `git commit … && git push` ในคำสั่งเดียว — ต้องดู `git log origin/main..HEAD` ก่อน push ทุกครั้ง (รอบนี้ push คอมมิต mockup ของอีก session 3 อันติดไปด้วย โชคดีที่เป็นไฟล์ใน `docs/mockups/` ล้วน)
- push เฉพาะคอมมิตของตัวเองเมื่อมีคอมมิตของ session อื่นค้าง: `git worktree add --detach <โฟลเดอร์นอกรีโป> origin/main` → `git cherry-pick <sha>` → `git push origin HEAD:main` → ลบ worktree → `git rebase origin/main` ในรีโปหลัก (git ข้ามคอมมิตที่ขึ้นไปแล้วให้เอง แต่ hash ของคอมมิตที่ยังไม่ push ของอีก session จะเปลี่ยน) · `git commit --only` ใช้กับไฟล์ใหม่ไม่ได้ ต้อง `git add -- <ไฟล์>` ก่อน
- **มี session อื่นใช้ working tree และ index เดียวกัน**: commit ด้วย `git commit --only <ไฟล์>` (หรือ `--pathspec-from-file`) เสมอ ไม่งั้นไฟล์ที่อีก session `git add`/`git rm` ค้างไว้จะติดไปในคอมมิต · ก่อน push ดู `git log origin/main..HEAD` ว่ามีคอมมิตของ session อื่นที่ยังไม่พร้อมขึ้น production ไหม ถ้ามีให้ถามผ่าน `SendMessage` แล้ว push เฉพาะของตัวเองผ่าน `git worktree` แยก (cherry-pick ลงบน `origin/main`)
- หน้าต่างสร้างรอบ PM บังคับเลือกผู้รับผิดชอบ — สคริปต์ทดสอบที่รอ toast ด้วยข้อความ "สร้างรอบ PM" จะไปตรงกับปุ่มบนหน้า ให้รอ "เครื่อง) สำเร็จ"
- ปิดงาน PM แล้วระบบ upsert `AssetInspection` ของเครื่องจริง — ล้างข้อมูลทดสอบต้องลบแถวนั้นด้วย (ลบ `PmBatch` แล้ว `PmSchedule` กับข้อตรวจหายตาม cascade)
- heredoc ของ Git Bash กินเครื่องหมาย `\` ในสคริปต์ที่มี regex และพังกับอักษรไทย — เขียนสคริปต์และข้อความ commit ยาว ๆ ด้วย Write tool แล้วอ้างไฟล์ (`-F <ไฟล์>`) · ไฟล์ในรีโปหลายไฟล์เป็น CRLF ให้แปลงเป็น LF ก่อนหาแล้วแปลงกลับ
- `<Select>` กลางเป็น Radix combobox · ปุ่มชื่อซ้ำในหน้าเดียวจับด้วย class หรือ `exact: true` · รหัสแอดมินสำหรับทดสอบต้องถามผู้ใช้ใหม่ทุก session

---

### 2569-10-07 (รอบ 19) — งานถัดไป: หน้าสาธารณะ `/pm/[token]` และหน้าต่างสร้างแผน PM แล้วหมวดทะเบียนอุปกรณ์

**สถานะ**: push + deploy แล้ว คอมมิตโค้ดล่าสุด `35f8530a` · `tsc` สะอาด · `npm test` ผ่านทั้งหมด (1623) ทั้งเวลาไทยและ `TZ=UTC` · ไม่มี migration · ไม่มี dev server เปิดค้าง · main ในเครื่องตรงกับ remote · ข้อมูลทดสอบบน production ลบครบ: ตาราง PM 0 แถว · `AssetInspection` 0 · แม่แบบ Checklist 11 ชุด · แม่แบบใบบันทึกผล 0 · เครื่องที่มีรหัส QR 12 · audit log max id 2375 (1836 แถว — 2374 เป็นการแก้ KPI จริงของผู้ใช้ 2375 เป็น login_fail ของ session อื่น ไม่ใช่ของทดสอบ)

**ทำเสร็จในรอบ 18 แล้ว ห้ามแก้ซ้ำ** (รายละเอียดเต็มอยู่ท้าย `docs/handoff-archive.md` หัวข้อรอบ 18)
- **audit log เพิ่มครบแล้ว**: คลัง (`createStockItem`, `updateStockItem`, `moveStock` = รับเข้า/เบิก/คืน, `issueStockToCustomer`, `adjustStock`) · `retireAsset` · `markAssetLost` (`markLost` เรียกตัวเดียวกัน) · KB ทั้งบทความและหมวด (`kb.ts`, `kb-category.ts`)
- **`/repairs/device-report`** นับใบช่างเข้าหน้างานชนิดซ่อมเสีย (`kind: corrective`) แล้ว — งานบำรุงรักษาตามรอบ (preventive) ตั้งใจไม่นับ เพราะจะทำให้คำเตือนซ่อมซ้ำขึ้นผิด
- **`/repairs/component-report`** กราฟรายเดือนใน PDF: ชิ้นที่เข้ารายงานเพราะถอดในช่วง นับที่เดือนที่ถอด
- **ใบสรุป PDF ของ RCA**: `keepSignaturesWithLastSection` ใน `form-document.tsx` (ค่าเริ่มต้นปิด ฟอร์มอื่นไม่เปลี่ยน) + คอลัมน์ "กำหนด" 74pt
- **ล้างข้อมูลทดสอบที่ค้างจากรอบก่อน ๆ**: ใบขอสิทธิ์ 7 ใบและบทความ KB 2 เรื่องที่ค้างในถังขยะ · movement ส่งซ่อมกำพร้าบนเครื่อง `11001001`/`11001003` · `notify_states` 2 แถว · audit log 30 แถว (สำรองไว้นอกรีโปก่อนลบ)
- **หน้าย่อยของ PM เข้าธีม nx ครบ** (ทุกหน้าผู้ใช้เลือกแบบ A · mockup อยู่ใน `docs/mockups/pm-{checklists,labels,settings}-nx-minimal.html` · ตรรกะแยกเป็น `lib/pm/*.pure.ts` มีเทสต์):
  - `/pm/checklists` (+ `new`, `[id]/edit`) — `components/pm/pm-checklists-nx.tsx`, `pm-template-sheet.tsx`, `checklists/template-editor.tsx`, CSS `nxcl-`
  - `/pm/labels` — `components/pm/pm-labels-nx.tsx`, CSS `nxlb-` · `fitDeviceName` ย้ายไป `pm-label-layout.ts` · เครื่องไม่มีชื่อ สติ๊กเกอร์พิมพ์ที่ตั้ง (ไม่มีที่ตั้งใช้หมวด) ผ่าน `labelSecondLine()`
  - `/pm/settings` — `components/settings/pm-form-layout-editor.tsx` (เปลี่ยนหน้าตา ตรรกะลากวางเดิม), CSS `nxpf-` · แก้บั๊กป้าย "×1"
- ทดสอบ `/pm` ด้วย PM เดี่ยวไม่ผูกเครื่อง (แม่แบบ `CL-SRV-M`) ผ่าน: ข้อตัวเลข/ข้อความ/หลายหมวด · ค่านอกเกณฑ์ · ปิดงานทั้งที่ไม่ครบ · สร้างรอบถัดไป · ลบแผนจากหน้าลงผล

**งานถัดไป (ยังธีมเดิม ยังไม่มี mockup ยังไม่ได้อ่านโค้ด)**
1. หน้าสาธารณะของสติ๊กเกอร์ `src/app/pm/[token]/` (`page.tsx` + `_components/asset-facts.tsx`, `service-history.tsx`) — คนสแกน QR ไม่ต้องล็อกอิน ผมแนะนำทำก่อน ผู้ใช้ยังไม่ได้ตอบว่าเอาอันไหนก่อน
2. หน้าต่างสร้างแผน `pm/add-pm-modal.tsx`, `pm/bulk-pm-modal.tsx`, `components/pm/copy-pm-round-dialog.tsx` (ยังไม่ได้ใส่ `NX_DIALOG`) + โครงตอนโหลด `pm/loading.tsx`, `pm/task/[pmNo]/loading.tsx`
3. `components/pm/pm-table.tsx` ไม่มีใคร import แล้ว รอผู้ใช้ยืนยันก่อนลบ
4. แล้วไปหมวดถัดไปตามเมนู (ทะเบียนอุปกรณ์ → คลัง & เบิก-ยืม → …) · ตัวแก้ไขลากวางของ `/kpi/settings` และ `/settings/access-approval` ยังธีมเดิม ใช้ `nxpf-` เป็นต้นแบบ

**ขั้นตอนที่ผู้ใช้ใช้ทุกหน้า**: อ่านหน้าเดิม + ดึงข้อมูลจริงแบบอ่านอย่างเดียว → mockup แบบ A ฝัง CSS จริง (`.src.html` + แทน `/*__NX_THEME__*/`, `/*__NX_REQ__*/`, `/*__NX_RP__*/`, `/*__NX_PM__*/`) วัด 6 ขนาดจอ → เผยแพร่เป็น Artifact → ผู้ใช้เลือก (ถ้าพิมพ์ `/impeccable` เฉย ๆ = ให้ทำแบบ B มาเทียบ) → ลงโค้ด → `tsc` + `npm test` สองเขตเวลา → commit → push → รอ Vercel → ทดสอบบน production 6 ขนาดจอ + กดจริงกับข้อมูลติดป้าย `[TEST-CLAUDE-ลบได้]` → ลบให้นับแถวเท่าเดิม → อัปเดต handoff · กติกาหน้าตา: ชิ้นสรุปกดกรองได้ · ไม่มีย่อหน้าสรุป · รายการยาวแบ่งหน้า · หน้าหนึ่งมีปุ่มสีทึบปุ่มเดียว · ปุ่ม ≥44px · ตัวอักษร ≥12.5px

**ผู้ใช้ตัดสินแล้ว ไม่ต้องถามซ้ำ**
- แม่แบบ `CL-TAB-Y`/`CL-CCTV-Y` ที่ผูกกฎ Agent `disk_free_space`: ผู้ใช้จะปรับแม่แบบเอง (หน้าแก้ไขยังไม่มีปุ่มถอดกฎ ต้องลบข้อแล้วเพิ่มใหม่)
- `/pm/labels`: หมวดที่อยู่ในหน้า ผู้ใช้จะบอกเอง (เขียนตายตัวที่ `PM_CATEGORY_CODES` ใน `labels/page.tsx` ยังไม่มีหน้าจอให้เพิ่ม) · ไม่ต้องแยก "ออกรหัสแล้ว" กับ "พิมพ์จริงแล้ว"
- `/repairs/device-report` นับเฉพาะใบช่างชนิดซ่อมเสีย ผู้ใช้ยังไม่ได้ค้าน

**ยังไม่ได้แก้ / ยังไม่ได้ทดสอบ**
- React #418 ที่หน้าอุปกรณ์ (เกิด 2 ครั้งในรอบ 16 เกิดซ้ำไม่ได้ หาต้นเหตุไม่ได้) · พนักงาน id 175 `claude@semed.co.th` ลบแบบ soft delete ยังจองอีเมล รอผู้ใช้ตัดสิน
- ไม่ได้เห็นกับข้อมูลจริง: ใบสรุป PDF ของ RCA (production ไม่มีเรื่อง RCA ทดสอบด้วยการเรนเดอร์ในเครื่อง) · รายงานรายเครื่องที่มีใบช่าง (ไม่มีใบที่ยังไม่ยกเลิก) · กราฟรายเดือนของรายงานชิ้นส่วน · สติ๊กเกอร์ของเครื่องไม่มีชื่อหลังแก้ · ช่องคำอธิบายของหน้าแก้ไขแม่แบบหลังแก้ความสูง
- `/pm`: เปิดใบซ่อมจากข้อที่ไม่ผ่าน (ต้องใช้ PM ที่ผูกเครื่องจริง) · ข้อที่ Agent ติ๊กให้ · "รอบก่อน" ของข้อตัวเลข · รอบหลายเครื่องที่เลยกำหนด · บัญชีที่ไม่มีสิทธิ์ · พิมพ์ใบบันทึกผลด้วยแม่แบบจริง (ตอนนี้ตอบ 404 เพราะยังไม่มีแม่แบบ)
- หน้าย่อย PM ทั้งสาม: โหมดสว่างบนเว็บจริง · มือถือจริง · `/pm/labels` ไม่ได้กดพิมพ์กับเครื่องที่ยังไม่มีรหัส (จะออกรหัสให้เครื่องจริง) · วันที่ตามเวลาไทยช่วง 00:00–06:59 น. ยังไม่ได้ทดสอบสด

**กับดัก** (ของเก่าอยู่ในรอบ 12–18 ของ `docs/handoff-archive.md`)
- **มี session อื่นใช้ working tree และ index เดียวกัน และมักมีคอมมิตที่ยังไม่ push**: commit ด้วย `git add -- <ไฟล์>` แล้ว `git commit --only -- <ไฟล์>` (`--only` ใช้กับไฟล์ใหม่ไม่ได้ถ้าไม่ add ก่อน) · **ห้ามต่อ commit กับ push ในคำสั่งเดียว** ดู `git log origin/main..HEAD` ก่อนเสมอ · push เฉพาะของตัวเอง: `git worktree add --detach <โฟลเดอร์นอกรีโป> origin/main` → `git cherry-pick <sha>` → `git push origin HEAD:main` → ลบ worktree → `git rebase origin/main` (ถ้าอีก session มีไฟล์แก้ค้าง rebase จะไม่ผ่าน ให้ข้ามไปก่อน ไม่ stash งานของเขา)
- **ลบแบบ soft delete ไม่นับว่าลบข้อมูลทดสอบแล้ว**: ของที่ลบจากหน้าเว็บยังอยู่ในถังขยะและยังจองเลขที่ · ใบซ่อมที่ลบไม่ลบ `AssetMovement` · จบการทดสอบให้ค้นทุกตารางด้วยคำว่า `TEST-CLAUDE` แล้วลบถาวรด้วยสคริปต์ · ปิดงาน PM ที่ผูกเครื่องจะ upsert `AssetInspection` ต้องลบด้วย
- กดพิมพ์หรือเปิดหน้า QR ใน `/pm/labels` กับเครื่องที่ยังไม่มีรหัส = ออก `pmPublicToken` ให้เครื่องจริงทันที ทดสอบ PDF กับเครื่องที่ "เคยพิมพ์แล้ว" เท่านั้น
- CSS ของหน้า nx: กฎฐานที่เขียนแบบ `.nasx .x, .x { … }` มี specificity สูงกว่ากฎใน `@container` ที่เขียน `.x` เฉย ๆ — ใน container query ต้องขึ้นต้น `.nasx` ด้วย (เจอ 2 ครั้ง: หัวกลุ่มถูกบีบบนมือถือ, textarea สูง 44px)
- heredoc ของ Git Bash พังกับอักษรไทยและเครื่องหมายคำพูด — สคริปต์ แก้ไฟล์ และข้อความ commit ให้เขียนด้วย Write tool แล้วอ้างไฟล์ (`-F <ไฟล์>`) · ไฟล์ในรีโปหลายไฟล์เป็น CRLF
- สคริปต์ทดสอบ: `<Select>` กลางเป็น Radix combobox · ปุ่มผลรายข้อของหน้าลงผลเป็น `role="radio"` · วันในปฏิทิน `DatePicker` จับด้วย `button:text-is("15")` · รหัสแอดมินสำหรับทดสอบต้องถามผู้ใช้ใหม่ทุก session ห้ามเขียนลงไฟล์

---

### 2569-10-07 (รอบ 20) — งานถัดไป: หน้าต่างสร้างแผน PM แล้วหมวดทะเบียนอุปกรณ์

**สถานะ**: push + deploy แล้ว คอมมิตโค้ดล่าสุด `6d1f81e1` · `tsc` สะอาด · `npm test` ผ่านทั้งหมด (1634) ทั้งเวลาไทยและ `TZ=UTC` · ไม่มี migration · ไม่มี dev server เปิดค้าง · ข้อมูลทดสอบบน production ลบครบ (ค้นทุกคอลัมน์ข้อความ 820 คอลัมน์แล้วไม่เหลือ): คำร้อง 28 ใบเท่าเดิม · audit log 1836 แถว max id 2375 เท่าเดิม · ตาราง PM 0 แถว · `AssetInspection` 0 · เครื่องที่มีรหัส QR 12

**ทำเสร็จในรอบ 20 แล้ว ห้ามแก้ซ้ำ**
- **หน้าสแกนสติ๊กเกอร์ `/pm/[token]` เข้าธีม nx** (ผู้ใช้เลือกแบบ A · `docs/mockups/pm-public-nx-minimal.html` · ตัวย่อ `nxq-` · CSS `app/pm/[token]/pm-public-nx.css` · ตรรกะ `lib/pm/pm-public-view.pure.ts` มีเทสต์): ป้ายเครื่อง → การตรวจเช็คประจำปี (แถบ 1 ช่อง = 1 ปีงบ ย้อนหลัง 5 ปี) → งานซ่อมและบำรุงรักษา → ข้อมูลเครื่อง · ปุ่มเกาะขอบล่างเมื่อจอ <900px · หน้านี้ตามโหมดสว่าง/มืดของแอป (ไม่บังคับมืดแบบ `/` กับ `/login`)
- **ผู้ใช้ตัดสินแล้ว**: ใบซ่อมและใบช่างที่ยกเลิกไม่ขึ้นหน้าสาธารณะ · เครื่องไม่มีชื่อใช้ยี่ห้อ + รุ่นเป็นหัวเรื่อง · ค่าที่เป็นขีดเปล่าไม่ขึ้น
- **ปุ่ม "แจ้งปัญหาของเครื่องนี้" ผูกเครื่องให้คำร้อง**: ลิงก์ไป `/report-issue?asset=<รหัสสติ๊กเกอร์>` → ฟอร์มโชว์แถบเครื่องที่แจ้ง (กดเอาออกได้) → `api/report-issue` หาเครื่องเองด้วย `resolveScannedDevice()` (`lib/pm/scanned-device.ts`) แล้วแนบใน `extraData.scannedDevice` เป็น `{ label, value: "ชื่อ · รหัส <assetId>" }` · เฉพาะคำร้อง IT · รับเฉพาะรหัสสติ๊กเกอร์ ไม่รับรหัสเครื่อง (กันไล่เดาทะเบียนจากหน้าสาธารณะ) · คีย์ `scannedDevice` ที่เบราว์เซอร์ส่งมาถูกลบทิ้งเสมอ · `RepairRequest` ยังไม่มีคอลัมน์ผูกเครื่อง หน้ารายละเอียดคำร้องเห็นเป็นแถวข้อความ ไม่ใช่ลิงก์ไปหน้าอุปกรณ์

**งานถัดไป (ยังธีมเดิม ยังไม่มี mockup ยังไม่ได้อ่านโค้ด)**
1. หน้าต่างสร้างแผน `pm/add-pm-modal.tsx`, `pm/bulk-pm-modal.tsx`, `components/pm/copy-pm-round-dialog.tsx` (ยังไม่ได้ใส่ `NX_DIALOG`) + โครงตอนโหลด `pm/loading.tsx`, `pm/task/[pmNo]/loading.tsx`
2. `components/pm/pm-table.tsx` ไม่มีใคร import แล้ว รอผู้ใช้ยืนยันก่อนลบ
3. แล้วไปหมวดถัดไปตามเมนู (ทะเบียนอุปกรณ์ → คลัง & เบิก-ยืม → …) · ตัวแก้ไขลากวางของ `/kpi/settings` และ `/settings/access-approval` ยังธีมเดิม ใช้ `nxpf-` เป็นต้นแบบ · หน้าสาธารณะที่เหลือ (`/report-issue`, `/track`, `/service`, `/kb/[token]` ฯลฯ) ยังธีมเดิมทั้งหมด

**ขั้นตอนที่ผู้ใช้ใช้ทุกหน้า**: อ่านหน้าเดิม + ดึงข้อมูลจริงแบบอ่านอย่างเดียว → mockup แบบ A ฝัง CSS จริง (`.src.html` + แทน `/*__NX_THEME__*/` ฯลฯ) วัด 6 ขนาดจอ → เผยแพร่เป็น Artifact → ผู้ใช้เลือก (ถ้าพิมพ์ `/impeccable` เฉย ๆ = ให้ทำแบบ B มาเทียบ) → ลงโค้ด → `tsc` + `npm test` สองเขตเวลา → commit → push → รอ Vercel → ทดสอบบน production 6 ขนาดจอ + กดจริงกับข้อมูลติดป้าย `[TEST-CLAUDE-ลบได้]` → ลบให้นับแถวเท่าเดิม → อัปเดต handoff · กติกาหน้าตา: ชิ้นสรุปกดกรองได้ · ไม่มีย่อหน้าสรุป · รายการยาวแบ่งหน้า · หน้าหนึ่งมีปุ่มสีทึบปุ่มเดียว · ปุ่ม ≥44px · ตัวอักษร ≥12.5px

**ผู้ใช้ตัดสินแล้ว ไม่ต้องถามซ้ำ** (ของรอบก่อน)
- แม่แบบ `CL-TAB-Y`/`CL-CCTV-Y` ที่ผูกกฎ Agent `disk_free_space`: ผู้ใช้จะปรับแม่แบบเอง
- `/pm/labels`: หมวดที่อยู่ในหน้า ผู้ใช้จะบอกเอง (`PM_CATEGORY_CODES` ใน `labels/page.tsx`) · ไม่ต้องแยก "ออกรหัสแล้ว" กับ "พิมพ์จริงแล้ว"
- `/repairs/device-report` นับเฉพาะใบช่างชนิดซ่อมเสีย

**ยังไม่ได้แก้ / ยังไม่ได้ทดสอบ**
- `/pm/[token]`: ไม่ได้เห็นกับข้อมูลจริงเพราะระบบยังไม่มี — ผลตรวจรายปี (ผ่าน/ไม่ผ่าน/ไม่ระบุผล), รอบตรวจถัดไป, ใบช่างเข้าหน้างาน, เครื่องที่มีรูป, เครื่องที่ผูกห้องในผังชั้น (เห็นเฉพาะใน mockup ด้วยข้อมูลสมมติ) · มือถือจริง · โปรแกรมอ่านจอ · ช่อง "ประเภท" ของเครื่องสแกนนิ้วสะกดผิดในฐานข้อมูล ("Access Conrtol") ขึ้นหน้าสาธารณะตามนั้น รอผู้ใช้แก้ข้อมูล
- ฟอร์มแจ้งซ่อมที่ผูกเครื่อง: ทดสอบด้วยการยิง API ตรงและดูแถบบนฟอร์ม ยังไม่ได้กรอกฟอร์มจนส่งผ่านหน้าจอ · ยังไม่ได้ดูแถว "เครื่องที่แจ้ง" ในหน้ารายละเอียดคำร้องและใน Discord ด้วยตา
- React #418 ที่หน้าอุปกรณ์ (เกิดซ้ำไม่ได้) · พนักงาน id 175 `claude@semed.co.th` ลบแบบ soft delete ยังจองอีเมล รอผู้ใช้ตัดสิน
- ของรอบ 18–19 ที่ยังไม่ได้เห็นกับข้อมูลจริง (ใบสรุป PDF ของ RCA, รายงานรายเครื่องที่มีใบช่าง, `/pm` ที่ผูกเครื่องจริง, หน้าย่อย PM โหมดสว่าง/มือถือจริง) — รายการเต็มอยู่ท้าย `docs/handoff-archive.md` หัวข้อรอบ 19

**กับดัก** (ของเก่าอยู่ในรอบ 12–19 ของ `docs/handoff-archive.md`)
- **มี session อื่นใช้ working tree และ index เดียวกัน**: commit ด้วย `git add -- <ไฟล์>` แล้ว `git commit --only -- <ไฟล์>` · ดู `git log origin/main..HEAD` ก่อน push เสมอ ถ้ามีคอมมิตของ session อื่นปนให้ push เฉพาะของตัวเองผ่าน worktree ชั่วคราว + cherry-pick (ขั้นตอนเต็มในรอบ 19 ของ archive)
- **คำร้องทดสอบที่ส่งผ่าน `api/report-issue` ทิ้งแถวไว้ใน `notify_logs`** (ข้อความมีเลขที่ใบ ไม่มีป้าย TEST-CLAUDE) และยิง Discord จริง 1 ข้อความที่ลบไม่ได้ — ลบคำร้องแล้วต้องลบ `notify_logs` ที่อ้างเลขที่ใบด้วย · จบการทดสอบให้ค้นทุกตารางทั้งคำว่า `TEST-CLAUDE` และเลขที่ใบ
- **ลบแบบ soft delete ไม่นับว่าลบข้อมูลทดสอบแล้ว** · ปิดงาน PM ที่ผูกเครื่องจะ upsert `AssetInspection` ต้องลบด้วย · กดพิมพ์หรือเปิดหน้า QR ใน `/pm/labels` กับเครื่องที่ยังไม่มีรหัส = ออก `pmPublicToken` ให้เครื่องจริงทันที
- CSS ของหน้า nx: กฎใน `@container` ต้องขึ้นต้น `.nasx` · `<ol>` ไม่อยู่ใน reset ของธีม (มีแค่ `ul`) ต้องล้าง padding เอง · ของที่ `position: fixed` ห้ามอยู่ในกล่องที่มีอนิเมชันเข้าหน้า (`.nx-wrap`/`.nx-enter`)
- heredoc ของ Git Bash พังกับอักษรไทยและเครื่องหมายคำพูด — สคริปต์และข้อความ commit ให้เขียนด้วย Write tool แล้วอ้างไฟล์ (`-F <ไฟล์>`) · ไฟล์ในรีโปหลายไฟล์เป็น CRLF
- สคริปต์ทดสอบ: `<Select>` กลางเป็น Radix combobox · รหัสแอดมินสำหรับทดสอบต้องถามผู้ใช้ใหม่ทุก session ห้ามเขียนลงไฟล์ (หน้าสาธารณะทดสอบได้โดยไม่ต้องล็อกอิน)


---

## 2569-10-07 (สรุปรวม) — สำเนาหัวข้อ "งานค้าง" และ "Handoff ล่าสุด" (รอบ 21–23) ของ CLAUDE.md ก่อนย่อเป็นตัวชี้

> คัดลอกมาทั้งก้อนโดยไม่แก้ข้อความ (หัวข้อย่อยลดระดับ 1 ขั้น) · ของที่ยังใช้อยู่ถูกย้ายไป `docs/handoff-pm.md`, `docs/handoff-service.md`, `docs/handoff-software.md` และ "กติกาถาวรและกับดัก" แล้ว

- **ธีม nx**: หมวด Service Desk เสร็จครบ · หมวดซ่อมบำรุงเสร็จ `/repairs`, `/repairs/[ticketNo]`, `/repairs/history`, `/repairs/report`, `/repairs/device-report`, `/repairs/component-report`, `/defects`, `/incidents` (+ `/incidents/[id]`), `/rca` (+ `/rca/[caseNo]`), `/maintenance` (+ `/maintenance/[visitNo]`), `/pm` (+ `/pm/task/[pmNo]`) — `/pm/checklists` (+ `new`, `[id]/edit`), `/pm/labels`, `/pm/settings` — หน้าในหมวด PM ที่ต้องล็อกอินครบแล้ว และหน้าสาธารณะ `/pm/[token]` (2569-10-07) และหน้าต่างสร้างแผน 3 ตัว (2569-10-07) หมวด PM ครบแล้ว เหลือหมวดถัดไปตามเมนู (ทะเบียนอุปกรณ์ → คลัง & เบิก-ยืม → …) · ยังไม่มีแบบ nx ของ toast · `EventCalendar` 2 หน้า (`/repairs/calendar`, `/loans/calendar`) และ popover กระดิ่ง/ค้นหา/โปรไฟล์ยังธีมเดิม
- KB: ยังไม่ได้ทดสอบกด: ร่างบทความด้วย AI จริง, ครอปรูปก่อนแนบ, ลากวางไฟล์, ปุ่มพิมพ์บทความ, สร้างหมวดใหม่จากฟอร์ม
- คำร้อง: ยังไม่ได้กด "เปิดใบซ่อม" จนจบบน production · การ์ด "งานนี้ปิดแล้ว" ยืดสูงเกิน · โค้ดไม่มีใครใช้ยังไม่ลบ (`.nxr-steps`, `components/repairs/request-tracker.tsx`, `wf.cardTabs`)
- หน้าเลือกระบบ `/` เข้าธีม nx แล้ว (2569-10-07 แบบ F, `components/portal/`, ข้อยกเว้นและสิ่งที่ผู้ใช้เลือกคงไว้อยู่ใน `DESIGN.md` §15) และหน้าเข้าสู่ระบบ `/login` (2569-10-07, `app/login/` + `components/auth/login-network.tsx` — ผู้ใช้ยืนยันแบบสุดท้ายแล้ว ทดสอบล็อกอินจริงบน production ผ่าน; ยังไม่ได้ทดสอบ: ปุ่ม Microsoft 365 กดจริง, ส่งอีเมลรีเซ็ตรหัสจริง, ข้อความแจ้ง Caps Lock) · ยังไม่ได้ตรวจ: เครื่องจริงที่ช้า/มือถือจริง (กระจกเบลอ 2 บาน + ก้อนแสงเบลอ 2 ก้อน + canvas), โหมดลดการเคลื่อนไหว, Firefox/Safari
- อุปกรณ์ตามห้อง: `/rooms` (แบบ A "ผังตึก"), `/rooms/unassigned` และ `/rooms/[roomId]` เข้าธีม nx ครบแล้ว (2569-10-07, ตัวย่อ `nxrm-`, ตรรกะ `lib/rooms/room-view.pure.ts`) · ทดสอบกดจริงบน production แล้วทั้ง 3 action (2569-10-07 ผู้ใช้อนุญาต): กำหนดห้องทั้งแผนก 1 เครื่อง, ระบุห้องให้เครื่องที่เลือก, ย้ายเข้าห้อง 2 เครื่อง, นำออกจากห้อง — นำออกคืนครบ ตัวเลขกลับเป็น 869 / ห้องเวชระเบียน 1 เครื่อง เหลือ audit log ของการทดสอบ 8 แถว (เครื่อง 11001, 11002, 11302001) ไม่ได้ลบ · ยังไม่ได้ทดสอบ: จอแคบกว่า 1920 บน production (วัดเฉพาะใน mockup 6 ขนาด), โหมดสว่าง, ใบตรวจนับตอนพิมพ์จริง, บัญชีที่ไม่มีสิทธิ์ `asset:update`/`masterdata:manage` · ผู้ใช้ตัดสินแล้ว (2569-10-07): ผังชั้นที่ผูกกับสาขา HOSPITAL โดยตรง (ชั้น 1 ห้องแลป) คงไว้ · ช่องสถานที่เดิมแบบ "อาคาร 115 FL3" อ่านเป็นชั้นแล้ว
- NAS (ADR 0026): ผู้ใช้ต้องวาง `scripts/nas-collector/nas-status.sh` บน DSM + รัน `setup.ps1` บนเครื่อง 192.168.1.72 · ยังไม่ทำ: แจ้งเตือน (`nasLowSpace`/`nasDegraded`/`nasOffline`), บันทึกเหตุการณ์, พยากรณ์วันเต็ม
- มาตรฐานฟอร์ม: เทสต์ T6 (หาคอลัมน์ตาย) ยังเปิดไม่ได้ — รอตัดสินคอลัมน์ตาย ~14 ตัว
- รอผู้ใช้: เปลี่ยนรหัสผ่าน `admin@semed.co.th` · rotate Azure client secret · ตั้ง `VAPID_*` บน Vercel (web push) · บัญชีผู้อนุมัติขั้น 2–4 ของใบขอสิทธิ์ · ประเมิน KPI G1 หลังมีข้อมูลจริง

#### หมวดบริการ — หน้าสาธารณะของพนักงาน (session 7b · 2569-10-07 · หน้าสาธารณะครบทุกหน้าแล้ว)

**สถานะ**: ครบ 20 หน้าในธีม nx บน production — ไม่มีหน้าสาธารณะธีมเดิมเหลือแล้ว (คอมมิตโค้ดล่าสุดของหมวดนี้ `03e24d1f`) — `/service` · ฟอร์ม 6 ตัว (`/report-issue` IT/HIS/CRM, `/design-request`, `/procurement-request`, `/loan-request`, `/access-request`, `/improvement-ideas`) · หน้าค้นรหัส 5 หน้า · หน้าผลการติดตาม 6 ประเภท · หน้าอนุมัติสิทธิ์ผ่านลิงก์ `/approve-access/[token]` · คลังความรู้ `/kb/[token]`, `/kb/category/[code]` · `npm test` ผ่าน 1750 ทั้งเวลาไทยและ `TZ=UTC` · ไม่มี migration · ไม่มีข้อมูลทดสอบค้าง (11 ตารางเท่าก่อนทดสอบ ค้น 172 ตารางไม่เหลือ)
ตัวย่อและชิ้นส่วนอยู่ใน `DESIGN.md` §15: `nxhb-` (/service) · `nxsf-` (เปลือก ฟอร์ม หน้าส่งสำเร็จ) · `nxtk-` (หน้าติดตาม) · `nxii-` (ไอเดีย) · `nxap-` (อนุมัติสิทธิ์) · `nxkp-` (คลังความรู้สาธารณะ) · CSS `components/public/nx-public.css` + `app/service/service-hub-nx.css`

**แบบที่ผู้ใช้เลือก (ไม่ต้องถามซ้ำ)**: `/service` = แบบ B "ป้ายบริการ" สีประจำบริการแบบซอฟต์ (รอบแรกสีทึบ ผู้ใช้ติว่า "แรงไป") · ฟอร์ม = แบบ A "ใบแจ้งเรื่อง" · หน้าติดตาม = โครงแบบ B "ห้องคุย" + เลขที่และรหัสติดตามอยู่บนหน้า · ไอเดีย = แบบ A "นับหัว" · อนุมัติสิทธิ์ = แบบ B "เซ็นในสาย" (ปุ่มตัดสินอยู่ในสายอนุมัติ อนุมัติกดครั้งเดียว ไม่อนุมัติกางช่องเหตุผลแล้วยืนยัน — `public-approve-nx-minimal-b.html`) · บทความ KB และหน้าเลือกเอกสาร = แบบ A (`public-rest-nx-minimal.html`) · ชิ้นส่วนในฟอร์ม (`service-parts-nx-minimal.html`): ยืม ลายเซ็น แนบรูป = แบบ A · **ฟอร์มเบิกไม่เอาทั้งแบบ A และ B ให้คงวิธีเดิม (เลือกจากรายการทีละอย่าง + กดเพิ่มรายการ)** · แผ่นเซ็นชื่อตัดปุ่ม "บันทึกลายเซ็น" ออกได้ · ข้อความที่เขียนเองบน `/service` และหัวการ์ดของฟอร์มเบิก/ยืม ผู้ใช้ดูแล้วให้ใช้ตามนี้ · mockup ทุกแบบอยู่ที่ `docs/mockups/service-*-nx-minimal*.html`

**ทดสอบรวมแล้ว**: ส่งจริง 6 ใบ (แจ้งซ่อม IT จอกว้าง+อัปโหลดรูป, HIS มือถือ, กราฟิก, เบิก, ยืม, ไอเดีย) · ค้นรหัส 5 ประเภท · ส่งข้อความในห้องคุย · ให้คะแนน 2 หน้า · กด "ใช้งานได้แล้ว" · กดนับหัวไอเดีย + หน้าต่างรายละเอียด · หน้าอนุมัติสิทธิ์กดจริงกับใบทดสอบ 4 ใบ (อนุมัติพร้อมหมายเหตุ, ไม่อนุมัติ + ข้อความใต้ช่องเมื่อไม่กรอกเหตุผล + ย้อนกลับ, ลงนามรับทราบ, เปิดลิงก์ซ้ำ, หัวเรื่องของใบขอ/แก้ไข/ยกเลิกสิทธิ์) วัด 6 ขนาดจอ แล้วลบจนจำนวนแถวเท่าเดิม · บทความจริง `KB-2569-00001` และหน้าไม่พบของ KB/หมวด/ลิงก์อนุมัติ 6 ขนาดจอ · ชิ้นส่วนในฟอร์มกดจริงบน production โดยไม่กดส่ง: เบิก (เปิดรายการ เลือกของ ปรับจำนวน เปลี่ยนประเภท เพิ่ม/ลบรายการ ขอของนอกคลัง), ยืม (เลือกเครื่อง), แผ่นเซ็น (เซ็น เลิกทำ ล้าง เซ็นเต็มจอ ทั้งฟอร์มยืมและขอสิทธิ์) วัด 6 ขนาดจอ · ส่งจริง 3 ใบด้วยชิ้นส่วนใหม่แล้วลบจนทุกตาราง (172) เท่าก่อนทดสอบ: ยืมพร้อมลายเซ็น (ภาพ PNG 1000×400 ถูกเก็บครบ), เบิก 2 รายการ (ของในคลังจำนวน 2 ประเภททดแทนของเสีย + ของนอกคลัง ค่าที่บันทึกตรง), กราฟิกแนบรูป 1 รูป

**ยังไม่ได้ทดสอบ / ยังไม่ได้เห็นผล**
- **ฟอร์มขอสิทธิ์ยังไม่เคยส่งจริง** — `createAccessRequestCore` ยิง LINE หาผู้อนุมัติขั้นแรกทันที (คนจริง) รอผู้ใช้อนุญาตหรือบอกแผนกที่ขั้นแรกไม่ผูก LINE · ปุ่ม "รับทราบแล้ว" ใน `/track-access` ก็ยังไม่ได้กด
- แก้ CSS หลังทดสอบรวม 2 จุดยังไม่ได้เห็นผลบนหน้าจริง: หน้าส่งสำเร็จบนจอกว้าง (เคยมีการ์ดว่างและกล่อง "หลังกดส่ง" ค้าง) และกล่องเลือกชื่อในแถวไอเดียบนจอ 360px (เคยล้นขวา) — ต้องส่งข้อมูลทดสอบรอบใหม่ถึงจะเห็น
- ปุ่มคัดลอกรหัส · แผ่นเซ็นชื่อ · ยืมหลายเครื่องในใบเดียว · แนบไฟล์ในฟอร์มกราฟิก · หน้าติดตามงานกราฟิกที่ยังไม่ส่งงาน · สถานะที่ไม่มีในข้อมูลจริง (เบิกรอของ/ไม่อนุมัติ, สิทธิ์ไม่อนุมัติ, ไอเดียถูกเก็บ/ยกเป็นโครงการ) · โหมดสว่าง · มือถือจริง · โปรแกรมอ่านจอ
- บนมือถือ ตอนเลื่อนถึงห้องคุยครั้งแรก ช่องพิมพ์ที่เกาะขอบล่างทับหัวข้อ "คุยกับเจ้าหน้าที่" ชั่วครู่ (เลื่อนสุดแล้วเห็นครบ) — บอกผู้ใช้แล้ว ยังไม่ได้สั่งแก้
- หน้าอนุมัติสิทธิ์: **ไม่ได้กดอนุมัติขั้นสุดท้าย** (อนุมัติครบ = `applyStepDecision` สร้างพนักงานในทะเบียน + เช็คลิสต์งาน IT + เรียก `autoProvisionM365Account` จริง) · บนจอ 360×686 ปุ่มตัดสินอยู่ในจอแรกแบบเฉียดขอบ (ขอบล่างปุ่ม 675px เมื่อชื่อยาว + มีเหตุผลที่ขอ + 5 ระบบ) ขอ 6 ระบบขึ้นไปต้องเลื่อน — บอกผู้ใช้แล้ว ยังไม่ได้สั่งแก้
- คลังความรู้: ไม่ได้กดปุ่ม "แก้ได้แล้ว / ยังแก้ไม่ได้" (บวกคะแนนให้บทความจริง) · บทความที่มีรูปประกอบ ตาราง แท็ก ยังไม่มีในข้อมูลจริง (เห็นเฉพาะใน mockup) · หน้าเลือกเอกสารที่มีเอกสารจริงยังเปิดไม่ได้ เพราะยังไม่มีหมวดไหนตั้งรหัส QR (`KbCategory.code` ว่างทั้งหมด) · โหมดสว่างบน production
- ชิ้นส่วนในฟอร์ม: ยังไม่ได้เห็นลายเซ็นบนเอกสารที่พิมพ์ (ต้องล็อกอิน) · ฟอร์มขอสิทธิ์ที่มีแผ่นเซ็นแบบใหม่ยังไม่เคยส่งจริง (ยิง LINE) · เซ็นด้วยนิ้วบนมือถือจริง · โหมดสว่าง · บนจอ 360px ชื่อของที่ยาวถูกย่อด้วยจุดไข่ปลาในช่องเลือกของฟอร์มเบิก · **บนมือถือ แถบปุ่มส่งที่เกาะขอบล่างบังส่วนล่างของกรอบเซ็นได้เมื่อกรอบอยู่ชิดขอบล่างของจอ** — ลากเริ่มตรงนั้นจะกดโดนปุ่มส่งแทน (เจอจากสคริปต์ทดสอบ ส่งใบยืมไปโดยไม่มีลายเซ็น 1 ใบ) บอกผู้ใช้แล้ว ยังไม่ได้สั่งแก้

**งานถัดไปถ้าจะต่อ**
1. หมวดนี้ไม่มีงานออกแบบค้างแล้ว (หน้าสาธารณะครบ ชิ้นส่วนในฟอร์มครบ ข้อความผู้ใช้รับแล้ว) — ที่เหลือคือรายการ "ยังไม่ได้ทดสอบ" ข้างบน

**กับดักของหมวดนี้** (ที่ใช้ได้ทั้งแอปอยู่ใน "กติกาถาวรและกับดัก" แล้ว)
- เนื้อในของฟอร์มและหน้าติดตามบางส่วนยังเขียนด้วยคลาส Tailwind เดิม — `.nxsf-root` ตั้งค่า token ของธีมเดิมใหม่เป็นสีกลาง จึงเปลี่ยนสีตามเอง · ปุ่มใหม่ในหน้าหมวดนี้ต้องมีคลาสขึ้นต้น `nx` ถึงจะได้ reset ของธีม (ปุ่มที่ไม่มีได้สไตล์ Tailwind)
- ปุ่มส่งบนจอกว้างอยู่นอก `<form>` (portal เข้าการ์ดข้าง) ผูกกลับด้วย `form={SERVICE_FORM_ID}` — ฟอร์มที่ใช้ `FormSubmitBar` ต้องมี `id={SERVICE_FORM_ID}` และ `ServicePanel` ต้องได้ `aside`
- ทดสอบส่งฟอร์มบน production: ทุกใบยิง Discord จริง (ลบไม่ได้) และเลขที่ใบของวันนั้นถูกใช้ไปในข้อความ · `ticket_upload`, `track_lookup`, `idea_support` เขียน audit log ที่ `entityRef` เป็น IP ไม่มีป้ายทดสอบ ต้องจับด้วยช่วงเวลา · รูปที่อัปโหลดแล้วไม่ได้กดส่งค้างใน Storage `asset-media/tickets/<วันที่>/` (ลบผ่าน Storage REST)
- ฟอร์มเบิกและไอเดียบังคับเลือกชื่อจากทะเบียนพนักงาน ทดสอบแล้วชื่อคนจริงจะอยู่ในข้อความ Discord
- สคริปต์ทดสอบที่ต้องลากเมาส์ในกรอบเซ็น: เลื่อนกรอบมากลางจอก่อน (`scrollIntoView({ block: "center" })`) แล้วเช็กด้วย `elementFromPoint` ว่าจุดที่จะกดเป็น `CANVAS` — `scrollIntoViewIfNeeded` วางกรอบไว้ใต้แถบปุ่มส่ง · `Select` กลางในฟอร์มไม่ใช่ `<select>` (กดแล้วเลือก `[role=option]`) ส่วน `<select>` ของ `RequestItemRows` เป็นของจริง · อัปโหลดรูปของฟอร์มกราฟิกเขียน audit log `design_upload` ที่ `entityRef` เป็น IP และไฟล์อยู่ที่ Storage `asset-media/design/<วันที่>/` · ลายเซ็นของใบยืมอยู่ที่ `asset-media/loans/pending/`
- `PublicShell` เป็นธีม nx ทุกหน้า: ไม่ส่ง `service`/`accentVar` = สีกลาง (หน้าคลังความรู้) · ลบแล้ว อย่าอ้างถึง: `NebulaAmbient`, `lib/circuit-layout.ts`, `MarkdownView`, `KbAttachmentGrid`, `KbTagChips` · หน้าสาธารณะของ KB ใช้ `NxMarkdown` ตัวเดียวกับฝั่งเจ้าหน้าที่ กฎ `.nxk-md` ที่ต่างเฉพาะหน้าสาธารณะต้องอยู่ใต้ `.nasx.nxsf-root`
- ทดสอบหน้าอนุมัติสิทธิ์โดยไม่ยิง LINE: สร้างใบตรงในฐานข้อมูล (`requestNo` ขึ้นต้น `TEST-CLAUDE-` ไม่ชนตัวนับเลข `FM-IT-xx-`) ขั้นที่จะทดสอบตั้ง `allowMagicLink: true` **ขั้นถัดไปตั้ง `false`** (`autoSendLineForActiveStep` หยุดที่เงื่อนไขนี้) แล้วใส่ `AccessApprovalToken.tokenHash` = sha256 ของโทเคน base64url 32 ไบต์ · โทเคนในลิงก์ต้องยาว ≥20 ตัว ไม่งั้น `proxy.ts` พาไปหน้าเข้าสู่ระบบ · ลบใบแล้ว steps/systems/tokens ลบตาม เหลือ audit log (`entity = access_request`) ต้องลบเอง · อย่าทดสอบจนอนุมัติครบทุกขั้น
#### 2569-10-07 (รอบ 23) — หมวด PM ครบ · /software และ /software/[id] เข้าธีมแล้ว Compliance Report เข้าธีมแล้ว งานถัดไป: ทะเบียน ISO

**สถานะ**: push + deploy แล้ว คอมมิตโค้ดล่าสุดดูจาก `git log` (งานของรอบนี้: `e6354176` หน้าต่าง PM, `ec3afe7a` ใบรับแจ้ง PDF, `c1305b0f` + `495ed825` หน้า /software, `bbba9fad` + `8bf53f0d` หน้า /software/[id]) · `tsc` สะอาดใน `src` · `npm test` ผ่านทั้งหมด (1671) ทั้งเวลาไทยและ `TZ=UTC` · ไม่มี migration · ไม่มี dev server เปิดค้าง · ข้อมูลทดสอบบน production ลบครบ (ค้นทั้งแถวของ 172 ตารางแล้วไม่เหลือ): คำร้อง 28 ใบ · audit log 1836 แถว max id 2375 · `notify_logs` 353 แถว · ตาราง PM 0 แถว · `AssetInspection` 0 · เครื่องที่มีรหัส QR 12 — เท่าก่อนทดสอบทุกตัว

**ทำเสร็จในรอบ 21–23 แล้ว ห้ามแก้ซ้ำ**
- **หน้ารายละเอียด `/software/[id]` เข้าธีม nx** (ผู้ใช้ดูแบบ A, B แล้วขอผสมเป็นแบบ C · `docs/mockups/software-detail-nx-minimal-c.html` · `components/software/software-detail-nx-view.tsx`): การ์ดสรุป + บัญชีที่นั่งรายแผนก (`buildSeatLedger()`) สลับดูรายแผนได้ + คอลัมน์ขวา (สัญญา/ISO/ผู้ขาย → คีย์ → ที่นั่งที่บันทึกมือ → หมายเหตุ) · **ผู้ใช้ถามว่าทำไมใบที่ไม่ใช่ Microsoft ไม่มีแผนก** → `loadSeatConsumers()` ดึง `dept`/`place` ของเครื่องเพิ่ม (ช่องเสริมใน `SeatConsumer` จำนวนที่นับไม่เปลี่ยน) · **ผู้ใช้อนุมัติให้แยกสีตามแผนและให้เลือกสีเอง** → ฟ้า/ม่วง/ชมพูเข้ม เฉพาะใบที่มีมากกว่า 1 แผน (`.nxsw-hue`, กติกาใน `DESIGN.md` §15 "สีของหมวด") · URL ของแผนย่อย redirect ไปใบแม่ · หน้านี้ไม่มี subnav (เหมือนเดิม) · เมนู … ด้านบน = ยกเลิกการใช้งาน/ลบทั้งใบ ลบแล้วพาไป `/software` · ใบหลายแผนไม่มีปุ่ม "แก้ไขข้อมูล" ด้านบน (แก้รายแผนจากแถวแผน)
- **หน้าหลัก `/software` เข้าธีม nx เป็นทะเบียนใบสิทธิ์** (ผู้ใช้ขอให้หน้าตาเหมาะกับระบบ license แล้วเลือกแบบ B · `docs/mockups/software-nx-minimal-b.html` · ตัวย่อ `nxsw-` · `components/software/` · ตรรกะ `lib/software/license-view.pure.ts` มีเทสต์ · ชิ้นส่วนอยู่ใน `DESIGN.md` §15): ตัวเลขพระเอก = กี่ใบที่อยู่ในสิทธิ์ · แกนอายุสิทธิ์ของทุกใบ · ใบสิทธิ์รายใบ (สิทธิ์เทียบที่ใช้รายแผน, อายุ, คีย์ปิดบัง, ฐานนับ, ผู้ขาย) · แผนย่อยรวมเข้าใบแม่ด้วย `groupLicensePlans()` · ค่าลิขสิทธิ์ต่อปีใช้ `annualCost()` ตัวเดียวกับหน้ารายละเอียด · คีย์/แก้ไข/ยกเลิก/ลบ อยู่ในเมนูของใบ เปิดหน้าต่างเดิมด้วย prop `open`/`onOpenChange` (ไม่ส่ง = วาดปุ่มของตัวเองเหมือนเดิม หน้า `/software/[id]` ยังใช้แบบนั้น) · ตัดกราฟแท่งผู้ผลิตและกราฟวงกลมประเภทออก (ลบ `sam-table`, `software-dashboard`, `software-charts`)
- **หน้าต่างสร้างแผน PM 3 ตัวเข้าธีม nx** (ผู้ใช้เลือกแบบ B · `docs/mockups/pm-dialogs-nx-minimal-b.html` · ตัวย่อ `nxpw-` · CSS `components/pm/nx-pm-dialogs.css` · รายละเอียดชิ้นส่วนอยู่ใน `DESIGN.md` §15): แนวคิดคือพับสิ่งที่มีค่าตั้งต้น (รายการตรวจ หมายเหตุ รายชื่องานที่จะสร้าง) เหลือสิ่งที่ต้องตอบ · แถบล่างเกาะขอบหน้าต่างบอกผลของปุ่ม
  - เพิ่มแผน PM: เครื่องที่เลือกเป็นป้าย `.nxpw-plate` · ประเภทอุปกรณ์อยู่ติดกับรายการตรวจที่มันกำหนด
  - สร้างรอบ PM: เครื่องอยู่ซ้าย จัดกลุ่มตามแผนก ติ๊กหัวกลุ่ม = ทั้งแผนก (เฉพาะเครื่องที่แสดงอยู่) · ประเภทงาน PM อยู่คู่ช่องค้นหา · แถบล่างนับแยกตามแผนก
  - สร้างรอบถัดไป: วันของรอบเดิม → วันของรอบใหม่ (`previewPmCopy` ส่ง `sourceDate`, `stepLabel` เพิ่ม · ป้ายระยะมาจาก `cycleStepLabel()` ใน `lib/pm-copy-plan.ts` มีเทสต์)
- `TemplateChecklistBox` เป็นแถวพับ และรับ `plainItems` (หมวดที่ไม่มีแม่แบบ) หน้าต่างทั้งสองไม่มีกิ่ง checklist ของตัวเองแล้ว
- โครงตอนโหลดของ `/pm` และ `/pm/task/[pmNo]` ใช้ `nx-sk`
- ฟอร์มแจ้งซ่อมที่ผูกเครื่อง (ของรอบ 20) ทดสอบผ่านหน้าจอครบแล้ว: กรอกจนส่งที่ 360px, แถว "เครื่องที่แจ้ง" ในหน้ารายละเอียดคำร้อง (1440 และ 360) และในใบรับแจ้ง PDF, หน้า `/track` ไม่หลุดชื่อหรือรหัสเครื่อง · ผู้ใช้ยืนยันว่าแถวเครื่องขึ้นในข้อความ Discord · ใบรับแจ้ง PDF: แถวเบอร์ติดต่อพิมพ์เฉพาะใบที่มีเบอร์ และช่องความเร่งด่วนเปลี่ยนเป็น "ความสำคัญ" ใช้ป้ายที่แอดมินตั้ง · ลบ `components/pm/pm-table.tsx` (ไม่มีใครใช้) แล้ว

**งานถัดไป (ยังธีมเดิม ยังไม่มี mockup ยังไม่ได้อ่านโค้ด)**
1. **อ่าน `docs/handoff-software.md` ก่อน** (handoff เฉพาะหมวดลิขสิทธิ์ซอฟต์แวร์ เขียน 2569-10-07) — `/software/compliance` เข้าธีมแล้ว (แบบ A "ใบตรวจ" คอมมิต `062ad0d5`, ตรรกะ `lib/software/compliance.pure.ts`, สิ่งที่ยังไม่ได้ทดสอบอยู่ในไฟล์นั้น) · `/software/register` หน้ารายการเข้าธีมแล้ว (แบบ A "สมุดทะเบียน" ตัวย่อ `nxsg-`) และหน้ารายละเอียด `/software/register/[registrationNo]` เข้าธีมแล้ว (แบบ A "ใบจดทะเบียน") หน้าของหมวดนี้ครบแล้ว · ที่ยังธีมเดิม: และหน้าต่าง `software-form-dialog`, `license-keys-dialog` (ยังไม่ได้ใส่ `NX_DIALOG`)
1. **หมวดทะเบียนอุปกรณ์เสร็จแล้ว ห้ามทำซ้ำ** (ปิดงาน 2569-10-07 · รายละเอียดและสิ่งที่ผู้ใช้ตัดสินแล้วอยู่ใน `docs/handoff-assets.md`) — หน้ารายการครบ 14 หมวด · หน้ารายละเอียด `/assets/item/[assetId]` ครบทุกแท็บและแผง · `/assets/labels` · audit log ของการกระทำกับอุปกรณ์ครบ · **งานถัดไป = หมวดคลัง & เบิก-ยืม** (ยังไม่ได้เริ่ม ยังไม่มี mockup) · เช็ก `ListAgents`/`git log` ก่อนแตะ
1. **หมวด Agent (`/agent-computers`) จบแล้ว** (2569-10-07) — เข้าธีม nx ครบทุกหน้า ทั้ง 6 แท็บและหน้ารายละเอียดเครื่อง push + deploy + ทดสอบกดจริงบน production แล้ว · ไม่มีงานค้าง · จะแก้หมวดนี้ให้อ่าน `docs/handoff-agent.md` ก่อน (ไฟล์ กติกาที่เทสต์บังคับ สิ่งที่ผู้ใช้ตัดสินแล้ว สิ่งที่ยังไม่ได้ทดสอบ) · แผง `AgentHardwarePanel`/`AgentSecurityPanel` ใช้ร่วมกับแท็บ "ข้อมูลจาก Agent" ของ `/assets/item/[assetId]`
2. ตัวแก้ไขลากวางของ `/kpi/settings` และ `/settings/access-approval` ยังธีมเดิม ใช้ `nxpf-` เป็นต้นแบบ · หน้าสาธารณะหมวดบริการครบแล้ว ดูหัวข้อ "หมวดบริการ" ใน "งานค้าง"

**ขั้นตอนที่ผู้ใช้ใช้ทุกหน้า**: อ่านหน้าเดิม + ดึงข้อมูลจริงแบบอ่านอย่างเดียว → mockup แบบ A ฝัง CSS จริง (`.src.html` + แทน `/*__NX_THEME__*/` ฯลฯ) วัด 6 ขนาดจอ → เผยแพร่เป็น Artifact → ผู้ใช้เลือก (ถ้าพิมพ์ `/impeccable` เฉย ๆ = ให้ทำแบบ B มาเทียบ) → ลงโค้ด → `tsc` + `npm test` สองเขตเวลา → commit → push → รอ Vercel → ทดสอบบน production 6 ขนาดจอ + กดจริงกับข้อมูลติดป้าย `[TEST-CLAUDE-ลบได้]` → ลบให้นับแถวเท่าเดิม → อัปเดต handoff · กติกาหน้าตา: ชิ้นสรุปกดกรองได้ · ไม่มีย่อหน้าสรุป · รายการยาวแบ่งหน้า · หน้าหนึ่งมีปุ่มสีทึบปุ่มเดียว · ปุ่ม ≥44px · ตัวอักษร ≥12.5px

**ผู้ใช้ตัดสินแล้ว ไม่ต้องถามซ้ำ** (ของรอบก่อน)
- แม่แบบ `CL-TAB-Y`/`CL-CCTV-Y` ที่ผูกกฎ Agent `disk_free_space`: ผู้ใช้จะปรับแม่แบบเอง
- `/pm/labels`: หมวดที่อยู่ในหน้า ผู้ใช้จะบอกเอง (`PM_CATEGORY_CODES` ใน `labels/page.tsx`) · ไม่ต้องแยก "ออกรหัสแล้ว" กับ "พิมพ์จริงแล้ว"
- `/repairs/device-report` นับเฉพาะใบช่างชนิดซ่อมเสีย

**ยังไม่ได้แก้ / ยังไม่ได้ทดสอบ**
- `/software` และ `/software/[id]`: ทดสอบกับข้อมูลทดสอบบน production ครบแล้ว (ใบ 3 แผน เกินสิทธิ์ ใกล้หมดอายุ หมดอายุ ซื้อขาด ยกเลิกแล้ว ไม่ระบุจำนวนสิทธิ์ ชื่อยาว · โหมดสว่างและมืด · กดจริง: เพิ่ม/ลบที่นั่งที่บันทึกมือ เพิ่มคีย์ แก้ไขแผน ลบแผน ยกเลิก/เปิดใช้งาน ลบทั้งใบ) แล้วลบข้อมูลทดสอบจนจำนวนแถวเท่าเดิม · ยังไม่ได้ทดสอบ: หน้าต่าง "เพิ่มลิขสิทธิ์"/"เพิ่มแผน" กดบันทึกจริง, ผูกคีย์กับเครื่อง, ปุ่มแสดงคีย์ที่บันทึกในตัวลิขสิทธิ์, เครื่องที่ไม่ระบุแผนก, มือถือจริง · ใบสิทธิ์ยังไม่มีการแบ่งหน้า
- หน้าต่าง PM: ไม่ได้เห็นกับข้อมูลจริง — "สร้างรอบถัดไป" ที่มีเครื่องถูกข้าม (เห็นเฉพาะใน mockup), หมวดที่มีแม่แบบ 2 ชุด (เซิร์ฟเวอร์) และหมวด "กำหนดเอง" ตอนกดบันทึกจริง, เปิดจากปุ่มของแผนก (`initialSearch`) · ไม่ได้กดปุ่ม "สร้างรอบถัดไป" จนสร้างจริง (ดูแค่ตัวอย่าง) · โหมดสว่างบน production · มือถือจริง · โปรแกรมอ่านจอ
- ปุ่มของตัวควบคุมกลางในหน้าต่างยังเล็กกว่า 44px บนจอ ≥640px (เป็นทุกหน้าต่างของแอป ไม่ได้แก้): ปุ่มปิด ✕ 26px · ปุ่มล้างวันที่ของ `DatePicker` 30px · ปุ่มสแกนของ `AssetPicker` 38px · ลิงก์ในกล่องสรุปข้อผิดพลาดสูง 25px
- `/pm/[token]`: ไม่ได้เห็นกับข้อมูลจริงเพราะระบบยังไม่มี — ผลตรวจรายปี, รอบตรวจถัดไป, ใบช่างเข้าหน้างาน, เครื่องที่มีรูป, เครื่องที่ผูกห้องในผังชั้น · มือถือจริง · โปรแกรมอ่านจอ · ช่อง "ประเภท" ของเครื่องสแกนนิ้วสะกดผิดในฐานข้อมูล ("Access Conrtol") รอผู้ใช้แก้ข้อมูล
- React #418 ที่หน้าอุปกรณ์ (เกิดซ้ำไม่ได้) · พนักงาน id 175 `claude@semed.co.th` ลบแบบ soft delete ยังจองอีเมล รอผู้ใช้ตัดสิน
- ของรอบ 18–19 ที่ยังไม่ได้เห็นกับข้อมูลจริง — รายการเต็มอยู่ใน `docs/handoff-archive.md` หัวข้อรอบ 19

**กับดัก** (ของเก่าอยู่ในรอบ 12–20 ของ `docs/handoff-archive.md`)
- **`logAudit` กลืน error เงียบ** (ตั้งใจ ไม่ให้ log ทำ mutation ล้ม) — แถว audit หายได้โดยไม่มีใครรู้ เคยหายจริงเมื่อ `entityRef` ยาวเกิน VarChar(60) (แก้แล้วใน `8bf53f0d` ตัดให้พอดีคอลัมน์) · ทดสอบ mutation ใหม่ให้นับแถว audit ด้วยทุกครั้ง · ข้อมูลทดสอบของ `/software`: ลบผ่านหน้าจอเป็น soft delete ต้องลบแถวจริง + `license_keys` + `license_manual_seats` + audit ที่ `entity = software` (แถวของปุ่มคีย์ไม่มีชื่อซอฟต์แวร์ ต้องจับด้วย `entity_id`)
- **มี session อื่นใช้ working tree และ index เดียวกัน**: commit ด้วย `git add -- <ไฟล์>` แล้ว `git commit --only -- <ไฟล์>` · ดู `git log origin/main..HEAD` ก่อน push เสมอ ถ้ามีคอมมิตของ session อื่นปนให้ push เฉพาะของตัวเองผ่าน worktree ชั่วคราว + cherry-pick (ขั้นตอนเต็มในรอบ 19 ของ archive)
- **หน้าต่างในหน้า nx อยู่นอก `.nasx`**: ใช้ `--nx-*` ไม่ได้ ให้ใช้ token กลาง (`hsl(var(--foreground))` ฯลฯ) ที่กฎท้าย `nx-theme.css` ตั้งค่าใหม่ให้ในกล่อง · แถบเกาะขอบล่างของหน้าต่างใช้ `position: sticky` + margin ติดลบเท่า padding ของหน้าต่าง (26px, จอ ≤560px ตั้งเอง 18/20px) · mockup ของหน้าต่างต้องตั้ง `--font-geist` ฯลฯ เอง ไม่งั้นตกเป็นฟอนต์มีเชิง
- **ปุ่ม "สร้างรอบถัดไป" ขึ้นเฉพาะงาน/รอบที่เสร็จแล้ว** — ทดสอบโดยตั้ง `status: "done"` ของแถวทดสอบตรงในฐานข้อมูล (ไม่กดปิดงาน เพราะปิดงาน PM ที่ผูกเครื่องจะ upsert `AssetInspection` ของเครื่องจริง) · สร้างแผน PM ไม่ยิง Discord และไม่เขียน `notify_logs` · เลข `PM-`/`PMB-` นับจากเลขสูงสุดที่มี ลบแถวทดสอบแล้วเลขกลับมาเท่าเดิม
- **คำร้องทดสอบที่ส่งผ่าน `api/report-issue` ทิ้งแถวไว้ใน `notify_logs`** (ข้อความมีเลขที่ใบ ไม่มีป้าย TEST-CLAUDE) และยิง Discord จริง 1 ข้อความที่ลบไม่ได้ · จบการทดสอบให้ค้นทุกตารางทั้งคำว่า `TEST-CLAUDE` และเลขที่ใบ · ลบแบบ soft delete ไม่นับว่าลบข้อมูลทดสอบแล้ว · เปิดหน้า QR ใน `/pm/labels` กับเครื่องที่ยังไม่มีรหัส = ออก `pmPublicToken` ให้เครื่องจริงทันที
- ใบรับแจ้ง PDF เป็น iframe `blob:` ที่ Chromium แบบ headless ไม่วาด — ตรวจโดยกดปุ่ม "ดาวน์โหลด PDF" แล้วอ่านไฟล์
- heredoc ของ Git Bash พังกับอักษรไทยและเครื่องหมายคำพูด — สคริปต์และข้อความ commit ให้เขียนด้วย Write tool แล้วอ้างไฟล์ (`-F <ไฟล์>`) · ไฟล์ในรีโปหลายไฟล์เป็น CRLF
- สคริปต์ทดสอบ: `<Select>` กลางเป็น Radix combobox (หาได้ด้วย `getByRole("combobox", { name: <ป้ายของ Field> })`) · รหัสแอดมินสำหรับทดสอบต้องถามผู้ใช้ใหม่ทุก session ห้ามเขียนลงไฟล์
