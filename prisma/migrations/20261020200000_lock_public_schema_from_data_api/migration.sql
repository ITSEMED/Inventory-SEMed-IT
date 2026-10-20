-- ปิดทางอ่าน/เขียนตารางตรง ๆ ผ่าน Supabase Data API (/rest/v1) ด้วย anon key ที่อยู่ใน bundle ของเบราว์เซอร์
-- ตรวจก่อนลง (2569-10-20): 185 ตารางใน public เปิด RLS 0 ตาราง และ anon/authenticated มีสิทธิ์ SELECT ครบทุกตาราง
-- แอปไม่ได้ใช้ Data API เลย (Prisma ต่อด้วย role postgres ซึ่งเป็นเจ้าของตารางและ rolbypassrls = true;
-- realtime ใช้ Broadcast ไม่ใช่ postgres_changes; Storage/Auth อยู่คนละ schema) → ปิดทั้งสองชั้น:
--   1) เปิด RLS โดยไม่มี policy = anon/authenticated อ่านเขียนไม่ได้สักแถว
--   2) ถอนสิทธิ์ของ anon/authenticated ออกจากตาราง/sequence/function ทั้งหมด + ของที่จะสร้างใหม่ในอนาคต

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.relname);
  END LOOP;
END $$;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated;
