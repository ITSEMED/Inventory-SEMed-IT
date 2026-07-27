-- Backfill (round 2) — กู้ลายเซ็นช่างคนแรกที่ตกหล่นหลัง migration 20260734000000_repair_overhaul_phase1
-- บั๊ก: ตอนย้าย UI ไปอ่านจาก maintenance_signers แล้ว แต่ create-visit-dialog.tsx ยังเขียนลง
-- คอลัมน์เดี่ยวเดิม (signature_path/technician_name) อยู่ — ใบที่สร้างหลัง migration ก่อนหน้าจึงไม่มี
-- แถวใน maintenance_signers เลย (ทำให้ "จำนวนช่างที่เซ็น" ไม่ขึ้นและช่างคนแรกหายไปจากใบงาน)
-- NOT EXISTS กันซ้ำกับแถวที่ backfill ไปแล้วในรอบก่อน (ตรวจทั้ง visit_id + signature_path)
INSERT INTO "maintenance_signers" ("visit_id", "technician_name", "signature_path", "signed_at")
SELECT mv."id", COALESCE(mv."technician_name", 'ไม่ระบุชื่อช่าง'), mv."signature_path", COALESCE(mv."signed_at", mv."created_at")
FROM "maintenance_visits" mv
WHERE mv."signature_path" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "maintenance_signers" ms
    WHERE ms."visit_id" = mv."id" AND ms."signature_path" = mv."signature_path"
  );
