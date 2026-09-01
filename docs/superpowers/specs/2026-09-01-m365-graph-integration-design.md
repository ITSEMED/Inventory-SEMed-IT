# เชื่อม Microsoft 365 (Graph API) — Sync สถานะ license + สร้างบัญชีอัตโนมัติจากใบขอสิทธิ์ — Design

## บริบท

ผู้ใช้เป็น Microsoft 365 admin ที่ต้องสร้างบัญชีให้พนักงานใหม่ทุกครั้งด้วยมือใน M365 admin center
(กรอกชื่อ-นามสกุล → ต่อท้ายชื่อเล่นใน Display name → ตั้ง username `xxxxx@semed.co.th` → สุ่มรหัสผ่าน
บังคับเปลี่ยนตอนล็อกอินครั้งแรก → ส่งรหัสผ่านทาง LINE → เลือก Basic/Standard → เพิ่มเข้ากลุ่ม Teams/
SharePoint ตามแผนก) ในระบบ Inventory-SEMed-IT ช่อง "Microsoft 365 License" ที่หน้าทะเบียนพนักงาน
(`src/components/settings/people-directory.tsx`) เป็นแค่ dropdown กรอกมือ (`Employee.m365Plan`:
`null`/`"none"`/`"basic"`/`"standard"`) ไม่เชื่อมกับ M365 จริงเลย ทำให้ตัวเลขที่ใช้นับ seat license
ในหน้า `/software` (`src/lib/software/seat-usage.ts`) พึ่งความขยันของคนกรอกล้วนๆ

ระบบมี **ใบขอสิทธิ์เข้าใช้งานระบบ** (`AccessRequest`, `/access-requests`) ที่พนักงานกรอกออนไลน์เองได้
(`/access-request`) ผ่านสายอนุมัติแล้วให้ IT ทำตาม "เช็คลิสต์งาน IT" (`AccessProvisionTask`) อยู่แล้ว —
ปัจจุบันเช็คลิสต์นี้ให้ IT พิมพ์ username/แพ็กเกจ M365 ที่สร้างจริงเองแล้วติ๊ก (`provisioning-panel.tsx`)

งานนี้เชื่อมทั้งสองจุดเข้ากับ Microsoft Graph API:
1. **อ่านสถานะ license กลับมา** (sync) — แทนที่ dropdown กรอกมือด้วยความจริงจาก M365
2. **สร้างบัญชีอัตโนมัติ** จากใบขอสิทธิ์ที่อนุมัติแล้ว — ตัดขั้นตอนสร้างบัญชี+ตั้งรหัสผ่าน+เลือกแพ็กเกจ
   ที่ทำมือทุกครั้ง เหลือให้ IT ทำแค่เพิ่มเข้ากลุ่ม Teams/SharePoint ตามแผนกเอง (นอกสโคปนี้โดยตั้งใจ)

## ขอบเขต (ยืนยันกับผู้ใช้แล้ว)

- App Registration เดียวใน Azure AD ของบริษัท ใช้ **client-credentials flow** (ไม่มีคนล็อกอิน) ขอสิทธิ์
  Application permission `User.ReadWrite.All` (ครอบคลุมทั้งอ่าน/เขียน) + `Organization.Read.All`
  (อ่านรายการ SKU ที่ tenant ซื้อไว้จริง) ผู้ใช้ยืนยันแล้วว่ามีสิทธิ์ Global/Application Administrator
  ทำขั้นตอนสร้าง App Registration + grant admin consent เองได้
- **Sync (อ่าน)**: จับคู่ `Employee.email` ↔ M365 `mail`/`userPrincipalName` แบบ case-insensitive
  sync **เฉพาะฟิลด์ `m365Plan`** เท่านั้น — ไม่แตะชื่อ/ตำแหน่ง/แผนก (เหตุผล: ชื่อที่โชว์ใน Azure AD อาจ
  เขียนคนละแบบกับที่กรอกในเว็บเรา เว็บเรามีฟอร์มกรอกชื่อ/ตำแหน่ง/แผนกอยู่แล้วและเป็นแหล่งข้อมูลหลักของ
  เรื่องนั้น ทิศทางข้อมูลของงานนี้คือ M365 → เว็บเรา ทางเดียว เฉพาะเรื่อง license)
- ช่องกรอกมือเดิม **ยังเก็บไว้เป็นทางสำรอง** ผ่าน flag `manualOverride` (เหมือน `PmChecklistItem.
  manualOverride` ที่มีอยู่แล้วในระบบ PM Auto-Check) — sync จะไม่แตะคนที่เคยถูกแก้มือ
- **Trigger sync สองทาง**: เปิดหน้า `/settings/m365-sync` ก็ sync ให้เอง (debounce 24 ชม. ผ่าน
  `AppSetting` เก็บเวลาล่าสุด) + cron รายวัน (`vercel.json` เพิ่มตัวที่ 3) ผู้ใช้กด "Sync ตอนนี้" เองได้
  เสมอไม่ว่าจะ debounce ติดอยู่หรือไม่
- **SKU → Basic/Standard mapping** ตั้งค่าได้เองที่หน้า `/settings/m365-sync` (ดึงชื่อ SKU จริงจาก
  tenant มาเลือก ไม่ต้องพิมพ์ GUID) เพราะ SKU ที่บริษัทซื้อไว้อาจเปลี่ยน/เพิ่มได้ในอนาคต
- **บัญชี M365 ที่หาคนตรงกันในระบบเราไม่เจอ** (unmatched) และ **พนักงานพ้นสภาพแต่ยังมี license ค้าง**
  (orphan) → เก็บเป็นรายการให้ IT ดูเองที่หน้า `/settings/m365-sync` — orphan ยังผูกเข้าระบบ Alerts
  เต็มรูปแบบด้วย (หมวดใหม่ `m365OrphanLicense`) เพราะเป็นค่าใช้จ่ายที่ไม่จำเป็นถ้าปล่อยไว้นาน
- **Auto-provisioning จากใบขอสิทธิ์: ทำงานเองทันทีที่อนุมัติครบ ไม่ต้องรอ IT กดปุ่ม** — ผู้ใช้ยืนยันแล้ว
  ว่าอยากได้แบบอัตโนมัติเต็มที่ (ผู้บริหารกดอนุมัติผ่าน LINE ตอนไหนก็ได้ ระบบสร้างบัญชีให้เลย) ต่อเข้ากับ
  `applyStepDecision()` (`src/lib/access-request-decide.ts`) ที่ทุกวันนี้สร้าง `Employee` + เช็คลิสต์งาน IT
  ให้อัตโนมัติอยู่แล้วตอนสถานะเปลี่ยนเป็น approved — เพิ่มขั้นสร้างบัญชี M365 ต่อท้ายจุดเดียวกัน
  ทำงานเมื่อครบทุกข้อ: `kind="grant"` · มีระบบ `option.code === "m365"` ในรายการที่ขอ · ตั้งค่า Azure
  ครบแล้ว · ยังไม่เคยมีบัญชีนี้ใน tenant
- **รหัสผ่าน: แยกออกจากขั้นสร้างบัญชีโดยสิ้นเชิง — สร้างบัญชีด้วยรหัสสุ่มที่ทิ้งทันที ไม่มีใครเห็น**
  แล้ว IT ค่อยกดปุ่ม "ออกรหัสผ่านผ่านใหม่" ในหน้าใบคำขอตอนพร้อมส่งมอบจริง → Graph ตั้งรหัสใหม่ให้
  (`forceChangePasswordNextSignIn: true`) แล้วโชว์ครั้งเดียวบนหน้าจอพร้อมปุ่มคัดลอก
  **เหตุผลที่ต้องแยก**: ระบบตัดสินใจไปแล้วเมื่อ 2569-08-23 ว่าไม่เก็บรหัสผ่านลง DB (ดูคอมเมนต์ใน
  `provisioning-panel.tsx`) ถ้าสร้างบัญชีตอนตี 3 ที่ผู้บริหารกดอนุมัติ รหัสที่สุ่มได้จะไม่มีที่ไป —
  ไม่มีใครเห็น ไม่มีใครเก็บ การแยกขั้น "ออกรหัส" ออกมาจึงได้ทั้งความอัตโนมัติและการไม่เก็บรหัสใน DB
  (รหัสสุ่มตัวแรกที่ใช้ตอนสร้างไม่เคยถูกแสดงที่ไหนเลย = ไม่มีใครใช้ล็อกอินได้ ปลอดภัยโดยตัวมันเอง)
- Username ชนกัน (คนอื่นใช้ไปแล้ว) → ต่อเลขท้ายอัตโนมัติแล้วลองสร้างใหม่
- ถ้าขั้นตอนไหนพังกลางทาง (เช่น สร้างบัญชีสำเร็จแต่ assign license ไม่ผ่านเพราะ seat หมด) ติ๊กเฉพาะงาน
  ที่สำเร็จจริง ที่เหลือค้างให้ IT ทำต่อมือ พร้อม error message บอกจุดที่ค้างชัดเจน — ห้ามดูเหมือนเสร็จ
  ทั้งหมดทั้งที่ยังไม่ครบ

**ไม่ทำ:**
- ไม่เพิ่มเข้ากลุ่ม Teams/SharePoint อัตโนมัติ (Graph endpoint คนละชุด ความเสี่ยงคนละระดับ ทำมือต่อไป)
- ไม่ sync ชื่อ/นามสกุล/ตำแหน่ง/แผนกจาก M365 กลับมา (เฉพาะ `m365Plan` เท่านั้น)
- ไม่ auto-สร้าง `Employee` ใหม่จากบัญชี M365 ที่หาคู่ไม่เจอ — แค่ขึ้นในลิสต์ unmatched ให้ IT จัดการเอง
- ไม่ auto-ปิด/ถอด license ของพนักงานพ้นสภาพ (แค่เตือน — ปิดบัญชีจริงยังต้องเป็นการตัดสินใจของคน)
- ไม่ทำ SSO/login ใหม่ (มี Azure AD SSO ผ่าน Supabase อยู่แล้วที่ `src/app/auth/sso/route.ts` คนละเรื่อง
  กันเลย — งานนี้ไม่แตะ)
- ไม่ส่งรหัสผ่านให้พนักงานเองทาง LINE (พนักงานใหม่ยังไม่มี `Employee.lineUserId` ผูกไว้ตอนนั้น และ
  การส่งรหัสผ่านผ่านแชทอัตโนมัติเสี่ยงกว่าคนคัดลอกส่งเอง) — IT คัดลอกส่งเองเหมือนเดิม
- ไม่ assign license อัตโนมัติตอนอนุมัติ (ฟอร์มสาธารณะไม่มีข้อมูลแพ็กเกจ — ดูดีไซน์ 2 จังหวะด้านล่าง)

## Data Model

`prisma/schema.prisma` → `model Employee` เพิ่ม:

```prisma
model Employee {
  // ...ฟิลด์เดิม (m365Plan มีอยู่แล้ว)...
  /// true = เคยถูกแก้ผ่าน dropdown มือใน people-directory.tsx — sync จาก M365 จะข้ามคนนี้ตลอดไป
  /// (เหมือน PmChecklistItem.manualOverride) auto-provisioning (สร้างบัญชีจากใบขอสิทธิ์) และ sync ปกติ
  /// ไม่นับเป็น "มือ" — ตั้งค่า false ต่อไป เพราะเป็นการเขียนกลับจาก Graph เหมือนกัน
  m365PlanManualOverride Boolean   @default(false) @map("m365_plan_manual_override")
  /// mail/userPrincipalName จริงจาก Graph ที่ match ได้ล่าสุด — ไว้ debug ว่า sync จับคู่ใครกับใคร
  m365Mail               String?   @map("m365_mail")
  /// เวลา sync ล่าสุดที่ "เจอ" คนนี้ใน M365 — แยก "ยังไม่เคย sync" ออกจาก "sync แล้วไม่เจอ"
  m365LastSyncAt          DateTime? @map("m365_last_sync_at")
}
```

SKU → Basic/Standard mapping เก็บใน `AppSetting` (key ใหม่ `m365_sku_mapping`, ไม่สร้างตารางใหม่ —
รูปแบบเดียวกับ `PM_AUTO_CHECK_CONFIG_KEY` ที่มีอยู่แล้ว):
```json
{ "<skuId-guid>": "basic" | "standard" | "ignore" }
```
เวลา sync ล่าสุด (สำหรับ debounce 24 ชม.) เก็บใน `AppSetting` key `m365_last_sync_at` แยกจาก
`Employee.m365LastSyncAt` (คนละความหมาย: อันนี้คือรอบ sync ล่าสุดของทั้งระบบ)

## Microsoft Graph client — `src/lib/microsoft-graph.ts`

Fetch-based ล้วน ไม่ใช้ SDK (ตามแบบ `src/lib/gemini.ts` ที่มีอยู่แล้ว — REST client เปล่าๆ ไม่พึ่ง
`@azure/msal-node`/`@microsoft/microsoft-graph-client`):

- `getGraphToken()` — client-credentials flow ไปที่
  `https://login.microsoftonline.com/{AZURE_TENANT_ID}/oauth2/v2.0/token`
  (`grant_type=client_credentials`, `scope=https://graph.microsoft.com/.default`) cache token ใน
  module-level variable จนใกล้หมดอายุ (กันขอ token ทุกครั้งที่มีคนเปิดหน้า)
- `listGraphUsers()` — วน paging `GET /v1.0/users?$select=id,mail,userPrincipalName,
  accountEnabled,assignedLicenses&$top=999` ตาม `@odata.nextLink`
- `listGraphSkus()` — `GET /v1.0/subscribedSkus` (คืน skuId + skuPartNumber + จำนวนที่ซื้อ/ใช้ไป —
  หน้าตั้งค่าดึงมาทำ dropdown มนุษย์อ่านออกแทนพิมพ์ GUID)
- `createGraphUser(input)` — `POST /v1.0/users` (accountEnabled, displayName, mailNickname,
  userPrincipalName, passwordProfile) คืน `{ id, userPrincipalName }` — โยน error แบบมีรหัสสถานะ
  ให้ caller แยกเคส "username ชนกัน" (409/`Request_BadRequest` พร้อมข้อความเฉพาะ) ออกจาก error อื่น
- `assignGraphLicense(userId, skuId)` — `POST /v1.0/users/{id}/assignLicense`
  (`{ addLicenses: [{ skuId }], removeLicenses: [] }`)
- `resetGraphUserPassword(userId)` — `PATCH /v1.0/users/{id}` ตั้ง `passwordProfile` ใหม่พร้อม
  `forceChangePasswordNextSignIn: true` คืนรหัสที่สุ่มได้กลับไปให้ caller แสดงครั้งเดียว
  (ใช้ทั้งตอน IT กด "ออกรหัสผ่านใหม่" ครั้งแรก และตอนทำรหัสหายแล้วออกใหม่)
- `generateTempPassword()` — สุ่มรหัสที่ผ่านนโยบายรหัสผ่านของ Azure AD (ความยาว + ผสมพิมพ์เล็ก/ใหญ่/
  ตัวเลข/อักขระพิเศษ) ใช้ `crypto.randomInt` ไม่ใช่ `Math.random`

## Sync engine — `src/lib/m365-sync.ts`

`syncM365Licenses()` — เรียกจากทั้งหน้า `/settings/m365-sync` (server component, เช็ค debounce
24 ชม. ก่อน) และ cron รายวันที่**มีอยู่แล้ว** (`src/app/api/cron/notify/route.ts`) — โปรเจกต์นี้ใช้
Vercel แผนฟรี (Hobby) ซึ่งจำกัด cron ไว้แค่ 2 ตัว/โปรเจกต์ และตอนนี้ใช้เต็มโควตาอยู่แล้ว (`backup` +
`notify`) จึง **ไม่สร้าง cron ตัวที่ 3** แต่เพิ่มเรียก `syncM365Licenses()` ต่อท้ายในไฟล์ `notify`
เดิม (แยก `try/catch` ของตัวเอง เหมือนที่ `cleanupAgentComputersRetention()`/`reapAlertAcks()` ทำอยู่
แล้วในไฟล์นี้ — sync พังไม่ทำให้ Discord digest รายวันไม่ส่ง และในทางกลับกัน) ไม่ต้องแก้ `vercel.json`
เลย

1. โหลด mapping จาก `AppSetting` + ดึง `listGraphUsers()`
2. จับคู่ `Employee.email` (ที่ไม่ null) ↔ `mail`/`userPrincipalName` case-insensitive
3. คนที่จับคู่ได้และ `manualOverride=false`: คำนวณ plan จาก `assignedLicenses` (map skuId → basic/
   standard/ignore ผ่าน mapping, ไม่มี license ที่ map ไว้เลย = `null`, มีแต่ไม่ enabled = `null`)
   → `update` พร้อม `m365Mail`/`m365LastSyncAt`
4. คืนผลลัพธ์ 2 ลิสต์ (คำนวณสด ไม่บันทึกตารางแยก):
   - **unmatched**: M365 user ที่ `accountEnabled=true` และมี license ที่ map แล้ว แต่หา `Employee`
     ที่อีเมลตรงไม่เจอ
   - **orphan**: `Employee` ที่ `isActive=false` แต่ `m365Plan` ยัง `basic`/`standard` (query DB เรา
     ล้วน ไม่ต้องเรียก Graph ซ้ำ — ใช้ค่า `m365Plan` ที่ sync ไว้ล่าสุดเป็นความจริง)

## หน้าเว็บ

**`/settings/m365-sync`** (หน้าใหม่ ใต้ settings, guard สิทธิ์ระดับเดียวกับหน้าตั้งค่าอื่น):
- ปุ่ม "Sync ตอนนี้" (ข้าม debounce ได้เสมอ) + เวลา sync ล่าสุด
- ตาราง mapping SKU → Basic/Standard/ไม่นับ (ดึงชื่อจริงจาก `listGraphSkus()`)
- การ์ด "บัญชี M365 ที่หาคนตรงกันไม่เจอ" (unmatched)
- การ์ด "พนักงานพ้นสภาพแต่ยังมี M365 license" (orphan) — ลิงก์เดียวกับที่ Alerts หมวด
  `m365OrphanLicense` ชี้มา

**`/settings?tab=emp`** (`people-directory.tsx`): ช่อง M365 เดิมเปลี่ยนจาก dropdown เปล่าๆ เป็นแสดง
ค่าปัจจุบัน + badge บอกที่มา ("🔄 sync จาก M365" ถ้า `manualOverride=false` และเคย sync มาแล้ว /
"✍️ กรอกเอง" ถ้า `manualOverride=true`) มีปุ่ม "แก้ไขเอง" กดแล้วค่อยเปิด dropdown แก้ (ตั้ง
`manualOverride=true` ทันทีตอนบันทึก)

## Auto-provisioning — แบ่ง 2 จังหวะ

ฟอร์มสาธารณะ **ไม่มีช่องให้เลือก Basic/Standard** (ดูหัวข้อ "บั๊กที่ต้องแก้" ด้านล่าง) ใบที่ยื่นมาทาง
นั้นจึงไม่มีทางรู้แพ็กเกจตั้งแต่แรก — ถ้ารวบสร้างบัญชี+assign license รวดเดียวจะต้องเดาแพ็กเกจ ซึ่งเดา
ผิดแล้วเสียเงินค่า license จริง จึงแยกเป็น 2 จังหวะ:

### จังหวะที่ 1 — อัตโนมัติทันทีที่อนุมัติครบ (ไม่มีคนกด)

ต่อท้าย `applyStepDecision()` (`src/lib/access-request-decide.ts`) **หลัง transaction commit แล้ว
เท่านั้น** — วางข้าง ๆ `autoSendLineForActiveStep()` ที่ทำแบบเดียวกันอยู่แล้ว ⚠️ **ห้ามเรียก Graph
เข้าไปใน `prisma.$transaction`** เพราะจะถือ transaction ค้างไว้ระหว่างรอ HTTP ภายนอก

เงื่อนไขครบทุกข้อถึงทำ: `kind="grant"` · มีระบบ `option.code === "m365"` · ตั้ง env Azure ครบ ·
ยังไม่มีบัญชีนี้ใน tenant (เช็คก่อนเสมอ กันสร้างซ้ำถ้า `applyStepDecision` ถูกรันซ้ำ)

1. `createGraphUser()` ด้วย username ที่ขอไว้ (`accounts.find(a => a.phase === "requested")`)
   — ชนกันแล้วต่อเลขท้ายลองใหม่สูงสุด 5 ครั้ง เกินนั้นหยุดแล้วบันทึก error
   รหัสผ่านตอนสร้าง = สุ่มแล้วทิ้งทันที **ไม่แสดง ไม่เก็บ ไม่ส่งกลับไปไหนทั้งสิ้น**
2. **ไม่ assign license ในจังหวะนี้** — ยังไม่รู้แพ็กเกจ
3. บันทึก `AccessRequestAccount` (phase="issued", username จริงที่ Graph ยืนยัน)
4. ติ๊ก provision task ที่ `writesBackTo === "employee.email"` ให้เอง (ผ่าน `toggleProvisionTask()`
   เดิม เขียนค่าจริงจาก Graph ไม่ใช่ค่าที่ขอไว้เฉย ๆ) — task ของ `employee.m365Plan` **ยังค้างไว้**
   เพราะเป็นงานของจังหวะที่ 2

**ล้มเหลวต้องไม่ทำให้การอนุมัติเป็นโมฆะ** — ห่อ try/catch ของตัวเอง ถ้าพังให้บันทึกข้อความ error ไว้ใน
`AccessProvisionTask.note` ของงานที่เกี่ยวข้อง (ให้ IT เห็นบนหน้าใบว่าพังเพราะอะไร) แล้วปล่อยให้ task
ค้างเป็น manual ตามเดิม ห้าม throw ออกไปทำให้ `applyStepDecision` ล้มทั้งก้อน

### จังหวะที่ 2 — IT กดเองในหน้าใบคำขอ (`provisioning-panel.tsx`)

เมื่อใบมีบัญชี issued แล้ว แผงจะโชว์ 2 ปุ่ม:

- **เลือกแพ็กเกจ (Basic/Standard) → "ผูก license"** — `assignGraphLicense()` (map ผ่าน mapping
  settings แบบย้อนกลับ: basic/standard → skuId) สำเร็จแล้วติ๊ก task `employee.m365Plan` ให้เอง
- **"ออกรหัสผ่านใหม่"** — `resetGraphUserPassword()` ตั้งรหัสสุ่มใหม่พร้อม
  `forceChangePasswordNextSignIn: true` แล้วคืนกลับมาโชว์ **ครั้งเดียว** ใน local state ของ client
  component พร้อมปุ่มคัดลอก + คำเตือน "ปิดหน้าต่างนี้แล้วหาย — คัดลอกส่งพนักงานทาง LINE ตอนนี้เลย"
  กดซ้ำได้เสมอถ้าทำรหัสหาย (ออกรหัสใหม่ทับ ไม่ใช่ดูรหัสเดิม)

## บั๊กที่ต้องแก้ไปพร้อมกัน — ฟอร์มสาธารณะติ๊ก M365 แล้วส่งไม่ผ่าน

`createAccessRequestCore` (`src/lib/access-request-create.ts:109-116`) บังคับว่าระบบที่มี variant
ต้องส่ง variant มาด้วยเสมอ ไม่งั้นคืน error `กรุณาเลือกตัวเลือกย่อยของ "..." ด้วย` — แต่ฟอร์มสาธารณะ
(`src/app/access-request/access-request-form.tsx:132`) ส่งมาแค่ `systemOptionIds` และ
`api/access-request/route.ts` ก็ไม่มีฟิลด์ `systemVariants` ใน `interface Body` เลย

ผลคือ **พนักงานที่ติ๊ก Microsoft 365 ในฟอร์มสาธารณะจะส่งใบไม่ผ่าน** เจอ error ที่หน้าจอไม่มีช่องให้แก้
(ฟอร์มภายในที่ IT กรอกเองไม่เป็น เพราะมี dropdown variant ให้ที่บรรทัด 331-339)

**วิธีแก้ (ยืนยันกับผู้ใช้แล้ว)**: ผ่อนกฎให้ variant เป็น optional เมื่อ `source="public"` — พนักงาน
ไม่รู้อยู่แล้วว่าตัวเองควรได้ Basic หรือ Standard (เป็นเรื่องงบประมาณที่ IT ตัดสิน) เก็บ `variantLabel`
เป็น null ไว้ก่อน แล้ว IT มาเลือกทีหลังในจังหวะที่ 2 · ฟอร์มภายในยังบังคับเลือกเหมือนเดิม (IT รู้อยู่แล้ว
ตอนกรอก) — ส่ง flag ผ่าน `options.source` ที่ `createAccessRequestCore` รับอยู่แล้ว ไม่ต้องเพิ่มพารามิเตอร์

## Alerts integration

`src/lib/alerts/registry.ts` เพิ่มหมวดใหม่:
```ts
{ key: "m365OrphanLicense", title: "พนักงานพ้นสภาพแต่ยังมี M365 license",
  digestLabel: "💸 M365 license ค้างพนักงานพ้นสภาพ", icon: UserX, severity: "warning",
  empty: "ไม่มี license ค้างพนักงานพ้นสภาพ", href: "/settings/m365-sync",
  surfaces: QUIET, kind: "state", entity: "employee", redRule: "never" }
```
เพิ่ม `"employee"` เข้า `AlertEntity` type ข้อมูลคำนวณจาก `src/lib/m365-sync.ts` (ฟังก์ชัน orphan list
เดียวกับที่หน้า `/settings/m365-sync` ใช้ — ไม่คำนวณซ้ำ) ต้องอัปเดตครบ **3 จุด** ตามที่ handoff
2569-08-28 เตือนไว้ว่าเคยพลาดมาก่อน: `registry.ts`, `Alerts` type + query ใน `alerts.ts`,
`AlertsData` type ใน `alerts-board.tsx`, `data` prop ใน `alerts/page.tsx`

## Security / Env vars

App Registration เดียว ขอสิทธิ์ Application permission `User.ReadWrite.All` + `Organization.Read.All`
เพิ่มตัวแปรแวดล้อมใหม่ 3 ตัว (เพิ่มลง `CLAUDE.md` § Environment Variables ด้วย):
```
AZURE_TENANT_ID=
AZURE_CLIENT_ID=
AZURE_CLIENT_SECRET=
```
**ไม่แก้ `vercel.json`** — โปรเจกต์นี้ใช้ Vercel แผนฟรี (Hobby) ซึ่งจำกัด cron ไว้แค่ 2 ตัว/โปรเจกต์
และใช้เต็มโควตาอยู่แล้ว (`backup` + `notify`) M365 sync ไปเกาะกับ cron `notify` ที่มีอยู่แล้วแทน (ดู
หัวข้อ "Sync engine" ด้านบน) — ยังคง Discord/Telegram digest, การกวาด alert-ack, และการล้างข้อมูล
Agent Computers ไว้ครบทุกอย่างเหมือนเดิม ไม่เสียอะไรไป

## Testing

Unit test เฉพาะส่วนคำนวณล้วน (ไม่แตะ Graph จริง — mock ข้อมูลเป็น array ธรรมดาแบบที่
`employee-turnover.test.ts`/`pm-auto-check.test.ts` ทำ):
- SKU → plan mapping resolver (รวมเคส SKU ที่ไม่อยู่ใน mapping, mapping = "ignore")
- ตัวจับคู่ email ↔ M365 user (case-insensitive, employee ไม่มี email, ไม่มี M365 user ตรงกัน)
- ตัวสร้าง unmatched/orphan list
- username collision-suffix logic (ชนกันครั้งเดียว, ชนกันหลายครั้งติด, เกิน 5 ครั้งคืน error)
- `generateTempPassword()` ผ่านนโยบายรหัสผ่าน Azure AD ทุกครั้งที่สุ่ม (วนทดสอบหลายรอบ)
- กติกา variant optional: `source="public"` ไม่ส่ง variant → ผ่าน (variantLabel = null) ·
  `source="internal"` ไม่ส่ง variant → ยังต้องคืน error เหมือนเดิม (regression test ของบั๊กข้างบน)

## Verification

1. `npx prisma migrate deploy` + `npm run db:generate`
2. `npx tsc --noEmit` + `npm test` สะอาด
3. ทดสอบ sync จริงกับ M365 tenant ทดสอบ (หรือ tenant จริงถ้าไม่มี sandbox) — ยืนยันว่าจับคู่อีเมลถูก,
   mapping SKU ทำงานถูก, unmatched/orphan list ตรงกับที่คาด
4. **ยื่นใบจากฟอร์มสาธารณะจริงโดยติ๊ก Microsoft 365** — ต้องส่งผ่าน (ยืนยันว่าบั๊ก variant แก้แล้ว)
5. เดินใบนั้นผ่านสายอนุมัติจนครบ แล้วเช็คว่า **บัญชี M365 ถูกสร้างเองโดยไม่มีใครกดอะไร** พร้อม
   `AccessRequestAccount` phase=issued และ task `employee.email` ติ๊กให้แล้ว ส่วน task
   `employee.m365Plan` ยังค้างอยู่ (ถูกต้องตามดีไซน์ 2 จังหวะ)
6. ในหน้าใบคำขอ: เลือก Basic/Standard → "ผูก license" → เช็คว่า license ขึ้นจริงใน M365 admin center
   และ task `employee.m365Plan` ติ๊กให้เอง
7. กด "ออกรหัสผ่านใหม่" → รหัสโชว์ครั้งเดียว, ปิดหน้าต่างแล้วหาย, กดซ้ำได้รหัสใหม่ (ไม่ใช่รหัสเดิม),
   ยืนยันว่าล็อกอิน M365 ด้วยรหัสนั้นได้จริงและถูกบังคับเปลี่ยนรหัสตอนเข้าครั้งแรก
8. ยืนยันว่า **ไม่มีรหัสผ่านหลงเหลือใน DB เลย** (query `AccessRequestAccount.passwordEnc` ต้องเป็น null)
9. ทดสอบ username ชนกัน (สร้างซ้ำโดยตั้งใจ) — ยืนยันว่าต่อเลขท้ายแล้วสร้างสำเร็จ ไม่ค้าง/ไม่ throw ทิ้ง
10. **ทดสอบกรณี Graph ล่ม** (ใส่ `AZURE_CLIENT_SECRET` ผิดชั่วคราว) แล้วอนุมัติใบ — การอนุมัติต้องยัง
    สำเร็จตามปกติ, ใบเปลี่ยนเป็น provisioning, task ค้างเป็น manual พร้อมข้อความ error ใน note
11. เช็คว่า `/alerts`, กระดิ่ง, และ digest Discord โชว์หมวด `m365OrphanLicense` ถูกต้องเมื่อมีข้อมูลจริง
