-- แจ้งเตือนรายคน: กลุ่มงานที่กระดิ่ง/จุดแดงที่เมนู/ป๊อปอัปของแต่ละคนนับ (src/lib/notify-scope.ts)
ALTER TABLE "notify_states"
  ADD COLUMN "bell_scope" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "bell_scoped" BOOLEAN NOT NULL DEFAULT false;

-- ค่าเริ่มต้นที่ผู้ใช้กำหนด 2569-10-09: ณภัทร = HIS · ปรเมศวร์ = CRM · วุฒินันท์ = งานกราฟิก
-- คนอื่น (ผู้ดูแลระบบ 2 คน และผู้ดูอย่างเดียว) เห็นทุกกลุ่ม = ไม่ต้องมีแถว
INSERT INTO "notify_states" ("user_email", "bell_scope", "bell_scoped", "updated_at")
SELECT u."email", v."scope", true, now()
FROM (VALUES
  ('napat.yamboo@semed.co.th', ARRAY['his']::TEXT[]),
  ('porameth.panruengrit@semed.co.th', ARRAY['crm']::TEXT[]),
  ('wuttinan.chinathet@semed.co.th', ARRAY['design']::TEXT[])
) AS v("email", "scope")
JOIN "app_users" u ON lower(u."email") = v."email"
ON CONFLICT ("user_email") DO UPDATE
  SET "bell_scope" = EXCLUDED."bell_scope", "bell_scoped" = true, "updated_at" = now();
