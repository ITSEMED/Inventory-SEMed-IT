# ออกแบบใหม่: หน้า "คำร้องแจ้งปัญหา" มุมมองรายการ (`/repairs/requests`)

วันที่: 2026-08-01

## บริบทและเป้าหมาย

หน้า `/repairs/requests` (`RepairRequestsPage` → `RequestsInbox`) ตอนนี้มี 2 มุมมอง: **บอร์ด** (Kanban ลากการ์ด) และ **รายการ** (ตารางเต็มความกว้าง คลิกแถวแล้ว "เปลี่ยนหน้า" ไปที่ `/repairs/requests/[requestId]`)

ผู้ใช้เสนอดีไซน์อ้างอิงจากภาพ mockup แบบ ticket/helpdesk (Zendesk-style): แถบสถิติด้านบน + list ซ้าย + panel รายละเอียดค้างขวาแบบไม่เปลี่ยนหน้า พร้อม workflow stepper และ SLA countdown ที่ชัดเจนกว่าตารางปัจจุบัน

เป้าหมาย: เปลี่ยนมุมมอง **"รายการ"** เท่านั้น จาก full-width table → **master-detail** (list ซ้าย + panel รายละเอียดขวา แบบ sticky ไม่เปลี่ยน URL) ให้เจ้าหน้าที่ไล่ดู/จัดการคำร้องได้เร็วขึ้นโดยไม่ต้องสลับหน้าไปมา

ดีไซน์นี้ผ่านการทำ mockup (HTML/CSS/JS แบบ static) และวนตรวจสอบกับผู้ใช้หลายรอบแล้ว — เอกสารนี้สรุปผลลัพธ์สุดท้ายเป็น spec สำหรับ implement จริง

## ขอบเขต

**อยู่ในขอบเขต**

- มุมมอง **"รายการ"** ของ `/repairs/requests` เปลี่ยนเป็น master-detail (2 คอลัมน์)
- แถบสถิติสรุปด้านบน (ทั้งหมด/ใหม่/กำลังตรวจสอบ/รอข้อมูลผู้แจ้ง/ส่งซ่อมอยู่/เกิน SLA) คลิกกรองได้
- ตารางรายการซ้าย: คอลัมน์ เลขที่งาน(+เวลา) / อาการ-รายละเอียด / แผนก-สถานที่ / ผู้แจ้ง / ความสำคัญ / สถานะ / SLA คงเหลือ
- Pagination ฝั่ง client สำหรับรายการซ้าย (12 รายการ/หน้า)
- Component `RequestDetailPanel` ใหม่ — ใช้ร่วมกันทั้ง panel (inline, ในหน้ารายการ) และหน้าเต็ม `/repairs/requests/[requestId]` เพื่อการันตี feature parity
- Workflow stepper แนวตั้ง 4 ขั้น อิงจาก `request.status` เท่านั้น
- มอบหมาย/เปลี่ยนสถานะ แบบ auto-apply (ไม่มีปุ่ม "อัปเดต" แยก) + toast แจ้งผลบันทึก
- ป้ายความสำคัญตัดคำว่า "ด่วน:" ออก เหลือ ต่ำ/ปานกลาง/สูง ทุกจุดที่แสดงความสำคัญของคำร้อง
- ปุ่มลบคำร้อง มี inline confirm ก่อนลบจริง (เหมือนพฤติกรรมเดิมของหน้าเต็ม)
- Responsive: จอแคบกว่า 900px, panel ขวาเปิดเป็น full-screen overlay (มีปุ่มกลับ)

**นอกขอบเขต (YAGNI)**

- มุมมอง **"บอร์ด"** (Kanban) — ไม่แตะ ยังคงพฤติกรรมเดิมทั้งหมด
- เปลี่ยนโครงสร้างข้อมูล/schema หรือ query ใหม่ฝั่ง server (ใช้ shape เดิมจาก `toRow()`)
- แก้ audit-log summary text (`STATUS_TH` ใน `repair-requests.ts`) ที่ยัง hardcode "รอข้อมูลผู้แจ้ง" — ผลกระทบต่ำ เป็นงานแยก
- ลบไฟล์ component ที่ไม่ได้ใช้ (`ComputerCardGrid`, `ComingSoon`, ฯลฯ) ที่เจอระหว่างตรวจระบบ — ตัดสินใจเก็บไว้ก่อน
- Workflow stepper ผูกกับสถานะใบซ่อม (RepairTicket) หลังแปลงแล้ว — ใช้แค่สถานะคำร้อง (request) ตามที่ตกลง

## ข้อมูลที่มีอยู่

`toRow()` (`row-mapper.ts`) คำนวณ `Row` ที่มีทุกฟิลด์ที่ต้องใช้อยู่แล้ว (SLA ตอบรับ+แก้ไขเสร็จ, overdue, priority, status, assignedToEmail, attachments ที่ signed URL แล้ว, convertedTicket ฯลฯ) — **ไม่ต้องแก้ query ฝั่ง server**

สถานะคำร้องที่แก้ไขได้จริง = `EDITABLE_STATUSES` เดิม (`shared.ts`): `["new", "reviewing", "on_hold", "closed"]` — เรียงลำดับนี้ตรงกับ workflow stepper 4 ขั้นเป๊ะ (`converted`/`repairing` เป็นสถานะอนุพันธ์ ไม่ใช่ตัวเลือกที่กำหนดเองได้)

Label สถานะ/ความเร่งด่วน ดึงจาก `getTicketConfig()` (ตั้งค่าได้ที่ `/settings/ticket-system`) อยู่แล้วผ่าน `TicketLabelsProvider`/`useTicketLabels()` — ต้องใช้ hook เดิมนี้ต่อ ไม่ hardcode label ใหม่

## Workflow Stepper — mapping

4 ขั้น อิงจาก `request.status` ตรงๆ (ไม่ผูกกับสถานะใบซ่อมหลังแปลง):

| ขั้น | label | ตรงกับ status |
|---|---|---|
| 1 | ใหม่ | `new` |
| 2 | คัดกรอง | `reviewing` |
| 3 | พักไว้ / รอข้อมูล | `on_hold` |
| 4 | ปิด / แปลงเป็นใบซ่อม | `closed` หรือ `converted` |

ขั้นที่ index < สถานะปัจจุบัน = เสร็จแล้ว (เขียว, ✓), index ตรงกับสถานะปัจจุบัน = กำลังดำเนินการ (primary, เน้น), index > สถานะปัจจุบัน = รอถึงคิว (จาง) — แต่ละขั้นแสดงเป็นการ์ดมีกรอบของตัวเอง ไม่ใช้เส้นเชื่อม ป้ายสถานะ (เสร็จแล้ว/กำลังดำเนินการ/รอถึงคิว) ใช้ padding+font-size เท่ากันทุกอัน ต่างแค่สี

## สถาปัตยกรรมคอมโพเนนต์

```
repairs/requests/
  page.tsx                    (เดิม — ไม่แก้ query)
  requests-inbox.tsx           (เดิม — เพิ่ม state: selectedId สำหรับมุมมอง "รายการ")
  request-list.tsx             → แก้ให้ render เป็น master-detail แทน full-width table เดิม
    request-list-table.tsx     (ใหม่) ตารางซ้าย: header + แถว + pagination
    request-stats-bar.tsx      (ใหม่) แถบสถิติด้านบน (คลิกกรอง)
  request-detail-panel.tsx     (ใหม่) — เนื้อหา panel ทั้งหมด ไม่รวม wrapper ภายนอก
  [requestId]/
    page.tsx                  → เดิม fetch data เหมือนเดิม แต่ render <RequestDetailPanel> แทน <RequestDetailView>
    request-detail-view.tsx   → ลบทิ้ง (ย้าย logic เข้า RequestDetailPanel ทั้งหมด)
```

**`RequestDetailPanel`** รับ props เดียวกับที่ `RequestDetailView` เดิมรับอยู่ (`request`, `staff`, `vendorNames`, `comments`, `currentEmail`) บวก prop ใหม่ `variant: "panel" | "full"` ควบคุมแค่ wrapper (sticky/scroll ภายใน vs กว้างเต็มหน้า) — เนื้อหาข้างในเหมือนกัน 100% การันตี feature parity ระหว่าง panel กับหน้าเต็มโดยไม่ต้องคอยซิงก์โค้ดสองที่

Panel ประกอบด้วย (บนลงล่าง):
1. Header: เลขที่คำร้อง (mono) + badge สถานะ/ความเร่งด่วน/เกิน SLA + ปุ่ม "ดูรายละเอียดเต็ม →" (แสดงเฉพาะ `variant="panel"`, ลิงก์ไป `/repairs/requests/[id]`)
2. ชื่อเรื่อง + "แจ้งโดย {ผู้แจ้ง} · {วันที่แจ้ง}"
3. กล่องข้อมูล 4 กล่องแยกกัน มีไอคอน: แผนก / สถานที่ / ผู้รับผิดชอบงาน / ความสำคัญ (ไม่มีคำว่า "ด่วน:")
4. ขั้นตอนงาน (stepper แนวตั้ง 4 การ์ด ตามตารางด้านบน)
5. SLA card: กำหนดตอบรับ, กำหนดแก้ไขเสร็จ + progress bar
6. รายละเอียด/อาการ — การ์ดมีกรอบ ครอบข้อความ `description`
7. รูปแนบ — thumbnail grid (ถ้ามี)
8. มอบหมายผู้รับผิดชอบ + สถานะ — `<select>` auto-apply on change (เรียก `assignRequest`/`updateRequestStatus` เดิม ผ่าน optimistic update pattern เดียวกับที่ `requests-inbox.tsx` ใช้อยู่) → toast "บันทึกข้อมูลแล้ว — ..." เมื่อสำเร็จ; สถานะ dropdown ใช้ตัวเลือกจาก `EDITABLE_STATUSES` เท่านั้น เรียงตาม stepper; ถ้า derived status เป็น `repairing` ให้โชว์ข้อความ "ส่งซ่อมอยู่ — เปลี่ยนสถานะได้จากหน้าใบซ่อม" แทน dropdown
9. แปลงเป็นใบซ่อม — ฟอร์มเดิมทั้งหมดจาก `RequestDetailView` (ค้นหาอุปกรณ์, ประเภท, วันที่คาดคืน, ร้าน/ศูนย์ซ่อม, ค่าซ่อม, เบิกอะไหล่) หรือถ้าแปลงแล้วโชว์ลิงก์ไปใบซ่อม + สถานะ
10. บันทึกการดำเนินงาน — `RepairComments` เดิม (timeline + เพิ่มความคิดเห็น)
11. Footer: "คัดลอกลิงก์ติดตาม" (ถ้ามี `trackToken`) + "ลบคำร้อง" → คลิกแล้วเปลี่ยนเป็น inline confirm (ข้อความเตือน + ยกเลิก/ยืนยันลบ) ก่อนเรียก `deleteRequest` จริง (ของเดิมมี pattern นี้อยู่แล้วใน `RequestDetailView`, ย้ายมาใช้ต่อ)

## Layout มุมมอง "รายการ"

```
[แถบสถิติ: ทั้งหมด | ใหม่ | กำลังตรวจสอบ | รอข้อมูลผู้แจ้ง | ส่งซ่อมอยู่ | เกิน SLA]
┌─────────────────────────────┬───────────────────────────┐
│ รายการ (ซ้าย ~55%)            │ RequestDetailPanel (ขวา ~45%)│
│ header: เลขที่งาน/อาการ/แผนก-  │ sticky, scroll ภายในตัวเอง   │
│ สถานที่/ผู้แจ้ง/ความสำคัญ/สถานะ/  │                             │
│ SLA คงเหลือ                   │                             │
│ + pagination (12/หน้า)        │                             │
└─────────────────────────────┴───────────────────────────┘
```

- คลิกแถว → set `selectedId` ใน `requests-inbox.tsx`, panel ขวาเปลี่ยนเนื้อหาทันที ไม่เปลี่ยน URL — ต้อง fetch รายละเอียด (comments, vendorNames ฯลฯ) เพิ่มตอนเลือกแถว เพราะ `RequestsInbox` ตอนนี้โหลดแค่ `Row[]` ไม่ใช่ full detail (ดู "งานที่ต้องทำ ฝั่ง data" ด้านล่าง)
- แถบสถิติคำนวณจาก `columnOf()`/`isOpenish()`/`overdue` ที่มีอยู่แล้ว ไม่ query เพิ่ม
- จอ < 900px: panel ขวาเป็น full-screen overlay (fixed inset, slide-in) มีปุ่ม "← กลับไปรายการ"

## งานที่ต้องทำ ฝั่ง data (ส่วนใหม่ที่ mockup ไม่ครอบคลุม)

Mockup เป็น static data ทั้งหมด แต่ของจริง panel ต้องโหลด **comments + vendorNames** ของคำร้องที่เลือกเพิ่ม (ตอนนี้ query พวกนี้อยู่ใน `[requestId]/page.tsx` เท่านั้น) — วิธีที่ตรงไปตรงมาที่สุด: เพิ่ม server action `getRequestDetail(id)` คืนค่า `{ comments, vendorNames }` แล้วให้ panel เรียกตอนเปลี่ยน `selectedId` (client-side fetch, แสดง loading state สั้นๆ ระหว่างโหลด) — ไม่ดึงข้อมูลนี้ล่วงหน้าทุกแถวเพราะจะหนักเกินไปถ้ามี 100+ คำร้อง

## Priority label — จุดที่ต้องเช็คให้ครบ

`DEFAULT_PRIORITY_LABELS` ใน `ticket-config.ts` ใช้ `.short` (ไม่มี "ด่วน:") อยู่แล้ว และ `request-detail-view.tsx` เดิมก็ fallback ไป `.short` แล้วเช่นกัน — จุดที่ต้องตรวจสอบตอน implement คือ `request-card.tsx`, `request-row.tsx`, `request-board.tsx` ว่ามีที่ไหนอ้าง `PRIORITY_META[k].label` (ฟอร์มยาว "ด่วน: X") ตรงๆ แทนที่จะผ่าน label ที่ config ได้หรือไม่ ถ้ามีให้เปลี่ยนเป็น `.short`/label จาก config ให้หมด

## Error handling

- โหลด comments/vendorNames ของแถวที่เลือกไม่สำเร็จ → panel โชว่ข้อความ error สั้นๆ พร้อมปุ่ม "ลองใหม่" (ไม่ crash ทั้งหน้า)
- มอบหมาย/เปลี่ยนสถานะ ล้มเหลว (server action คืน `success:false`) → toast error (สีแดง) + ค่าที่แสดงใน dropdown กลับไปเป็นค่าก่อนหน้า (ไม่ optimistic ค้าง)
- ลบคำร้องล้มเหลว → error แสดงใน footer เดิม ไม่ปิด confirm

## Testing

- `list-logic.test.ts` มีอยู่แล้ว (unit test ของ filter/sort logic) — เพิ่ม test ของ pagination slicing และ stat-bar filter mapping
- Manual/E2E (Playwright ตาม recipe เดิมของโปรเจกต์): เลือกแถว → panel เปลี่ยนไม่รีเฟรชหน้า, มอบหมาย/เปลี่ยนสถานะ auto-apply + toast, ลบคำร้องต้องมี confirm, มือถือ panel เป็น overlay เต็มจอ, "ดูรายละเอียดเต็ม" ไปหน้าเต็มแล้วเนื้อหาตรงกับ panel เป๊ะ (feature parity)
