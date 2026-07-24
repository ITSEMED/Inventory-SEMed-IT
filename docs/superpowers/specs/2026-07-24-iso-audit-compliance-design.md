# ISO / Audit Compliance Pack — Design

วันที่: 2026-07-24
สถานะ: อนุมัติ direction + scope แล้ว — spec รอ review ก่อนทำ plan
Sub-project ที่ 3 จาก 3 ของ "ชั้น Insights & Compliance" (1 = Data Quality merged; 2 = Lifecycle merged)

---

## 1. ปัญหา / เป้าหมาย

หน้า Audit Log เดิมเป็น feed ดิบ (500 รายการล่าสุด) ตอบคำถาม ISO ไม่ได้ตรง ๆ
Compliance Pack จัดข้อมูล `AuditLog` + `AssetInspection` ที่มีอยู่ให้เป็น **คำตอบพร้อมตรวจ + export หลักฐาน** ต่อปีงบ:
- การตรวจประจำปีครบไหม ใครยังไม่ตรวจ (Business Rule #8)
- ใครเปิดข้อมูลอ่อนไหว (Windows key/AnyDesk/รหัสอุปกรณ์) เมื่อไหร่
- การเปลี่ยนแปลงข้อมูลถูกบันทึกและระบุตัวผู้ทำได้ (accountability)

---

## 2. ขอบเขต

**In scope:**
- Compute layer `src/lib/compliance/` — pure helpers + server aggregation (ไม่แตะ schema)
- หน้า `/reports/compliance` (admin) — เลือกปีงบได้ (deep-link `?fy=`), 3 sections, Export CSV ต่อ section:
  1. Inspection coverage
  2. Sensitive-data access
  3. Change accountability
- Nav link

**Out of scope:**
- **ไม่มี Prisma migration** (ใช้ AuditLog + AssetInspection เดิม)
- ไม่แก้ระบบ logging เดิม (อ่านอย่างเดียว)
- ไม่ทำ PDF (CSV ก่อน — react-pdf มี CSP caveat, ทำภายหลังถ้าต้องการ)

---

## 3. Data — ไม่แตะ schema

- `AuditLog`: entity, entityId, entityRef, action (create/update/delete/view), summary, byEmail, createdAt
- `AssetInspection`: assetId, fiscalYear (เก็บเป็น พ.ศ./BE), result, inspectedBy, unique (assetId, fiscalYear)
- การเปิดความลับถูก log เป็น `action=view` summary ขึ้นต้น "เปิดดูความลับ" / "เปิดดูรหัส" (จาก `secrets.ts`) — ใช้ marker นี้ระบุ sensitive access

**ปีงบ (BE) → ช่วงวันที่** สำหรับกรอง AuditLog by createdAt:
- FY BE X = 1 ต.ค. (X−544) ถึง 30 ก.ย. (X−543) (ปีงบไทยเริ่ม ต.ค.)
- helper คืน `[start, endExclusive)`; endExclusive = 1 ต.ค. (X−543)
- Inspection ใช้ `fiscalYear = X` ตรง ๆ (ไม่ต้องช่วงวันที่)

---

## 4. Compute layer (pure — TDD)

`src/lib/compliance/fiscal.ts`
- `fiscalYearRange(fyBE: number): { start: Date; endExclusive: Date }` — จากสูตรข้างบน
- `isSensitiveViewSummary(summary: string | null): boolean` — true ถ้าขึ้นต้น "เปิดดูความลับ" หรือ "เปิดดูรหัส"
- `sensitiveFieldLabel(summary: string | null): string` — ดึงข้อความหลัง ":" ถ้ามี ไม่งั้นคืน summary/"—"

`src/lib/compliance/fiscal.test.ts` — unit tests

---

## 5. Server aggregation

`src/lib/compliance/report.ts` — `getComplianceReport(fyBE: number): Promise<ComplianceReport>`
ห่อ try/catch → `ok:false` ถ้าพัง

**Section 1 — Inspection coverage:**
- total = count assets `status in [active, spare]`
- inspected = count distinct assetId ใน `AssetInspection` ที่ `fiscalYear = fyBE` และ asset ยัง active/spare
- coveragePct = inspected/total (0 ถ้า total 0)
- notInspected: list assets active/spare ที่ไม่มี inspection ปีนั้น (asset ที่ `inspections: { none: { fiscalYear: fyBE } }`), take จำกัด + count เต็ม

**Section 2 — Sensitive access:**
- query `AuditLog` where `action=view`, `createdAt` ใน `[start, endExclusive)`, กรองด้วย `isSensitiveViewSummary` ใน JS (marker prefix)
- คืนรายการ: createdAt, byEmail, entityRef, field (จาก `sensitiveFieldLabel`)

**Section 3 — Change accountability:**
- ในช่วงปีงบ: นับ AuditLog แยก action (create/update/delete) — `groupBy action`
- top users: `groupBy byEmail` (create/update/delete เท่านั้น, ไม่นับ view) เรียงมากสุด take 20

Types:
```ts
type InspectionCoverage = {
  total: number; inspected: number; coveragePct: number;
  notInspected: { assetId: string; label: string; href: string }[];
  notInspectedTotal: number;
};
type SensitiveAccessRow = { ts: string; byEmail: string | null; entityRef: string | null; field: string };
type ChangeAccountability = {
  byAction: { action: string; count: number }[];
  topUsers: { byEmail: string | null; count: number }[];
};
type ComplianceReport = {
  fyBE: number;
  inspection: InspectionCoverage;
  sensitive: SensitiveAccessRow[];
  change: ChangeAccountability;
  ok: boolean; error?: string;
};
```

---

## 6. UI — `/reports/compliance` (admin)

- Fiscal-year selector (deep-link `?fy=` — เปลี่ยนแล้ว navigate; default = ปีงบปัจจุบัน) แสดงตัวเลือกย้อนหลัง ~5 ปี
- **Section 1:** การ์ด coverage % (สี ≥90 เขียว / 70-89 เหลือง / <70 แดง มีตัวเลข+ป้าย) + ตารางเครื่องยังไม่ตรวจ + Export CSV
- **Section 2:** ตาราง sensitive access (เวลา · ผู้ใช้ · อุปกรณ์ · ข้อมูลที่เปิด) + Export CSV; empty state
- **Section 3:** การ์ดนับ create/update/delete + ตาราง top users + Export CSV
- ตาม web-interface-guidelines: `tabular-nums`, locale-aware date/number, badge ไม่พึ่งสีอย่างเดียว, empty states, deep-link ปีงบ

---

## 7. Performance / Error / Permissions / Testing

- **Performance:** query แคบ + select; groupBy สำหรับสรุป; หน้า `force-dynamic`
- **Error:** `getComplianceReport` ห่อ try/catch; หน้าแสดง fallback
- **Permissions:** `/reports/compliance` = `requireAdmin` (ข้อมูล audit อ่อนไหว) — สอดคล้องหน้า audit-log เดิม
- **Testing:** pure helpers ใน `fiscal.ts` มี unit test (fiscalYearRange ขอบเขตวันที่, isSensitiveViewSummary marker, sensitiveFieldLabel)

---

## 8. ไฟล์ที่คาดว่าจะแตะ

**สร้างใหม่:**
- `src/lib/compliance/fiscal.ts` + `fiscal.test.ts`
- `src/lib/compliance/report.ts`
- `src/app/(main)/reports/compliance/page.tsx`
- `src/components/compliance/*` (fy-selector client, section tables client + CSV)

**แก้ของเดิม:**
- `src/components/layout/sidebar.tsx` — เพิ่มลิงก์ `/reports/compliance` (กลุ่ม "รายงาน")

---

## 9. เกณฑ์ว่าเสร็จ

1. เลือกปีงบได้ (deep-link `?fy=`) รายงานอัปเดตตามปี
2. Inspection coverage แสดง % + รายชื่อเครื่องยังไม่ตรวจถูกต้อง
3. Sensitive access list เฉพาะการเปิดความลับในช่วงปีงบ
4. Change accountability นับ create/update/delete + top users ถูกต้อง
5. Export CSV ทั้ง 3 section
6. pure helpers มี unit test ผ่าน
7. ไม่มี Prisma migration (ยืนยัน `git diff` prisma/ ว่าง)
8. tsc 0 errors · admin-only
