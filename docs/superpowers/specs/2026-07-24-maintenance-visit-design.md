# Maintenance Visit — บันทึกการเข้าซ่อมบำรุง on-site (ช่างนอก)

วันที่: 2026-07-24
สถานะ: อนุมัติดีไซน์แล้ว รอเขียน implementation plan

## 1. ปัญหา / เป้าหมาย

บริษัทปริ้นเอกสารจำนวนมาก เครื่องถ่ายเอกสาร/ปริ้นเตอร์จึงมีช่างนอกเข้ามา
ซ่อม/บำรุงรักษา **บ่อย** แต่ปัจจุบัน **ไม่มีการเก็บข้อมูล** ว่าแต่ละรอบ:

- ช่างเข้ามาตรวจ/ซ่อมวันไหน (ต้องมีหลักฐานว่าช่างมาจริง)
- เปลี่ยนอะไหล่อะไรบ้าง ราคาต่อชิ้นเท่าไร
- ค่าซ่อมรวมของรอบนั้นเท่าไร

เป้าหมาย: เพิ่มฟังก์ชัน "บันทึกการเข้าซ่อมบำรุง on-site" ที่

1. ให้ **ช่างเซ็นชื่อบนมือถือเจ้าหน้าที่ IT** เป็นหลักฐานการเข้ามาในวันนั้น
2. ให้ IT ลง **อะไหล่ที่เปลี่ยนรายชิ้น + ราคา** และค่าแรง (ลงทีหลังได้)
3. ค่าใช้จ่ายไหลเข้า **ค่าซ่อมสะสมต่อเครื่อง** ที่มีอยู่แล้ว → มีผลต่อ TCO,
   risk score และคำแนะนำ "ควรเปลี่ยนเครื่อง"
4. โผล่รวมใน **รายงานงานซ่อม** ของเดือน/ปี (ไม่ตกหล่น)

## 2. บริบทระบบเดิมที่เกี่ยวข้อง

- **RepairTicket** (`repair_tickets`) — ใบซ่อม/เคลม flow `open → sent →
  in_progress → returned` มี `cost` ก้อนเดียว, `technicianName`,
  `signaturePath` (PNG ใน Supabase Storage), attachments. ออกแบบมาสำหรับ
  **"ส่งเครื่องออกไปซ่อม / เคลมประกัน"**
- **SignaturePad** (`src/components/repairs/signature-pad.tsx`) — canvas
  วาดลายเซ็น → PNG dataURL (mobile-first, `touch-none`)
- **saveTechnicianSignature** (`src/lib/actions/repair-signature.ts`) —
  อัป PNG เข้า Storage แล้วเก็บ path (ไม่ยัด base64 ลง DB)
- **แผน PM** (`PmBatch`/`PmSchedule`/`PmChecklistItem`, หน้า `src/app/(main)/pm/`)
  — งาน preventive **ภายใน** ที่ IT ตรวจตามรอบด้วย checklist **ไม่มีค่าช่างนอก**
- **ค่าซ่อมสะสมต่อเครื่อง** คำนวณจาก `repairTicket.cost` ที่ **3 จุด**:
  - `src/app/(main)/reports/maintenance/page.tsx` → `totalRepairCost` ต่อ asset
    → `calcRiskScore()` → คำแนะนำ "ควรเปลี่ยนเครื่อง" + forecast
  - `src/app/(main)/assets/item/[assetId]/page.tsx:149` → `repairCostTotal`
    → TCO + "ซ่อมมาแล้ว N ครั้ง · รวม X บาท"
  - `src/lib/lifecycle/calc.ts` → `tco(purchasePrice, repairCostTotal)`

## 3. หลักการออกแบบที่ตกลงกันแล้ว

### 3.1 โมเดลแยกต่างหาก ไม่ merge เข้า RepairTicket

Maintenance Visit เป็นโมเดลใหม่ เพราะ:
- เกิด **ซ้ำหลายรอบ** ต่อเครื่อง (ต่างจากใบซ่อมที่เป็น one-shot send-out)
- มี **อะไหล่รายชิ้น** (line items) — RepairTicket มี cost ก้อนเดียว
- มี **ลายเซ็นช่าง** ต่อรอบ

### 3.2 กติกา "1 เหตุการณ์ = 1 record" (แบ่งด้วย "เครื่องอยู่ที่ไหน")

| สถานการณ์ | ใช้ |
|---|---|
| ช่างนอก **เข้ามา** ซ่อม/บำรุงที่ออฟฟิศ (ปริ้น/ถ่ายเอกสาร ฯลฯ) | **Maintenance Visit** เท่านั้น |
| **ยกเครื่องส่งร้าน** / **เคลมประกัน** | **RepairTicket** เดิม |

ปริ้นเสีย ช่างมา on-site → สร้าง Maintenance Visit อันเดียว **ไม่ต้องเปิดใบซ่อม**
(workSummary ใช้บันทึกอาการได้) → ไม่กรอกซ้ำ

**ไม่มี FK** ผูก 2 โมเดล — จุดบรรจบคือ "รายงาน" (join ด้วย asset + ช่วงเวลา)

### 3.3 Flow 2 เฟส · เซ็นทีหลังได้

ลายเซ็นเป็น **field ออปชัน** เติมเมื่อไรก็ได้ ไม่ใช่ตัวบังคับสถานะ
(เพราะช่างอาจมาตรวจก่อน กลับไปเบิกอะไหล่ แล้วมาซ่อมอีก 2-3 วันถัดมา;
รู้ราคาจริงหลังบัญชีชำระเงินตามใบเสนอราคา)

```
สร้าง visit (เลือกเครื่อง + วันที่ + kind)   → status = open
  ↳ ช่างเซ็น (เมื่อไรก็ได้ก่อนปิดงาน)         → เก็บ signaturePath + signedAt
  ↳ IT ลง workSummary + อะไหล่ + ค่าแรง       → กด "เสร็จสิ้น" → status = completed
```

1 record = **1 รอบซ่อม** (ครอบหลายวัน inspect→ซ่อมได้) ไม่ใช่ 1 วันเป๊ะ

### 3.4 การนับ cost vs frequency

- **ค่าใช้จ่ายสะสม (TCO / ค่าซ่อมสะสม):** นับทุก visit ที่มีเงินออก **ทั้ง 2 kind**
- **จำนวนครั้ง "ซ่อมบ่อย" (frequency signal → ควรเปลี่ยนเครื่อง):**
  นับเฉพาะ **corrective** (เครื่องเสียจริง) — preventive/บำรุงตามรอบไม่นับ

### 3.5 ขอบเขต

รองรับ **ทุก asset** แต่โผล่เด่นในหน้าเครื่อง **Printer (category 14)**.
ใช้ capability เดิม **`repair:write`** (ไม่เพิ่ม cap ใหม่)

## 4. Data Model (`prisma/schema.prisma`)

```prisma
enum MaintenanceStatus {
  open        // กำลังดำเนินการ / รอราคา
  completed   // ลงอะไหล่+ราคาครบ ปิดงาน
  cancelled
}

enum MaintenanceKind {
  corrective  // ซ่อมเสีย (นับเป็นครั้งซ่อม)
  preventive  // บำรุงรักษาตามรอบ/สัญญา (ช่างนอก) — ไม่นับเป็นครั้งซ่อม
}

model MaintenanceVisit {
  id             Int               @id @default(autoincrement())
  visitNo        String            @unique @map("visit_no") @db.VarChar(30)
  assetId        Int               @map("asset_id")
  kind           MaintenanceKind   @default(corrective)
  status         MaintenanceStatus @default(open)
  visitDate      DateTime          @map("visit_date") @db.Date // วันที่ช่างเข้ามา
  vendorId       Int?              @map("vendor_id")
  vendorName     String?           @map("vendor_name") @db.VarChar(200)
  technicianName String?           @map("technician_name") @db.VarChar(100)
  signaturePath  String?           @map("signature_path")     // PNG ใน Storage
  signedAt       DateTime?         @map("signed_at")          // เวลาที่เซ็น = ล็อกหลักฐาน
  workSummary    String?           @map("work_summary")       // อาการ/สิ่งที่ช่างทำ
  laborCost      Decimal?          @map("labor_cost") @db.Decimal(12, 2)
  partsCost      Decimal?          @map("parts_cost") @db.Decimal(12, 2) // แคช = ผลรวม parts
  totalCost      Decimal?          @map("total_cost") @db.Decimal(12, 2) // แคช = labor + parts
  createdByEmail String?           @map("created_by_email") @db.VarChar(120)
  deletedAt      DateTime?         @map("deleted_at")         // soft-delete
  createdAt      DateTime          @default(now()) @map("created_at")
  updatedAt      DateTime          @updatedAt @map("updated_at")

  asset  Asset              @relation(fields: [assetId], references: [id], onDelete: Cascade)
  vendor Vendor?            @relation(fields: [vendorId], references: [id])
  parts  MaintenancePart[]

  @@index([assetId])
  @@index([status])
  @@index([visitDate])
  @@map("maintenance_visits")
}

model MaintenancePart {
  id        Int      @id @default(autoincrement())
  visitId   Int      @map("visit_id")
  name      String   @db.VarChar(200)   // ชื่ออะไหล่ เช่น "Drum unit", "ลูกยางดึงกระดาษ"
  quantity  Int      @default(1)
  unitPrice Decimal  @map("unit_price") @db.Decimal(12, 2)
  lineTotal Decimal  @map("line_total") @db.Decimal(12, 2) // quantity × unitPrice
  remark    String?  @db.VarChar(300)

  visit MaintenanceVisit @relation(fields: [visitId], references: [id], onDelete: Cascade)

  @@index([visitId])
  @@map("maintenance_parts")
}
```

ต้องเพิ่ม relation ฝั่ง `Asset` (`maintenanceVisits MaintenanceVisit[]`) และ
`Vendor` (`maintenanceVisits MaintenanceVisit[]`).

**Migration:** hand-write SQL แล้ว `migrate deploy` (repo นี้ `migrate dev` พังจาก
shadow-replay — ดู memory `broken-migration-history`). สร้างโฟลเดอร์ migration
ใหม่ + เขียน `migration.sql` เอง (CREATE TYPE 2 enum + CREATE TABLE 2 ตาราง + FK + index)

## 5. Server Actions (`src/lib/actions/maintenance-visits.ts`)

ทุก action `requireCap("repair:write")`; read ผ่าน `requireAuth`.
`partsCost`/`totalCost` คำนวณใหม่ทุกครั้งที่ parts เปลี่ยน (server เป็นเจ้าของเลข)

- `createMaintenanceVisit(input)` — สร้าง visit (assetId, visitDate, kind, vendor?)
  → gen `visitNo` (เช่น `MV-<ปีพศ>-<running>`) → status `open`
- `saveVisitSignature(visitId, dataUrl, technicianName)` — reuse กลไกจาก
  `repair-signature.ts`: อัป PNG เข้า Storage path `maintenance/<visitId>/signature-*.png`
  → เก็บ `signaturePath` + `signedAt = now` + `technicianName`; ลบไฟล์เก่าถ้าเซ็นซ้ำ
- `updateVisitDetails(visitId, { workSummary, laborCost, parts[] })` —
  replace parts ทั้งชุด (ลบเก่า สร้างใหม่ใน transaction), คำนวณ `lineTotal`,
  `partsCost = Σ lineTotal`, `totalCost = partsCost + laborCost`
- `completeMaintenanceVisit(visitId)` — status → `completed`
- `cancelMaintenanceVisit(visitId)` / `deleteMaintenanceVisit(visitId)` (soft-delete)

`revalidatePath` หน้า visit list, หน้า asset detail, รายงานที่เกี่ยวข้อง

## 6. UI

### 6.1 เมนู/หน้า list — "ช่างเข้าซ่อมบำรุง (on-site)"

หน้าใหม่ `src/app/(main)/maintenance/page.tsx` ใต้กลุ่มงานซ่อม:
- ตาราง visit: เลขที่ · เครื่อง · วันที่ · kind · ช่าง/ร้าน · ยอดรวม · สถานะ · เซ็นแล้ว?
- ฟิลเตอร์: สถานะ · kind · เครื่อง · ช่วงเวลา
- ปุ่ม "+ บันทึกการเข้าซ่อม"
- คลิกแถว → dialog รายละเอียด/แก้ไข

### 6.2 การ์ดในหน้าเครื่อง (asset detail) — เด่นสำหรับ Printer (14)

`src/app/(main)/assets/item/[assetId]/page.tsx` เพิ่มการ์ด "ประวัติช่างเข้าซ่อม"
+ ปุ่มสร้าง visit ผูกเครื่องนั้นทันที (แสดงเด่นเมื่อ category = 14)

### 6.3 Dialog

- **สร้าง (เฟส 1):** เลือกเครื่อง (autocomplete) · วันที่เข้า (default วันนี้) ·
  kind (ซ่อมเสีย / บำรุงตามรอบ) · บริษัท/ช่าง (ออปชัน) · **แผงเซ็น + ชื่อช่าง (ออปชัน)**
  → บันทึกได้แม้ยังไม่เซ็น (status `open`, แสดง badge "ยังไม่เซ็น")
- **ลงรายละเอียด (เฟส 2):** แสดงลายเซ็น+วันที่ (อ่านอย่างเดียว 🔒) ·
  workSummary · **ตารางอะไหล่** แถวละ [ชื่อ · จำนวน · ราคา/หน่วย · รวม] เพิ่ม/ลบแถว ·
  ค่าแรง · **ยอดรวมอัตโนมัติ** · ปุ่ม "เสร็จสิ้น"

reuse `SignaturePad` เดิม (mobile-first)

## 7. Integration — ค่าซ่อมสะสม (จุดสำคัญสุด)

รวม `MaintenanceVisit` (เฉพาะ `deletedAt = null`, `status != cancelled`) เข้ากับ
`repairTicket` ที่ **ทั้ง 3 จุด**:

1. **`reports/maintenance/page.tsx`** — เพิ่มค่า visit ต่อ asset:
   - `totalRepairCost += Σ visit.totalCost` (ทั้ง 2 kind)
   - `repairCount += count(visit ที่ kind = corrective)` เท่านั้น
   - `forecast` input รวม visit.totalCost (createdAt/visitDate) ด้วย
2. **`assets/item/[assetId]/page.tsx`** — `repairCostTotal += Σ visit.totalCost`
   → TCO ถูกต้อง; ข้อความ "ซ่อมมาแล้ว N ครั้ง" นับรวม corrective visit
3. **`lifecycle`** — ได้ผลอัตโนมัติผ่าน `repairCostTotal` ที่ป้อนเข้า `tco()`

> เพื่อลดจุดซ้ำ: ทำ helper รวม เช่น `getAssetRepairCostAggregate(assetId | assetIds)`
> คืน `{ totalCost, correctiveCount }` จาก **ทั้ง** repairTicket + maintenanceVisit
> ให้ทั้ง 3 จุดเรียกใช้ ตัวเดียวกัน (กัน logic เพี้ยนคนละแบบ)

## 8. รายงานงานซ่อมรวม (`repairs/report/page.tsx`)

ปรับให้ **union 2 แหล่ง** ต่อช่วงเวลา:
- แถวจาก `repairTicket` (ส่งซ่อม/เคลม) + แถวจาก `maintenanceVisit` (on-site)
- เพิ่มคอลัมน์ **ประเภท**: `ส่งซ่อม` · `เคลม` · `on-site ซ่อมเสีย` · `on-site บำรุงรักษา`
- KPI "ค่าซ่อมรวม" = ผลรวมทั้งสองแหล่ง; แยกจำนวนตามประเภทได้
- PDF spec รวมด้วย (คอลัมน์/แถวเดียวกัน)

## 9. Testing

- **หน่วย (pure):** คำนวณ `lineTotal`, `partsCost`, `totalCost`;
  `getAssetRepairCostAggregate` (corrective นับ frequency, preventive ไม่นับ,
  cost รวมทั้งคู่, ตัด cancelled/deleted ทิ้ง)
- **actions:** create → open; saveSignature เก็บ path+signedAt; updateDetails
  แทนที่ parts + คำนวณยอดถูก; complete/cancel เปลี่ยน status; requireCap กัน viewer
- **integration:** visit ที่มี cost ทำให้ค่าซ่อมสะสม/TCO ของ asset เพิ่มถูกต้อง
  และปรากฏในรายงานซ่อมช่วงเวลานั้น

## 10. ตั้งใจไม่ทำในเฟสแรก (YAGNI)

- FK `repairTicketId` ผูก visit เข้าใบซ่อม (รายงานรวมพอแล้ว)
- แนบไฟล์ (ใบเสร็จ/รูป) ต่อ visit — line items แทนใบเสร็จได้ระดับหนึ่ง เพิ่มทีหลังได้
- แจ้งเตือนรอบบำรุงถัดไป (`nextServiceDate`) — เพิ่มภายหลังถ้าต้องการ
