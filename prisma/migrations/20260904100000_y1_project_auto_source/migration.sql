-- Y1 (โครงการปรับปรุงพัฒนางาน) เปลี่ยนจากกรอกมือเป็นคำนวณอัตโนมัติจาก BudgetProject.completedAt
-- ผู้ใช้ยืนยันให้คำนวณย้อนหลังทั้งปี 2569 (ดูแผน kpi-it-peaceful-duckling.md §เฟส 1b)
--
-- ⚠️ ค่าที่กรอกมือไว้เดิม (ถ้ามี) ใน kpi_entries ของ metric นี้ "ถูกบัง ไม่ถูกลบ" — computePeriod
-- ให้ auto source ชนะเสมอสำหรับงวดที่ไม่ได้ล็อก แถวเดิมยังอยู่ในตารางแต่จะไม่ถูกอ่านแสดงผลอีก
-- (saveKpiEntry ฝั่งแอปถูกแก้ให้ reject การกรอกมือทับ metric ที่มี auto_source_key แล้ว)
UPDATE "kpi_metrics" SET "auto_source_key" = 'project_completed_count' WHERE "key" = 'y1_improvement_project';
