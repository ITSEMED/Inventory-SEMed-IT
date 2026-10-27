-- WiFi networks per branch (/network/wifi) - password encrypted by src/lib/crypto.ts
CREATE TABLE "wifi_networks" (
    "id" SERIAL NOT NULL,
    "site_id" INTEGER NOT NULL,
    "ssid" VARCHAR(64) NOT NULL,
    "security" VARCHAR(10) NOT NULL DEFAULT 'WPA2',
    "password_enc" TEXT,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "is_guest" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT,
    "password_changed_at" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "wifi_networks_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "wifi_networks_site_id_ssid_key" ON "wifi_networks"("site_id", "ssid");
ALTER TABLE "wifi_networks" ADD CONSTRAINT "wifi_networks_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
