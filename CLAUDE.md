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
| transferred | โอนออกนอกองค์กร (ยกให้/ขาย) — ตั้งได้จากปุ่ม "โอนออก" เท่านั้น (`transferOutAsset`) ไม่นับเป็นทรัพย์สินขององค์กรและไม่นับเป็นชำรุด |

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
   > ตั้งได้ที่ `/settings/policies` แล้ว (2569-11-13): หน้าต่างเตือนต่อหมวด · วันส่งสรุปซ้ำ (ค่าเริ่มต้น `90/60/30/14/7/3/1/0`)
   > · เส้นเลขแดง · รอบแบต UPS — ค่าเริ่มต้นอยู่ที่ `DEFAULT_POLICY` (`src/lib/policy/policy.pure.ts`) **ห้ามเขียนเลขซ้ำที่อื่น**
   > โค้ดอ่านค่าด้วย `await getPolicy()` (server) / `usePolicy()` (client) แล้วส่งเข้าฟังก์ชันเป็นพารามิเตอร์ — ดู `docs/handoff-policies.md`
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
ANTHROPIC_API_KEY=     # (ออปชัน) Claude API อ่านรูปถ่ายเบิก Tablet (/tablets › เบิกจากรูปถ่าย) — ไม่ตั้ง = ปุ่มไม่โผล่
NEXT_PUBLIC_INSPECTION_URL= # (ออปชัน) URL เว็บ "ตรวจระบบ IT ประจำวัน" สำหรับ landing portal (`/`) — default = https://itsemed-dailycheck.vercel.app/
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
| เหตุผลของการตัดสินใจเชิงโครงสร้าง | `docs/adr/` (0001–0027) |
| ผลตรวจ UX รายหน้า + สถานะ | `docs/ux-review-backlog.md` |
| แบบที่ผู้ใช้อนุมัติ (mockup) | `docs/mockups/` |
| แผนที่ระบบทั้งหมด (ผังรวม 171 ตาราง, DFD, ER, Flowchart, Sequence, จุดเชื่อมต่อ) — ผู้ใช้ขอข้อมูล flow/แผนภาพอีกเมื่อไร **ให้อัปเดตต่อในไฟล์นี้และ Artifact เดิม ห้ามสร้างหน้าใหม่** (วิธีอัปเดตอยู่ในคอมเมนต์หัวสคริปต์ของไฟล์) | `docs/system-map.html` · https://claude.ai/artifact/WkWSpmwtgQ1rWqDk1Ah1zz |
| **handoff เก่าทั้งหมด (ก.ค.–4 ต.ค. 2569)** — ค้นด้วย `grep` เมื่อต้องการที่มาของงานเก่า ห้ามอ่านทั้งไฟล์ (~950 KB) | `docs/handoff-archive.md` |

คอมเมนต์ในโค้ด/migration ที่เขียนว่า "ดู CLAUDE.md handoff …" หรืออ้างหัวข้อที่ไม่มีในไฟล์นี้ (เช่น "แยกหน้า HIS/CRM", "กลไกหยุดนาฬิกา", "โมดูล KPI ส่วนที่ 3") — เนื้อหานั้นอยู่ใน `docs/handoff-archive.md` ค้นด้วยคำในคอมเมนต์ · ห้ามแก้ไฟล์ migration เก่าเพื่อเปลี่ยนคอมเมนต์ (checksum)

---

## กติกาถาวรและกับดัก (สรุปจาก handoff ทุกรอบ — ต้องทำตามเสมอ)

### การทำงานในรีโปนี้
- ตอบผู้ใช้เป็นภาษาไทย สุภาพ สั้น · งาน UI: **ทำ mockup ให้ดูก่อนลงโค้ดเสมอ** แล้วรอผู้ใช้เลือก
- มี session อื่นใช้ working tree เดียวกันได้ตลอด → `git add <ไฟล์>` ระบุชื่อเสมอ **ห้าม `git add -A`/`.`** · เช็ก `ListAgents` ก่อนปิด process, stash หรือสลับ branch
- hook `.claude/hooks/git-guard.mjs` (ตั้งใน `.claude/settings.json`) ปฏิเสธ `git stash` · คำสั่งที่มีทั้ง `..HEAD` และ `git push` · `git push … HEAD:main` — โดนบล็อกให้ทำตามข้อความที่ hook ตอบ ห้ามหาทางเลี่ยง (ต้องการไฟล์เวอร์ชันเก่าใช้ `git show HEAD:<ไฟล์>` หรือ `git worktree add`)
- **push ขึ้น `main` = deploy production ทันที** · build ล้มให้ดู `gh api repos/Ratchanon-ransomware/Inventory-SEMed-IT/commits/<sha>/status` (เคยล้มเพราะดึงฟอนต์ Google ไม่ได้ — push คอมมิตว่างให้ build ใหม่) · CI (GitHub Actions) **ไม่รันตอน push เข้า `main` แล้ว** (2569-10-19 — รันเฉพาะ pull request หรือกดรันเองที่แท็บ Actions; เดือน ต.ค. รัน ~2,025 นาทีจนหมดโควตาฟรี 2,000 นาทีของ Actions Linux ยอด billing 11.81 USD = 1,476 นาที × 0.008 · ผู้ใช้ไม่ต้องการให้เสียเงิน **ห้ามเพิ่ม trigger `push` กลับ ห้ามเพิ่ม workflow ที่รันถี่/ตั้งเวลา** โดยไม่ถามก่อน) · Lint แดงเป็น baseline เดิม ไม่บล็อก deploy
- รัน `npx tsc --noEmit` (ถ้า OOM ใช้ `NODE_OPTIONS=--max-old-space-size=6144`) และ `npm test` ให้ผ่านก่อน commit ทุกครั้ง
- **ฐานข้อมูลมีชุดเดียวคือ production**: เขียน `migration.sql` เองแล้ว `prisma migrate deploy` · ตารางใหม่ต้องเข้า `src/lib/backup-tables.ts` (แหล่งเดียวของ backup/snapshot/restore — เทสต์ฟ้องถ้าลืมหรือเรียงผิด; ไม่ backup ให้ใส่ `BACKUP_EXCLUDED` พร้อมเหตุผล) + ถังขยะถ้า soft delete ในคอมมิตเดียวกัน
- **อย่าเปิด `next dev` ตัวที่สอง** ชี้ DB เดียวกัน (Supabase session pool 15 ช่อง เต็มแล้ว production พังเป็นพัก ๆ) · `prisma generate` ชน `EPERM` ถ้า dev server เปิดอยู่
- สคริปต์ชั่วคราว: วางใน `scripts/` รันด้วย `npx tsx --env-file=.env.local` แล้วลบทิ้ง · ไฟล์ที่ `import "server-only"` รันนอก Next ไม่ได้ · โค้ด Python/JS หลายบรรทัดให้เขียนลงไฟล์แล้วรัน (heredoc พังกับภาษาไทย/เครื่องหมายคำพูด)
- ข้อมูลทดสอบบน production: ใส่ป้าย `[TEST-CLAUDE-ลบได้]` แล้วลบให้ครบพร้อม audit log · ห้ามตั้งโครงการทดสอบเป็น `done`+`approved` (จะถูกนับเข้า KPI Y1)
- ทดสอบบนเบราว์เซอร์: ล็อกอินด้วย Playwright (`#lgc-email`, คลิกปุ่มส่ง ไม่ใช่ Enter) เก็บ state ไว้นอก git · session หมดทุก ~2 ชม. · บน production ใช้ `wait_for_function` แบบ string ไม่ได้ (CSP) · แอปเลื่อนใน container ข้างใน ต้องขยาย viewport เท่า `scrollHeight` ก่อนถ่ายเต็มหน้า · ตรวจ 6 ขนาดจอ 1920/1440/1280/1024/768/360 (มือถือของผู้ใช้ = 360×686)
- `/settings/employees` เปิดแท็บ **ผู้ใช้งาน** — ปุ่ม "ปิดใช้งาน" มีผลทันที ทดสอบพนักงานใช้ `/settings?tab=emp`

### Next.js 16 / แคช / server
- `unstable_cache` เก็บผลด้วย JSON → ค่าที่ `return` ห้ามมี `Date`/`Set`/`Map`/`bigint` ที่โค้ดปลายทางเรียก method (cache hit ครั้งที่สองพังทั้งหน้า โดย tsc/test ไม่ฟ้อง) · ข้อมูลผูกผู้ใช้ (`getOperator()`, cookies) ต้องอยู่นอกฟังก์ชันแคช
- `revalidatePath` ไม่ล้าง Data Cache → ต้องล้าง tag คู่กัน (`src/lib/page-cache-tags.ts`) · **`updateTag()` ใช้ได้เฉพาะ Server Action** · ใน Route Handler ใช้ `revalidateTag(tag, { expire: 0 })` (เคยทำฟอร์มแจ้งซ่อมสาธารณะพัง 500 อยู่ 5 วัน)
- งานยิงออกนอกจาก Route Handler (Discord, web push) ต้องห่อ `after()` ไม่งั้น Vercel ตัดทิ้งหลังส่ง response
- **CPU ของ Vercel เป็นต้นทุน** (2569-11-14 เกินโควตา Hobby จนระบบถูกหยุดทั้งหมด — ผู้ใช้จะกลับไปใช้แบบฟรี): `<Link>` import จาก `@/components/ui/link` (prefetch ตอนชี้ — เทสต์บังคับ) · ห้ามเพิ่ม polling ต่อแท็บหรือ `router.refresh()` ตามเวลา ใช้สัญญาณเรียลไทม์ · route ที่ Agent/เครื่องยิงถี่ ลดจำนวน query ต่อครั้ง · รายละเอียดและตัวเลข: `docs/handoff-vercel-cpu.md`
- option ของ `next/font` ต้องเป็น object literal ล้วน (ห้าม spread/ตัวแปร) — tsc/test ผ่าน แต่ build บน Vercel ล้ม · แตะฟอนต์แล้วรัน `npx next build` ก่อน push
- **งานที่ทำให้เบราว์เซอร์โหลดทรัพยากรแบบใหม่** (blob:/data: URL, worker, wasm, โฮสต์ใหม่, ไฟล์ .glb ที่มีลายผิวฝัง) ต้องเช็ก CSP ใน `next.config.ts` (คอมเมนต์อธิบายแต่ละข้ออยู่ที่นั่น) แล้วเปิดหน้า production ดู console ก่อนบอกว่าเสร็จ — ชุดทดสอบบนเครื่อง (headless/`file://`) ไม่มี CSP จับไม่ได้ (เคยพลาด: react-pdf, ลายผิวรถผังอาคาร `connect-src blob:`)
- **กระดานอัปเดตเองแบบเรียลไทม์** (คำร้อง IT/HIS/CRM, กระดานมอบหมาย, ใบซ่อม, งานกราฟิก): จุดที่แก้ข้อมูลเรียก `scheduleRefresh(<หัวข้อ>)` (`src/lib/realtime/broadcast.ts`) **หลัง** `updateTag`/`revalidateTag` เสมอ · หน้าที่ต้องการอัปเดตเองวาง `<RealtimeRefresh topics={[…]} />` · ฝั่งเบราว์เซอร์ฟังผ่าน `subscribeRefresh()` (`src/lib/realtime/hub.ts`) เท่านั้น ห้ามเรียก `supabase.channel()` เอง (ชื่อซ้ำ = ช่องเดิม → subscribe ซ้ำพัง) · กระดิ่งปลุกด้วยหัวข้อ `repair-requests`/`design-requests`/`alerts` — ฟอร์มสาธารณะใหม่ที่กระดิ่งนับต้องยิง `scheduleRefresh("alerts")` · หัวข้ออยู่ที่ `src/lib/realtime/topics.ts` ที่เดียว · สัญญาณเป็น payload ว่างเท่านั้น ห้ามใส่ข้อมูลแถว (ฐานข้อมูลไม่มี RLS) · ต่อ WebSocket ไม่ได้ = ต้องกด refresh เองเหมือนเดิม ไม่มี polling สำรอง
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
`alerts/registry.ts` + `registry.test.ts` (ตัวเลขจำนวนหมวด ตอนนี้ 51) · `alerts.ts` (ชนิด `Alerts` + query — ให้เขียนเป็น **query แยกหลัง `Promise.all`** แบบ `waitingPartsRows`; ถ้าจะใส่ใน `Promise.all` ต้องต่อท้ายเป็นตัวสุดท้ายเท่านั้น เพราะ destructuring เป็น positional) · `components/alerts/nx-alerts.tsx` (type `AlertsData`) · `alerts/page.tsx` · `today-board.tsx` + `today/page.tsx` · `today-total.ts` · `actions/alerts.ts` (`getAlertPulse` — ตัวนับต่อท้าย `Promise.all` เท่านั้น + กลุ่มใน `getAlertSummary`) · หมวดที่บวกเลขแดงต้องอยู่ในกลุ่มของ `notify-scope.ts` และ `COUNTED` ของ `bell-dismiss.ts` (ไม่งั้นกดล้างแล้วเลขไม่ถึง 0) · `dashboard/page.tsx` — ห้ามเพิ่ม cron ตัวที่ 3 (Vercel จำกัด 2)

### เวลา, SLA, คำร้อง (นิยามเต็มใน `CONTEXT.md` → Service desk)
- เวลาทำการ: `src/lib/business-hours.ts` เป็นแหล่งเดียว · ค่าจริงอยู่ใน AppSetting ตั้งที่ `/settings/service-desk` (ตอนนี้ จ.–ส. 09:00–17:00 พัก 12:00–13:00 = 420 นาที/วัน; ค่า default ในโค้ดคือ 08:00–17:00 ไม่มีพัก ใช้เมื่อไม่มีค่าใน DB) · วันหยุดองค์กรกรอกที่หน้าเดียวกัน **ห้ามคำนวณเวลา SLA เองหรือ hardcode วันหยุด/จำนวนนาทีต่อวัน** (ใช้ `minutesPerDay(cfg)`)
- เส้นตาย: จำนวนนาทีจาก `mergeStreamSla()` (`src/lib/stream-sla.ts`) แล้วคิดวันครบกำหนดด้วย `resolveDueDate()`/`respondDueDate()` (`src/lib/request-priority.ts`) เท่านั้น หน่วย **นาทีทำการ** · ตอบรับและแก้เสร็จเริ่มนับพร้อมกันที่ `createdAt` (ยกเว้นเปลี่ยนความสำคัญแล้วเส้นตายใหม่เลยไปแล้ว → นับจาก `priorityChangedAt` — "Deadline re-basing" ใน `CONTEXT.md`) · หยุดนาฬิกา: IT ที่ `converted` (`handedOffAt ?? closedAt`), HIS/CRM ที่ `testing`, ช่วงรออะไหล่หักด้วย `work-pause.ts`
- ค่า SLA ที่ผู้ใช้กำหนด (สูง/กลาง/ต่ำ นาที) **ห้ามเปลี่ยน**: IT ตอบรับ 60/120/240 · แก้เสร็จ 120/240/480 | HIS, CRM ตอบรับ 60/120/180 · แก้เสร็จ 480/960/3360
- ช่องรับงาน: `IT_SUPPORT_STREAM_ID = 1` · `isProgrammerStream()` (`programmer-workflow.ts`) ห้าม hardcode "his"/"crm" · ขั้นตอนต่อกระดานอยู่ที่ `repairs/requests/workflow.tsx` · ปุ่ม "ขั้นถัดไป" อยู่ที่ `quick-actions.ts` · ใบที่ไม่รับ: `src/lib/request-declined.ts`
- เปิดใบซ่อมได้เฉพาะคำร้อง IT · `waiting_parts` เฉพาะ IT · `testing` ใช้ได้ทุกช่อง (IT เพิ่ม 2569-10-29 — นาฬิกา SLA ของ IT หยุดด้วย `RepairRequestPause` reason `testing` · HIS/CRM ไม่เปิดช่วงหยุด) · ย้ายช่องแล้วเลขที่ใบไม่เปลี่ยน · ใบที่เปิดใบซ่อมแล้วหรือยกระดับเป็นเหตุขัดข้องแล้ว ย้ายช่องไม่ได้
- ผู้รับผิดชอบ (`assignedToEmail`, `defaultAssigneeEmail`) อ้าง **`AppUser.email`** ไม่ใช่ `Employee.email` (สะกดต่างกันได้)
- `priority` คำนวณจาก ผลกระทบ × โอกาสลาม (ADR 0018) ไม่มีใครเลือกเอง
- ฟอร์มสาธารณะ: ไม่ถามเบอร์โทร (ผู้ใช้สั่ง 2569-09-28 — ฟอร์มแจ้งซ่อมปิดช่อง `reporterPhone` ไว้ใน `TicketField`, ฟอร์มอื่นตัดออกจากโค้ด; คอลัมน์ใน DB ยังอยู่) · จำกัดอัตราแยกต่อช่องรับงาน

### KPI (นิยามเต็มใน `CONTEXT.md` → KPI, ADR 0013/0015)
- สูตรทั้งหมดอยู่ที่ `src/lib/kpi/compute.ts` — รายงาน/แดชบอร์ดต้องเรียก `computeTicketSla`/`computeRequestAckSla`/`slaPercent` **ห้ามคิด % เองจาก `createdAt`/`closedAt`** · เพิ่มสูตรอัตโนมัติต้องแก้ `AUTO_SOURCES` (`definitions.ts`) คู่กับ `AUTO_CALCULATORS`
- ชุดที่ใช้ตั้งแต่ ก.ย. 2569 (เป้า): M2 ≥90% · M3 ≤30 นาที · M4 · Q1 100% (สำรองข้อมูล — รายงาน**รายเดือน** คีย์ยังชื่อ `q1_backup`) · P1 ≥90% · G1 ≥90% · G3 5 ชิ้น/เดือน · Y1 ≥1 โครงการ/ปี (`targetScope: "year"`) · M1 เลิกใช้แล้ว (`effectiveTo` ส.ค. 2569) · ชุดเก่า `legacy_*` ใช้ถึง ส.ค. 2569 — เป้าแก้ได้จากหน้าเว็บ ค่าจริงอยู่ในตาราง `KpiMetric`
- **M2** (IT แก้เสร็จใน SLA): ฐาน = คำร้องที่ *แจ้งเข้า* ในเดือนนั้น, เฉพาะ `it_support` · **P1** (HIS+CRM+facility รวมกัน — facility นับตั้งแต่ 2569-10-19): วัดที่ `respondedAt` · กฎ 3 กอง: ทันเวลา = ผ่าน · เกิน/ยังไม่เสร็จและเลยเส้นตาย = ไม่ผ่าน · ยังไม่เสร็จและยังไม่เลย = ตัดออกทั้งเศษและส่วน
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
- Agent: `agent-script-template.ts` ต้องเป็น ASCII ล้วน และ bump `AGENT_CURRENT_VERSION` ทุกครั้งที่แก้ · อ่านไฟล์ JSON ที่เป็น array ใน PowerShell 5.1 ห้ามใช้ `@(Get-Content … | ConvertFrom-Json)` (ได้ array ซ้อน — ใช้ `ConvertFrom-Json (Get-Content -Raw …)`; เคยทำตรวจบริการล้มทั้งรอบ 2569-11-12) · ทดสอบฟังก์ชันใหม่ของสคริปต์บน PC-50-01 ได้เลย (เครื่องที่ session นี้รันอยู่คือ PC-50-01 — log ที่ `C:ProgramDataAgentComputersgent.log`) · ดิสก์ USB ไม่เข้า BOM · `Asset.manufacturerBarcode` ไม่ใช้ค้นหาเครื่อง
- ไฟล์แนบที่อาจเป็นรูป: ใช้ `<ImagePopupLink href images={viewerImages(ไฟล์ทั้งชุด)}>` (`components/ui/image-popup-link.tsx`) แทน `<a target="_blank">` — กดแล้วเปิด popup ในหน้าเดิม PDF ยังเปิดแท็บใหม่เอง
- ฟอร์ม/ไดอะล็อก: `DESIGN.md` §7 (error ใต้ช่อง, ปุ่มเปิดเสมอ + guard ฝั่ง server) — เทสต์ของฟอร์มใน `ui-conventions.test.ts` ไม่มี allowlist (มีเฉพาะ `PALETTE_PENDING` ของสี Tailwind ตายตัว ซึ่งห้ามเพิ่ม)
- มือถือ: `.tap-target`/`.tap-links` ห้ามใช้คู่กับ `truncate`/`overflow-*` ในตัวเดียวกัน · `DataTable` เป็นการ์ดอัตโนมัติเมื่อ ≥4 คอลัมน์ · ห้ามลบ node ของ toast ด้วยสคริปต์ทดสอบ

### ธีม nx, การทดสอบ และการ push (ย้ายขึ้นจาก handoff 2569-10-07)
- **`logAudit` กลืน error เงียบ** (ตั้งใจ ไม่ให้ log ทำ mutation ล้ม) — แถว audit หายได้โดยไม่มีใครรู้ (เคยหายเมื่อ `entityRef` ยาวเกิน VarChar(60) ตอนนี้ตัดให้พอดีคอลัมน์แล้ว) · ทดสอบ mutation ใหม่ให้นับแถว audit ด้วยทุกครั้ง
- **session อื่นใช้ working tree และ index เดียวกัน**: commit ด้วย `git add -- <ไฟล์>` แล้ว `git commit --only -- <ไฟล์>` · ดู `git log origin/main..HEAD` **เป็นขั้นแยก**ก่อน push ทุกครั้ง ห้ามต่อคำสั่ง `&& git push` (เคยพาคอมมิตของ session อื่นขึ้น production) · push เฉพาะของตัวเองด้วย `git push origin <sha>:main` ถ้ามีคอมมิตของคนอื่นคั่นอยู่ให้รอเขา push ก่อน หรือ cherry-pick ผ่าน worktree ชั่วคราว (ขั้นตอนเต็มในรอบ 19 ของ archive) · ข้อมูลทดสอบของ session อื่นก็ติดป้าย `TEST-CLAUDE` — สคริปต์ลบต้องจำกัดด้วย id ของตัวเอง ห้ามลบด้วยป้ายรวม
- **หน้าต่างในหน้า nx อยู่นอก `.nasx`**: ใช้ `--nx-*` ไม่ได้ ให้ใช้ token กลาง (`hsl(var(--foreground))` ฯลฯ) ที่กฎท้าย `nx-theme.css` ตั้งค่าใหม่ให้ในกล่อง · แถบเกาะขอบล่างของหน้าต่างใช้ `position: sticky` + margin ติดลบเท่า padding ของหน้าต่าง (26px, จอ ≤560px ตั้งเอง 18/20px) · mockup ของหน้าต่างต้องตั้ง `--font-geist` ฯลฯ เอง ไม่งั้นตกเป็นฟอนต์มีเชิง
- **คำร้องทดสอบที่ส่งผ่าน `api/report-issue` ทิ้งแถวไว้ใน `notify_logs`** (ข้อความมีเลขที่ใบ ไม่มีป้าย TEST-CLAUDE) และยิง Discord จริง 1 ข้อความที่ลบไม่ได้ · จบการทดสอบให้ค้นทุกตารางทั้งคำว่า `TEST-CLAUDE` และเลขที่ใบ · ลบแบบ soft delete ไม่นับว่าลบข้อมูลทดสอบแล้ว · เปิดหน้า QR ใน `/pm/labels` กับเครื่องที่ยังไม่มีรหัส = ออก `pmPublicToken` ให้เครื่องจริงทันที
- ใบรับแจ้ง PDF เป็น iframe `blob:` ที่ Chromium แบบ headless ไม่วาด — ตรวจโดยกดปุ่ม "ดาวน์โหลด PDF" แล้วอ่านไฟล์
- heredoc ของ Git Bash พังกับอักษรไทยและเครื่องหมายคำพูด — สคริปต์และข้อความ commit ให้เขียนด้วย Write tool แล้วอ้างไฟล์ (`-F <ไฟล์>`) · ไฟล์ในรีโปหลายไฟล์เป็น CRLF
- สคริปต์ทดสอบ: `<Select>` กลางเป็น Radix combobox (หาได้ด้วย `getByRole("combobox", { name: <ป้ายของ Field> })`) · รหัสแอดมินสำหรับทดสอบต้องถามผู้ใช้ใหม่ทุก session ห้ามเขียนลงไฟล์
- **ทำ mockup ของธีม nx**: `node scripts/mockup-build.mjs <ชื่อ> <คลาสราก>` ประกอบ `docs/mockups/<ชื่อ>.src.html` กับ `nx-theme.css` แล้ววัด 6 ขนาดจอทั้งสองโหมดสี (ไม่ต้องเขียนสคริปต์ประกอบเองใน scratchpad อีก) · หน้าต่างที่เปิดจากรายการในเมนู (`DropdownMenuItem`) ต้องวาดนอกเมนูเสมอ — วางใต้ `DropdownMenuContent` แล้วเปิดไม่ขึ้นหรือขึ้นแล้วหาย โดย `tsc`/เทสต์ไม่ฟ้อง · ตรวจแบบอ่านอย่างเดียวไม่พอ ต้องกดบันทึกจริงด้วยข้อมูลติดป้ายหลัง deploy
- **ทดสอบด้วย Claude in Chrome**: แท็บที่อยู่เบื้องหลังไม่ hydrate ทันทีและ timer ช้า — `navigate` → ถ่ายภาพ → รอ 3–4 วิ ก่อนรัน JS และแบ่งสคริปต์เป็นช่วงสั้น · หน้าต่างที่ปิดแล้วค้างใน DOM (`data-state="closed"`) และ Next เก็บหน้าก่อนหน้าไว้แบบซ่อน ให้กรอง `data-state="open"` กับ `getBoundingClientRect().width > 0` · เช็ก `location.pathname` ก่อนกดทุกครั้ง (session อื่นใช้กลุ่มแท็บเดียวกัน) · ย่อหน้าต่างไม่ได้ ให้ตั้ง `style.width` ที่รากของหน้า (เลย์เอาต์เป็น container query)
- **ขั้นตอนที่ผู้ใช้ใช้ทุกหน้า**: อ่านหน้าเดิม + ดึงข้อมูลจริงแบบอ่านอย่างเดียว → mockup แบบ A ฝัง CSS จริง (`.src.html` + แทน `/*__NX_THEME__*/` ฯลฯ) วัด 6 ขนาดจอ → เผยแพร่เป็น Artifact → ผู้ใช้เลือก (ถ้าพิมพ์ `/impeccable` เฉย ๆ = ให้ทำแบบ B มาเทียบ) → ลงโค้ด → `tsc` + `npm test` สองเขตเวลา → commit → push → รอ Vercel → ทดสอบบน production 6 ขนาดจอ + กดจริงกับข้อมูลติดป้าย `[TEST-CLAUDE-ลบได้]` → ลบให้นับแถวเท่าเดิม → อัปเดต handoff · กติกาหน้าตา: ชิ้นสรุปกดกรองได้ · ไม่มีย่อหน้าสรุป · รายการยาวแบ่งหน้า · หน้าหนึ่งมีปุ่มสีทึบปุ่มเดียว · ปุ่ม ≥44px · ตัวอักษร ≥12.5px

---

## งานค้างและ handoff รายหมวด (ตรวจล่าสุด 2569-10-07 — เช็กกับโค้ดก่อนเชื่อ)

> **วิธีเขียน (บังคับ)**: ไฟล์นี้ถูกโหลดเข้าทุก session และทุก subagent — หัวข้อนี้เก็บได้เฉพาะ **ตัวชี้** รวมไม่เกิน ~40 บรรทัด บรรทัดละไม่เกิน ~300 ตัวอักษร
> รายละเอียดของหมวด (สถานะ · แบบที่ผู้ใช้เลือก · ทดสอบแล้ว/ยังไม่ได้ทดสอบ · กับดักเฉพาะหมวด) เขียนใน `docs/handoff-<หมวด>.md` หมวดละไฟล์ เขียนทับของเดิม ไม่เล่าประวัติการแก้ (git log เก็บแล้ว) — session ที่จะแตะหมวดไหนค่อยเปิดไฟล์ของหมวดนั้น
> กติกาที่ใช้ได้ทั้งแอปให้ย้ายขึ้น "กติกาถาวรและกับดัก" หรือ `DESIGN.md`/`CONTEXT.md`/ADR · งานที่จบแล้วลบออก · ของเก่าที่ยังอยากเก็บให้ต่อท้าย `docs/handoff-archive.md` (ค้นด้วย `grep` ห้ามอ่านทั้งไฟล์)

### สถานะธีม nx รายหมวด

| หมวด | สถานะ | อ่านก่อนแตะ |
|---|---|---|
| Service Desk (คำร้อง กระดานมอบหมาย ประวัติ) · NAS · Dashboard · `/today` | ครบ | `DESIGN.md` §15 · NAS: `docs/handoff-nas.md` |
| ซ่อมบำรุง (`/repairs*` รวมปฏิทินนัดซ่อม ซึ่งใช้ `NxCalendar` ตัวเดียวกับ `/calendar`, `/defects`, `/incidents`, `/rca`, `/maintenance`) และ PM ทั้งหมวด | ครบ | `docs/handoff-pm.md` |
| รายงานคำขอสิทธิ์ `/reports/access-requests` (`nxar-`, แบบ B) | ครบ ทดสอบกดจริงบน production แล้ว (ยกเว้นการแบ่งหน้า — ข้อมูลจริงมี 2 ใบ) | `docs/handoff-access-report.md` |
| หน้าสาธารณะหมวดบริการ 20 หน้า (`/service`, ฟอร์ม 6 ตัว, ติดตาม, อนุมัติสิทธิ์ผ่านลิงก์, KB สาธารณะ) | ครบ | `docs/handoff-service.md` |
| ทะเบียนอุปกรณ์ (`/assets/*` 14 หมวด, หน้ารายละเอียด, พิมพ์ป้าย) | ครบ ห้ามทำซ้ำ | `docs/handoff-assets.md` |
| ลิขสิทธิ์ซอฟต์แวร์ (`/software`, `[id]`, `compliance`, `register`, `register/[registrationNo]`, หน้าต่างฟอร์ม 3 ตัว) | ครบ · แพ็กเกจเสริม + ราคาเหมา + รวม VAT ลงแล้ว ทดสอบกดจริงบน production แล้ว 2569-10-28 | `docs/handoff-software.md` |
| Agent เก็บข้อมูลเครื่อง (`/agent-computers` 6 แท็บ + รายละเอียดเครื่อง) | ครบ | `docs/handoff-agent.md` |
| อุปกรณ์ตามห้อง (`/rooms`, `/rooms/unassigned`, `/rooms/[roomId]`) · หน้าเลือกระบบ `/` · `/login` | ครบ | บรรทัดด้านล่าง |
| ตรวจนับทรัพย์สินประจำปี (`/stocktake`, `[sessionId]`, `[sessionId]/count`) | ครบ ทดสอบกดจริงบน production แล้ว | `docs/handoff-stocktake.md` |
| คลังอุปกรณ์สิ้นเปลือง (`/stock`, `/stock/[id]`) | ครบ ทดสอบกดบันทึกจริงบน production แล้ว · รายงาน 2 หน้า (`nxsr-`) ครบ · นับสต็อก 3 หน้า (`nxct-`) ครบ ทดสอบกดจริงบน production แล้ว · `/procurement` หน้ารายการ (`nxpq-`) และหน้ารายละเอียดของใบ (`nxpd-`) ครบ ทดสอบกดจริงบน production แล้ว · หน้าต่าง "จ่าย / จัดการ" ใช้ใบเดียวกับหน้าเต็ม ทดสอบกดจริงบน production แล้ว · `/movements` (`nxmv-`) ครบ ตรวจบน production แล้วแบบอ่านอย่างเดียว · หน้าพิมพ์ใบเบิกใช้ตัวแสดงเอกสารกลาง | `docs/handoff-stock.md` |
| ยืม-คืนอุปกรณ์ (`/loans`, `/loans/calendar`, `/loans/history`, `/loans/report`, `/loans/[loanNo]`) และกรอบแสดงเอกสารพิมพ์ (`DocumentPreview` ใช้ร่วม 10 หน้าพิมพ์) | ครบ ทดสอบกดจริงบน production แล้ว · ไฟล์กลางที่แก้ (signature-pad, document-signature, loan-progress) อยู่ในหัวข้อแรกของ handoff | `docs/handoff-loans.md` |
| เครือข่าย & ผัง (`/network/*`): IPAM (`nxip-`, แบบ B "สมุดวง") · NAS · Rack & Port Mapping (`nxrk-`, แบบ B "ห้องเซิร์ฟเวอร์" + มุมมอง 3 มิติด้วย three.js ตามรุ่นอุปกรณ์) ครบ | สถานะการทดสอบของ Rack อยู่ใน handoff · แผนผังอาคาร 3 มิติ (`nxfp-`/`nxfb-`, แบบ C "ตึกจำลอง" + ผิวนอกตามของจริง) ครบ · โหมดแก้ไขแบบเกมสร้างบ้าน อุปกรณ์เป็นโมเดลติดตั้ง วัสดุพื้น/ผนัง แสงและอากาศ ไฟกลางคืน ลงโค้ดแล้ว 2569-10-13 · รอบปรับ UX ทั้งหน้า (เลือก/ลาก เลิกทำ แถบเครื่องมือแถวเดียว แผงขวาแบบแท็บ แผงปรับชิ้น ล็อก แถบคลัง เต็มจอ) ลงครบและกดบันทึกจริงบน production แล้ว 2569-10-14 · โมเดลสำเร็จรูป `.glb` ของรถและต้นไม้ลงแล้ว 2569-10-14 · ลดงานการ์ดจอ (index ร่วม เงาเฟรมเว้นเฟรม รถวิ่งเป็น BatchedMesh) + ป้าย FPS + สวิตช์แสดงต้นไม้/บ้าน/รถ/คน ลงแล้ว 2569-10-14 รอผู้ใช้แจ้ง fps จริง · ชีวิตในปั๊มบางจาก (รถเข้าเติม พนักงานลุกเดินมาที่รถ คนเข้าร้าน ประตูเลื่อน) ทำแล้วในรอบปั๊ม (`docs/handoff-bangchak.md`) · **ค้าง: ตรวจเต็มจอจริงและจอแคบกับข้อมูลจริง → รับรูปชุดถัดไป (123 ลานจอดใหญ่ ภายในอาคาร — 123 ผู้ใช้จะถ่ายภายหลัง อย่าถามหา)** — สถานะและรายการที่ยังไม่ได้ทดสอบอยู่หัวไฟล์ handoff · ทะเบียนเบอร์โทร (`nxph-`, แบบ A "สมุดโทรศัพท์") ครบ ทดสอบกดบันทึกจริงบน production แล้ว · WiFi และรหัสอุปกรณ์ (`/network/wifi`, `nxwk-`, แบบ B "ตู้กุญแจ") ครบ ทดสอบกดจริงบน production แล้ว 2569-10-27 (`docs/handoff-wifi.md`) | **ปั๊มบางจาก + งานผังอาคารรอบ 2569-10-16 (session ใหม่เริ่มที่นี่)**: `docs/handoff-bangchak.md` · `docs/handoff-network.md` (ทั้งหมวด + งานถัดไป) · `docs/handoff-ipam.md` · `docs/handoff-racks.md` · `docs/handoff-floorplan.md` · **โหมด Ultra (ขั้น 1–5 เสร็จ 2569-10-15 รวมต้นไม้สมจริง · path tracing เลื่อนไปทีหลัง · ข้อเสนอ 9 ข้อลงครบ รวมโหมดนำเสนอเต็มจอ ลายถนนแก้แล้ว · **Extreme รอบ 2 + ของตกแต่ง decor/ + บึง ลงแล้ว 2569-10-15 · งานค้าง (Ultra เข้าอาคารยังสะดุด · fps ใกล้พื้น · PCSS) — หัวข้อ "งานค้าง ณ ปิด session 2569-10-15 เย็น"**): `docs/handoff-floorplan-ultra.md`** |
| ตั้งค่า (`/settings`, แบบ B, `nxset-`) และแจ้งเตือนรายคน (`/settings/notify-scope`, `nxnb-`) | ครบทุกแท็บและหน้าต่างโปรไฟล์ ทดสอบกดจริงบน production แล้ว · หน้าค่าตั้ง 5 หน้า (`nxcfg-`) ครบ ทดสอบกดจริงบน production แล้ว · รอบตรวจหมวดและการกรอกข้อมูลของทั้งแท็บตั้งค่าระบบ (2569-10-11) แก้และ deploy แล้ว ทดสอบกดบันทึกจริงบน production แล้ว 2569-10-17 (ข้อที่ข้ามอยู่ใน handoff) · หน้าจัดการข้อมูล 5 หน้า (`nxdm-`: ถังขยะ API Key นำเข้า/ส่งออก พื้นที่จัดเก็บ สำรองข้อมูล) ครบ ตรวจบน production แล้วแบบอ่านอย่างเดียว · หน้าสิทธิ์และบันทึก 4 หน้า (`nxac-`: `/logs` `/sessions` สิทธิ์การใช้งาน สายอนุมัติสิทธิ์) ครบ ทดสอบกดจริงบน production แล้ว (ที่ต้องให้ผู้ใช้อนุญาตก่อนอยู่ใน handoff) · กลุ่ม 4 รอบแรก 3 หน้า (`nxfc-`: ฟอร์ม Ticket งานกราฟิก แจ้งเตือนและเชื่อมต่อ) ครบ ทดสอบกดจริงบน production แล้ว · ตั้งค่า Service Desk (`nxsdc-`) ครบ ทดสอบกดจริงบน production แล้ว · ตั้งค่า KPI และเชื่อม M365 (`nxks-`) ครบ ทดสอบบน production แล้ว · สาขา อาคาร ห้อง (`nxloc-`) ครบ ทดสอบกดบันทึกจริงบน production แล้ว (รวมเพิ่มชั้นใหม่ อัปโหลด/ลบรูป 2569-10-17) · **แท็บตั้งค่าระบบครบทุกหน้า** · ผู้ใช้สั่ง 2569-10-12 ให้หน้าธีมเดิมที่เหลือทั้งแอปลงโค้ดได้เลยไม่ต้องทำ mockup — **ทำครบแล้วทั้งแอป** (เหลือแค่ `/styleguide`) รายละเอียดรายงาน/สุขภาพข้อมูล/Performance อยู่ `docs/handoff-reports.md` · ตรวจบน production แล้วแบบอ่านอย่างเดียว ยังไม่ได้กดปุ่มส่งออก/พิมพ์ | `docs/handoff-settings.md` |
| งบประมาณ (`/budget/*`) ครบ 10 หน้า: แดชบอร์ด (`nxbg-`) · วางแผนงบ (`nxbp-`) · เบิกจ่าย (`nxbe-`) · เปรียบเทียบ (`nxbc-`) · โครงการ (`nxpl-`) · Gantt รวม (`nxgt-`) · หน้าโครงการ (`nxpj-`) · คำขอแก้ไข (`nxcr-`) · นำเข้า Excel (`nxim-`) · รายงาน (`nxrb-`) | หน้าตาครบ ไม่มีหน้าธีมเดิมเหลือ · ทดสอบกดบันทึกจริงทั้งหมวดแล้ว (2569-10-12 และ 10-17) | `docs/handoff-budget.md` |
| ผู้ให้บริการ: หน้ารายการ `/vendors` (`nxvd-`, แบบ B "นามบัตรข้างรายชื่อ") และหน้าร้าน `/vendors/[vendorId]` (`nxvp-`, แบบ A "แฟ้มร้าน") | ครบ ทดสอบกดจริงบน production แล้ว (ที่ยังไม่ได้ทดสอบอยู่ใน handoff) · ทะเบียนสัญญา `/contracts` และ `[contractNo]` (`nxcn-`) ครบ ตรวจบน production แล้วแบบอ่านอย่างเดียว · `/reports/vendors` เป็นธีม nx แล้ว (`593e1a83`) | `docs/handoff-vendors.md` · `docs/handoff-contracts.md` |
| ไอเดียปรับปรุงพัฒนาระบบ ฝั่งเจ้าหน้าที่ (`/ideas`, `nxid-`, แบบ B "กล่องอ่าน" — `/ideas/[id]` ส่งต่อไป `/ideas?id=`) | ครบ ทดสอบกดจริงบน production แล้ว (ที่ยังไม่ได้ทดสอบอยู่ใน handoff) | `docs/handoff-ideas.md` |
| เปรียบเทียบราคา (`/tools/price-compare` และ `[compareNo]`, `nxpc-`, แบบ A "โต๊ะเทียบราคา") + รายการแนะนำชื่อร้าน คัดลอกใบ ประวัติราคา น้ำหนักเริ่มต้น Excel | ครบ ทดสอบกดจริงบน production แล้ว (ที่ยังไม่ได้ทดสอบอยู่ใน handoff) | `docs/handoff-price-compare.md` |
| เครื่องคำนวณ: คำนวณ RAID (`/tools/raid-calculator`, `nxrd-`, แบบ A "โต๊ะประกอบเครื่อง") · คำนวณพื้นที่ Backup (`/tools/backup-calculator`, `nxbk-`, แบบ B "เส้นเวลาการเติมที่เก็บ") · คำนวณพื้นที่ CCTV (`/tools/cctv-calculator`, `nxcc-`, แบบ B "แถบเล่นภาพย้อนหลัง", สูตรตาม Hikvision) | ครบทั้งสามหน้า · สูตรตรวจแล้ว · สถานะการทดสอบอยู่ใน handoff · เครื่องมือ IT ระลอก 1 ครบแล้ว (QR WiFi ขยายเป็น `/network/wifi` — `docs/handoff-wifi.md`) · **ระลอก 2: วางแผนเปลี่ยนเครื่อง `/budget/replacement` (`nxbr-`, แท็บในหมวดงบ) ลงแล้ว ทดสอบกดจริงบน production แล้ว 2569-10-27 — `docs/handoff-replacement.md` · ถัดไป คำนวณ UPS → ลิงก์รหัสผ่านครั้งเดียว (ยังไม่ได้ออกแบบ — โจทย์: `docs/superpowers/specs/2026-10-27-it-tools-wave2-3-brief.md`)** | `docs/handoff-calculators.md` |
| เครื่องมือ PDF (`/tools/pdf/*`, `nxpdf-`, แบบ A "โต๊ะจัดเอกสาร", ทำในเบราว์เซอร์ล้วน) | ครบ 3 ชุด 9 หน้า (รวม · รูป→PDF · PDF→รูป · จัดหน้า · แยก · ลายน้ำ+เลขหน้า · ลายเซ็น/ตรา · ปิดทับข้อมูล) ทดสอบบน production แล้ว · มีบันทึกเหตุการณ์ deploy ที่ไฟล์ JS 404 ทั้งแอป (2569-10-27) ในไฟล์ handoff | `docs/handoff-pdf-tools.md` |
| โปรไฟล์ของฉัน (`/profile`, `nxme-`, แบบ A "บัตรประจำตัว") และเมนูชื่อผู้ใช้ท้ายแถบเมนู (`nxs-pm`) | ครบ ทดสอบกดจริงบน production แล้วด้วยบัญชี admin (ที่ยังไม่ได้ทดสอบอยู่ใน handoff) | `docs/handoff-profile.md` |
| ตัวชี้วัด KPI 3 หน้า (`/kpi` แบบ A · `/kpi/[metricKey]` และ `/kpi/[metricKey]/records` แบบ B, `nxkpi-`) และโหมดนำเสนอ `/kpi/present` (แบบ A, `nxpz-`) | ครบ ทดสอบกดจริงบน production แล้ว (ยังไม่ได้ทดสอบล็อก/ปลดล็อกงวดและการส่งออก — อยู่ใน handoff) · โหมดนำเสนอ: สถานะการทดสอบอยู่ใน handoff | `docs/handoff-kpi.md` |
| คลัง & เบิก-ยืม — หน้าต่างทั้งหมด (จ่าย / จัดการ · หน้าต่างย่อยของคำขอเบิก 4 ตัว · หน้าต่างของหน้าคลัง 6 ตัว, `nxqd-`) | ครบ ทดสอบกดจริงบน production แล้ว (ที่ยังไม่ได้ทดสอบอยู่ในไฟล์ของหมวด) · ทั้งหมวดไม่มีหน้าหรือหน้าต่างธีมเดิมเหลือ | `docs/handoff-stock.md` |

ของที่ใช้ร่วมกันหลายหน้า (ความกว้างมาตรฐาน 1560px · โครงโหลดกลาง `(main)/loading.tsx` · `NxCalendar` · แถวปุ่มที่เลื่อนแนวนอน · ตาราง 12 คอลัมน์ของ NAS) และรายการหน้าที่ปรับรอบ 2569-10-08: `docs/handoff-nx-layout.md` — อ่านก่อนแก้ไฟล์กลุ่มนี้

ที่ยังธีมเดิมนอกจากหมวดที่เหลือตามเมนู: ไม่มีแล้ว — ตัวแก้ไขลากวางของ `/kpi/settings` และ `/settings/access-approval` เป็นแบบ B กระดาษเต็มความกว้าง (`nxlb-`, ชิ้นส่วนร่วม `components/settings/pdf-layout-parts.tsx`, ตรรกะ `lib/pdf-layout/layout-b.pure.ts`) 2569-10-17 · toast, กระดิ่ง, ผลค้นหา (`.nxs-pop` ใน `nx-shell.css`) และหน้าต่างของหมวดอุปกรณ์ (`NX_DLG` ใน `styles/nx-fonts.ts` — หน้าต่างใหม่ในหน้าธีม nx ให้ใส่ตัวนี้) เข้าธีมแล้ว 2569-10-17

### งานค้างที่ไม่มีไฟล์ของหมวด

- `/rooms` (แบบ A "ผังตึก", ตัวย่อ `nxrm-`, ตรรกะ `lib/rooms/room-view.pure.ts`): ทดสอบกดจริงครบ 3 action · จอแคบ โหมดสว่าง และปุ่มพิมพ์ใบตรวจนับ ตรวจบน production แล้ว 2569-10-17 · ยังไม่ได้ทดสอบ: บัญชีไม่มีสิทธิ์ `asset:update`/`masterdata:manage` · ผู้ใช้ตัดสินแล้ว: ผังชั้นที่ผูกสาขา HOSPITAL โดยตรง (ชั้น 1 ห้องแลป) คงไว้
- `/` (แบบ F, `components/portal/`) และ `/login` (`app/login/` + `components/auth/login-network.tsx`) ผู้ใช้ยืนยันแบบแล้ว · สวิตช์ "จดจำฉัน 30 วัน" ลงแล้ว 2569-11-02 (คุกกี้ `remember_me` ผูก session_id — `idle-cookie.ts` · session แบบนี้ไม่มีหน้าเตือน 60 วิ เพราะ setTimeout รับเกิน 24.8 วันไม่ได้ · ปุ่ม Microsoft 365 ยัง 9 ชม.) · ยังไม่ได้ทดสอบ: ล็อกอินจริงแบบเปิดสวิตช์, ปุ่ม Microsoft 365, ส่งอีเมลรีเซ็ตรหัสจริง, ข้อความ Caps Lock, เครื่องช้า/มือถือจริง, โหมดลดการเคลื่อนไหว, Firefox/Safari
- KB (ฝั่งเจ้าหน้าที่): ทดสอบกดจริงบน production แล้ว 2569-10-17 (ร่างด้วย AI + กู้คืนร่างในฟอร์ม · ลากวางไฟล์ · ครอปรูป · บันทึก · สร้างหมวดใหม่จากฟอร์ม · ปุ่มพิมพ์เรียก window.print · ลบข้อมูลทดสอบคืนครบ) · ข้อสังเกต: ปุ่มลบไฟล์แนบในหน้าแก้ไขลบทันทีไม่ถามยืนยัน
- คำร้อง: "เปิดใบซ่อม" จนจบทดสอบบน production แล้ว 2569-10-17 (คำร้องจากฟอร์มสาธารณะ → รับเรื่อง → เปิดใบซ่อมกับเครื่องทดสอบ → รับคืน → คำร้องปิดเอง · ลบคืนครบ เหลือข้อความ Discord 1 ข้อความ) · การ์ด "งานนี้ปิดแล้ว" และโค้ดที่ไม่มีใครใช้ แก้แล้ว 2569-10-17 (`e639108c`)
- NAS (ADR 0026, รายละเอียดทั้งระบบใน `docs/handoff-nas.md`): ตัวส่งบน PC-50-01 ทำงานทุกชั่วโมง **แต่ข้อมูลจาก NAS ค้างตั้งแต่ 8 ต.ค. 2569** (ไฟล์สถานะบน NAS ไม่ถูกเขียนใหม่ — ต้องตรวจ Task Scheduler ของ DSM) · แจ้งเตือน 3 หมวดทำแล้ว (`nasDegraded`/`nasOffline`/`nasLowSpace`) · ผูกกับทรัพย์สิน 15001008 แล้ว · ยังไม่ทำ: บันทึกเหตุการณ์, พยากรณ์วันเต็ม
- มาตรฐานฟอร์ม: เทสต์ T6 (หาคอลัมน์ตาย) ยังเปิดไม่ได้ — รอตัดสินคอลัมน์ตาย ~14 ตัว
- React #418 ที่หน้าอุปกรณ์ (เกิดซ้ำไม่ได้)
- ผู้ใช้ตัดสินแล้ว ไม่ต้องถามซ้ำ: `/repairs/device-report` นับเฉพาะใบช่างชนิดซ่อมเสีย
- **แผนรวม 2569-10-16 (session ใหม่เริ่มที่นี่)**: `docs/handoff-plan-2569-10-16.md` — ทำแล้ว: แยกร้านในปั๊ม · การ์ดโหลดผังอาคาร · LOD รถ · แก้ fps วูบใน Ultra · สุนัขประจำตึก (`docs/floorplan-dog/README.md`) · ค้างต่อ: ลบข้อมูลทดสอบ → ทดสอบกดบันทึกจริง → ส่วนที่ยังธีมเดิม
- **รอบ 2569-10-18/19 (session ใหม่เริ่มที่นี่)**: `docs/handoff-2569-10-19.md` — backup ครบทุกตาราง · QR ให้คะแนน · หน้าต่างลาออก · error_logs · ทะเบียน PDPA `/pdpa` · change management `/changes` ลงแล้ว (`docs/handoff-changes.md` — รอผู้ใช้เลือกผู้อนุมัติ) · PDPA เข้าศูนย์แจ้งเตือนแล้ว (หมวด 43–44 + กลุ่มแจ้งเตือนรายคน "PDPA") · **ถัดไป: แดชบอร์ดความพึงพอใจ (รอคะแนนสะสมสักเดือน)**
- **ช่องรับงานใหม่ `facility` (ระบบ รปภ/แม่บ้าน/ยานพาหนะ, 2569-10-19)**: ขั้นตอนแบบ HIS/CRM (`PROGRAMMER_STREAM_CODES`) · กระดาน `/facility` · ฟอร์ม `/report-issue?stream=facility` · การ์ดบน `/service` สี `--steel` · แจ้งเตือนหมวดที่ 45 · **นับรวมใน KPI P1** (ผู้ใช้สั่ง 2569-10-19 — `kpi_metrics.stream_codes`) · เพิ่ม stream แบบนี้อีกต้องแก้ตามรายการไฟล์ในคอมมิต `62cec420` + `89e18570` · ผู้รับผิดชอบตั้งแล้ว · ทดสอบกดจริงบน production ครบแล้ว 2569-10-20 (ส่งฟอร์ม → รับเรื่อง → รอทดสอบ → ปิด · เข้า KPI P1 · ลบคืนครบ) · **ยังไม่ได้ตั้ง Discord webhook ของ facility** (คำร้องจริงจะไม่เข้า Discord จนกว่าจะตั้ง)
- **เปลี่ยนรหัสทรัพย์สิน (2569-10-20)**: ทีละเครื่อง/หลายเครื่อง + สรุป `/assets/recodes` ลงแล้ว ทดสอบกดจริงแล้ว — `docs/handoff-assets.md` หัวข้อ "เปลี่ยนรหัสทรัพย์สิน" · หน้า `/loan-request` แสดงชื่อเครื่องแล้ว · หลอดเวลาหน้าเครื่องป้ายสลับบน-ล่าง
- **สแกน IP เครือข่าย `/tools/ip-scanner` (2569-10-26)**: Agent บน PC-CLICKUP2 (ย้ายจาก PC-50-01 2569-11-13 — งานที่ผู้ใช้ต้องทำต่ออยู่ใน handoff) สแกน VLAN 1 เอง · VLAN 20/100 อ่านจาก FortiGate (https://192.168.1.1:10443) · เทียบทะเบียน/Agent/โทรศัพท์ · ใช้งานจริงแล้ว ทดสอบบน production แล้ว · Agent 1.8.0 · แจ้งเตือนเครื่องไม่รู้จักใหม่ = หมวดที่ 46 `ipScanNewUnknown` · ค้าง: กดผูกทรัพย์สินจริง ผูกโทรศัพท์ 28 เครื่อง — `docs/handoff-ip-scanner.md`
- **แก้ผลตรวจโค้ดทั้งระบบ (2569-10-20/21)**: ช่วง 1–8 ลง production แล้ว · ช่วง 9 ทำแล้ว 3 ข้อ (ด่านสิทธิ์ระดับ page `viewGate`, idle timeout ฝั่ง server, อนุมัติเครื่อง Agent ใหม่) · ผู้ใช้สั่งเลื่อน CSP nonce และลายเซ็นสคริปต์ Agent — `docs/handoff-audit-fix.md` · ผลตรวจเต็ม `docs/audit-2569-10-20.md`
- **จอประชาสัมพันธ์ Digital Signage `/signage` + หน้าเล่นทีวี `/tv` (2569-10-27)**: ลงโค้ดครบ deploy แล้ว (`nxsn-`, แบบ C) · แอป Android TV 0.2.0 · แจ้งเตือนหมวดที่ 47 `screenOffline` · สั่งรีโหลดจอ · คลิปเล่นซ้ำ N รอบ · ภาพย่อจริง · ลงหลายไฟล์พร้อมกัน · **ตั้งเวลาฉายรายวัน + ผังรายชั่วโมง (ชุด A)** ลงแล้ว ทดสอบบน production แล้ว ลบข้อมูลทดสอบครบ (2569-10-27 ดึก) · **ชุด B (สไลด์ข้อความ + ตัวแก้ไขเต็มจอ + ประกาศด่วน) ลงแล้ว deploy แล้ว ทดสอบบน production แล้ว 2569-10-28 ตี 2** · **ชุด C รายงานการออกอากาศ `/signage/report` (ทีวีนับยอดจริงรายชั่วโมง + Excel/PDF/ใบยืนยัน) ลงแล้ว ทดสอบบน production แล้ว 2569-10-28 สาย** · แอปทีวี 0.2.1 (ดึงหน้าเล่นกลับเมื่อ Google TV ทับ) · **session ใหม่เริ่มที่หัวข้อ "▶▶ เริ่มที่นี่" ของ handoff — E1 · E2 · E2-1b · E3 · E4 ตัวแก้ไขสไลด์ 4 ชุด (รูปทรง ปากกา การเคลื่อนไหว ป้ายไฟ LED) ลงแล้ว · E5 เปิดเว็บที่ห้ามฝัง + ชุด D ภาพหน้าจอจริง + แอป 0.3.0 ลงแล้ว ทดสอบบนทีวีจริงแล้ว 2569-11-02 · รอบแก้โค้ดงานค้างจบ (`0837aa73`) · **ไม่มีงานโค้ดค้าง เหลือรายการตรวจใน handoff** · ค้าง: ปิด ADB ของทีวี TCL — `docs/handoff-signage.md`
- **ทะเบียน PR ถึงฝ่ายจัดซื้อ + ใช้จ่ายทั่วไปรายเดือน (2569-11-02, ADR 0027)**: `/budget/purchase-reqs` · `/budget/general-spend` — ของที่สั่งผ่าน PR ห้ามลงซ้ำใน `/budget/expenses` · `docs/handoff-purchase-reqs.md`
- **IT Performance Board `/performance` จอเกมเลือกตัวละคร (2569-11-02)**: ธีมมืดเฉพาะหน้า ไม่ใช่ nx · `docs/handoff-performance.md`
- **วันลาของผู้ให้บริการ (2569-11-05)**: แท็บ "วันลา" ใน `/settings/service-desk` เลื่อนเส้นตาย SLA/G1 ต่อช่อง (ไม่ตัดออกจาก KPI) · จุดที่คิดเส้นตายของคำร้อง/งานกราฟิกต้องผ่าน `withStreamLeave()` · ทดสอบกดจริงบน production แล้ว — `docs/handoff-service-leave.md`
- **Super admin + หน้าลับสมัครผู้ใช้ `/join` (2569-11-05)**: `AppUser.isProtected` (admin@semed.co.th) ด่าน `assertNotProtectedUser` ใน `roles.ts` · Key สมัคร ออก/ยกเลิกที่ ตั้งค่า › ผู้ใช้งาน (`signup-keys-dialog.tsx`, ตาราง `signup_keys`, action `signup-join.ts`) ได้บทบาท staff เท่านั้น · ทดสอบออก/ยกเลิก key บน production แล้ว · **ยังไม่ได้ทดสอบ: สมัครจริงที่ /join** (ต้องสร้างบัญชีจริง ผู้ใช้ทดสอบเอง) และมุมมอง "locked" ของแอดมินคนอื่น
- **ปรับเส้นลายเซ็น (2569-11-07)**: ยกนิ้วแล้วเส้นจัดตัวเป็นเส้นเนียน + หนาบางตามความเร็ว ทุกกล่องเซ็น · ผู้เซ็นเลือกอะไรไม่ได้ แอดมินตั้งที่ `/settings/signature-style` · ยังไม่ได้ทดสอบบนมือถือจริง — `docs/handoff-signature.md`
- **ฟังก์ชันที่ขาด ข้อ 5–7 (2569-11-07)**: รับพนักงานใหม่ + จองเครื่อง (หมวด 49) · บันทึกผลซ้อมกู้คืน (หมวด 48) · `/reports/satisfaction` — ลงแล้ว ทดสอบบน production แล้ว · ที่ยังไม่ได้ทดสอบอยู่ใน `docs/handoff-it-gaps-5-7.md`
- **รอบตรวจระบบ 2569-11-06/07 (session ใหม่เริ่มที่นี่)**: `docs/handoff-2569-11-07.md` — ถัดไป UX กลุ่ม ก. ทำ mockup ทีละข้อ เริ่มค้นหารวม + Ctrl+K · ฟังก์ชันที่ขาดข้อ 1–4 ยังไม่ได้ถามผู้ใช้
- **เกณฑ์และนโยบาย `/settings/policies` (2569-11-13)**: ค่าที่เดิมฝังในโค้ด (เตือนล่วงหน้า 9 หมวด · วันส่งสรุป · เลขแดง · รอบแบต UPS) ตั้งได้แล้ว · **ยังไม่ทำ: ชื่อองค์กรบนเอกสาร (~45 ไฟล์) และงานที่เหลือจากรอบสำรวจ** — `docs/handoff-policies.md`
- **รอบ "ระบบยังขาดอะไร" 2569-11-12 (session ใหม่เริ่มที่นี่)**: ทำข้อ 1 โดเมน/SSL · 2 เฝ้าดูบริการ · 3 ทบทวนสิทธิ์ · 5 รับทราบนโยบาย · 6 ประกาศปิดปรับปรุง — ตัด "อุปกรณ์ของฉัน" และเวรนอกเวลา (ห้ามเสนอซ้ำ) · ข้อ 1+2 ลงแล้วที่ `/network/monitor` (เครื่องตรวจ = PC-CLICKUP2 · Agent 1.10.1 · ตรวจ 24 ชม. · ค่าจดโดเมนเป็นสัญญาแยก · แจ้งเตือนหมวด 50 `serviceDown` + 51 `domainExpiring` — ตอนนี้ 51 หมวด) · ถัดไปข้อ 3 — `docs/handoff-service-monitor.md`
- **รอผู้ใช้**: เปลี่ยนรหัสผ่าน `admin@semed.co.th` · rotate Azure client secret · ตั้ง `VAPID_*` บน Vercel (web push) · บัญชีผู้อนุมัติขั้น 2–4 ของใบขอสิทธิ์ · ประเมิน KPI G1 หลังมีข้อมูลจริง · พนักงาน id 175 `claude@semed.co.th` (soft delete ยังจองอีเมล) · ลบไฟล์ที่ไม่มีใครเรียกของหมวดอุปกรณ์หรือไม่ (รายชื่อใน `docs/handoff-assets.md`) · อนุญาตให้ส่งฟอร์มขอสิทธิ์จริงหรือไม่ (ยิง LINE หาผู้อนุมัติ — `docs/handoff-service.md`)

สถานะรวม ณ 2569-10-07: push + deploy แล้วทั้งหมด · ไม่มี migration ค้าง · ไม่มี dev server เปิดค้าง · ข้อมูลทดสอบบน production ลบครบทุกหมวด (ยกเว้น audit log 8 แถวของ `/rooms` ข้างบน) · สำเนาเต็มของหัวข้อนี้ก่อนย่อ (รอบ 21–23) อยู่ท้าย `docs/handoff-archive.md` ค้นคำว่า "สรุปรวม"
