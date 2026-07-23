-- Data fix: ปี พ.ศ. ถูกเก็บเป็น ค.ศ. (เช่น asset 13004 warranty 2571 → แสดง 3114)
-- ทั้งโปรเจกต์ไม่มีการแปลง BE→CE (-543) ตอนบันทึก แต่ display (th-TH) +543 เสมอ
-- คำสั่งนี้ลบ 543 ปีเฉพาะแถวที่ปี >= 2400 (พ.ศ. หลุดมา) — idempotent, ไม่แตะแถว ค.ศ. ที่ถูกต้อง
DO $$
DECLARE
  n bigint;
  total bigint := 0;
BEGIN
  -- assets
  UPDATE "assets" SET assigned_date = assigned_date - INTERVAL '543 years' WHERE assigned_date IS NOT NULL AND EXTRACT(YEAR FROM assigned_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'assets.assigned_date: %', n; total := total + n;
  UPDATE "assets" SET date_added = date_added - INTERVAL '543 years' WHERE date_added IS NOT NULL AND EXTRACT(YEAR FROM date_added) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'assets.date_added: %', n; total := total + n;
  UPDATE "assets" SET warranty_end = warranty_end - INTERVAL '543 years' WHERE warranty_end IS NOT NULL AND EXTRACT(YEAR FROM warranty_end) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'assets.warranty_end: %', n; total := total + n;

  -- asset_computer_specs
  UPDATE "asset_computer_specs" SET ups_battery_exp = ups_battery_exp - INTERVAL '543 years' WHERE ups_battery_exp IS NOT NULL AND EXTRACT(YEAR FROM ups_battery_exp) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'asset_computer_specs.ups_battery_exp: %', n; total := total + n;

  -- asset_ups_details
  UPDATE "asset_ups_details" SET last_battery_change_date = last_battery_change_date - INTERVAL '543 years' WHERE last_battery_change_date IS NOT NULL AND EXTRACT(YEAR FROM last_battery_change_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'asset_ups_details.last_battery_change_date: %', n; total := total + n;
  UPDATE "asset_ups_details" SET next_battery_change_date = next_battery_change_date - INTERVAL '543 years' WHERE next_battery_change_date IS NOT NULL AND EXTRACT(YEAR FROM next_battery_change_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'asset_ups_details.next_battery_change_date: %', n; total := total + n;

  -- ups_battery_replacements
  UPDATE "ups_battery_replacements" SET replaced_date = replaced_date - INTERVAL '543 years' WHERE replaced_date IS NOT NULL AND EXTRACT(YEAR FROM replaced_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'ups_battery_replacements.replaced_date: %', n; total := total + n;
  UPDATE "ups_battery_replacements" SET next_due_date = next_due_date - INTERVAL '543 years' WHERE next_due_date IS NOT NULL AND EXTRACT(YEAR FROM next_due_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'ups_battery_replacements.next_due_date: %', n; total := total + n;

  -- asset_components
  UPDATE "asset_components" SET purchase_date = purchase_date - INTERVAL '543 years' WHERE purchase_date IS NOT NULL AND EXTRACT(YEAR FROM purchase_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'asset_components.purchase_date: %', n; total := total + n;
  UPDATE "asset_components" SET warranty_end = warranty_end - INTERVAL '543 years' WHERE warranty_end IS NOT NULL AND EXTRACT(YEAR FROM warranty_end) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'asset_components.warranty_end: %', n; total := total + n;
  UPDATE "asset_components" SET installed_date = installed_date - INTERVAL '543 years' WHERE installed_date IS NOT NULL AND EXTRACT(YEAR FROM installed_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'asset_components.installed_date: %', n; total := total + n;
  UPDATE "asset_components" SET removed_date = removed_date - INTERVAL '543 years' WHERE removed_date IS NOT NULL AND EXTRACT(YEAR FROM removed_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'asset_components.removed_date: %', n; total := total + n;

  -- asset_mobile_details
  UPDATE "asset_mobile_details" SET sim_expiry = sim_expiry - INTERVAL '543 years' WHERE sim_expiry IS NOT NULL AND EXTRACT(YEAR FROM sim_expiry) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'asset_mobile_details.sim_expiry: %', n; total := total + n;

  -- asset_network_details
  UPDATE "asset_network_details" SET sim_renewal_date = sim_renewal_date - INTERVAL '543 years' WHERE sim_renewal_date IS NOT NULL AND EXTRACT(YEAR FROM sim_renewal_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'asset_network_details.sim_renewal_date: %', n; total := total + n;
  UPDATE "asset_network_details" SET isp_contract_end = isp_contract_end - INTERVAL '543 years' WHERE isp_contract_end IS NOT NULL AND EXTRACT(YEAR FROM isp_contract_end) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'asset_network_details.isp_contract_end: %', n; total := total + n;

  -- asset_movements
  UPDATE "asset_movements" SET movement_date = movement_date - INTERVAL '543 years' WHERE movement_date IS NOT NULL AND EXTRACT(YEAR FROM movement_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'asset_movements.movement_date: %', n; total := total + n;

  -- repair_tickets
  UPDATE "repair_tickets" SET sent_date = sent_date - INTERVAL '543 years' WHERE sent_date IS NOT NULL AND EXTRACT(YEAR FROM sent_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'repair_tickets.sent_date: %', n; total := total + n;
  UPDATE "repair_tickets" SET expected_return = expected_return - INTERVAL '543 years' WHERE expected_return IS NOT NULL AND EXTRACT(YEAR FROM expected_return) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'repair_tickets.expected_return: %', n; total := total + n;
  UPDATE "repair_tickets" SET returned_date = returned_date - INTERVAL '543 years' WHERE returned_date IS NOT NULL AND EXTRACT(YEAR FROM returned_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'repair_tickets.returned_date: %', n; total := total + n;

  -- repair_requests
  UPDATE "repair_requests" SET incident_date = incident_date - INTERVAL '543 years' WHERE incident_date IS NOT NULL AND EXTRACT(YEAR FROM incident_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'repair_requests.incident_date: %', n; total := total + n;

  -- procurement_requests
  UPDATE "procurement_requests" SET needed_by_date = needed_by_date - INTERVAL '543 years' WHERE needed_by_date IS NOT NULL AND EXTRACT(YEAR FROM needed_by_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'procurement_requests.needed_by_date: %', n; total := total + n;

  -- asset_inspections
  UPDATE "asset_inspections" SET inspection_date = inspection_date - INTERVAL '543 years' WHERE inspection_date IS NOT NULL AND EXTRACT(YEAR FROM inspection_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'asset_inspections.inspection_date: %', n; total := total + n;

  -- pm_batches
  UPDATE "pm_batches" SET scheduled_date = scheduled_date - INTERVAL '543 years' WHERE scheduled_date IS NOT NULL AND EXTRACT(YEAR FROM scheduled_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'pm_batches.scheduled_date: %', n; total := total + n;

  -- pm_schedules
  UPDATE "pm_schedules" SET due_date = due_date - INTERVAL '543 years' WHERE due_date IS NOT NULL AND EXTRACT(YEAR FROM due_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'pm_schedules.due_date: %', n; total := total + n;
  UPDATE "pm_schedules" SET completed_date = completed_date - INTERVAL '543 years' WHERE completed_date IS NOT NULL AND EXTRACT(YEAR FROM completed_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'pm_schedules.completed_date: %', n; total := total + n;

  -- alert_notifications
  UPDATE "alert_notifications" SET alert_date = alert_date - INTERVAL '543 years' WHERE alert_date IS NOT NULL AND EXTRACT(YEAR FROM alert_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'alert_notifications.alert_date: %', n; total := total + n;
  UPDATE "alert_notifications" SET expiry_date = expiry_date - INTERVAL '543 years' WHERE expiry_date IS NOT NULL AND EXTRACT(YEAR FROM expiry_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'alert_notifications.expiry_date: %', n; total := total + n;

  -- software_licenses
  UPDATE "software_licenses" SET expiry_date = expiry_date - INTERVAL '543 years' WHERE expiry_date IS NOT NULL AND EXTRACT(YEAR FROM expiry_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'software_licenses.expiry_date: %', n; total := total + n;
  UPDATE "software_licenses" SET purchase_date = purchase_date - INTERVAL '543 years' WHERE purchase_date IS NOT NULL AND EXTRACT(YEAR FROM purchase_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'software_licenses.purchase_date: %', n; total := total + n;

  -- license_installations
  UPDATE "license_installations" SET installed_at = installed_at - INTERVAL '543 years' WHERE installed_at IS NOT NULL AND EXTRACT(YEAR FROM installed_at) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'license_installations.installed_at: %', n; total := total + n;

  -- stock_transactions
  UPDATE "stock_transactions" SET txn_date = txn_date - INTERVAL '543 years' WHERE txn_date IS NOT NULL AND EXTRACT(YEAR FROM txn_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'stock_transactions.txn_date: %', n; total := total + n;

  -- expenses
  UPDATE "expenses" SET date = date - INTERVAL '543 years' WHERE date IS NOT NULL AND EXTRACT(YEAR FROM date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'expenses.date: %', n; total := total + n;

  -- budget_projects
  UPDATE "budget_projects" SET start_date = start_date - INTERVAL '543 years' WHERE start_date IS NOT NULL AND EXTRACT(YEAR FROM start_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'budget_projects.start_date: %', n; total := total + n;
  UPDATE "budget_projects" SET end_date = end_date - INTERVAL '543 years' WHERE end_date IS NOT NULL AND EXTRACT(YEAR FROM end_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'budget_projects.end_date: %', n; total := total + n;

  RAISE NOTICE 'TOTAL date cells fixed: %', total;
END $$;
