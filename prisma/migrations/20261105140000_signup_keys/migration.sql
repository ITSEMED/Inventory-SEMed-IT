-- Key สมัครเป็นผู้ใช้ผ่านหน้าลับ /join (ใช้ได้ครั้งเดียว มีวันหมดอายุ ได้บทบาท staff)
CREATE TABLE "signup_keys" (
    "id" SERIAL NOT NULL,
    "key_hash" VARCHAR(64) NOT NULL,
    "key_prefix" VARCHAR(4) NOT NULL,
    "note" VARCHAR(120),
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_by_email" VARCHAR(120) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "used_at" TIMESTAMP(3),
    "used_by_email" VARCHAR(120),
    "revoked_at" TIMESTAMP(3),
    "revoked_by_email" VARCHAR(120),

    CONSTRAINT "signup_keys_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "signup_keys_key_hash_key" ON "signup_keys"("key_hash");
CREATE INDEX "signup_keys_created_at_idx" ON "signup_keys"("created_at");
