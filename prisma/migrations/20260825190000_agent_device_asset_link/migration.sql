-- AlterEnum
ALTER TYPE "AgentFlagKind" ADD VALUE 'spec_ram_mismatch';

-- AlterTable
ALTER TABLE "agent_devices" ADD COLUMN     "asset_id" INTEGER,
ADD COLUMN     "asset_linked_via" VARCHAR(20);

-- CreateIndex
CREATE UNIQUE INDEX "agent_devices_asset_id_key" ON "agent_devices"("asset_id");

-- AddForeignKey
ALTER TABLE "agent_devices" ADD CONSTRAINT "agent_devices_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
