# นับสต็อกของสิ้นเปลืองเป็นรอบ (Cycle Count) — Design

## บริบท

ระบบมี `StockItem`/`StockTransaction` (`src/lib/actions/stock.ts`) เป็นบัญชีรับ/จ่ายของสิ้นเปลือง
พร้อมกันสต็อกติดลบด้วย atomic decrement แล้ว แต่ถ้ายอดในระบบ (`onHand`) กับของจริงบนชั้นคลาดกัน
(นับผิด/ของหาย/ลืมบันทึกธุรกรรม) วิธีแก้ตอนนี้มีแค่ `adjustStock()` — ตั้งยอดใหม่ตรง ๆ ทีละชิ้น มือเปล่า
ไม่มี workflow นับเป็นรอบ ไม่มีหลักฐานว่าใครนับ นับตอนไหน นับได้เท่าไหร่ก่อนปรับ

ระบบมี **`StocktakeSession`/`StocktakeScan`** อยู่แล้ว แต่ใช้ตรวจสอบ **ตำแหน่ง (location)** ของ
`Asset` เท่านั้น (สแกน asset ทีละชิ้น เทียบ location เดิม/ใหม่) ไม่เกี่ยวกับ **จำนวน** ของ `StockItem`
เลย — โมดูลนี้เป็นฟีเจอร์คู่ขนานใหม่ที่ยืมแนวคิด (session + append-only log + ยืนยันก่อนเขียนจริง)
มาจากของเดิม แต่โครงสร้างข้อมูลคนละชุด

## ขอบเขต (ยืนยันกับผู้ใช้แล้ว)

- **รูปแบบ:** นับแบบ cycle count — เปิดรอบเฉพาะจุด/หมวดเมื่อไหร่ก็ได้ ไม่ใช่รอบใหญ่นับทั้งคลังทีเดียว
- **ขอบเขตต่อรอบ:** เลือกได้แค่ "หมวดสินค้า" (`AssetCategory`) เดียวต่อ 1 รอบ
- **ตอนนับ:** เห็นยอดระบบ (`onHand`) ตลอดเวลา ไม่ทำ blind count
- **ส่วนต่าง:** บันทึกไว้ก่อนเสมอ ต้องกดยืนยันแยกต่างหากจึงจะเขียนปรับยอดจริงลง `StockTransaction`
- **คนยืนยัน:** เป็นคนเดียวกับคนนับได้ ไม่บังคับแยกคน (ไม่ทำ segregation of duties)
- **วิธีกรอกจำนวน:** สแกนบาร์โค้ดเลือกรายการ + พิมพ์จำนวนที่นับได้เอง (ไม่รองรับกล้องนับอัตโนมัติ)
- **ปิดรอบ:** ปิดได้เสมอ แม้ยังมีชิ้นที่ยังไม่ได้นับ หรือนับแล้วแต่ยังไม่กดยืนยันปรับยอด — ของที่ค้างก็ปล่อยไว้
  (ไม่บังคับต้องเคลียร์ให้ครบก่อนปิด เหมือน `StocktakeSession` เดิม)

**ไม่ทำ:**
- ไม่ทำ blind count (แสดง onHand ตลอด ตามที่ยืนยันแล้ว)
- ไม่บังคับ approval แยกจากคนนับ (ยืนยันแล้วว่าคนเดียวกันทำได้ทั้งหมด)
- ไม่แตะ workflow เบิกตรง/ขอเบิก-อนุมัติที่มีอยู่แล้ว (`/stock`, `/procurement`) — ฟีเจอร์นี้แก้เฉพาะเรื่อง
  "นับของจริงเทียบยอดระบบ" เท่านั้น
- ไม่รองรับนับข้ามหมวดในรอบเดียว, ไม่มีตารางเก็บ "รายชื่อของที่ต้องนับ" แบบ snapshot ตอนเปิดรอบ
  (ดึงรายการสดจาก `StockItem` ที่ `isActive` ในหมวดนั้นทุกครั้งที่เข้าดู)

## Data Model

เพิ่มใน `prisma/schema.prisma`:

```prisma
model StockCountSession {
  id            Int       @id @default(autoincrement())
  categoryId    Int       @map("category_id")
  status        StockCountStatus @default(open)
  openedByEmail String?   @map("opened_by_email")
  openedAt      DateTime  @default(now()) @map("opened_at")
  closedByEmail String?   @map("closed_by_email")
  closedAt      DateTime? @map("closed_at")
  notes         String?

  category AssetCategory @relation(fields: [categoryId], references: [id])
  lines    StockCountLine[]

  @@index([categoryId])
  @@index([status])
  @@map("stock_count_sessions")
}

enum StockCountStatus {
  open
  closed
}

/// 1 แถวต่อ "การนับ 1 ครั้ง" ต่อ 1 StockItem — append-only เหมือน StocktakeScan
/// เพื่อสืบย้อนได้ว่านับกี่ครั้ง ใครนับ เวลาไหน (นับซ้ำในรอบเดียวกันไม่ทับของเก่า)
model StockCountLine {
  id              Int       @id @default(autoincrement())
  sessionId       Int       @map("session_id")
  stockItemId     Int       @map("stock_item_id")
  systemOnHand    Int       @map("system_on_hand")   // snapshot ยอดระบบ ณ ตอนนับ (ไว้โชว์ประวัติ)
  countedQty      Int       @map("counted_qty")
  method          String    @db.VarChar(10)          // "scan" | "list"
  countedByEmail  String?   @map("counted_by_email")
  countedAt       DateTime  @default(now()) @map("counted_at")

  /// ยืนยันปรับยอดแล้วหรือยัง — เช็คยอดระบบ "สด" อีกรอบตอนกดยืนยัน ไม่ใช้ systemOnHand ที่ snapshot ไว้
  /// (กันเคสมีคนจ่าย/รับของแทรกระหว่างนับกับตอนยืนยัน)
  confirmed         Boolean   @default(false)
  confirmedByEmail  String?   @map("confirmed_by_email")
  confirmedAt       DateTime? @map("confirmed_at")
  /// transaction (type=adjust) ที่เกิดจากการยืนยันแถวนี้ — null ถ้ายอดตรงอยู่แล้วไม่ต้องปรับ
  adjustTxnId       Int?      @unique @map("adjust_txn_id")

  session   StockCountSession @relation(fields: [sessionId], references: [id], onDelete: Cascade)
  stockItem StockItem         @relation(fields: [stockItemId], references: [id])
  adjustTxn StockTransaction? @relation(fields: [adjustTxnId], references: [id])

  @@index([sessionId])
  @@index([stockItemId])
  @@map("stock_count_lines")
}
```

**หมายเหตุตอน implement:** ต้องเพิ่ม back-relation field ให้ 3 โมเดลที่ถูกอ้างถึง (ตาม pattern เดียวกับ
`AssetMovement.stocktakeScan` ที่มีอยู่แล้ว) — `AssetCategory.stockCountSessions
StockCountSession[]`, `StockItem.stockCountLines StockCountLine[]`,
`StockTransaction.stockCountLine StockCountLine?` — ไม่งั้น `prisma validate` จะ error

## Server Actions (`src/lib/actions/stock-count.ts` ใหม่)

ทุกฟังก์ชัน gate ด้วย `requireCap` เหมือนของเดิมใน `stock.ts`:

- `openCountSession(categoryId, notes?)` — สร้าง `StockCountSession` สถานะ `open`
- `getCountSessionDetail(sessionId)` — ดึงรายการ `StockItem` ที่ `isActive` ในหมวดนั้น **สดทุกครั้ง**
  (ไม่ผูกกับ snapshot ตอนเปิดรอบ) พร้อม join แถวนับล่าสุดต่อชิ้น (ถ้ามี) เพื่อโชว์สถานะ:
  ยังไม่นับ / ตรง / รอยืนยัน / ยืนยันแล้ว
- `recordCount(sessionId, stockItemId, countedQty, method)` — insert `StockCountLine` ใหม่เสมอ
  (append-only), `systemOnHand` = `StockItem.onHand` ปัจจุบัน ณ ตอนนั้น
- `confirmCountLine(lineId)` — อ่านยอดระบบสดอีกครั้ง ถ้าต่างจาก `countedQty` → เรียก `adjustStock()`
  เดิมตั้งยอดเป็น `countedQty` (note อ้างอิงเลขรอบนับ) แล้ว mark `confirmed=true` + ผูก `adjustTxnId`;
  ถ้ายอดตรงพอดีอยู่แล้ว mark `confirmed=true` โดยไม่เรียก `adjustStock()` (ไม่มี `adjustTxnId`)
- `closeCountSession(sessionId)` — ปิดรอบได้ทันที ไม่เช็คว่านับ/ยืนยันครบหรือยัง

## UI

- **`/stock/count`** — รายการรอบนับทั้งหมด (เปิด/ปิด), ปุ่ม "เปิดรอบนับใหม่" → เลือกหมวดสินค้า
- **`/stock/count/[sessionId]`** — หน้าสรุปรอบ: ตารางสินค้าทั้งหมดในหมวดนั้น พร้อมยอดระบบ, ยอดนับล่าสุด,
  ส่วนต่าง, สถานะ — กดยืนยันปรับยอดทีละแถวจากตารางนี้ได้เลย, ปุ่มปิดรอบ
- **`/stock/count/[sessionId]/entry`** — หน้าจอเดินนับ (เน้นมือถือ เหมือน `/stocktake/[sessionId]/count`):
  ปุ่มสแกนบาร์โค้ด (reuse `BarcodeScanner`/`StockScanButton` pattern) หรือค้นชื่อจากลิสต์ในหมวดนั้น
  → เจอรายการ โชว์ยอดระบบ → กรอกจำนวนที่นับได้จริง → บันทึก แล้ววนไปชิ้นถัดไป

## Edge Cases

- **สแกนไม่เจอในระบบเลย** → แจ้ง "ไม่พบรายการนี้ในระบบ" ไม่บันทึกอะไร
- **สแกนเจอ แต่คนละหมวดกับที่เปิดรอบไว้** → แจ้ง "รายการนี้อยู่หมวดอื่น ไม่ใช่หมวดที่กำลังนับ" ไม่ให้บันทึก
- **นับซ้ำชิ้นเดิมในรอบเดียวกัน** → insert แถวใหม่ทุกครั้ง ไม่ทับของเก่า, หน้าสรุปใช้ "แถวล่าสุด" ตัดสินใจ
  ยืนยัน แต่ดูประวัติการนับก่อนหน้าได้
- **ยอดนับตรงกับระบบพอดี** → ยังบันทึกแถวไว้เป็นหลักฐานว่านับแล้ว แต่กดยืนยันแล้วไม่มี `adjustTxnId`
- **มีสินค้าใหม่เพิ่มเข้าหมวดหลังเปิดรอบ** → โผล่ในหน้าสรุปให้นับด้วยอัตโนมัติ (query สด ไม่ fix รายชื่อ)
- **ปิดรอบทั้งที่ยังมีค้าง** → ปิดได้ตามปกติ ของที่ยังไม่นับ/ยังไม่ยืนยันถูกปล่อยไว้ ไม่มีการบังคับ
