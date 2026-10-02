-- ADR 0021 เฟส 1: ตาราง Role + สิทธิ์ของบทบาท + การผูกผู้ใช้กับบทบาท (พฤติกรรมเหมือนเดิม)
CREATE TABLE "roles" (
    "id" SERIAL NOT NULL,
    "key" VARCHAR(40) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" TEXT,
    "is_system_admin" BOOLEAN NOT NULL DEFAULT false,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "roles_key_key" ON "roles"("key");

CREATE TABLE "role_capabilities" (
    "role_id" INTEGER NOT NULL,
    "capability" VARCHAR(40) NOT NULL,
    CONSTRAINT "role_capabilities_pkey" PRIMARY KEY ("role_id","capability")
);

CREATE TABLE "user_role_assignments" (
    "user_id" INTEGER NOT NULL,
    "role_id" INTEGER NOT NULL,
    CONSTRAINT "user_role_assignments_pkey" PRIMARY KEY ("user_id","role_id")
);
CREATE INDEX "user_role_assignments_role_id_idx" ON "user_role_assignments"("role_id");

ALTER TABLE "role_capabilities" ADD CONSTRAINT "role_capabilities_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_role_assignments" ADD CONSTRAINT "user_role_assignments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "app_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_role_assignments" ADD CONSTRAINT "user_role_assignments_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- บทบาทตั้งต้น 3 ตัว
INSERT INTO "roles" ("key","name","description","is_system_admin","is_system","updated_at") VALUES
  ('admin','ผู้ดูแลระบบ','ได้ทุกสิทธิ์เสมอ',true,true,CURRENT_TIMESTAMP),
  ('staff','เจ้าหน้าที่ IT','เพิ่ม/แก้/เบิก/ซ่อม',false,true,CURRENT_TIMESTAMP),
  ('viewer','ผู้ดูอย่างเดียว','ดูข้อมูลอย่างเดียว',false,true,CURRENT_TIMESTAMP);

-- สิทธิ์ของ staff: ถ้า role_permissions ของ staff ถูกตั้งค่าไว้แล้ว (มีแถว) ใช้ตามนั้น (ตัด sentinel "_")
-- ไม่เช่นนั้นใช้ค่าเริ่มต้นเดิมของโค้ด (DEFAULT_ROLE_CAPS.staff = สิทธิ์ที่ไม่ใช่ adminDefault) — เก็บเป็นแถวชัดเจน ไม่พึ่ง default อีก
INSERT INTO "role_capabilities" ("role_id","capability")
SELECT r.id, rp.capability FROM "roles" r JOIN "role_permissions" rp ON rp.role::text = r.key
WHERE r.key IN ('staff','viewer') AND rp.capability <> '_';

INSERT INTO "role_capabilities" ("role_id","capability")
SELECT r.id, c.cap FROM "roles" r, (VALUES
    ('asset:write'),('stock:write'),('repair:write'),('pm:write'),('procurement:write'),('budget:write'),
    ('contract:write'),('software:write'),('network:write'),('agent:read'),('agent:write'),('secret:reveal'),
    ('import:run'),('masterdata:write'),('kb:write'),('alert:ack'),('kpi:write'),('design:write'),
    ('idea:write'),('rca:write'),('access:write'),('access:provision')
) AS c(cap)
WHERE r.key = 'staff' AND NOT EXISTS (SELECT 1 FROM "role_permissions" WHERE role = 'staff');

-- ผูกผู้ใช้เดิมทุกคนกับบทบาทตาม app_users.role
INSERT INTO "user_role_assignments" ("user_id","role_id")
SELECT u.id, r.id FROM "app_users" u JOIN "roles" r ON r.key = u.role::text;
