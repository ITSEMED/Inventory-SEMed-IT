-- ADR 0021 เฟส 2b: หน้างานกราฟิก/ไอเดีย/RCA เดิมต้องมีสิทธิ์ write (viewer เข้าไม่ได้) — คงพฤติกรรมเดิม
DELETE FROM "role_capabilities" WHERE capability IN ('design:view','idea:view','rca:view') AND role_id IN (SELECT id FROM "roles" WHERE key = 'viewer');
