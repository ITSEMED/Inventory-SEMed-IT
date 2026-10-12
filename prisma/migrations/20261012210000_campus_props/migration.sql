-- ของวางระดับแคมปัสของผังอาคาร 3 มิติ (/network/floorplan): กำแพง รั้ว ลานจอด ต้นไม้ ฯลฯ ที่ผู้ใช้วางรอบอาคารเอง
-- ชนิดและการปัดค่าอยู่ใน src/lib/floorplan/campus-props.pure.ts · พิกัดเป็นเมตรบนพื้นแคมปัส จุดกำเนิดคืออาคาร 115 (+x ตะวันออก +z ใต้)
CREATE TABLE "campus_props" (
  "id" SERIAL NOT NULL,
  "type" VARCHAR(20) NOT NULL,
  "x" DOUBLE PRECISION NOT NULL,
  "z" DOUBLE PRECISION NOT NULL,
  "rotation" INTEGER NOT NULL DEFAULT 0,
  "w" DOUBLE PRECISION NOT NULL,
  "d" DOUBLE PRECISION NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "campus_props_pkey" PRIMARY KEY ("id")
);
-- ลานจอดสองจุดตามพิกัดที่ผู้ใช้ให้ 2569-10-12 (13.981767, 100.640047 ติดส่วนต่อเติมของอาคาร 111 และ 13.981772, 100.639738) — ขนาดกะจากภาพดาวเทียม ผู้ใช้ปรับเองได้จากหน้าเว็บ
INSERT INTO "campus_props" ("type", "x", "z", "rotation", "w", "d", "updated_at") VALUES
  ('parking', 38, -67.5, 0, 26, 26, CURRENT_TIMESTAMP),
  ('parking', 4.5, -67, 0, 42, 19, CURRENT_TIMESTAMP);
