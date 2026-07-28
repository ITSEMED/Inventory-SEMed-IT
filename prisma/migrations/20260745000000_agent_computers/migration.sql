-- CreateEnum
CREATE TYPE "AgentFlagKind" AS ENUM ('blacklisted_software', 'edr_missing');

-- CreateTable
CREATE TABLE "agent_devices" (
    "id" SERIAL NOT NULL,
    "device_uid" VARCHAR(100) NOT NULL,
    "hostname" VARCHAR(150) NOT NULL,
    "ip_address" VARCHAR(64),
    "os_name" VARCHAR(150),
    "os_build" VARCHAR(50),
    "os_genuine" BOOLEAN,
    "os_license_channel" VARCHAR(50),
    "os_partial_key" VARCHAR(29),
    "cpu_model" VARCHAR(200),
    "ram_total_mb" INTEGER,
    "edr_installed" BOOLEAN NOT NULL DEFAULT false,
    "edr_product_name" VARCHAR(150),
    "agent_version" VARCHAR(20),
    "last_heartbeat_at" TIMESTAMP(3),
    "last_full_scan_at" TIMESTAMP(3),
    "first_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "agent_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_device_disks" (
    "id" SERIAL NOT NULL,
    "device_id" INTEGER NOT NULL,
    "model" VARCHAR(200),
    "size_gb" INTEGER,
    "media_type" VARCHAR(20),

    CONSTRAINT "agent_device_disks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_device_ram_modules" (
    "id" SERIAL NOT NULL,
    "device_id" INTEGER NOT NULL,
    "slot" VARCHAR(30),
    "capacity_mb" INTEGER,
    "speed_mhz" INTEGER,
    "manufacturer" VARCHAR(100),

    CONSTRAINT "agent_device_ram_modules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_device_software" (
    "id" SERIAL NOT NULL,
    "device_id" INTEGER NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "version" VARCHAR(100),
    "publisher" VARCHAR(150),
    "install_date" VARCHAR(20),
    "is_blacklisted" BOOLEAN NOT NULL DEFAULT false,
    "matched_term" VARCHAR(100),

    CONSTRAINT "agent_device_software_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_device_flags" (
    "id" SERIAL NOT NULL,
    "device_id" INTEGER NOT NULL,
    "kind" "AgentFlagKind" NOT NULL,
    "detail" VARCHAR(255),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_device_flags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "software_blacklist_entries" (
    "id" SERIAL NOT NULL,
    "keyword" VARCHAR(100) NOT NULL,
    "category" VARCHAR(50),
    "note" VARCHAR(255),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "software_blacklist_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "edr_product_names" (
    "id" SERIAL NOT NULL,
    "keyword" VARCHAR(100) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "edr_product_names_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "agent_devices_device_uid_key" ON "agent_devices"("device_uid");

-- CreateIndex
CREATE INDEX "agent_devices_hostname_idx" ON "agent_devices"("hostname");

-- CreateIndex
CREATE INDEX "agent_devices_last_heartbeat_at_idx" ON "agent_devices"("last_heartbeat_at");

-- CreateIndex
CREATE INDEX "agent_device_disks_device_id_idx" ON "agent_device_disks"("device_id");

-- CreateIndex
CREATE INDEX "agent_device_ram_modules_device_id_idx" ON "agent_device_ram_modules"("device_id");

-- CreateIndex
CREATE INDEX "agent_device_software_device_id_idx" ON "agent_device_software"("device_id");

-- CreateIndex
CREATE INDEX "agent_device_software_device_id_is_blacklisted_idx" ON "agent_device_software"("device_id", "is_blacklisted");

-- CreateIndex
CREATE INDEX "agent_device_flags_device_id_idx" ON "agent_device_flags"("device_id");

-- CreateIndex
CREATE UNIQUE INDEX "software_blacklist_entries_keyword_key" ON "software_blacklist_entries"("keyword");

-- CreateIndex
CREATE UNIQUE INDEX "edr_product_names_keyword_key" ON "edr_product_names"("keyword");

-- AddForeignKey
ALTER TABLE "agent_device_disks" ADD CONSTRAINT "agent_device_disks_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "agent_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_device_ram_modules" ADD CONSTRAINT "agent_device_ram_modules_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "agent_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_device_software" ADD CONSTRAINT "agent_device_software_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "agent_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_device_flags" ADD CONSTRAINT "agent_device_flags_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "agent_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
