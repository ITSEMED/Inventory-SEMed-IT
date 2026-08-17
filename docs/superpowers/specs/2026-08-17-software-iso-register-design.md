# ทะเบียนซอฟต์แวร์ ISO 9001 (Software ISO Register) — Design Spec

วันที่: 2026-08-17
ที่มา: `FM-IT-14-0 แบบฟอร์มทะเบียนซอฟท์แวร์ (1).xlsx` — เอกสารควบคุมตาม ISO 9001:2015 ของ SEMed ที่บันทึกซอฟต์แวร์ทั้งหมดในองค์กร (ทั้งที่ซื้อ, ฟรี, พัฒนาเอง) พร้อมเลขทะเบียนอนุมัติและแผนกที่ใช้งาน

## 1. เป้าหมาย

นำทะเบียนซอฟต์แวร์ที่ใช้สำหรับตรวจ ISO 9001 (ปัจจุบันเป็นไฟล์ Excel) เข้าสู่ระบบ Inventory SEMed IT เป็นโมดูลใหม่ที่:
- เก็บซอฟต์แวร์ **ทุกตัว** ที่องค์กรใช้งาน (ไม่ใช่แค่ที่มี license/seat ซื้อจริง)
- คงเลขทะเบียนอนุมัติแบบเดิม (`INT/EXT-APP/UTL/SYS-ปีพ.ศ.-ลำดับ`) และออกเลขใหม่อัตโนมัติเมื่อเพิ่มรายการ
- แสดง matrix แผนกที่ใช้งานซอฟต์แวร์แต่ละตัว
- พิมพ์เป็นแบบฟอร์มให้เซ็นอนุมัติได้ใกล้เคียงต้นฉบับ
- **ไม่ปนกับ** โมดูล `SoftwareLicense` เดิม (ซึ่งเน้นเรื่อง seat/license key/ต้นทุนต่อ seat ของซอฟต์แวร์ที่ซื้อแบบระบุจำนวนจริง เช่น Microsoft 365, Xcitium) — แต่เชื่อมกันได้แบบ optional

## 2. ขอบเขต

รวมอยู่ในสโคปนี้: data model, import ข้อมูลเดิมจาก Excel, CRUD UI, หน้าพิมพ์ทะเบียน, permission, การออกเลขทะเบียนอัตโนมัติ (กันเลขซ้ำ), audit log, แจ้งเตือนวันหมดอายุ

ไม่รวมในสโคปนี้: workflow อนุมัติแบบดิจิทัล (ใช้แค่เซ็นด้วยมือหลังพิมพ์ตามต้นฉบับ), การแก้ไข/เพิ่มแผนกใหม่ในตาราง Department (ใช้แผนกที่มีอยู่แล้วในระบบปัจจุบัน)

## 3. Data Model

```prisma
enum SoftwareRegisterType {
  internal  // โปรแกรมภายใน — พัฒนาเอง
  external  // โปรแกรมภายนอก — จากผู้ผลิต/ผู้ขาย
}

enum SoftwareRegisterCategory {
  APP  // Application
  UTL  // Utility
  SYS  // System (OS, database engine, ฯลฯ)
}

enum SoftwareRegisterStatus {
  active
  cancelled
}

model SoftwareRegisterEntry {
  id                Int                       @id @default(autoincrement())
  registrationNo    String                    @unique @map("registration_no") @db.VarChar(30)
    // รูปแบบ: {type}-{category}-{ปีพ.ศ.}-{ลำดับ 4 หลัก} เช่น EXT-APP-2569-0001
  type              SoftwareRegisterType
  category          SoftwareRegisterCategory
  name              String                    @db.VarChar(300)
  description       String?                                        // รายละเอียดการใช้งาน
  licenseType       String?                   @map("license_type") @db.VarChar(100)  // free text ตามต้นฉบับ เช่น "No license"/"Free"/"License Year"/"ตลอดชีพ"
  installedDate     DateTime?                 @map("installed_date") @db.Date
  installedDateApprox Boolean                 @default(false) @map("installed_date_approx")
    // true = ต้นฉบับรู้แค่ปี พ.ศ. (import แล้วตั้งเป็นวันที่ 1 ม.ค. ของปีนั้น) — กันสับสนว่าเป็นวันจริง
  expiryDate        DateTime?                 @map("expiry_date") @db.Date
  isPerpetual       Boolean                   @default(false) @map("is_perpetual")   // "life time" / "ไม่มีหมดอายุ"
  priceNote         String?                   @map("price_note") @db.VarChar(100)     // เก็บ raw text ("90k-100k", "-") ไม่บังคับ parse เป็นตัวเลข
  onPc              Boolean                   @default(false) @map("on_pc")
  onCloud           Boolean                   @default(false) @map("on_cloud")
  onServer          Boolean                   @default(false) @map("on_server")
  status            SoftwareRegisterStatus    @default(active)
  cancelledAt       DateTime?                 @map("cancelled_at") @db.Date
  cancelledReason   String?                   @map("cancelled_reason")
  softwareLicenseId Int?                      @unique @map("software_license_id")
    // ลิงก์ optional ไป SoftwareLicense เดิม — ใช้กับซอฟต์แวร์ที่มี seat/license key จริง (MS365, Xcitium ฯลฯ)
  notes             String?
  createdAt         DateTime                  @default(now()) @map("created_at")
  updatedAt         DateTime                  @updatedAt @map("updated_at")

  softwareLicense SoftwareLicense?             @relation(fields: [softwareLicenseId], references: [id])
  departments     SoftwareRegisterDepartment[]

  @@index([type, category])
  @@index([status])
  @@map("software_register_entries")
}

model SoftwareRegisterDepartment {
  id           Int      @id @default(autoincrement())
  entryId      Int      @map("entry_id")
  departmentId Int      @map("department_id")
  createdAt    DateTime @default(now()) @map("created_at")

  entry      SoftwareRegisterEntry @relation(fields: [entryId], references: [id], onDelete: Cascade)
  department Department            @relation(fields: [departmentId], references: [id])

  @@unique([entryId, departmentId])
  @@map("software_register_departments")
}
```

**หมายเหตุการออกแบบ:**
- ไม่มี hard delete จาก UI ปกติ — "ยกเลิกใช้งาน" คือเปลี่ยน `status` เท่านั้น (สอดคล้องกับหลักการเดิมของระบบที่ `AssetMovement` ใช้ — "ห้ามลบแถวจริง เพราะเป็นหลักฐาน ISO")
- ใช้ join table `SoftwareRegisterDepartment` (M:N) แทน array/checkbox flat ตามธรรมเนียมเดิมของระบบ (เทียบเคียง `LicenseInstallation`)
- ไม่มี sensitive field ในโมเดลนี้ (ไม่มี password/key) จึงไม่ต้องเข้ารหัส

## 4. การออกเลขทะเบียนอัตโนมัติ

รูปแบบจริงจากข้อมูลต้นฉบับ: `{INT|EXT}-{APP|UTL|SYS}-{ปีพ.ศ.}-{ลำดับ 4 หลัก}` โดยลำดับ **รีเซ็ตแยกตามชุด (type, category, ปี)** เช่น `EXT-APP-2565-0001` และ `EXT-UTL-2565-0001` ปีเดียวกันแต่คนละ category ต่างก็เริ่มที่ 0001

**Logic ตอนสร้าง entry ใหม่:**
1. รับ `type` + `category` จากผู้ใช้ (ปีใช้ พ.ศ. ปัจจุบันเสมอ)
2. หาเลขลำดับสูงสุดที่มีอยู่แล้วสำหรับ (type, category, ปีปัจจุบัน) แล้ว +1
3. พยายาม insert ในทรานแซกชันเดียว — ถ้าเจอ unique constraint violation (มีคนอื่นสร้างแซงพร้อมกัน) ให้ retry คำนวณเลขใหม่อัตโนมัติ (ไม่เกิน 5 ครั้ง)

กันปัญหาเลขซ้ำแบบที่เจอในข้อมูลต้นฉบับ (`EXT-SYS-2568-0001` ถูกใช้ 2 ครั้ง) ไม่ให้เกิดซ้ำอีกในระบบใหม่

## 5. เชื่อมกับ SoftwareLicense เดิม

`softwareLicenseId` เป็น FK **optional แบบ 1:1** ไป `SoftwareLicense`:
- ซอฟต์แวร์ที่ซื้อแบบมี seat/license key จริง (Microsoft 365, Xcitium Client Security ฯลฯ) — มี entry ในทั้งสองตาราง เชื่อมกันผ่าน `softwareLicenseId` หน้าฟอร์มทะเบียนจะโชว์สรุป seats/วันหมดอายุ/เครื่องที่ลงจริงจาก `SoftwareLicense` แบบ read-only โดยไม่ต้องกรอกซ้ำ
- ซอฟต์แวร์ฟรี/พัฒนาเอง/ใช้ทั้งแผนก (Line, Winrar, SEMed Register ฯลฯ) — ไม่มี record ใน `SoftwareLicense` เลย ปล่อย `softwareLicenseId` เป็น null

`SoftwareLicense` ยังคงเป็นเจ้าของข้อมูล seat/key/ราคาต่อ seat/เครื่องที่ลงจริงเหมือนเดิม ไม่มีการย้าย/ซ้ำซ้อนข้อมูล

## 6. Permission

ใช้ guard ที่มีอยู่แล้วในระบบ (`src/lib/actions/_session.ts`):
- `requireStaff()` — สร้าง/แก้ไข/เปลี่ยนสถานะเป็นยกเลิก (staff และ admin ทำได้)
- `viewer` — ดูอย่างเดียว ไม่มีสิทธิ์แก้ไข

## 7. Audit Log

ใช้ `AuditLog`/`logAudit()` กลางที่มีอยู่แล้ว (`src/lib/actions/audit.ts`) — `entity: "software_register_entry"` บันทึกทุก create/update/เปลี่ยนสถานะ พร้อม `byEmail` ตามแบบเดียวกับที่ `src/lib/actions/software.ts` (SoftwareLicense) ทำอยู่แล้ว ไม่สร้างตาราง history แยก

## 8. แจ้งเตือนวันหมดอายุ

ผูก `expiryDate` เข้า pipeline แจ้งเตือนเดิมของระบบ (`ESCALATION_DAYS` ใน `src/lib/utils/alert-throttle.ts`, ยิงผ่าน Discord webhook เหมือน warranty/license อื่นๆ) — เขียน record ลง `AlertNotification` ตามรูปแบบเดียวกับ `SoftwareLicense.expiryDate`

## 9. Import ข้อมูลเดิมจาก Excel

**แหล่งข้อมูล:** ใช้ชีท `โปรแกรมภายใน` (11 แถว) + `โปรแกรมภายนอก` (66 แถว) เป็นหลัก = 77 รายการ เพิ่ม `Autodesk` จากชีท `Master` อีก 1 รายการ (ของใหม่จริง ไม่ซ้ำกับที่มีอยู่) รวม **78 รายการ**

**ไม่ import:**
- ชีท `Master` ทั้งหมด ยกเว้น Autodesk — เป็นสำเนาเก่าที่ไม่อัปเดต ซ้ำกับชีทภายใน/ภายนอก 46/50 รายการ
- 3 รายการใน Master ที่ดูซ้ำกับรายการที่มีเลขทะเบียนอยู่แล้วในชีทภายนอก (Adobe รวม, SEMed Fortigate, Foxit pdf) — ถือว่าซ้ำ ข้าม

**Field mapping / normalization:**
- `หมายเลขทะเบียน` → parse เป็น `type` + `category` + ปี + ลำดับ ตรงๆ (สำหรับ Autodesk ที่ไม่มีเลขเดิม → กำหนด `type = external`, `category = APP` ตามลักษณะซอฟต์แวร์ แล้วออกเลขใหม่อัตโนมัติตาม logic ข้อ 4 โดยใช้ปี พ.ศ. ปัจจุบันตอนรัน import เพราะไม่ทราบปีที่ติดตั้งจริงจากต้นฉบับ)
- `วันที่ติดตั้ง` (ส่วนใหญ่เป็นปี พ.ศ. ล้วน) → `installedDate` = 1 ม.ค. ของปีนั้น, `installedDateApprox = true`
- `วันหมดอายุ` = `"life time"`/`"ไม่มีหมดอายุ"` → `isPerpetual = true`; เป็นวันที่จริง → `expiryDate`; เป็น `"-"`/ว่าง → ปล่อย null ทั้งคู่
- `ราคาค่าบริการ` → เก็บ raw ใน `priceNote` ตรงๆ (ไม่ parse เป็นตัวเลข)
- คอลัมน์แผนก (ü) 20 คอลัมน์ → insert เข้า `SoftwareRegisterDepartment` ตามตาราง mapping ด้านล่าง — คอลัมน์ไหน map ไม่ได้ ให้ script log คำเตือนแล้วข้าม ไม่เดา
- `สถานะ` → `"ใช้งานอยู่"` = active, `"ยกเลิกใช้งาน"` = cancelled (ไม่ทราบวันที่/เหตุผลยกเลิกจากต้นฉบับ ปล่อย `cancelledAt`/`cancelledReason` เป็น null สำหรับข้อมูล import)
- `On PC` / `On Cloud` / `On Server` → boolean ตรงๆ

**ตาราง mapping แผนก (โค้ด Excel → Department จริงในระบบ):**

| Excel | Department จริง |
|---|---|
| IT | เทคโนโลยีสารสนเทศ |
| Nurse | พยาบาล |
| FIN | บัญชี |
| PL | แผนงาน |
| HP | ส่งเสริมสุขภาพ |
| SALE | การตลาด |
| QA | ตรวจสอบและประกันคุณภาพ |
| Xray | เอ็กซเรย์ |
| Process | ประมวลผลและวิเคราะห์ข้อมูล |
| MU | หน่วยแพทย์ |
| MD | บริหาร |
| Register | ทะเบียน |
| Safety | อาชีวอนามัย |
| LAB | วิทยาศาสตร์การแพทย์ |
| AS, Hospitel | **ตัดออก** — ไม่ผูกกับแผนกใดในระบบ ข้ามคอลัมน์นี้ตอน import |

> หมายเหตุ: รายชื่อแผนกที่ map ด้านบนอิงจากหน้า `/settings?tab=dept` ของระบบจริง ซึ่งมีมากกว่า 21 แผนกที่บันทึกไว้ใน `CLAUDE.md`/`prisma/seed.ts` (เอกสารทั้งสองไฟล์ล้าสมัยแล้ว) — ควรอัปเดต `CLAUDE.md` ให้ตรงกับรายชื่อแผนกจริงในโอกาสถัดไป (นอกสโคปงานนี้)

**Script:** one-off `tsx` script (`prisma/import-software-register.ts` ตามธรรมเนียม one-off scripts เดิมของ repo) รันครั้งเดียวกับ prod DB ตรงๆ ผ่าน Prisma (ไม่ผ่าน HTTP action) — ต้อง set `DATABASE_URL` ตรงตาม `.env.local` ตอนรัน (tsx ไม่โหลด `.env.local` อัตโนมัติ)

## 10. UI

**หน้ารายการ** (`/software-register`): ตาราง เลขทะเบียน / ชื่อโปรแกรม / ประเภท+หมวด / สถานะ / จำนวนแผนกที่ใช้ / วันหมดอายุ — filter ตาม type/category/status/แผนก, ค้นหาชื่อ/เลขทะเบียน

**ฟอร์มเพิ่ม/แก้ไข:**
- เลือก type + category → โชว์เลขทะเบียนที่จะออก (read-only, คำนวณจาก logic ข้อ 4) ก่อนกด save
- ชื่อโปรแกรม, รายละเอียดการใช้งาน, ประเภทสิทธิ์ (free text), วันที่ติดตั้ง (date picker), วันหมดอายุ/ตลอดชีพ (toggle + date), ราคา (free text), On PC/Cloud/Server (checkbox), matrix แผนกที่ใช้งาน (checkbox ตาม Department จริงทั้งหมดในระบบ), ลิงก์ SoftwareLicense (dropdown ค้นหา, optional — โชว์สรุป seat/key เมื่อเลือก)
- ปุ่ม "ยกเลิกใช้งาน" แยกจากปุ่มลบ (ไม่มีปุ่มลบจริงสำหรับ record ที่เคย active) — กดแล้วบังคับกรอกวันที่ + เหตุผล แล้วเปลี่ยน `status = cancelled`

**หน้าพิมพ์** (`/software-register/print`): เรียงตาม type/category หรือกรองตามแผนกได้ ใช้ export system เดิม (`src/lib/export`, react-pdf) จัดเลย์เอาต์ใกล้เคียงฟอร์ม FM-IT-14 เดิม (ตาราง + matrix แผนก + ช่องเซ็นอนุมัติว่างท้ายหน้า)

## 11. Error Handling

- เลขทะเบียนชนกัน (concurrent create) → retry อัตโนมัติตาม logic ข้อ 4 ผู้ใช้ไม่เห็น error ปกติ
- เลือกยกเลิกโดยไม่กรอกวันที่/เหตุผล → block ที่ form validation
- Import script เจอคอลัมน์แผนกที่ map ไม่ได้ → log คำเตือน ข้ามคอลัมน์นั้น ไม่ทำให้ script ล้มทั้งหมด
- Import script เจอเลขทะเบียนซ้ำในไฟล์ต้นฉบับ → ออกเลขใหม่ให้อัตโนมัติ (พบ 1 กรณีแล้ว: `EXT-SYS-2568-0001` ซ้ำ → รายการที่สองได้ `EXT-SYS-2568-0002`)

## 12. Testing

- Unit: logic คำนวณเลขทะเบียนถัดไป (รวม edge case เปลี่ยนปี, category ใหม่ที่ยังไม่มีเลขเลย)
- Integration: สร้าง entry พร้อมกัน 2 request ต้องได้เลขไม่ซ้ำ (ทดสอบ retry-on-conflict)
- Integration: ยกเลิก entry โดยไม่กรอกเหตุผล ต้อง reject
- Import script: รันกับข้อมูลจริง แล้วนับจำนวนแถวที่ import สำเร็จ (คาดหวัง 78) และตรวจว่าไม่มี `registrationNo` ซ้ำ
