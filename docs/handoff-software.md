# Handoff — หมวดลิขสิทธิ์ซอฟต์แวร์ (`/software`, ธีม nx)

> ย่อเมื่อ 2569-10-07 (ฉบับเต็มก่อนย่ออยู่ใน git: `git show e800ac2b:docs/handoff-software.md` และท้าย `docs/handoff-archive.md` ค้นคำว่า "สรุปรวม")
> กติกาทั่วไปของรีโปอยู่ใน `CLAUDE.md` · ชิ้นส่วนและตัวย่ออยู่ใน `DESIGN.md` §15 (ค้น `nxsw-`) · เช็กกับโค้ดก่อนเชื่อ

## สถานะ — ครบทุกหน้า ห้ามทำซ้ำ

push + deploy แล้ว · ไม่มี migration · ข้อมูลทดสอบลบครบ · ข้อมูลจริงมี 3 แถว = 2 ใบ: Microsoft 365 (id 2 Basic เป็นใบแม่, id 3 Standard เป็นแผนย่อย) และ Sangfor Athena EPP (id 1)

| หน้า | แบบที่ผู้ใช้เลือก (`docs/mockups/`) | ไฟล์ (`src/components/software/`) |
|---|---|---|
| `/software` ทะเบียนใบสิทธิ์ | B `software-nx-minimal-b.html` | `software-nx-view.tsx` · `nx-software.css` (`nxsw-`) |
| `/software/[id]` ใบสิทธิ์ + บัญชีที่นั่งรายแผนก | C `software-detail-nx-minimal-c.html` (ผสม A กับ B ตามที่ผู้ใช้ขอ) | `software-detail-nx-view.tsx` |
| `/software/compliance` "ใบตรวจ" | A `software-compliance-nx-minimal.html` | `software-compliance-nx-view.tsx` · `nx-software-compliance.css` (`nxswc-`) |
| `/software/register` "สมุดทะเบียน" | A `software-register-nx-minimal.html` | `software-register-nx-view.tsx` · `nx-software-register.css` (`nxsg-`) |
| `/software/register/[registrationNo]` "ใบจดทะเบียน" | A `software-register-detail-nx-minimal.html` | `software-register-detail-nx-view.tsx` (ใช้โครง `.nxsw-cert`/`.nxsw-dt` ร่วมกับ `/software/[id]`) |
| หน้าต่างฟอร์ม 3 ตัว (ลิขสิทธิ์ · คีย์ · ทะเบียน) | A `software-dialogs-nx-minimal.html` | `nx-software-dialogs.css` (`nxsf-` ใช้คู่กับ `nxpw-`) |

ตรรกะ (ทุกไฟล์มีเทสต์ ห้ามคิดซ้ำในหน้าจอ):
- `lib/software/license-view.pure.ts`: `licenseVerdict()` `summarizeLicenses()` `matchesLicenseFilter()` `groupLicensePlans()` `termWindow()`/`termBar()`/`termElapsedPct()` `buildSeatLedger()` `joinSeatBases()` · เกณฑ์ใกล้หมดอายุ `LICENSE_EXPIRING_DAYS = 90`
- `lib/software/compliance.pure.ts`: `checkLicense()` (ที่นั่ง · อายุสิทธิ์ · หลักฐาน) `licenseResult()` `buildFindings()` — "ไม่ผ่าน" มาจากใช้เกินสิทธิ์กับหมดอายุเท่านั้น หลักฐานที่ขาดและไม่ระบุจำนวนสิทธิ์เป็น "ข้อสังเกต" · ไม่นับใบในถังขยะและใบที่ยกเลิก · PDF/CSV สร้างจากข้อมูลชุดเดียวกับหน้าจอ (`NxPdfActions`)
- `lib/software/register-view.pure.ts`: สถานะและวันคงเหลือคิดฝั่ง server ด้วย `deriveRegisterStatus()` · ชนิด `RegisterRow` อยู่ที่ `register/register-types.ts`
- ค่าลิขสิทธิ์ต่อปี = `annualCost()` (`lib/software/annual-cost.ts`) รายเดือน ×12 ซื้อขาดไม่นับ — ไม่ใช่ผลรวม `purchasePrice`
- `loadSeatConsumers()` คืน `dept` `place` `manualId` เพิ่ม (ช่องเสริม จำนวนที่นับไม่เปลี่ยน)
- `SoftwareFormDialog` `LicenseKeysDialog` `RegisterFormDialog` รับ `open`/`onOpenChange` (ไม่ส่ง = วาดปุ่มของตัวเอง) · ลบ/ยกเลิกใช้ hook `useDeleteSoftware(onDone?)` `useCancelSoftware()` ใน `software-row-actions.tsx`
- พิมพ์: `printSoftwareRegister(rows)` · `printSoftwareRegisterEntry(row)` · ทะเบียน ISO ไม่ใช้ `DataTable` แล้ว
- หน้า `/software/[id]` ไม่มี subnav · เมนู … = ยกเลิกการใช้งาน/ลบทั้งใบ (ลบแล้วไป `/software`) · ใบหลายแผนไม่มีปุ่ม "แก้ไขข้อมูล" ด้านบน (แก้รายแผนจากแถวแผน)
- ฟอร์มลิขสิทธิ์: เลือก "ซื้อขาด" แล้วปิดช่องวันหมดอายุและบันทึกเป็น null · ฟอร์มทะเบียน: มีช่อง "ทราบเฉพาะปี" ประเภท/หมวดแก้ไม่ได้ตอนแก้ไข · ลบไฟล์หลักฐานต้องยืนยันก่อน

## ผู้ใช้ตัดสินแล้ว ไม่ต้องถามซ้ำ

- หน้าตาต้อง "เหมาะกับระบบ license": สิทธิ์ที่ซื้อเทียบที่ใช้จริง อายุสิทธิ์ สิ่งที่ยืนยันสิทธิ์ — ไม่ใช่แดชบอร์ดค่าใช้จ่าย (แบบ A ที่เป็นแดชบอร์ดถูกปฏิเสธ ตัดกราฟผู้ผลิต/ประเภท และ "มูลค่ารวม License" ออก)
- แผนกต้องมีทุกใบ ใบที่นับจากเครื่องใช้แผนกของเครื่อง
- ข้อมูลสัญญา/ผู้ขายอยู่ด้านบน เห็นง่าย (คอลัมน์ขวา จอแคบย้ายขึ้นก่อนด้วย `.nxsw-first`)
- แยกสีตามแผนได้ Claude เลือกสีเอง: ฟ้า → ม่วง → ชมพูเข้ม เฉพาะใบที่มีมากกว่า 1 แผน (`.nxsw-hue`) ห้ามใช้เขียว/เหลือง/แดง ต้องมีชื่อกำกับ
- แผนย่อยรวมเป็นใบเดียวกับใบแม่เสมอ URL ของแผนย่อย redirect ไปใบแม่
- ทะเบียน ISO: ต้องมีส่งออก Excel (ตามที่กรองอยู่ ครบทุกช่อง) · มีช่องนับ "ยังไม่แนบหลักฐาน"
- ชื่อเป็นไทย: "ลิขสิทธิ์ซอฟต์แวร์" · "รายงานตรวจลิขสิทธิ์" · "ทะเบียนซอฟต์แวร์ ISO" · คำในฟอร์ม (ที่นั่ง ผู้ผลิต รอบการจ่าย)

## ค้างอยู่

- ยกเลิก/เปิดใช้งานรายการทะเบียนยังอยู่ในหน้าต่างแก้ไข (ถามผู้ใช้แล้ว ยังไม่ได้ตอบ)
- ช่อง Combobox เตี้ยกว่า Input ~5px (component กลาง) · ใบสิทธิ์ในหน้าทะเบียนยังไม่แบ่งหน้า (250–340px ต่อใบ)
- งานข้อมูลของผู้ใช้ ไม่ใช่บั๊ก: ทะเบียน ISO 14 รายการวันหมดอายุเลยมา 161–626 วัน และ 6 รายการยังไม่แนบหลักฐาน · ลิขสิทธิ์จริง 2 ใบยังไม่ผูกกับทะเบียน ISO (`SoftwareRegisterEntry.softwareLicenseId`) รายงานจึงขึ้นข้อสังเกต 2 ข้อ

## ยังไม่ได้ทดสอบ

- หน้าตาของ PDF ด้วยตา (ไฟล์ส่งออกตรวจจาก blob ในหน้า ไม่ได้เปิดดู ไม่ได้เปิดกล่องพิมพ์)
- รายงานตอนมีข้อที่ไม่ผ่าน (เห็นเฉพาะใน mockup)
- แถว audit ของ เพิ่ม/แก้ไข/ยกเลิก/ลบลิขสิทธิ์ และที่นั่งที่บันทึกมือ ว่าบันทึกผู้ทำ (`byEmail` + `entityId`) แล้วจริงบน production
- หน้าต่าง "เพิ่มแผน" กดบันทึกจริง · ปุ่มแสดงคีย์ที่บันทึกในตัวลิขสิทธิ์ · เครื่องที่ไม่ระบุแผนก
- โหมดสว่างของรายงาน · มือถือจริง
- หมายเหตุ: ฉบับเดิมมี "เพิ่มลิขสิทธิ์ กดบันทึกจริง" และ "ผูกคีย์กับเครื่อง" อยู่ทั้งในรายการทดสอบแล้วและยังไม่ได้ทดสอบ — ตอนย่อถือตามรายการที่เขียนทีหลัง (ทดสอบแล้ว หลังหน้าต่างเข้าธีม) ถ้าสำคัญให้กดซ้ำ

## กับดักของหมวดนี้

- **ทดสอบด้วยข้อมูลทดสอบเสมอ** — ข้อมูลจริงมี 2 ใบและไม่มีสถานะผิดปกติ (เคยเจอบั๊ก 5 จุดหลังสร้างใบทดสอบ)
- สร้างใบทดสอบที่มีแผนกได้โดยตั้ง `seatSource` เป็น `m365_basic` / `m365_standard` / `edr` (อ่านอย่างเดียว) · ใบที่ไม่มีแหล่งนับมีแต่ที่นั่งที่บันทึกมือ
- ลบใบจากหน้าจอเป็น soft delete ต้องลบแถวจริง + `license_keys` + `license_manual_seats` + audit ที่ `entity = 'software'` · แถว audit ของปุ่มคีย์ไม่มีชื่อซอฟต์แวร์ ต้องจับด้วย `entity_id` และ id ที่มากกว่าก่อนเริ่มทดสอบ
- ไฟล์ที่ `import "server-only"` (เช่น `seat-usage.ts`) รันด้วย tsx ได้ถ้าใส่ `NODE_OPTIONS="--conditions=react-server"`
- cron แจ้งเตือนรายวันรัน 08:00 น. เวลาไทย — อย่าทิ้งใบทดสอบที่หมดอายุ/ใกล้หมดอายุค้างข้ามเวลานั้น (ยิง Discord จริง)
- mockup: แทน `/*__NX_THEME__*/` `/*__NX_REQ__*/` `/*__NX_RP__*/` `/*__NX_SW__*/` ด้วยไฟล์ CSS จริง · `nx-software.css` ฝังได้ทั้งไฟล์
- ทดสอบผ่าน Chrome: แท็บที่ไม่อยู่หน้าจอ อนิเมชันปิดหน้าต่างไม่เดิน overlay ค้างบังปุ่มจนกว่าจะถ่ายภาพหน้าจอ
