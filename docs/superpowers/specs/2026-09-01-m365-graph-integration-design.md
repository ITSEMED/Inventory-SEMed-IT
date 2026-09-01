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
- **Auto-provisioning จากใบขอสิทธิ์**: ปุ่มใหม่ในแผง "เช็คลิสต์งาน IT" ของใบคำขอที่อนุมัติแล้วและมีระบบ
  M365 อยู่ในรายการที่ขอ — กดแล้วสร้างบัญชี+ตั้งรหัสผ่านสุ่ม+บังคับเปลี่ยนครั้งแรก+assign license ให้เอง
  ผ่าน Graph, เขียนกลับ `AccessRequestAccount`/ติ๊ก provision task ที่ผูกกับ `employee.email`/
  `employee.m365Plan` ให้อัตโนมัติ (ใช้กลไก writeback เดิมที่มีอยู่แล้ว ไม่สร้างใหม่)
- **รหัสผ่านที่สุ่มได้: โชว์ครั้งเดียวในหน้าจอ ไม่บันทึกลง DB เด็ดขาด** — ตรงกับการตัดสินใจเดิมของระบบ
  เมื่อ 2569-08-23 ที่เลิกเก็บรหัสผ่านใน `AccessRequestAccount.passwordEnc` แล้ว (ดูคอมเมนต์ใน
  `provisioning-panel.tsx`) IT คัดลอกไปส่งทาง LINE เองเหมือนเดิม ระบบตัดแค่ขั้นตอนสร้าง/ตั้งรหัส/เลือก
  แพ็กเกจให้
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

**`/access-requests/[id]` (`provisioning-panel.tsx`)**: ปุ่มใหม่ "สร้างบัญชี M365 อัตโนมัติ" โผล่เมื่อ
`kind=grant`, สถานะ approved/provisioning, และ `systems` มีตัวเลือกที่ `option.code === "m365"`
(โค้ดเดียวกับที่ `WRITEBACK_SYSTEM_CODE` ใช้อยู่แล้ว) กดแล้วเรียก server action ใหม่
`autoProvisionM365Account({ requestId })`:
1. ดึง username ที่ขอไว้ (`accounts.find(a => a.phase === "requested")`) และแพ็กเกจที่เลือก
   (`systems.find(s => s.option.code === "m365")?.variantLabel?.toLowerCase()`)
2. `createGraphUser()` — ชนกันแล้วต่อเลขท้ายลองใหม่ (สูงสุด 5 ครั้งกันวนไม่รู้จบ — เกินนี้คืน error ให้
   IT ตั้ง username เองแทน)
3. `assignGraphLicense()` ตามแพ็กเกจ (map ผ่าน mapping settings แบบย้อนกลับ: basic/standard → skuId)
4. บันทึก `AccessRequestAccount` (phase="issued", username จริง) — **ไม่บันทึกรหัสผ่าน**
5. เรียก `toggleProvisionTask()` เดิมให้เอง สำหรับ task ที่ `writesBackTo` ตรงกับ `employee.email`/
   `employee.m365Plan` (เขียนค่าจริงที่ Graph ยืนยัน ไม่ใช่ค่าที่ขอไว้เฉยๆ)
6. คืนรหัสผ่านที่สุ่มได้กลับไปแสดงในหน้าจอ (client component เก็บใน local state เท่านั้น, ปุ่มคัดลอก,
   คำเตือน "ปิดหน้าต่างนี้แล้วหาย — คัดลอกส่งพนักงานทาง LINE ตอนนี้เลย")

ขั้นตอนไหนพังกลางทาง (เช่น 2 สำเร็จแต่ 3 ไม่ผ่าน) → คืน error พร้อมบอกว่าทำถึงขั้นไหนแล้ว, ยัง tick
เฉพาะ task ที่สำเร็จจริง, ไม่ throw ทิ้งทุกอย่างเงียบๆ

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

## Verification

1. `npx prisma migrate deploy` + `npm run db:generate`
2. `npx tsc --noEmit` + `npm test` สะอาด
3. ทดสอบ sync จริงกับ M365 tenant ทดสอบ (หรือ tenant จริงถ้าไม่มี sandbox) — ยืนยันว่าจับคู่อีเมลถูก,
   mapping SKU ทำงานถูก, unmatched/orphan list ตรงกับที่คาด
4. ทดสอบ auto-provisioning จากใบขอสิทธิ์จริง 1 ใบ — สร้างบัญชีได้จริงใน M365, license ถูก assign,
   provision task ติ๊กให้เอง, รหัสผ่านโชว์ครั้งเดียวแล้วหายหลังปิดหน้าต่าง, DB ไม่มีรหัสผ่านหลงเหลือ
5. ทดสอบ username ชนกัน (สร้างซ้ำโดยตั้งใจ) — ยืนยันว่าต่อเลขท้ายแล้วสร้างสำเร็จ ไม่ค้าง/ไม่ throw ทิ้ง
6. เช็คว่า `/alerts`, กระดิ่ง, และ digest Discord โชว์หมวด `m365OrphanLicense` ถูกต้องเมื่อมีข้อมูลจริง
