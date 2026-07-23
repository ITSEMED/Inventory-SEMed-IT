# เฟส 1 — แก้ข้อมูลวันที่เสีย (พ.ศ. / ค.ศ.) — Design Spec

วันที่: 2026-07-23
สถานะ: รออนุมัติ (design)
ขอบเขต: เฟส 1 จากแผนรวม 5 เฟส (ดูภาคผนวก "แผนรวม")

---

## 1. ปัญหา (Problem)

ผู้ใช้รายงานว่า network asset **13004** แสดง `warranty_end` เป็นปี **3114** ทั้งที่เลือก **13/2/2571**.

**วินิจฉัย (ยืนยันจากโค้ด):** เป็น **ข้อมูลเสียในฐานข้อมูล ไม่ใช่แค่แสดงผลผิด**

- ทั้งโปรเจกต์ **ไม่มี** การแปลง พ.ศ.→ค.ศ. (`− 543`) เลยสักที่ มีแต่ `+ 543` ตอนแสดงผล
- `formatDate` / `formatDateTime` (`src/lib/utils.ts:11,22`) ใช้ `toLocaleDateString("th-TH", …)` ซึ่ง locale `th-TH` เป็นปฏิทินพุทธ → บวก 543 ให้อัตโนมัติ
- ดังนั้นถ้าปี พ.ศ. `2571` หลุดเข้าไปเก็บในช่อง ค.ศ. (เก็บเลข 2571 ตรง ๆ) เวลาแสดงผลจะ +543 อีกครั้ง → **2571 + 543 = 3114**
- คอลัมน์เป็น Postgres `@db.Date` (ค่าเป็น Date จริง) → asset 13004 ถือค่า `2571-02-13` (ค.ศ.) อยู่จริง = ข้อมูลเสีย

**จุดที่ปล่อยให้ปี พ.ศ. หลุดเข้าเก็บ (input paths):** ทุก write action ใช้ `new Date(userInput)` ตรง ๆ โดยไม่มีตัว normalize พ.ศ.→ค.ศ. จุดต้องสงสัยหลักคือ **การ import Excel/CSV** (`src/lib/actions/import-assets.ts:41` `const d = new Date(s)`) ที่ส่ง string จาก cell เข้าตรง ๆ

**ผลกระทบทางธุรกิจ:** ข้อมูลประกันผิด → ระบบแจ้งเตือน `warranty_end` (business rule 4) และแจ้งเตือน battery/SIM คำนวณผิดตามไปด้วย

---

## 2. เป้าหมาย (Goals) / ไม่ใช่เป้าหมาย (Non-goals)

**Goals**
1. ข้อมูลวันที่ทุกตาราง ทุกหมวด ที่เพี้ยน (พ.ศ. เก็บเป็น ค.ศ.) ถูกแก้กลับให้ถูกต้องเป็น ค.ศ.
2. ปิดช่องทางไม่ให้ข้อมูลเพี้ยนเข้ามาอีก ทุก path ที่รับวันที่จากผู้ใช้
3. การแสดงผลยังเป็น พ.ศ. เหมือนเดิม (ไม่มี regression)

**Non-goals**
- ไม่แตะ logic การแสดงผล (`formatDate` +543 ถูกต้องอยู่แล้วเมื่อข้อมูลเป็น ค.ศ.)
- ไม่เปลี่ยน DatePicker / native `<input type="date">` (ทั้งคู่ emit ค.ศ. ISO ถูกต้องอยู่แล้ว)
- ไม่ทำฟีเจอร์ dropdown / config (อยู่เฟส 2–3)

---

## 3. หลักการออกแบบ (Design Principle)

> **DB เก็บ ค.ศ. เสมอ · แสดงผลเป็น พ.ศ. เสมอ**

การเพี้ยนเกิดเพราะกฎนี้ถูกละเมิดขาเข้า (เก็บ พ.ศ.) ทั้งที่ขาออกคิดว่าเป็น ค.ศ. เสมอ. แก้ 2 ด้าน: ล้างของเก่า (A) + บังคับกฎขาเข้า (B) + พิสูจน์ (C)

**เกณฑ์ตรวจจับ พ.ศ. (BE detection):** ปี ≥ **2400**
- ค.ศ. จริงในระบบนี้อยู่ราว 1990–2200 (ประกัน/ซื้อ/รอบ battery ไม่กี่ปี)
- พ.ศ. ที่หลุดมาอยู่ราว 2500–2700
- 2400 เป็นเส้นแบ่งปลอดภัย ไม่ชนค่าถูกต้อง และทำให้ทุกขั้น **idempotent** (รันซ้ำไม่เพี้ยน เพราะหลังแก้ไม่มีปี ≥ 2400 เหลือ)

---

## 4. ส่วน A — ล้างข้อมูลเก่า (Data cleanup migration)

### 4.1 วิธี
ทำเป็น **Prisma migration (SQL data-only)** ตาม workflow เดิมของโปรเจกต์ (`prisma migrate deploy` รันตอน build/deploy อัตโนมัติ; ห้าม `migrate dev`/`db push` กับ prod — ดู `CLAUDE.md` + memory).

- โฟลเดอร์: `prisma/migrations/<timestamp>_fix_be_year_dates/migration.sql`
- ไม่มีการเปลี่ยน schema (data-only) → migration มีแต่ `UPDATE`
- รวมนับ+แก้ในตัว (ตามที่ผู้ใช้เลือก "ข") — ใช้ `RAISE NOTICE` แสดงจำนวนแถวที่แก้ต่อคอลัมน์ใน 로그 deploy

### 4.2 คอลัมน์ที่ต้องล้าง (ครบทุก `@db.Date` ที่ผู้ใช้กรอก)

| ตาราง (Postgres) | คอลัมน์ |
|---|---|
| `assets` | `assigned_date`, `date_added`, `warranty_end` |
| `asset_computer_specs` | `ups_battery_exp` |
| `asset_ups_details` | `last_battery_change_date`, `next_battery_change_date` |
| `ups_battery_replacements` | `replaced_date`, `next_due_date` |
| `asset_components` | `purchase_date`, `warranty_end`, `installed_date`, `removed_date` |
| `asset_mobile_details` | `sim_expiry` |
| `asset_network_details` | `sim_renewal_date`, `isp_contract_end` |
| `asset_movements` | `movement_date` |
| `repair_tickets` | `sent_date`, `expected_return`, `returned_date` |
| `repair_requests` | `incident_date` |
| `procurement_requests` | `needed_by_date` |
| `asset_inspections` | `inspection_date` |
| `pm_batches` | `scheduled_date` |
| `pm_schedules` | `due_date`, `completed_date` |
| `alert_notifications` | `alert_date`, `expiry_date` |
| `software_licenses` | `expiry_date`, `purchase_date` |
| `license_installations` | `installed_at` |
| `stock_transactions` | `txn_date` |
| `expenses` | `date` |
| `budget_projects` | `start_date`, `end_date` |

> หมายเหตุ: รวมคอลัมน์ที่ default `now()` (`movement_date`, `installed_date`, `installed_at`, `txn_date`) ด้วย เพราะบาง flow ให้ผู้ใช้แก้วันได้ และ `WHERE year ≥ 2400` ทำให้ไม่กระทบแถวที่ถูกต้อง

### 4.3 รูปแบบคำสั่ง (ต่อคอลัมน์)
```sql
UPDATE assets
SET warranty_end = warranty_end - INTERVAL '543 years'
WHERE warranty_end IS NOT NULL
  AND EXTRACT(YEAR FROM warranty_end) >= 2400;
```
- `- INTERVAL '543 years'` คงเดือน/วันเดิมเป๊ะ (ปลอดภัยกว่าประกอบวันใหม่)
- ทำซ้ำแพทเทิร์นเดียวกันทุกคอลัมน์ในตาราง 4.2
- ครอบ block ด้วย `DO $$ ... RAISE NOTICE 'assets.warranty_end fixed: %', ...; $$;` หรือใช้ `GET DIAGNOSTICS` เก็บ row count เพื่อ log จำนวน

### 4.4 ความเสี่ยง & การกันพลาด
- **Prod-only DB** → ต้องแน่ใจ migration ปลอดภัย: ทุก `UPDATE` มี `WHERE ≥ 2400` (ไม่แตะแถวถูกต้อง) และ idempotent
- แนะนำ backup/snapshot ก่อน deploy (Supabase snapshot) — ระบุใน plan
- ตรวจว่าไม่มี generated column / trigger ที่พึ่งค่าพวกนี้ (schema ปัจจุบันไม่มี)

---

## 5. ส่วน B — กันขาเข้า (Input guard)

### 5.1 Helper กลาง
เพิ่มใน `src/lib/utils.ts`:
```ts
/**
 * แปลง input วันที่จากผู้ใช้ → Date (UTC) ที่เป็น ค.ศ. เสมอ
 * - รับ 'yyyy-mm-dd' (native date input / DatePicker) หรือ Date
 * - ถ้าปีที่ได้ ≥ 2400 (ผู้ใช้/ไฟล์ import ใส่ พ.ศ. มา) → ลบ 543
 * - ประกอบด้วย Date.UTC เพื่อกัน timezone เลื่อนวัน (คอลัมน์เป็น @db.Date)
 * - คืน null ถ้า input ว่าง/parse ไม่ได้
 */
export function parseDateInput(v: string | Date | null | undefined): Date | null
```
พฤติกรรม:
- ว่าง/`""`/null/undefined → `null`
- parse ปี/เดือน/วัน; ถ้า `year >= 2400` → `year -= 543`
- คืน `new Date(Date.UTC(year, month-1, day))`
- ถ้า parse ไม่ได้ → `null` (ไม่ throw)

> เหตุที่คุม timezone: คอลัมน์ `@db.Date` เก็บเฉพาะวัน ถ้าใช้ `new Date("2028-02-13")` แล้วเครื่อง/DB คนละ tz อาจเลื่อนเป็น 12 หรือ 14 ได้ — สร้างด้วย `Date.UTC` กันเคสนี้

### 5.2 จุดที่ต้องแทนที่ `new Date(userInput)` → `parseDateInput(...)`
(เฉพาะที่รับวันจากผู้ใช้ และเขียน `@db.Date`; ข้าม `new Date()`/`now()` และจุดแสดงผล)

| ไฟล์ | บรรทัด | ฟิลด์ |
|---|---|---|
| `src/lib/actions/import-assets.ts` | 41 | **(vector หลัก)** date cell → asset dates |
| `src/lib/actions/assets.ts` | 303,304,399,400,436,437 | dateAdded, warrantyEnd (create/update) |
| `src/lib/actions/assets.ts` | 649 | ispContractEnd (network) |
| `src/lib/actions/asset-components.ts` | 13 | component dates |
| `src/lib/actions/component-repair.ts` | 114 | replacement warrantyEnd |
| `src/lib/actions/repairs.ts` | 74,130 | expectedReturn |
| `src/lib/actions/procurement-requests.ts` | 79 | neededByDate |
| `src/lib/actions/ups-battery.ts` | 25,33,38 | replacedDate, nextDueDate |
| `src/lib/actions/software.ts` | 48,49 | purchaseDate, expiryDate |
| `src/lib/actions/stock.ts` | 204 | warrantyEnd |
| `src/lib/actions/pm.ts` | 92,124,233 | dueDate, scheduledDate |
| `src/lib/actions/budget.ts` | 130,161,217,218 | expense date, project start/end |

> `masterdata.ts:152` เป็น **display** (`toLocaleDateString`) — ไม่ต้องแก้
> หมายเหตุ mobile `simExpiry`, network `simRenewalDate`, `assigned_date`, spec `upsBatteryExp`, inspection ฯลฯ: ถ้ามี write path ที่รับวันเหล่านี้จากผู้ใช้ ให้ใช้ `parseDateInput` เช่นกัน — plan ต้องไล่ยืนยันว่าไม่มีจุดตกหล่น (grep `new Date(` ทุก write action)

### 5.3 หลักการรับประกันความครบ
Plan ต้องมี checklist: `grep -rn "new Date(" src/lib/actions src/components/**/import*` แล้วยืนยันทุกจุดที่รับ input ผู้ใช้ผ่าน `parseDateInput` (หรือระบุเหตุผลที่ข้าม เช่น `now()`)

---

## 6. ส่วน C — การตรวจสอบ (Verification)

รันตามลำดับ และเก็บหลักฐาน (evidence before claiming done):

1. **ก่อน migration** — query นับแถวเพี้ยนต่อคอลัมน์ (ปี ≥ 2400) เพื่อรู้ขนาดปัญหา (migration จะ log จำนวนที่แก้ด้วย `RAISE NOTICE`)
2. **หลัง migration** — query ยืนยันทุกคอลัมน์เหลือ **0** แถวที่ปี ≥ 2400
3. **Spot check 13004** — `warranty_end` เก็บ `2028-02-13`; หน้าเว็บแสดง "13/02/2571" ✅
4. **warranty alert** — เปิดหน้า alerts/dashboard ยืนยันการแจ้งเตือนประกันคำนวณจากปีที่ถูก
5. **Regression display** — สุ่มดู 2–3 หมวด (network/mobile/computer) ว่าการแสดงวันยังเป็น พ.ศ. ปกติ
6. **Guard test** — บันทึก asset ใหม่โดยกรอกวันแบบ พ.ศ. (จำลอง import) แล้วยืนยัน DB เก็บเป็น ค.ศ.

> รัน query ตรวจกับ prod DB ผ่าน connection ที่มี `DATABASE_URL` (เลี่ยง supabase-js ใน node script ตาม memory `standalone-tsx-scripts-env`) — เช่น `prisma db execute` หรือ SQL ผ่าน Supabase SQL editor

---

## 7. ผลลัพธ์ที่จับต้องได้ (Deliverables)
- `prisma/migrations/<ts>_fix_be_year_dates/migration.sql` — data cleanup ครบทุกคอลัมน์ 4.2
- `parseDateInput` ใน `src/lib/utils.ts` + unit ที่มั่นใจ (ค.ศ.→คงเดิม, พ.ศ.→ลบ543, ว่าง→null, tz ไม่เลื่อน)
- แก้ทุก write action ในตาราง 5.2 ให้ใช้ `parseDateInput`
- หลักฐานการตรวจสอบ (before/after counts, spot check 13004)

## 8. เกณฑ์สำเร็จ (Definition of Done)
- [ ] ทุกคอลัมน์วันที่ในตาราง 4.2 มีแถวปี ≥ 2400 เหลือ 0
- [ ] 13004 แสดง 13/02/2571 ถูกต้อง (เก็บ 2028)
- [ ] ทุก write path ในตาราง 5.2 ใช้ `parseDateInput`
- [ ] กรอก/import วัน พ.ศ. ใหม่ → DB เก็บ ค.ศ. อัตโนมัติ
- [ ] การแสดงผลวันเดิมยังเป็น พ.ศ. (ไม่มี regression)

---

## 9. งานคู่ (Companion) — ข้อเพิ่ม-4: ยกเลิกการถือครองอุปกรณ์รายชิ้น

ดันขึ้นมาทำคู่เฟส 1 (คนละไฟล์ ไม่ชนกับงานวันที่) เพราะผู้ใช้กำลังต้องแยกอุปกรณ์ที่กองรวมกันจากพนักงานชื่อซ้ำที่ถูก merge

### 9.1 ปัญหา
หน้าโปรไฟล์พนักงาน (`/settings` → drawer) มีลิสต์ "อุปกรณ์ที่ถือครอง" แต่ **ไม่มีปุ่มยกเลิกรายชิ้น** เมื่อพนักงานชื่อซ้ำถูก merge อุปกรณ์เลยกองรวมที่คนเดียว ต้องยกเลิกทีละชิ้นเพื่อแยกใหม่

### 9.2 พฤติกรรมที่ต้องการ
กดยกเลิกถือครองชิ้นใดชิ้นหนึ่ง → ชิ้นนั้น: `assignedTo = null`, `status = "spare"` (สำรอง), `assignedDate = null`, และมี movement history `type = "return"`

### 9.3 การออกแบบ — reuse ของเดิม (ไม่มี action ใหม่)
- **ใช้ `returnAsset()` ที่มีอยู่แล้ว** (`src/lib/actions/assets.ts:90-132`) — ทำครบทุกอย่างข้างบนในทรานแซกชันเดียว + เคารพ invariant `clearsOwner()` (active ต้องมีเจ้าของ; spare ต้องไม่มี) เรียกด้วย `revalidatePaths: ["/settings"]`
- **UI:** เพิ่มปุ่ม "ยกเลิกถือครอง" ต่อแถวในลิสต์อุปกรณ์ `src/components/settings/people-directory.tsx:544-555` (ProfileDrawer เป็น client component ใช้ `useTransition`/`toast`/`router.refresh()` อยู่แล้ว)
- **Plumbing ที่ต้องแก้:** row data type `DirAsset` (`people-directory.tsx:23`) ปัจจุบันมีแค่ `{ tag, type, model, serial }` **ไม่มี PK ตัวเลข** ที่ `returnAsset({ assetId })` ต้องใช้ (`tag` = รหัส `assetId` string ไม่ใช่ PK) → ต้องเพิ่ม `id: a.id` ใน `assets.map(...)` ทั้ง 2 จุดใน `src/app/(main)/settings/page.tsx` (สาย employee lines ~87-92 และ user branch lines ~62-67) และใน type `DirAsset`

### 9.4 UX / ความปลอดภัย
- ต้องมี **ยืนยันก่อนยกเลิก** (confirm) กันกดพลาด — แสดงชื่อ/รหัสอุปกรณ์ในข้อความยืนยัน
- ต้องมี capability `asset:write` (returnAsset เช็คอยู่แล้ว) — ปุ่มควรซ่อน/disable ถ้าผู้ใช้ไม่มีสิทธิ์
- หลังยกเลิก: refresh drawer ให้ count + ลิสต์อัปเดต

### 9.5 เกณฑ์สำเร็จ
- [ ] แต่ละแถวอุปกรณ์ในโปรไฟล์พนักงานมีปุ่มยกเลิกถือครอง (มี confirm)
- [ ] กดแล้วอุปกรณ์กลายเป็น สำรอง + ไม่มีเจ้าของ + มี movement `return`
- [ ] ลิสต์/จำนวนใน drawer อัปเดตทันที
- [ ] ไม่มีสิทธิ์ `asset:write` → ทำไม่ได้

---

## ภาคผนวก — แผนรวม 5 เฟส (อนุมัติแล้ว 2026-07-23)

1. **เฟส 1 (spec นี้)** — แก้ข้อมูลวันที่เสีย พ.ศ./ค.ศ. [ข้อเพิ่ม-2]
2. **เฟส 2** — Dropdown เลือก/พิมพ์ (`Combobox`) ใน add/edit + ตัวกรอง + เติมช่องที่ขาดใน Add ให้ add==edit [ข้อ 1,2,3,4-เร่งด่วน]
3. **เฟส 3** — ระบบจัดการช่องกรอกเองต่อหมวด (`CategoryFieldDef` + `asset.customData` + settings UI + รวม add/edit เป็น component เดียว) [ข้อ 4 เต็ม]
4. **เฟส 4** — ใบซ่อม/เคลม (แนบรูป, ร้านซ่อม Combobox จาก Vendor, อาการบังคับ, ผู้รับคืน=IT) + RQ→ซ่อม (เพิ่มร้าน/ค่าซ่อม, แก้ orphan delete) + UPS หลายแบต (`UpsBattery` child table) [ข้อ 6, ข้อเพิ่ม-1, ข้อเพิ่ม-3]
5. **เฟส 5** — Procurement kanban ลากได้ + ปุ่มคัดลอกลิงก์ติดตาม + แถวรายละเอียด + วิเคราะห์/ปรับ usability หน้า RQ [ข้อ 5,7]

แต่ละเฟสมี spec/plan ของตัวเอง (decompose เป็น sub-project)
