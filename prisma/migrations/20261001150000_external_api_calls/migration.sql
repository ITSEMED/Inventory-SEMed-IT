-- บันทึกการเรียก API ภายนอก (AK3) — ตารางใหม่ ไม่แตะข้อมูลเดิม
CREATE TABLE "external_api_calls" (
    "id" SERIAL NOT NULL,
    "key_id" INTEGER,
    "method" VARCHAR(8) NOT NULL,
    "path" VARCHAR(120) NOT NULL,
    "status" INTEGER NOT NULL,
    "duration_ms" INTEGER NOT NULL,
    "ip" VARCHAR(64),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "external_api_calls_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "external_api_calls_created_at_idx" ON "external_api_calls"("created_at");
CREATE INDEX "external_api_calls_key_id_created_at_idx" ON "external_api_calls"("key_id", "created_at");

ALTER TABLE "external_api_calls" ADD CONSTRAINT "external_api_calls_key_id_fkey" FOREIGN KEY ("key_id") REFERENCES "external_api_keys"("id") ON DELETE SET NULL ON UPDATE CASCADE;
