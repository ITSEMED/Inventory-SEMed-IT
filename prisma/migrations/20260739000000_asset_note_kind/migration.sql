-- CreateEnum
CREATE TYPE "NoteKind" AS ENUM ('problem', 'note');

-- AlterTable — เพิ่มชนิดโน้ต: problem (สาเหตุที่แท้จริง เดิม) | note (โน้ตทั่วไปต่ออุปกรณ์)
-- default 'problem' กันกระทบแถวเดิมทั้งหมด
ALTER TABLE "asset_problem_notes" ADD COLUMN     "kind" "NoteKind" NOT NULL DEFAULT 'problem';
