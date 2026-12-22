-- ควบคุมแท็บเล็ตระยะไกล (FCM) — ผูกกับ Asset หมวด 07 · เบิก-คืนใช้ AssetLoan เดิม ไม่สร้างตารางซ้ำ

CREATE TABLE "asset_tablet_devices" (
    "asset_id" INTEGER NOT NULL,
    "serial_number" VARCHAR(100) NOT NULL,
    "fcm_token" TEXT,
    "last_checkin_at" TIMESTAMP(3),
    "last_location" VARCHAR(200),
    "battery_level" INTEGER,
    "agent_version" VARCHAR(50),
    "last_command_result" TEXT,
    "camera_disabled" BOOLEAN,
    "wifi_disabled" BOOLEAN,
    "bluetooth_disabled" BOOLEAN,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "asset_tablet_devices_pkey" PRIMARY KEY ("asset_id")
);

CREATE UNIQUE INDEX "asset_tablet_devices_serial_number_key" ON "asset_tablet_devices"("serial_number");

ALTER TABLE "asset_tablet_devices" ADD CONSTRAINT "asset_tablet_devices_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "tablet_command_logs" (
    "id" SERIAL NOT NULL,
    "asset_id" INTEGER NOT NULL,
    "command" VARCHAR(50) NOT NULL,
    "params" JSONB,
    "sent_by_email" VARCHAR(120),
    "status" VARCHAR(10) NOT NULL,
    "result" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tablet_command_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "tablet_command_logs_asset_id_created_at_idx" ON "tablet_command_logs"("asset_id", "created_at");

ALTER TABLE "tablet_command_logs" ADD CONSTRAINT "tablet_command_logs_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
