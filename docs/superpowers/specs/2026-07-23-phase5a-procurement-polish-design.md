# เฟส 5a — Procurement polish (copy-link + toolbar + rows) — Design Spec

วันที่: 2026-07-23 · สถานะ: อนุมัติแล้ว (design) · ดู [[inventory-improvement-phases]]

## 1. บริบท (สำคัญ)
จาก scout: **kanban board + drag-drop + side-effect dialog ของ procurement มีอยู่และทำงานแล้ว** (`procurement-board.tsx`, toggle บอร์ด/รายการ, ลากไป issued เปิด dialog). อาการ "ลากไม่ได้" เดิม = เวอร์ชันเก่า → **ไม่ต้องทำ board ใหม่**. เฟสนี้ทำเฉพาะส่วนที่ขาดจริง (ข้อ 5 ที่เหลือ)

## 2. เป้าหมาย
1. **ปุ่มคัดลอกลิงก์ติดตาม** ใน procurement (ตอนนี้โชว์แค่ text) — route `/track-request/[token]`
2. **Toolbar: ค้นหา + chip นับสถานะ** (procurement ยังไม่มี; RQ มี) → กรอง list/board
3. **แถวรายการใส่รายละเอียดมากขึ้น** (ข้อ 5: "ใส่รายละเอียดได้มากกว่านี้")

## 3. ของเดิม (reuse)
- RQ `copyTrackLink` (`request-detail-dialog.tsx:33-40`): `navigator.clipboard.writeText(\`${window.location.origin}/track/${token}\`)` + `formatTrackToken` + icon Link2/Check + state linkCopied. **แต่ procurement ใช้ route `/track-request/` ไม่ใช่ `/track/`**
- RQ status count-chips (`requests-inbox.tsx:162-169`): chip นับต่อสถานะ, คลิกกรอง/คลิกซ้ำล้าง (`columnFilter`)
- `ProcRow` มีฟิลด์เยอะ (categoryLabel, vendorName, reason, poNumber, reporterPhone, ฯลฯ) + `PROC_STATUS_TH` labels

## 4. การออกแบบ

### 4.1 Copy tracking link (procurement-inbox.tsx)
- ใน ticket dialog ตรง `<Detail label="รหัสติดตาม" value={trow.trackToken} mono />` (~line 388) → เพิ่มปุ่มคัดลอก: state `linkCopied`; `copyProcTrackLink()` = `navigator.clipboard.writeText(\`${window.location.origin}/track-request/${trow.trackToken}\`)` (เฉพาะเมื่อมี token); ปุ่ม outline toggle Link2/Check + "คัดลอกลิงก์ติดตาม"/"คัดลอกแล้ว" (mirror RQ). import `formatTrackToken` แสดง token แบบ format

### 4.2 Toolbar search + status count-chips
- ใน `ProcurementInbox`: state `search` + `statusFilter` (`ProcurementStatus | "all"`)
- **นับต่อสถานะ** จาก `requests` (base, ก่อนกรอง) → chips: "ทั้งหมด (n)" + ต่อสถานะที่มีจริง (`PROC_STATUS_TH`) พร้อมจำนวน; คลิก = ตั้ง statusFilter, คลิกซ้ำ = "all"
- **search**: กรอง requestNo / reporterName / departmentName / itemDescription (lowercase includes)
- คำนวณ `filteredRows` = requests filter ด้วย search + statusFilter → ส่งเข้า **ทั้ง list table และ board** (แทน `rows` ตรงที่ render). วางแถบ chips + search ใน toolbar (แถวใต้ปุ่ม)

### 4.3 แถวรายการรายละเอียดเพิ่ม (list table)
- เพิ่มข้อมูลในคอลัมน์ที่มี (ไม่เพิ่มคอลัมน์ใหม่มาก): col อุปกรณ์ → เพิ่ม `categoryLabel` (ประเภท) + `reason` (เหตุผล) ถ้ามี; col ผู้ขอ → เพิ่ม `reporterPhone` ถ้ามี; ถ้า status=ordered/received → แสดง `poNumber`/`vendorName`. ใช้ text เล็ก muted ไม่ให้แถวสูงเกิน

## 5. เกณฑ์สำเร็จ
- [ ] procurement dialog มีปุ่มคัดลอกลิงก์ → คลิกได้ URL `/track-request/{token}` (ไม่ใช่ /track/)
- [ ] toolbar มี search + chip นับสถานะ กรอง list/board ได้
- [ ] แถวรายการแสดงรายละเอียดมากขึ้น (ประเภท/เหตุผล/PO ตามบริบท)
- [ ] board ยังลากได้เหมือนเดิม (ไม่ regression — filteredRows ส่งเข้า board ด้วย)
- [ ] typecheck ผ่าน

## 6. Non-goals / การทดสอบ
- ไม่แตะ board drag logic (ทำงานแล้ว), status actions, การสร้างคำขอ
- ไม่มี schema change; ไม่มี harness → gate = `npx tsc --noEmit` + manual (copy-link, search/filter, board ยังลากได้)
