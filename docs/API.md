# API Documentation — SEMed Nexus

> เอกสารนี้ครอบคลุมเฉพาะ **Route Handler** ภายใต้ `src/app/api/**/route.ts` (30 endpoints)
> ซึ่งเป็นจุดเดียวในระบบที่มี HTTP endpoint แบบ REST จริง ๆ
>
> **ส่วนที่เหลือของแอป (เกือบทั้งหมด) ไม่ใช่ REST API** — เป็น **Next.js Server Actions**
> (`"use server"` ใน `src/lib/actions/*.ts`) ที่ frontend เรียกตรงผ่าน RSC/form action ไม่มี
> URL/HTTP method ให้เอกสารแบบนี้ ถ้าต้องการดูรายการ server action ให้ไล่ดูตามไฟล์ใน
> `src/lib/actions/` แทน (แต่ละไฟล์ผูกกับ 1 โมดูล เช่น `repairs.ts`, `assets.ts`,
> `budget-projects.ts` ฯลฯ)
>
> อัปเดตล่าสุด: 2569-09-14 (ตรงกับ commit ล่าสุดของ handoff ใน `CLAUDE.md`) — ถ้าพบ endpoint ใหม่
> ใต้ `src/app/api/` ที่ไม่มีในนี้ ให้เพิ่มตามรูปแบบเดียวกัน

---

## ภาพรวม

- **Base URL**: `https://<deployment>.vercel.app` (production) — ไม่มี versioning (`/v1/` ฯลฯ)
- ทุก endpoint คืนค่าเป็น JSON ยกเว้นที่ระบุไว้ชัดเจนว่าเป็นไฟล์ (PDF/ZIP/text)
- **ไม่มี OpenAPI/Swagger spec** — เอกสารนี้เขียนด้วยมือจากการอ่านโค้ดจริง

### รูปแบบการยืนยันตัวตนที่ใช้ (8 แบบ)

| แบบ | ใช้กับ | กลไก |
|---|---|---|
| **Public — ไม่มี auth** | ฟอร์มสาธารณะ, health check | เปิดให้ทุกคนเรียกได้ มักมี honeypot + rate limit แทน |
| **Track token** | หน้าติดตามงานสาธารณะ | token สุ่มยาวใน URL path (`[token]`) แทนการล็อกอิน |
| **External API key** | ระบบภายนอกที่ดึงข้อมูล read-only | `Authorization: Bearer <key>` เทียบแฮชใน DB + ต้องมี scope ที่ endpoint นั้นต้องการ |
| **`requireAuth()`** | endpoint ที่ผู้ใช้ในระบบ (staff/admin) เรียก | ต้องมี Supabase session + แถว `AppUser` ที่ active |
| **`requireAuth()` + capability** | endpoint ที่ดึงข้อมูลข้ามทั้งองค์กร | เช็ค `hasCap("...")` เพิ่มเติม (เช่น `access:audit`) |
| **`requireAdmin()`** | งานที่ sensitive มาก | ต้องเป็น role admin เท่านั้น |
| **Agent token** | Agent Computers บนเครื่องพนักงาน | `verifyAgentAuth` (token ต่อเครื่อง หรือ secret กลางที่หมุนทุก 7 วัน) — fail-closed |
| **Bearer `CRON_SECRET`** | Vercel Cron jobs | เทียบ token ตรง ๆ, fail-closed ถ้าไม่ตั้ง env |
| **HMAC signature** | LINE webhook | ตรวจ `x-line-signature` แบบ timing-safe |

### รูปแบบที่ใช้ซ้ำในทุกฟอร์มสาธารณะ

- **Rate limit ต่อ IP** — อ่าน IP จาก `x-real-ip` ก่อน แล้ว fallback ไป `x-forwarded-for` (กัน IP ปลอมหลบ rate limit) นับจากตารางจริง (เช่นนับแถว `RepairRequest` ที่สร้างใน 10 นาทีล่าสุด) ไม่ใช้ in-memory store แยก
- **Honeypot field** — ช่อง `website` ที่ซ่อนไว้ในฟอร์ม บอทกรอกแล้วโดน reject เงียบ ๆ
- **เลขที่เอกสาร** (`requestNo`/`ideaNo`/`loanNo`) —ออกเลขแบบ retry loop สูงสุด 6 ครั้งกัน unique constraint ชนจาก race condition
- **Discord notification** — ยิงผ่าน `after()` (Next.js) เสมอ ไม่ใช่ fire-and-forget ตรง ๆ (กัน Vercel freeze function ก่อนส่งเสร็จ — เจอบั๊กจริงมาแล้ว ดู `CLAUDE.md` handoff 2569-09-14)
- **Track token ไม่หลุดเข้า Discord message** — เพราะเปิดเผยแล้วใครก็ดูสถานะ/ข้อมูลผู้แจ้งได้โดยไม่ต้องล็อกอิน

---

## 1) ฟอร์มสาธารณะ (Public Request Forms)

ไม่มี session ใด ๆ — ทุกคนที่รู้ URL เรียกได้ (มีแต่ rate limit + honeypot กัน)

### `POST /api/report-issue`
แจ้งปัญหา/ซ่อม รองรับหลาย stream (IT Support / HIS / CRM)
- **Guard**: honeypot `website` · rate limit 5 ครั้ง/IP+stream/10 นาที
- **Body**: `reporterName`, `reporterSurname`, `reporterPhone`, `departmentId`, `problemTypes[]`, `description`, `incidentDate`, `location`, `priority`, `extraData`, `attachments[]` (path ต้องขึ้นต้น `tickets/`), `streamCode` (ไม่ระบุ/ปิดอยู่ → fallback `it_support`) — ฟิลด์บังคับ dynamic ตาม `TicketField` ต่อ stream
- **Response**: `{ success: true, requestNo, trackToken }` — error `{ success:false, error }` (400/429/500/503)
- **Side effects**: สร้าง `RepairRequest` (เลขที่ `<prefix>-YYYYMMDD-####`, auto-assign ตาม `RequestStream.defaultAssigneeEmail`) → `revalidateTag(serviceRequests)` → Discord embed (ถ้า `discordEnabled`) → web push ตาม stream

### `POST /api/report-issue/upload`
อัปโหลดรูปแนบก่อนส่งฟอร์มข้างต้น
- **Guard**: rate limit 15 ครั้ง/IP+stream/10 นาที (นับผ่าน `AuditLog` entity `ticket_upload`) · ตรวจ magic bytes ว่าเป็นรูปจริง
- **Body**: `multipart/form-data` — `file` (image ≤6MB), `streamCode` (optional)
- **Response**: `{ path, sizeKB }`
- **Side effects**: บีบรูป (1200px, webp q70) → อัปโหลด Supabase Storage `tickets/<date>/<ts>-<rand>.webp`

### `POST /api/design-request`
ขอสั่งทำงานกราฟิก
- **Guard**: honeypot · rate limit 5 ครั้ง/IP/10 นาที
- **Body**: `requesterName`, `requesterPhone`, `departmentId`, `workType`, `title`, `description`, `sizeSpec`, `quantity`, `channel`, `requestedDueDate`, `attachments[]` (path ขึ้นต้น `design/`, ≤5 ไฟล์)
- **Response**: `{ success: true, requestNo, trackToken }`
- **Side effects**: สร้าง `DesignRequest` (เลขที่ `DG-YYYYMMDD-####`) → Discord → push category `designPendingRequests`

### `POST /api/design-request/upload`
อัปโหลดรูปอ้างอิงงานกราฟิก
- **Guard**: rate limit 15 ครั้ง/IP/10 นาที (`AuditLog` entity `design_upload`)
- **Body**: `multipart/form-data` — `file` (image ≤6MB)
- **Response**: `{ path, sizeKB }`
- **Side effects**: บีบรูป (1600px, webp q75 — ใหญ่กว่า report-issue) → `design/<date>/<ts>-<rand>.webp`

### `POST /api/loan-request`
ยื่นคำขอยืมอุปกรณ์ (หลายเครื่องต่อครั้ง)
- **Guard**: honeypot · rate limit 5 "กลุ่มคำขอ"/IP/10 นาที · จำกัด ≤10 asset/ครั้ง
- **Body**: `assetIds[]`, `borrowerName`, `borrowerSurname`, `borrowerPhone`, `departmentId`, `purpose`, `startDate`, `endDate`, `signatureDataUrl` (PNG data URL)
- **Response**: `{ success: true, created:[{loanNo, assetLabel}], skipped:[{assetLabel, reason}], requestGroupToken }` (409 ถ้าชนกับการจองที่มีอยู่)
- **Side effects**: เช็ค conflict ผ่าน `Serializable` transaction → สร้างหลายแถว `AssetLoan` (เลขที่ `LN-<ปีพศ>-####`, สถานะ `requested`) → อัปโหลดลายเซ็น `loans/pending/...` → Discord (ยิงเสมอ ไม่มี toggle)

### `POST /api/procurement-request`
ยื่นคำขอเบิกอุปกรณ์ (หลายรายการต่อใบ)
- **Guard**: honeypot · rate limit 5 ครั้ง/IP/10 นาที
- **Body**: `reporterName`, `requesterEmployeeId`, `departmentId` (บังคับ), `items[]` (`{itemDescription, stockItemId, quantity ≤999, requestKind}` ≤10 รายการ), `neededByDate`, `reason`, `priority`
- **Response**: `{ success: true, requestNo, trackToken }`
- **Side effects**: สร้าง `ProcurementRequest` + `ProcurementRequestItem[]` (เลขที่ `PR-YYYYMMDD-####`, `source:"public"`) → Discord (ยิงเสมอ)

### `POST /api/improvement-ideas`
เสนอไอเดียปรับปรุงระบบ
- **Guard**: บังคับ `reporterEmployeeId` ต้องมีจริงใน `Employee` (active, not deleted) · honeypot · rate limit 5 ครั้ง/IP/10 นาที
- **Body**: `reporterName`, `reporterEmployeeId`, `systemTag` (his/crm/other), `title` (≤200 ตัวอักษร), `description`, `frequency`, `workaround` (optional, ≤200 ตัวอักษร)
- **Response**: `{ success: true, ideaNo, trackToken }`
- **Side effects**: สร้าง `ImprovementIdea` (เลขที่ `II-YYYYMMDD-####`, `departmentId` derive จาก employee เสมอ ไม่รับจาก client) → `revalidateTag(improvementIdeas)` → Discord

### `POST /api/improvement-ideas/[id]/support`
กดสนับสนุนไอเดีย — **ทางเดียว ไม่มี endpoint ถอนสนับสนุน**
- **Guard**: บังคับ `employeeId` มีจริง · unique constraint กันสนับสนุนซ้ำ (`idea_id, employee_id`) · rate limit 30 ครั้ง/IP/10 นาที
- **Body**: `{ employeeId: number }`
- **Response**: `{ success: true, supporterCount }` (409 = สนับสนุนไปแล้ว)
- **Side effects**: สร้าง `IdeaSupporter` — ต้อง idea เป็น `published:true, deletedAt:null, status != rejected`

### `POST /api/access-request`
ยื่นคำขอสิทธิ์ใช้งานระบบ (FM-IT-01 grant / FM-IT-09 modify) — **revoke ไม่รองรับผ่าน endpoint นี้** (IT เริ่มเองจากในระบบ)
- **Guard**: honeypot · rate limit 5 ครั้ง/IP/10 นาที · `kind` ที่ไม่ใช่ `modify` fallback เป็น `grant` เสมอ
- **Body**: `kind` (grant/modify), `titlePrefix`, `firstName`, `lastName`, `jobTitle`, `departmentId`, `nationalId` (13 หลัก, บังคับ), `requestedUsername` (บังคับถ้า grant), `systemOptionIds[]` (≥1), `otherSystemText`, `reason` (บังคับถ้า modify), `signatureDataUrl`
- **Response**: `{ success: true, requestNo, trackToken }`
- **Side effects**: อัปโหลดลายเซ็น `access-requests/pending/...` (ล้มเหลวไม่ block คำขอ) → เรียก `createAccessRequestCore()` สร้าง `AccessRequest` (`source:"public"`)

---

## 2) หน้าติดตามสาธารณะ (Track)

ยืนยันตัวตนด้วย **token ใน URL** เท่านั้น ไม่มี session

### `POST /api/track/[token]/rate`
ให้คะแนนความพึงพอใจหลังปิดงาน
- **Body**: `{ rating: 1-5, comment?: string }`
- **Response**: `{ success }` (400 = ยังไม่เสร็จงาน/เคยให้คะแนนแล้ว/stream ปิดรับคะแนน, 404 = token ไม่พบ)
- **Side effects**: อัปเดต `RepairRequest.rating/ratingComment/ratedAt` — ต้องสถานะ `closed`/ticket `returned` เท่านั้น

### `POST /api/track/[token]/comment`
ผู้แจ้งพิมพ์ข้อความตอบกลับ
- **Guard**: rate limit 5 ข้อความ/10 นาที ต่อคำร้อง
- **Body**: `{ body: string }` (≤1000 ตัวอักษร)
- **Response**: `{ success }`
- **Side effects**: สร้าง `RepairComment` (`authorEmail:null, internal:false`) — **ไม่แตะสถานะคำร้อง** → แจ้งเจ้าหน้าที่ที่ assign ผ่าน LINE/Discord (`notifyReporterActivity`)

### `POST /api/track/[token]/confirm`
ผู้แจ้งกดยืนยันว่าใช้งานได้แล้ว (เฉพาะสถานะ `testing`)
- **Body**: ไม่มี
- **Response**: `{ success: true, alreadyConfirmed? }` — กดซ้ำได้ ไม่ error
- **Side effects**: อัปเดต `RepairRequest.reporterConfirmedAt` (**ไม่ปิดใบ**) → `notifyReporterActivity`

---

## 3) Agent Computers (เครื่องพนักงาน)

ไม่มี user session — ยืนยันด้วย `verifyAgentAuth` (token ต่อเครื่อง หรือ secret กลางที่หมุนทุก 7 วัน, fail-closed) + rate limit

### `POST /api/agent/heartbeat`
รับสถานะออนไลน์ + %RAM/CPU ทุก ~20-30 นาที
- **Body**: `{ deviceUid, hostname, ipAddress?, agentVersion?, ramUsedPercent?, cpuUsedPercent? }` (≤64KB)
- **Response**: `{ success, latestVersion, issuedSecret, forceFullScan }`
- **Side effects**: upsert `AgentDevice` + `AgentHeartbeatBucket` (รายชั่วโมง), เคลียร์ flag ขอสแกนด่วนถ้ามี

### `GET /api/agent/latest-script`
ให้ agent ดึงสคริปต์ล่าสุดไปทับตัวเอง (self-update)
- **Query**: `?deviceUid=`
- **Response**: `text/plain` (เนื้อ PowerShell script, `Cache-Control: no-store`)
- **Side effects**: ไม่มี

### `POST /api/agent/full-scan`
รับผลสแกนเต็มรูปแบบวันละครั้งต่อเครื่อง
- **Guard**: จำกัด body ≤2MB (เช็ค Content-Length ก่อน parse), array ทุกตัว clamp ตาม `AGENT_ARRAY_LIMITS`
- **Body**: payload ใหญ่ (system/os/cpu/gpu/disks/ram/volumes/network/patches/software/monitors/localAdmins/autostarts/security flags ฯลฯ)
- **Response**: `{ success, flaggedCount, changesLogged, latestVersion, issuedSecret }`
- **Side effects**: transaction ใหญ่ — replace ตารางลูกทั้งหมด (disk/ram/volume/patch/software/gpu/nic/peripheral/monitor/localAdmin/autostart/flag), บันทึก diff เป็น `AgentDeviceChange`, sync ชิ้นส่วนเข้า BOM ถ้าผูก Asset, ตรวจ blacklist software/EDR, `revalidateTag(agentComputers)`

---

## 4) Webhook / Integration ภายนอก

### `POST /api/line-webhook`
รับ event จาก LINE Messaging API — (1) postback ปุ่มอนุมัติ/ไม่อนุมัติคำขอสิทธิ์ (2) ข้อความรหัส 6 หลักผูกบัญชี LINE
- **Guard**: ตรวจ `x-line-signature` แบบ HMAC-SHA256 timing-safe เทียบ `lineChannelSecret`
- **Body**: LINE event payload (`events[]`) — postback data `approve:token`/`reject:token`, message text = รหัส 6 หลัก
- **Response**: `{ ok: true }` เสมอ (แม้ error ภายในก็ตอบ 200 กัน LINE retry ซ้ำ), 401 ถ้า signature ผิด, 503 ถ้ายังไม่ตั้งค่า LINE
- **Side effects**: `decideByToken` (อนุมัติ/ปฏิเสธคำขอสิทธิ์), ผูก `Employee.lineUserId`/`AppUser.lineUserId`, ตอบกลับผ่าน `replyLine`

### `POST /api/chat`
แชทถาม-ตอบข้อมูลอุปกรณ์ด้วย AI (Gemini, tool-calling loop)
- **Guard**: `requireAuth()` + rate limit 20 ข้อความ/5 นาที/อีเมล (in-memory)
- **Body**: `{ messages: {role, content}[] }`
- **Response**: `{ reply: string }` — loop สูงสุด 6 รอบ tool-call ก่อนบังคับตอบ
- **Side effects**: เรียก tool อ่านข้อมูล asset จาก DB เท่านั้น (ไม่มี write) → เรียก Gemini API ภายนอก

---

## 5) System / Ops

### `GET /api/health`
Health check สาธารณะ (สำหรับ UptimeRobot ฯลฯ)
- **Guard**: ไม่มี — เปิดสาธารณะ, `force-dynamic`
- **Response**: `{ status:"ok", db:"ok" }` 200 หรือ `{ status:"fail", db:"fail" }` 503 (ตั้งใจไม่ใส่รายละเอียด error กัน connection string หลุด)

### `GET /api/backup/full-zip`
ดาวน์โหลดไฟล์สำรองข้อมูลทั้งหมด (manual, on-demand)
- **Guard**: `requireAdmin()`
- **Response**: `application/zip`, `Content-Disposition: attachment; filename="full-backup-{date}.zip"`

### `GET /api/cron/gc`
เก็บกวาดไฟล์กำพร้า + retention audit log เก่า >24 เดือน (สำรอง — ปกติ piggyback ไปรันใน `/api/cron/backup` แทน เพราะโควตา cron ของ Vercel เต็ม)
- **Guard**: Bearer token เทียบ `CRON_SECRET`
- **Response**: `{ success, ...result }`

### `GET /api/cron/backup`
Cron รายวัน (Vercel) — สร้าง backup DB + piggyback: gc (ทุกวันอาทิตย์), integrity check (ทุกวันพุธ), หมุน agent shared secret (ทุก 7 วัน)
- **Guard**: Bearer token เทียบ `CRON_SECRET`
- **Response**: `{ success, path, tableCounts, mirrored, gc, drill, agentSecretRotation }`

### `GET /api/cron/notify`
Cron รายวัน — ส่ง digest alert เข้า Discord/Telegram + housekeeping (sync M365 license, cleanup retention, reap ack เก่า)
- **Guard**: Bearer token เทียบ `CRON_SECRET`
- **Response**: `{ success, sent, urgent, reaped, discord, telegram }`

---

## 6) External Data API — ให้ระบบภายนอกดึงข้อมูล (read-only)

**นี่คือ API ตัวเดียวในระบบที่ออกแบบมาให้ระบบอื่นเชื่อมต่อจริงจัง** (ต่างจากฟอร์มสาธารณะที่ออกแบบให้
คนกรอกผ่านเบราว์เซอร์) — ยืนยันตัวตนด้วย **API key ต่อระบบ** พร้อมจำกัดสิทธิ์ข้อมูล (scope) แยกราย key
จัดการ key ได้ที่ `/settings/api-keys` (เฉพาะ admin)

- **Auth**: header `Authorization: Bearer <api key>` (key มี prefix `sxk_`) — key เก็บเป็นแฮช sha256 ใน
  DB เท่านั้น (`ExternalApiKey.keyHash`) โชว์ค่าจริงให้แอดมินเห็นแค่ครั้งเดียวตอนออก key
- **Scope**: แต่ละ key ระบุได้ว่าดึง resource ไหนได้บ้าง (`employees` / `departments` / `sites`) — เรียก
  endpoint ที่ไม่อยู่ใน scope ของ key จะได้ `403`
- **Rate limit**: 60 ครั้ง/นาที/key (in-memory ต่ออินสแตนซ์)
- **Response ทุกตัว**: `{ data: [...], count: number }` หรือ `{ error: string }` (401/403/429)

### `GET /api/external/v1/employees`
รายชื่อพนักงาน (ไม่รวมที่ถูกลบ) — scope: `employees`
- **Query**: `?active=true` กรองเฉพาะคนที่ `isActive=true` (ไม่ใส่ = ส่งทุกคนที่ไม่ถูกลบ)
- **ฟิลด์ที่คืน**: `id, employeeCode, fullName, email, phone, jobTitle, isActive, department{id,code,name}`
  — ไม่มีเลขบัตรประชาชน/m365 credential/รูปภาพ

### `GET /api/external/v1/departments`
รายชื่อแผนก (ไม่รวมที่ถูกลบ) — scope: `departments`
- **ฟิลด์ที่คืน**: `id, code, name, site{id,code,name}`

### `GET /api/external/v1/sites`
รายชื่อสาขาจริง — scope: `sites`
- กรองเฉพาะ `Site.kind === "branch"` (7 สาขาจริงตาม CLAUDE.md § Sites) — **ไม่รวม** รายการ kind
  `"building"` (111/115/123/PERFECT ที่ใช้แค่ผังชั้น/IPAM/แร็คภายในสาขา HOSPITAL)
- **ฟิลด์ที่คืน**: `id, code, name, address, contactName, contactPhone`

---

## 7) PDF Export (ต้องล็อกอิน)

ทุกตัวเป็น `GET` คืน `application/pdf` ให้เปิด inline ในเบราว์เซอร์

### `GET /api/access-request/[id]/overlay-pdf`
พิมพ์ใบขอ/แก้ไข/ยกเลิกสิทธิ์ 1 ใบ วางค่าทับแม่แบบจริง — `requireAuth()`

### `GET /api/access-request/print-all`
รวมทุกใบขอสิทธิ์ของพนักงาน 1 คนเป็นไฟล์เดียว (audit ย้อนหลัง) — `requireAuth()`
- **Query**: `employeeId` หรือ `firstName`+`lastName`
- Header เสริม: `X-Total-Count`, `X-Skipped-Count`

### `GET /api/access-request/print-by-kind`
รวมทุกใบของ kind เดียวกัน (grant/modify/revoke) **ของทุกพนักงานทั้งองค์กร** — `requireAuth()` + ต้องมี capability `access:audit`
- **Query**: `kind` (บังคับ), `year` (optional)

### `GET /api/kpi/[metricKey]/overlay-pdf`
พิมพ์ใบ KPI (FM-MR-16-1) วางค่าทับแม่แบบจริง — `requireAuth()`
- **Query**: `year` (บังคับ)
- **Side effect**: บันทึกสำเนาที่พิมพ์ผ่าน `archiveKpiPrintPdf` (ล้มเหลวไม่บล็อกการส่งไฟล์)

### `GET /api/pm/[id]/overlay-pdf`
พิมพ์ใบบันทึกผล PM วางค่าทับแม่แบบจริง (มิเรอร์ route ของ KPI) — `requireAuth()`
- **Side effect**: บันทึกสำเนาผ่าน `archivePmPrintPdf`

---

## หมายเหตุ: Server Actions (ไม่ใช่ REST API)

Business logic ส่วนใหญ่ของระบบ (assets, repairs, stock, budget, KPI, ฯลฯ) ไม่ได้อยู่ในรูป REST
endpoint แต่เป็น **Next.js Server Actions** — ฟังก์ชัน `"use server"` ที่ frontend import และเรียก
ตรงเหมือนฟังก์ชันปกติ (Next.js แปลงเป็น POST request ภายในให้เอง ไม่มี URL คงที่ให้ curl)

อยู่ที่ `src/lib/actions/*.ts` — แต่ละไฟล์ = 1 โมดูล เช่น:
- `assets.ts`, `repairs.ts`, `repair-requests.ts`, `stock.ts`, `budget-projects.ts`,
  `kpi.ts`, `design-requests.ts`, `improvement-ideas.ts`, `procurement-requests.ts`,
  `access-requests.ts`, `m365.ts`, `trash.ts`, `notify.ts` ฯลฯ

ทุก export ในไฟล์เหล่านี้ต้องมี `requireAuth()`/`requireCap()`/`requireAdmin()` guard ที่ตัวมันเอง
(ไม่มีชั้นกลางคอยเช็คให้) — ถ้าลืมใส่ guard จะกลายเป็น RPC endpoint ที่เบราว์เซอร์เรียกตรงได้โดยไม่ต้อง
ล็อกอิน (เคยเป็นบั๊กจริงมาแล้วหลายจุด เช่น `repair-parts-cost.ts`, `syncComponentSpec`,
`isKpiAiEnabled` — ดู `CLAUDE.md` handoff เรื่อง "เคลียร์ baseline 5 fail")

ถ้าต้องการเอกสารของ server action ด้วย ต้องทำแยกเป็นงานใหม่ (สแกนทุกไฟล์ใน `src/lib/actions/`
แล้วสรุป signature + permission ต่อฟังก์ชัน — ปริมาณมากกว่านี้หลายเท่า)
