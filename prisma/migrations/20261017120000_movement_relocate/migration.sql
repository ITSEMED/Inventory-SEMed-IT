-- ย้ายที่ตั้งภายในองค์กร (สาขา/จุดติดตั้ง) แยกจาก transfer (เปลี่ยนผู้ถือ) — src/lib/asset-relocation.ts
ALTER TYPE "MovementType" ADD VALUE 'relocate';
