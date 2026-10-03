-- ติดตามสถานะ Synology NAS — ตารางใหม่ล้วน ไม่แตะข้อมูลเดิม
CREATE TABLE "nas_devices" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "model" VARCHAR(80),
    "hostname" VARCHAR(120),
    "dsm_version" VARCHAR(40),
    "bay_count" INTEGER NOT NULL DEFAULT 0,
    "token_hash" VARCHAR(64) NOT NULL,
    "low_space_threshold_gb" INTEGER NOT NULL DEFAULT 2048,
    "disk_warranty_years" INTEGER NOT NULL DEFAULT 3,
    "asset_id" INTEGER,
    "last_report_at" TIMESTAMP(3),
    "collected_at" TIMESTAMP(3),
    "health" VARCHAR(12) NOT NULL DEFAULT 'ok',
    "abnormal" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "reasons" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "last_payload" JSONB,
    "last_map_error" TEXT,
    "last_collector_error" TEXT,
    "created_by_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "nas_devices_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "nas_devices_token_hash_key" ON "nas_devices"("token_hash");
CREATE UNIQUE INDEX "nas_devices_asset_id_key" ON "nas_devices"("asset_id");
ALTER TABLE "nas_devices" ADD CONSTRAINT "nas_devices_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "nas_disks" (
    "id" SERIAL NOT NULL,
    "nas_id" INTEGER NOT NULL,
    "slot" INTEGER NOT NULL,
    "device_id" VARCHAR(40),
    "vendor" VARCHAR(80),
    "model" VARCHAR(120),
    "serial" VARCHAR(80),
    "size_gb" INTEGER NOT NULL,
    "nominal_tb" DOUBLE PRECISION NOT NULL,
    "disk_type" VARCHAR(20),
    "is_ssd" BOOLEAN NOT NULL DEFAULT false,
    "health" VARCHAR(12) NOT NULL,
    "status" VARCHAR(40) NOT NULL,
    "smart_status" VARCHAR(40),
    "temperature_c" INTEGER,
    "power_on_hours" INTEGER,
    "remain_life_pct" INTEGER,
    "pool_key" VARCHAR(60),
    "note" VARCHAR(200),
    CONSTRAINT "nas_disks_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "nas_disks_nas_id_idx" ON "nas_disks"("nas_id");
ALTER TABLE "nas_disks" ADD CONSTRAINT "nas_disks_nas_id_fkey" FOREIGN KEY ("nas_id") REFERENCES "nas_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "nas_pools" (
    "id" SERIAL NOT NULL,
    "nas_id" INTEGER NOT NULL,
    "key" VARCHAR(60) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "raid_type" VARCHAR(40) NOT NULL,
    "device_type" VARCHAR(40) NOT NULL,
    "status" VARCHAR(40) NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "rebuilding" BOOLEAN NOT NULL DEFAULT false,
    "fault_tolerance" INTEGER,
    "disk_slots" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "size_gb" INTEGER NOT NULL,
    "used_gb" INTEGER NOT NULL,
    CONSTRAINT "nas_pools_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "nas_pools_nas_id_idx" ON "nas_pools"("nas_id");
ALTER TABLE "nas_pools" ADD CONSTRAINT "nas_pools_nas_id_fkey" FOREIGN KEY ("nas_id") REFERENCES "nas_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "nas_volumes" (
    "id" SERIAL NOT NULL,
    "nas_id" INTEGER NOT NULL,
    "key" VARCHAR(60) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "pool_key" VARCHAR(60),
    "fs_type" VARCHAR(20),
    "status" VARCHAR(40) NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "read_only" BOOLEAN NOT NULL DEFAULT false,
    "size_gb" INTEGER NOT NULL,
    "used_gb" INTEGER NOT NULL,
    "free_gb" INTEGER NOT NULL,
    "is_low_space" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "nas_volumes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "nas_volumes_nas_id_key_key" ON "nas_volumes"("nas_id", "key");
CREATE INDEX "nas_volumes_is_low_space_idx" ON "nas_volumes"("is_low_space");
ALTER TABLE "nas_volumes" ADD CONSTRAINT "nas_volumes_nas_id_fkey" FOREIGN KEY ("nas_id") REFERENCES "nas_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "nas_volume_snapshots" (
    "id" SERIAL NOT NULL,
    "volume_id" INTEGER NOT NULL,
    "day" DATE NOT NULL,
    "size_gb" INTEGER NOT NULL,
    "used_gb" INTEGER NOT NULL,
    CONSTRAINT "nas_volume_snapshots_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "nas_volume_snapshots_volume_id_day_key" ON "nas_volume_snapshots"("volume_id", "day");
ALTER TABLE "nas_volume_snapshots" ADD CONSTRAINT "nas_volume_snapshots_volume_id_fkey" FOREIGN KEY ("volume_id") REFERENCES "nas_volumes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
