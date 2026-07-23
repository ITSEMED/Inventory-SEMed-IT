# เฟส 4c — UPS หลายแบต (UpsBattery) — Design Spec

วันที่: 2026-07-23 · สถานะ: อนุมัติแล้ว (design) · ดู [[inventory-improvement-phases]]

## 1. เป้าหมาย (ข้อเพิ่ม-3)
บันทึกแบตเตอรี่ UPS **หลายก้อนต่อการเปลี่ยน 1 ครั้ง** แต่ละก้อนมี **SN + วันหมดประกัน** ของตัวเอง. บันทึกได้ทั้ง (ก) ฟอร์มประวัติแบตในหน้า UPS และ (ข) ตอนรับ UPS คืนจากซ่อม

## 2. ของเดิม (จาก scout)
- `UpsBatteryReplacement` (1 event = 1 `batterySerialNo` + 1 `nextDueDate`) — history table
- `addBatteryReplacement` (ups-battery.ts:12-91): สร้าง 1 event + upsert `AssetUpsDetail` summary (batteryReplacementCount, batterySerialNo, last/nextBatteryChangeDate)
- `deleteBatteryReplacement`: ลบ event + recompute summary
- ฟอร์ม `ups-battery-history.tsx`: ช่อง SN เดี่ยว + nextDueDate เดี่ยว
- detail page: include `upsBatteryReplacements` → map เข้า `UpsBatteryHistory`
- **repair flow ไม่ผูกกับ battery เลย** (greenfield); precedent = `AssetComponent` / `returnComponentFromRepair`
- migration ล่าสุด `20260725000000` → ใช้ `20260726000000`

## 3. Data model (schema ใหม่)
```prisma
model UpsBattery {
  id            Int                    @id @default(autoincrement())
  replacementId Int                    @map("replacement_id")   // FK → event
  assetId       Int                    @map("asset_id")          // FK → UPS (query ตรง)
  slot          Int?                                             // ตำแหน่งก้อน 1..N
  serialNo      String?                @map("serial_no") @db.VarChar(100)
  brand         String?                @db.VarChar(100)
  warrantyEnd   DateTime?              @map("warranty_end") @db.Date
  installedDate DateTime               @default(now()) @map("installed_date") @db.Date
  createdAt     DateTime               @default(now()) @map("created_at")
  replacement   UpsBatteryReplacement  @relation(fields: [replacementId], references: [id], onDelete: Cascade)
  asset         Asset                  @relation(fields: [assetId], references: [id], onDelete: Cascade)
  @@index([replacementId])
  @@index([assetId])
  @@map("ups_batteries")
}
```
- `UpsBatteryReplacement` เพิ่ม relation `batteries UpsBattery[]`; `Asset` เพิ่ม `upsBatteries UpsBattery[]`
- Migration: CREATE TABLE + 2 FK cascade (replacement_id, asset_id) + 2 index (mirror `20260725000000_field_defs`)

## 4. Backend (`ups-battery.ts`)
- **`addBatteryReplacement`** เพิ่ม optional `batteries?: { serialNo?: string|null; brand?: string|null; warrantyEnd?: string|null; slot?: number|null }[]` ใน input. ในทรานแซกชัน หลังสร้าง `upsBatteryReplacement` (ได้ id) → ถ้ามี batteries → สร้าง N `upsBattery` rows (parse warrantyEnd ด้วย `parseDateInput`). summary `AssetUpsDetail.batterySerialNo` = join SN ของแบตทั้งหมด (หรือก้อนแรก) — คงพฤติกรรม field เดิม. backward-compat: ยังรับ single `batterySerialNo` ได้ (ถ้าไม่ส่ง batteries)
- `deleteBatteryReplacement` — child rows ถูกลบ cascade อัตโนมัติ (FK) → ไม่ต้องแก้ (ยืนยัน)

## 5. UI
- **`<BatteryRows>`** (component ใหม่, reusable): รายการแถวแบต แต่ละแถว SN + วันหมดประกัน (DatePicker/date input) + ปุ่มลบแถว + ปุ่ม "เพิ่มก้อน". value = `{serialNo, warrantyEnd}[]`, onChange. ใช้ทั้ง 2 ที่
- **`ups-battery-history.tsx`**: แทนช่อง SN เดี่ยว ด้วย `<BatteryRows>`; submit ส่ง `batteries[]` เข้า `addBatteryReplacement` (คง event fields: replacedDate/brand/price/vendor/performer/notes)
- **detail page**: include `upsBatteryReplacements.batteries`; แสดงแบตแต่ละก้อน (SN + ประกัน) ใต้แต่ละ event ใน timeline
- **repair return flow (`repair-actions.tsx`)**: ถ้า ticket ผูก asset **หมวด 05** → แสดง section "แบตเตอรี่ที่เปลี่ยน (ถ้ามี)" = `<BatteryRows>` (optional). ตอนกดรับคืน/ปิดงาน: หลัง `closeRepair` สำเร็จ ถ้ามีแบตกรอก → เรียก `addBatteryReplacement({ assetId, replacedDate: <returnedDate/today>, batteries })` (แพทเทิร์นเดียวกับ upload-after-create ใน 4a). ไม่แตะ `closeRepair` action เอง

## 6. เกณฑ์สำเร็จ
- [ ] บันทึกแบตหลายก้อน (SN+ประกันต่อก้อน) ในฟอร์มประวัติ UPS ได้
- [ ] หน้า detail UPS แสดงแบตแต่ละก้อน
- [ ] ตอนรับ UPS (หมวด 05) คืนจากซ่อม กรอกแบตใหม่หลายก้อนได้ → บันทึกเป็น replacement + N batteries
- [ ] ลบ replacement → แบตลูกถูกลบด้วย (cascade)
- [ ] หมวดอื่นใน flow ซ่อมไม่เห็น section แบต; typecheck ผ่าน

## 7. Non-goals / การทดสอบ / ความเสี่ยง
- ไม่ทำ per-battery status/removedDate/RMA (เกินขอบเขต); ไม่แตะ 4a/4b/4d
- migration ใหม่ (`20260726000000_ups_batteries`) → **snapshot prod ก่อน deploy**
- ไม่มี harness → gate = `npx tsc --noEmit` + manual (บันทึกแบต 3 ก้อนในฟอร์ม + ตอนซ่อม, เช็ค detail, ลบ event)
