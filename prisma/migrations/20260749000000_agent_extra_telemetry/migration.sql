-- AlterEnum
ALTER TYPE "AgentChangeKind" ADD VALUE 'security_local_admin';
ALTER TYPE "AgentChangeKind" ADD VALUE 'security_secure_boot';
ALTER TYPE "AgentChangeKind" ADD VALUE 'security_bitlocker';

-- AlterTable
ALTER TABLE "agent_devices" ADD COLUMN     "battery_health_percent" INTEGER,
ADD COLUMN     "battery_present" BOOLEAN,
ADD COLUMN     "bitlocker_status" VARCHAR(30),
ADD COLUMN     "chassis_type" VARCHAR(30),
ADD COLUMN     "defender_enabled" BOOLEAN,
ADD COLUMN     "defender_up_to_date" BOOLEAN,
ADD COLUMN     "dhcp_enabled" BOOLEAN,
ADD COLUMN     "firewall_enabled" BOOLEAN,
ADD COLUMN     "last_boot_at" TIMESTAMP(3),
ADD COLUMN     "mac_address" VARCHAR(20),
ADD COLUMN     "net_speed_mbps" INTEGER,
ADD COLUMN     "pending_reboot" BOOLEAN,
ADD COLUMN     "secure_boot_enabled" BOOLEAN,
ADD COLUMN     "tpm_enabled" BOOLEAN,
ADD COLUMN     "tpm_present" BOOLEAN,
ADD COLUMN     "tpm_version" VARCHAR(30);

-- CreateTable
CREATE TABLE "agent_device_monitors" (
    "id" SERIAL NOT NULL,
    "device_id" INTEGER NOT NULL,
    "manufacturer" VARCHAR(100),
    "model" VARCHAR(100),
    "serial_no" VARCHAR(100),

    CONSTRAINT "agent_device_monitors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_device_local_admins" (
    "id" SERIAL NOT NULL,
    "device_id" INTEGER NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "source" VARCHAR(30),

    CONSTRAINT "agent_device_local_admins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_device_autostarts" (
    "id" SERIAL NOT NULL,
    "device_id" INTEGER NOT NULL,
    "name" VARCHAR(150),
    "command" VARCHAR(500),
    "location" VARCHAR(100),

    CONSTRAINT "agent_device_autostarts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "agent_device_monitors_device_id_idx" ON "agent_device_monitors"("device_id");

-- CreateIndex
CREATE INDEX "agent_device_local_admins_device_id_idx" ON "agent_device_local_admins"("device_id");

-- CreateIndex
CREATE INDEX "agent_device_autostarts_device_id_idx" ON "agent_device_autostarts"("device_id");

-- AddForeignKey
ALTER TABLE "agent_device_monitors" ADD CONSTRAINT "agent_device_monitors_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "agent_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_device_local_admins" ADD CONSTRAINT "agent_device_local_admins_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "agent_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_device_autostarts" ADD CONSTRAINT "agent_device_autostarts_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "agent_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
