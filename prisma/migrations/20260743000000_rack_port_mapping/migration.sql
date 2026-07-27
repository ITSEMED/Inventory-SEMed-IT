-- CreateEnum
CREATE TYPE "NetworkPortStatus" AS ENUM ('empty', 'in_use', 'faulty');

-- CreateTable
CREATE TABLE "racks" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "site_id" INTEGER NOT NULL,
    "floor_plan_id" INTEGER,
    "total_u" INTEGER NOT NULL DEFAULT 42,
    "location" VARCHAR(200),
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "racks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rack_devices" (
    "id" SERIAL NOT NULL,
    "rack_id" INTEGER NOT NULL,
    "asset_id" INTEGER NOT NULL,
    "start_u" INTEGER NOT NULL,
    "height_u" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "rack_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "network_ports" (
    "id" SERIAL NOT NULL,
    "switch_asset_id" INTEGER NOT NULL,
    "port_number" INTEGER NOT NULL,
    "label" VARCHAR(60),
    "wall_jack" VARCHAR(60),
    "room_label" VARCHAR(100),
    "connected_asset_id" INTEGER,
    "status" "NetworkPortStatus" NOT NULL DEFAULT 'empty',
    "notes" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "network_ports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "rack_devices_asset_id_idx" ON "rack_devices"("asset_id");

-- CreateIndex
CREATE UNIQUE INDEX "rack_devices_rack_id_asset_id_key" ON "rack_devices"("rack_id", "asset_id");

-- CreateIndex
CREATE UNIQUE INDEX "network_ports_switch_asset_id_port_number_key" ON "network_ports"("switch_asset_id", "port_number");

-- AddForeignKey
ALTER TABLE "racks" ADD CONSTRAINT "racks_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "racks" ADD CONSTRAINT "racks_floor_plan_id_fkey" FOREIGN KEY ("floor_plan_id") REFERENCES "floor_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rack_devices" ADD CONSTRAINT "rack_devices_rack_id_fkey" FOREIGN KEY ("rack_id") REFERENCES "racks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rack_devices" ADD CONSTRAINT "rack_devices_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "network_ports" ADD CONSTRAINT "network_ports_switch_asset_id_fkey" FOREIGN KEY ("switch_asset_id") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "network_ports" ADD CONSTRAINT "network_ports_connected_asset_id_fkey" FOREIGN KEY ("connected_asset_id") REFERENCES "assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
