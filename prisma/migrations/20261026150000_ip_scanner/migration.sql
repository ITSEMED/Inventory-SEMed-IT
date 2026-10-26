-- IP scanner (/tools/ip-scanner) - src/lib/ip-scanner/
ALTER TABLE "agent_devices" ADD COLUMN "is_network_scanner" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "agent_devices" ADD COLUMN "scan_requested_at" TIMESTAMP(3);
ALTER TABLE "agent_devices" ADD COLUMN "scan_dispatched_at" TIMESTAMP(3);
-- only one scanner device at a time (Prisma cannot express a partial unique index; prod only uses migrate deploy)
CREATE UNIQUE INDEX "uq_agent_devices_one_scanner" ON "agent_devices" ("is_network_scanner") WHERE "is_network_scanner";

CREATE TABLE "ip_scan_hosts" (
    "id" SERIAL NOT NULL,
    "vlan_id" INTEGER NOT NULL,
    "mac" VARCHAR(17) NOT NULL,
    "ip" VARCHAR(15),
    "prev_ip" VARCHAR(15),
    "ip_changed_at" TIMESTAMP(3),
    "hostname" VARCHAR(150),
    "sources" TEXT[],
    "open_ports" INTEGER[],
    "alive" BOOLEAN NOT NULL DEFAULT false,
    "is_random_mac" BOOLEAN NOT NULL DEFAULT false,
    "first_seen_at" TIMESTAMP(3) NOT NULL,
    "last_seen_at" TIMESTAMP(3) NOT NULL,
    "missed_scans" INTEGER NOT NULL DEFAULT 0,
    "seen_count" INTEGER NOT NULL DEFAULT 1,
    "label" VARCHAR(100),
    "label_by" VARCHAR(255),
    "label_at" TIMESTAMP(3),
    CONSTRAINT "ip_scan_hosts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ip_scan_hosts_vlan_id_mac_key" ON "ip_scan_hosts"("vlan_id", "mac");
CREATE INDEX "ip_scan_hosts_vlan_id_ip_idx" ON "ip_scan_hosts"("vlan_id", "ip");
CREATE INDEX "ip_scan_hosts_last_seen_at_idx" ON "ip_scan_hosts"("last_seen_at");

CREATE TABLE "ip_scan_vlan_states" (
    "vlan_id" INTEGER NOT NULL,
    "last_attempt_at" TIMESTAMP(3),
    "last_success_at" TIMESTAMP(3),
    "last_error" VARCHAR(255),
    "success_count" INTEGER NOT NULL DEFAULT 0,
    "last_host_count" INTEGER,
    "last_duration_ms" INTEGER,
    "suspect_low" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "ip_scan_vlan_states_pkey" PRIMARY KEY ("vlan_id")
);
