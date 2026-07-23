CREATE TABLE "ups_batteries" (
  "id" SERIAL PRIMARY KEY,
  "replacement_id" INTEGER NOT NULL,
  "asset_id" INTEGER NOT NULL,
  "slot" INTEGER,
  "serial_no" VARCHAR(100),
  "brand" VARCHAR(100),
  "warranty_end" DATE,
  "installed_date" DATE NOT NULL DEFAULT CURRENT_DATE,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ups_batteries_replacement_id_fkey" FOREIGN KEY ("replacement_id") REFERENCES "ups_battery_replacements"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ups_batteries_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ups_batteries_replacement_id_idx" ON "ups_batteries"("replacement_id");
CREATE INDEX "ups_batteries_asset_id_idx" ON "ups_batteries"("asset_id");
