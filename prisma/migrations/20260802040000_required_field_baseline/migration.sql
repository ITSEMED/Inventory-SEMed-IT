-- ตั้งช่องบังคับกรอกชุดขั้นต่ำ (business rule ข้อ 4/5/6 จะได้มีข้อมูลให้ทำงานจริง)
--
-- ⚠️ ตารางนี้เป็น "ค่าตั้งค่า" ไม่ใช่ข้อมูลอุปกรณ์ — ไม่มีแถว asset ไหนถูกแตะ
-- และแก้กลับได้จากหน้าตั้งค่าโดยไม่ต้องทำ migration
--
-- เลือกเฉพาะช่องที่ alert ใช้ + ที่ใช้ตามหาของ · **ไม่เอา** ราคา/ผู้ขาย/วันที่เพิ่ม
-- เพราะมีกฎ /health ของตัวเองอยู่แล้ว และบังคับไปก็ไม่ได้ความสามารถใหม่
--
-- วัดจากข้อมูลจริงก่อนตั้ง: UPS มีวันเปลี่ยนแบต 2/63 · มือถือมีวันหมด SIM 0/70 · เครือข่าย 4/77
-- สามอันนี้คือเหตุผลที่ business rule 5/6 ครอบคลุมแค่ 3% และ 0%
--
-- หมายเหตุสำคัญ: การบังคับนี้ **ไม่ล็อกการแก้ไขแถวเก่า** ที่ช่องนั้นว่างมาแต่ต้น
-- (ดู validateBaseRequired ใน src/lib/actions/field-defs.ts) ไม่งั้นเครื่องที่ไม่มี Serial 390 เครื่อง
-- กับที่ไม่มีวันหมดประกัน 419 เครื่อง จะแก้ข้อมูลอะไรไม่ได้เลยจนกว่าจะไปหาค่าพวกนั้นมากรอก

INSERT INTO "category_field_defs" ("category_id", "field_key", "visible", "required", "sort_order", "created_at", "updated_at")
SELECT c."id", v."field_key", TRUE, TRUE, 0, NOW(), NOW()
FROM "asset_categories" c
JOIN (VALUES
  -- ทุกหมวด: ต้องตามหาตัวได้ และรู้ว่าประกันหมดเมื่อไหร่
  ('%',  'serialNo'),
  ('%',  'warrantyEnd'),
  ('%',  'location'),
  -- เฉพาะหมวดที่มีช่องนั้นจริง (ดู SUB_FIELD_CATEGORIES ในโค้ด)
  ('05', 'nextBatteryChangeDate'),
  ('07', 'simExpiry'),
  ('09', 'simExpiry'),
  ('13', 'simRenewalDate')
) AS v("code_pattern", "field_key") ON c."code" LIKE v."code_pattern"
ON CONFLICT ("category_id", "field_key") DO UPDATE SET "required" = TRUE, "visible" = TRUE, "updated_at" = NOW();
