-- CreateEnum
CREATE TYPE "AgentPeripheralKind" AS ENUM ('usb_storage', 'printer', 'webcam', 'other');

-- AlterTable
ALTER TABLE "agent_devices" ADD COLUMN     "bios_manufacturer" VARCHAR(150),
ADD COLUMN     "chassis_serial" VARCHAR(150),
ADD COLUMN     "device_secret_hash" VARCHAR(128),
ADD COLUMN     "domain" VARCHAR(150),
ADD COLUMN     "logged_on_user" VARCHAR(150),
ADD COLUMN     "mainboard_manufacturer" VARCHAR(150),
ADD COLUMN     "part_of_domain" BOOLEAN,
ADD COLUMN     "security_center_av_names" VARCHAR(255);

-- AlterTable
ALTER TABLE "agent_device_disks" ADD COLUMN     "partition_style" VARCHAR(10),
ADD COLUMN     "power_on_hours" INTEGER,
ADD COLUMN     "temperature_c" INTEGER,
ADD COLUMN     "wear_level_percent" INTEGER;

-- CreateTable
CREATE TABLE "agent_device_gpus" (
    "id" SERIAL NOT NULL,
    "device_id" INTEGER NOT NULL,
    "name" VARCHAR(200),
    "brand" VARCHAR(50),
    "vram_mb" INTEGER,
    "driver_version" VARCHAR(50),
    "driver_date" TIMESTAMP(3),
    "video_processor" VARCHAR(150),
    "is_primary" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "agent_device_gpus_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_device_network_adapters" (
    "id" SERIAL NOT NULL,
    "device_id" INTEGER NOT NULL,
    "name" VARCHAR(200),
    "mac_address" VARCHAR(20),
    "adapter_type" VARCHAR(20),
    "dhcp_enabled" BOOLEAN,
    "ip_address" VARCHAR(64),
    "link_speed_mbps" INTEGER,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "agent_device_network_adapters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_device_peripherals" (
    "id" SERIAL NOT NULL,
    "device_id" INTEGER NOT NULL,
    "kind" "AgentPeripheralKind" NOT NULL,
    "name" VARCHAR(200),
    "hardware_id" VARCHAR(200),

    CONSTRAINT "agent_device_peripherals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "agent_device_gpus_device_id_idx" ON "agent_device_gpus"("device_id");

-- CreateIndex
CREATE INDEX "agent_device_network_adapters_device_id_idx" ON "agent_device_network_adapters"("device_id");

-- CreateIndex
CREATE INDEX "agent_device_peripherals_device_id_idx" ON "agent_device_peripherals"("device_id");

-- AddForeignKey
ALTER TABLE "agent_device_gpus" ADD CONSTRAINT "agent_device_gpus_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "agent_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_device_network_adapters" ADD CONSTRAINT "agent_device_network_adapters_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "agent_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_device_peripherals" ADD CONSTRAINT "agent_device_peripherals_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "agent_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
