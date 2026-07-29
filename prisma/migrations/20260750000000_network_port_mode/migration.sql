-- CreateEnum
CREATE TYPE "NetworkPortMode" AS ENUM ('access', 'trunk', 'uplink', 'other');

-- AlterTable
ALTER TABLE "network_ports" ADD COLUMN     "port_mode" "NetworkPortMode",
ADD COLUMN     "vlan_ids" VARCHAR(100);
