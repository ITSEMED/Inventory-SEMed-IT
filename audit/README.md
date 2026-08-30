# UI Audit Sweep

Sweep ทุกหน้า (route ที่ไม่ dynamic) × 4 ขนาดจอ (375/768/1024/1440) ตรวจ layout overflow, ปุ่มเล็กกว่า 44px,
console error, a11y (axe) — **read-only บน production เท่านั้น ไม่กด submit ปุ่มไหนทั้งสิ้น** ตามนโยบายของทีม

## รันครั้งแรก — สร้าง session ให้ Playwright ใช้

ต้องมี `.auth/state.json` ก่อน (ไฟล์นี้ถูก gitignore ไว้แล้ว ไม่ commit) วิธีสร้าง:

```
npx playwright open --save-storage=.auth/state.json https://<your-deployment>.vercel.app/login
```

คำสั่งนี้เปิดเบราว์เซอร์จริงให้ล็อกอินด้วยมือ (ต้องมีบัญชีที่มีทั้ง Supabase Auth และแถวใน `AppUser`
ถึงจะเข้าระบบได้ — ดู memory `e2e-ui-testing-recipe`) พอเข้าหน้า `/dashboard` ได้แล้วปิดหน้าต่างเบราว์เซอร์
Playwright จะเซฟ storage state ลงไฟล์ที่กำหนดให้เอง

## รันสวีป

```
AUDIT_BASE_URL=https://<your-deployment>.vercel.app npx tsx audit/run.ts
```

จำกัดเฉพาะบางหน้า (ระหว่างไล่แก้ทีละหน้า ไม่ต้องรอสวีปทั้งหมด):

```
MSYS_NO_PATHCONV=1 AUDIT_BASE_URL=https://... npx tsx audit/run.ts --routes=/dashboard,/assets/computers
```

> **บน Git Bash / Windows ต้องมี `MSYS_NO_PATHCONV=1` เสมอเวลาส่ง `--routes=`** ไม่งั้น MSYS จะแปลง
> `/assets/computers` เป็น path ของ Windows (`C:/Program Files/Git/assets/computers`) ให้เงียบ ๆ
> แล้วตัวกรองจะไม่ match อะไรเลย — สวีปจะขึ้นว่า "ตรวจ 0 หน้า" โดยไม่มี error บอก (เจอจริง 2569-08-30)

## สวีปชั้นที่ 2 — ของที่ต้องกดเปิดก่อน (dialog / dropdown / เมนู / ปฏิทิน)

`run.ts` ไม่เคยกดอะไรเลย จึงมองไม่เห็นบั๊กใน overlay ทั้งหมด (ปฏิทินล้นขอบ, เมนูคอลัมน์เปิดออกนอกจอ,
dropdown เลื่อนไม่ได้) และข้ามหน้า dynamic route ทิ้งทั้งหมด — ใช้ `interactive.ts` เพิ่ม:

```
AUDIT_BASE_URL=https://... npx tsx audit/interactive.ts
```

หา id จริงของหน้า `[param]` มายิงเองจากหน้ารายการ แล้วกดเฉพาะปุ่มใน allowlist (เปิดของมาดูอย่างเดียว)
วัดขนาดแผงที่เปิดออกมา แล้วกด Escape ปิด — **ไม่กดอะไรข้างในแผงเลย** และมี denylist กันปุ่มที่เปลี่ยน
ข้อมูล (ลบ/บันทึก/ยืนยัน/อนุมัติ/เบิก/คืน) ผลลัพธ์อยู่ที่ `audit/out/interactive.json`
อ่านคำเตือนหัวไฟล์ก่อนเพิ่มคำใน allowlist ทุกครั้ง — สคริปต์นี้รันบนข้อมูลจริง

ผลลัพธ์อยู่ที่ `audit/out/report.html` (เปิดในเบราว์เซอร์ได้เลย) + screenshot ทุกหน้าทุกขนาดจอใน
`audit/out/screenshots/` — ทั้งโฟลเดอร์ `audit/out/` ถูก gitignore ไว้ (เป็นผลลัพธ์การรัน ไม่ใช่โค้ด)

## Session หมดอายุ

ถ้าสคริปต์ฟ้องว่า "Session ... หมดอายุแล้ว" ให้สร้าง `.auth/state.json` ใหม่ตามขั้นตอนด้านบนอีกรอบ

## หน้า dynamic route

หน้าที่มี `[param]` ในเส้นทาง (เช่น `/assets/item/[assetId]`) สคริปต์เดินเองไม่ได้เพราะไม่มี id จริง
ให้ยิง — รายชื่อหน้าพวกนี้จะโชว์แยกไว้ท้ายรายงานว่า "ข้าม" ไม่ได้นับว่าผ่าน ต้องตรวจด้วยมือเพิ่ม
(เปิดหน้าอุปกรณ์/ใบซ่อม/ใบยืมจริงสักรายการแล้วดูตามขนาดจอ)
