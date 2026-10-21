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
**ช่วง 6 — ความเร็ว DB: เสร็จแล้ว** (`649b294c`, 2569-10-21) — หน้าเครื่องรวม query หลัง query หลักเป็นรอบเดียว + `getExpenseCreateContexts` · audit_logs select+take · migration `20261021090000_perf_indexes` (17 index, **ลงแล้ว** — ตารางเล็กสุด ๆ ใหญ่สุด ~2.4k แถว จึงไม่ใช้ CONCURRENTLY) · bulk import logAudit หลัง commit · เลข PM/PMB ใช้ SQL MAX · `/repairs` groupBy · heartbeat ลด query
- ตั้งใจไม่แก้: `/vendors` `_count` (Prisma ทำเป็น LEFT JOIN + GROUP BY ต่อ relation ใน query เดียวอยู่แล้ว + แคช 60 วิ — ที่ช่วยจริงคือ index vendor_id) · backup cron อ่านทีละตาราง (ใช้ session pool 15 ช่อง ขนานแล้วแย่งช่อง production; วันละครั้ง ไม่กี่วิ) · ตัวออกเลขที่แยกตามปี (RCA/QC/DSR/BR/CHG/RP/expense — ชุดละไม่กี่แถว)
- พบว่าทำไปแล้วในรอบก่อน: stocktake ปิดรอบแบบ batch · `getAlertSummary` ใช้ `getCachedAlerts` · data quality แคช 600 วิ + tag
- ยังไม่ได้ตรวจกับข้อมูลจริง: PM/รอบช่างบน production ว่างอยู่ (SQL MAX คืน 0 ถูก แต่ยังไม่เคยเจอเลขจริง)
- เจอระหว่างทาง (ยกไปช่วง 5 ที่เหลือ): `repairs.ts nextTicketNo` ใช้ `new Date().getFullYear()` = ปี UTC (1 ม.ค. 00:00–06:59 น. ได้เลขปีเก่า)
**ช่วง 7 — แคช/เรียลไทม์: เสร็จแล้ว** (`c2b67cbf`, 2569-10-21) — route ติดตามสาธารณะ 3 ตัว revalidateTag + scheduleRefresh (Discord ของยืนยัน/ตอบกลับย้ายเข้า `after()`) · กู้คืนถังขยะล้างแท็กตามชนิด (`RESTORE_TAGS` ใน `trash.ts`) · คำขอสิทธิ์/อนุมัติผ่านลิงก์ล้างแท็ก · เขียน DB ลอยๆ 2 จุดห่อ `after()` · `getCachedSignedUrl` ไม่แคช null · `RequestsInbox` รับ `workflowKey` แทนตัว workflow · `returnOffboardingItems` ใช้ `planUnassign` · `revalidateRepairs` ส่งสัญญาณ `repair-requests` + ล้างแท็กคำร้องด้วย
- `revalidatePath("/assets")` ที่ไม่มีผล: แก้ไปแล้วในรอบก่อน (ทุกไฟล์ล้าง `PAGE_CACHE_TAGS.assets` แล้ว)
- ตรวจบน production แล้ว (ล็อกอิน, อ่านอย่างเดียว): หน้าเครื่อง 2 เครื่อง (ปุ่ม "ดูตำแหน่งบนผัง" ขึ้น), ใบซ่อม, `/repairs`, `/repairs/requests`, `/his` `/crm` `/facility` (กระดานมีขั้น "รอทดสอบ/ยืนยัน" = workflow ถูก), ถังขยะ, `/access-requests`, `/vendors`, `/software/register` — 200 ไม่มี error console
- **ทดสอบกดจริงบน production แล้ว 2569-10-21** (ข้อมูลติดป้าย TEST-CLAUDE ลบคืนครบ ค้นทุกตารางแล้วไม่เหลือ · เหลือข้อความ Discord 2 ข้อความที่ลบไม่ได้): ผู้แจ้งยืนยัน → การ์ดโผล่บน `/his` ที่เปิดค้างใน 1 วิ ไม่โหลดทั้งหน้า · ตอบกลับ → ป้าย "ผู้แจ้งตอบกลับ" ใน 2 วิ · ลบแล้วกู้คืนจากถังขยะ → การ์ดกลับมาในอีกแท็บใน 1 วิ · ลาออกพร้อมคืนเครื่องใช้งาน+เครื่องส่งซ่อม → ชิ้นแรก spare/คลัง IT + movement return, ชิ้นส่งซ่อมคง repair ปลดผู้ถือครองอย่างเดียว
- ตามมาจากการทดสอบ: หน้าต่างลาออกเคยเขียน "คืนเข้าคลัง" กับเครื่องที่ส่งซ่อมอยู่ → แก้เป็น "ปลดผู้ถือครอง" (`a5ba2816`) — ยังไม่ได้เปิดหน้าต่างดูข้อความใหม่กับข้อมูลจริง

**ช่วง 8 — หน้าเว็บ: เสร็จแล้ว** (`1a23ad17`, 2569-10-21) — ค่าคงที่ของผังอาคารย้ายไป `scene-consts.pure.ts` (floor-scene re-export) · `RealtimeRefresh` กลับมาที่แท็บ refresh เฉพาะมีสัญญาณค้าง/ช่องหลุด/ซ่อน > 5 นาที · นาฬิกา dashboard/performance board เป็นคอมโพเนนต์ใบ · เลิกโหลด Anuphan (โหลดเฉพาะ `/styleguide`) และ IBM Plex Mono (`font-mono` = Geist Mono) · `AnimatedList` เป็น CSS (`animated-list-in` ใน globals.css, fill-mode backwards) ไม่ใช้ motion แล้ว — แพ็กเกจ `motion` ยังอยู่ใน package.json (ไม่ได้ถอน เพราะต้องแตะ lockfile/node_modules ที่ใช้ร่วม) · รายการอุปกรณ์ไม่เซ็นรูปที่ไม่ได้แสดง
- ทำไปแล้วในรอบก่อน: matcher ของ proxy กัน .hdr/.mjs/.js · Cache-Control ของ `/models/*`
- ตรวจบน production แล้ว: นาฬิกาเดิน · หน้าโหลดแค่ Noto Sans Thai/Geist/Geist Mono · กระดิ่งเปิดได้ animation จบแล้ว transform เป็น none · ผังอาคาร 3 มิติโหลดได้ ป้ายอาคารตรงตำแหน่ง ไม่มี error console
- ยังไม่ได้วัด: ขนาด JS ที่ลดลงจริงของหน้าผังอาคาร (แท็บของส่วนขยายถูก throttle วัดเวลาไม่ได้ความ)
**ช่วง 5 ที่เหลือ (วันที่ย่อย): เสร็จแล้ว** (`e4a45c32`, 2569-10-21) — เดือน/ปีไทยใน `workflow.tsx` `print-by-kind` `kpi/[metricKey]/records` และเลขใบซ่อม (`repairs.ts nextTicketNo`) · จุดยึดกราฟแนวโน้มใช้ `trailingMonthsRangeTh().from` · `calendarWindowRange` คิดจากปฏิทินไทยและครอบวันสุดท้ายทั้งวัน (เดิมงานวันสุดท้ายของช่วงตกหล่น) + เทสต์ไม่ขึ้นกับเขตเวลา · วันคงเหลือประกัน 3 จุดใช้ `daysUntil()` · `fmtBusinessMinutes` 8 จุดส่ง `minutesPerDay` (หน้าภาพรวมได้จาก `ServiceDeskOverview.minutesPerDay`) · `toLocaleDateString` 3 จุดใส่ timeZone · default SLA ตอบรับ 60/120/240
- **เจอเพิ่มและแก้แล้ว**: `BusinessHoursProvider` ไม่ส่งช่วงพักต่อ → ฝั่งเบราว์เซอร์นับ 12:00–13:00 เป็นเวลาทำการ (แถบ SLA บนหน้าจอไม่ตรงกับเส้นตายของ server)
- **ผู้ใช้ตัดสินแล้ว 2569-10-21 (ห้ามถามซ้ำ)**: default SLA "แก้เสร็จ" ใน `TICKET_DEFAULTS` **คง 240/1440/4320 ไว้ตามเดิม** — เป็นชั้นสุดท้ายของการเลือกค่า (ค่าของช่องรับงาน → ค่ากลาง AppSetting → `TICKET_DEFAULTS`) และทุกช่อง (it_support/his/crm/facility) ตั้งค่าของตัวเองไว้ครบ จึงไม่มีผลกับงานจริง
- ไม่ได้รัน `capture-m2-golden.ts`: M2 ใช้ SLA แก้เสร็จฝั่ง server ซึ่งรอบนี้ไม่แตะ และสคริปต์เขียนไฟล์ทองทับ (ต่างจากเดิมด้วยข้อมูลใหม่อยู่แล้ว)
- ตรวจบน production แล้ว: `/calendar` `/repairs/calendar` `/service-desk-overview` (ตัวเลขเฉลี่ยแสดงตามนาทีทำการจริง) `/reports/his` `/reports/crm` `/reports/repair-requests` `/reports/executive` `/kpi/m2/records` `/vendors` `/assets/computers` หน้าเครื่อง — 200 ไม่มี error console ที่ `/calendar`
**ช่วง 9 — งานใหญ่ (ถามผู้ใช้ก่อนทีละข้อ)**: CSP แบบ nonce · idle timeout ฝั่ง server · ลายเซ็นสคริปต์ Agent · ด่านสิทธิ์ระดับ page (~40 หน้าพึ่ง layout) · อนุมัติก่อนลงทะเบียนเครื่อง Agent ใหม่

## รอผู้ใช้ทำใน Dashboard (โค้ดทำแทนไม่ได้)
Supabase: ปิด Email signup · Azure provider ใช้ tenant องค์กร (ไม่ใช่ `common`) · เปิด "Secure password change" · bucket `asset-media` private · Google Cloud: Maps key จำกัด HTTP referrer · Gemini: ตั้งเพดานงบ

## กับดักที่เจอรอบนี้
- **ด่านใน `(main)/layout.tsx` ชนกับหน้า static**: layout เรียก `connection()` แล้ว และห้ามใส่ `export const dynamic = "force-static"` ในหน้าใต้ `(main)` (build ล้มที่ prerender — เคยเจอ `/assistant`, `/reports`)
- worktree ที่ใช้ junction ไปยัง node_modules ของรีโปหลัก: **ห้าม `git worktree remove` ก่อนถอด junction** (`(Get-Item <worktree>\node_modules).Delete()` ใน PowerShell) ไม่งั้นลบ node_modules ของรีโปหลักทิ้ง
- แก้ไฟล์ด้วย regex แบบมี optional comment group ไปลบ interface/ฟังก์ชันข้างเคียงทิ้ง 1 ครั้ง (tsc จับได้) — ลบฟังก์ชันซ้ำให้จับคู่ข้อความตรงตัว แล้วดู `git diff` ทุกครั้ง
- อัปเกรด Next ทำแบบ `npm install <pkg>@<ver> --package-lock-only` ไม่แตะ node_modules ที่ session อื่นใช้ร่วม
