-- เพิ่มสถานะ "ไม่อนุมัติ" ระดับรายการ (เพิ่มค่าอย่างเดียว ไม่แตะข้อมูลเดิม)
ALTER TYPE "ProcurementItemStatus" ADD VALUE IF NOT EXISTS 'rejected';
