-- โต๊ะทำงานบนผังชั้น (/network/floorplan แบบ C): วางตำแหน่งบนแผ่นชั้น ผูกพนักงานได้โต๊ะละ 1 คน และพนักงาน 1 คนมีได้ 1 โต๊ะ
-- อุปกรณ์ของโต๊ะไม่เก็บซ้ำ — หน้าจอดึงจากอุปกรณ์ที่พนักงานคนนั้นถือครอง (assets.assigned_to)
CREATE TABLE "floor_desks" (
  "id" SERIAL NOT NULL,
  "floor_plan_id" INTEGER NOT NULL,
  "x" DOUBLE PRECISION NOT NULL,
  "y" DOUBLE PRECISION NOT NULL,
  "rotation" INTEGER NOT NULL DEFAULT 0,
  "code" VARCHAR(30),
  "employee_id" INTEGER,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "floor_desks_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "floor_desks_employee_id_key" ON "floor_desks"("employee_id");
CREATE INDEX "floor_desks_floor_plan_id_idx" ON "floor_desks"("floor_plan_id");
ALTER TABLE "floor_desks" ADD CONSTRAINT "floor_desks_floor_plan_id_fkey" FOREIGN KEY ("floor_plan_id") REFERENCES "floor_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "floor_desks" ADD CONSTRAINT "floor_desks_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;
