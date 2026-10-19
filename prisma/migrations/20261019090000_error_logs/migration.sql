-- บันทึก error ตอนรันจริง (onRequestError ของ Next, error boundary ฝั่งเบราว์เซอร์, logAudit ที่เขียนไม่สำเร็จ)
-- แทนการพึ่ง console ของ Vercel อย่างเดียว — ดู src/lib/error-log.ts
CREATE TABLE "error_logs" (
    "id" SERIAL NOT NULL,
    "source" VARCHAR(20) NOT NULL,
    "digest" VARCHAR(40),
    "path" VARCHAR(300),
    "route" VARCHAR(200),
    "message" TEXT NOT NULL,
    "stack" TEXT,
    "user_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "error_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "error_logs_created_at_idx" ON "error_logs"("created_at");
