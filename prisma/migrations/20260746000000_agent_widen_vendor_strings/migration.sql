-- ขยายคอลัมน์ที่เก็บข้อความจากผู้ผลิตฮาร์ดแวร์ (ค่าจริงยาวกว่าที่ประมาณไว้ตอนออกแบบ)
--   Win32_DiskDrive.MediaType   = "External hard disk media" (24 ตัว) ชน VarChar(20) → full scan 500 ทั้งเครื่อง
--   Win32_PhysicalMemory.DeviceLocator = "Controller0-ChannelA-DIMM0" (26 ตัว) เฉียด VarChar(30)
-- ขยายอย่างเดียว ไม่ตัดข้อมูลเดิม

-- AlterTable
ALTER TABLE "agent_device_disks" ALTER COLUMN "media_type" SET DATA TYPE VARCHAR(64);

-- AlterTable
ALTER TABLE "agent_device_ram_modules" ALTER COLUMN "slot" SET DATA TYPE VARCHAR(64);
