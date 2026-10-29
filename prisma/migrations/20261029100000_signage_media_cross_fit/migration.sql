-- สื่อไฟล์แนวเดียวบนจออีกแนว: เลือกวิธีวาดได้ต่อสื่อ (งาน E2-1b ของ docs/handoff-signage.md) — สื่อเดิมได้ contain = ขอบดำเหมือนเดิม
ALTER TABLE "signage_media" ADD COLUMN "cross_fit" VARCHAR(8) NOT NULL DEFAULT 'contain';
