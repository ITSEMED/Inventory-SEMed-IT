-- CreateTable
CREATE TABLE "external_api_keys" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "key_hash" VARCHAR(64) NOT NULL,
    "key_prefix" VARCHAR(12) NOT NULL,
    "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),

    CONSTRAINT "external_api_keys_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "external_api_keys_key_hash_key" ON "external_api_keys"("key_hash");

-- CreateIndex
CREATE INDEX "external_api_keys_is_active_idx" ON "external_api_keys"("is_active");
