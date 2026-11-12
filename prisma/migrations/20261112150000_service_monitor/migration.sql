-- Service monitor + domain register (/network/monitor) - logic in src/lib/monitor/monitor.pure.ts
-- CreateTable
CREATE TABLE "monitor_services" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "check_type" VARCHAR(10) NOT NULL DEFAULT 'http',
    "target" VARCHAR(300) NOT NULL,
    "slow_ms" INTEGER NOT NULL DEFAULT 3000,
    "contract_id" INTEGER,
    "domain_id" INTEGER,
    "note" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "paused_until" TIMESTAMP(3),
    "pause_reason" VARCHAR(200),
    "status" VARCHAR(10) NOT NULL DEFAULT 'unknown',
    "status_since" TIMESTAMP(3),
    "fail_streak" INTEGER NOT NULL DEFAULT 0,
    "fail_since" TIMESTAMP(3),
    "last_checked_at" TIMESTAMP(3),
    "last_ms" INTEGER,
    "last_http_status" INTEGER,
    "last_error" VARCHAR(300),
    "ssl_not_before" TIMESTAMP(3),
    "ssl_not_after" TIMESTAMP(3),
    "ssl_issuer" VARCHAR(200),
    "ssl_subject" VARCHAR(300),
    "ssl_errors" VARCHAR(120),
    "ssl_checked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "monitor_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "monitor_checks" (
    "id" SERIAL NOT NULL,
    "service_id" INTEGER NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "result" VARCHAR(10) NOT NULL,
    "ms" INTEGER,
    "http_status" INTEGER,
    "error" VARCHAR(300),

    CONSTRAINT "monitor_checks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "monitor_incidents" (
    "id" SERIAL NOT NULL,
    "service_id" INTEGER NOT NULL,
    "kind" VARCHAR(10) NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL,
    "ended_at" TIMESTAMP(3),
    "detail" VARCHAR(300),

    CONSTRAINT "monitor_incidents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "monitor_domains" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(253) NOT NULL,
    "vendor_id" INTEGER,
    "registered_at" DATE,
    "expires_at" DATE NOT NULL,
    "price" DECIMAL(12,2),
    "billing_cycle" VARCHAR(20),
    "auto_renew" BOOLEAN NOT NULL DEFAULT false,
    "nameservers" VARCHAR(300),
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "monitor_domains_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "monitor_services_status_idx" ON "monitor_services"("status");

-- CreateIndex
CREATE INDEX "monitor_checks_service_id_at_idx" ON "monitor_checks"("service_id", "at");

-- CreateIndex
CREATE INDEX "monitor_checks_at_idx" ON "monitor_checks"("at");

-- CreateIndex
CREATE INDEX "monitor_incidents_service_id_started_at_idx" ON "monitor_incidents"("service_id", "started_at");

-- CreateIndex
CREATE UNIQUE INDEX "monitor_domains_name_key" ON "monitor_domains"("name");

-- CreateIndex
CREATE INDEX "monitor_domains_expires_at_idx" ON "monitor_domains"("expires_at");

-- AddForeignKey
ALTER TABLE "monitor_services" ADD CONSTRAINT "monitor_services_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monitor_services" ADD CONSTRAINT "monitor_services_domain_id_fkey" FOREIGN KEY ("domain_id") REFERENCES "monitor_domains"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monitor_checks" ADD CONSTRAINT "monitor_checks_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "monitor_services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monitor_incidents" ADD CONSTRAINT "monitor_incidents_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "monitor_services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monitor_domains" ADD CONSTRAINT "monitor_domains_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

