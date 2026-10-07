# Inventory SEMed IT — CLAUDE.md

---

## Project Overview

ระบบจัดการทรัพย์สินและสต็อกอุปกรณ์ IT ขององค์กร SEMed (บริษัท เซเมด จำกัด)
เริ่มจากครอบคลุมการรับอุปกรณ์เข้า (Receive/Purchase) และการจ่ายออก (Issue/Disburse) ให้พนักงาน
พัฒนาขึ้นมาแทนไฟล์ Excel เดิม: `FM-IT-18 ทะเบียนอุปกรณ์สารสนเทศ 2568-2569.xlsx`

ปัจจุบันระบบขยายมากกว่านั้น ครอบคลุมทั้งวงจรของอุปกรณ์และงาน IT ในองค์กร ได้แก่ ยืม-คืนอุปกรณ์
(Loan), ระบบแจ้งซ่อม/ใบซ่อม (Repair Request/Ticket), คำขอเบิก/จัดซื้อ (Procurement), งาน PM/
บำรุงรักษาเชิงป้องกัน (Maintenance Visit), IPAM/แร็คเครือข่าย (Rack/Network Port), ผังชั้นแบบ 3
มิติ (Floor Plan — ดู `docs/adr/`), งบประมาณ (Budget/Expense), Knowledge Base, การแจ้งเตือน
หลายระดับ (warranty/battery/SIM/license), และ Agent เก็บข้อมูลเครื่อง (telemetry) — ดู
`prisma/schema.prisma` สำหรับ schema เต็ม และ `docs/superpowers/specs/` สำหรับ design spec
ของแต่ละโมดูล

---

## Sites (สาขา / อาคาร)

> อัปเดต 2569-08-24: **`Asset.siteId` ใช้ 7 "สาขา" จริงเท่านั้น** — 111/115/123/PERFECT ที่เคยเป็น
> site แยกกัน (นับเป็น "สาขา" ผิดๆ มาตั้งแต่ต้น ทั้งที่จริงเป็นแค่อาคารในโรงพยาบาลเดียวกัน) ถูกรวมเป็น
> สาขาเดียว **"HOSPITAL" (โรงพยาบาลซีเมดลีฟวิ่งแคร์)** แล้ว — migrate asset ที่เคยอยู่ 111/115/123
> ทั้งหมด 855 ชิ้นมาที่นี่ (พร้อมเติม "อาคาร" นำหน้าใน `location` ให้ชัด เช่น "อาคาร 115 ชั้น 3")
> และแก้อีก 65 ชิ้นที่เดิม siteId ผิดไปอยู่อาคารในโรงพยาบาลทั้งที่ location ระบุชื่อคลินิกอื่นชัดเจน
> ให้ไปอยู่ siteId ของคลินิกนั้นจริงๆ (ล้าง location ทิ้งเพราะเป็นแค่ชื่อคลินิกซ้ำกับ siteId ใหม่)
>
> **111/115/123/PERFECT ยังอยู่ในตาราง `Site`** แต่ใช้เฉพาะผังชั้น 3 มิติ/IPAM/แร็ค
> (`FloorPlan.siteId`, `Rack.siteId` — ไม่ผูกกับ `Asset.siteId` เลย) เป็น "อาคาร" ภายในสาขา HOSPITAL
> **ห้ามเสนอเป็นตัวเลือก "สาขา" ตอนเพิ่ม/แก้อุปกรณ์อีก** — ถูกกรองออกจาก dropdown แล้วที่
> `getAssetFieldOptions` (`src/lib/actions/assets.ts`) ผ่านค่าคงที่ `BUILDING_ONLY_SITE_CODES`
> ใน `src/lib/sites.ts` (แหล่งเดียว ถ้าจะเช็ค/แก้จุดนี้ที่อื่นให้ import จากที่นี่)
>
> `Asset.siteId` **เลือกตรงๆ จาก dropdown "สาขา"** ในฟอร์มเพิ่มอุปกรณ์ ไม่ได้เดาจาก assetId อัตโนมัติ
> (fallback เดาสาขาจากเลข 2 ตัวหน้าของ assetId ที่เหลืออยู่ใน `siteCodeFromAssetId` เดาแค่ "HOSPITAL"
> เป็นค่าเริ่มต้นเสมอ ใช้เฉพาะ caller ที่ยังไม่ผูก dropdown เช่น procurement-requests.ts)

| Code | Description |
|------|-------------|
| HOSPITAL | โรงพยาบาลซีเมดลีฟวิ่งแคร์ (รวม 3 อาคาร 111/115/123 + Semed Perfect) — สาขาจริงที่ Asset.siteId ใช้ |
| SCHOOL | โรงเรียนซีเมดการบริบาล |
| NAWANAKORN | คลินิกสาขานวนคร |
| RJN | คลินิกสาขาโรจนะ (โค้ดนี้มีอยู่แล้วในฐานข้อมูลจริงตั้งแต่ 2569-07 — ใช้โค้ดเดิม ไม่สร้างซ้ำ) |
| LKB | คลินิกสาขาลาดกระบัง (โค้ดนี้มีอยู่แล้วในฐานข้อมูลจริงตั้งแต่ 2569-07 — ใช้โค้ดเดิม ไม่สร้างซ้ำ) |
| TIWANON9 | คลินิกสาขาเดอะไนน์เซ็นเตอร์ติวานนท์ |
| KINGKAEW | คลินิกสาขากิ่งแก้ว |

**"อาคาร" ภายในสาขา HOSPITAL** (ใช้เฉพาะผังชั้น/IPAM/แร็ค ไม่ใช่ตัวเลือก "สาขา"):

| Code | Description |
|------|-------------|
| 111  | อาคาร 111 (2 ชั้น) |
| 115  | อาคาร 115 (5 ชั้น) |
| 123  | อาคาร 123 (2 ชั้น) |
| PERFECT | อาคาร Semed Perfect |

---

## Departments (แผนก)

| Code  | ชื่อแผนก |
|-------|----------|
| 10xx  | สารสนเทศ |
| 11xx  | ทรัพยากรบุคคลและธุรการ |
| 12xx  | ศึกษาอบรมและกิจกรรมองค์กร |
| 13xx  | แผนงาน |
| 14xx  | ตรวจสอบและประกันคุณภาพ |
| 15xx  | ISO |
| 21xx  | บัญชี |
| 22xx  | จัดซื้อ |
| 30xx  | วิสัญญีแพทย์ |
| 31xx  | เภสัชกรรม |
| 32xx  | แพทย์ |
| 33xx  | พยาบาล |
| 40xx  | การตลาด |
| 50xx  | เทคโนโลยีสารสนเทศ |
| 60xx  | กายภาพบำบัดและกีฬาเวชศาสตร์ |
| 70xx  | ส่งเสริมสุขภาพ |
| 80xx  | หน่วยแพทย์เฉพาะทาง |
| 81xx  | ฝ่ายการพยาบาล |
| 90xx  | งานอำนวยการและซ่อมบำรุง |
| 91xx  | คลังสินค้า |
| 92xx  | นักวิชาการสาธารณสุข |

---

## Asset Categories (ประเภทอุปกรณ์)

| Code | Sheet Name           | ประเภท              | จำนวนข้อมูล |
|------|----------------------|---------------------|------------|
| 01   | 01-COMPUTER          | เครื่องคอมพิวเตอร์   | ~219       |
| 02   | 02-MONITOR           | จอมอนิเตอร์          | ~91        |
| 03   | 03-KEYBOARD, MOUSE   | คีย์บอร์ด/เมาส์      | ~69        |
| 04   | 04-ACCESSIORIES      | อุปกรณ์เสริม         | ~246       |
| 05   | 05-UPS               | เครื่องสำรองไฟ       | ~62        |
| 06   | 06-PHONE             | โทรศัพท์ตั้งโต๊ะ     | ~28        |
| 07   | 07-TABLET            | แท็บเล็ต             | ~33        |
| 08   | 08-TV                | โทรทัศน์             | ~21        |
| 09   | 09-MOBILE PHONE      | โทรศัพท์มือถือ       | ~38        |
| 10   | 10-ACCESS CONTROL    | ระบบควบคุมการเข้าออก | ~20        |
| 11   | 11-ACCESS POINT      | Access Point Wifi   | ~35        |
| 12   | 12-CCTV              | กล้องวงจรปิด         | ~12        |
| 13   | 13-NETWORK ITEM      | อุปกรณ์เครือข่าย    | ~20        |
| 14   | 14-PRINTER           | เครื่องพิมพ์         | ~68        |
| 15   | 15-SOFTWARE          | Software License    | ~13        |
| 16   | (ไม่มีในไฟล์ Excel เดิม) | อะไหล่ (เพิ่ม 2569-08-24 — ใช้จัดกลุ่มรายการคลังสิ้นเปลืองที่เป็นอะไหล่ เช่น หัวพิมพ์บาร์โค้ด ไม่ใช่หมวดของ Asset จริง) | 0 |

---

## Asset ID Format

```
SSCCNNNN
SS   = เดิมใช้เป็น prefix เดา site (11=115, 12=123, 13=111) — เลิกใช้แล้ว! ตอนนี้แค่เลขนำหน้าตามธรรมเนียมเดิม
       ไม่ผูกกับสาขาจริงอัตโนมัติอีกต่อไป (Asset.siteId เลือกตรงๆ จาก dropdown "สาขา" ตอนเพิ่มอุปกรณ์)
CC   = Category code (00=Computer, 02=Monitor, ...)
NNNN = ลำดับภายใน category
```

ตัวอย่าง: `11001005` → Computer ลำดับที่ 5 (เลข "11" นำหน้าเป็นแค่ชื่อรหัสตามธรรมเนียมเดิม
ไม่ได้แปลว่าอยู่อาคาร 115 เสมอไป — ต้องดูช่อง "สาขา" ของอุปกรณ์จริงแทน)

---

## Device Types (ประเภทย่อยของ Computer)

`PC` | `Notebook` | `AIO` | `Mini PC` | `SERVER`

---

## License Types (Windows)

| Value    | ความหมาย |
|----------|----------|
| Y OEM    | ลิขสิทธิ์แท้ แบบ OEM (ติดมากับเครื่อง) |
| Y FPP    | ลิขสิทธิ์แท้ แบบ FPP (กล่อง) |
| Y HOME   | ลิขสิทธิ์แท้ Windows Home |
| HOME     | Windows Home (ไม่ระบุ genuine) |
| HOME (OEM) | Windows Home OEM |
| N        | ไม่มีลิขสิทธิ์ / ไม่มี Windows |
| Linux / Linux Ubuntu | ติดตั้ง Linux |
| 10 PRO   | Windows 10 Pro |

---

## Asset Status Values

| Status    | ความหมาย |
|-----------|----------|
| active    | ใช้งานอยู่ปกติ |
| spare     | สำรอง / รอจ่าย |
| repair    | ส่งซ่อม |
| retired   | ชำรุด / ยกเลิกใช้งาน |
| lost      | สูญหาย |

---

## Key Fields per Category

### Computer (01) — 41 columns
- `asset_id`, `department`, `location`, `device_name`, `user`
- `type` (PC/Notebook/AIO/Mini PC/Server)
- `brand`, `series`, `serial_no`
- `cpu`, `ram`, `vga`, `monitor`
- `os_license`, `os_product_key`, `ms_product_key`
- `edr_installed` (Y/N)
- `ups_id` (FK to UPS asset)
- `ups_battery_exp`
- `date_added`, `warranty_end`, `warranty_advice`
- `price`, `vendor`
- `status`
- `anydesk_id`, `anydesk_pass`
- `ubuntu_id`, `ubuntu_pass`
- `om_id`, `om_pass`
- `inspection_2567`, `inspection_2568`

### Monitor (02) — 13 columns
- `asset_id`, `department`, `location`, `user`
- `brand`, `series`, `serial_no`, `monitor_size`
- `date_added`, `warranty_end`, `warranty_advice`
- `price`, `status`

### Keyboard / Mouse (03) — 16 columns
- `asset_id`, `type` (Keyboard/Mouse), `department`, `location`, `user`
- `brand`, `series`, `serial_no`
- `date_received`, `warranty_end`, `warranty_advice`
- `issue_date`, `issued_to`, `department_issued`
- `status`, `remark`

### Accessories (04) — 18 columns
- `asset_id`, `type` (EXT.HDD, Hub, Adapter, ...)
- `department`, `location`, `brand`, `series`, `serial_no`
- `date_added`, `warranty_end`, `warranty_advice`
- `price`, `remark`, `label`
- `issue_date`, `issued_to`, `department_issued`, `status`

### UPS (05) — 18 columns
- `asset_id`, `type`, `department`, `user`, `location`
- `brand`, `series`, `serial_no`
- `battery_serial_no`, `battery_replacement_count`
- `last_battery_change_date`, `date_added`
- `warranty_end`, `warranty_advice`
- `remark`, `status`
- `last_battery_replaced`, `next_battery_change_date`

### Phone / Desk Phone (06) — 8 columns
- `asset_id`, `phone_number`, `department`, `user`
- `brand`, `series`, `serial_no`, `warranty_end`

### Tablet (07) — 16 columns
- `asset_id`, `number`, `phone_number`
- `department`, `user`, `brand`, `series`, `imei`
- `warranty_end`, `sim_expiry`, `register`
- `software_version`, `mdm_enrolled`
- `remark`, `status`

### TV (08) — 8 columns
- `asset_id`, `department`, `location_description`
- `brand`, `size_inch`, `series`, `serial_no`, `warranty_end`

### Mobile Phone (09) — 19 columns
- `asset_id`, `phone_number`, `company_owned`
- `sim_package_price`, `sim_package_detail`
- `user`, `owner_type` (ส่วนตัว/บริษัท)
- `brand`, `model`, `serial_no`, `imei`
- `warranty_end`, `warranty_advice`
- `issue_date`, `return_date`
- `remark`, `issued_by`, `department`, `issue_date2`

### Access Control (10) — 14 columns
- `asset_id`, `label`, `site`, `serial_no`
- `brand`, `series`, `type`
- `ip_address`, `port`, `device_number`
- `date_added`, `warranty_end`, `comment`, `status`

### Access Point (11) — 10 columns
- `asset_id`, `site`, `serial_no`
- `brand`, `series`, `device_name`
- `type` (INDOOR/OUTDOOR), `ip_address`
- `warranty_end`, `date_added`

### CCTV (12) — 8 columns
- `asset_id`, `type` (IP Camera/NVR)
- `department`, `location`
- `brand`, `series`, `serial_no`, `warranty_end`

### Network Item (13) — 12 columns
- `asset_id`, `type` (Firewall/Switch POE/Router 4G/...)
- `department`, `location`, `brand`, `series`, `serial_no`
- `warranty_end`, `date_added`, `warranty_advice`
- `sim_number`, `sim_renewal_date`

### Printer (14) — 12 columns
- `asset_id`, `type` (Office Laser/Label/Paper Shredder/...)
- `department`, `location`
- `brand`, `series`, `serial_no`
- `toner_cartridges`, `date_added`
- `warranty_end`, `warranty_advice`, `status`

### Software (15) — 4 columns
- `asset_id`, `type`, `license_key`, `department`

---

## Sensitive Fields (ต้องเข้ารหัสในฐานข้อมูล)

- `os_product_key` — Windows License Key
- `ms_product_key` — Microsoft Product Key
- `anydesk_pass` — AnyDesk Password
- `ubuntu_pass` — Ubuntu Password
- `om_id` / `om_pass` — OM credentials

---

## Business Rules

1. `asset_id` ต้อง unique ทั่วทั้งระบบ
2. อุปกรณ์ status = `active` ต้อง **ตามหาตัวได้** — คือมี `assigned_to` **หรือ** `location`/`department_id` อย่างน้อยหนึ่งอย่าง
   > เดิมเขียนว่า "ต้องมี `assigned_to` เสมอ" ซึ่งกว้างเกินจริง — Access Point, กล้องวงจรปิด, ทีวี,
   > อุปกรณ์เครือข่าย, Access Control, Software License ไม่มีทางมีเจ้าของเป็นคน มันอยู่บนผนัง/ในแร็ค
   > กฎเดิมทำให้ 343 จาก 931 เครื่องติดธง ซึ่งส่วนใหญ่ไม่ใช่ความผิดพลาด
   > **หมายเหตุตอนเขียน query:** สถานที่ของบางหมวดอยู่ในตารางย่อย ไม่ใช่ `Asset.location`
   > (เช่น ทีวีใช้ `AssetTvDetail.locationDesc`)
3. ต้องเก็บ Movement History ทุก transaction (assign/return/repair/retire)
4. แจ้งเตือน `warranty_end` ล่วงหน้า 30/60/90 วัน
   > เกณฑ์เต็มที่ระบบใช้จริง: `90/60/30/14/7/3/1/0` วัน — ดู `ESCALATION_DAYS` ใน
   > `src/lib/utils/alert-throttle.ts` (แหล่งเดียว ห้ามเขียนเลขซ้ำที่อื่น)
5. UPS Battery แจ้งเตือน `next_battery_change_date` ล่วงหน้า 30 วัน
6. SIM ของ Tablet/Mobile แจ้งเตือน `sim_expiry` ล่วงหน้า 30 วัน
7. Sensitive fields ต้องเข้ารหัสก่อนจัดเก็บ (AES-256 หรือ equivalent)
8. บันทึก Annual Inspection ทุกปี (ปีงบประมาณ)

---

## โมดูลโครงการงบประมาณ (Budget Projects)

> อัปเดตล่าสุด 2569-08-22 — เขียนไว้ให้ session ใหม่ (เครื่องไหนก็ได้) อ่านแล้วรู้ทันทีว่าโมดูลนี้มีอะไร
> อยู่ตรงไหนแล้ว ไม่ต้องไล่ diff เอง (memory ของ Claude เก็บไว้เฉพาะเครื่องนี้ ข้าม session ข้ามเครื่องไม่ได้
> — ไฟล์นี้ถึงเป็นแหล่งความจริงที่ทุก session ทุกเครื่องอ่านตรงกัน)

**Route ทั้งหมด** อยู่ใต้ `/budget` (subnav เดียวกันทุกหน้า: `src/components/budget/budget-subnav.tsx`):

| Route | คืออะไร |
|---|---|
| `/budget` | Dashboard — KPI รวม, โดนัทสถานะโครงการ, กราฟ Plan vs Actual, ไทม์ไลน์ย่อรายเดือน (8 โครงการแรก) |
| `/budget/planning` | แผนงบประมาณรายปีตามหมวด × 12 เดือน (ไม่ผูกกับโครงการ) |
| `/budget/expenses` | บันทึกเบิกจ่าย (PO/Invoice) — ผูกกับโครงการได้ผ่าน `projectId` |
| `/budget/compare` | เทียบแผนกับจริงรายหมวด |
| `/budget/projects` | รายการโครงการ — สรุปสถานะ, กดทั้งแถวเปิดโครงการได้ |
| `/budget/projects/[id]` | KPI Board ของโครงการ — ตาราง Activities Monitoring รายสัปดาห์ (Plan/Actual), sign-off workflow, export PDF+CSV |
| `/budget/projects/gantt` | Gantt รวมทุกโครงการ+กิจกรรม รายสัปดาห์ (อ่านอย่างเดียว) |
| `/budget/projects/change-requests` | คิวอนุมัติคำขอแก้ไขโครงการที่ล็อกแล้ว |
| `/budget/projects/import` | นำเข้ากิจกรรมจาก Excel |
| `/budget/reports` | รายงาน PDF |
| `/logs?entity=budget_project` | ลิงก์ Audit Log กรองเฉพาะโมดูลนี้ (แอดมินเท่านั้น) — ต่อจาก `BudgetSubnav` |

**Schema**: `BudgetProject` → `activities[]` (`BudgetProjectActivity` → `weeks[]` ผลจริงรายสัปดาห์)
+ `issues[]` (Problem & Countermeasure) + `changeRequests[]` + `expenses[]` (`prisma/schema.prisma` บรรทัด ~2589 เป็นต้นไป)

**สูตร %Result/%Plan/%Delay ทั้งหมดมาจากจุดเดียว**: `src/lib/budget-project-progress.ts`
(`projectProgress()`/`portfolioProgress()`/`activityProgress()`) — ทุกหน้า (dashboard/list/detail/Gantt/PDF/CSV)
เรียกฟังก์ชันเดียวกันหมด ห้ามคำนวณซ้ำเอง มีคอมเมนต์กำกับไว้ในทุกไฟล์ที่เรียกใช้

**สถานะล่าสุด (2569-08-22)**: ทำ UI/UX audit เต็มรูปแบบ (technical audit 5 มิติ + UX critique แบบ
Nielsen heuristics, dual-agent) ของทั้งโมดูลนี้บวกหน้าที่เกี่ยวข้อง (`/budget/expenses`,
`/repairs/report`, `/assets/*` — การ์ด+หมวดหมู่ที่ใช้ร่วมกันทั้งแอป) เจอ 10 จุด (P1×3/P2×4/P3×3)
**แก้ครบทุกจุดแล้วในเซสชันเดียวกัน** — รายละเอียดเต็มอยู่ที่
`.impeccable/critique/2026-08-22T02-23-36Z__budget-module-related-pages-2569-08-22-batch.md`
(มีป้าย "✅ FIXED" กำกับทุกข้อ) สรุปสั้น ๆ ที่เปลี่ยนไปจากก่อนหน้านี้:

- ขอบ `<Card>`/`.surface` และ `.kanban-card` **ทั้งแอป** เปลี่ยนจาก `--border` 0.5px เป็น
  `--border-strong` 1px ทึบแสงเต็ม (ผ่าน WCAG 1.4.11 จริง — รอบแรกลองใส่ alpha 0.55 แล้ววัดไม่ผ่าน)
- หน้ารายการโครงการ/เบิกจ่าย กดได้ทั้งแถว (ไม่ใช่แค่ชื่อ) รองรับคีย์บอร์ด (Enter+Space) แล้ว
- ตารางรายสัปดาห์ของโครงการมีแถวสรุป "แผน/ผลจริง (% Result)" ท้ายตาราง + โหมดเต็มจอแก้บั๊กปุ่ม
  "ออกจากเต็มจอ" เลื่อนหายกับตา (ปุ่มลอยมุมจอตอนนี้) + หัวตาราง sticky ตอนเต็มจอ
- หน้าโครงการมีปุ่ม export ทั้ง PDF (เดิม) และ CSV (ใหม่)
- Sign-off (Prepared/Reviewed) มี avatar วงกลมอักษรย่อแล้ว
- รหัสโครงการที่โชว์ในรายการ (`PRJ-{ปีงบ}-{id}`) เป็นเลขคำนวณสด ไม่ใช่ฟิลด์จริงในฐานข้อมูล และ
  **ไม่ใช่ลำดับที่สร้างในปีงบนั้น** (มาจาก id จริงในระบบ) — มี tooltip กำกับไว้แล้ว
- ไม่มีจุดที่รู้ว่ายังค้างอยู่ ณ ตอนนี้ — ถ้าจะต่อยอด ดูหัวข้อ "Minor Observations"/"Questions to
  Consider" ท้ายรายงาน critique ด้านบน (เป็นข้อเสนอ ไม่ใช่บั๊ก)

---

## โมดูลขอ/แก้ไข/ยกเลิกสิทธิ์ระบบ (Access Requests — FM-IT-01/09/10)

> อัปเดตล่าสุด 2569-08-25 — ระบบพิมพ์เอกสารทับ PDF ต้นฉบับจริง (แนว Crystal Reports) แทนการวาด
> ฟอร์มใหม่ด้วย react-pdf ตอนนี้ **วางตำแหน่งช่องครบทั้ง 3 ฟอร์มแล้วและตรวจผลจริงแล้ว** (ก่อนหน้านี้
> อัปโหลดแค่ไฟล์ PDF แม่แบบไว้ แต่ยังไม่มีช่องวางเลย พิมพ์อะไรก็ underlying fallback ไปใช้ react-pdf
> แบบเดิมเงียบๆ — เป็นบั๊กที่เจอและแก้ไปพร้อมกันในรอบนี้ ดู `print/[id]/page.tsx`)

**กลไก**: `AccessFormTemplate` (ไฟล์ PDF ต้นฉบับ + ขนาดหน้า) → `AccessFormFieldPlacement`
(ตำแหน่ง x/y/width/height/fontSize/align ต่อ `fieldKey`, พิกัดมุมบนซ้าย หน่วย pt) → ตั้งค่า/แก้ตำแหน่งได้
ที่ `/settings/access-approval` (ตัวแก้ไขลากวาง `access-form-layout-editor.tsx`) → เวลาพิมพ์จริง
`renderAccessFormOverlay()` (`src/lib/access-form-render.ts`) โหลดไฟล์ PDF จริงจาก Storage มาวาดค่าทับ
ตรงพิกัดที่ตั้งไว้ — รายชื่อ field ต่อฟอร์ม + สูตรคำนวณค่าจริงอยู่ที่ **`src/lib/access-form-fields.ts`
ไฟล์เดียว** (`ACCESS_FORM_FIELDS` คู่กับ `resolveAccessFormFieldValue()` ต้องแก้คู่กันเสมอ)

**พิกัดที่วางไว้ตอนนี้มาจากไหน**: แกะจากไฟล์ PDF ต้นฉบับจริงด้วย `pdfjs-dist` text-extraction (อ่าน
ตำแหน่ง x/y ของ label/เส้นประบนกระดาษ) ไม่ใช่กะด้วยตา แล้วเขียนลง `AccessFormFieldPlacement` ตรงๆ
ผ่านสคริปต์ครั้งเดียว (ไม่ใช่ migration — เป็น data ไม่ใช่ schema) จากนั้นเรนเดอร์ทดสอบจริงเทียบกับ
กระดาษต้นฉบับก่อนยืนยัน (คำขอจริง id=2 + ข้อมูลจำลองอีก 2 แบบ ครบทั้ง 3 ฟอร์ม)

**บั๊ก 2 อย่างที่เจอระหว่างวางพิกัด (แก้แล้วใน `access-form-fields.ts`)**:
1. `stepNName`/`acknowledgedName` เดิมพิมพ์ `( ชื่อ )` ห่อวงเล็บเอง ทั้งที่กระดาษพิมพ์วงเล็บไว้แล้วรอบ
   ช่องเซ็นชื่อทุกบล็อก → ซ้อนวงเล็บกลายเป็น `(( ชื่อ ))` ตอนพิมพ์จริง — แก้ให้คืนชื่อเปล่าๆ
2. เครื่องหมาย checkbox ที่ใช้ "☑" — **ฟอนต์ Sarabun-Regular.ttf ที่ฝังลง PDF ไม่มีกลีฟตัวนี้เลย**
   (เช็คด้วย `fontkit.glyphForCodePoint` แล้วคืน `.notdef` ทุกตัวแปรที่ลอง: ☑ ☒ ✓ ✗) วาดไปจะได้กล่อง
   เถื่อน (tofu) แทนเครื่องหมาย — เปลี่ยนเป็นตัวอักษร **"X"** ทั้งหมดแล้ว (`mdApprovedMark`,
   `mdRejectedMark`, `outcomeApprovedMark`, `outcomeRejectedMark`, และ prefix ของ `systemsBlock`
   แต่ละบรรทัด) **ถ้าจะเพิ่ม field ใหม่ที่ต้องมีเครื่องหมายกาเครื่องหมายถูก ห้ามใช้ตัวอักษร Unicode
   checkbox/checkmark เด็ดขาด ใช้ "X" เสมอ**

**ช่องที่เพิ่มใหม่**: `requesterSignatureName` (FM-IT-01/09) — บล็อกลายเซ็น "ผู้ขออนุมัติ" (คนยื่นคำขอ
เซ็นชื่อตัวเอง คนละจุดจาก 4 ขั้นอนุมัติ) ไม่เคยมีช่องมาก่อน เพิ่มให้ครบ

**ข้อจำกัดที่ตั้งใจปล่อยไว้ (ไม่ใช่บั๊กที่ลืม)**:
- **FM-IT-10**: ไฟล์ PDF ที่อัปโหลดจริงมีเนื้อหาซ้ำ 2 ชุดในหน้าเดียว (คาดว่าไว้ตัดแยกแจกคนละแผนก)
  แต่ระบบ 1 field วางได้ 1 ตำแหน่งเท่านั้น (unique `[templateId, fieldKey]`) — วางไว้ที่ **สำเนาชุด
  บน (ชุดแรก) เท่านั้น** สำเนาล่างจะว่างเปล่าเสมอเวลาพิมพ์จริง
- `stepNDate` (FM-IT-01/09), `outcomeDate`, `acknowledgedDate` — **ไม่ได้วางเลย** เพราะกระดาษจริง
  ไม่มีเส้นว่างสำหรับวันที่ตรงจุดเหล่านี้ (มีแต่เส้นเซ็นชื่อ) ข้อมูลยังดูครบในหน้าเว็บ แค่ไม่โผล่บนกระดาษ
  พิมพ์ — FM-IT-10 มีเส้นวันที่แยกให้จริงทุกบล็อก จึงวาง `stepNDate` ได้ครบทั้ง 3 ขั้น
- `systemsBlock` เป็นก้อนข้อความรวม ("X ชื่อระบบ" ทีละบรรทัด) **ไม่ได้แยกวางทับ checkbox ที่พิมพ์ไว้
  บนกระดาษทีละช่อง** เพราะกระดาษพิมพ์ checkbox ไว้แค่ 2-3 อัน (Cloud/NAS/อื่นๆ) แต่ระบบตอนนี้มีระบบ
  ให้เลือกได้ 7 อัน (เพิ่ม M365/ZKTeco/HIS/CRM ทีหลัง) — วางเป็นก้อนข้อความในพื้นที่ว่างข้างๆ แทน

**ถ้าจะขยับพิกัดทีหลัง**: ทำที่หน้า `/settings/access-approval` ได้เลย (ลากในตัวแก้ไข ไม่ต้องแก้โค้ด)
ตำแหน่งปัจจุบันมาจากการคำนวณ อาจมีจุดที่คลาดเคลื่อนไปบ้าง 2-5pt

---

## Tech Stack

| Layer | Tool | หมายเหตุ |
|-------|------|----------|
| **Framework** | Next.js 16 (App Router) + React 19.2 | Frontend + Backend อยู่ในโปรเจกต์เดียว, ใช้ Turbopack เป็นดีฟอลต์ |
| **Language** | TypeScript | |
| **UI Components** | shadcn/ui | Component สำเร็จรูป ตาราง/ฟอร์ม/ปุ่ม |
| **CSS** | Tailwind CSS | ติดมากับ shadcn/ui |
| **Database** | Supabase PostgreSQL | ใช้ project ที่มีอยู่แล้ว (free tier 2 projects) |
| **ORM** | Prisma | schema-first, migrations, type-safe |
| **Auth** | Supabase Auth | Login ในตัว ไม่ต้องติดตั้งเพิ่ม |
| **File Storage** | Supabase Storage | เก็บรูปอุปกรณ์, ไฟล์ใบเสร็จ/ประกัน |
| **AI Assistant** | Google Gemini (เรียก REST ตรง ไม่ใช้ SDK) | ผู้ช่วยถาม-ตอบในระบบ คู่กับ `GEMINI_API_KEY` ด้านล่าง |
| **Deploy** | Vercel | Push to GitHub → Deploy อัตโนมัติ |

### Environment Variables ที่ต้องใช้
```env
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
DATABASE_URL=          # Supabase PostgreSQL connection string (สำหรับ Prisma)
DIRECT_URL=            # Supabase Direct URL (สำหรับ Prisma migrations)
ENCRYPTION_KEY=        # AES-256 key สำหรับ sensitive fields
CRON_SECRET=           # Bearer token สำหรับ Vercel Cron (/api/cron/*) — ต้องตั้ง ไม่งั้น cron ถูกปฏิเสธ
DISCORD_WEBHOOK_URL=   # Discord webhook สำหรับแจ้งเตือนรายวัน (/api/cron/notify)
NEXT_PUBLIC_SITE_URL=  # URL เว็บ (เช่น https://xxx.vercel.app) — ทำลิงก์ใน Discord/reset ให้กดได้
GEMINI_API_KEY=        # (ออปชัน) สำหรับ AI assistant
NEXT_PUBLIC_INSPECTION_URL= # (ออปชัน) URL เว็บ "ตรวจระบบ IT ประจำวัน" สำหรับ landing portal (`/`) — default = https://semed-it-daily-check.vercel.app/
AZURE_TENANT_ID=       # (ออปชัน) App Registration สำหรับเชื่อม Microsoft 365 — ไม่ตั้ง = ปิดฟีเจอร์ M365 ทั้งหมด
AZURE_CLIENT_ID=       # (ออปชัน) คู่กับด้านบน
AZURE_CLIENT_SECRET=   # (ออปชัน) คู่กับด้านบน — ต้อง grant admin consent ให้ User.ReadWrite.All + Organization.Read.All
VAPID_PUBLIC_KEY=      # (ออปชัน) Web Push — สร้างด้วย `node -e "console.log(require('web-push').generateVAPIDKeys())"`
VAPID_PRIVATE_KEY=     # (ออปชัน) คู่กับด้านบน — ไม่ตั้งครบ 3 ตัว = ฟีเจอร์แจ้งเตือนนอกเว็บปิดเงียบ
VAPID_SUBJECT=         # (ออปชัน) mailto: หรือ https:// ของเจ้าของระบบ
```

### Database Workflow (Prisma Migrate)
ระบบใช้ **`prisma migrate`** แล้ว (เลิกใช้ `db push`) — มี migration history ใน `prisma/migrations/`
- **dev local:** แก้ `schema.prisma` → `npm run db:migrate` (`prisma migrate dev --name xxx`) สร้าง migration + apply
- **prod/Vercel:** `build` รัน `prisma migrate deploy` อัตโนมัติ (apply เท่านั้น ไม่ reset)
- **⚠️ ห้าม** รัน `prisma migrate dev` / `migrate reset` ใส่ DB prod (จะ reset ข้อมูล) — prod ใช้ `migrate deploy` เท่านั้น
- baseline แรก = `0000_init` (mark applied แล้ว)

---

## Files

| File | Description |
|------|-------------|
| `CLAUDE.md` | คู่มือโปรเจกต์สำหรับ AI |
| `DATABASE_SCHEMA.sql` | SQL Schema ทั้งหมด |
| `DATABASE_SCHEMA.md` | ER Diagram และ documentation |
| `FM-IT-18 ทะเบียนอุปกรณ์สารสนเทศ 2568-2569.xlsx` | ข้อมูลต้นฉบับ |

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

---

## Agent skills

### Issue tracker

Issues live in GitHub Issues for `Ratchanon-ransomware/Inventory-SEMed-IT`, using the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`) used verbatim. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: root `CONTEXT.md` + `docs/adr/`. See `docs/agents/domain.md`.

---

## เอกสารที่เป็นแหล่งความจริง (อ่านเมื่อเกี่ยวข้อง — ไม่ได้โหลดอัตโนมัติ)

| เรื่อง | ไฟล์ |
|---|---|
| หน้าตา/UI ทั้งหมด · **ธีม nx อยู่ที่ §15** (ชิ้นส่วน, กติกา, ตัวย่อ class ที่ใช้แล้ว) | `DESIGN.md` |
| นิยามคำศัพท์และกฎของโดเมน (Service desk, KPI, เหตุขัดข้อง, งบ, ซ่อม ฯลฯ) | `CONTEXT.md` |
| เหตุผลของการตัดสินใจเชิงโครงสร้าง | `docs/adr/` (0001–0026) |
| ผลตรวจ UX รายหน้า + สถานะ | `docs/ux-review-backlog.md` |
| แบบที่ผู้ใช้อนุมัติ (mockup) | `docs/mockups/` |
| **handoff เก่าทั้งหมด (ก.ค.–4 ต.ค. 2569)** — ค้นด้วย `grep` เมื่อต้องการที่มาของงานเก่า ห้ามอ่านทั้งไฟล์ (~950 KB) | `docs/handoff-archive.md` |

คอมเมนต์ในโค้ด/migration ที่เขียนว่า "ดู CLAUDE.md handoff …" หรืออ้างหัวข้อที่ไม่มีในไฟล์นี้ (เช่น "แยกหน้า HIS/CRM", "กลไกหยุดนาฬิกา", "โมดูล KPI ส่วนที่ 3") — เนื้อหานั้นอยู่ใน `docs/handoff-archive.md` ค้นด้วยคำในคอมเมนต์ · ห้ามแก้ไฟล์ migration เก่าเพื่อเปลี่ยนคอมเมนต์ (checksum)

---

## กติกาถาวรและกับดัก (สรุปจาก handoff ทุกรอบ — ต้องทำตามเสมอ)

### การทำงานในรีโปนี้
- ตอบผู้ใช้เป็นภาษาไทย สุภาพ สั้น · งาน UI: **ทำ mockup ให้ดูก่อนลงโค้ดเสมอ** แล้วรอผู้ใช้เลือก
- มี session อื่นใช้ working tree เดียวกันได้ตลอด → `git add <ไฟล์>` ระบุชื่อเสมอ **ห้าม `git add -A`/`.`** · เช็ก `ListAgents` ก่อนปิด process, stash หรือสลับ branch
- **push ขึ้น `main` = deploy production ทันที** · build ล้มให้ดู `gh api repos/Ratchanon-ransomware/Inventory-SEMed-IT/commits/<sha>/status` (เคยล้มเพราะดึงฟอนต์ Google ไม่ได้ — push คอมมิตว่างให้ build ใหม่) · CI "Lint" แดงเป็น baseline เดิม ไม่บล็อก deploy
- รัน `npx tsc --noEmit` (ถ้า OOM ใช้ `NODE_OPTIONS=--max-old-space-size=6144`) และ `npm test` ให้ผ่านก่อน commit ทุกครั้ง
- **ฐานข้อมูลมีชุดเดียวคือ production**: เขียน `migration.sql` เองแล้ว `prisma migrate deploy` · ตารางใหม่ต้องเข้า `src/lib/backup.ts` + `prisma/restore-snapshot.ts` (+ `prisma/snapshot.ts`, ถังขยะถ้า soft delete) ในคอมมิตเดียวกัน
- **อย่าเปิด `next dev` ตัวที่สอง** ชี้ DB เดียวกัน (Supabase session pool 15 ช่อง เต็มแล้ว production พังเป็นพัก ๆ) · `prisma generate` ชน `EPERM` ถ้า dev server เปิดอยู่
- สคริปต์ชั่วคราว: วางใน `scripts/` รันด้วย `npx tsx --env-file=.env.local` แล้วลบทิ้ง · ไฟล์ที่ `import "server-only"` รันนอก Next ไม่ได้ · โค้ด Python/JS หลายบรรทัดให้เขียนลงไฟล์แล้วรัน (heredoc พังกับภาษาไทย/เครื่องหมายคำพูด)
- ข้อมูลทดสอบบน production: ใส่ป้าย `[TEST-CLAUDE-ลบได้]` แล้วลบให้ครบพร้อม audit log · ห้ามตั้งโครงการทดสอบเป็น `done`+`approved` (จะถูกนับเข้า KPI Y1)
- ทดสอบบนเบราว์เซอร์: ล็อกอินด้วย Playwright (`#lgc-email`, คลิกปุ่มส่ง ไม่ใช่ Enter) เก็บ state ไว้นอก git · session หมดทุก ~2 ชม. · บน production ใช้ `wait_for_function` แบบ string ไม่ได้ (CSP) · แอปเลื่อนใน container ข้างใน ต้องขยาย viewport เท่า `scrollHeight` ก่อนถ่ายเต็มหน้า · ตรวจ 6 ขนาดจอ 1920/1440/1280/1024/768/360 (มือถือของผู้ใช้ = 360×686)
- `/settings/employees` เปิดแท็บ **ผู้ใช้งาน** — ปุ่ม "ปิดใช้งาน" มีผลทันที ทดสอบพนักงานใช้ `/settings?tab=emp`

### Next.js 16 / แคช / server
- `unstable_cache` เก็บผลด้วย JSON → ค่าที่ `return` ห้ามมี `Date`/`Set`/`Map`/`bigint` ที่โค้ดปลายทางเรียก method (cache hit ครั้งที่สองพังทั้งหน้า โดย tsc/test ไม่ฟ้อง) · ข้อมูลผูกผู้ใช้ (`getOperator()`, cookies) ต้องอยู่นอกฟังก์ชันแคช
- `revalidatePath` ไม่ล้าง Data Cache → ต้องล้าง tag คู่กัน (`src/lib/page-cache-tags.ts`) · **`updateTag()` ใช้ได้เฉพาะ Server Action** · ใน Route Handler ใช้ `revalidateTag(tag, { expire: 0 })` (เคยทำฟอร์มแจ้งซ่อมสาธารณะพัง 500 อยู่ 5 วัน)
- งานยิงออกนอกจาก Route Handler (Discord, web push) ต้องห่อ `after()` ไม่งั้น Vercel ตัดทิ้งหลังส่ง response
- ไฟล์ `"use server"`: **ทุก export เป็น endpoint ที่เบราว์เซอร์เรียกได้** ต้องมี `requireCap`/`requireAdmin` · ฟังก์ชันช่วย/ค่าคงที่/ฟังก์ชันที่ครอบ `unstable_cache` ให้อยู่ไฟล์ธรรมดา
- ห้าม export ข้อมูล/ฟังก์ชันจากไฟล์ `"use client"` ไปเรียกฝั่ง server (พังตอนรันจริง tsc ผ่าน)
- Vercel เป็น UTC — จัดรูปวันที่/เวลาต้องใส่ `timeZone: TH_TIME_ZONE` · "วันนี้" คิดฝั่ง server ตามเวลาไทยแล้วส่งลง client
- **"วันนี้" ที่เขียนลงหรือเทียบกับคอลัมน์ `@db.Date` ใช้ `thTodayDate()` · นับวันคงเหลือ/เลยกำหนดใช้ `daysUntil()` · ข้อความ yyyy-mm-dd ใช้ `todayISOInThailand()` (ทั้งหมดอยู่ใน `src/lib/utils.ts`)** — ห้าม `new Date()` ลงคอลัมน์วันที่ ห้าม `setHours(0, 0, 0, 0)` และห้าม `toISOString().slice(0, 10)` เพื่อหาวันนี้ (ช่วง 00:00–06:59 น. ได้วันที่ของเมื่อวาน) · `src/instrumentation.ts` ตั้ง `process.env.TZ` เป็นเวลาไทยไว้เป็นตาข่ายชั้นที่สอง ไม่ใช่ข้ออ้างให้เลิกใช้ตัวช่วย · เทสต์ที่เกี่ยวกับวันที่ต้องผ่านทั้ง `npm test` และ `TZ=UTC npm test`
- ในไฟล์ client อย่าตั้งชื่อตัวแปรชน DOM global (`closed`, `name`, `status`, `top`, `length` …) — TypeScript ไม่เตือน
- ธีม nx: reset ของปุ่ม (`.nasx :where(button)`) มี specificity เท่าคลาส Tailwind 1 ตัวและโหลดทีหลัง → ปุ่มที่เขียนด้วย Tailwind ใต้ `.nasx` เสียพื้น ขอบ และสีเงียบ ๆ (tsc/test ไม่ฟ้อง) · เนื้อหาเดิมที่ย้ายเข้า `.nasx` โดยไม่เขียนใหม่ต้องยกเว้นแบบ `.nxsf-wrap` ใน `nx-theme.css`
- `<Badge>` เป็น `<div>` ห้ามวางใน `<p>` (hydration error) · ตัวเลือกของ `<Select>` ห้ามมี `value=""` ซ้ำกัน · เต็มจอด้วย `fixed inset-0` ต้องห่อ `<FullscreenPortal>` · กราฟในแท็บที่ซ่อนอยู่ต้องห่อ `<VisibleOnce>` · หน้าที่พิมพ์ได้ กราฟเป็น `.screen-only` + ตาราง `.print-only`
- ธุรกรรมที่เขียนหลายสิบแถว ใส่ `{ timeout: 60_000, maxWait: 15_000 }` · แถวที่ soft-delete ยังจองค่า `@unique` อยู่

### สิทธิ์ (ADR 0021)
- action: `requireCap("<โมดูล>:view|create|update|delete")` · งานผู้ดูแล: `requireAdmin()` · ทุก mutation มี `logAudit`
- หน้าใหม่: prefix ต้องอยู่ใน `src/lib/nav-view-caps.ts` + มี `layout.tsx` ครอบ `<RequireView>` + มีทางเข้าในเมนู (เทสต์ `nav-coverage`, `nav-view-caps` บังคับ) · หน้าสาธารณะต้องอยู่ใน allowlist ของ `src/proxy.ts`
- สิทธิ์ใหม่ต้องมี migration เติมให้บทบาทเดิม

### หมวดแจ้งเตือน — เพิ่ม 1 หมวดต้องแก้ครบทุกจุด (commit แยก)
`alerts/registry.ts` + `registry.test.ts` (ตัวเลขจำนวนหมวด ตอนนี้ 38) · `alerts.ts` (ชนิด `Alerts` + query — ให้เขียนเป็น **query แยกหลัง `Promise.all`** แบบ `waitingPartsRows`; ถ้าจะใส่ใน `Promise.all` ต้องต่อท้ายเป็นตัวสุดท้ายเท่านั้น เพราะ destructuring เป็น positional) · `components/alerts/nx-alerts.tsx` (type `AlertsData`) · `alerts/page.tsx` · `today-board.tsx` + `today/page.tsx` · `actions/alerts.ts` (`getAlertPulse`) · `dashboard/page.tsx` — ห้ามเพิ่ม cron ตัวที่ 3 (Vercel จำกัด 2)

### เวลา, SLA, คำร้อง (นิยามเต็มใน `CONTEXT.md` → Service desk)
- เวลาทำการ: `src/lib/business-hours.ts` เป็นแหล่งเดียว · ค่าจริงอยู่ใน AppSetting ตั้งที่ `/settings/service-desk` (ตอนนี้ จ.–ส. 09:00–17:00 พัก 12:00–13:00 = 420 นาที/วัน; ค่า default ในโค้ดคือ 08:00–17:00 ไม่มีพัก ใช้เมื่อไม่มีค่าใน DB) · วันหยุดองค์กรกรอกที่หน้าเดียวกัน **ห้ามคำนวณเวลา SLA เองหรือ hardcode วันหยุด/จำนวนนาทีต่อวัน** (ใช้ `minutesPerDay(cfg)`)
- เส้นตาย: จำนวนนาทีจาก `mergeStreamSla()` (`src/lib/stream-sla.ts`) แล้วคิดวันครบกำหนดด้วย `resolveDueDate()`/`respondDueDate()` (`src/lib/request-priority.ts`) เท่านั้น หน่วย **นาทีทำการ** · ตอบรับและแก้เสร็จเริ่มนับพร้อมกันที่ `createdAt` (ยกเว้นเปลี่ยนความสำคัญแล้วเส้นตายใหม่เลยไปแล้ว → นับจาก `priorityChangedAt` — "Deadline re-basing" ใน `CONTEXT.md`) · หยุดนาฬิกา: IT ที่ `converted` (`handedOffAt ?? closedAt`), HIS/CRM ที่ `testing`, ช่วงรออะไหล่หักด้วย `work-pause.ts`
- ค่า SLA ที่ผู้ใช้กำหนด (สูง/กลาง/ต่ำ นาที) **ห้ามเปลี่ยน**: IT ตอบรับ 60/120/240 · แก้เสร็จ 120/240/480 | HIS, CRM ตอบรับ 60/120/180 · แก้เสร็จ 480/960/3360
- ช่องรับงาน: `IT_SUPPORT_STREAM_ID = 1` · `isProgrammerStream()` (`programmer-workflow.ts`) ห้าม hardcode "his"/"crm" · ขั้นตอนต่อกระดานอยู่ที่ `repairs/requests/workflow.tsx` · ปุ่ม "ขั้นถัดไป" อยู่ที่ `quick-actions.ts` · ใบที่ไม่รับ: `src/lib/request-declined.ts`
- เปิดใบซ่อมได้เฉพาะคำร้อง IT · `waiting_parts` เฉพาะ IT · `testing` เฉพาะ HIS/CRM · ย้ายช่องแล้วเลขที่ใบไม่เปลี่ยน · ใบที่เปิดใบซ่อมแล้วหรือยกระดับเป็นเหตุขัดข้องแล้ว ย้ายช่องไม่ได้
- ผู้รับผิดชอบ (`assignedToEmail`, `defaultAssigneeEmail`) อ้าง **`AppUser.email`** ไม่ใช่ `Employee.email` (สะกดต่างกันได้)
- `priority` คำนวณจาก ผลกระทบ × โอกาสลาม (ADR 0018) ไม่มีใครเลือกเอง
- ฟอร์มสาธารณะ: ไม่ถามเบอร์โทร (ผู้ใช้สั่ง 2569-09-28 — ฟอร์มแจ้งซ่อมปิดช่อง `reporterPhone` ไว้ใน `TicketField`, ฟอร์มอื่นตัดออกจากโค้ด; คอลัมน์ใน DB ยังอยู่) · จำกัดอัตราแยกต่อช่องรับงาน

### KPI (นิยามเต็มใน `CONTEXT.md` → KPI, ADR 0013/0015)
- สูตรทั้งหมดอยู่ที่ `src/lib/kpi/compute.ts` — รายงาน/แดชบอร์ดต้องเรียก `computeTicketSla`/`computeRequestAckSla`/`slaPercent` **ห้ามคิด % เองจาก `createdAt`/`closedAt`** · เพิ่มสูตรอัตโนมัติต้องแก้ `AUTO_SOURCES` (`definitions.ts`) คู่กับ `AUTO_CALCULATORS`
- ชุดที่ใช้ตั้งแต่ ก.ย. 2569 (เป้า): M2 ≥90% · M3 ≤30 นาที · M4 · Q1 100% (สำรองข้อมูล — รายงาน**รายเดือน** คีย์ยังชื่อ `q1_backup`) · P1 ≥90% · G1 ≥90% · G3 5 ชิ้น/เดือน · Y1 ≥1 โครงการ/ปี (`targetScope: "year"`) · M1 เลิกใช้แล้ว (`effectiveTo` ส.ค. 2569) · ชุดเก่า `legacy_*` ใช้ถึง ส.ค. 2569 — เป้าแก้ได้จากหน้าเว็บ ค่าจริงอยู่ในตาราง `KpiMetric`
- **M2** (IT แก้เสร็จใน SLA): ฐาน = คำร้องที่ *แจ้งเข้า* ในเดือนนั้น, เฉพาะ `it_support` · **P1** (HIS+CRM รวมกัน): วัดที่ `respondedAt` · กฎ 3 กอง: ทันเวลา = ผ่าน · เกิน/ยังไม่เสร็จและเลยเส้นตาย = ไม่ผ่าน · ยังไม่เสร็จและยังไม่เลย = ตัดออกทั้งเศษและส่วน
- **M3**: เวลาเริ่มดำเนินการเฉลี่ย ≤30 นาที นับทั้ง network, server และ cloud (เคยจะตัด server ออก แต่ผู้ใช้ยืนยัน 2569-10-06 ว่าไม่ตัด) ไม่ใช่ MTTR · **G1**: ส่งงานกราฟิกตรงวันที่ยืนยัน เส้นตายขยายตามเวลาที่หยุดนาฬิกา (เพดาน 10 วันทำการต่อครั้ง) · **G3**: นับงานส่งมอบ คืน 0 ได้ (ไม่ใช่ null) · **Y1**: โครงการ `status=done` **และ** `docStatus=approved` ที่ `completedAt` อยู่ในปี เฉพาะแผนกใน AppSetting `kpi_project_department_ids`
- ตัวหารเป็น 0 → `null` ไม่ใช่ 0% · สรุปทั้งปีคิดจากผลรวมค่าดิบ ไม่ใช่เฉลี่ยของ % · สถานะงวดห้ามยุบรวม (`pass`/`fail`/`empty`/`unavailable`/`future`/`not_effective`/`no_target`/`annual_target`)
- งวดที่ล็อกแล้ว: ตัวเลขมาจาก snapshot เสมอ รายการ drill-down คำนวณสด (ADR 0013) · KPI ที่มี `autoSourceKey` กรอกมือทับไม่ได้ · **ห้ามลบนิยาม KPI** เลิกใช้ให้ตั้ง `effectiveTo` · แหล่งที่ `scope:"stream"` ต้องมี `streamCodes`
- แก้อะไรที่กระทบเส้นตาย ให้ยืนยันว่า M2 ไม่ขยับด้วย `scripts/capture-m2-golden.ts`

### โมดูลอื่น
- งบ/โครงการ: สูตร %Plan/%Result ที่ `src/lib/budget-project-progress.ts` เท่านั้น · ห้ามขยับ `startDate`/`targetDate` อัตโนมัติ · ทุก query ใส่ `deletedAt: null` · อนุมัติแล้วล็อก
- งานกราฟิก: กำหนดส่งจริงและป้ายเลยกำหนดมาจาก `src/lib/design/view.ts` (`toDesignRow`/`dueInfo`) เท่านั้น ห้ามคิดวันครบกำหนดเองในหน้าจอ
- ใบซ่อม: `estimatedCost` (ตอนเปิดใบ) แยกจาก `cost` (ค่าจริง เขียนตอนปิดงาน) · ค่าอะไหล่จาก `sumPartsCost()` · ผลการซ่อม "ได้ของทดแทน" ต้องมี S/N (guard ฝั่ง server)
- ผูกร้านจากชื่อที่พิมพ์: `findOrCreateVendorId()` (`src/lib/vendor-resolve.ts`) ที่เดียว
- ผู้ติดต่อของร้าน: ตาราง `VendorContact` เท่านั้น ดึงด้วย `orderBy [{isPrimary:"desc"},{id:"asc"}]` ห้ามอ่าน `Vendor.contact/phone/email`
- seat ของซอฟต์แวร์นับสดด้วย `loadSeatConsumers()` · M365 มาจาก `Employee.m365Plan` (นำเข้าพนักงานจาก Excel ไม่ตั้งค่านี้)
- Agent: `agent-script-template.ts` ต้องเป็น ASCII ล้วน และ bump `AGENT_CURRENT_VERSION` ทุกครั้งที่แก้ · ดิสก์ USB ไม่เข้า BOM · `Asset.manufacturerBarcode` ไม่ใช้ค้นหาเครื่อง
- ฟอร์ม/ไดอะล็อก: `DESIGN.md` §7 (error ใต้ช่อง, ปุ่มเปิดเสมอ + guard ฝั่ง server) — เทสต์ของฟอร์มใน `ui-conventions.test.ts` ไม่มี allowlist (มีเฉพาะ `PALETTE_PENDING` ของสี Tailwind ตายตัว ซึ่งห้ามเพิ่ม)
- มือถือ: `.tap-target`/`.tap-links` ห้ามใช้คู่กับ `truncate`/`overflow-*` ในตัวเดียวกัน · `DataTable` เป็นการ์ดอัตโนมัติเมื่อ ≥4 คอลัมน์ · ห้ามลบ node ของ toast ด้วยสคริปต์ทดสอบ

---

## งานค้าง (ตรวจล่าสุด 2569-10-07 — เช็กกับโค้ดก่อนเชื่อ)

- **ธีม nx**: หมวด Service Desk เสร็จครบ · หมวดซ่อมบำรุงเสร็จ `/repairs`, `/repairs/[ticketNo]`, `/repairs/history`, `/repairs/report`, `/repairs/device-report`, `/repairs/component-report`, `/defects`, `/incidents` (+ `/incidents/[id]`), `/rca` (+ `/rca/[caseNo]`), `/maintenance` (+ `/maintenance/[visitNo]`), `/pm` (+ `/pm/task/[pmNo]`) — `/pm/checklists` (+ `new`, `[id]/edit`), `/pm/labels`, `/pm/settings` — หน้าในหมวด PM ที่ต้องล็อกอินครบแล้ว และหน้าสาธารณะ `/pm/[token]` (2569-10-07) และหน้าต่างสร้างแผน 3 ตัว (2569-10-07) หมวด PM ครบแล้ว เหลือหมวดถัดไปตามเมนู (ทะเบียนอุปกรณ์ → คลัง & เบิก-ยืม → …) · ยังไม่มีแบบ nx ของ toast · `EventCalendar` 2 หน้า (`/repairs/calendar`, `/loans/calendar`) และ popover กระดิ่ง/ค้นหา/โปรไฟล์ยังธีมเดิม
- KB: ยังไม่ได้ทดสอบกด: ร่างบทความด้วย AI จริง, ครอปรูปก่อนแนบ, ลากวางไฟล์, ปุ่มพิมพ์บทความ, สร้างหมวดใหม่จากฟอร์ม
- คำร้อง: ยังไม่ได้กด "เปิดใบซ่อม" จนจบบน production · การ์ด "งานนี้ปิดแล้ว" ยืดสูงเกิน · โค้ดไม่มีใครใช้ยังไม่ลบ (`.nxr-steps`, `components/repairs/request-tracker.tsx`, `wf.cardTabs`)
- หน้าเลือกระบบ `/` เข้าธีม nx แล้ว (2569-10-07 แบบ F, `components/portal/`, ข้อยกเว้นและสิ่งที่ผู้ใช้เลือกคงไว้อยู่ใน `DESIGN.md` §15) และหน้าเข้าสู่ระบบ `/login` (2569-10-07, `app/login/` + `components/auth/login-network.tsx` — ผู้ใช้ยืนยันแบบสุดท้ายแล้ว ทดสอบล็อกอินจริงบน production ผ่าน; ยังไม่ได้ทดสอบ: ปุ่ม Microsoft 365 กดจริง, ส่งอีเมลรีเซ็ตรหัสจริง, ข้อความแจ้ง Caps Lock) · ยังไม่ได้ตรวจ: เครื่องจริงที่ช้า/มือถือจริง (กระจกเบลอ 2 บาน + ก้อนแสงเบลอ 2 ก้อน + canvas), โหมดลดการเคลื่อนไหว, Firefox/Safari
- อุปกรณ์ตามห้อง: `/rooms` (แบบ A "ผังตึก"), `/rooms/unassigned` และ `/rooms/[roomId]` เข้าธีม nx ครบแล้ว (2569-10-07, ตัวย่อ `nxrm-`, ตรรกะ `lib/rooms/room-view.pure.ts`) · ทดสอบกดจริงบน production แล้วทั้ง 3 action (2569-10-07 ผู้ใช้อนุญาต): กำหนดห้องทั้งแผนก 1 เครื่อง, ระบุห้องให้เครื่องที่เลือก, ย้ายเข้าห้อง 2 เครื่อง, นำออกจากห้อง — นำออกคืนครบ ตัวเลขกลับเป็น 869 / ห้องเวชระเบียน 1 เครื่อง เหลือ audit log ของการทดสอบ 8 แถว (เครื่อง 11001, 11002, 11302001) ไม่ได้ลบ · ยังไม่ได้ทดสอบ: จอแคบกว่า 1920 บน production (วัดเฉพาะใน mockup 6 ขนาด), โหมดสว่าง, ใบตรวจนับตอนพิมพ์จริง, บัญชีที่ไม่มีสิทธิ์ `asset:update`/`masterdata:manage` · ผู้ใช้ตัดสินแล้ว (2569-10-07): ผังชั้นที่ผูกกับสาขา HOSPITAL โดยตรง (ชั้น 1 ห้องแลป) คงไว้ · ช่องสถานที่เดิมแบบ "อาคาร 115 FL3" อ่านเป็นชั้นแล้ว
- NAS (ADR 0026): ผู้ใช้ต้องวาง `scripts/nas-collector/nas-status.sh` บน DSM + รัน `setup.ps1` บนเครื่อง 192.168.1.72 · ยังไม่ทำ: แจ้งเตือน (`nasLowSpace`/`nasDegraded`/`nasOffline`), บันทึกเหตุการณ์, พยากรณ์วันเต็ม
- มาตรฐานฟอร์ม: เทสต์ T6 (หาคอลัมน์ตาย) ยังเปิดไม่ได้ — รอตัดสินคอลัมน์ตาย ~14 ตัว
- รอผู้ใช้: เปลี่ยนรหัสผ่าน `admin@semed.co.th` · rotate Azure client secret · ตั้ง `VAPID_*` บน Vercel (web push) · บัญชีผู้อนุมัติขั้น 2–4 ของใบขอสิทธิ์ · ประเมิน KPI G1 หลังมีข้อมูลจริง

### หมวดบริการ — หน้าสาธารณะของพนักงาน (session 7b · 2569-10-07 · หน้าสาธารณะครบทุกหน้าแล้ว)

**สถานะ**: ครบ 20 หน้าในธีม nx บน production — ไม่มีหน้าสาธารณะธีมเดิมเหลือแล้ว (คอมมิตโค้ดล่าสุดของหมวดนี้ `c0628994`) — `/service` · ฟอร์ม 6 ตัว (`/report-issue` IT/HIS/CRM, `/design-request`, `/procurement-request`, `/loan-request`, `/access-request`, `/improvement-ideas`) · หน้าค้นรหัส 5 หน้า · หน้าผลการติดตาม 6 ประเภท · หน้าอนุมัติสิทธิ์ผ่านลิงก์ `/approve-access/[token]` · คลังความรู้ `/kb/[token]`, `/kb/category/[code]` · `npm test` ผ่าน 1743 ทั้งเวลาไทยและ `TZ=UTC` · ไม่มี migration · ไม่มีข้อมูลทดสอบค้าง (11 ตารางเท่าก่อนทดสอบ ค้น 172 ตารางไม่เหลือ)
ตัวย่อและชิ้นส่วนอยู่ใน `DESIGN.md` §15: `nxhb-` (/service) · `nxsf-` (เปลือก ฟอร์ม หน้าส่งสำเร็จ) · `nxtk-` (หน้าติดตาม) · `nxii-` (ไอเดีย) · `nxap-` (อนุมัติสิทธิ์) · `nxkp-` (คลังความรู้สาธารณะ) · CSS `components/public/nx-public.css` + `app/service/service-hub-nx.css`

**แบบที่ผู้ใช้เลือก (ไม่ต้องถามซ้ำ)**: `/service` = แบบ B "ป้ายบริการ" สีประจำบริการแบบซอฟต์ (รอบแรกสีทึบ ผู้ใช้ติว่า "แรงไป") · ฟอร์ม = แบบ A "ใบแจ้งเรื่อง" · หน้าติดตาม = โครงแบบ B "ห้องคุย" + เลขที่และรหัสติดตามอยู่บนหน้า · ไอเดีย = แบบ A "นับหัว" · อนุมัติสิทธิ์ = แบบ B "เซ็นในสาย" (ปุ่มตัดสินอยู่ในสายอนุมัติ อนุมัติกดครั้งเดียว ไม่อนุมัติกางช่องเหตุผลแล้วยืนยัน — `public-approve-nx-minimal-b.html`) · บทความ KB และหน้าเลือกเอกสาร = แบบ A (`public-rest-nx-minimal.html`) · mockup ทุกแบบอยู่ที่ `docs/mockups/service-*-nx-minimal*.html`

**ทดสอบรวมแล้ว**: ส่งจริง 6 ใบ (แจ้งซ่อม IT จอกว้าง+อัปโหลดรูป, HIS มือถือ, กราฟิก, เบิก, ยืม, ไอเดีย) · ค้นรหัส 5 ประเภท · ส่งข้อความในห้องคุย · ให้คะแนน 2 หน้า · กด "ใช้งานได้แล้ว" · กดนับหัวไอเดีย + หน้าต่างรายละเอียด · หน้าอนุมัติสิทธิ์กดจริงกับใบทดสอบ 4 ใบ (อนุมัติพร้อมหมายเหตุ, ไม่อนุมัติ + ข้อความใต้ช่องเมื่อไม่กรอกเหตุผล + ย้อนกลับ, ลงนามรับทราบ, เปิดลิงก์ซ้ำ, หัวเรื่องของใบขอ/แก้ไข/ยกเลิกสิทธิ์) วัด 6 ขนาดจอ แล้วลบจนจำนวนแถวเท่าเดิม · บทความจริง `KB-2569-00001` และหน้าไม่พบของ KB/หมวด/ลิงก์อนุมัติ 6 ขนาดจอ

**ยังไม่ได้ทดสอบ / ยังไม่ได้เห็นผล**
- **ฟอร์มขอสิทธิ์ยังไม่เคยส่งจริง** — `createAccessRequestCore` ยิง LINE หาผู้อนุมัติขั้นแรกทันที (คนจริง) รอผู้ใช้อนุญาตหรือบอกแผนกที่ขั้นแรกไม่ผูก LINE · ปุ่ม "รับทราบแล้ว" ใน `/track-access` ก็ยังไม่ได้กด
- แก้ CSS หลังทดสอบรวม 2 จุดยังไม่ได้เห็นผลบนหน้าจริง: หน้าส่งสำเร็จบนจอกว้าง (เคยมีการ์ดว่างและกล่อง "หลังกดส่ง" ค้าง) และกล่องเลือกชื่อในแถวไอเดียบนจอ 360px (เคยล้นขวา) — ต้องส่งข้อมูลทดสอบรอบใหม่ถึงจะเห็น
- ปุ่มคัดลอกรหัส · แผ่นเซ็นชื่อ · ยืมหลายเครื่องในใบเดียว · แนบไฟล์ในฟอร์มกราฟิก · หน้าติดตามงานกราฟิกที่ยังไม่ส่งงาน · สถานะที่ไม่มีในข้อมูลจริง (เบิกรอของ/ไม่อนุมัติ, สิทธิ์ไม่อนุมัติ, ไอเดียถูกเก็บ/ยกเป็นโครงการ) · โหมดสว่าง · มือถือจริง · โปรแกรมอ่านจอ
- บนมือถือ ตอนเลื่อนถึงห้องคุยครั้งแรก ช่องพิมพ์ที่เกาะขอบล่างทับหัวข้อ "คุยกับเจ้าหน้าที่" ชั่วครู่ (เลื่อนสุดแล้วเห็นครบ) — บอกผู้ใช้แล้ว ยังไม่ได้สั่งแก้
- หน้าอนุมัติสิทธิ์: **ไม่ได้กดอนุมัติขั้นสุดท้าย** (อนุมัติครบ = `applyStepDecision` สร้างพนักงานในทะเบียน + เช็คลิสต์งาน IT + เรียก `autoProvisionM365Account` จริง) · บนจอ 360×686 ปุ่มตัดสินอยู่ในจอแรกแบบเฉียดขอบ (ขอบล่างปุ่ม 675px เมื่อชื่อยาว + มีเหตุผลที่ขอ + 5 ระบบ) ขอ 6 ระบบขึ้นไปต้องเลื่อน — บอกผู้ใช้แล้ว ยังไม่ได้สั่งแก้
- คลังความรู้: ไม่ได้กดปุ่ม "แก้ได้แล้ว / ยังแก้ไม่ได้" (บวกคะแนนให้บทความจริง) · บทความที่มีรูปประกอบ ตาราง แท็ก ยังไม่มีในข้อมูลจริง (เห็นเฉพาะใน mockup) · หน้าเลือกเอกสารที่มีเอกสารจริงยังเปิดไม่ได้ เพราะยังไม่มีหมวดไหนตั้งรหัส QR (`KbCategory.code` ว่างทั้งหมด) · โหมดสว่างบน production

**งานถัดไปถ้าจะต่อ**
1. หน้าสาธารณะไม่มีหน้าธีมเดิมเหลือแล้ว — งานที่เหลือของหมวดนี้คือข้อ 2–3 และรายการ "ยังไม่ได้ทดสอบ" ข้างบน
2. ชิ้นส่วนเฉพาะในฟอร์มที่ยังเป็นของเดิมเปลี่ยนแค่สี: ตัวเลือกเครื่องของฟอร์มยืม (`loan-device-picker`) ตัวแก้รายการของฟอร์มเบิก (`ItemRowsEditor`/`StockItemPicker`) แผ่นเซ็นชื่อ กล่องแนบไฟล์ของฟอร์มกราฟิก — ยังไม่มี mockup
3. คำอธิบายใต้หัวกลุ่มบน `/service` (`SERVICE_GROUPS` ใน `lib/public-services.ts`) และหัวข้อการ์ดของฟอร์มเบิก/ยืม เป็นคำที่เขียนเองในโค้ด ผู้ใช้ยังไม่ได้ทักว่าจะแก้

**กับดักของหมวดนี้** (ที่ใช้ได้ทั้งแอปอยู่ใน "กติกาถาวรและกับดัก" แล้ว)
- เนื้อในของฟอร์มและหน้าติดตามบางส่วนยังเขียนด้วยคลาส Tailwind เดิม — `.nxsf-root` ตั้งค่า token ของธีมเดิมใหม่เป็นสีกลาง จึงเปลี่ยนสีตามเอง · ปุ่มใหม่ในหน้าหมวดนี้ต้องมีคลาสขึ้นต้น `nx` ถึงจะได้ reset ของธีม (ปุ่มที่ไม่มีได้สไตล์ Tailwind)
- ปุ่มส่งบนจอกว้างอยู่นอก `<form>` (portal เข้าการ์ดข้าง) ผูกกลับด้วย `form={SERVICE_FORM_ID}` — ฟอร์มที่ใช้ `FormSubmitBar` ต้องมี `id={SERVICE_FORM_ID}` และ `ServicePanel` ต้องได้ `aside`
- ทดสอบส่งฟอร์มบน production: ทุกใบยิง Discord จริง (ลบไม่ได้) และเลขที่ใบของวันนั้นถูกใช้ไปในข้อความ · `ticket_upload`, `track_lookup`, `idea_support` เขียน audit log ที่ `entityRef` เป็น IP ไม่มีป้ายทดสอบ ต้องจับด้วยช่วงเวลา · รูปที่อัปโหลดแล้วไม่ได้กดส่งค้างใน Storage `asset-media/tickets/<วันที่>/` (ลบผ่าน Storage REST)
- ฟอร์มเบิกและไอเดียบังคับเลือกชื่อจากทะเบียนพนักงาน ทดสอบแล้วชื่อคนจริงจะอยู่ในข้อความ Discord
- `PublicShell` เป็นธีม nx ทุกหน้า: ไม่ส่ง `service`/`accentVar` = สีกลาง (หน้าคลังความรู้) · ลบแล้ว อย่าอ้างถึง: `NebulaAmbient`, `lib/circuit-layout.ts`, `MarkdownView`, `KbAttachmentGrid`, `KbTagChips` · หน้าสาธารณะของ KB ใช้ `NxMarkdown` ตัวเดียวกับฝั่งเจ้าหน้าที่ กฎ `.nxk-md` ที่ต่างเฉพาะหน้าสาธารณะต้องอยู่ใต้ `.nasx.nxsf-root`
- ทดสอบหน้าอนุมัติสิทธิ์โดยไม่ยิง LINE: สร้างใบตรงในฐานข้อมูล (`requestNo` ขึ้นต้น `TEST-CLAUDE-` ไม่ชนตัวนับเลข `FM-IT-xx-`) ขั้นที่จะทดสอบตั้ง `allowMagicLink: true` **ขั้นถัดไปตั้ง `false`** (`autoSendLineForActiveStep` หยุดที่เงื่อนไขนี้) แล้วใส่ `AccessApprovalToken.tokenHash` = sha256 ของโทเคน base64url 32 ไบต์ · โทเคนในลิงก์ต้องยาว ≥20 ตัว ไม่งั้น `proxy.ts` พาไปหน้าเข้าสู่ระบบ · ลบใบแล้ว steps/systems/tokens ลบตาม เหลือ audit log (`entity = access_request`) ต้องลบเอง · อย่าทดสอบจนอนุมัติครบทุกขั้น

---

## Handoff ล่าสุด

> **วิธีเขียน (บังคับ)**: มีได้หัวข้อเดียว เขียนทับของเดิม ไม่เกิน ~40 บรรทัด — สถานะ · งานถัดไป · สิ่งที่ยังไม่ได้ยืนยัน · กับดักใหม่
> ไม่เล่าประวัติการแก้ (git log เก็บแล้ว) · กติกาที่ใช้ได้ถาวรให้ย้ายขึ้นหัวข้อ "กติกาถาวรและกับดัก" หรือ `DESIGN.md`/`CONTEXT.md`/ADR · งานที่จบแล้วลบออกจาก "งานค้าง"
> ของเก่าที่ถูกเขียนทับ ถ้ายังอยากเก็บให้ต่อท้าย `docs/handoff-archive.md`

### 2569-10-07 (รอบ 23) — หมวด PM ครบ · /software และ /software/[id] เข้าธีมแล้ว Compliance Report เข้าธีมแล้ว งานถัดไป: ทะเบียน ISO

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
1. **หมวดทะเบียนอุปกรณ์: อ่าน `docs/handoff-assets.md` ก่อน** (เขียน 2569-10-07) — หน้ารายการครบ 14 หมวดเข้าธีมแล้ว (แบบ C) · หน้ารายละเอียด `/assets/item/[assetId]` เข้าธีมเฉพาะส่วนเหนือแท็บ (แบบ D รอบที่ 1) งานถัดไปคือแท็บ "ภาพรวม" · เช็ก `ListAgents`/`git log` ก่อนแตะ · แล้วคลัง & เบิก-ยืม → …
1. **หมวด Agent**: เข้าธีม nx ครบ 6 แท็บ (2569-10-07 · ตัวย่อ `nxag-` · CSS `components/agent-computers/nx-agent.css`) — ภาพรวมแบบ A "สัญญาณชีพ" (`docs/mockups/agent-overview-nx-minimal.html` · `agent-overview-nx-view.tsx` · ตรรกะ `lib/agent-computers/overview-view.pure.ts`) และอีก 5 แท็บแบบ A (`docs/mockups/agent-tabs-nx-minimal.html` · แบบ B ที่ไม่ได้เลือกอยู่ไฟล์ `-b` · `agent-devices-nx-view.tsx` `agent-rollout-nx-view.tsx` `bulk-device-link.tsx` `agent-changes-nx-view.tsx` `agent-settings-nx-view.tsx` · ตรรกะ `lib/agent-computers/tabs-view.pure.ts`) · ทุกหน้ามีเทสต์ของตรรกะ · ผู้ใช้อนุมัติ: รายชื่อเครื่องขึ้นในการ์ดแทนหน้าต่าง, ตัดการ์ดยี่ห้อ/รุ่น/เพิ่มใหม่ 48 ชม., กราฟ 72 ชม. ไม่นับชั่วโมงที่ยังไม่จบ, ย้ายไฟล์ติดตั้งและคำแนะนำไปแท็บ "ความคืบหน้าติดตั้ง", รวมรายการเปลี่ยนแปลงที่ซ้ำกันเป็นค่าเริ่มต้น, ไม่ใช้ `DataTable` แล้ว (ไม่มีซ่อนคอลัมน์/ตัวกรองรายคอลัมน์/มุมมองการ์ด), ชื่อแท็บ "ตั้งค่า" · ตัวกรองของแท็บรายการเครื่องอยู่ใน URL `?f=<คีย์>` คีย์เดียวกับข้อ "ต้องจัดการ" ของหน้าภาพรวม (เทสต์บังคับ) · หน้ารายละเอียดเครื่อง `/agent-computers/[deviceId]` เข้าธีมแล้ว (แบบ A "แฟ้มเครื่อง" `docs/mockups/agent-device-nx-minimal.html` · แท็บอยู่ใน URL `?tab=` · ข้อที่ต้องจัดการของเครื่องรวมที่เดียวด้วย `deviceTodo()` ใน `lib/agent-computers/device-view.pure.ts` มีเทสต์ · แผง `AgentHardwarePanel`/`AgentSecurityPanel` เป็น nx แล้วและยังใช้ร่วมกับแท็บ "ข้อมูลจาก Agent" ของ `/assets/item/[assetId]` — หน้านั้นส่ง `showFlags` ค่าเริ่มต้น จึงยังมีการ์ด "ข้อควรระวัง") · ทดสอบกดจริงบน production แล้ว (2569-10-07 ผู้ใช้อนุญาต): ขอสแกนเครื่องเดียว/ทุกเครื่อง, แก้ Serial (บันทึกค่าเดิม), ถอนการผูกแล้วผูกกลับ NB-81-22 ↔ 18101022 ผ่านแท็บผูกเครื่อง (เหลือแถวการเปลี่ยนแปลงใหม่ 1 แถวจากการซิงก์ชิ้นส่วน), บันทึกเกณฑ์ค่าเดิม + ข้อผิดพลาดใต้ช่อง, เพิ่ม/ปิด/ลบคำทดสอบใน Blacklist และ EDR (ลบครบ 13 แถวเท่าเดิม), ไฟล์ CSV ของสองแท็บ (อ่านเนื้อหาในหน้า), ลิงก์ดาวน์โหลดตอบ 200 · เปิดหน้าต่างแล้วกดยกเลิกเท่านั้น ไม่ได้ยืนยัน: รีเซ็ต token, ลบเครื่อง, หมุน secret · ยังไม่ได้ทดสอบ: จอแคบกว่า 1920 บน production, โหมดสว่าง, มือถือจริง, เครื่องที่มีซอฟต์แวร์ต้องสงสัย/ดิสก์ผิดปกติ/ไดรฟ์ใกล้เต็ม (ไม่มีข้อมูลจริง), บัญชีที่ไม่มีสิทธิ์ `agent:update` · หลังผูกจากแท็บผูกเครื่อง แถวหายทันทีเพราะหน้ารีเฟรช ผลจึงเห็นจาก toast อย่างเดียว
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
