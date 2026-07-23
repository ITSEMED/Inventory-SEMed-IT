# Phase 8a — คำขอเบิกหลายรายการต่อใบ + 4 ทางจ่ายของ

วันที่: 2026-07-23
หน้าเป้าหมาย: `/procurement` (คำขอเบิกอุปกรณ์) · `/procurement-request` (ฟอร์มพนักงาน) · `/track-request` (หน้าติดตาม)

## เป้าหมาย

1. **1 คำร้อง เบิกได้หลายชิ้น** ทั้งฝั่ง IT คีย์เองและฝั่งพนักงานกรอกออนไลน์
   โดย **flow เดิมไม่เปลี่ยนแม้แต่สถานะเดียว**
2. เห็นได้ในใบเดียวว่า **ชิ้นไหนจ่ายไปแล้ว ชิ้นไหนยังค้าง และค้างเพราะอะไร**
3. รองรับปลายทางที่ต่างกันของแต่ละชิ้น — ออกเลขครุภัณฑ์ / ส่งมอบลูกค้า / ของสิ้นเปลือง /
   **สร้างอุปกรณ์ตรงโดยไม่ผ่านคลัง** (ของที่ซื้อผ่านจัดซื้อโดยตรง เช่น เราเตอร์ของแผนกทะเบียน)

## ปัญหาที่แก้

- ฐานข้อมูลปัจจุบัน 1 ใบ = 1 รายการ (`itemDescription` / `quantity` / `stockItemId` เป็นเอกพจน์)
  ขอ 3 อย่างต้องเปิด 3 ใบ
- `issueFromRequest` เรียก `issueStockToInternal` **ตายตัว** → คำขอจ่ายให้ลูกค้าไม่ได้ ต้องไปทำที่หน้าคลังแยก
- `issueFromRequest` บังคับ *"ต้องเลือกรายการคลังที่จะจ่าย"* → ของที่ซื้อตรงจากจัดซื้อ (ไม่ผ่านคลัง)
  เดินใน flow ไม่ได้เลย ต้องเลี่ยงไปลง asset ตรงที่หน้าอุปกรณ์ ทำให้ไม่เหลือร่องรอยว่าซื้อเพราะใครขอ
- dialog "เบิก" เขียนแยกกัน 2 ที่ ([stock-row-actions](../../../src/components/stock/stock-row-actions.tsx) กับ
  [procurement-inbox](<../../../src/app/(main)/procurement/procurement-inbox.tsx>)) ได้ความสามารถกันคนละครึ่ง —
  หน้าคลังมีโหมดลูกค้า+PDPA แต่ไม่มี "รับเข้าก่อนจ่าย" · หน้าคำขอมีตรงกันข้าม

## ขอบเขต

**ทำ:** schema + backfill · actions ระดับรายการ · dialog จ่าย 4 ทาง · ฟอร์มหลายรายการทั้ง 2 ฝั่ง ·
หน้าติดตาม / บอร์ด / inbox / รายงาน / หน้าคลัง อ่านจากตารางลูก · ยุบ dialog เบิกเป็นตัวเดียว

**ไม่ทำ:**
- ไม่แตะสถานะ 8 ค่าของใบ (`PROC_STATUS_TH`, `PROC_STEPS`, `PROC_COLUMNS`, `procColumnOf` คงเดิมทุกบรรทัด)
- ไม่แตะ `verifyRequest` / `approveRequest` / `setProcStatus` / `markOrdered` / `rejectRequest` / `cancelRequest`
- ไม่ทำหน้าตา compact rows ตาม handoff — อยู่ใน **Phase 8b** (ต้องรอ 8a เสร็จเพราะช่อง "อุปกรณ์" ต้องมีหลายชิปจริงก่อน)
- ไม่ลบคอลัมน์เดิมบนใบในรอบนี้ (ลบใน migration แยกทีหลัง)

---

## 1. โมเดลข้อมูล

### ตารางใหม่

```prisma
enum ProcurementItemStatus {
  pending         // รอจ่าย — ของพร้อม รอ IT ดำเนินการ
  awaiting_stock  // รอของเข้า — ของหมด / ต้องสั่งก่อน
  issued          // จ่ายแล้ว
  cancelled       // ตัดออกจากใบ
}

model ProcurementRequestItem {
  id                 Int      @id @default(autoincrement())
  requestId          Int      @map("request_id")
  lineNo             Int      @map("line_no")

  itemDescription    String   @map("item_description")
  stockItemId        Int?     @map("stock_item_id")    // null = พิมพ์ชื่อเอง (นอกคลัง)
  quantity           Int      @default(1)
  categoryId         Int?     @map("category_id")      // หมวด asset ที่จะสร้างตอนจ่าย
  requestKind        String   @default("new") @map("request_kind") @db.VarChar(20)
  oldAssetId         Int?     @map("old_asset_id")

  status             ProcurementItemStatus @default(pending)
  issueMode          String?   @map("issue_mode") @db.VarChar(20)  // internal | customer | consumable | direct_asset
  createdStockItemId Int?      @map("created_stock_item_id")
  createdAssetId     Int?      @map("created_asset_id")
  issuedAt           DateTime? @map("issued_at")
  issuedByEmail      String?   @map("issued_by_email") @db.VarChar(120)
  resolutionNote     String?   @map("resolution_note")

  createdAt          DateTime @default(now()) @map("created_at")
  updatedAt          DateTime @updatedAt @map("updated_at")

  request    ProcurementRequest @relation(fields: [requestId], references: [id], onDelete: Cascade)
  stockItem  StockItem?         @relation(fields: [stockItemId], references: [id])
  category   AssetCategory?     @relation(fields: [categoryId], references: [id])
  oldAsset   Asset?             @relation("ProcItemOldAsset", fields: [oldAssetId], references: [id])
  createdAsset Asset?           @relation("ProcItemCreatedAsset", fields: [createdAssetId], references: [id])

  @@unique([requestId, lineNo])
  @@index([status])
  @@map("procurement_request_items")
}
```

`requestKind` และ `oldAssetId` อยู่ที่ **รายการ** ไม่ใช่ที่ใบ เพราะ "ทดแทนของเสีย" เป็นเรื่องของชิ้น —
ใบเดียวอาจมีทั้งของใหม่และของทดแทนปนกัน

### ยังอยู่ที่ใบ ไม่เปลี่ยน

`requestNo` · `source` · `trackToken` · ผู้ขอ (`reporterName` / `reporterPhone` / `requesterEmployeeId`) ·
`departmentId` · `neededByDate` · `reason` · `priority` · `attachments` · **`status` 8 ค่าเดิม** ·
`verifiedByEmail/At/Note` · `approvedByEmail/At/Note` · `poNumber` / `vendorName` / `orderedAt` ·
`resolutionNote` · `closedAt` · `deletedAt` · `ipAddress`

### กติกาปิดใบอัตโนมัติ

หลังจ่ายหรือตัดรายการทุกครั้ง ตรวจรายการทั้งใบแล้ว:

| เงื่อนไข | ผล |
|---|---|
| ทุกรายการเป็น `issued` หรือ `cancelled` **และมีอย่างน้อย 1 `issued`** | ใบ → `issued` + `closedAt = now()` |
| ทุกรายการเป็น `cancelled` | ใบ → `cancelled` + `closedAt = now()` |
| ยังมี `pending` หรือ `awaiting_stock` เหลือ | ใบคงสถานะเดิม |
| ใบไม่มีรายการเลย | ใบคงสถานะเดิม |

เขียนเป็นฟังก์ชันบริสุทธิ์ `rollupRequestStatus(items)` ใน `src/lib/procurement.ts` เพื่อเทสต์ได้

### Migration + backfill (ครั้งเดียว 3 ขั้น)

1. สร้างตาราง `procurement_request_items` + enum `ProcurementItemStatus`
2. **backfill** — ทุกใบที่มีอยู่สร้างรายการลูก 1 แถว `lineNo = 1` คัดลอก
   `itemDescription` / `stockItemId` / `quantity` / `categoryId` / `requestKind` / `oldAssetId` /
   `createdStockItemId` / `createdAssetId` ครบทุกช่อง
   สถานะลูกแปลงจากสถานะใบ: `issued` → `issued` · `rejected`/`cancelled` → `cancelled` · อื่น ๆ → `pending`
   `issueMode` ของแถวที่ `issued` ตั้งเป็น `internal` (ของเดิมจ่ายทางนี้ทางเดียว)
3. เปลี่ยนคอลัมน์เดิมบนใบ (`item_description` ฯลฯ) เป็น **nullable แต่ยังไม่ลบ**

โค้ดทั้งหมดเลิกอ่านคอลัมน์เดิมตั้งแต่รอบนี้ — ถ้า backfill พลาดจะเห็นทันทีว่าข้อมูลหาย ไม่ใช่ค่อย ๆ เพี้ยน
คอลัมน์เดิมเก็บไว้เป็นตาข่ายกันพลาด 1 รอบปล่อย แล้วลบใน migration แยก

**ตรวจก่อน deploy:** รันบน dev แล้วเทียบ `count(procurement_requests)` = `count(procurement_request_items)`
และสุ่มเทียบ 5 ใบว่าชื่อของ / จำนวน / สถานะ / `createdAssetId` ตรงกับเดิม

---

## 2. Server actions

| action | เปลี่ยนอะไร |
|---|---|
| `createProcurementRequest` | รับ `items: ProcItemInput[]` (อย่างน้อย 1) แทนรายการเดี่ยว |
| `POST /api/procurement-request` | รับ `items[]` · validate ทุกแถว · Discord ข้อความเดียวลิสต์ทุกรายการ |
| **`issueRequestItem(itemId, input)`** *(ใหม่ — แทน `issueFromRequest`)* | จ่าย 1 รายการตาม `issueMode` 4 แบบ · ผูก `createdAssetId` / `createdStockItemId` กลับที่รายการ · เรียก `rollupRequestStatus` |
| **`cancelRequestItem(itemId, reason)`** *(ใหม่)* | ตัดรายการออกพร้อมเหตุผล · เรียก `rollupRequestStatus` |
| **`addRequestItem(requestId, input)` / `updateRequestItem(itemId, input)`** *(ใหม่)* | IT แก้/เพิ่มรายการได้ตราบใดที่ใบยังไม่ปิด · ห้ามแก้รายการที่ `issued` แล้ว |
| **`receiveItemToStock(itemId, input)`** *(แทน `receiveToStock`)* | รับเข้าคลังระดับรายการ (แต่ละชิ้นผูกคลังคนละรายการ) |
| `verify` / `approve` / `setProcStatus` / `markOrdered` / `reject` / `cancel` | **ไม่แตะ** |

- ทุก action ยังผ่าน `requireCap("procurement:write")` + `auditReq` ต่อ 1 การกระทำ
- ข้อความ audit ระบุเลขบรรทัด เช่น `จ่ายรายการ #2 (Flashdrive ×1) → 11041234`
- `issueRequestItem` แต่ละโหมด:

| `issueMode` | เรียกอะไร | ผลลัพธ์ |
|---|---|---|
| `internal` | `issueStockToInternal` | ตัดคลัง + สร้าง asset ผูกผู้รับ → `createdAssetId` |
| `customer` | `issueStockToCustomer` | ตัดคลัง ไม่มี asset + บันทึก `recipientOrg` / `dataCategory` / ผู้อนุมัติ (PDPA) |
| `consumable` | `issueStock` | ตัดคลังอย่างเดียว |
| `direct_asset` | `createAsset` (+ `updateComputerSpec` / `updateNetworkDetail` ฯลฯ ตามหมวด) | สร้าง asset ตรง ไม่แตะคลัง → `createdAssetId` |

### ยุบ dialog เบิกเป็นตัวเดียว

แยก **ส่วนฟอร์ม** ออกจาก `stock-row-actions.tsx` เป็น `src/components/stock/issue-stock-form.tsx`
ถือ state + validate ทั้งหมด แต่ **ไม่เรียก action เอง** — คืน payload ให้ผู้เรียกตัดสินใจ

- หน้าคลังกด "เบิก" → `issueStockToInternal` / `issueStockToCustomer` (ได้ "รับเข้าก่อนจ่าย" เพิ่มมา)
- หน้าคำขอกด "จ่าย" → `issueRequestItem` (ได้โหมดลูกค้า + PDPA เพิ่มมา)

---

## 3. UX ของ dialog "จ่ายรายการ"

หลักคือ **ไม่ให้ต้องจำ** — ระบบเลือกทางให้ก่อน แล้วค่อยให้แก้

```
┌ จ่ายรายการ · PR-20260723-0004 · จ่ายแล้ว 1/3 ────────────────┐
│  💾  Flashdrive × 1                                          │
│                                                              │
│  วิธีจ่าย   จ่ายให้พนักงาน (ออกเลขครุภัณฑ์)     [เปลี่ยน ▾]  │
│  ──────────────────────────────────────────────────────────  │
│  ผู้รับ [ค้นหาพนักงาน…]   แผนก [ทะเบียน ▾]  อาคาร [115 ▾]   │
│  S/N   [____]            ผู้อนุมัติ [รัชชานนท์ … ▾]          │
│                                          [ยกเลิก] [ยืนยันจ่าย]│
└──────────────────────────────────────────────────────────────┘
```

`suggestIssueMode(item, stock)` — ฟังก์ชันบริสุทธิ์ เลือกทางตั้งต้น:

| ข้อมูลของรายการ | เสนอ |
|---|---|
| ผูกคลัง + `canConvertToAsset = true` + มีของพอ | `internal` |
| ผูกคลัง + `canConvertToAsset = false` | `consumable` |
| ผูกคลัง + ของไม่พอ | `internal` + เตือน *"คงเหลือ 0 จาก 2"* |
| ไม่ได้ผูกคลัง (พิมพ์ชื่อเอง) | `direct_asset` |

กด **"เปลี่ยน"** จึงกาง 4 ตัวเลือก แต่ละอันมีคำอธิบายบรรทัดเดียว
ตัวที่ไม่แนะนำ **จางลงแต่ยังเลือกได้** พร้อมเหตุผลกำกับ เช่น *"ของนี้ไม่ได้ตั้งค่าให้ออกเลขครุภัณฑ์"*
— บอกว่าทำไมถึงไม่แนะนำ ไม่ใช่ปิดกั้นเงียบ ๆ

### ฟอร์ม "สร้างเป็นอุปกรณ์เลย (ไม่ผ่านคลัง)" — ฟอร์มสั้น

```
หมวด [13 · อุปกรณ์เครือข่าย ▾]     เลขครุภัณฑ์ [11130012]   ← เติมอัตโนมัติ แก้ได้
ยี่ห้อ/รุ่น [_______]  S/N [_______]
ผู้ใช้ [ค้นหาพนักงาน…]  แผนก [ทะเบียน ▾]  อาคาร [115 ▾]
วันหมดประกัน [__/__/__]  ราคา [_____]  ผู้ขาย [เติมจากใบ]
```

- เลขครุภัณฑ์จาก `nextAssetId(categoryCode)` = **เลขถัดจากล่าสุดของหมวดนั้น** และ
  **คำนวณใหม่ทันทีเมื่อเปลี่ยนหมวด**
- หมวดตั้งต้นจาก `categoryId` ของรายการ · ผู้ขายตั้งต้นจาก `vendorName` ของใบ
- `quantity > 1` → สร้างเลขต่อเนื่อง N ชิ้น พร้อมช่อง S/N รายชิ้น (แพทเทิร์น `IssueExtras` เดิม)
- เสร็จแล้ว toast *"สร้าง 11130012 แล้ว"* + ลิงก์ **"กรอกสเปคเพิ่ม"** ไปหน้าอุปกรณ์
  โดย **ยังอยู่ที่หน้าคำขอ** เพื่อจ่ายรายการที่เหลือต่อได้

### กติกา

- **จ่ายเต็มจำนวนของรายการเสมอ** — ถ้าต้องจ่ายบางส่วน ให้แก้จำนวนในรายการแล้วเพิ่มอีกรายการ
  (ตรงไปตรงมากว่าการมี "ยอดคงค้าง" ซ่อนอยู่)
- ของในคลังไม่พอ → เตือนพร้อม 2 ทาง: **รับเข้าก่อน N ชิ้นแล้วจ่าย** หรือ
  **ตั้งรายการเป็น `awaiting_stock`** แล้วไปจ่ายรายการอื่นต่อ
- รายการที่ `issued` แล้ว แก้ไม่ได้และลบไม่ได้ (ถ้าจ่ายผิดต้องคืนของที่หน้าอุปกรณ์/คลัง)

---

## 4. ฟอร์มกรอกหลายรายการ

### IT คีย์เอง (dialog ในหน้าคำขอ)

ส่วนหัวกรอกครั้งเดียว: ผู้ขอ / แผนก / วันที่ต้องการ / ความเร่งด่วน / เหตุผล
แล้วตามด้วยรายการซ้ำได้:

```
รายการที่ขอ
 1  [🔍 เลือกจากคลัง หรือพิมพ์ชื่อเอง…]  จำนวน [2]  [เบิกใหม่ ▾]        หมวด [04 ▾]   [🗑]
 2  [🔍 …]                              จำนวน [1]  [ทดแทนของเสีย ▾]  ของเก่า [🔍 11001005]  [🗑]
                                                                          [+ เพิ่มรายการ]
```

- ใช้ `StockItemPicker` เดิมต่อแถว (เลือกจากคลังหรือพิมพ์ชื่อเองได้เหมือนเดิม)
- เลือก "ทดแทนของเสีย/ของหาย" → ช่องค้นหาอุปกรณ์เดิมโผล่เฉพาะแถวนั้น
- ต้องมีอย่างน้อย 1 รายการ (ลบแถวสุดท้ายไม่ได้)

### ฟอร์มพนักงาน (`/procurement-request`)

โครงเดียวกัน แต่ตัดสิ่งที่พนักงานไม่ต้องรู้: **ไม่มีช่อง "หมวด"** (IT ตั้งตอนจ่าย) ·
จำกัด 10 รายการต่อใบ · ปุ่มเขียนชัดว่า *"+ เพิ่มรายการ (ขอหลายอย่างในใบเดียวได้)"*

### Validation (ใช้ร่วมทั้ง 2 ฝั่ง)

- อย่างน้อย 1 รายการ · ทุกแถวต้องมีชื่อของ · `quantity >= 1`
- แถวที่เป็น "ทดแทนของเสีย/ของหาย" ไม่บังคับต้องระบุของเก่า (IT เลือกตอนจ่ายได้)

---

## 5. หน้าอื่นที่กระทบ

| หน้า | เปลี่ยนอะไร |
|---|---|
| [หน้าติดตามของผู้ขอ](../../../src/components/procurement/procurement-status-view.tsx) | แสดงทุกรายการพร้อมสถานะรายชิ้น + เลขครุภัณฑ์ที่ได้ · stepper ของใบคงเดิม |
| [กระดาน kanban](<../../../src/app/(main)/procurement/procurement-board.tsx>) | การ์ดโชว์ชิปแรก + `+N` · คอลัมน์/สถานะไม่เปลี่ยน |
| [inbox](<../../../src/app/(main)/procurement/procurement-inbox.tsx>) | แถวโชว์ชิปแรก + `+N` + ตัวเลข "จ่ายแล้ว 2/3" · รายละเอียดในใบแสดงทุกรายการพร้อมปุ่มจ่าย/ตัดออกรายชิ้น |
| [รายงาน](<../../../src/app/(main)/reports/page.tsx>) · [หน้ารายการคลัง](<../../../src/app/(main)/stock/[id]/page.tsx>) | เปลี่ยนไปอ่านจากตารางลูก |
| Discord notify | ข้อความเดียว ลิสต์ทุกรายการ |
| ค้นหาในหน้าคำขอ | ค้นเจอจากชื่อของ **ทุกรายการ** ในใบ ไม่ใช่แค่รายการแรก |

`procurement-inbox.tsx` ตอนนี้ 578 บรรทัดและจะโตขึ้นอีก — แยก dialog ออกเป็นไฟล์ย่อยระหว่างทาง
(อย่างน้อย: dialog สร้างคำขอ, dialog จ่ายรายการ, แผงรายการในใบ)

---

## 6. ทดสอบ

ตรรกะบริสุทธิ์อยู่ใน `src/lib/procurement.ts` (ไฟล์เดิม ไม่ใช่ server action) → `procurement.test.ts`:

- `rollupRequestStatus(items)` — ทุกอันจ่าย → `issued` · ผสมจ่าย+ตัดออก → `issued` ·
  ตัดออกล้วน → `cancelled` · มี `pending` เหลือ → คงเดิม · มี `awaiting_stock` เหลือ → คงเดิม · ใบว่าง → คงเดิม
- `suggestIssueMode(item, stock)` — ครบทั้ง 4 ทาง รวมกรณีของหมด และกรณีไม่ผูกคลัง
- `nextLineNo(items)` — เลขบรรทัดไม่ซ้ำแม้ลบตรงกลางแล้วเพิ่มใหม่
- `validateItems(items)` — ปฏิเสธรายการว่าง / จำนวน 0 / ไม่มีชื่อของ

UI และ migration ตรวจด้วยมือตามเกณฑ์ข้างล่าง

---

## 7. ลำดับส่งของ

1. schema + backfill — **หยุดตรวจตัวเลขก่อนไปต่อ**
2. actions: `issueRequestItem` / `cancelRequestItem` / `addRequestItem` / `updateRequestItem` /
   `receiveItemToStock` + แยก `IssueStockForm`
3. dialog จ่าย 4 ทาง + ฟอร์มสร้างอุปกรณ์สั้น
4. ฟอร์ม IT หลายรายการ
5. ฟอร์มพนักงาน + API + Discord
6. หน้าติดตาม / บอร์ด / inbox / รายงาน / หน้าคลัง

## เกณฑ์ว่าเสร็จ

1. `npm test` · `npm run lint` · `npx tsc --noEmit` ผ่านทั้งหมด
2. `count(procurement_requests)` = `count(procurement_request_items)` หลัง backfill และสุ่มเทียบ 5 ใบตรงกับเดิม
3. ใบเก่าทุกใบเปิดดูได้ปกติ ข้อมูลครบ สถานะเดิม ไม่มีใบไหนกลายเป็นว่าง
4. IT สร้างคำขอที่มี 3 รายการได้ · พนักงานกรอกฟอร์มหลายรายการได้ · Discord แจ้งครบทุกรายการ
5. จ่ายทีละรายการได้ · ใบแสดง "จ่ายแล้ว 2/3" · จ่ายครบแล้วใบปิดเป็น `issued` อัตโนมัติ
6. จ่ายได้ครบทั้ง 4 ทาง — โดยเฉพาะ **direct_asset** ที่ออกเลขถัดจากล่าสุดของหมวดนั้นถูกต้อง
   และเปลี่ยนหมวดแล้วเลขคำนวณใหม่
7. ตัดรายการออกได้พร้อมเหตุผล · ตัดออกครบทุกรายการ → ใบเป็น `cancelled`
8. หน้าติดตามของผู้ขอเห็นสถานะรายชิ้นครบ
9. dialog "เบิก" หน้าคลังยังทำงานเหมือนเดิม + มี "รับเข้าก่อนจ่าย" เพิ่มมา
10. flow เดิม (ตรวจของชำรุด → รอสั่งของ → ปิด), บอร์ด kanban, และรายงาน ทำงานเหมือนเดิม
