# รหัสติดตามคำร้อง + ปฏิทินไทยฝั่งผู้แจ้ง

วันที่: 2026-07-21
สถานะ: รออนุมัติ

## ปัญหา

**1. ปฏิทินฝั่งผู้แจ้งเป็นคนละแบบกับทั้งเว็บ**

`src/app/report-issue/report-form.tsx:154-156` รวม `text` / `tel` / `date` ไว้ในเงื่อนไขเดียว แล้วเรนเดอร์เป็น `<input type="date">` — ได้ปฏิทินของเบราว์เซอร์ ปี ค.ศ. เมนูอังกฤษ

ช่องที่โดนคือ `incidentDate` "วันที่เริ่มมีปัญหา" (`type: date`, `active: true` — ยืนยันจากตาราง `ticket_fields`) พนักงานที่แจ้งปัญหาจึงเห็นปฏิทินคนละแบบกับที่เจ้าหน้าที่ IT เห็น ทั้งที่โปรเจกต์มี `DatePicker` ที่รองรับเดือนไทย/ปี พ.ศ./เลือกเดือน-ปี อยู่แล้ว

**2. `/track/[requestNo]` เปิดให้ไล่อ่านข้อมูลส่วนบุคคลได้**

`src/app/track/[requestNo]/page.tsx:28` ทำ `findUnique({ where: { requestNo } })` ตรง ๆ ไม่มีการยืนยันตัวตน และเลขคำร้องเป็นลำดับที่เดาได้ (`RQ-YYYYMMDD-0001`, สร้างที่ `src/app/api/report-issue/route.ts:32-45`)

ไล่เดาเลขทีละใบจะอ่านได้: ชื่อผู้แจ้ง เบอร์โทร แผนก สถานที่ รายละเอียดปัญหา และรูปถ่ายที่แนบ — ข้อมูลส่วนบุคคลตาม PDPA บน URL สาธารณะ

`src/app/api/track/[requestNo]/rate/route.ts` มีปัญหาเดียวกัน ใครก็ให้ดาวแทนคนอื่นได้

## ผลลัพธ์ที่ต้องการ

ผู้แจ้งยังติดตามเรื่องตัวเองได้ด้วยตัวเอง (พิมพ์โค้ดค้นเอง หรือกดลิงก์) แต่คนนอกไล่เดาไม่ได้ และไม่เพิ่มฟิลด์บังคับใด ๆ ในฟอร์ม

## ขอบเขต

**ไม่ทำในรอบนี้:**

- ไม่บังคับกรอกเบอร์โทร — ผู้ใช้ยืนยันว่ามีช่องทางไลน์กับพนักงานอยู่แล้ว ไม่ต้องใช้เบอร์เป็นตัวยืนยัน (`reporterPhone` คง `active: false` ตามเดิม)
- **ไม่กู้ migration drift** (7 ตารางที่อยู่ใน `schema.prisma` แต่ไม่มีใน `prisma/migrations/`) — เลื่อนไปทำเมื่อมี Postgres เปล่า ดูหัวข้อ "งานที่เลื่อน"
- ไม่ทำ rate limit บนหน้าค้นหา — ดูเหตุผลใน "ความปลอดภัย"

## ออกแบบ

### 1. ปฏิทินไทยในฟอร์มสาธารณะ

แยก `date` ออกจากเงื่อนไขที่รวมกับ `text`/`tel` แล้วใช้ `DatePicker` จาก `src/components/ui/date-picker.tsx`

```tsx
{f.type === "date" && (
  <DatePicker
    id={`f-${f.key}`}
    value={getStr(f.key)}
    onChange={(v) => setStr(f.key, v)}
    max={todayISO}
    placeholder={f.placeholder ?? "เลือกวันที่"}
    className={errors[f.key] ? "border-destructive/60" : undefined}
  />
)}
```

- ค่ายังเป็น `yyyy-mm-dd` เท่าเดิม → **API และ validation ไม่ต้องแก้**
- `max={todayISO}` เพราะ "วันที่เริ่มมีปัญหา" ย้อนหลังได้อย่างเดียว คำนวณครั้งเดียวนอก `map`
- `DatePicker` วาง `id` ไว้ที่ปุ่ม trigger → `<label htmlFor>` ใน `FieldWrap` ผูกถูกอยู่แล้ว
- `report-form.tsx` เป็น client component อยู่แล้ว ไม่มีปัญหาเรื่อง boundary

### 2. รหัสติดตาม

#### รูปแบบโค้ด

8 ตัวอักษรจากชุด Crockford base32 — `0123456789ABCDEFGHJKMNPQRSTVWXYZ` (ตัด `I` `L` `O` `U` ออก กันสับสนกับ `1` `0` และกันคำหยาบบังเอิญ)

พื้นที่ = 32⁸ ≈ 1.1 × 10¹² แสดงผลคั่นขีดเป็น `K7M2-P9X4` แต่เก็บใน DB เป็น 8 ตัวติดกัน

**ไฟล์ใหม่ `src/lib/track-token.ts`**

| ฟังก์ชัน | หน้าที่ |
|---|---|
| `generateTrackToken()` | สุ่ม 8 ตัวจาก `crypto.randomBytes` ใช้ rejection sampling กัน modulo bias |
| `normalizeTrackToken(input)` | uppercase, ตัดอักขระที่ไม่อยู่ในชุด, map `I`/`L` → `1`, `O` → `0` แล้วคืน 8 ตัว |
| `formatTrackToken(token)` | `K7M2P9X4` → `K7M2-P9X4` สำหรับแสดงผล |

`normalizeTrackToken` ทำให้พิมพ์ตัวเล็ก ใส่ขีด เว้นวรรค หรือพิมพ์ `O` แทน `0` ก็ยังหาเจอ

#### Schema

เพิ่มใน `RepairRequest` (`prisma/schema.prisma`):

```prisma
trackToken String? @unique @map("track_token") @db.VarChar(8)
```

เป็น nullable เพราะ 3 แถวเดิมยังไม่มีค่า (Postgres ยอมให้มี NULL หลายแถวใน unique index) โค้ดฝั่ง API จะใส่ค่าเสมอ

**Migration** `prisma/migrations/<ts>_add_track_token/migration.sql` — เขียนมือ ไม่ใช้ `db push`:

```sql
ALTER TABLE "repair_requests" ADD COLUMN IF NOT EXISTS "track_token" VARCHAR(8);
CREATE UNIQUE INDEX IF NOT EXISTS "repair_requests_track_token_key" ON "repair_requests"("track_token");
```

idempotent ทั้งสองบรรทัด → รันกับ prod ที่ยังไม่มีคอลัมน์ = เพิ่มให้ · รันซ้ำ = ไม่ทำอะไร · ไม่ต้องแตะ prod ล่วงหน้า ไม่ต้องจำลำดับ push

**เงื่อนไขที่ดีไซน์นี้พึ่งพา — ตรวจแล้วผ่าน:** ตาราง `_prisma_migrations` บน prod บันทึก migration ทั้ง 3 ตัวเป็น `finished_at` ไม่ null และไม่มี `rolled_back_at` ดังนั้น `migrate deploy` จะเห็นเฉพาะตัวใหม่เป็น pending แล้วรันแค่ตัวเดียว ไม่ย้อนไปรัน `0000_init` ซ้ำ (ถ้าข้อนี้ไม่จริง คำสั่งจะพยายาม `CREATE TABLE` ตารางที่มีอยู่แล้วและพังทั้งชุด)

**Backfill 3 แถวเดิม:** สคริปต์ `prisma/backfill-track-tokens.ts` วนแถวที่ `trackToken IS NULL` แล้วใส่โค้ดที่สร้างจาก `generateTrackToken()` ตัวเดียวกับที่ API ใช้ รันครั้งเดียว idempotent (แถวที่มีค่าแล้วข้าม)

#### การสร้างตอนรับเรื่อง

`src/app/api/report-issue/route.ts` — สร้าง token ตอน `create` และ retry เมื่อชน unique (P2002) ด้วยแพตเทิร์นเดียวกับที่ใช้สร้าง `requestNo` อยู่แล้วที่บรรทัด 112-128

response ต้องคืน `trackToken` เพิ่มจาก `requestNo` ที่คืนอยู่แล้ว

#### เส้นทาง

| เดิม | ใหม่ | ทำอะไร |
|---|---|---|
| `src/app/track/[requestNo]/` | `src/app/track/[token]/` | ค้นด้วย `findUnique({ where: { trackToken } })` หลัง normalize |
| `src/app/api/track/[requestNo]/rate/` | `src/app/api/track/[token]/rate/` | ค้นด้วย token เหมือนกัน |

**จุดสำคัญของดีไซน์นี้:** ช่องโหว่ปิดตัวเองโดยไม่ต้องเขียน logic ปฏิเสธ — ลิงก์เก่า `/track/RQ-20260721-0042` พอ normalize แล้วจะไม่ตรงกับ token ใด ขึ้นหน้า "ไม่พบคำร้อง" ที่มีอยู่แล้ว (`SearchX`) ไล่เดาเลขต่อไปก็ไม่เจออะไร

#### หน้าค้นหา

`src/app/track/track-lookup.tsx` — **เก็บฟอร์มไว้** เปลี่ยนจาก "กรอกเลขที่คำร้อง" เป็น "กรอกรหัสติดตาม 8 ตัว"

- normalize ก่อนพาไป `/track/<CODE>`
- `maxLength` เผื่อขีด, `autoCapitalize="characters"`, `inputMode="text"`
- ปุ่มส่งปิดจนกว่า normalize แล้วจะได้ครบ 8 ตัว

`src/app/track/page.tsx` และ `src/app/report-issue/page.tsx:52,76` — แก้ข้อความที่ยังเขียนว่า "ติดตามด้วยเลขที่คำร้อง" ให้ตรงความจริง

#### หน้าสำเร็จ

`src/app/report-issue/report-form.tsx:122-146` แสดงทั้งสองอย่างพร้อมปุ่มคัดลอกแยกกัน

```
เลขที่คำร้อง   RQ-20260721-0042   [คัดลอก]   ← ไว้อ้างอิงกับ IT
รหัสติดตาม     K7M2-P9X4          [คัดลอก]   ← ไว้พิมพ์ค้นเอง
[ ติดตามสถานะคำร้อง → ]                       ← /track/K7M2P9X4
```

ปุ่มคัดลอกเดิมมีอยู่แล้ว (state `copied`) ต้องแยกเป็นสองตัวไม่ให้ใช้ state ร่วมกัน

#### ฝั่ง IT

ทางกู้คืนเมื่อผู้แจ้งทำโค้ดหายคือทักไลน์มาถาม เจ้าหน้าที่จึงต้องหยิบลิงก์ส่งต่อได้ง่าย

- `src/app/(main)/repairs/requests/request-detail-dialog.tsx` — เพิ่มปุ่ม "คัดลอกลิงก์ติดตาม"
- ต้องเติม `trackToken` เข้า type `Row` (`shared.ts`) และ query ใน `page.tsx`
- `src/app/api/report-issue/route.ts:132` — แนบลิงก์ติดตามไปในข้อความ Discord ตอนแจ้งเรื่องใหม่ ใช้ `NEXT_PUBLIC_SITE_URL`

**ต้องตั้ง `NEXT_PUBLIC_SITE_URL`** — ตรวจแล้วยังไม่มีใน `.env.local` ถ้าไม่ตั้ง ลิงก์ใน Discord จะเป็น path เปล่ากดไม่ได้ ให้ fallback เป็น path อย่างเดียวและไม่ให้พัง

### ความปลอดภัย: ทำไมไม่ทำ rate limit ในรอบนี้

การป้องกันหลักคือ entropy ไม่ใช่ rate limit สมมติมีคำร้อง 10,000 ใบ โอกาสสุ่มถูกต่อครั้ง = 10⁴ / 1.1×10¹² ≈ 9 × 10⁻⁹ ต้องยิงราว 76 ล้านครั้งจึงมีโอกาส 50% ที่จะเจอสักใบ ซึ่งจะชนเพดาน Vercel และค่าใช้จ่ายไปนานแล้ว

การเพิ่ม rate limit ต้องมีตารางนับ ซึ่งจะเพิ่ม migration drift ขณะที่งานกู้ drift ยังถูกเลื่อนอยู่ — ทำทีหลังพร้อมกันจะสะอาดกว่า **นี่เป็นการเลื่อนโดยตั้งใจ ไม่ใช่การมองข้าม**

## งานที่เลื่อน — กู้ migration drift

`prisma/migrations/` มี 3 migration แต่ `schema.prisma` มี 7 ตารางที่ไม่เคยอยู่ใน migration ไหนเลย: `app_settings`, `ticket_fields`, `budget_categories`, `budget_plans`, `budget_lines`, `expenses`, `budget_projects` (สาเหตุ: เคยใช้ `db push`)

ผลคือถ้าต้องสร้าง DB ใหม่ `migrate deploy` จะสร้างตารางไม่ครบ — build ผ่านแต่หน้า budget และ ticket-form พังตอนรัน **backup ที่มีอยู่จะกู้ไม่ขึ้นเพราะไม่มี schema จะใส่กลับ**

**ตัวบล็อก:** ต้องมี Postgres เปล่า เพราะ

1. `prisma migrate diff --from-migrations` ต้องใช้ shadow DB เพื่อหาว่าขาดอะไรบ้าง
2. ต้องพิสูจน์ว่า DB ใหม่ได้ schema ครบจริง ซึ่งพิสูจน์ได้บน DB เปล่าเท่านั้น

เครื่องนี้ไม่มีทั้ง Docker และ Postgres (ตรวจแล้ว)

**ทำไมเขียน "CREATE TABLE IF NOT EXISTS ทั้ง schema" แล้วจบไม่ได้:** คอลัมน์ที่เพิ่มหลังจากตารางถูกสร้าง (เช่น `rating`, `rated_at`, `closed_at`, `extra_data` ใน `repair_requests`) อยู่ในคำสั่ง CREATE ซึ่งจะถูกข้ามเมื่อตารางมีอยู่แล้ว ต้องแยกเป็น `ALTER TABLE ADD COLUMN IF NOT EXISTS` ทีละคอลัมน์ ซึ่งต้องรู้ให้แน่ว่าขาดอะไร = ต้องมี shadow DB

**ทำต่อเมื่อ:** มี Postgres เปล่า (ติดตั้งลงเครื่อง หรือสร้าง Supabase project ที่สองชั่วคราว)

ข้อมูลอ้างอิงที่ตรวจไว้แล้ว: `prisma migrate diff --from-url $DATABASE_URL --to-schema-datamodel prisma/schema.prisma` = **"No difference detected"** — prod ตรงกับ `schema.prisma` เป๊ะ ดังนั้น migration ที่ generate จาก schema จะสร้าง DB ใหม่ได้เหมือน prod

## ตรวจงาน

**ปฏิทิน**
1. เปิด `/report-issue` ช่อง "วันที่เริ่มมีปัญหา" → ต้องเป็นปฏิทินไทย ปี พ.ศ. กดเลือกเดือน/ปีได้
2. เลือกวันอนาคต → ต้องกดไม่ได้
3. เลือกวันแล้วส่งฟอร์ม → ตรวจใน DB ว่า `incident_date` ตรงกับที่เลือก (พิสูจน์ว่ารูปแบบค่าไม่เปลี่ยน)

**รหัสติดตาม**
4. `npx prisma migrate deploy` → คอลัมน์ `track_token` ขึ้น · รันซ้ำอีกครั้งต้องไม่ error
5. รัน backfill → 3 แถวเดิมมีโค้ด · รันซ้ำต้องไม่เปลี่ยนค่าเดิม
6. แจ้งเรื่องใหม่ → หน้าสำเร็จแสดงทั้งเลขคำร้องและรหัสติดตาม → กดลิงก์เห็นสถานะ → ให้ดาวได้
7. เอารหัสไปพิมพ์ที่ `/track` — ลองพิมพ์ตัวเล็ก ใส่ขีด และพิมพ์ `O` แทน `0` ต้องเข้าได้ทั้งหมด
8. **ไล่เดา** `/track/RQ-20260721-0001` ถึง `-0050` ต้องขึ้น "ไม่พบ" ทุกใบ
9. ยิง `POST /api/track/RQ-20260721-0042/rate` ต้องไม่ผ่าน
10. ฝั่ง IT เปิด dialog จัดการคำร้อง → กด "คัดลอกลิงก์ติดตาม" → วางแล้วเปิดได้จริง

**ทั่วไป**
11. `npx tsc --noEmit` สะอาด
12. ปิด dev server → `npx next build` ผ่าน (ห้าม build ขณะ dev รัน จะทำให้ `.next` พัง)

## ไฟล์ที่แตะ

**ใหม่**
- `src/lib/track-token.ts`
- `prisma/migrations/<ts>_add_track_token/migration.sql`
- `prisma/backfill-track-tokens.ts`

**แก้**
- `prisma/schema.prisma` — `trackToken` ใน `RepairRequest`
- `src/app/report-issue/report-form.tsx` — DatePicker + หน้าสำเร็จ 2 โค้ด
- `src/app/report-issue/page.tsx` — ข้อความ 2 จุด
- `src/app/api/report-issue/route.ts` — สร้าง token, คืนใน response, ลิงก์ใน Discord
- `src/app/track/page.tsx`, `src/app/track/track-lookup.tsx` — ค้นด้วยรหัสติดตาม
- `src/app/track/[requestNo]/` → `src/app/track/[token]/` (page + status-tracker)
- `src/app/api/track/[requestNo]/rate/` → `src/app/api/track/[token]/rate/`
- `src/app/(main)/repairs/requests/shared.ts`, `page.tsx`, `request-detail-dialog.tsx` — ปุ่มคัดลอกลิงก์
