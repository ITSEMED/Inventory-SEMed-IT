# Handoff — NAS: สถานะที่เก็บข้อมูล (`/network/nas`)

> เขียน 2569-10-11 · กติกาทั่วไปอยู่ใน `CLAUDE.md` · เหตุผลของโครงสร้างอยู่ใน `docs/adr/0026-nas-monitoring-push-collector.md` (อ่านคู่กัน ไฟล์นี้ไม่เล่าซ้ำ) · เช็กกับโค้ดก่อนเชื่อ
> อยู่บน production แล้ว ไม่มี migration ค้าง ไม่มีข้อมูลทดสอบค้าง

## ⚠️ ต้องดูก่อน: ข้อมูลจาก NAS ค้างตั้งแต่ 8 ต.ค. 2569

ตรวจฐานข้อมูลเมื่อ 11 ต.ค. 2569 19:20 น. (อ่านอย่างเดียว) `NasDevice` id 3:

- `lastReportAt` = 11 ต.ค. 19:17 น. → **ตัวส่งบน PC-50-01 ยังทำงานทุกชั่วโมง** (งาน `SEMed NAS Status Forwarder` สถานะ Ready)
- `collectedAt` = **8 ต.ค. 10:54 น.** และ `NasVolumeSnapshot` มีแค่ 1 แถว → **ไฟล์ `status.json` บน NAS ไม่ถูกเขียนใหม่มา 3 วัน** ตัวส่งจึงส่งไฟล์เดิมซ้ำ (เว็บไม่เขียนทับเมื่อ `collectedAt` ไม่ใหม่กว่า — ตั้งใจ)
- `lastCollectorError` และ `lastMapError` ว่าง = อ่านไฟล์ได้ แปลงได้ ปัญหาอยู่ฝั่ง NAS
- สาเหตุที่น่าจะเป็น (ยังไม่ได้ยืนยัน เข้า DSM ไม่ได้จาก session นี้): งานใน Task Scheduler ของ DSM ถูกรันมือครั้งเดียวตอนติดตั้ง แต่ยังไม่ได้ตั้งให้รันทุกชั่วโมง/ไม่ได้เปิดใช้ หรือสคริปต์ล้ม — ดู `/volume1/nas-Status/last-error.txt`
- ผลที่ตามมา: เกิน `NAS_STALE_HOURS` (24 ชม.) แล้ว หมวดแจ้งเตือน `nasOffline` ควรขึ้นอยู่ · กราฟแนวโน้มพื้นที่ยังไม่มีข้อมูลพอ (ต้องมีค่ารายวันหลายวัน) · มุมมอง 3 มิติของตู้ Rack แสดงข้อมูลดิสก์ของวันที่ 8 ต.ค.
- **CLAUDE.md เคยเขียนว่า "ตัวส่งรันทุกชั่วโมง ข้อมูลเข้าครบ" — จริงแค่ครึ่งเดียว** (ตัวส่งรัน แต่ข้อมูลไม่ใหม่)

## ภาพรวมของระบบ (3 ช่วง)

```
Synology RS1221RP+ (NAS-SEMed-01)            PC-50-01 (192.168.1.72 เปิดตลอด)              เว็บ (Vercel)
DSM Task Scheduler, root, ทุกชั่วโมง         Scheduled Task รันเป็น SYSTEM ทุก 60 นาที
nas-status.sh ─► /volume1/nas-Status/   ─►   forward.ps1 อ่านไฟล์ผ่าน SMB           ─►   POST /api/nas/report (Bearer token ต่อ NAS)
                 status.json                 ด้วยบัญชี NAS อ่านอย่างเดียว                  แปลงด้วย dsm-map.ts → ตาราง Nas*
```

เว็บเรียกเข้า LAN ไม่ได้ และ NAS ออกอินเทอร์เน็ตไม่ได้ จึงต้องมีเครื่องกลาง · ส่ง**เนื้อไฟล์ดิบ**ขึ้นมาแล้วแปลงที่ฝั่งเว็บ แก้ตัวแปลงได้โดยไม่ต้องแตะเครื่องในวง LAN

## ไฟล์

| ไฟล์ | มีอะไร |
|---|---|
| `scripts/nas-collector/nas-status.sh` | สคริปต์บน NAS: `synowebapi … SYNO.Storage.CGI.Storage load_info` + ชั่วโมงใช้งานจาก `smartctl` → `status.json` = `{ collectedAt, dsmVersion, loadInfo, smart }` · เขียนลงไฟล์ชั่วคราวแล้ว `mv` (ตัวส่งไม่เจอไฟล์ครึ่งเดียว) |
| `scripts/nas-collector/setup.ps1` | ติดตั้งตัวส่งครั้งเดียวบน PC (PowerShell แบบ Administrator): เก็บ token และรหัสผ่าน SMB ด้วย DPAPI ระดับเครื่อง ลง `C:\ProgramData\SEMedNasForwarder\config.json` · จำกัดสิทธิ์โฟลเดอร์เหลือ SYSTEM + Administrators · สร้างงาน `SEMed NAS Status Forwarder` · รันซ้ำ = เขียนทับค่าเดิมและล้าง `smb.lock` |
| `scripts/nas-collector/forward.ps1` | ตัวส่ง: map โฟลเดอร์แชร์ → อ่านไฟล์เป็นไบต์ดิบ (ห้าม `ConvertFrom/To-Json` — ตัด JSON ที่ลึก) → POST · อ่าน NAS ไม่ได้ยังส่งซอง `{ok:false,stage,code}` · รหัสผ่านผิดเขียน `smb.lock` แล้วหยุดลอง (กัน DSM บล็อก IP) · log ที่ `forward.log` · **ไฟล์ .ps1 ต้องเป็น ASCII ล้วน** |
| `src/app/api/nas/report/route.ts` | ช่องรับรายงาน ไม่มี session ผู้ใช้ ยืนยันด้วย token (เก็บเฉพาะ sha256) · อยู่ใน allowlist ของ `src/proxy.ts` แบบ `===` |
| `src/lib/nas/report-util.ts` (+ เทสต์) | แยกซองรายงาน · `NAS_REPORT_MAX_BYTES` 512KB · **`NAS_STALE_HOURS` = 24** (แหล่งเดียวของเกณฑ์ "ขาดการติดต่อ" ทั้งหน้า NAS และการแจ้งเตือน) · วันตามปฏิทินไทยของ snapshot |
| `src/lib/nas/dsm-map.ts` (+ เทสต์ + `__fixtures__/rs1221-load-info.json`) | ตัวแปลง JSON ของ DSM → ดิสก์ / pool / วอลุ่ม / สุขภาพ · ฟังก์ชันล้วน · **กับดักจากข้อมูลจริงเขียนไว้ที่หัวไฟล์ ต้องอ่านก่อนแก้** |
| `src/lib/nas/ingest.ts` | `applyNasPayload()` เขียนลงตาราง (ใช้ทั้งตอนรับรายงานและตอนกด "แปลงซ้ำ") · ออก/แฮช token |
| `src/lib/nas/nas-alerts.ts` (+ เทสต์) | รายการแจ้งเตือน 3 หมวด (ฟังก์ชันล้วน) |
| `src/lib/nas/nas-page-data.ts` | `loadNasPageData()` จุดเดียวที่ป้อนข้อมูลให้หน้า ไม่แคช · ยังไม่มี NAS + โหมดพัฒนา = ข้อมูลตัวอย่างจาก fixture |
| `src/lib/actions/nas.ts` | `createNasDevice` · `regenerateNasToken` · `updateNasDevice` (ชื่อ เกณฑ์พื้นที่ อายุประกันดิสก์ รหัสทรัพย์สิน) · `remapNasPayload` · `deleteNasDevice` — สิทธิ์ `network:create/update/delete` audit entity `nas_device` |
| `src/app/(main)/network/nas/page.tsx` (+ `loading.tsx`) | หน้า `force-dynamic` สิทธิ์ `network:view` · `?nas=<id>` เลือกเครื่องเมื่อมีหลายตัว |
| `src/components/storage/nas-status-view.tsx` + `nas-dark.css` | ตัวหน้าแสดงผล (หน้าแรกของธีม nx — ADR 0025): ตัวเครื่อง + ช่องดิสก์ · วอลุ่ม · RAID/การป้องกัน · ดิสก์ในเครื่อง · สุขภาพ SMART · อุณหภูมิ · แนวโน้มพื้นที่ · เหตุการณ์ 30 วัน · "ห้องทดลอง" (ลองดิสก์พัง/อัตราโต — เป็นการลองเล่นบนจอ ไม่แตะข้อมูลจริง) |
| `src/components/storage/nas-manager.tsx` | แถบจัดการด้านบน: สถานะการเชื่อมต่อของตัวส่ง · เพิ่ม NAS · ตั้งค่า · ออก token ใหม่ · แปลงซ้ำ · ลบ — ใช้คอมโพเนนต์กลาง อยู่นอก `.nasx` |

ตาราง (`prisma/schema.prisma` ~บรรทัด 5040, migration `20261003130000_nas_monitoring`): `NasDevice` · `NasDisk` · `NasPool` · `NasVolume` · `NasVolumeSnapshot`

## กติกาของข้อมูล (สรุปจาก ADR 0026 — ห้ามทำผิด)

- **เวลา 2 ตัว**: `lastReportAt` = ตัวส่งติดต่อมาล่าสุด · `collectedAt` = เวลาที่ NAS เก็บข้อมูลชุดที่แสดง — "ขาดการติดต่อ" นับจาก **`collectedAt`** เสมอ (ตัวส่งที่ยังติดต่อมาแต่ข้อมูลเก่า = ไม่รู้สถานะ NAS) · รายงานที่ `collectedAt` ไม่ใหม่กว่าเดิมไม่ถูกเขียนทับ
- **แปลงไม่ผ่านไม่ลบข้อมูลเดิม** เก็บ `lastMapError` อย่างเดียว (ไม่งั้นหน้าว่างและการเตือนที่ค้างหายเอง)
- หน่วยเป็น **GiB จำนวนเต็ม** — DSM เรียก TiB ว่า "TB" หน้าเว็บแสดงแบบเดียวกับ DSM · เกณฑ์พื้นที่ต่ำตั้งต้น 2048 GiB ("2 TB") · ธง `NasVolume.isLowSpace` คำนวณตอนรับรายงานด้วยไบต์จริง
- พื้นที่เหลือคิดจาก **วอลุ่ม** (`size.total − size.used`) ไม่ใช่ pool (pool ถูกจัดให้วอลุ่มหมด ขึ้นว่าง 0 ตลอด)
- เลขช่องดิสก์ใช้ **`slot_id`** เท่านั้น — `id` ของ DSM (`sata1`) ไม่ตรงกับเลขช่อง
- **ไม่ใช้ `/proc/mdstat` ตัดสินสุขภาพ** — พาร์ทิชันระบบขึ้น `[8/5]` ตลอดบนเครื่อง 8 ช่องที่ใส่ 5 ลูก เป็นปกติ
- `NasVolume` upsert ด้วย `(nasId, key)` รักษา id ให้ประวัติรายวันต่อเนื่อง · ดิสก์/pool ลบแล้วสร้างใหม่ทุกรายงาน (id เปลี่ยนทุกชั่วโมง ห้ามอ้าง `NasDisk.id` จากตารางอื่น)
- Backup: `nasDevices` (ไม่รวม `lastPayload`) + `nasVolumes` + `nasVolumeSnapshots` · restore จาก backup รุ่นก่อนมีตารางนี้ไม่แตะตาราง NAS (ไม่งั้น token หาย ต้องติดตั้งตัวส่งใหม่)
- แจ้งเตือน 3 หมวด: `nasDegraded` · `nasOffline` · `nasLowSpace` — ตัวนับของกระดิ่งใน `getAlertPulse` ต้องใช้เงื่อนไขเดียวกับ `buildNasAlerts()`
- ความลับ: ไม่มีรหัสผ่านแอดมินของ NAS เก็บที่ไหนเลย · token จริงโชว์ครั้งเดียวตอนออก · ห้ามเขียน token/รหัสผ่าน SMB ลงไฟล์ในรีโป แชต หรือ handoff

## สถานะจริงบน production (11 ต.ค. 2569)

- NAS 1 เครื่อง: id 3 "Synology Nas SEMed" · RS1221RP+ · ชื่อเครื่อง NAS-SEMed-01 · DSM 7.2.1-69057 · 8 ช่อง ใส่ดิสก์ 5 ลูก (ช่อง 1–5 Seagate IronWolf ST10000VN000-3AK101 10 TB) · Storage Pool 1 RAID 5 ปกติ
- Volume 1 btrfs: ขนาด 35,726 GiB ใช้ 28,439 เหลือ 7,288 GiB (~7.1 "TB" — ยังไม่ต่ำกว่าเกณฑ์ 2 TB) · สุขภาพ ok
- **ผูกกับทรัพย์สิน `15001008` แล้ว (2569-10-09)** → มุมมอง 3 มิติของตู้ Rack อ่านดิสก์ตามช่องจาก `NasDevice.assetId` (`src/lib/racks/rack-data.ts` เลขซีเรียลตัดเหลือ 4 ตัวแรกตั้งแต่ฝั่ง server) ดู `docs/handoff-racks.md`
- เครื่องตัวส่ง: PC-50-01 · งาน `SEMed NAS Status Forwarder` · ค่าติดตั้งอยู่ที่ `C:\ProgramData\SEMedNasForwarder\` (เปิดได้เฉพาะ Administrators)

## วิธีทำงานที่ใช้บ่อย

- **แก้ตัวแปลง** (`dsm-map.ts`): แก้ + เพิ่มเทสต์จาก fixture → deploy → กด "แปลงซ้ำ" ที่แถบจัดการ (ใช้ `lastPayload` ไม่ต้องรอรายงานรอบใหม่)
- **ย้ายเครื่องตัวส่ง / token หลุด**: กด "ออก token ใหม่" (ของเดิมใช้ไม่ได้ทันที) → รัน `setup.ps1` ใหม่บนเครื่องตัวส่งด้วย token ที่ได้ — ผู้ใช้ต้องเป็นคนพิมพ์รหัสผ่าน SMB เอง
- **ไล่ปัญหาข้อมูลไม่เข้า** ตามลำดับ: (1) หน้า NAS แถบจัดการบอกเวลา 2 ตัว (2) `collectedAt` เก่าแต่ `lastReportAt` ใหม่ = ฝั่ง NAS ไม่เขียนไฟล์ → ดู Task Scheduler ของ DSM และ `last-error.txt` (3) ทั้งสองเก่า = ตัวส่งดับ → ดู `forward.log` และมี `smb.lock` หรือไม่ (4) มี `lastCollectorError` = ตัวส่งอ่านแชร์ไม่ได้ (5) มี `lastMapError` = รูปแบบข้อมูลของ DSM เปลี่ยน
- **เพิ่ม NAS เครื่องที่สอง**: กด "เพิ่ม NAS" ได้ token → วางสคริปต์บน NAS เครื่องนั้น → รัน `setup.ps1` ด้วย `-ConfigDir` และ `-TaskName` คนละชื่อ (ค่าตั้งต้นจะทับของเดิม)

## ยังไม่ได้ทำ / ยังไม่เคยเห็นจริง

- พยากรณ์วันที่พื้นที่เต็มจากข้อมูลจริง (กราฟรอค่ารายวัน — ตอนนี้มี 1 วันเพราะปัญหาด้านบน) · ล้าง snapshot เก่ากว่า 400 วัน
- บันทึกเหตุการณ์ตอนสถานะเปลี่ยน (การ์ด "เหตุการณ์ 30 วัน" ยังไม่มีแหล่งข้อมูล) · การ์ดสรุป NAS บนหน้าอุปกรณ์ · ปุ่ม "ใช้ข้อมูลจาก NAS จริง" ในเครื่องคำนวณ
- **ยังไม่เคยเห็นข้อมูลตอนดิสก์พัง / RAID degraded / กำลังสร้างข้อมูลคืนจาก NAS จริง** — ตัวแปลงถือว่า status ที่ไม่ใช่ `normal` ผิดปกติไว้ก่อนและเก็บค่าดิบไว้ ต้องกลับมาจัดชนิดเมื่อเจอของจริง · แจ้งเตือน `nasDegraded` และ `nasLowSpace` จึงยังไม่เคยขึ้นจริง
- ยังไม่ได้ตรวจบนจอจริง: จอ 1600–1745px · เครื่องที่ใส่ดิสก์ครบ 8 ลูก · หน้าตาตอนสถานะผิดปกติ (รายการเต็มใน `docs/handoff-nx-layout.md`)
- UPS (Syndome HE-3K-IoT) และข้อมูลสดของ FortiGate/สวิตช์ จะใช้ตัวเก็บข้อมูลแบบเดียวกันบน PC-50-01 — ยังไม่เริ่ม (ดู "ทิศทางใหม่" ใน `docs/handoff-racks.md`) ถ้าทำควรแยกงาน/โฟลเดอร์ค่าติดตั้งคนละชุดกับของ NAS
