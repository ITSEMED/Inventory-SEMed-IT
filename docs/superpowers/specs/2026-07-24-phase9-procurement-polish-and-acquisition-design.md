# Phase 9 (procurement UX polish) + Phase 10 (acquisition source) — Design

วันที่: 2026-07-24
สืบเนื่องจากการทดสอบ Phase 8a จริง + คำถามเรื่องรายงานรับเข้า

ลำดับที่ตกลง: **ทำ Phase 9 (4 UI เล็ก ไม่แตะ DB) ก่อน → แล้วค่อย Phase 10 (มี migration)**

---

## Phase 9 — Procurement UX polish (ไม่แตะ schema)

### 9.1 สีสถานะรายการในหน้าติดตาม
- ไฟล์: `src/components/procurement/procurement-status-view.tsx`
- เดิม: `· {PROC_ITEM_TH[i.status]}` เป็นข้อความจาง
- ใหม่: badge สีชุดเดียวกับหน้า IT (`ITEM_CLASS` ใน request-items-panel):
  `pending`=sky · `awaiting_stock`=amber · `issued`=emerald · `cancelled`=muted
- ย้าย `ITEM_CLASS` ไปไว้ที่ `src/lib/procurement.ts` (หรือ export จาก request-items-panel) เพื่อใช้ร่วม ไม่ก๊อป

### 9.2 เปิดเคสใหม่ (reopen)
- action ใหม่ `reopenProcRequest(id): Promise<ActionResult>` ใน `procurement-requests.ts`
  - guard: เฉพาะ `rejected` / `cancelled`
  - set `status = "requested"`, `closedAt = null`, `resolutionNote = null`
  - audit "เปิดเคสใหม่ (จาก <เดิม>)"
- UI (procurement-inbox ticket dialog): เมื่อ `trowClosed && (rejected|cancelled)` → ปุ่ม **"เปิดเคสใหม่"** (มี confirm ผ่าน `confirmRun`)
- รายการที่ยัง `pending` ทำต่อได้เลย · รายการที่ `issued` ไม่แตะ

### 9.3 Kanban คอลัมน์ที่ 5 "ตีกลับ / ยกเลิก"
- ไฟล์: `src/lib/procurement.ts` (PROC_COLUMNS + procColumnOf) · `procurement-board.tsx`
- PROC_COLUMNS เพิ่ม `{ key: "rejected", label: "ตีกลับ / ยกเลิก", accent: "rose", hint: "ปิดเรื่อง (ไม่จ่าย)" }` ต่อท้าย (5 คอลัมน์)
- `procColumnOf`: `rejected` + `cancelled` → `"rejected"` · `issued` → `"issued"` (แยกจากกัน) · อื่น ๆ คงเดิม
- `ProcColumnKey` ได้ค่า `"rejected"` เพิ่ม
- board ACCENT: เพิ่ม `rose` (bar/dot/text/ring แบบ rose-500)
- drag-drop: หย่อนการ์ดลงคอลัมน์ `rejected` → เปิด ticket dialog (ให้กรอกเหตุผลตีกลับ ไม่ตีกลับเงียบ)

### 9.4 Kanban แยกบรรทัดต่ออุปกรณ์
- ไฟล์: `procurement-board.tsx` (บรรทัด ~144)
- เดิม: `items[0] ×qty +N`
- ใหม่: ลิสต์สูงสุด 3 รายการ `• {desc} ×{qty}` ต่อบรรทัด · เกิน → `+N รายการ`

**เกณฑ์เสร็จ Phase 9:** tsc 0 · tests ผ่าน · `next build` ผ่าน · หน้าติดตาม/บอร์ด/ticket ทำงานครบ · reopen ได้ · ไม่แตะ DB

---

## Phase 10 — Acquisition source (วิธีได้มา) + รายงานรับเข้า (มี migration)

### 10.1 Schema
```prisma
enum AcquisitionSource {
  purchase    // ซื้อ (จัดซื้อ — นำเข้าตรง หรือผ่านคำร้อง)
  from_stock  // แปลงจากวัสดุสิ้นเปลือง (ตัดสต็อก)
  donation    // รับบริจาค
  transfer    // โอนย้ายภายใน
}
model Asset { acquisitionSource AcquisitionSource? @map("acquisition_source") }
```

### 10.2 Migration + backfill (asset = ข้อมูลจริง → ตรวจเข้ม)
- คอลัมน์ nullable (additive) · สร้างด้วย `migrate diff --from-url` + ตัด drift + `migrate deploy` (migrate dev พังจาก [[broken-migration-history]])
- backfill: asset ที่ id อยู่ใน `stock_transactions.created_asset_id` → `from_stock` · ที่เหลือ (dateAdded not null) → `purchase` · legacy ที่เหลือ null ได้
- ตรวจ count asset ก่อน/หลัง เท่าเดิม + สุ่มดู from_stock ตรงกับที่แปลงจากคลังจริง

### 10.3 ตั้งค่าอัตโนมัติ
- `issueStockToInternal` → set asset.acquisitionSource = `from_stock`
- direct_asset จากคำร้อง (`createAsset` ใน issueRequestItem) → `purchase`
- `createAsset` รับ param `acquisitionSource` (default `purchase`)

### 10.4 ฟอร์มเพิ่มอุปกรณ์ + หน้ารายละเอียด
- add-asset form: dropdown **"วิธีได้มา"** = ซื้อ / บริจาค / โอนย้าย (default ซื้อ; `from_stock` ตั้งอัตโนมัติ ไม่ให้เลือกมือ)
- asset detail page: แสดง "วิธีได้มา"

### 10.5 รายงานครุภัณฑ์รับเข้า
- หน้าใหม่ `/reports/acquisitions` (ลิงก์จาก /reports)
- เลือกช่วง เดือน/ปี → asset ที่ `dateAdded` ในช่วง แยกกลุ่มตาม acquisitionSource
- สรุปจำนวน + มูลค่ารวมต่อกลุ่ม · Export Excel (คอลัมน์ วิธีได้มา)

**เกณฑ์เสร็จ Phase 10:** count asset ก่อน/หลัง backfill เท่าเดิม · asset ใหม่ทุกทางตั้ง source ถูก · รายงานแยกกลุ่มถูก export ได้ · tsc/tests/build ผ่าน
