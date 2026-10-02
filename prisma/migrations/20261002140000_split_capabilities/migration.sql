-- ADR 0021 เฟส 2: แตก xxx:write เป็น view/create/update/delete ต่อโมดูล (พฤติกรรมวันแรกเหมือนเดิม)

-- 1) บทบาทที่เคยมี xxx:write → ได้ create/update/delete ของโมดูลนั้น (asset ไม่ได้ delete: asset:delete เดิมเป็นสิทธิ์แยกอยู่แล้ว)
INSERT INTO "role_capabilities" ("role_id","capability")
SELECT DISTINCT rc.role_id, split_part(rc.capability, ':', 1) || ':' || a.action
FROM "role_capabilities" rc
CROSS JOIN (VALUES ('create'),('update'),('delete')) AS a(action)
WHERE rc.capability IN (
  'asset:write','stock:write','repair:write','pm:write','procurement:write','budget:write','contract:write','software:write',
  'network:write','agent:write','masterdata:write','kb:write','performance:write','kpi:write','design:write','idea:write','rca:write','access:write'
)
AND NOT (rc.capability = 'asset:write' AND a.action = 'delete')
ON CONFLICT DO NOTHING;

-- 2) agent:read เดิม → agent:view (ข้อมูล Agent ละเอียดอ่อน ไม่เปิดให้บทบาทที่ไม่เคยมี agent:read)
INSERT INTO "role_capabilities" ("role_id","capability")
SELECT role_id, 'agent:view' FROM "role_capabilities" WHERE capability = 'agent:read'
ON CONFLICT DO NOTHING;

-- 3) "ดู" ทุกโมดูลเปิดให้ทุกบทบาทที่ไม่ใช่ผู้ดูแลระบบ (ยกเว้น agent:view ที่เปิดตามข้อ 2)
INSERT INTO "role_capabilities" ("role_id","capability")
SELECT r.id, m.module || ':view'
FROM "roles" r
CROSS JOIN (VALUES ('asset'),('stock'),('repair'),('pm'),('procurement'),('budget'),('contract'),('software'),('network'),
  ('masterdata'),('kb'),('performance'),('kpi'),('design'),('idea'),('rca'),('access')) AS m(module)
WHERE r.is_system_admin = false
ON CONFLICT DO NOTHING;

-- 4) ยังไม่ลบสิทธิ์รูปแบบเก่า (xxx:write / agent:read) ตั้งใจ: โค้ดรุ่นก่อนหน้าที่ยังรันอยู่ตอน deploy ยังเช็คสิทธิ์เก่า
--    ลบด้วย migration แยกหลัง deploy เฟส 2 เสร็จ (เฟส 3)
