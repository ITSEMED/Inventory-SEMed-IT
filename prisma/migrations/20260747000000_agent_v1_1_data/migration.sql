-- Agent Computers v1.1: serial numbers, partitions, patch/KB tracking, change log, hourly heartbeat buckets
-- ทุกอย่างเป็น additive (คอลัมน์ใหม่/nullable + ตารางใหม่) ไม่แตะข้อมูลที่มีอยู่

-- CreateEnum
CREATE TYPE "AgentChangeKind" AS ENUM ('os_patch', 'os_release', 'license_windows', 'license_office', 'edr', 'software_installed', 'software_removed', 'hardware_disk', 'hardware_ram');

-- CreateEnum
CREATE TYPE "AgentChangeSeverity" AS ENUM ('info', 'warning', 'critical');

-- AlterEnum
ALTER TYPE "AgentFlagKind" ADD VALUE 'stale_patch';

-- AlterTable
ALTER TABLE "agent_device_disks" ADD COLUMN     "firmware" VARCHAR(100),
ADD COLUMN     "health_status" VARCHAR(20),
ADD COLUMN     "interface_type" VARCHAR(20),
ADD COLUMN     "serial_no" VARCHAR(150);

-- AlterTable
ALTER TABLE "agent_device_ram_modules" ADD COLUMN     "part_number" VARCHAR(100),
ADD COLUMN     "serial_no" VARCHAR(100);

-- AlterTable
ALTER TABLE "agent_devices" ADD COLUMN     "baseboard" VARCHAR(150),
ADD COLUMN     "baseboard_serial" VARCHAR(150),
ADD COLUMN     "bios_date" TIMESTAMP(3),
ADD COLUMN     "bios_version" VARCHAR(150),
ADD COLUMN     "cpu_clock_mhz" INTEGER,
ADD COLUMN     "cpu_cores" INTEGER,
ADD COLUMN     "cpu_l3_cache_kb" INTEGER,
ADD COLUMN     "cpu_socket" VARCHAR(64),
ADD COLUMN     "cpu_threads" INTEGER,
ADD COLUMN     "gpu_name" VARCHAR(200),
ADD COLUMN     "last_patch_at" TIMESTAMP(3),
ADD COLUMN     "last_patch_kb" VARCHAR(20),
ADD COLUMN     "manufacturer" VARCHAR(150),
ADD COLUMN     "model" VARCHAR(150),
ADD COLUMN     "office_channel" VARCHAR(50),
ADD COLUMN     "office_genuine" BOOLEAN,
ADD COLUMN     "office_name" VARCHAR(150),
ADD COLUMN     "office_partial_key" VARCHAR(29),
ADD COLUMN     "os_installed_at" TIMESTAMP(3),
ADD COLUMN     "os_release" VARCHAR(20),
ADD COLUMN     "os_ubr" INTEGER,
ADD COLUMN     "ram_slots_total" INTEGER,
ADD COLUMN     "ram_slots_used" INTEGER,
ADD COLUMN     "serial_no" VARCHAR(150);

-- CreateTable
CREATE TABLE "agent_device_volumes" (
    "id" SERIAL NOT NULL,
    "device_id" INTEGER NOT NULL,
    "drive_letter" VARCHAR(4) NOT NULL,
    "size_gb" INTEGER,
    "free_gb" INTEGER,
    "file_system" VARCHAR(20),

    CONSTRAINT "agent_device_volumes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_device_patches" (
    "id" SERIAL NOT NULL,
    "device_id" INTEGER NOT NULL,
    "kb" VARCHAR(20) NOT NULL,
    "description" VARCHAR(100),
    "installed_on" TIMESTAMP(3),

    CONSTRAINT "agent_device_patches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_device_changes" (
    "id" SERIAL NOT NULL,
    "device_id" INTEGER NOT NULL,
    "kind" "AgentChangeKind" NOT NULL,
    "severity" "AgentChangeSeverity" NOT NULL DEFAULT 'info',
    "field" VARCHAR(50),
    "old_value" VARCHAR(255),
    "new_value" VARCHAR(255),
    "detail" VARCHAR(255),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_device_changes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_heartbeat_buckets" (
    "id" SERIAL NOT NULL,
    "device_id" INTEGER NOT NULL,
    "hour_bucket" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "agent_heartbeat_buckets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "agent_device_volumes_device_id_idx" ON "agent_device_volumes"("device_id");

-- CreateIndex
CREATE INDEX "agent_device_patches_device_id_idx" ON "agent_device_patches"("device_id");

-- CreateIndex
CREATE INDEX "agent_device_changes_device_id_created_at_idx" ON "agent_device_changes"("device_id", "created_at");

-- CreateIndex
CREATE INDEX "agent_device_changes_created_at_idx" ON "agent_device_changes"("created_at");

-- CreateIndex
CREATE INDEX "agent_device_changes_severity_created_at_idx" ON "agent_device_changes"("severity", "created_at");

-- CreateIndex
CREATE INDEX "agent_heartbeat_buckets_hour_bucket_idx" ON "agent_heartbeat_buckets"("hour_bucket");

-- CreateIndex
CREATE UNIQUE INDEX "agent_heartbeat_buckets_device_id_hour_bucket_key" ON "agent_heartbeat_buckets"("device_id", "hour_bucket");

-- CreateIndex
CREATE INDEX "agent_devices_last_patch_at_idx" ON "agent_devices"("last_patch_at");

-- AddForeignKey
ALTER TABLE "agent_device_volumes" ADD CONSTRAINT "agent_device_volumes_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "agent_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_device_patches" ADD CONSTRAINT "agent_device_patches_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "agent_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_device_changes" ADD CONSTRAINT "agent_device_changes_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "agent_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_heartbeat_buckets" ADD CONSTRAINT "agent_heartbeat_buckets_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "agent_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
