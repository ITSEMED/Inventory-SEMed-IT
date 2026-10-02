-- ADR 0021 เฟส 3c-ii — ลบของเก่าหลังโค้ดทุกจุดเลิกอ่าน AppUser.role / role_permissions แล้ว
-- 1) คีย์สิทธิ์แบบเก่า (module:write ฯลฯ) ถูกแตกเป็น ดู/เพิ่ม/แก้/ลบ ไปแล้วใน 20261002140000_split_capabilities
DELETE FROM "role_capabilities" WHERE "capability" IN (
  'asset:write','stock:write','repair:write','pm:write','procurement:write','budget:write','contract:write',
  'software:write','network:write','agent:write','agent:read','masterdata:write','kb:write','performance:write',
  'kpi:write','design:write','idea:write','rca:write','access:write'
);
-- 2) คอลัมน์/ตาราง/enum เดิม
ALTER TABLE "app_users" DROP COLUMN "role";
DROP TABLE "role_permissions";
DROP TYPE "UserRole";
