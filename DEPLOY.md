# คู่มือ Deploy ขึ้น Vercel — Inventory SEMed IT

## 1. Environment Variables (ตั้งใน Vercel → Project → Settings → Environment Variables)

| Key | ค่า | หมายเหตุ |
|-----|-----|----------|
| `DATABASE_URL` | **Transaction pooler (port 6543)** `postgresql://postgres.<ref>:<pass>@aws-0-<region>.pooler.supabase.com:6543/postgres?pgbouncer=true` | ⚠️ ต้องใช้ pooler บน Vercel (serverless) ไม่งั้นชน connection limit |
| `DIRECT_URL` | Direct (port 5432) `postgresql://postgres:<pass>@db.<ref>.supabase.co:5432/postgres` | สำหรับ migration/prisma |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` | |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | (จาก Supabase → API) | |
| `SUPABASE_SERVICE_ROLE_KEY` | (จาก Supabase → API) | ใช้สร้าง user + Storage — **ห้ามเปิดเผย** |
| `ENCRYPTION_KEY` | (คีย์เดิมที่ใช้อยู่) | 🔴 **สำรองคีย์นี้ไว้ให้ดี** — ถ้าหาย ถอดรหัสข้อมูลลับ (Windows key/รหัส) กลับไม่ได้ตลอดกาล |

> **สำคัญ:** ค่า `DATABASE_URL` ตอนนี้ในเครื่อง = direct connection (5432) เหมาะกับ dev; ก่อน deploy ให้เปลี่ยนเป็น **pooler (6543)** ในฝั่ง Vercel (ในเครื่อง dev คงเดิมได้)

หา connection string ได้ที่: Supabase Dashboard → Project Settings → Database → Connection string (เลือก "Transaction" สำหรับ pooler, "Session/Direct" สำหรับ direct)

## 2. ขั้นตอน deploy
1. Push โค้ดขึ้น GitHub (repo นี้)
2. Vercel → New Project → import repo นี้
3. ใส่ Environment Variables ทั้งหมดข้างบน
4. Deploy (Vercel รัน `npm run build` เอง — ผ่านแล้ว)
5. หลัง deploy: กล้องสแกน (/scan) ทำงานเพราะเป็น HTTPS

## 3. หลัง deploy (ครั้งแรก)
- Login: `admin@semed.co.th` (รหัสตั้ง/รีเซ็ตผ่าน Supabase Auth หรือหน้า ตั้งค่า → ผู้ใช้งาน)
- เพิ่มผู้ใช้คนอื่น + กำหนดสิทธิ์ ที่หน้า **ตั้งค่า**

## 4. สำรองข้อมูล (แนะนำ)
- Supabase free tier มี backup จำกัด → ตั้ง export ฐานข้อมูลเป็นระยะ (Supabase → Database → Backups หรือ `pg_dump` ผ่าน DIRECT_URL)
- สำรอง `ENCRYPTION_KEY` แยกจากโค้ด (password manager)

## 5. อัปเดต schema ในอนาคต
```
set -a && . ./.env.local && set +a   # โหลด env (Windows: source ผ่าน git bash)
npm run db:push                       # อัปเดต schema (ไม่ใช่ migrate — ดู CLAUDE/memory)
```
