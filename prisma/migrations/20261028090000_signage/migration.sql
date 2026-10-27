-- จอประชาสัมพันธ์ (Digital Signage) — สเปก docs/superpowers/specs/2026-10-26-digital-signage-design.md
-- CreateTable
CREATE TABLE "signage_screens" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "site_id" INTEGER NOT NULL,
    "location" TEXT,
    "orientation" VARCHAR(12) NOT NULL,
    "asset_id" INTEGER,
    "token_hash" VARCHAR(64),
    "hours_override" JSONB,
    "needs_box" BOOLEAN NOT NULL DEFAULT false,
    "last_seen_at" TIMESTAMP(3),
    "last_media_id" INTEGER,
    "last_info" JSONB,
    "paired_at" TIMESTAMP(3),
    "created_by_email" TEXT,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "signage_screens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "signage_pairings" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(6) NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "claim_token" VARCHAR(80),
    "screen_id" INTEGER,
    "ip" VARCHAR(64),
    "user_agent" VARCHAR(300),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "signage_pairings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "signage_site_configs" (
    "site_id" INTEGER NOT NULL,
    "open" VARCHAR(5) NOT NULL DEFAULT '07:30',
    "close" VARCHAR(5) NOT NULL DEFAULT '16:00',
    "days" INTEGER[] DEFAULT ARRAY[1, 2, 3, 4, 5, 6]::INTEGER[],
    "idle_logo_path" TEXT,

    CONSTRAINT "signage_site_configs_pkey" PRIMARY KEY ("site_id")
);

-- CreateTable
CREATE TABLE "signage_media" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "kind" VARCHAR(8) NOT NULL,
    "land_path" TEXT,
    "port_path" TEXT,
    "land_meta" JSONB,
    "port_meta" JSONB,
    "url" TEXT,
    "duration_sec" INTEGER,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE,
    "target_mode" VARCHAR(8) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_by_email" TEXT,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "signage_media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "signage_media_targets" (
    "id" SERIAL NOT NULL,
    "media_id" INTEGER NOT NULL,
    "site_id" INTEGER,
    "screen_id" INTEGER,

    CONSTRAINT "signage_media_targets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "signage_presets" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "items" JSONB NOT NULL,
    "default_minutes" INTEGER NOT NULL DEFAULT 120,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "signage_presets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "signage_overrides" (
    "id" SERIAL NOT NULL,
    "preset_id" INTEGER NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL,
    "ends_at" TIMESTAMP(3),
    "started_by_email" TEXT,
    "ended_at" TIMESTAMP(3),

    CONSTRAINT "signage_overrides_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "signage_history" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE,
    "targets_label" VARCHAR(200) NOT NULL,
    "screen_count" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "signage_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "signage_screens_asset_id_key" ON "signage_screens"("asset_id");

-- CreateIndex
CREATE UNIQUE INDEX "signage_screens_token_hash_key" ON "signage_screens"("token_hash");

-- CreateIndex
CREATE INDEX "signage_screens_site_id_idx" ON "signage_screens"("site_id");

-- CreateIndex
CREATE INDEX "signage_screens_deleted_at_idx" ON "signage_screens"("deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "signage_pairings_code_key" ON "signage_pairings"("code");

-- CreateIndex
CREATE INDEX "signage_pairings_expires_at_idx" ON "signage_pairings"("expires_at");

-- CreateIndex
CREATE INDEX "signage_media_deleted_at_idx" ON "signage_media"("deleted_at");

-- CreateIndex
CREATE INDEX "signage_media_starts_on_ends_on_idx" ON "signage_media"("starts_on", "ends_on");

-- CreateIndex
CREATE INDEX "signage_media_targets_media_id_idx" ON "signage_media_targets"("media_id");

-- CreateIndex
CREATE INDEX "signage_media_targets_site_id_idx" ON "signage_media_targets"("site_id");

-- CreateIndex
CREATE INDEX "signage_media_targets_screen_id_idx" ON "signage_media_targets"("screen_id");

-- CreateIndex
CREATE INDEX "signage_overrides_preset_id_idx" ON "signage_overrides"("preset_id");

-- AddForeignKey
ALTER TABLE "signage_screens" ADD CONSTRAINT "signage_screens_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signage_screens" ADD CONSTRAINT "signage_screens_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signage_pairings" ADD CONSTRAINT "signage_pairings_screen_id_fkey" FOREIGN KEY ("screen_id") REFERENCES "signage_screens"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signage_site_configs" ADD CONSTRAINT "signage_site_configs_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signage_media_targets" ADD CONSTRAINT "signage_media_targets_media_id_fkey" FOREIGN KEY ("media_id") REFERENCES "signage_media"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signage_media_targets" ADD CONSTRAINT "signage_media_targets_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signage_media_targets" ADD CONSTRAINT "signage_media_targets_screen_id_fkey" FOREIGN KEY ("screen_id") REFERENCES "signage_screens"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signage_overrides" ADD CONSTRAINT "signage_overrides_preset_id_fkey" FOREIGN KEY ("preset_id") REFERENCES "signage_presets"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- สิทธิ์โมดูลใหม่ signage (ADR 0021): staff จัดการได้ครบ · viewer ดูได้อย่างเดียว
INSERT INTO "role_capabilities" ("role_id","capability")
SELECT r.id, c.cap FROM "roles" r, (VALUES
    ('signage:view'),('signage:create'),('signage:update'),('signage:delete')
) AS c(cap)
WHERE r.key = 'staff'
ON CONFLICT DO NOTHING;

INSERT INTO "role_capabilities" ("role_id","capability")
SELECT r.id, 'signage:view' FROM "roles" r
WHERE r.key = 'viewer'
ON CONFLICT DO NOTHING;
