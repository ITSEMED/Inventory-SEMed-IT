-- ผูกโดเมนกับทะเบียนสัญญา (ค่าจดโดเมนเป็นสัญญาแยกต่อผู้รับจด)
ALTER TABLE "monitor_domains" ADD COLUMN "contract_id" INTEGER;
CREATE INDEX "monitor_domains_contract_id_idx" ON "monitor_domains"("contract_id");
ALTER TABLE "monitor_domains" ADD CONSTRAINT "monitor_domains_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
