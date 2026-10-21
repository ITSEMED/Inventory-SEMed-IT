# Handoff — แก้ผลตรวจโค้ดทั้งระบบ (เริ่ม 2569-10-20 · ปรับล่าสุด 2569-10-21)

ผลตรวจเต็ม (ไฟล์:บรรทัด ของทุกข้อ): `docs/audit-2569-10-20.md` · ตัวติดตามงาน claude-mem: `audit-fix-2569-10-20`
ผู้ใช้สั่ง "ทำให้ครบทุกข้อ" และ **push ทีละช่วงได้เลย** (ผ่าน tsc + `npm test` + `TZ=UTC npm test` แล้วตรวจบน production)
ในรายงานตรวจ เครื่องหมาย ✔ = "ยืนยันแล้วว่าเป็นปัญหาจริง" **ไม่ใช่** "แก้แล้ว" — เช็กโค้ดก่อนเชื่อทุกข้อ

## สถานะ: ช่วง 1–8 เสร็จ · ช่วง 9 ทำแล้ว 3 ข้อ (2569-10-21) · อีก 2 ข้อผู้ใช้สั่งเลื่อนไว้

## ช่วง 9 — ผลการตัดสินของผู้ใช้ (2569-10-21 ห้ามถามซ้ำ)
- ✅ **ด่านสิทธิ์ระดับ page** `588a4537` — `viewGate(cap)` (`components/layout/require-view.tsx`) ใน 104 หน้า คืนหน้าจอ "ไม่มีสิทธิ์" ไม่ throw · เทสต์ `nav-view-caps.test.ts` บังคับทุก page ใต้ `VIEW_CAP_BY_PREFIX` · ตรวจบน production ด้วยบัญชีแอดมินแล้ว (เปิดได้ปกติ) · ยังไม่ได้ทดสอบกับบัญชีที่ไม่มีสิทธิ์
- ✅ **idle timeout ฝั่ง server** `0c438ae4` — คุกกี้ `idle_at` httpOnly + HMAC ผูก `session_id` (`src/lib/idle-cookie.ts`) · ไม่มีคุกกี้ = นับจากเวลาล็อกอินใน claim `amr` · เบราว์เซอร์ต่อเวลาด้วย `POST /api/session/ping` (≤60 วิ, ปุ่ม "อยู่ต่อ" ส่งทันที, หมดเวลาได้ 401) · ผ่อนผัน 3 นาที (`IDLE_SERVER_GRACE_MS`) · ตรวจบน production แล้ว: ไม่ล็อกอิน → 307 /login, ล็อกอินแล้ว ping 204, คุกกี้ไม่เห็นจาก JS · ยังไม่ได้ทดสอบ: ปล่อยเครื่องจนหมดเวลาจริง 2 ชม.
- ✅ **อนุมัติเครื่อง Agent ใหม่** `bf337b06` — `AgentDevice.enrollmentStatus` (migration `20261021200000_agent_enrollment` ลงแล้ว แถวเดิม 21 เครื่อง approved) · รายละเอียดใน `docs/handoff-agent.md` หัวข้อ "การลงทะเบียนเครื่องใหม่"
- ⏸ **CSP แบบ nonce** — ผู้ใช้สั่งเลื่อน (ต้องทำทุกหน้าเป็น dynamic + เสี่ยง react-pdf/Maps/ผังอาคาร) รายละเอียดข้อ 1 ด้านล่าง
- ⏸ **ลายเซ็นสคริปต์ Agent** — ผู้ใช้ไม่มีใบรับรอง code signing สั่งเลื่อน (ทางเลือกที่เสนอไว้: ตรวจ SHA-256 ฝั่งเครื่อง) รายละเอียดข้อ 3 ด้านล่าง

## รายละเอียดเดิมของช่วง 9 (ข้อ 1 และ 3 ยังค้าง — ถามผู้ใช้ก่อนเริ่ม)

1. **CSP แบบ nonce** (รายงาน P2) — ตอนนี้ `script-src 'self' 'unsafe-inline'` ใน `next.config.ts:34` (คอมเมนต์บรรทัด 9 อธิบายว่าทำไมยังต้องมี) → ทำ nonce ต้องย้าย CSP ไปตั้งใน `src/proxy.ts` ต่อคำขอ และทุกหน้าต้องเป็น dynamic (หน้า static ใช้ nonce ไม่ได้) · `style-src 'unsafe-inline'` ยังต้องคง (inline style ทั้งแอป) · ทดสอบ: react-pdf, Google Maps, ผังอาคาร (worker/blob), `__impeccableLiveDev` — ชุดทดสอบบนเครื่องไม่มี CSP ต้องเปิดหน้า production ดู console
2. **idle timeout ฝั่ง server** (รายงาน P3) — ตอนนี้ `src/proxy.ts:140` เช็กคุกกี้ `last_activity` ที่ client เขียนเอง (`components/layout/idle-logout.tsx`) ไม่มีคุกกี้ = ไม่หมดเวลา · ค่าเวลาอยู่ `src/lib/session-config.ts` (`IDLE_TIMEOUT_MS`) · ทางเลือก: เก็บเวลาใช้งานล่าสุดฝั่ง server (ตาราง/คุกกี้ที่เซ็น HMAC แบบ `identity-header.ts`) · ระวังเพิ่ม query ต่อทุกคำขอ (pool 15 ช่อง)
3. **ลายเซ็นสคริปต์ Agent** — สคริปต์ PowerShell มาจาก `src/lib/agent-computers/agent-script-template.ts` (ต้องเป็น ASCII ล้วน + bump `AGENT_CURRENT_VERSION` ทุกครั้งที่แก้) แจกผ่าน `api/agent/latest-script` · ต้องการใบรับรอง code signing (ผู้ใช้ต้องจัดหา/ตัดสิน) หรือทางเลือกเช่นตรวจ hash ฝั่งเครื่อง
4. **ด่านสิทธิ์ระดับ page** (รายงาน P2) — ~40 หน้าใต้ `(main)` กันสิทธิ์ที่ `layout.tsx` (`<RequireView>`) อย่างเดียว (มี layout แบบนี้ 32 ไฟล์) · Next เตือนว่า layout ไม่ re-render ทุก navigation · ทางแก้: เรียก `requireCap("<โมดูล>:view")` ใน page ด้วย — ระวังกับดัก `connection()`/force-static ด้านล่าง
5. **อนุมัติก่อนลงทะเบียนเครื่อง Agent ใหม่** — ตอนนี้ `api/agent/heartbeat` และ `full-scan` `upsert` สร้างเครื่องใหม่ทันทีถ้ามี secret กลาง (`verifyAgentAuth` ใน `src/lib/agent-computers/auth.ts`) → เครื่องปลอมเข้า BOM ได้ · ทางเลือก: สร้างเป็นสถานะ "รออนุมัติ" (ต้อง migration + หน้าอนุมัติใน `/agent-computers`) — แตะ Agent ต้องอ่าน `docs/handoff-agent.md` ก่อน

## การตัดสินใจของผู้ใช้ (ห้ามถามซ้ำ)
- KPI M3 ทั้งปี = นาทีรวม ÷ จำนวนเหตุทั้งปี (`kpi/compute.ts summarizeYear` ผ่าน `meanParts`) · รายเดือนไม่เปลี่ยน
- บทความ KB ใหม่ตั้งต้นเป็นสาธารณะ **คงเดิม** · `/kb/category/*` สาธารณะคงเดิม
- ฟอร์มสาธารณะ **ไม่ใส่ CAPTCHA** ใช้ rate limit อย่างเดียว (`PUBLIC_FORM_HOURLY_CAP` ใน `src/lib/client-ip.ts`)
- default SLA "แก้เสร็จ" ใน `TICKET_DEFAULTS` **คง 240/1440/4320** (2569-10-21) — เป็นชั้นสุดท้ายของการเลือกค่า (ค่าของช่องรับงาน → ค่ากลาง AppSetting → `TICKET_DEFAULTS`) ทุกช่อง (it_support/his/crm/facility) ตั้งค่าของตัวเองไว้ครบ จึงไม่มีผลกับงานจริง · ค่าตอบรับเปลี่ยนเป็น 60/120/240 แล้ว

## ที่ทำแล้ว (commit หลักของแต่ละช่วง — รายละเอียดอยู่ในข้อความ commit)
- **ช่วง 1** `5be4a952` `f6fa76ba` `613c23ec` — ลายเซ็น HMAC ของ `x-user-email` (`identity-header.ts`) · ด่านบัญชีไม่ active ใน `(main)/layout.tsx` → `/auth/inactive` · `/auth/callback` เช็ก AppUser + กัน open redirect · `/settings` มีด่าน · Next 16.3.8
- **ช่วง 2** `8aa774ad` — RLS ทุกตาราง + ถอนสิทธิ์ anon/authenticated (ตรวจแล้ว 42501)
- **ช่วง 3** `f98d071c` `e69e20e3` — ความปลอดภัยที่เหลือเกือบทั้งหมด · CSP ล็อกโฮสต์ Supabase
- **ช่วง 4–5** — ตรรกะคลัง/จัดซื้อ/ยืม/ตรวจนับ/คำร้อง/ใบซ่อม/แจ้งเตือน/KPI/วันที่หลัก · วันที่ย่อย `e4a45c32` (เดือน/ปีไทย, ช่วงโหลดปฏิทินครอบวันสุดท้าย, `daysUntil`, `fmtBusinessMinutes` รับ `minutesPerDay`, **`BusinessHoursProvider` ส่งช่วงพักต่อ** — เดิมฝั่งเบราว์เซอร์นับเวลาพักเป็นเวลาทำการ)
- **ช่วง 6** `649b294c` — หน้าเครื่องรวม query เป็นรอบเดียว · migration `20261021090000_perf_indexes` (17 index ลงแล้ว) · bulk import logAudit หลัง commit · เลข PM ใช้ SQL MAX · heartbeat ลด query
- **ช่วง 7** `c2b67cbf` `a5ba2816` — route ติดตามสาธารณะ/กู้คืนถังขยะ/คำขอสิทธิ์ ล้างแท็ก + สัญญาณเรียลไทม์ · `getCachedSignedUrl` ไม่แคช null · `returnOffboardingItems` ใช้ `planUnassign` (หน้าต่างลาออกบอก "ปลดผู้ถือครอง" กับเครื่องที่ส่งซ่อม) · **ทดสอบกดจริงบน production แล้ว** ลบข้อมูลทดสอบครบ (เหลือ Discord 2 ข้อความ)
- **ช่วง 8** `1a23ad17` — ผังอาคารไม่ลาก three.js ตอนเปิดหน้า (`scene-consts.pure.ts`) · `RealtimeRefresh` ไม่ refresh ทุกครั้งที่สลับแท็บ · นาฬิกาเป็นคอมโพเนนต์ใบ · เลิกโหลด Anuphan/IBM Plex Mono (`font-mono` = Geist Mono) · `AnimatedList` เป็น CSS ไม่ใช้ motion

## ค้างเล็ก ๆ / ยังไม่ได้ทดสอบ
- ปุ่มเบิกอะไหล่ในการ์ดอะไหล่ยังโชว์บนใบซ่อมที่ปิดแล้ว (server กันแล้ว แค่ซ่อนปุ่ม)
- แพ็กเกจ `motion` ไม่มีใคร import แล้ว แต่ยังอยู่ใน package.json (ถอนต้องแตะ lockfile/node_modules ที่ใช้ร่วม)
- ยังไม่ได้ทดสอบบน production: ยืนยันรอบนับสต็อก · จ่ายของเป็นชุด · ปิดคำร้องหลายใบ · ข้อความใหม่ในหน้าต่างลาออก · เลข PM จริง (ตาราง PM บน production ยังว่าง) · ขนาด JS ที่ลดลงของหน้าผังอาคาร (แท็บของส่วนขยายถูก throttle วัดไม่ได้ความ)

## พฤติกรรมที่เปลี่ยน (แจ้งผู้ใช้แล้ว)
- เปลี่ยนคอมพิวเตอร์เสียผ่านใบขอเบิก: ต้องปลดระวางที่หน้าอุปกรณ์ก่อน (บันทึกล้างข้อมูล PDPA) แล้วเลือก "เบิกใหม่"
- เบิกอะไหล่เข้าใบซ่อมที่รับคืนแล้วไม่ได้ · `deleteRepairTicket` ไม่เปิดคำร้องที่ปิดแล้วกลับมา (กัน closedAt/M2)
- ฟอร์มยืมสาธารณะ: ≤90 วัน เริ่มไม่เกิน 180 วันข้างหน้า (`src/lib/loans/loan-request-limits.ts`)
- `/pm/[token]` ไม่แสดง EDR/ลิขสิทธิ์ OS · Agent 1.7.5 ล็อกสิทธิ์ไฟล์ `device-secret.txt` และเครื่องที่ graduate แล้วไม่ได้ secret กลาง (รีเซ็ต token เครื่องแล้วต้องลงใหม่)
- `font-mono` ทั้งแอปเป็น Geist Mono (เดิม IBM Plex Mono)

## รอผู้ใช้ทำใน Dashboard (โค้ดทำแทนไม่ได้)
Supabase: ปิด Email signup · Azure provider ใช้ tenant องค์กร (ไม่ใช่ `common`) · เปิด "Secure password change" · bucket `asset-media` private · Google Cloud: Maps key จำกัด HTTP referrer · Gemini: ตั้งเพดานงบ

## กับดัก
- **ด่านใน `(main)/layout.tsx` ชนกับหน้า static**: layout เรียก `connection()` แล้ว ห้ามใส่ `export const dynamic = "force-static"` ในหน้าใต้ `(main)` (build ล้มที่ prerender — เคยเจอ `/assistant`, `/reports`)
- worktree ที่ใช้ junction ไปยัง node_modules ของรีโปหลัก: **ห้าม `git worktree remove` ก่อนถอด junction** (`(Get-Item <worktree>\node_modules).Delete()` ใน PowerShell)
- แก้ไฟล์ด้วยสคริปต์แทนข้อความ: ให้ตรวจว่าข้อความเดิมเจอ **ครั้งเดียวพอดี** ก่อนแทน และดู `git diff` ทุกครั้ง (เคยลบฟังก์ชันข้างเคียงทิ้ง / เคยจับคู่ข้อความที่เพิ่งแทรกเข้าไปเอง)
- อัปเกรดแพ็กเกจทำแบบ `npm install <pkg>@<ver> --package-lock-only` ไม่แตะ node_modules ที่ session อื่นใช้ร่วม
- animation ที่แตะ `transform` ห้ามใช้ fill-mode `both` (stacking context ค้างถาวร — คอมเมนต์ของ `reveal-up` ใน globals.css) ใช้ `backwards`
- `capture-m2-golden.ts` เขียนไฟล์ทองทับทุกครั้ง ผลต่างจากไฟล์เดิมด้วยข้อมูลใหม่อยู่แล้ว — เทียบ M2 ต้องรันทั้งก่อนและหลังแก้ในข้อมูลชุดเดียวกัน
- ทดสอบกับคำร้องสาธารณะ: route ยืนยัน/ตอบกลับยิง Discord จริง (ลบไม่ได้) และเขียน `notify_logs` — ลบให้ครบด้วยการจด id สูงสุดของตาราง log ก่อนทดสอบ แล้วค้นทุกตารางหลังลบ
