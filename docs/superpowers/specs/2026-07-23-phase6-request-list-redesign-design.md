# Phase 6 — ยกเครื่องโหมด "รายการ" ของหน้าคำร้องแจ้งปัญหา (compact rows)

วันที่: 2026-07-23
หน้าเป้าหมาย: `/repairs/requests` — "คำร้องแจ้งปัญหา (แจ้งเข้ามาใหม่)"
ที่มาของดีไซน์: `src/components/dashboard/design_handoff_ticket_list/` (`README.md` + `Ticket List Full.dc.html`)

## เป้าหมาย

ทำให้คำร้องจำนวนมาก **สแกนด้วยตาได้เร็ว** — เห็นสถานะ / ความเร่งด่วน / เกินกำหนด ในพริบตา
ลดพื้นที่แนวตั้งที่เสียเปล่า และให้เจ้าหน้าที่ IT **เปลี่ยนสถานะ มอบหมาย และสั่งงานหลายใบพร้อมกัน**
ได้จากหน้ารายการโดยไม่ต้องเปิดรายละเอียดทีละใบ

## ขอบเขต

**ทำ:** แทนที่เฉพาะ **โหมดรายการ (list view)** ของหน้านี้ด้วย compact rows ตาม handoff

**ไม่ทำ (นอกขอบเขตรอบนี้):**
- board / kanban คงเดิมทั้งหมด รวมทั้งชิปกรองของ board
- ปุ่ม "ส่งออก Excel" ในแถบ bulk (มีหน้า `/reports/repair-requests` อยู่แล้ว — YAGNI)
- header ของ prototype (title / ค้นหา / ปุ่มสแกน / กระดิ่ง / avatar "IT") — `components/layout/topbar.tsx` มีครบเป๊ะทุกตัวอยู่แล้ว prototype แค่วาดใหม่เพราะทำแบบไม่มี sidebar
- ไม่แตะ schema ฐานข้อมูล ไม่มี migration

## สิ่งที่ prototype กับระบบจริงไม่ตรงกัน และข้อสรุป

| หัวข้อ | prototype | ระบบจริง | ข้อสรุป |
|---|---|---|---|
| สถานะ | new / investigating / waiting / repair / closed | `new` `reviewing` `on_hold` `converted` `closed` + คอลัมน์ derived `repairing` | ใช้ของระบบ แมป 1:1 กับ `COLUMNS` เดิม |
| ความเร่งด่วน | 4 ระดับ มี `urgent` | 3 ระดับ `low` `medium` `high` | ใช้ 3 ระดับของระบบ |
| ประเภท | `type` เดี่ยว | `problemTypes` เป็น array | โชว์ตัวแรก + `+N` |
| ชื่อเรื่อง | มีฟิลด์ `title` สั้น | **ไม่มี** มีแต่ `description` ยาว | ใช้ `description` ตัดจบบรรทัดเดียว |
| ป้ายคำไทย | hardcode | ตั้งค่าได้ที่ `/settings/ticket-system` ส่งมาทาง prop `labels` | อ่านผ่าน `useTicketLabels()` เสมอ **ห้าม hardcode** |
| ธีม | ดาร์กล้วน hex ตายตัว | Nebula token มีทั้ง light/dark | ใช้ token + `ACCENT` เดิม แต่**คงเอฟเฟกต์เรืองแสง**ของ prototype ไว้ |
| สีสถานะ | new=cyan, repair=orange, closed=slate | new=sky, repairing=cyan, closed=emerald | ใช้ของระบบ เพื่อให้ board กับ list สีตรงกัน |
| กำหนดเวลา | สัมพัทธ์ ("เกิน 4 ชม.") | absolute ("ครบกำหนด 21 ก.ค. 14:30") | เปลี่ยนเป็นสัมพัทธ์ตาม handoff |

## โครงสร้างไฟล์

ปัญหาเดิม: `requests-inbox.tsx` (222 บรรทัด) ถือทั้ง data, นาฬิกา SLA, optimistic, toolbar,
board, list — ถ้ายัด tab + selection + bulk เข้าไปอีกจะทะลุ 400 บรรทัด จึงแยกตะเข็บก่อน

```
src/app/(main)/repairs/requests/
  requests-inbox.tsx   แก้   data · นาฬิกา SLA · optimistic act() · ค้นหา · สลับมุมมอง · detail dialog
  board-filters.tsx    ใหม่  ชิป/toggle ชุดเดิมที่ย้ายออกมา แสดงเฉพาะโหมด board
  request-list.tsx     ใหม่  โหมดรายการทั้งก้อน — ถือ state tab / sort / selection, กรอง+เรียง,
                             วาด toolbar + bulk bar + ตาราง
  request-row.tsx      ใหม่  1 แถว (React.memo) รับ row + callbacks ล้วน ไม่มี state ของตัวเอง
  row-selects.tsx      ใหม่  StatusPill / AssigneePill (Radix DropdownMenu)
  list-logic.ts        ใหม่  ตรรกะบริสุทธิ์: tabFilter / tabCounts / listSort / fmtRelDue /
                             initials / avatarTone  (+ list-logic.test.ts)
src/components/ui/
  dropdown-menu.tsx    ใหม่  wrapper shadcn มาตรฐาน (`@radix-ui/react-dropdown-menu` ติดตั้งไว้แล้ว)
src/lib/actions/
  repair-requests.ts   แก้   + bulkAssignRequests / bulkUpdateRequestStatus
```

**ตะเข็บหลัก:** `requests-inbox` ส่ง rows ที่ผ่านช่องค้นหาแล้วลงมาให้ `request-list` แล้วจบหน้าที่ —
tab / sort / การเลือกแถว เป็นของ `request-list` ล้วน board ไม่รับรู้ ทำให้ทดสอบ list ได้เดี่ยว ๆ
และงานนี้ไม่มีทางทำ board พัง

`request-row` เป็น pure props จึง `React.memo` ได้จริง — เลือก 1 แถวหรือเปลี่ยนสถานะ 1 ใบ
แถวอื่นไม่ re-render (สำคัญเพราะ retention อาจมีเป็นร้อยแถว)

ใช้ Radix DropdownMenu (ไม่ได้อยู่ใน dialog จึง portal ได้ปลอดภัย) เพื่อได้ฟรี: ลูกศรขึ้นลง,
Escape, พิมพ์ค้นตัวอักษร, ปิดเมื่อคลิกนอก, เปิดได้ทีละอัน — ตรงกับที่ handoff ระบุ
โดยไม่ต้องเขียน `document.addEventListener('click')` เองแบบ prototype

## Toolbar

แถวบน (ค้นหา + สลับ board/list) คงเดิม แถวล่างเปลี่ยนตามมุมมอง — โหมด board ใช้ `board-filters.tsx`
(ชิป/toggle ชุดเดิม ผสมเงื่อนไขได้), โหมด list ใช้ tab pills:

```
[ทั้งหมด 24] [เกินกำหนด 3] [ยังไม่มอบหมาย 5] [ใหม่ 7] [กำลังตรวจสอบ 4] [รอข้อมูลผู้แจ้ง 2] [ส่งซ่อมอยู่ 3] [ปิดแล้ว 8]   [⇅ เรียง: ความเร่งด่วน]
```

- **เลือกได้ทีละอัน** default = `all` (ยอมเสียการผสมเงื่อนไขแลกกับความสะอาดตา — เป็นการตัดสินใจที่ยืนยันแล้ว)
- ตัวเลขคิดจากรายการ **หลังผ่านช่องค้นหา** และคิดใหม่ทันทีเมื่อสถานะในแถวเปลี่ยน
- tab สถานะกรองด้วย `columnOf(r)` เดิม → คำร้องที่แปลงเป็นใบซ่อมแล้วแต่ใบซ่อมยังไม่ปิด อยู่ใน "ส่งซ่อมอยู่" ไม่ใช่ "ปิดแล้ว"
- `เกินกำหนด` นับ `r.overdue` (ซึ่งเป็นจริงเฉพาะงานที่ยังค้าง) · `ยังไม่มอบหมาย` นับ `!r.assignedToEmail`
- ป้าย 5 สถานะอ่านจาก `useTicketLabels()` · จุดสีจาก `ACCENT`
- pill ที่เลือกอยู่ = พื้น primary ทึบ + `aria-pressed="true"`; ที่เหลือ = `neb-pill` + จุดสีสถานะ
- **เรียง** สลับ 2 แบบ: *ความเร่งด่วน* = `triageSort` เดิม (เกินกำหนด → ด่วนสูง → เก่าสุดขึ้นก่อน) / *ล่าสุด* = `createdAt` มากไปน้อย

## แถว

grid `34px 3.1fr 1.05fr 1.55fr 1.5fr 1.6fr 1.1fr` gap 12px ตาม handoff
หัวตาราง: `☐ | คำร้อง / รายละเอียด | ประเภท | ผู้แจ้ง | สถานะ | ผู้รับผิดชอบ | กำหนด`

```
☐  ▍RQ-20260721-0001  [ด่วนสูง] [เกินกำหนด]     [Hardware +2]  สมชาย ใจดี      ● กำลังตรวจสอบ ▾   ⬤ ปรเมศวร์ ▾   🕐 เกิน 4 ชม.
   ▍เครื่องพิมพ์ Xerox ชั้น 3 พิมพ์งานไม่ออก                     บัญชี · 21 ก.ค. 69
   ▍อาคาร A ชั้น 3 · 📎3 · RP-2569-014 กำลังซ่อม
```

- **แถบ priority ซ้าย** กว้าง 3px เต็มความสูง เรืองแสง `shadow-[0_0_8px_...]` — สีชุดเดิม (สูง=แดง / ปานกลาง=ฟ้า / ต่ำ=สเลท)
- บรรทัด 1: `requestNo` (mono) + pill ความเร่งด่วน + badge "เกินกำหนด" (ถ้าเกิน)
- บรรทัด 2: `description` ตัดจบบรรทัดเดียว (`truncate` ในกล่อง `min-w-0` ไม่ใช้ max-width ตายตัว)
- บรรทัด 3 (จาง 10.5px): `สถานที่ · 📎N · RP-xxxx กำลังซ่อม` — แสดงเฉพาะส่วนที่มีข้อมูล เว้นทั้งบรรทัดถ้าไม่มีเลย
- **ประเภท**: chip ตัวแรกของ `problemTypes` + `+N` ถ้ามีมากกว่า 1 · ไม่มีเลย → `—`
- **ผู้แจ้ง**: บรรทัด 1 ชื่อ (truncate) บรรทัด 2 `{แผนก} · {วันที่แจ้ง}`
- **สถานะ**: pill ย้อมสีตามสถานะ + จุดเรืองแสง กดเปิดเมนู 4 สถานะ (ใหม่ / กำลังตรวจสอบ / รอข้อมูลผู้แจ้ง / ปิดแล้ว) พร้อมเช็คถูกที่ตัวปัจจุบัน
  - ถ้า `status === "converted"` → pill กดไม่ได้ + tooltip "แปลงเป็นใบซ่อมแล้ว — เปลี่ยนสถานะจากหน้ารายละเอียด" (กติกาเดียวกับ `<Select>` เดิม)
- **ผู้รับผิดชอบ**: pill + วงกลมอักษรย่อ (สีจาก hash ของอีเมล) + ชื่อ truncate · ยังไม่มอบหมาย = วงกลมเส้นประ + "+" + คำว่า "มอบหมาย" · เมนู = รายชื่อ staff + "ยังไม่มอบหมาย" · `status === "closed"` → กดไม่ได้ (กติกาเดิม)
- **กำหนด**: ไอคอนนาฬิกา + เวลาสัมพัทธ์ — `เหลือ 2 ชม.` (จาง) / `เกิน 4 ชม.` (แดง) / `ปิดแล้ว` (จางสุด) เดินตามนาฬิกา 60 วินาทีที่มีอยู่แล้ว
  - กัน hydration เพี้ยน: ส่ง `serverNow` จาก `page.tsx` ลงมาเป็น prop แทนการเริ่ม `nowMs` ที่ `null` — ได้ผลพลอยได้คือลบ branch `nowMs === null` ที่กระจายอยู่ตอนนี้ออกได้
- **สถานะของแถว**: hover = พื้นจาง · เลือกอยู่ = `bg-primary/[0.06]` · เส้นคั่นล่างจาง · มุมโค้ง 10px
- **คลิกที่ไหนก็ได้ในแถวเปิดหน้ารายละเอียด** ทำด้วยปุ่มโปร่งใส `absolute inset-0` ทับทั้งแถว
  (accessible name = "เปิดรายละเอียดคำร้อง RQ-…") ส่วน checkbox และ 2 pill วางทับอยู่ชั้นบน
  — ได้ทั้งคลิกทั้งแถวและ Tab เข้าถึงได้ โดยไม่ต้องซ้อน `<button>` ไว้ในของที่เป็นปุ่มอยู่แล้ว
  - ปิด dialog แล้วต้องคืนโฟกัสกลับมาที่แถวเดิม (กลไก `data-request-card` เดิม)
- ไม่มีรายการตรงเงื่อนไข → ข้อความกลางจอ "ไม่มีคำร้องในหมวดนี้"

## เลือกหลายรายการ + แถบ bulk

- checkbox ในหัวตาราง = เลือก/ล้าง **ทุกแถวที่เห็นอยู่** มีสถานะ indeterminate เมื่อเลือกบางส่วน
- **เปลี่ยน tab หรือแก้คำค้น → ล้างการเลือกทันที** กันสั่งงานใส่แถวที่มองไม่เห็น
- เลือก ≥1 แถว → แถบ bulk โผล่เหนือตาราง พื้นย้อม primary:
  `เลือก 3 รายการ │ [มอบหมาย ▾] [เปลี่ยนสถานะ ▾] │ ยกเลิก`
  ทั้งสองปุ่มเป็น dropdown เลือกค่าได้ในเมนูเลย ไม่เปิด dialog ซ้อน
- แถบนี้เป็น `role="status" aria-live="polite"` ให้ screen reader ประกาศจำนวนที่เลือก

## Server actions ใหม่

```ts
type BulkResult = { success: boolean; done: number; skipped: number; error?: string };

bulkUpdateRequestStatus(ids: number[], status: "new"|"reviewing"|"on_hold"|"closed"): Promise<BulkResult>
bulkAssignRequests(ids: number[], email: string | null): Promise<BulkResult>
```

**ห้ามใช้ `prisma.updateMany`** — ไฟล์ `repair-requests.ts` มีคอมเมนต์กำกับไว้ว่าเคยไม่มี audit log
แล้วตอบผู้ตรวจไม่ได้ว่า "ใครปิดเรื่องนี้ เมื่อไหร่" · `updateMany` จะข้ามทั้ง `logAudit` และตรรกะ
`closedAt` (ที่ใช้คิด KPI) โครงจึงเป็น:

1. `requireCap("repair:write")` ครั้งเดียว
2. ปฏิเสธถ้า `ids.length > 200` (กันยิงทั้งฐาน)
3. `findMany` ดึง `{ id, status, requestNo }` รอบเดียว (`deletedAt: null`)
4. คัดออก → นับเป็น `skipped`: เปลี่ยนสถานะข้ามใบที่ `converted` · มอบหมายข้ามใบที่ `closed`
   (กติกาเดียวกับที่ pill ถูก disable)
5. วนอัปเดตทีละใบ + `logAudit` ทีละใบ (ใช้ `requestNo` ที่ดึงมาแล้ว ไม่ query ซ้ำ)
   ตรรกะ `closedAt` ต้องเหมือน `updateRequestStatus` เป๊ะ: `closed` → `new Date()`,
   `new`/`reviewing` → `null`, `on_hold` → คงค่าเดิม
6. `revalidatePath("/repairs/requests")` ครั้งเดียวตอนจบ

## ข้อมูลไหลอย่างไร / จัดการความผิดพลาด

- `useOptimistic` เดิมรับ patch ทีละใบ → ขยาย reducer ให้รับ `Patch | Patch[]` แถวที่เลือกทั้งหมดขยับพร้อมกันทันที ไม่รอ server
- action คืน `{ done, skipped }` → toast บอกตามจริง เช่น `อัปเดต 5 รายการ · ข้าม 1 (แปลงเป็นใบซ่อมแล้ว)`
- ล้มเหลว → `useOptimistic` rollback เอง + `toast.error` + ล้างการเลือก + `router.refresh()` ให้กลับมาตรงกับฐานข้อมูล
- ระหว่างรอ: id ที่เลือกทั้งหมดเข้า `busyIds` → pill กดไม่ได้และจางลง (กลไกเดิม ไม่สร้างใหม่)

## จอเล็ก

grid 7 คอลัมน์แคบเกินไปต่ำกว่า ~1100px → ต่ำกว่านั้น fallback กลับไปใช้ `RequestCard wide` เดิม
ที่ใช้งานได้ดีอยู่แล้ว (ไม่ออกแบบ responsive ซ้อนอีกชั้น) · โหมดนี้ซ่อน checkbox และแถบ bulk

## ทดสอบ

โปรเจกต์รันเทสต์แบบ logic ล้วน (`npm test` → `tsx --test src/**/*.test.ts`) ไม่มี React testing
จึงแยกตรรกะบริสุทธิ์ไว้ใน `list-logic.ts` แล้วเขียน `list-logic.test.ts` ครอบคลุม:

- `tabFilter` / `tabCounts` — เคสสำคัญ: `converted` + ใบซ่อมยังเปิด ต้องนับใน "ส่งซ่อมอยู่" ไม่ใช่ "ปิดแล้ว"
- `listSort` ทั้ง `prio` และ `recent`
- `fmtRelDue` — เหลือ/เกิน, ข้ามหน่วยนาที→ชั่วโมง→วัน, กรณีปิดงานแล้ว
- ตรรกะคัดออกของ bulk: ใบ `converted` ต้องถูก skip เมื่อเปลี่ยนสถานะ, ใบ `closed` ต้องถูก skip เมื่อมอบหมาย

UI (dropdown, เลือกแถว, คลิกเปิด dialog, โหมด light/dark, จอเล็ก) ตรวจด้วยมือในเบราว์เซอร์

## เกณฑ์ว่าเสร็จ

1. `npm test` และ `npm run lint` ผ่าน
2. โหมดรายการแสดง compact rows ตามโครงคอลัมน์ข้างต้น ทั้ง light และ dark
3. tab กรองได้ถูกต้อง ตัวเลขตรงกับจำนวนแถวที่แสดงจริง
4. เปลี่ยนสถานะ/มอบหมายจาก pill ในแถวได้ ผลขึ้นทันที และมี audit log
5. เลือกหลายแถว → มอบหมาย/เปลี่ยนสถานะพร้อมกันได้ ใบที่ `converted` ถูกข้ามและรายงานใน toast
6. คลิกแถวเปิด dialog รายละเอียดได้ กด dropdown แล้ว dialog ไม่เปิด
7. board ทำงานเหมือนเดิมทุกอย่าง
