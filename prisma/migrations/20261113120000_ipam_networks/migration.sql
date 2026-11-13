-- IPAM: วงที่ตั้งเองของแต่ละสาขา + IP ที่กรอกเองว่าใช้ทำอะไร (/network/ipam)
CREATE TABLE "ipam_networks" (
    "id" SERIAL NOT NULL,
    "site_id" INTEGER NOT NULL,
    "prefix" VARCHAR(11) NOT NULL,
    "name" VARCHAR(100),
    "vlan" INTEGER,
    "gateway_octet" INTEGER NOT NULL DEFAULT 1,
    "dhcp_from" INTEGER,
    "dhcp_to" INTEGER,
    "note" VARCHAR(255),
    "created_by" VARCHAR(255),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ipam_networks_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ipam_networks_site_id_prefix_key" ON "ipam_networks"("site_id", "prefix");
ALTER TABLE "ipam_networks" ADD CONSTRAINT "ipam_networks_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "ipam_reservations" (
    "id" SERIAL NOT NULL,
    "network_id" INTEGER NOT NULL,
    "octet" INTEGER NOT NULL,
    "purpose" VARCHAR(200) NOT NULL,
    "mac" VARCHAR(17),
    "location" VARCHAR(150),
    "note" VARCHAR(255),
    "created_by" VARCHAR(255),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ipam_reservations_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ipam_reservations_network_id_octet_key" ON "ipam_reservations"("network_id", "octet");
ALTER TABLE "ipam_reservations" ADD CONSTRAINT "ipam_reservations_network_id_fkey" FOREIGN KEY ("network_id") REFERENCES "ipam_networks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- วงตั้งต้นของโรงพยาบาล = 3 วงที่หน้าสแกน IP ดูแลอยู่ (src/lib/ip-scanner/vlans.ts SCAN_VLANS)
INSERT INTO "ipam_networks" ("site_id", "prefix", "name", "vlan", "gateway_octet", "updated_at")
SELECT s."id", v.prefix, v.name, v.vlan, 1, CURRENT_TIMESTAMP
FROM "sites" s
CROSS JOIN (VALUES ('192.168.1', 'พนักงาน', 1), ('192.168.20', 'Wi-Fi แขก', 20), ('192.168.100', 'IP Phone', 100)) AS v(prefix, name, vlan)
WHERE s."code" = 'HOSPITAL'
ON CONFLICT DO NOTHING;
