/**
 * Restore the DB to a snapshot taken by snapshot.ts, or to a real daily backup
 * produced by src/lib/backup.ts (createBackup()) and stored in the "db-backups"
 * Supabase Storage bucket.
 * DESTRUCTIVE: wipes ALL current data and rebuilds from the snapshot file.
 * Always takes a safety snapshot of the current state first.
 *
 *   tsx prisma/restore-snapshot.ts <snapshot-file.json> --confirm
 *   tsx prisma/restore-snapshot.ts --bucket-file <name-in-db-backups-bucket> --confirm
 *
 * Without --confirm it only prints what WOULD happen (dry run).
 */
import { PrismaClient } from "@prisma/client";
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { join } from "path";

// เดินสาย client เองแบบเบาๆ แทนการ import src/lib/supabase/admin.ts / src/lib/backup.ts
// (ทั้งสองไฟล์ขึ้นต้นด้วย `import "server-only"` ซึ่งเป็น virtual package ที่ resolve ได้เฉพาะตอน
// build ผ่าน Next.js เท่านั้น — สคริปต์นี้รันตรงผ่าน tsx นอก Next จึงต้อง import ไม่ได้เด็ดขาด)
const BACKUP_BUCKET = "db-backups"; // ต้องตรงกับ src/lib/backup.ts เสมอ
function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

const prisma = new PrismaClient({
  datasourceUrl: process.env.DIRECT_URL ?? process.env.DATABASE_URL,
});

const bucketFlagIndex = process.argv.indexOf("--bucket-file");
const bucketFileArg = bucketFlagIndex !== -1 ? process.argv[bucketFlagIndex + 1] : null;
const fileArg = bucketFileArg ? null : process.argv[2];
const confirmed = process.argv.includes("--confirm");

if (!fileArg && !bucketFileArg) {
  console.error("❌ ต้องระบุไฟล์: tsx prisma/restore-snapshot.ts <file.json> --confirm");
  console.error("   หรืออ่านจาก bucket จริง: tsx prisma/restore-snapshot.ts --bucket-file <name> --confirm");
  process.exit(1);
}

/**
 * Insert order: parents before children (matches src/lib/backup.ts collectAllTables()'s
 * table list + order exactly, so restoring from either a snapshot.ts dump OR a real
 * createBackup() daily backup file wipes+restores the SAME set of tables — no silent gaps.
 * Delete = reverse of this.
 */
const INSERT_ORDER = [
  "sites", "vendors", "assetCategories", "notifyLogs", "appSettings", "ticketFields", "budgetCategories",
  "departments",
  // ยกเครื่องโมดูล vendor/contract (2569-09-23) — vendorContacts ต้องมาหลัง vendors (FK vendor_id)
  // contracts ต้องมาหลัง vendors+sites (FK vendor_id/site_id ทั้งคู่ nullable) ทั้งสองมาก่อนได้แล้วจากบรรทัดบน
  "vendorContacts", "contracts",
  // ⚠️ ตารางที่เพิ่มเข้ามาทีหลัง (โมดูล KPI 2569-09-02 + งานสั่งทำ HIS/CRM/กราฟิก 2569-09-04) —
  // ก่อนหน้านี้มีอยู่ใน src/lib/backup.ts (createBackup ดั๊มพ์ไปแล้ว) แต่ไม่เคยถูกเพิ่มที่นี่ ทำให้
  // restore จาก backup จริงจะข้ามตารางเหล่านี้เงียบๆ (แค่เตือนใน console ผ่าน missingKeys ด้านล่าง
  // ไม่ throw) — requestStreams ต้องมาก่อน repairRequests เพราะ repair_requests.stream_id อ้างถึง
  // FK นี้ (NOT NULL) ส่วน kpi* ไม่มี FK ไปที่ตารางไหนนอกกลุ่มตัวเอง วางไว้ตรงนี้เพื่อกลุ่มให้อ่านง่าย
  "requestStreams", "kpiMetrics", "kpiMetricInputs", "kpiEntries", "kpiPeriodNotes", "kpiPeriodLocks",
  "kpiFormTemplates", "kpiFormFieldPlacements", "kpiPrintArchives", "orgHolidays",
  "categoryCustomFields", "categoryFieldDefs", "employees", "appUsers",
  // คลังไอเดียปรับปรุงพัฒนาระบบ (T-K/#40) — ต้องมาหลัง employees/departments (FK ผู้เสนอ/แผนก) และ
  // ก่อน budgetProjects เสมอ (budget_projects.idea_id อ้างถึง FK นี้แบบ nullable — ยกเป็นโครงการได้)
  "improvementIdeas", "ideaSupporters",
  // บทบาท (ADR 0021) — roles ก่อน roleCapabilities/userRoleAssignments (FK role_id) และ userRoleAssignments ต้องหลัง appUsers
  "roles", "roleCapabilities", "userRoleAssignments",
  // ExternalApiCall อ้าง ExternalApiKey (FK nullable) — key ต้องมาก่อน
  "externalApiKeys", "externalApiCalls",
  "budgetPlans",
  // ต้องมาหลัง budgetPlans (FK plan_id) — เพิ่มพร้อม preparedBy/reviewedBy ของ BudgetPlan
  // (wayfinder ticket #13, เอกสารการเงินหลังอนุมัติ)
  "budgetPlanChangeRequests", "budgetProjects",
  // ตารางลูกของโครงการงบประมาณ — เดิมมีแค่ budgetProjects (ตัวแม่) ตัวลูกทั้ง 4 ไม่เคยอยู่ในนี้เลย
  // (พบตอน audit โมดูลนี้ 2569-09-05) budgetProjectActivities ต้องมาก่อน budgetProjectWeeks เพราะ
  // budget_project_weeks.activity_id อ้างถึง FK นี้ (NOT NULL) — issues/changeRequests ผูกกับ
  // budgetProjects ตรง ไม่ต้องเรียงกับกันเอง
  "budgetProjectActivities", "budgetProjectWeeks", "budgetProjectIssues", "budgetProjectChangeRequests",
  "budgetProjectAttachments",
  "assets", "assetComputerSpecs", "assetUpsDetails", "assetMobileDetails", "assetNetworkDetails", "assetPhoneDetails",
  "assetTvDetails", "assetPrinterDetails", "assetComponents", "assetMovements", "movementAttachments",
  // contractAssets/contractAttachments ต้องมาหลัง assets (FK asset_id) และ contracts (FK contract_id ข้างบน)
  "contractAssets", "contractAttachments",
  "repairTickets", "repairComments", "repairAttachments", "upsBatteryReplacements", "upsBatteries", "printerTonerReplacements",
  "assetDisposals", "assetProblemNotes", "maintenanceVisits", "maintenanceVisitRounds", "maintenanceSigners", "maintenanceAttachments", "maintenanceParts",
  "assetAttachments", "assetInspections", "pmChecklistTemplates", "pmChecklistTemplateItems", "pmBatches", "pmSchedules", "pmChecklistItems", "pmChecklistItemEvents",
  "stockItems", "stockTransactions", "alertNotifications", "softwareLicenses", "licenseKeys",
  "repairRequests", "procurementRequests", "procurementRequestItems", "floorPlans", "floorRooms", "devicePlacements", "floorDesks", "floorProps", "floorOpenings", "floorPartitions", "campusProps",
  "budgetLines", "expenses", "auditLogs",
  "accessSystemOptions", "accessSystemOptionVariants", "accessApprovalTemplates", "accessApprovalTemplateSteps",
  "accessProvisionTaskTemplates", "accessRequests",
  "accessRequestSystems", "accessRequestAccounts", "accessRequestSteps", "accessApprovalTokens",
  "accessProvisionTasks", "lineLinkCodes", "accessFormTemplates", "accessFormFieldPlacements",
  // ต้องมาหลัง repairRequests/repairTickets/vendors (FK) และ departments (FK ของ designRequests)
  "systemIncidents", "designRequests", "designRequestPauses",
  // rcaCases อ้าง assets/repairTickets/repairRequests/systemIncidents/assetProblemNotes (nullable) ต้องมาหลังทั้งหมด
  // และอ้างตัวเอง (parentCaseId) — snapshot เรียงตาม id อยู่แล้ว เรื่องแม่เกิดก่อนเรื่องลูกเสมอ
  "rcaCases", "capaActions", "capaAttachments", "fmeaItems",
  // เครื่องมือเปรียบเทียบราคา: หัวใบ → รายการ/ใบเสนอราคา (อ้างหัวใบ) → บรรทัดราคา (อ้างทั้งรายการและใบเสนอราคา) → ไฟล์แนบ (อ้างใบเสนอราคา)
  // PriceComparison.selectedQuoteId เป็น Int เปล่าไม่มี FK โดยตั้งใจ จึงไม่มีวงวนที่ต้องแพตช์หลัง insert
  "priceComparisons", "priceComparisonItems", "priceQuotes", "priceQuoteLines", "priceQuoteAttachments",
  // ติดตามสถานะ NAS — nasDevices อ้าง assets (FK nullable) ต้องมาหลัง assets · วอลุ่ม → ประวัติรายวัน
  // (nas_disks/nas_pools ไม่อยู่ที่นี่โดยตั้งใจ: ไม่ถูกลบ/ไม่ถูกเติม — ถ้า nasDevices ถูกลบ ตารางลูกหายตาม cascade แล้วรายงานรอบถัดไปสร้างใหม่)
  "nasDevices", "nasVolumes", "nasVolumeSnapshots",
] as const;

type Key = (typeof INSERT_ORDER)[number];

// Map snapshot key → prisma delegate + physical table name (for sequence reset).
// hasSeq: false = PK is not an autoincrement "id" column (composite key, string key, or
// 1:1 detail table keyed by assetId) — skip the sequence-reset step for those.
const MODELS: Record<Key, { delegate: any; table: string; hasSeq: boolean }> = {
  sites: { delegate: prisma.site, table: "sites", hasSeq: true },
  vendors: { delegate: prisma.vendor, table: "vendors", hasSeq: true },
  vendorContacts: { delegate: prisma.vendorContact, table: "vendor_contacts", hasSeq: true },
  contracts: { delegate: prisma.contract, table: "contracts", hasSeq: true },
  contractAssets: { delegate: prisma.contractAsset, table: "contract_assets", hasSeq: false },
  contractAttachments: { delegate: prisma.contractAttachment, table: "contract_attachments", hasSeq: true },
  assetCategories: { delegate: prisma.assetCategory, table: "asset_categories", hasSeq: true },
  notifyLogs: { delegate: prisma.notifyLog, table: "notify_logs", hasSeq: true },
  appSettings: { delegate: prisma.appSetting, table: "app_settings", hasSeq: false },
  ticketFields: { delegate: prisma.ticketField, table: "ticket_fields", hasSeq: true },
  budgetCategories: { delegate: prisma.budgetCategory, table: "budget_categories", hasSeq: true },
  departments: { delegate: prisma.department, table: "departments", hasSeq: true },
  requestStreams: { delegate: prisma.requestStream, table: "request_streams", hasSeq: true },
  kpiMetrics: { delegate: prisma.kpiMetric, table: "kpi_metrics", hasSeq: true },
  kpiMetricInputs: { delegate: prisma.kpiMetricInput, table: "kpi_metric_inputs", hasSeq: true },
  kpiEntries: { delegate: prisma.kpiEntry, table: "kpi_entries", hasSeq: true },
  kpiPeriodNotes: { delegate: prisma.kpiPeriodNote, table: "kpi_period_notes", hasSeq: true },
  kpiPeriodLocks: { delegate: prisma.kpiPeriodLock, table: "kpi_period_locks", hasSeq: true },
  kpiFormTemplates: { delegate: prisma.kpiFormTemplate, table: "kpi_form_templates", hasSeq: true },
  kpiFormFieldPlacements: { delegate: prisma.kpiFormFieldPlacement, table: "kpi_form_field_placements", hasSeq: true },
  kpiPrintArchives: { delegate: prisma.kpiPrintArchive, table: "kpi_print_archives", hasSeq: true },
  orgHolidays: { delegate: prisma.orgHoliday, table: "org_holidays", hasSeq: true },
  categoryCustomFields: { delegate: prisma.categoryCustomField, table: "category_custom_fields", hasSeq: true },
  categoryFieldDefs: { delegate: prisma.categoryFieldDef, table: "category_field_defs", hasSeq: true },
  employees: { delegate: prisma.employee, table: "employees", hasSeq: true },
  appUsers: { delegate: prisma.appUser, table: "app_users", hasSeq: true },
  improvementIdeas: { delegate: prisma.improvementIdea, table: "improvement_ideas", hasSeq: true },
  ideaSupporters: { delegate: prisma.ideaSupporter, table: "idea_supporters", hasSeq: true },
  roles: { delegate: prisma.role, table: "roles", hasSeq: true },
  roleCapabilities: { delegate: prisma.roleCapability, table: "role_capabilities", hasSeq: false },
  userRoleAssignments: { delegate: prisma.userRoleAssignment, table: "user_role_assignments", hasSeq: false },
  externalApiKeys: { delegate: prisma.externalApiKey, table: "external_api_keys", hasSeq: true },
  externalApiCalls: { delegate: prisma.externalApiCall, table: "external_api_calls", hasSeq: true },
  rcaCases: { delegate: prisma.rcaCase, table: "rca_cases", hasSeq: true },
  capaActions: { delegate: prisma.capaAction, table: "capa_actions", hasSeq: true },
  capaAttachments: { delegate: prisma.capaAttachment, table: "capa_attachments", hasSeq: true },
  fmeaItems: { delegate: prisma.fmeaItem, table: "fmea_items", hasSeq: true },
  priceComparisons: { delegate: prisma.priceComparison, table: "price_comparisons", hasSeq: true },
  priceComparisonItems: { delegate: prisma.priceComparisonItem, table: "price_comparison_items", hasSeq: true },
  priceQuotes: { delegate: prisma.priceQuote, table: "price_quotes", hasSeq: true },
  priceQuoteLines: { delegate: prisma.priceQuoteLine, table: "price_quote_lines", hasSeq: true },
  priceQuoteAttachments: { delegate: prisma.priceQuoteAttachment, table: "price_quote_attachments", hasSeq: true },
  budgetPlans: { delegate: prisma.budgetPlan, table: "budget_plans", hasSeq: true },
  budgetPlanChangeRequests: { delegate: prisma.budgetPlanChangeRequest, table: "budget_plan_change_requests", hasSeq: true },
  budgetProjects: { delegate: prisma.budgetProject, table: "budget_projects", hasSeq: true },
  budgetProjectActivities: { delegate: prisma.budgetProjectActivity, table: "budget_project_activities", hasSeq: true },
  budgetProjectWeeks: { delegate: prisma.budgetProjectWeek, table: "budget_project_weeks", hasSeq: true },
  budgetProjectIssues: { delegate: prisma.budgetProjectIssue, table: "budget_project_issues", hasSeq: true },
  budgetProjectChangeRequests: { delegate: prisma.budgetProjectChangeRequest, table: "budget_project_change_requests", hasSeq: true },
  budgetProjectAttachments: { delegate: prisma.budgetProjectAttachment, table: "budget_project_attachments", hasSeq: true },
  assets: { delegate: prisma.asset, table: "assets", hasSeq: true },
  assetComputerSpecs: { delegate: prisma.assetComputerSpec, table: "asset_computer_specs", hasSeq: false },
  assetUpsDetails: { delegate: prisma.assetUpsDetail, table: "asset_ups_details", hasSeq: false },
  assetMobileDetails: { delegate: prisma.assetMobileDetail, table: "asset_mobile_details", hasSeq: false },
  assetNetworkDetails: { delegate: prisma.assetNetworkDetail, table: "asset_network_details", hasSeq: false },
  assetPhoneDetails: { delegate: prisma.assetPhoneDetail, table: "asset_phone_details", hasSeq: false },
  assetTvDetails: { delegate: prisma.assetTvDetail, table: "asset_tv_details", hasSeq: false },
  assetPrinterDetails: { delegate: prisma.assetPrinterDetail, table: "asset_printer_details", hasSeq: false },
  assetComponents: { delegate: prisma.assetComponent, table: "asset_components", hasSeq: true },
  assetMovements: { delegate: prisma.assetMovement, table: "asset_movements", hasSeq: true },
  movementAttachments: { delegate: prisma.movementAttachment, table: "movement_attachments", hasSeq: true },
  repairTickets: { delegate: prisma.repairTicket, table: "repair_tickets", hasSeq: true },
  repairComments: { delegate: prisma.repairComment, table: "repair_comments", hasSeq: true },
  repairAttachments: { delegate: prisma.repairAttachment, table: "repair_attachments", hasSeq: true },
  upsBatteryReplacements: { delegate: prisma.upsBatteryReplacement, table: "ups_battery_replacements", hasSeq: true },
  upsBatteries: { delegate: prisma.upsBattery, table: "ups_batteries", hasSeq: true },
  printerTonerReplacements: { delegate: prisma.printerTonerReplacement, table: "printer_toner_replacements", hasSeq: true },
  assetDisposals: { delegate: prisma.assetDisposal, table: "asset_disposals", hasSeq: true },
  assetProblemNotes: { delegate: prisma.assetProblemNote, table: "asset_problem_notes", hasSeq: true },
  maintenanceVisits: { delegate: prisma.maintenanceVisit, table: "maintenance_visits", hasSeq: true },
  maintenanceVisitRounds: { delegate: prisma.maintenanceVisitRound, table: "maintenance_visit_rounds", hasSeq: true },
  maintenanceSigners: { delegate: prisma.maintenanceSigner, table: "maintenance_signers", hasSeq: true },
  maintenanceAttachments: { delegate: prisma.maintenanceAttachment, table: "maintenance_attachments", hasSeq: true },
  maintenanceParts: { delegate: prisma.maintenancePart, table: "maintenance_parts", hasSeq: true },
  assetAttachments: { delegate: prisma.assetAttachment, table: "asset_attachments", hasSeq: true },
  assetInspections: { delegate: prisma.assetInspection, table: "asset_inspections", hasSeq: true },
  pmChecklistTemplates: { delegate: prisma.pmChecklistTemplate, table: "pm_checklist_templates", hasSeq: true },
  pmChecklistTemplateItems: { delegate: prisma.pmChecklistTemplateItem, table: "pm_checklist_template_items", hasSeq: true },
  pmBatches: { delegate: prisma.pmBatch, table: "pm_batches", hasSeq: true },
  pmSchedules: { delegate: prisma.pmSchedule, table: "pm_schedules", hasSeq: true },
  pmChecklistItems: { delegate: prisma.pmChecklistItem, table: "pm_checklist_items", hasSeq: true },
  pmChecklistItemEvents: { delegate: prisma.pmChecklistItemEvent, table: "pm_checklist_item_events", hasSeq: true },
  stockItems: { delegate: prisma.stockItem, table: "stock_items", hasSeq: true },
  stockTransactions: { delegate: prisma.stockTransaction, table: "stock_transactions", hasSeq: true },
  alertNotifications: { delegate: prisma.alertNotification, table: "alert_notifications", hasSeq: true },
  softwareLicenses: { delegate: prisma.softwareLicense, table: "software_licenses", hasSeq: true },
  licenseKeys: { delegate: prisma.licenseKey, table: "license_keys", hasSeq: true },
  repairRequests: { delegate: prisma.repairRequest, table: "repair_requests", hasSeq: true },
  procurementRequests: { delegate: prisma.procurementRequest, table: "procurement_requests", hasSeq: true },
  procurementRequestItems: { delegate: prisma.procurementRequestItem, table: "procurement_request_items", hasSeq: true },
  floorPlans: { delegate: prisma.floorPlan, table: "floor_plans", hasSeq: true },
  floorRooms: { delegate: prisma.floorRoom, table: "floor_rooms", hasSeq: true },
  devicePlacements: { delegate: prisma.devicePlacement, table: "device_placements", hasSeq: true },
  floorDesks: { delegate: prisma.floorDesk, table: "floor_desks", hasSeq: true },
  floorProps: { delegate: prisma.floorProp, table: "floor_props", hasSeq: true },
  floorOpenings: { delegate: prisma.floorOpening, table: "floor_openings", hasSeq: true },
  floorPartitions: { delegate: prisma.floorPartition, table: "floor_partitions", hasSeq: true },
  campusProps: { delegate: prisma.campusProp, table: "campus_props", hasSeq: true },
  budgetLines: { delegate: prisma.budgetLine, table: "budget_lines", hasSeq: true },
  expenses: { delegate: prisma.expense, table: "expenses", hasSeq: true },
  auditLogs: { delegate: prisma.auditLog, table: "audit_logs", hasSeq: true },
  accessSystemOptions: { delegate: prisma.accessSystemOption, table: "access_system_options", hasSeq: true },
  accessSystemOptionVariants: { delegate: prisma.accessSystemOptionVariant, table: "access_system_option_variants", hasSeq: true },
  accessApprovalTemplates: { delegate: prisma.accessApprovalTemplate, table: "access_approval_templates", hasSeq: true },
  accessApprovalTemplateSteps: { delegate: prisma.accessApprovalTemplateStep, table: "access_approval_template_steps", hasSeq: true },
  accessProvisionTaskTemplates: { delegate: prisma.accessProvisionTaskTemplate, table: "access_provision_task_templates", hasSeq: true },
  accessRequests: { delegate: prisma.accessRequest, table: "access_requests", hasSeq: true },
  accessRequestSystems: { delegate: prisma.accessRequestSystem, table: "access_request_systems", hasSeq: true },
  accessRequestAccounts: { delegate: prisma.accessRequestAccount, table: "access_request_accounts", hasSeq: true },
  accessRequestSteps: { delegate: prisma.accessRequestStep, table: "access_request_steps", hasSeq: true },
  accessApprovalTokens: { delegate: prisma.accessApprovalToken, table: "access_approval_tokens", hasSeq: true },
  accessProvisionTasks: { delegate: prisma.accessProvisionTask, table: "access_provision_tasks", hasSeq: true },
  lineLinkCodes: { delegate: prisma.lineLinkCode, table: "line_link_codes", hasSeq: true },
  accessFormTemplates: { delegate: prisma.accessFormTemplate, table: "access_form_templates", hasSeq: true },
  accessFormFieldPlacements: { delegate: prisma.accessFormFieldPlacement, table: "access_form_field_placements", hasSeq: true },
  systemIncidents: { delegate: prisma.systemIncident, table: "system_incidents", hasSeq: true },
  designRequests: { delegate: prisma.designRequest, table: "design_requests", hasSeq: true },
  designRequestPauses: { delegate: prisma.designRequestPause, table: "design_request_pauses", hasSeq: true },
  nasDevices: { delegate: prisma.nasDevice, table: "nas_devices", hasSeq: true },
  nasVolumes: { delegate: prisma.nasVolume, table: "nas_volumes", hasSeq: true },
  nasVolumeSnapshots: { delegate: prisma.nasVolumeSnapshot, table: "nas_volume_snapshots", hasSeq: true },
};

async function safetySnapshot() {
  // Re-dump current state so the restore itself is reversible.
  const dir = join(process.cwd(), "prisma", "_snapshots");
  mkdirSync(dir, { recursive: true });
  const data: Record<string, unknown[]> = {};
  for (const key of INSERT_ORDER) data[key] = await MODELS[key].delegate.findMany();
  const ts = new Date().toISOString().replace(/[:.]/g, "-");
  const path = join(dir, `pre-restore-${ts}.json`);
  writeFileSync(path, JSON.stringify({ meta: { createdAt: new Date().toISOString(), label: "pre-restore" }, data }, (_k, v) => typeof v === "bigint" ? v.toString() : v));
  return path;
}

async function loadSnapshotJson(): Promise<Record<string, any>> {
  if (bucketFileArg) {
    console.log(`📥 กำลังโหลดจาก bucket "${BACKUP_BUCKET}":`, bucketFileArg);
    const admin = createAdminClient();
    const { data, error } = await admin.storage.from(BACKUP_BUCKET).download(bucketFileArg);
    if (error || !data) throw new Error(`โหลดไฟล์จาก bucket ไม่สำเร็จ: ${error?.message ?? "ไม่พบไฟล์"}`);
    const text = await data.text();
    return JSON.parse(text);
  }
  return JSON.parse(readFileSync(fileArg!, "utf-8"));
}

async function main() {
  const raw = await loadSnapshotJson();
  const snap: Record<string, any[]> = raw.data;
  const sourceLabel = bucketFileArg ? `bucket:${bucketFileArg}` : fileArg!;

  console.log(`\n${"─".repeat(56)}`);
  console.log("  RESTORE จาก:", sourceLabel);
  console.log("  โหมด:", confirmed ? "✍️  LIVE (จะเขียนทับข้อมูลจริง)" : "🔍 DRY RUN");
  console.log(`${"─".repeat(56)}`);
  let total = 0;
  for (const key of INSERT_ORDER) {
    const n = (snap[key] ?? []).length;
    total += n;
    if (n > 0) console.log(`   ${key}: ${n}`);
  }
  console.log(`   รวม: ${total} แถว`);

  // เตือนตารางที่ไฟล์นี้ไม่มีข้อมูลเลย (ไฟล์เก่าจากก่อนแก้ backup ให้ครบ 58 ตาราง) — จะไม่ถูก restore กลับ
  const missingKeys = INSERT_ORDER.filter((k) => !(k in snap));
  if (missingKeys.length > 0) {
    console.log(`\n⚠️  ไฟล์นี้ไม่มีข้อมูลของตาราง: ${missingKeys.join(", ")}`);
    console.log("   ตารางเหล่านี้จะถูกล้างแต่ไม่ถูกเติมกลับ (ไฟล์ backup รุ่นเก่า หรือ snapshot ไม่ครบ)");
  }

  if (!confirmed) {
    console.log("\n🔍 DRY RUN — ไม่มีอะไรถูกเขียน ใส่ --confirm เพื่อ restore จริง\n");
    return;
  }

  const safety = await safetySnapshot();
  console.log("\n🛟 เซฟสภาพปัจจุบันไว้ก่อน:", safety);

  // Self-references: insert with the FK null, then patch afterwards.
  const assetParents: { id: number; parentAssetId: number }[] = [];
  const assetsData = (snap.assets ?? []).map((a) => {
    if (a.parentAssetId != null) assetParents.push({ id: a.id, parentAssetId: a.parentAssetId });
    return { ...a, parentAssetId: null };
  });
  const componentReplacements: { id: number; replacedById: number }[] = [];
  const componentsData = (snap.assetComponents ?? []).map((c) => {
    if (c.replacedById != null) componentReplacements.push({ id: c.id, replacedById: c.replacedById });
    return { ...c, replacedById: null };
  });

  // backup รุ่นก่อน ADR 0021 เฟส 3c-ii: app_users มีคอลัมน์ role (admin/staff/viewer) ที่ตอนนี้ไม่มีแล้ว
  // และอาจไม่มีตาราง roles/role_capabilities/user_role_assignments เลย →
  //   - ตัด role ออกจากแถวผู้ใช้เสมอ (createMany จะ error ถ้ามีคอลัมน์เกิน)
  //   - ไม่มี roles ในไฟล์ = ไม่แตะ roles/role_capabilities (ไม่งั้นถูกล้างแล้วไม่มีอะไรเติมกลับ)
  //   - ไม่มี user_role_assignments = สร้างจากค่า role เดิมโดยจับคู่ key ของบทบาทตั้งต้น
  const keepRoleTables = Array.isArray(snap.roles);
  const legacyAssignments: { userId: number; roleKey: string }[] = [];
  const appUsersData = (snap.appUsers ?? []).map((u: any) => {
    const { role, ...rest } = u;
    if (role && !Array.isArray(snap.userRoleAssignments)) legacyAssignments.push({ userId: u.id, roleKey: role });
    return rest;
  });
  const roleTableKeys = new Set<string>(["roles", "roleCapabilities"]);
  // backup รุ่นก่อนมีตาราง NAS (2569-10-03): ไม่มี nasDevices ในไฟล์ = ไม่แตะตาราง NAS เลย — ไม่งั้นถูกล้างแล้วไม่มีอะไรเติมกลับ
  // token ของตัวส่งหาย ต้องติดตั้งตัวส่งใหม่ทั้งที่ไม่จำเป็น · lastPayload (Json ดิบ) ตัดทิ้งเสมอ: ค่า null ใส่ createMany ไม่ได้ และรายงานรอบถัดไปเขียนทับอยู่แล้ว
  const keepNasTables = Array.isArray(snap.nasDevices);
  const nasTableKeys = new Set<string>(["nasDevices", "nasVolumes", "nasVolumeSnapshots"]);
  const nasDevicesData = (snap.nasDevices ?? []).map((d: any) => {
    const { lastPayload: _lastPayload, ...rest } = d;
    return rest;
  });

  await prisma.$transaction(async (tx) => {
    // Wipe (children first)
    for (let i = INSERT_ORDER.length - 1; i >= 0; i--) {
      const key = INSERT_ORDER[i];
      if (!keepRoleTables && roleTableKeys.has(key)) continue;
      if (!keepNasTables && nasTableKeys.has(key)) continue;
      await (tx as any)[modelProp(key)].deleteMany({});
    }
    // Insert (parents first)
    for (const key of INSERT_ORDER) {
      if (!keepRoleTables && roleTableKeys.has(key)) continue;
      if (!keepNasTables && nasTableKeys.has(key)) continue;
      const rows = key === "nasDevices" ? nasDevicesData : key === "assets" ? assetsData : key === "assetComponents" ? componentsData : key === "appUsers" ? appUsersData : (snap[key] ?? []);
      if (rows.length === 0) continue;
      // chunk to avoid huge single statements
      for (let i = 0; i < rows.length; i += 500) {
        await (tx as any)[modelProp(key)].createMany({ data: rows.slice(i, i + 500) });
      }
    }
    if (legacyAssignments.length > 0) {
      const byKey = new Map((await tx.role.findMany({ select: { id: true, key: true } })).map((r) => [r.key, r.id]));
      const data = legacyAssignments.flatMap((a) => (byKey.has(a.roleKey) ? [{ userId: a.userId, roleId: byKey.get(a.roleKey)! }] : []));
      if (data.length > 0) await tx.userRoleAssignment.createMany({ data });
    }
    // Patch self-references
    for (const p of assetParents) {
      await tx.asset.update({ where: { id: p.id }, data: { parentAssetId: p.parentAssetId } });
    }
    for (const c of componentReplacements) {
      await tx.assetComponent.update({ where: { id: c.id }, data: { replacedById: c.replacedById } });
    }
  }, { timeout: 180000 });

  // Reset autoincrement sequences to max(id)+1
  for (const key of INSERT_ORDER) {
    const m = MODELS[key];
    if (!m.hasSeq) continue;
    await prisma.$executeRawUnsafe(
      `SELECT setval(pg_get_serial_sequence('"${m.table}"', 'id'), GREATEST((SELECT COALESCE(MAX(id),0) FROM "${m.table}"), 1))`
    );
  }

  console.log("\n✅ Restore สำเร็จ — ฐานข้อมูลกลับสู่สภาพในไฟล์ snapshot แล้ว\n");
}

// snapshot key → prisma delegate property name
function modelProp(key: Key): string {
  const map: Record<Key, string> = {
    sites: "site", vendors: "vendor", assetCategories: "assetCategory", notifyLogs: "notifyLog",
    vendorContacts: "vendorContact", contracts: "contract", contractAssets: "contractAsset",
    contractAttachments: "contractAttachment",
    appSettings: "appSetting", ticketFields: "ticketField",
    budgetCategories: "budgetCategory", departments: "department", categoryCustomFields: "categoryCustomField",
    categoryFieldDefs: "categoryFieldDef", employees: "employee", appUsers: "appUser",
    improvementIdeas: "improvementIdea", ideaSupporters: "ideaSupporter",
    roles: "role", roleCapabilities: "roleCapability", userRoleAssignments: "userRoleAssignment",
    externalApiKeys: "externalApiKey", externalApiCalls: "externalApiCall",
    rcaCases: "rcaCase", capaActions: "capaAction", capaAttachments: "capaAttachment", fmeaItems: "fmeaItem",
    priceComparisons: "priceComparison", priceComparisonItems: "priceComparisonItem", priceQuotes: "priceQuote",
    priceQuoteLines: "priceQuoteLine", priceQuoteAttachments: "priceQuoteAttachment",
    budgetPlans: "budgetPlan", budgetPlanChangeRequests: "budgetPlanChangeRequest", budgetProjects: "budgetProject",
    budgetProjectActivities: "budgetProjectActivity", budgetProjectWeeks: "budgetProjectWeek",
    budgetProjectIssues: "budgetProjectIssue", budgetProjectChangeRequests: "budgetProjectChangeRequest",
    budgetProjectAttachments: "budgetProjectAttachment",
    assets: "asset", assetComputerSpecs: "assetComputerSpec", assetUpsDetails: "assetUpsDetail",
    assetMobileDetails: "assetMobileDetail", assetNetworkDetails: "assetNetworkDetail",
    assetPhoneDetails: "assetPhoneDetail", assetTvDetails: "assetTvDetail", assetPrinterDetails: "assetPrinterDetail",
    assetComponents: "assetComponent",
    assetMovements: "assetMovement", movementAttachments: "movementAttachment", repairTickets: "repairTicket",
    repairComments: "repairComment", repairAttachments: "repairAttachment",
    upsBatteryReplacements: "upsBatteryReplacement", upsBatteries: "upsBattery",
    printerTonerReplacements: "printerTonerReplacement",
    assetDisposals: "assetDisposal", assetProblemNotes: "assetProblemNote",
    maintenanceVisits: "maintenanceVisit", maintenanceVisitRounds: "maintenanceVisitRound", maintenanceSigners: "maintenanceSigner",
    maintenanceAttachments: "maintenanceAttachment", maintenanceParts: "maintenancePart",
    assetAttachments: "assetAttachment",
    repairRequests: "repairRequest", assetInspections: "assetInspection", pmChecklistTemplates: "pmChecklistTemplate", pmChecklistTemplateItems: "pmChecklistTemplateItem", pmBatches: "pmBatch", pmSchedules: "pmSchedule",
    pmChecklistItems: "pmChecklistItem", pmChecklistItemEvents: "pmChecklistItemEvent",
    alertNotifications: "alertNotification", softwareLicenses: "softwareLicense",
    licenseKeys: "licenseKey",
    stockItems: "stockItem", stockTransactions: "stockTransaction",
    procurementRequests: "procurementRequest", procurementRequestItems: "procurementRequestItem",
    floorPlans: "floorPlan", floorRooms: "floorRoom", devicePlacements: "devicePlacement", floorDesks: "floorDesk", floorProps: "floorProp", floorOpenings: "floorOpening", floorPartitions: "floorPartition", campusProps: "campusProp",
    budgetLines: "budgetLine", expenses: "expense", auditLogs: "auditLog",
    accessSystemOptions: "accessSystemOption", accessSystemOptionVariants: "accessSystemOptionVariant", accessApprovalTemplates: "accessApprovalTemplate",
    accessApprovalTemplateSteps: "accessApprovalTemplateStep", accessProvisionTaskTemplates: "accessProvisionTaskTemplate",
    accessRequests: "accessRequest",
    accessRequestSystems: "accessRequestSystem", accessRequestAccounts: "accessRequestAccount",
    accessRequestSteps: "accessRequestStep", accessApprovalTokens: "accessApprovalToken",
    accessProvisionTasks: "accessProvisionTask", lineLinkCodes: "lineLinkCode",
    accessFormTemplates: "accessFormTemplate", accessFormFieldPlacements: "accessFormFieldPlacement",
    requestStreams: "requestStream", kpiMetrics: "kpiMetric", kpiMetricInputs: "kpiMetricInput",
    kpiEntries: "kpiEntry", kpiPeriodNotes: "kpiPeriodNote", kpiPeriodLocks: "kpiPeriodLock",
    kpiFormTemplates: "kpiFormTemplate", kpiFormFieldPlacements: "kpiFormFieldPlacement",
    kpiPrintArchives: "kpiPrintArchive", orgHolidays: "orgHoliday",
    systemIncidents: "systemIncident", designRequests: "designRequest", designRequestPauses: "designRequestPause",
    nasDevices: "nasDevice", nasVolumes: "nasVolume", nasVolumeSnapshots: "nasVolumeSnapshot",
  };
  return map[key];
}

main().catch((e) => { console.error("❌", e); process.exit(1); }).finally(() => prisma.$disconnect());
