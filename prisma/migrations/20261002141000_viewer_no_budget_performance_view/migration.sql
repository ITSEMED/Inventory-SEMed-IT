-- ADR 0021 เฟส 2: หน้างบประมาณ/Performance เดิมเป็น requireStaff (viewer เข้าไม่ได้) — คงพฤติกรรมเดิม ไม่เปิด "ดู" ให้ viewer โดยปริยาย
DELETE FROM "role_capabilities" WHERE capability IN ('budget:view','performance:view') AND role_id IN (SELECT id FROM "roles" WHERE key = 'viewer');
