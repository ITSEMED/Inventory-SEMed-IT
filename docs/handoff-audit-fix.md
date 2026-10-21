# Handoff — แก้ผลตรวจโค้ดทั้งระบบ (เริ่ม 2569-10-20)

ผลตรวจเต็ม (ไฟล์:บรรทัด ของทุกข้อ): `docs/audit-2569-10-20.md` · ตัวติดตามงาน claude-mem: `audit-fix-2569-10-20`
ผู้ใช้สั่ง "ทำให้ครบทุกข้อ" และ **push ทีละช่วงได้เลย** (ผ่าน tsc + `npm test` + `TZ=UTC npm test` แล้วตรวจบน production)

## การตัดสินใจของผู้ใช้ (ห้ามถามซ้ำ)
- KPI M3 ทั้งปี = นาทีรวม ÷ จำนวนเหตุทั้งปี (ลงแล้ว `kpi/compute.ts summarizeYear` ผ่าน `meanParts`) · รายเดือนไม่เปลี่ยน
- บทความ KB ใหม่ตั้งต้นเป็นสาธารณะ **คงเดิม** · `/kb/category/*` สาธารณะคงเดิม
- ฟอร์มสาธารณะ **ไม่ใส่ CAPTCHA** ใช้ rate limit อย่างเดียว (`PUBLIC_FORM_HOURLY_CAP` ใน `src/lib/client-ip.ts`)

## ที่ทำแล้ว (deploy แล้วทั้งหมด ถึง `e69e20e3`)
- **ช่วง 1** `5be4a952` `f6fa76ba` `613c23ec`: ลายเซ็น HMAC ของ `x-user-email` (`src/lib/identity-header.ts`) · ด่านกลางบัญชีไม่ active ใน `(main)/layout.tsx` → `/auth/inactive` · `/auth/callback` เช็ก AppUser + กัน open redirect (`src/lib/safe-redirect.ts`) · `/auth/sso` สาธารณะ · `/settings` มีด่าน · แคชสิทธิ์บทบาท 5 นาที · แบบแปลน CCTV ย้ายไป `docs/private-source/` · Next 16.3.8 — **ตรวจบน production แล้ว**
- **ช่วง 2** `8aa774ad`: migration `20261020200000_lock_public_schema_from_data_api` (RLS ทุกตาราง + ถอนสิทธิ์ anon/authenticated) **ลงแล้ว ตรวจแล้ว** anon อ่าน/เขียนไม่ได้ (42501)
- **ช่วง 3** `f98d071c` `e69e20e3`: ความปลอดภัยที่เหลือเกือบทั้งหมด (ดูข้อความ commit) — CSP ล็อกโฮสต์ Supabase ตรวจบน production แล้ว
- **ช่วง 4–5** (cherry-pick จาก worktree ผู้ช่วย A/B/C): ตรรกะคลัง/จัดซื้อ/ยืม/ตรวจนับ · คำร้อง/ใบซ่อม/อุปกรณ์/ลาออก/SIM/งบ · แจ้งเตือน (where ร่วม `src/lib/alerts/expiry-where.ts`, ตัวนับกระดิ่งแคช `src/lib/alerts/pulse-counts.ts`) · KPI · วันที่หลักทั้งหมด
- **ยังไม่ได้ทดสอบบน production แบบล็อกอิน** (Chrome ของ session ไม่ได้ล็อกอิน · ห้ามกรอกรหัสแทนผู้ใช้): บัญชี active ยังใช้ได้หลังด่านใหม่, กระดิ่ง, ยืนยันรอบนับสต็อก, จ่ายของเป็นชุด, ปิดคำร้องหลายใบ

## พฤติกรรมที่เปลี่ยน (แจ้งผู้ใช้แล้ว)
- เปลี่ยนคอมพิวเตอร์เสียผ่านใบขอเบิก: ต้องปลดระวางที่หน้าอุปกรณ์ก่อน (บันทึกล้างข้อมูล PDPA) แล้วเลือก "เบิกใหม่"
- เบิกอะไหล่เข้าใบซ่อมที่รับคืนแล้วไม่ได้ — **ปุ่มในการ์ดอะไหล่ยังโชว์อยู่บนใบที่ปิดแล้ว** (ค้าง: ซ่อนปุ่ม)
- ฟอร์มยืมสาธารณะ: ≤90 วัน เริ่มไม่เกิน 180 วันข้างหน้า (`src/lib/loans/loan-request-limits.ts`)
- `deleteRepairTicket` ไม่เปิดคำร้องที่ปิดแล้วกลับมา (กัน closedAt/M2)
- หน้า `/pm/[token]` ไม่แสดง EDR/ลิขสิทธิ์ OS · Agent 1.7.5 ล็อกสิทธิ์ไฟล์ `device-secret.txt` และเครื่องที่ graduate แล้วไม่ได้ secret กลาง (รีเซ็ต token เครื่องแล้วต้องลงใหม่)

## งานที่เหลือ (ทำตามลำดับ)
**ช่วง 6 — ความเร็ว DB** (รายละเอียดใน `docs/audit-2569-10-20.md` หัวข้อ "ความเร็ว (ฐานข้อมูล)")
1. `assets/item/[assetId]/page.tsx:~424` โหลด `getExpenseCreateContext` ต่อทุกรอบ PM → โหลดหมวด/ร้าน/โครงการครั้งเดียว + expense `findMany({ visitId: { in } })` · ลด wave ของหน้านี้ + `floorProp` เข้า query หลัก
2. `/vendors` `_count` 12 relation → `groupBy` ต่อ relation
3. `audit_logs` ไม่มี `take/select`: `repairs/[ticketNo]/page.tsx:76`, `software/register/[registrationNo]/page.tsx:49`
4. migration index (ใช้ `CREATE INDEX CONCURRENTLY` แยกไฟล์ ไม่อยู่ใน transaction): `AuditLog(entity, entityRef, createdAt)` + `(entity, entityId, createdAt)` · `RepairRequest(streamId, status, deletedAt)` · FK `vendorId` 7 ตาราง · `AssetMovement(toEmployeeId)`/`(fromEmployeeId)` · `StockTransaction(vendorId/departmentId/employeeId)` · `PmSchedule(assetId, status)` · `AssetLoan(status, endDate)`
5. `bulk-import.ts:553` `logAudit` ใช้ client หลักใน transaction (กิน 2 connection) · ตัวออกเลขที่ (`pm.ts:91` ฯลฯ) โหลดทุกเลขเก่า · `repairs/page.tsx:88` รายชื่อด้วย `distinct` · heartbeat ของ Agent 4 query · backup cron อ่าน 170 ตารางเรียงทีละตัว
**ช่วง 7 — แคช/เรียลไทม์ที่ยังขาด**: route ติดตามสาธารณะ (`api/track/[token]/confirm`, `comment`, `track-design/[token]/rate`) ไม่ `revalidateTag` + `scheduleRefresh` · `trash.ts:330` กู้คืนไม่ล้าง page tag · `api/access-request` + `access-approval-public.ts:71` ไม่ล้างแท็ก · `getCachedSignedUrl` แคช null 30 นาที (`media.ts:46`) · `programmer-request-board.tsx:11` import ค่าจากไฟล์ "use client" · `external-api-auth.ts:85` และ `access-approval-public.ts:55` เขียน DB ไม่ await/after() · `offboard.ts` `returnOffboardingItems` ยังตั้งเครื่องซ่อมเป็น spare (ใช้ `planUnassign` แบบ `unassign.ts`)
**ช่วง 8 — หน้าเว็บ**: `nx-floorplan.tsx:25` import ค่าคงที่จาก `floor-scene` ทำให้ three.js โหลดทันที (ย้ายไป `.pure.ts`) · `realtime-refresh.tsx:64` refresh ทุกครั้งที่สลับแท็บ · นาฬิกาใน `nx-dashboard.tsx`/`performance-board.tsx` render ทั้งหน้าทุกวิ · ฟอนต์ Anuphan ไม่ได้ใช้ · `animated-list` (motion) ติดทุกหน้าผ่าน `alert-bell.tsx` · `assets-query.ts:191` sign รูปที่ไม่แสดง
**ช่วง 5 ที่เหลือ (วันที่ย่อย)**: `repairs/requests/workflow.tsx:66` เดือน UTC · `print-by-kind/route.ts:39` ปี UTC · `kpi/[metricKey]/records/page.tsx:43` · trend anchor `service-desk-overview.ts:264`/`programmer-report.tsx:130` · `calendar-window.ts` · วันคงเหลือประกัน 3 component ใช้ `daysUntil()` · `fmtBusinessMinutes` 8 จุดไม่ส่ง perDay · `toLocaleDateString` ไม่มี timeZone 3 จุด · `ticket-config.ts:48` ค่า default SLA ตอบรับต้องเป็น 60/120/240
**ช่วง 9 — งานใหญ่ (ถามผู้ใช้ก่อนทีละข้อ)**: CSP แบบ nonce · idle timeout ฝั่ง server · ลายเซ็นสคริปต์ Agent · ด่านสิทธิ์ระดับ page (~40 หน้าพึ่ง layout) · อนุมัติก่อนลงทะเบียนเครื่อง Agent ใหม่

## รอผู้ใช้ทำใน Dashboard (โค้ดทำแทนไม่ได้)
Supabase: ปิด Email signup · Azure provider ใช้ tenant องค์กร (ไม่ใช่ `common`) · เปิด "Secure password change" · bucket `asset-media` private · Google Cloud: Maps key จำกัด HTTP referrer · Gemini: ตั้งเพดานงบ

## กับดักที่เจอรอบนี้
- **ด่านใน `(main)/layout.tsx` ชนกับหน้า static**: layout เรียก `connection()` แล้ว และห้ามใส่ `export const dynamic = "force-static"` ในหน้าใต้ `(main)` (build ล้มที่ prerender — เคยเจอ `/assistant`, `/reports`)
- worktree ที่ใช้ junction ไปยัง node_modules ของรีโปหลัก: **ห้าม `git worktree remove` ก่อนถอด junction** (`(Get-Item <worktree>\node_modules).Delete()` ใน PowerShell) ไม่งั้นลบ node_modules ของรีโปหลักทิ้ง
- แก้ไฟล์ด้วย regex แบบมี optional comment group ไปลบ interface/ฟังก์ชันข้างเคียงทิ้ง 1 ครั้ง (tsc จับได้) — ลบฟังก์ชันซ้ำให้จับคู่ข้อความตรงตัว แล้วดู `git diff` ทุกครั้ง
- อัปเกรด Next ทำแบบ `npm install <pkg>@<ver> --package-lock-only` ไม่แตะ node_modules ที่ session อื่นใช้ร่วม
