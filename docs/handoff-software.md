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
| `/software/compliance` รายงาน Compliance แบบ "ใบตรวจ" (คอมมิต `062ad0d5`) | A `docs/mockups/software-compliance-nx-minimal.html` | `components/software/software-compliance-nx-view.tsx` + `nx-software-compliance.css` (ตัวย่อ `nxswc-`) |

- CSS ไฟล์เดียว `components/software/nx-software.css` ตัวย่อ `nxsw-` · ชิ้นส่วนและกติกาเขียนไว้ใน `DESIGN.md` §15 (ค้นคำว่า `nxsw-`)
- ตรรกะทั้งหมดอยู่ที่ `lib/software/license-view.pure.ts` มีเทสต์ 17 ข้อ: `licenseVerdict()` `summarizeLicenses()` `matchesLicenseFilter()` `groupLicensePlans()` `termWindow()`/`termBar()`/`termElapsedPct()` `buildSeatLedger()` `joinSeatBases()` · เกณฑ์ใกล้หมดอายุ `LICENSE_EXPIRING_DAYS = 90`
- ค่าลิขสิทธิ์ต่อปีใช้ `annualCost()` (`lib/software/annual-cost.ts`) รายเดือน ×12 ซื้อขาดไม่นับ — ไม่ใช่ผลรวม `purchasePrice`
- `loadSeatConsumers()` คืน `dept` `place` `manualId` เพิ่ม (ช่องเสริม จำนวนที่นับไม่เปลี่ยน) ผู้เรียกเดิมของ Compliance/ทะเบียน ISO/data-quality ใช้ `.length` อย่างเดียว ไม่กระทบ
- หน้าต่างเดิม `SoftwareFormDialog` และ `LicenseKeysDialog` รับ `open`/`onOpenChange` ได้ (ไม่ส่ง = วาดปุ่มของตัวเองเหมือนเดิม) · ลบ/ยกเลิกใช้ hook `useDeleteSoftware(onDone?)` `useCancelSoftware()` ใน `software-row-actions.tsx`

- รายงาน Compliance: ตรรกะอยู่ที่ `lib/software/compliance.pure.ts` มีเทสต์ 8 ข้อ — ข้อตรวจ 3 ข้อ `checkLicense()` (ที่นั่ง · อายุสิทธิ์ · หลักฐาน) ผลรวมของใบ `licenseResult()` สิ่งที่ตรวจพบ `buildFindings()` ใช้ `isExpired`/`isExpiring` ของ `license-view.pure.ts` ไม่คิดซ้ำ · "ไม่ผ่าน" มีได้จากใช้เกินสิทธิ์กับหมดอายุเท่านั้น หลักฐานที่ขาด (ไม่มีสัญญาและคีย์ หรือยังไม่ผูกทะเบียน ISO) และไม่ระบุจำนวนสิทธิ์เป็น "ข้อสังเกต" · รายงานไม่นับใบในถังขยะและใบที่ยกเลิกแล้ว แผนย่อยรวมกับใบแม่ วันที่ออกรายงานคิดฝั่ง server · PDF/CSV สร้างจากข้อมูลชุดเดียวกับหน้าจอ (`NxPdfActions`) · ตัด "มูลค่ารวม License" ออก

- ทะเบียน ISO หน้ารายการ `/software/register` เข้าธีมแล้ว (แบบ A "สมุดทะเบียน" `docs/mockups/software-register-nx-minimal.html` · `components/software/software-register-nx-view.tsx` + `nx-software-register.css` ตัวย่อ `nxsg-` · ตรรกะ `lib/software/register-view.pure.ts` มีเทสต์ 7 ข้อ): สถานะและวันคงเหลือคิดฝั่ง server ด้วย `deriveRegisterStatus()` แล้วส่งมาในแถว · ชนิด `RegisterRow` ย้ายไป `register/register-types.ts` (ลบ `register-table.tsx`) · `RegisterFormDialog` รับ `open`/`onOpenChange` ได้ · พิมพ์ใช้ `printSoftwareRegister(rows)` · ไม่ใช้ `DataTable` แล้ว (ไม่มีซ่อนคอลัมน์/ตัวกรองรายคอลัมน์/สถานะใน URL)

## ผู้ใช้ตัดสินแล้ว ไม่ต้องถามซ้ำ

- ทะเบียน ISO: ต้องมีส่งออก Excel (ส่งออกตามที่กรองอยู่ ครบทุกช่องของรายการ) · เอาช่องนับ "ยังไม่แนบหลักฐาน" (รายการที่ยังใช้งานและไม่มีไฟล์เอกสารอนุมัติ)

- หน้าตาต้อง "เหมาะกับระบบ license": เล่าเป็นสิทธิ์ที่ซื้อเทียบกับที่ใช้จริง อายุสิทธิ์ และสิ่งที่ยืนยันสิทธิ์ ไม่ใช่แดชบอร์ดค่าใช้จ่าย (แบบ A ที่เป็นแดชบอร์ดถูกปฏิเสธ)
- แผนกต้องมีทุกใบ ใบที่นับจากเครื่องใช้แผนกของเครื่อง
- ข้อมูลสัญญา/ผู้ขายต้องอยู่ด้านบน เห็นง่าย (คอลัมน์ขวา จอแคบย้ายขึ้นก่อนเนื้อหาหลักด้วย `.nxsw-first`)
- **แยกสีตามแผนได้** และให้ Claude เลือกสีเอง: ฟ้า → ม่วง → ชมพูเข้ม ตามลำดับแผนในใบ เฉพาะใบที่มีมากกว่า 1 แผน (`.nxsw-hue`) ห้ามใช้เขียว/เหลือง/แดง (สีสถานะ) ต้องมีชื่อกำกับ
- แผนย่อยรวมเป็นใบเดียวกับใบแม่เสมอ URL ของแผนย่อย redirect ไปใบแม่

## งานถัดไป

1. หน้าของหมวดลิขสิทธิ์ซอฟต์แวร์เข้าธีม nx ครบทุกหน้าแล้ว — หน้ารายละเอียดของรายการ `/software/register/[registrationNo]` ทำแบบ A "ใบจดทะเบียน" (`docs/mockups/software-register-detail-nx-minimal.html` · `components/software/software-register-detail-nx-view.tsx` · CSS ต่อท้าย `nx-software-register.css` · ใช้โครง `.nxsw-cert`/`.nxsw-dt` ร่วมกับ `/software/[id]`): หลักฐานอนุมัติอยู่บนสุดของคอลัมน์หลัก ลบไฟล์ต้องยืนยันก่อน (เดิมลบทันที) · พิมพ์ใช้ `printSoftwareRegisterEntry(row)` · ลบ `register-detail-header.tsx` `register-status-badge.tsx` `register-qr.tsx` `register-attachments-panel.tsx` แล้ว · ยกเลิก/เปิดใช้งานอีกครั้งยังอยู่ในหน้าต่างแก้ไข (ถามผู้ใช้แล้ว ไม่ได้ตอบ)
2. หน้าต่างฟอร์ม 3 ตัวเข้าธีมแล้ว (แบบ A `docs/mockups/software-dialogs-nx-minimal.html` · CSS `components/software/nx-software-dialogs.css` ตัวย่อ `nxsf-` ใช้คู่กับ `nxpw-`): ฟอร์มทะเบียนเพิ่มช่อง "ทราบเฉพาะปี" และประเภท/หมวดแก้ไม่ได้ตอนแก้ไข (เหมือนเดิม) · ฟอร์มลิขสิทธิ์เลือก "ซื้อขาด" แล้วปิดช่องวันหมดอายุและบันทึกเป็น null · คำในฟอร์มเป็นไทย (ที่นั่ง ผู้ผลิต รอบการจ่าย) ผู้ใช้อนุมัติแล้ว · ช่อง Combobox เตี้ยกว่า Input ~5px (ของ component กลาง ยังไม่ได้แก้)
3. แถบแท็บ `SoftwareSubnav` ยังเป็นภาษาอังกฤษ ("Software Licenses (SAM)", "Compliance Report") ขณะที่หัวหน้าใช้ "ลิขสิทธิ์ซอฟต์แวร์" — ถามผู้ใช้ไปแล้วตอนส่ง mockup ของ Compliance ผู้ใช้ตอบแค่ "โอเค" จึงคงไว้ตามเดิม
4. ข้อมูลของผู้ใช้ในทะเบียน ISO: 14 รายการวันหมดอายุเลยมา 161–626 วัน (น่าจะต่ออายุแล้วแต่ยังไม่ได้แก้วันที่) และ 6 รายการยังไม่แนบหลักฐาน — ไม่ได้แตะ
5. ข้อมูลจริงทั้ง 2 ใบยังไม่ได้ผูกกับรายการในทะเบียน ISO (`SoftwareRegisterEntry.softwareLicenseId`) รายงาน Compliance จึงขึ้นข้อสังเกต 2 ข้อ — เป็นงานข้อมูลของผู้ใช้ ไม่ใช่บั๊ก

## ทดสอบบน production แล้ว (2569-10-07, ข้อมูลทดสอบลบครบ จำนวนแถวเท่าก่อนทดสอบ)

- Compliance: CSV · ดาวน์โหลด PDF · พิมพ์ — ทะเบียน ISO: Excel (ทั้งหมด/ตอนกรอง) · พิมพ์ทะเบียน · ขึ้นทะเบียน · แก้ไข · ยกเลิก (ไม่กรอกเหตุผลขึ้นเตือน) · เปิดใช้งานอีกครั้ง · แนบ/ลบไฟล์หลักฐาน (มีหน้าต่างยืนยัน) · คัดลอกเลขทะเบียน · พิมพ์ใบจดทะเบียน · โหมดสว่าง
- หน้าต่างใหม่: เพิ่มลิขสิทธิ์ (กดบันทึกทั้งที่ไม่ครบ · สลับรอบการจ่าย · บันทึก) · แก้ไขลิขสิทธิ์ · คีย์ลิขสิทธิ์ (เพิ่ม 2 คีย์ · แสดง/ซ่อน · ผูกเครื่อง · ถอด · ลบพร้อมยืนยัน)
- วิธี: ไฟล์ส่งออกดักเป็น blob ในหน้าแล้วตรวจเนื้อหา (ไม่ได้ดาวน์โหลดลงเครื่อง ไม่ได้เปิดกล่องพิมพ์) จึง**ไม่ได้ดูหน้าตา PDF ด้วยตา** · หน้าต่างใหม่ทดสอบด้วยการสั่งกดผ่านสคริปต์ในหน้า
- กับดักตอนทดสอบผ่าน Chrome: แท็บที่ไม่ได้อยู่หน้าจอ อนิเมชันปิดหน้าต่างไม่เดิน overlay ค้างบังปุ่มจนกว่าจะถ่ายภาพหน้าจอ · มี session อื่นใช้กลุ่มแท็บเดียวกัน แท็บถูกพาไปหน้าอื่นกลางคันได้ ให้เปิดแท็บของตัวเองและเช็ก `location.pathname` ในสคริปต์ทุกครั้งก่อนกด ห้ามกดด้วยพิกัดต่อเนื่องโดยไม่ดูภาพ
- แก้ระหว่างทาง: แถว audit ของ เพิ่ม/แก้ไข/ยกเลิก/ลบลิขสิทธิ์ และที่นั่งที่บันทึกมือ ไม่บันทึกผู้ทำ (`byEmail` ว่าง) — ใส่ `byEmail` + `entityId` แล้ว **ยังไม่ได้ยืนยันบน production**

## ยังไม่ได้ทดสอบ

- รายงาน Compliance: ไฟล์ PDF และ CSV ที่ออกจริง · หน้าตาตอนมีข้อที่ไม่ผ่าน (เห็นเฉพาะใน mockup ยังไม่ได้สร้างใบทดสอบบน production) · โหมดสว่าง · มือถือจริง · ปุ่มสลับ "สี / ประหยัดหมึก" ของ `NxPdfActions` สูง 38px (เท่ากับหน้ารายงานอื่น)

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
