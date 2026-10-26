-- IP scanner for every branch (one scanner per branch) - src/lib/ip-scanner/vlans.ts (netsForScanner)
-- scan_site_id: the branch this scanner covers (frozen when assigned, so moving the PC's asset record does not move its history)
-- scan_prefix: first 3 octets of the branch LAN, taken from the scanner's own IP; NULL = hospital scanner (VLAN 1/20/100)
ALTER TABLE "agent_devices" ADD COLUMN "scan_site_id" INTEGER;
ALTER TABLE "agent_devices" ADD COLUMN "scan_prefix" VARCHAR(11);

-- the current (hospital) scanner keeps working unchanged
UPDATE "agent_devices" SET "scan_site_id" = (SELECT "id" FROM "sites" WHERE "code" = 'HOSPITAL')
WHERE "is_network_scanner";

-- was: only one scanner in the whole system -> now one scanner per branch
DROP INDEX IF EXISTS "uq_agent_devices_one_scanner";
CREATE UNIQUE INDEX "uq_agent_devices_one_scanner_per_site" ON "agent_devices" ("scan_site_id") WHERE "is_network_scanner";
