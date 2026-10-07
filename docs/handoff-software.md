# Handoff — หมวดลิขสิทธิ์ซอฟต์แวร์ (`/software`)

> เขียน 2569-10-07 โดย session ที่ย้าย `/software` และ `/software/[id]` เข้าธีม nx
> สำหรับ session ถัดไปที่จะทำ **Compliance Report** และ **ทะเบียนซอฟต์แวร์ ISO** ต่อ
> กติกาทั่วไปของรีโป (ขั้นตอน mockup → เลือก → ลงโค้ด → ทดสอบบน production, กับดักของ Next/แคช/สิทธิ์) อยู่ใน `CLAUDE.md` ไม่เขียนซ้ำที่นี่

## สถานะ

- push + deploy แล้วทั้งหมด คอมมิตของงานนี้: `c1305b0f` `495ed825` (หน้าทะเบียน) · `bbba9fad` (หน้ารายละเอียด) · `8bf53f0d` (แก้จากข้อมูลทดสอบ)
- `tsc` สะอาดใน `src` · `npm test` ผ่าน 1671 ข้อ ทั้งเวลาไทยและ `TZ=UTC` · ไม่มี migration
- ข้อมูลทดสอบลบครบ: `software_licenses` 3 แถว (ไม่มี soft-deleted) · `license_manual_seats` 18 · `license_keys` 2 · audit log 1836 แถว max id 2375 · `software_register_entries` 82 แถว (ไม่ได้แตะ)
- ลิขสิทธิ์จริงมี 3 แถว = 2 ใบ: Microsoft 365 (id 2 Basic เป็นใบแม่, id 3 Standard เป็นแผนย่อย) และ Sangfor Athena EPP (id 1) ทุกใบอยู่ในสิทธิ์ หมดอายุ เม.ย. 2570

## ทำเสร็จแล้ว ห้ามแก้ซ้ำ

| หน้า | แบบที่ผู้ใช้เลือก | ไฟล์ |
|---|---|---|
| `/software` ทะเบียนใบสิทธิ์ | B `docs/mockups/software-nx-minimal-b.html` | `components/software/software-nx-view.tsx` |
| `/software/[id]` ใบสิทธิ์ + บัญชีที่นั่งรายแผนก | C `docs/mockups/software-detail-nx-minimal-c.html` (ผู้ใช้ขอผสม A กับ B เอง) | `components/software/software-detail-nx-view.tsx` |

- CSS ไฟล์เดียว `components/software/nx-software.css` ตัวย่อ `nxsw-` · ชิ้นส่วนและกติกาเขียนไว้ใน `DESIGN.md` §15 (ค้นคำว่า `nxsw-`)
- ตรรกะทั้งหมดอยู่ที่ `lib/software/license-view.pure.ts` มีเทสต์ 17 ข้อ: `licenseVerdict()` `summarizeLicenses()` `matchesLicenseFilter()` `groupLicensePlans()` `termWindow()`/`termBar()`/`termElapsedPct()` `buildSeatLedger()` `joinSeatBases()` · เกณฑ์ใกล้หมดอายุ `LICENSE_EXPIRING_DAYS = 90`
- ค่าลิขสิทธิ์ต่อปีใช้ `annualCost()` (`lib/software/annual-cost.ts`) รายเดือน ×12 ซื้อขาดไม่นับ — ไม่ใช่ผลรวม `purchasePrice`
- `loadSeatConsumers()` คืน `dept` `place` `manualId` เพิ่ม (ช่องเสริม จำนวนที่นับไม่เปลี่ยน) ผู้เรียกเดิมของ Compliance/ทะเบียน ISO/data-quality ใช้ `.length` อย่างเดียว ไม่กระทบ
- หน้าต่างเดิม `SoftwareFormDialog` และ `LicenseKeysDialog` รับ `open`/`onOpenChange` ได้ (ไม่ส่ง = วาดปุ่มของตัวเองเหมือนเดิม) · ลบ/ยกเลิกใช้ hook `useDeleteSoftware(onDone?)` `useCancelSoftware()` ใน `software-row-actions.tsx`

## ผู้ใช้ตัดสินแล้ว ไม่ต้องถามซ้ำ

- หน้าตาต้อง "เหมาะกับระบบ license": เล่าเป็นสิทธิ์ที่ซื้อเทียบกับที่ใช้จริง อายุสิทธิ์ และสิ่งที่ยืนยันสิทธิ์ ไม่ใช่แดชบอร์ดค่าใช้จ่าย (แบบ A ที่เป็นแดชบอร์ดถูกปฏิเสธ)
- แผนกต้องมีทุกใบ ใบที่นับจากเครื่องใช้แผนกของเครื่อง
- ข้อมูลสัญญา/ผู้ขายต้องอยู่ด้านบน เห็นง่าย (คอลัมน์ขวา จอแคบย้ายขึ้นก่อนเนื้อหาหลักด้วย `.nxsw-first`)
- **แยกสีตามแผนได้** และให้ Claude เลือกสีเอง: ฟ้า → ม่วง → ชมพูเข้ม ตามลำดับแผนในใบ เฉพาะใบที่มีมากกว่า 1 แผน (`.nxsw-hue`) ห้ามใช้เขียว/เหลือง/แดง (สีสถานะ) ต้องมีชื่อกำกับ
- แผนย่อยรวมเป็นใบเดียวกับใบแม่เสมอ URL ของแผนย่อย redirect ไปใบแม่

## งานถัดไป

1. `/software/compliance` — `compliance/page.tsx` (98 บรรทัด) + `compliance-report.tsx` (396 บรรทัด, มีพิมพ์/ดาวน์โหลด PDF ผ่าน `lib/export/report-document`)
2. `/software/register` + `/software/register/[registrationNo]` — ทะเบียน ISO 82 รายการ: `register/page.tsx` `register-table.tsx` `register-form-dialog.tsx` `register-print.tsx` `register-single-print.tsx` `register-qr.tsx` `register-attachments-panel.tsx`
3. หน้าต่าง `software-form-dialog.tsx` `license-keys-dialog.tsx` `register-form-dialog.tsx` ยังไม่ได้ใส่ `NX_DIALOG` (ต้นแบบหน้าต่างฟอร์มยาวของธีม: `components/pm/nx-pm-dialogs.css` ตัวย่อ `nxpw-`)
4. แถบแท็บ `SoftwareSubnav` ยังเป็นภาษาอังกฤษ ("Software Licenses (SAM)", "Compliance Report") ขณะที่หัวหน้าใช้ "ลิขสิทธิ์ซอฟต์แวร์" — ยังไม่ได้ถามผู้ใช้

## สิ่งที่เห็นในโค้ดของ Compliance แต่ยังไม่ได้แก้ (ตรวจกับโค้ดก่อนเชื่อ)

- `compliance/page.tsx` ดึง `softwareLicense.findMany` **โดยไม่กรอง `deletedAt: null`** — ใบในถังขยะจะถูกนับ (ตอนนี้ไม่มีใบที่ถูกลบจึงยังไม่เห็นผล)
- ไม่ตัดใบที่ยกเลิกแล้ว (`cancelledAt`) ออกจากคะแนน และนับแผนย่อยเป็นคนละรายการ (หน้า `/software` รวมเป็นใบเดียว) ตัวเลขสองหน้าจึงไม่ตรงกันได้
- ค่าใช้จ่ายรวมใช้ผลรวม `purchasePrice` ไม่ใช่ `annualCost()`
- `compliance-report.tsx` เรียก `formatDate(new Date())` ตอน render ฝั่ง client (ขัดกติกา "วันนี้คิดฝั่ง server")
- สถานะของหน้านี้ (`compliant` / `over-deployed` / `untracked` + `expired`) ซ้อนกับ `licenseVerdict()` — ควรเรียกชุดเดียวกัน ไม่คิดซ้ำ

## ยังไม่ได้ทดสอบ

- หน้าต่าง "เพิ่มลิขสิทธิ์" และ "เพิ่มแผน" กดบันทึกจริง (ข้อมูลทดสอบรอบนี้สร้างตรงในฐานข้อมูล) · ผูกคีย์กับเครื่อง · ปุ่มแสดงคีย์ที่บันทึกในตัวลิขสิทธิ์ · เครื่องที่ไม่ระบุแผนก · มือถือจริง
- ใบสิทธิ์ในหน้าทะเบียนยังไม่แบ่งหน้า (สูง 250–340px ต่อใบ จอแคบ 650–750px) ถ้ามีหลายสิบใบหน้าจะยาว

## กับดักของหมวดนี้

- **ทดสอบด้วยข้อมูลทดสอบเสมอ** — ข้อมูลจริงมี 2 ใบและไม่มีสถานะผิดปกติ รอบนี้เจอบั๊ก 5 จุดหลังสร้างใบทดสอบ (ชื่อยาว, ป้ายเดือนทับ, ปุ่มสลับแผนล้นจอ, ข้อความยอดรวมตอนเกินสิทธิ์, แถว audit หาย)
- สร้างใบทดสอบที่มีแผนกได้โดยตั้ง `seatSource` เป็น `m365_basic` / `m365_standard` / `edr` (อ่านพนักงานและเครื่องจริง ไม่เขียนอะไร) · ใบที่ไม่มีแหล่งนับจะมีแต่ที่นั่งที่บันทึกมือ
- ลบใบจากหน้าจอเป็น soft delete ต้องลบแถวจริง + `license_keys` + `license_manual_seats` + audit ที่ `entity = 'software'` · แถว audit ของปุ่มคีย์ไม่มีชื่อซอฟต์แวร์ ต้องจับด้วย `entity_id` (id ของลิขสิทธิ์หรือของคีย์) และ id ที่มากกว่าก่อนเริ่มทดสอบ
- `logAudit` กลืน error เงียบ — ทดสอบ mutation ให้นับแถว audit ด้วยทุกครั้ง (`entityRef` ถูกตัดที่ 60 ตัวอักษรแล้วใน `8bf53f0d`)
- ไฟล์ที่ `import "server-only"` (เช่น `seat-usage.ts`) รันด้วย tsx ได้ถ้าใส่ `NODE_OPTIONS="--conditions=react-server"`
- cron แจ้งเตือนรายวันรัน 08:00 น. เวลาไทย — อย่าทิ้งใบทดสอบที่หมดอายุ/ใกล้หมดอายุค้างข้ามเวลานั้น (จะยิง Discord จริง)
- mockup: placeholder `/*__NX_THEME__*/` `/*__NX_REQ__*/` `/*__NX_RP__*/` `/*__NX_SW__*/` แทนด้วยไฟล์ CSS จริง · `nx-software.css` ฝังได้ทั้งไฟล์ (มี CSS ของทั้งสองหน้า)
- มี session อื่นใช้ working tree เดียวกันตลอด (รอบนี้มี 2 session ทำหมวดทะเบียนอุปกรณ์และ `/rooms`) — commit ด้วย `git commit --only -- <ไฟล์>` และอย่าแตะข้อมูลทดสอบที่ขึ้นต้น `0E-` หรือไฟล์ `scripts/_tmp-0e-*`
