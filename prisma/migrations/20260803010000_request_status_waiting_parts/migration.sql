-- คำร้องแจ้งปัญหา: ตัด "รอข้อมูลผู้แจ้ง" ออก เพิ่ม "รออะไหล่" และให้ converted = "ส่งซ่อมอยู่"
--
-- ⚠️ ไฟล์นี้ทำได้แค่ ADD VALUE เท่านั้น — Postgres ห้ามใช้ค่า enum ใหม่ใน transaction เดียว
-- กับที่เพิ่งเพิ่มมัน (prisma migrate ครอบทั้งไฟล์ไว้ใน transaction เดียว) การย้ายข้อมูลจึงอยู่
-- ในไฟล์ถัดไป 20260803020000_request_status_backfill
--
-- NB: on_hold ไม่เคยอยู่ในไฟล์ migration ไหนเลย (ถูก db push เข้าไปสมัยก่อน migrate)
-- DB prod มีค่านี้แล้ว แต่ DB ที่สร้างใหม่จาก migration เปล่าจะไม่มี → เพิ่มให้ตรงกันทั้งสองฝั่ง
-- ค่านี้เลิกใช้แล้ว แต่ลบไม่ได้ (Postgres ไม่รองรับ DROP VALUE ต้อง swap ทั้ง type ซึ่งเสี่ยงเกินไปบน prod)
ALTER TYPE "RequestStatus" ADD VALUE IF NOT EXISTS 'on_hold';
ALTER TYPE "RequestStatus" ADD VALUE IF NOT EXISTS 'waiting_parts';
