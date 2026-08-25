# Inventory SEMed IT — CLAUDE.md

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
