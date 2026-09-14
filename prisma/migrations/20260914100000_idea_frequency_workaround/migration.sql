-- เพิ่ม 2 คอลัมน์ไม่บังคับให้ improvement_ideas: "เจอบ่อยแค่ไหน" / "ตอนนี้ทำอย่างไรแทน"
-- (ขั้น 2 ของ wizard 4 หน้าจอ /improvement-ideas — แยกเป็นคอลัมน์จริงแทนการยัดรวมใน description
-- ให้ IT กรอง/อ่านแยกได้จริง — nullable ล้วน ไม่มี backfill ไม่กระทบข้อมูลเดิม)
ALTER TABLE "improvement_ideas" ADD COLUMN "frequency" VARCHAR(200);
ALTER TABLE "improvement_ideas" ADD COLUMN "workaround" VARCHAR(200);
