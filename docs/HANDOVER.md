# HANDOVER — Inventory SEMed IT

เอกสารส่งมอบสำหรับนักพัฒนา (สมมติว่าคุ้นเคย Next.js App Router / React / TypeScript / Prisma /
Supabase / Tailwind / shadcn อยู่แล้ว) — ไม่สอนพื้นฐานสแตก เน้นเฉพาะสิ่งที่รู้ได้ยากจากการอ่านโค้ดล้วนๆ:
กฎธุรกิจ, บั๊ก/เหตุการณ์ที่เคยเจอมาแล้ว, และเหตุผลเบื้องหลังการตัดสินใจที่ไม่ obvious

## 1. ภาพรวมสั้น ๆ

ระบบจัดการทรัพย์สิน/สต็อก IT ของ SEMed ครอบคลุมตั้งแต่รับ-จ่ายอุปกรณ์ ไปจนถึงยืม-คืน, ใบซ่อม,
จัดซื้อ, PM, IPAM/แร็ค, ผังชั้น 3 มิติ, งบประมาณ/โครงการ, Knowledge Base และ agent เก็บ telemetry
เครื่อง อ่านรายละเอียดฟิลด์/หมวดหมู่/สาขา/แผนกทั้งหมดที่ `CLAUDE.md` (เอกสารนี้จะไม่ก็อปตารางพวกนั้นซ้ำ)
ดีไซน์ผังห้อง 3 มิติดู `docs/adr/`, ดีไซน์สเปกของแต่ละโมดูล (ยืม/ซ่อม/software register/procurement
ฯลฯ) ดู `docs/superpowers/specs/` — ก่อนแก้โมดูลไหนควรเช็คว่ามีสเปกอยู่แล้วหรือไม่

## 2. โครงสร้างโปรเจกต์ที่ควรรู้

- `src/lib/actions/` — server actions ทั้งหมด (`"use server"`) แบ่งไฟล์ตามโมดูล (`assets.ts`,
  `repairs.ts`, `repair-actions.ts`, `defects.ts`, `custom-fields.ts`, `field-defs.ts` ฯลฯ)
  **ก่อนเพิ่มปุ่ม/ฟอร์มใหม่ที่เรียก action ที่มีอยู่แล้ว ให้ grep call site เดิมก่อนเทียบ argument** —
  ดูหัวข้อ 4.1 ว่าทำไม
- `src/lib/export/` — helper รวมสำหรับ export CSV/Excel/PDF ทุกหน้าต้องเรียกจากที่นี่ ห้ามเขียน
  PDF/export logic แยกเอง — ดูหัวข้อ 4.2
- `src/lib/budget-project-progress.ts` — สูตร %Result/%Plan/%Delay จุดเดียวของโมดูลงบประมาณ
  ทุกหน้า (dashboard/list/detail/Gantt/PDF/CSV) เรียกจากที่นี่ ห้ามคำนวณซ้ำเอง
- `src/lib/utils/alert-throttle.ts` — `ESCALATION_DAYS = [90, 60, 30, 14, 7, 3, 1, 0]` แหล่งเดียว
  ของเกณฑ์แจ้งเตือน (warranty/battery/SIM/license/contract) ห้าม hardcode เลขวันซ้ำที่อื่น
- `src/lib/session-config.ts` — `IDLE_TIMEOUT_MS` (ปกติ 15 นาที) ควบคุม idle-timeout ของ session
- `src/components/ui/` — design-system primitives (Field/Label/Select/DatePicker ฯลฯ) มีสัญญาการ
  wiring เฉพาะของโปรเจกต์นี้ — ดูหัวข้อ 4.5 ก่อนเพิ่ม control ใหม่
- `src/lib/ui-conventions.test.ts` — เทสต์กันถอยหลังรวมของ convention ทั้งหมดในเอกสารนี้ (field
  wiring, timezone, duplicate-action guard, overflow-wrapper, login-failure export guard ฯลฯ) —
  เทสต์นี้คือ "แหล่งความจริง" ของกฎที่ยังบังคับใช้จริง ถ้าไม่แน่ใจว่ากฎไหนยังใช้อยู่ ให้เช็คที่นี่ก่อน
- `prisma/` — schema + migrations (`prisma/migrations/`) และสคริปต์ standalone (`tsx prisma/*.ts`)
  เช่น `cleanup-test-data.ts`, `snapshot.ts`, `backfill-signatures.ts` — ดูหัวข้อ 5 และ 4.6 ก่อนรัน
- `audit/run.ts` — สคริปต์สวีป UI ทุกหน้า×4 ขนาดจอ (axe + overflow + console error) ดูหัวข้อ 4.7
- `DESIGN.md` — เอกสาร design system ปัจจุบัน (ธีม "Lumen Console") — ดูหัวข้อ 7.2

## 3. กฎเชิงธุรกิจที่ต้องรู้ก่อนแก้โค้ด

- **`asset_id` ต้อง unique ทั่วทั้งระบบ**
- **กฎ "ตามหาตัวได้" ของอุปกรณ์ status = `active`:** ต้องมี `assigned_to` **หรือ**
  `location`/`department_id` อย่างน้อยหนึ่งอย่าง — **ไม่ใช่ต้องมี `assigned_to` เสมอ** อย่างที่เขียนไว้
  แต่แรก กฎเดิมที่เข้มเกินไปทำให้ 343 จาก 931 เครื่องติดธงผิด (Access Point, กล้องวงจรปิด, ทีวี,
  อุปกรณ์เครือข่าย, Access Control, Software License ไม่มีทางมีเจ้าของเป็นคน) เวลาเขียน query เรื่องนี้
  ต้องระวังว่าที่อยู่ของบางหมวดอยู่ในตารางย่อย ไม่ใช่ `Asset.location` (เช่น ทีวีใช้
  `AssetTvDetail.locationDesc`)
- ต้องเก็บ Movement History ทุก transaction (assign/return/repair/retire)
- แจ้งเตือน `warranty_end`/battery/SIM ตามเกณฑ์ `ESCALATION_DAYS` เดียว (ดูหัวข้อ 2)
- Sensitive fields (`os_product_key`, `ms_product_key`, `anydesk_pass`, `ubuntu_pass`, `om_id`/
  `om_pass`) ต้องเข้ารหัสก่อนจัดเก็บเสมอ
- บันทึก Annual Inspection ทุกปีงบประมาณ
- วันที่ในฐานข้อมูลเก็บเป็น **ค.ศ. (Gregorian) เสมอ** ส่วนที่แสดงผลเป็น **พ.ศ.** ผ่าน `formatDate`
  (+543) — ทุก write path ที่รับวันที่จากผู้ใช้ต้องผ่าน `parseDateInput()` (`src/lib/utils.ts`) ก่อน
  เขียนคอลัมน์ `@db.Date` ห้ามใช้ `new Date(userInput)` ตรงๆ (บั๊กในอดีต: ปีย้อนไปเป็น พ.ศ. ดิบๆ
  เข้า DB เช่น 2571 แทน 2028 — แก้แล้วในไมเกรชัน `20260723000000_fix_be_year_dates` แต่รูปแบบบั๊กนี้
  ยังกลับมาได้ถ้ามี write path ใหม่ที่ลืม parse)

## 4. ข้อควรระวัง / Gotchas ที่เจอมาแล้ว

### 4.1 Server action เดียวกันถูกเรียกจาก UI หลายจุดด้วยฟิลด์ไม่เท่ากัน

รูปแบบบั๊กประจำของ repo นี้: business action ตัวเดียวถูกเรียกจากหน้า UI คนละที่โดยกรอกข้อมูลไม่ครบ
เท่ากัน ทั้งสองทาง toast ข้อความสำเร็จเหมือนกันทุกครั้ง ผู้ใช้จึงแยกไม่ออกว่าที่บันทึกไปมันขาดฟิลด์
สำรวจครบทั้ง repo แล้วครั้งหนึ่ง (12 จุด, แก้ครบแล้ว) มีเทสต์กันถอยหลังใน `src/lib/ui-conventions.test.ts`

**ก่อนเพิ่มปุ่มที่เรียก action ที่มีอยู่แล้ว:** grep call site เดิมก่อนเทียบ argument ให้ครบ หรือดีกว่า
คือ delegate ไปทางเดิมแทนเขียน mutation ซ้ำ (เช่น `returnFromRepair` → `closeRepair`)

**สามจุดที่ต่างกันโดยเจตนา — อย่าไป "แก้" ให้เหมือนกัน:**
- ฟอร์มขอจัดซื้อสาธารณะไม่ส่ง `categoryId`/`oldAssetId` (คอมเมนต์อยู่ใน `item-rows-editor.tsx`)
- คำขอจัดซื้อที่ IT คีย์เองไม่มี `trackToken` (schema เขียนกำกับว่าตั้งใจ)
- `AssetLoan.signaturePath` เป็น write-only ไม่มีที่อ่านในแอปเลย — อย่าเสียเวลาเพิ่มช่องเซ็นฝั่ง IT

**บทเรียนสำคัญ:** รายงานจาก subagent ที่อ่านแบบ grep ผิวเผินคลาดเคลื่อนไปแล้ว 3 จาก 12 จุดจริง —
**ยืนยันด้วยการอ่านโค้ดจริงก่อนแก้เสมอ** อย่าเชื่อผลสำรวจรอบแรกเพียงรอบเดียว

### 4.2 ระบบ Export (CSV/Excel/PDF) และ CSP ของ react-pdf

Helper รวมอยู่ที่ `src/lib/export/` (`csv.ts`, `xlsx.ts`, `report-document.tsx` →
`downloadReportPdf`, `form-document.tsx` → `downloadFormPdf`, `label-pdf.tsx` →
`downloadLabelPdf`) ทุก export surface migrate มาใช้จุดนี้หมดแล้ว PDF stack = `@react-pdf/renderer`
(client-side), ฟอนต์ไทย = Sarabun ที่ `public/fonts/`

**Gotcha สำคัญ: react-pdf ต้องมี CSP allowance 4 อย่างใน `next.config.ts`** ขาดอันไหนไป ปุ่ม PDF
จะหมุนค้างตลอดไปโดยไม่มี error toast เลย (ไม่ throw จึง try/finally ก็ช่วยไม่ได้):
`script-src 'wasm-unsafe-eval'`, `connect-src data:` (WASM โหลดผ่าน data: URI ที่ fetch มา ไม่ใช่
script-src), `worker-src 'self' blob:`, `frame-src 'self' blob:` (สำหรับ print ผ่าน blob: iframe)
วิธี debug: เปิด browser console หา `AGFzbQ` ใน blocked `data:` URI (decode เป็น `\0asm` = WASM magic
number) — อาการ "ช้า/ค้าง" ชวนให้สงสัยเรื่อง DB loop ผิด ให้ถามก่อนว่าเลือกกี่รายการ (ถ้า 1
รายการค้างก็ตัด O(N) ทิ้งได้) และปุ่ม download ค้างด้วยไหม (ถ้าค้างทั้งคู่ไม่ใช่ path เฉพาะ print)

### 4.3 Prisma migration workflow — ห้ามสลับ `migrate dev` กับ `migrate deploy`

ดูหัวข้อ 5 (แยกไว้เพราะสำคัญและยาว)

### 4.4 Vercel รันเป็น UTC, ผู้ใช้อยู่ UTC+7

โปรเจกต์นี้ไม่ได้ตั้ง `TZ` ที่ไหนเลย Vercel serverless รันเป็น UTC ล้วน `toLocaleString` /
`toLocaleDateString` / `toLocaleTimeString` ที่ไม่ระบุ `timeZone` จะใช้โซนของ runtime ที่กำลังรัน —
ผลคือ (1) เนื้อหาฝั่ง server โชว์เวลาผิดไป 7 ชั่วโมง และถ้า instant อยู่ช่วง 17:00–24:00 UTC วันที่
เลื่อนไปทั้งวัน (2) ข้อความ server ≠ client → hydration mismatch (React error #418)

**ใช้ `formatDate`/`formatDateTime`/`formatTime` จาก `@/lib/utils` เสมอ** (ใส่ `timeZone:
TH_TIME_ZONE` ให้แล้ว) ถ้าจำเป็นต้อง format เอง ต้องใส่ `timeZone: TH_TIME_ZONE` ทุกครั้ง — มีเทสต์ใน
`ui-conventions.test.ts` คอยจับ **บั๊กนี้ reproduce บน dev ไม่ได้เลยเพราะเครื่อง dev อยู่โซนไทยอยู่แล้ว**
เจอได้จากการสวีป prod เท่านั้น (audit/run.ts เจอ 11 หน้าตอนพบครั้งแรก) — ถ้าเจอ console error
เฉพาะบน prod ให้สงสัยเรื่องโซนเวลาก่อนเป็นอันดับแรก

### 4.5 Field ↔ label wiring ของ design system (`src/components/ui/`)

`<Field>` มีสัญญาไว้ว่า control ใน `ui/` จะรับ `id`/`aria-describedby` จาก context ให้เองผ่าน
`useFieldControl()` — DatePicker กับ Select เคยไม่เรียกฟังก์ชันนี้ ทำให้ `<Label htmlFor>` ชี้ไป id ที่
ไม่มีอยู่จริง แล้ว aria-label สำรอง (จาก placeholder) กลายเป็นชื่อเดียวที่เหลือ (เพราะ **aria-label
ชนะ `<label>` เสมอ**) — ผลคือปุ่ม "เลือกวันที่" สองปุ่มในฟอร์มเดียวกันแยกไม่ออกทั้งด้วย screen reader
และด้วย Playwright `getByLabel()`

**เมื่อเขียน control ใหม่ใน `ui/`:**
- ถ้ารับ `id` → ต้องเรียก `useFieldControl(idProp)` และส่ง `aria-describedby` ต่อ
- ถ้ามี aria-label สำรอง → เช็ค `useFieldHasLabel()` ก่อน กันไม่ให้ตั้งทับตอนอยู่ใน `<Field>` ที่มี label
  แล้ว (ยืนยันโค้ดปัจจุบันใน `src/components/ui/select.tsx` — ทำแบบนี้ถูกแล้ว ดู `fallbackLabel`/
  `hasFieldLabel` ในไฟล์)
- อย่าเขียน `<div className="grid gap-1.5"><Label>X</Label><Input/></div>` เอง (label แบบนั้นไม่มี
  `htmlFor` = orphan) — ใช้ `<Field label="X">`
- **`Select` ของโปรเจกต์นี้เป็น Radix combobox ไม่ใช่ `<select>` จริง** — เทสต์ Playwright ต้อง
  `.click()` แล้วเลือก `getByRole("option")` ไม่ใช่ `.selectOption()`

### 4.6 Radix Dialog portal + pointer-events

Radix Dialog โหมด modal ตั้ง `pointer-events: none` ที่ `<body>` แล้วเปิดคืนเฉพาะใน `DialogContent`
overlay ใดที่ `createPortal(..., document.body)` (เช่น signature pad เต็มจอ) จะอยู่นอกวงนั้น จึง
**ไม่ได้รับ pointer event เลย** — เจอจริงกับ "เซ็นเต็มจอ" ใน `signature-pad.tsx` เซ็นไม่ได้เมื่ออยู่ใน
dialog (ฟอร์ม on-site, ใบยืมฝั่ง IT) แต่ฟอร์มขอยืมสาธารณะที่ไม่ได้อยู่ใน dialog เซ็นได้ปกติ

**วิธีแก้:**
1. ใส่ `pointer-events-auto` ที่ตัว overlay เสมอ
2. ถ้าต้องกัน `DismissableLayer` ปิด dialog ตอนแตะ overlay ให้ดัก `pointerdown` ที่
   `document.body` แล้ว `stopPropagation()` เมื่อ target อยู่ใน overlay — **ห้ามดักที่ตัว overlay เอง**
   เพราะ React ผูก listener ของ portal ไว้ที่ container ของ portal (= body) หยุดที่ชั้นต่ำกว่านั้น
   handler ของ React จะไม่ทำงานเลย

### 4.7 Bulk in-place edit (perl/sed -i หรือแก้หลายสิบไฟล์รวด) ทำ Tailwind cache พัง

หลังแก้ไฟล์จำนวนมากพร้อมกัน (ทั้งด้วย `perl -i`/`sed -i` หรือแก้ทีละไฟล์ด้วย Edit แต่จำนวนมากใน
ช่วงเวลาสั้นๆ ขณะ dev server รันอยู่) dev server จะพังด้วย `./src/app/globals.css → ENOENT` หรือ
`FATAL: An unexpected Turbopack error occurred` (`parse_css` panic) ทั้งที่ไฟล์นั้นมีอยู่จริงและไม่มี
CSS syntax error เลย ทุกหน้าคืน 500 แม้แต่หน้าที่ไม่ได้แก้

**สาเหตุ:** เป็นแคชของ Tailwind/Turbopack watcher ที่จำสถานะพังลงบนดิสก์ (`.next`) ระหว่างไฟล์เปลี่ยน
เร็วเกินไป รีสตาร์ท dev server เฉยๆ ไม่หาย

**วิธีแก้:** `rm -rf .next` แล้ว `npm run dev` ใหม่ (`.next` อยู่ใน `.gitignore` เป็น build output
ล้วนๆ เช็คด้วย `git check-ignore -v .next` ได้ถ้าไม่มั่นใจ) ถ้าเลี่ยงได้ ให้หยุด dev server ก่อนแก้ยกชุด
หรือแก้ทีละไฟล์แทนยิงสคริปต์ทั้งโปรเจกต์

### 4.8 มาตรฐาน route มือถือ / overflow / responsive — สิ่งที่ไม่ต้องทำซ้ำ

จากการสวีปทำ responsive overhaul ทั้งแอปครั้งใหญ่ (Phase 0-7, merge แล้วเข้า main) มีข้อสรุปที่ควร
รู้ไว้ก่อนไปแตะพวกนี้อีก (กันเสียเวลาสำรวจซ้ำ):
- `globals.css` มี `.print-root [class*="overflow-"] { overflow: visible !important }` แปลว่า
  `overflow-x-auto` **ปลอดภัย** ในหน้า `.print-root` — ไม่ต้องเลี่ยง
- Group A (`vendor-tab.tsx`, `kb-category-tab.tsx`, `custom-fields-tab.tsx`,
  `settings-client.tsx`'s `MergeTab`) เป็น hand-built settings-list widget ไม่ใช่ตารางข้อมูลจริง —
  **อย่า migrate ไปเป็น `DataTable`** จะเป็น regression (เสีย inline badge layout, บังคับ
  pagination/column-hide ที่ไม่มีใครขอ)
- `budget/planning/planning-client.tsx` เป็น spreadsheet grid 12 เดือนจริง ไม่ใช่ list of records —
  ใช้ pattern sticky-column + horizontal-scroll ต่อไป **อย่าทำ card view ให้** (ต้องมี mini-form 12
  ฟิลด์ต่อแถว ซับซ้อนเกินคุ้ม)
- `page.screenshot({fullPage:true})` ของ Playwright จับได้แค่ความสูงของ document ชั้นนอก — หน้าใน
  layout `(main)` ใช้ `<main>` scroll ภายใน (sidebar shell เป็น `h-screen overflow-hidden`) ต้อง
  manual scroll แล้ว screenshot ซ้ำถึงจะเห็นเนื้อหาที่เลื่อนพ้นจอแรก
- `position: sticky` ในการ์ดที่ถ่าย fullPage screenshot จะโชว์เป็น "ลอยกลางหน้า" หลอกตา (ไม่ใช่บั๊ก
  จริงตอน scroll สด) — อย่าเชื่อ screenshot เดี่ยวๆ กับ sticky element

### 4.9 ช่องโหว่ที่เคยแก้แล้ว — export server action เป็น public RPC โดยไม่ตั้งใจ

`recordLoginFailure()` เคย `export` จากไฟล์ `"use server"` ซึ่งเท่ากับกลายเป็น RPC endpoint ที่เรียก
จากภายนอกได้ตรงๆ — ใครก็ได้ที่รู้อีเมลพนักงาน ยิงคำขอ 8 ครั้งก็ล็อกบัญชีนั้นออกจากระบบ 15 นาทีได้
(`checkLoginGuard` นับตาม email) และยัดขยะลง `audit_logs` ได้ไม่จำกัด แก้แล้วโดยย้ายการตรวจรหัสผ่านมา
อยู่ฝั่ง server ทั้งหมดใน `signIn()` — ตัวนับ failure กลายเป็น private เรียกได้เฉพาะตอน Supabase
ปฏิเสธรหัสผ่านจริงๆ มีเทสต์ห้าม export ตัวนับ login failure ใน `ui-conventions.test.ts`

**บทเรียนทั่วไป:** ไฟล์ `"use server"` ทุกอันคือ public surface — **ทุก named export ในไฟล์นั้นเรียก
ได้จากนอกแอปโดยไม่ต้องผ่าน UI เลย** อย่า export ฟังก์ชัน internal-only (ตัวนับ, helper คำนวณ,
ฟังก์ชันที่ไม่ควรมี auth check ของตัวเอง) จากไฟล์ actions แยกไฟล์ helper นั้นออกไปเป็นไฟล์ปกติแทน

### 4.10 tsx script ไม่โหลด `.env.local` และ supabase-js พังใน Node script

Standalone script (`tsx prisma/*.ts`) ไม่โหลด env แบบที่ Next.js ทำให้อัตโนมัติ:
- **`.env.local` ไม่ถูกโหลด** (Prisma auto-load เฉพาะ `.env`) ตัวแปร Supabase
  (`NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`) อยู่ใน `.env.local` — ต้อง parse โหลดเอง
  ที่หัวสคริปต์ (`.env` แล้วค่อย `.env.local`) ก่อนสร้าง PrismaClient/client ใดๆ
- **`@supabase/supabase-js` `createClient()` throw ใน Node script**: "Node.js 20 detected without
  native WebSocket support" — สำหรับ upload ไฟล์ในสคริปต์ ให้เรียก **Storage REST API ตรง** แทน:
  `POST {SUPABASE_URL}/storage/v1/object/{bucket}/{path}` กับ `Authorization: Bearer
  {SERVICE_ROLE_KEY}` + `x-upsert: true` + body เป็น `Uint8Array`

ตัวอย่างสคริปต์ที่ทำถูก: `prisma/backfill-signatures.ts` ฝั่ง Next.js runtime ปกติ
(`src/lib/supabase/admin.ts` `createAdminClient()`) ไม่มีปัญหานี้ — บั๊กนี้กระทบเฉพาะ standalone script

## 5. Database & Migrations

`DATABASE_URL` ชี้ไปที่ **production Supabase Postgres โดยตรง — ไม่มี dev/staging DB แยก**
ระบบใช้ **`prisma migrate`** (ไม่ใช่ `db push`) ประวัติ migration อยู่ใน `prisma/migrations/`

- **dev local:** แก้ `schema.prisma` → `npm run db:migrate` (`prisma migrate dev --name xxx`)
- **prod/Vercel:** ขั้นตอน `build` รัน `prisma migrate deploy` อัตโนมัติ (apply-only ไม่ reset)
- **⚠️ ห้ามรัน `prisma migrate dev` หรือ `migrate reset` ใส่ prod** — เพราะ (1) `migrate dev` ต้องการ
  shadow DB และ interactive prompt ซึ่ง shell ที่นี่ไม่ใช่ interactive และ (2) มันสามารถ reset ข้อมูล
  จริงได้ เนื่องจากไม่มี DB แยกให้ทดสอบก่อน

**ขั้นตอนที่ปลอดภัยจริงสำหรับเปลี่ยน schema (ยืนยันใช้ได้):**
1. แก้ `schema.prisma` แล้ว `npx prisma validate`
2. Generate SQL แบบ read-only ก่อน: `npx prisma migrate diff --from-schema-datasource
   prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --script` (introspect DB จริง
   ไม่มีการเขียน) รีวิว SQL ที่ได้ ตัด `DROP`/drift ที่ไม่เกี่ยวกับ feature ที่กำลังทำออก
3. สร้าง `prisma/migrations/<timestamp>_name/migration.sql` ด้วย SQL ที่รีวิวแล้ว — **เขียนด้วย
   Write tool เท่านั้น อย่าใช้ PowerShell `Set-Content -Encoding utf8`** (PS 5.1 ใส่ UTF-8 BOM ทำให้
   Postgres error `syntax error at or near "﻿"` / P3018)
4. Apply ด้วย `npx prisma migrate deploy` (คำสั่งเดียวกับที่ Vercel build ใช้) แล้ว `npx prisma
   generate` — ถ้า migration fail กลางทาง (เช่นเพราะ BOM) ให้แก้ไฟล์แล้ว `npx prisma migrate
   resolve --rolled-back <migration_name>` ก่อนรันใหม่

Typecheck โดยไม่แตะ DB เลย: `npx tsc --noEmit` (อย่ารัน `npm run build` เพียงเพื่อ typecheck เพราะ
`build` เรียก `migrate deploy` ด้วย) เปลี่ยน schema แบบ additive เท่านั้น (ตาราง/enum/คอลัมน์
nullable ใหม่) จึงจะปลอดภัยด้วยวิธีนี้ — ถ้าจะแก้แบบ breaking ต้องคิดเรื่อง backward compat เอง เพราะ
ไม่มี staging ให้ทดสอบก่อน

## 6. Deployment & Environment

Deploy ผ่าน Vercel (push → GitHub → auto deploy) รันเป็น **UTC เสมอ** (ไม่มีการตั้ง `TZ` ที่ไหนเลย —
ดูหัวข้อ 4.4) Environment variables ที่ต้องตั้ง (ดูความหมายเต็มใน `CLAUDE.md`):

```
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
DATABASE_URL
DIRECT_URL
ENCRYPTION_KEY
CRON_SECRET
DISCORD_WEBHOOK_URL
NEXT_PUBLIC_SITE_URL
GEMINI_API_KEY            # optional
NEXT_PUBLIC_INSPECTION_URL # optional
```

`.env.local` มี `E2E_EMAIL`/`E2E_PASSWORD` สำหรับเทสต์อัตโนมัติ — **บัญชีนี้ broken มาตั้งแต่
2026-08-07** (Supabase ตอบ 400 invalid_credentials ยืนยันซ้ำถึง 2026-08-17) ถ้าจะพึ่งบัญชีนี้ ควรถาม
ผู้ใช้ก่อนว่ารีเซ็ตให้หรือยัง อย่าลองซ้ำเอง (เสียเวลาไปมากแล้วในอดีต) ทางสำรอง: เปิด
`chromium.launch({headless:false})` ให้ผู้ใช้ล็อกอินเองแล้ว `ctx.storageState()` เก็บไว้ — รายละเอียด
เต็มอยู่ใน memory `e2e-ui-testing-recipe`/`ui-audit-sweep-workflow` (ดูหัวข้อ 8)

สคริปต์สวีป UI ทั้งแอปบน prod: `AUDIT_BASE_URL=https://inventory-se-med-it.vercel.app npx tsx
audit/run.ts` (~25 นาที, 99 หน้า × 4 ขนาดจอ) ผลลัพธ์อยู่ `audit/out/report.html` — วิธีอ่านผลไม่ให้
ตกใจกับตัวเลขรวมหลอกตา: `hOverflow`/`navError` คือตัวชี้วัดจริง ส่วน `overflowingEls` ส่วนใหญ่ไม่ใช่บั๊ก
(เป็นพื้นหลังตกแต่ง/SVG ที่ถูก clip อยู่แล้ว), `touchTargetViolations` ที่ตัวเลขเท่ากันทุกหน้า =
คอมโพเนนต์ร่วม (sidebar/topbar) จุดเดียวไม่ใช่หลายบั๊ก

## 7. Decisions worth knowing the "why" of

### 7.1 นำเข้าเมนู 15→8 กลุ่ม (nav consolidation)

Sidebar เดิมมี 15 กลุ่ม/71 ลิงก์ ยุบเหลือ 8 กลุ่ม/28 ลิงก์ **โดยไม่ลบ route ใดเลย** — หน้าลูกย้ายไปเป็น
แท็บของหน้าแม่ผ่าน `PageSubnav`, หมวดอุปกรณ์ 14 หมวดกลายเป็นชิปบนหน้าเดียว, รายงาน 15 ตัวรวมเป็นศูนย์
รายงานที่ `/reports` มีเทสต์ nav-coverage คอยกันลิงก์ตาย/หน้ากำพร้า (route มีจริงแต่ไม่มีทางเข้าจาก
เมนูไหนเลย) commit: `a1b5731`/`fefa772`

### 7.2 ธีมสี: Nebula → Verdant Console → Lumen Console (ปัจจุบัน)

**สำคัญ — ตอนเขียนเอกสารนี้ (2569-08-22) ธีมปัจจุบันของแอปคือ "Lumen Console" ไม่ใช่ "Verdant
Console"** ธีม Verdant Console (ดำอมเขียว-ไลม์, การ์ดทึบแสงเต็ม, commit `d497f11`/`b6902da`, merge
`8a83555`) ถูก**แทนที่ทั้งหมด**ด้วย Lumen Console (สีเน้น emerald, การ์ดโปร่งแสง+เบลอกลับมา, spotlight
3 ชั้น, มุมโค้ง 16px) ใน commit `8aed512` ("feat(theme): roll out Lumen Console theme system-wide")
ซึ่ง**ย้อนกฎ "การ์ดต้องทึบเสมอ" ของ Verdant Console กลับเป็นโปร่งแสงอีกครั้ง** เพื่อให้ spotlight ของ
page shell ซึมผ่านได้ — ดู comment ใน `src/app/globals.css` (บรรทัดแถวๆ 26-27, 71, 183-184)
รายละเอียด token/กติกาเต็มอยู่ใน `DESIGN.md`

ทำไมเปลี่ยนธีมบ่อย: ระบบเป็นจอที่แผนก IT เปิดค้างไว้ทั้งวัน (ไม่ใช่หน้าเปิดอ่านแล้วปิด) ต้องการธีมที่
จ้องได้นานไม่ล้าตา ธีม Nebula เดิมมีชั้นตกแต่งหนัก (สนามดาว 4 ชั้น) ที่เคยทำให้เว็บหน่วงบนมือถือ — วัด
performance ของ `backdrop-filter` จริงแล้ว (6x CPU throttle) ยืนยันว่าไม่ใช่คอขวดเพราะ `.surface`
ไม่ถูกเรียกซ้ำต่อแถวตารางในสถาปัตยกรรมนี้

**ผลคือ memory file เก่า `verdant-console-theme-migration.md` ล้าสมัยแล้ว** — งานที่มันบันทึกไว้ว่า
"ยังไม่ได้ทำ" (ปรับ `--rk-*` ห้องเซิร์ฟเวอร์ให้เข้ากับพื้นเขียว, ปรับ `STAT_TILE_ACCENTS` สีซ้ำ) อาจถูก
override ไปแล้วโดยการเปลี่ยนธีมรอบ Lumen — ต้องเช็คโค้ดจริงก่อนเชื่อ ไม่ใช่เชื่อ memory ไฟล์ตรงๆ

### 7.3 โมดูลโครงการงบประมาณ (Budget Projects)

เพิ่มเข้ามาพร้อมกับรอบ nav-consolidation (`8a5b72e`) — route ทั้งหมดใต้ `/budget`, schema
`BudgetProject` → `activities[]` → `weeks[]` + `issues[]`/`changeRequests[]`/`expenses[]` (ดู
`prisma/schema.prisma` บรรทัด ~2589) รายละเอียด route/ฟีเจอร์เต็มอยู่ใน `CLAUDE.md` (หัวข้อ
"โมดูลโครงการงบประมาณ") ไม่ก็อปซ้ำที่นี่ — สิ่งที่ควรรู้คือ **รหัสโครงการที่โชว์ในรายการ
(`PRJ-{ปีงบ}-{id}`) เป็นเลขคำนวณสด ไม่ใช่ฟิลด์จริงในฐานข้อมูล และไม่ใช่ลำดับที่สร้างในปีงบนั้น**
(มาจาก id จริงในระบบ ไม่ reset ทุกปี) มี tooltip กำกับไว้แล้วในหน้าจริง

### 7.4 ล็อกอินใหม่แบบ terminal-style ("CIRCUIT" direction)

`/login` (`src/components/auth/terminal-login.tsx`) ไม่ใช่ฟอร์มปกติ เป็น boot sequence แบบ terminal —
ไม่มี `input[name="email"]`, input ตัวเดียวเปลี่ยน `aria-label` ตาม phase (`idle` → boot → กรอกอีเมล →
กรอกรหัสผ่าน) การเขียนเทสต์/automation ต้องรู้ pattern นี้ (ดูหัวข้อ 8 สำหรับ recipe เต็ม) commit:
`f1ad856`

## 8. ถ้าจะแก้ต่อ

รายการนี้มาจาก memory ของ session ก่อนหน้า — **ควรเช็คว่ายังจริงอยู่ก่อนเชื่อ** memory เป็น
point-in-time snapshot ไม่ใช่ live state:

- **Task 5 ของ Phase 1 (date integrity):** หลัง migration `20260723000000_fix_be_year_dates` ขึ้น
  prod ต้องยืนยันว่าทุกคอลัมน์ `@db.Date` มี 0 แถวที่ปี ≥ 2400 และ spot-check asset ตัวอย่าง — ไม่
  ทราบว่าทำไปหรือยัง ต้องเช็คข้อมูลจริงใน Supabase
- **Improvement phases 2-5** (ตาม memory `inventory-improvement-phases`) ระบุว่าเสร็จหมดแล้วรวมถึง
  migration ที่ pending prod deploy (`20260724000000_custom_fields`,
  `20260725000000_field_defs`, `20260726000000_ups_batteries`) — เช็คใน `prisma/migrations/` และ
  DB จริงว่า apply แล้วหรือยัง
- **Verdant Console post-deploy verification** ที่ระบุไว้ใน memory เดิมล้าสมัยไปแล้วเพราะธีมถูก
  แทนที่ด้วย Lumen Console ทั้งหมด (ดูหัวข้อ 7.2) — งานที่ค้างของ Lumen Console (ถ้ามี) ให้ดูจาก
  commit `8aed512` และหลังจากนั้นแทน ไม่ใช่จาก memory ธีม Verdant
- **บัญชี E2E test broken** (`E2E_EMAIL`/`E2E_PASSWORD`) — ถามผู้ใช้ก่อนว่ารีเซ็ตให้หรือยัง (ดูหัวข้อ 6)
- **Manual real-device checks** ที่ระบุไว้จาก responsive overhaul (`/scan` camera permission,
  `/sites/map` geolocation, bottom-nav feel, drawer Escape+scroll-lock) — งานที่ automation ทำแทน
  ไม่ได้ ต้องมนุษย์ทดสอบจริงบนอุปกรณ์
- **`campus-3d-map.tsx`** (three.js/WebGL floor plan) — มี fallback บนมือถือแล้ว (`window.innerWidth
  < 768` + `!hasWebGL()` → แสดง `TopologyBoard` 2D) แต่การเปลี่ยนแปลงในไฟล์ engine เอง
  (`campus-scene.ts`) ยังต้องตรวจด้วยตาจริง ไม่ใช่แค่อ่านโค้ด — automation ไม่สามารถ verify การเรนเดอร์
  3D ได้

สำหรับสเปกโมดูลใหม่ๆ ที่กำลังพัฒนา ให้เช็ค `docs/superpowers/specs/` ก่อนเสมอว่ามี design spec ที่
เขียนไว้แล้วหรือไม่ (มีมากกว่า 30 ไฟล์ ครอบคลุมเกือบทุกโมดูลหลัก)
