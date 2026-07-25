-- ผูกการเปลี่ยนแบต/หมึกกับใบซ่อม (ออปชัน ไม่บังคับ)
ALTER TABLE "ups_battery_replacements" ADD COLUMN "repair_ticket_id" INTEGER;
ALTER TABLE "printer_toner_replacements" ADD COLUMN "repair_ticket_id" INTEGER;
CREATE INDEX "ups_battery_replacements_repair_ticket_id_idx" ON "ups_battery_replacements"("repair_ticket_id");
CREATE INDEX "printer_toner_replacements_repair_ticket_id_idx" ON "printer_toner_replacements"("repair_ticket_id");
ALTER TABLE "ups_battery_replacements" ADD CONSTRAINT "ups_battery_replacements_repair_ticket_id_fkey" FOREIGN KEY ("repair_ticket_id") REFERENCES "repair_tickets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "printer_toner_replacements" ADD CONSTRAINT "printer_toner_replacements_repair_ticket_id_fkey" FOREIGN KEY ("repair_ticket_id") REFERENCES "repair_tickets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
