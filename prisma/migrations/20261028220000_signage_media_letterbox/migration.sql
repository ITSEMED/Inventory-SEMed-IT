-- สื่อไฟล์แนวเดียวเล่นบนจออีกแนวแบบมีขอบดำได้ (งาน E2 ข้อ 1 ของ docs/handoff-signage.md) — สื่อเดิมเป็น false = พฤติกรรมเดิม
ALTER TABLE "signage_media" ADD COLUMN "letterbox" BOOLEAN NOT NULL DEFAULT false;
