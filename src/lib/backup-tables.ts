/**
 * รายชื่อตารางที่ backup/snapshot/restore ใช้ร่วมกัน — แหล่งเดียว
 *
 * เดิมรายชื่อนี้ถูกเขียนซ้ำ 4 ที่ (EXPECTED_BACKUP_TABLE_KEYS + collectAllTables ใน backup.ts,
 * INSERT_ORDER + MODELS + modelProp ใน restore-snapshot.ts, collect ใน snapshot.ts) แล้วตกหล่นทุกครั้ง
 * ที่เพิ่มตารางใหม่ — ตรวจเมื่อ 2569-10-18 พบ 55 จาก 176 model ไม่เคยถูก backup เลย (ยืม-คืน, KB,
 * แร็ค/พอร์ต, ตรวจนับ, ทะเบียนซอฟต์แวร์, ซิม, Agent ฯลฯ) ตอนนี้ทั้งสามไฟล์อ่านจากที่นี่ และ
 * `backup-tables.test.ts` ฟ้องทันทีถ้ามี model ในสคีมาที่ไม่อยู่ใน BACKUP_TABLES หรือ BACKUP_EXCLUDED
 * หรือเรียงลำดับแล้วตารางลูกมาก่อนตารางแม่
 *
 * ไฟล์นี้ต้องไม่ import "server-only" — prisma/restore-snapshot.ts รันด้วย tsx นอก Next
 *
 * ลำดับ = ลำดับ insert ตอน restore (ตารางแม่ก่อนตารางลูก) · ลบกลับด้าน
 * key = ชื่อ key ในไฟล์ backup (ห้ามเปลี่ยนของเดิม ไฟล์ backup ที่มีอยู่อ้างชื่อนี้)
 * model = ชื่อ model ใน schema.prisma (ชื่อตารางจริง/คีย์ autoincrement อ่านจาก Prisma DMMF)
 */
import { Prisma } from "@prisma/client";

export const BACKUP_TABLES = [
  { key: "sites", model: "Site" },
  { key: "branchLocations", model: "BranchLocation" },
  { key: "vendors", model: "Vendor" },
  { key: "assetCategories", model: "AssetCategory" },
  { key: "notifyLogs", model: "NotifyLog" },
  { key: "notifyStates", model: "NotifyState" },
  { key: "appSettings", model: "AppSetting" },
  { key: "ticketFields", model: "TicketField" },
  { key: "budgetCategories", model: "BudgetCategory" },
  { key: "departments", model: "Department" },
  { key: "positions", model: "Position" },
  { key: "vendorContacts", model: "VendorContact" },
  { key: "contracts", model: "Contract" },
  { key: "requestStreams", model: "RequestStream" },
  { key: "serviceLeaves", model: "ServiceLeave" },
  { key: "kpiMetrics", model: "KpiMetric" },
  { key: "kpiMetricInputs", model: "KpiMetricInput" },
  { key: "kpiEntries", model: "KpiEntry" },
  { key: "kpiPeriodNotes", model: "KpiPeriodNote" },
  { key: "kpiPeriodLocks", model: "KpiPeriodLock" },
  { key: "kpiFormTemplates", model: "KpiFormTemplate" },
  { key: "kpiFormFieldPlacements", model: "KpiFormFieldPlacement" },
  { key: "kpiPrintArchives", model: "KpiPrintArchive" },
  { key: "orgHolidays", model: "OrgHoliday" },
  { key: "categoryCustomFields", model: "CategoryCustomField" },
  { key: "categoryFieldDefs", model: "CategoryFieldDef" },
  { key: "employees", model: "Employee" },
  { key: "appUsers", model: "AppUser" },
  { key: "performanceSkills", model: "PerformanceSkill" },
  { key: "employeeSkillLevels", model: "EmployeeSkillLevel" },
  { key: "leaveEntries", model: "LeaveEntry" },
  { key: "alertAcks", model: "AlertAck" },
  { key: "pushSubscriptions", model: "PushSubscription" },
  { key: "improvementIdeas", model: "ImprovementIdea" },
  { key: "ideaSupporters", model: "IdeaSupporter" },
  { key: "roles", model: "Role" },
  { key: "roleCapabilities", model: "RoleCapability" },
  { key: "userRoleAssignments", model: "UserRoleAssignment" },
  { key: "externalApiKeys", model: "ExternalApiKey" },
  { key: "signupKeys", model: "SignupKey" },
  { key: "externalApiCalls", model: "ExternalApiCall" },
  { key: "budgetPlans", model: "BudgetPlan" },
  { key: "budgetPlanChangeRequests", model: "BudgetPlanChangeRequest" },
  { key: "budgetProjects", model: "BudgetProject" },
  { key: "budgetProjectActivities", model: "BudgetProjectActivity" },
  { key: "budgetProjectWeeks", model: "BudgetProjectWeek" },
  { key: "budgetProjectIssues", model: "BudgetProjectIssue" },
  { key: "budgetProjectChangeRequests", model: "BudgetProjectChangeRequest" },
  { key: "budgetProjectAttachments", model: "BudgetProjectAttachment" },
  // ผังชั้นมาก่อน assets — Asset.floorRoomId อ้าง FloorRoom
  { key: "floorPlans", model: "FloorPlan" },
  { key: "floorRooms", model: "FloorRoom" },
  { key: "assets", model: "Asset" },
  { key: "assetComputerSpecs", model: "AssetComputerSpec" },
  { key: "assetUpsDetails", model: "AssetUpsDetail" },
  { key: "assetMobileDetails", model: "AssetMobileDetail" },
  { key: "assetNetworkDetails", model: "AssetNetworkDetail" },
  { key: "assetPhoneDetails", model: "AssetPhoneDetail" },
  { key: "assetTvDetails", model: "AssetTvDetail" },
  { key: "assetPrinterDetails", model: "AssetPrinterDetail" },
  { key: "assetComponents", model: "AssetComponent" },
  { key: "assetMovements", model: "AssetMovement" },
  { key: "movementAttachments", model: "MovementAttachment" },
  { key: "contractAssets", model: "ContractAsset" },
  { key: "contractAttachments", model: "ContractAttachment" },
  { key: "sims", model: "Sim" },
  { key: "phoneDirectoryEntries", model: "PhoneDirectoryEntry" },
  { key: "wifiNetworks", model: "WifiNetwork" },
  { key: "assetLoans", model: "AssetLoan" },
  { key: "loanExtensions", model: "LoanExtension" },
  { key: "assetLoanAttachments", model: "AssetLoanAttachment" },
  // ควบคุมแท็บเล็ต (FCM) — อยู่หลัง assets · ประวัติคำสั่งเป็นหลักฐานของคำสั่งอันตราย (wipe/shutdown) จึงเก็บ
  { key: "assetTabletDevices", model: "AssetTabletDevice" },
  { key: "tabletCommandLogs", model: "TabletCommandLog" },
  { key: "stocktakeSessions", model: "StocktakeSession" },
  { key: "stocktakeScans", model: "StocktakeScan" },
  { key: "deletedAssetSnapshots", model: "DeletedAssetSnapshot" },
  { key: "repairTickets", model: "RepairTicket" },
  { key: "repairAttachments", model: "RepairAttachment" },
  { key: "upsBatteryReplacements", model: "UpsBatteryReplacement" },
  { key: "upsBatteries", model: "UpsBattery" },
  { key: "printerTonerReplacements", model: "PrinterTonerReplacement" },
  { key: "assetDisposals", model: "AssetDisposal" },
  { key: "assetRecodes", model: "AssetRecode" },
  { key: "assetProblemNotes", model: "AssetProblemNote" },
  { key: "maintenanceVisits", model: "MaintenanceVisit" },
  { key: "maintenanceVisitRounds", model: "MaintenanceVisitRound" },
  { key: "maintenanceSigners", model: "MaintenanceSigner" },
  { key: "maintenanceAttachments", model: "MaintenanceAttachment" },
  { key: "maintenanceParts", model: "MaintenancePart" },
  { key: "assetAttachments", model: "AssetAttachment" },
  { key: "assetInspections", model: "AssetInspection" },
  { key: "pmChecklistTemplates", model: "PmChecklistTemplate" },
  { key: "pmChecklistTemplateItems", model: "PmChecklistTemplateItem" },
  { key: "pmBatches", model: "PmBatch" },
  { key: "pmSchedules", model: "PmSchedule" },
  { key: "pmChecklistItems", model: "PmChecklistItem" },
  { key: "pmChecklistItemEvents", model: "PmChecklistItemEvent" },
  { key: "pmFormTemplates", model: "PmFormTemplate" },
  { key: "pmFormFieldPlacements", model: "PmFormFieldPlacement" },
  { key: "pmPrintArchives", model: "PmPrintArchive" },
  { key: "stockGroups", model: "StockGroup" },
  { key: "stockItems", model: "StockItem" },
  { key: "stockTransactions", model: "StockTransaction" },
  { key: "stockCountSessions", model: "StockCountSession" },
  { key: "stockCountLines", model: "StockCountLine" },
  { key: "alertNotifications", model: "AlertNotification" },
  { key: "softwareLicenses", model: "SoftwareLicense" },
  { key: "licenseKeys", model: "LicenseKey" },
  { key: "licenseManualSeats", model: "LicenseManualSeat" },
  { key: "softwareLicenseAddons", model: "SoftwareLicenseAddon" },
  { key: "softwareRegisterEntries", model: "SoftwareRegisterEntry" },
  { key: "softwareRegisterAttachments", model: "SoftwareRegisterAttachment" },
  { key: "softwareRegisterDepartments", model: "SoftwareRegisterDepartment" },
  { key: "softwareBlacklistEntries", model: "SoftwareBlacklistEntry" },
  { key: "edrProductNames", model: "EdrProductName" },
  { key: "repairRequests", model: "RepairRequest" },
  { key: "repairRequestPauses", model: "RepairRequestPause" },
  // RepairComment อ้างทั้งใบซ่อมและคำร้อง — ต้องมาหลัง repairRequests
  { key: "repairComments", model: "RepairComment" },
  { key: "procurementRequests", model: "ProcurementRequest" },
  { key: "procurementRequestItems", model: "ProcurementRequestItem" },
  { key: "procurementRequestReads", model: "ProcurementRequestRead" },
  { key: "devicePlacements", model: "DevicePlacement" },
  { key: "floorDesks", model: "FloorDesk" },
  { key: "floorProps", model: "FloorProp" },
  { key: "floorOpenings", model: "FloorOpening" },
  { key: "floorPartitions", model: "FloorPartition" },
  { key: "campusProps", model: "CampusProp" },
  { key: "racks", model: "Rack" },
  { key: "rackDevices", model: "RackDevice" },
  { key: "networkPorts", model: "NetworkPort" },
  { key: "budgetLines", model: "BudgetLine" },
  { key: "budgetReplacementItems", model: "BudgetReplacementItem" },
  { key: "expenses", model: "Expense" },
  { key: "purchaseRequisitions", model: "PurchaseRequisition" },
  { key: "purchaseRequisitionItems", model: "PurchaseRequisitionItem" },
  { key: "auditLogs", model: "AuditLog" },
  { key: "accessSystemOptions", model: "AccessSystemOption" },
  { key: "accessSystemOptionVariants", model: "AccessSystemOptionVariant" },
  { key: "accessApprovalTemplates", model: "AccessApprovalTemplate" },
  { key: "accessApprovalTemplateSteps", model: "AccessApprovalTemplateStep" },
  { key: "accessProvisionTaskTemplates", model: "AccessProvisionTaskTemplate" },
  { key: "accessRequests", model: "AccessRequest" },
  { key: "accessRequestSystems", model: "AccessRequestSystem" },
  { key: "accessRequestAccounts", model: "AccessRequestAccount" },
  { key: "accessRequestSteps", model: "AccessRequestStep" },
  { key: "accessApprovalTokens", model: "AccessApprovalToken" },
  { key: "accessProvisionTasks", model: "AccessProvisionTask" },
  { key: "lineLinkCodes", model: "LineLinkCode" },
  { key: "accessFormTemplates", model: "AccessFormTemplate" },
  { key: "accessFormFieldPlacements", model: "AccessFormFieldPlacement" },
  { key: "systemIncidents", model: "SystemIncident" },
  { key: "designRequests", model: "DesignRequest" },
  { key: "designRequestPauses", model: "DesignRequestPause" },
  { key: "rcaCases", model: "RcaCase" },
  { key: "capaActions", model: "CapaAction" },
  { key: "capaAttachments", model: "CapaAttachment" },
  { key: "fmeaItems", model: "FmeaItem" },
  { key: "priceComparisons", model: "PriceComparison" },
  { key: "priceComparisonItems", model: "PriceComparisonItem" },
  { key: "priceQuotes", model: "PriceQuote" },
  { key: "priceQuoteLines", model: "PriceQuoteLine" },
  { key: "priceQuoteAttachments", model: "PriceQuoteAttachment" },
  // ทะเบียน PDPA — อ้างแผนกอย่างเดียว
  { key: "pdpaActivities", model: "PdpaActivity" },
  { key: "pdpaRequests", model: "PdpaRequest" },
  { key: "pdpaBreaches", model: "PdpaBreach" },
  // การเปลี่ยนแปลงระบบ — อ้างพนักงาน คำร้อง เหตุขัดข้อง และ RCA (ทั้งหมดอยู่ก่อนหน้าแล้ว)
  { key: "changeSystems", model: "ChangeSystem" },
  { key: "systemChanges", model: "SystemChange" },
  { key: "systemChangeApprovals", model: "SystemChangeApproval" },
  { key: "kbCategories", model: "KbCategory" },
  { key: "kbArticles", model: "KbArticle" },
  { key: "kbTags", model: "KbTag" },
  { key: "kbArticleTags", model: "KbArticleTag" },
  { key: "kbAttachments", model: "KbAttachment" },
  // NAS: lastPayload (JSON ดิบก้อนใหญ่ที่รายงานรอบถัดไปเขียนทับ) ตัดออกเสมอ — ดู BACKUP_STRIP_FIELDS
  { key: "nasDevices", model: "NasDevice" },
  { key: "nasVolumes", model: "NasVolume" },
  { key: "nasVolumeSnapshots", model: "NasVolumeSnapshot" },
  // Agent เก็บข้อมูลเครื่อง — รายงานรอบถัดไปสร้างสเปกใหม่ได้ แต่ประวัติการเปลี่ยนแปลง ธง และการผูกกับ
  // ทรัพย์สินสร้างคืนไม่ได้ ทั้งชุดเล็ก (~12,000 แถว ณ 2569-10-18) จึงเก็บทั้งหมด
  { key: "agentDevices", model: "AgentDevice" },
  { key: "agentDeviceDisks", model: "AgentDeviceDisk" },
  { key: "agentDeviceGpus", model: "AgentDeviceGpu" },
  { key: "agentDeviceNetworkAdapters", model: "AgentDeviceNetworkAdapter" },
  { key: "agentDevicePeripherals", model: "AgentDevicePeripheral" },
  { key: "agentDeviceRamModules", model: "AgentDeviceRamModule" },
  { key: "agentDeviceVolumes", model: "AgentDeviceVolume" },
  { key: "agentDeviceMonitors", model: "AgentDeviceMonitor" },
  { key: "agentDeviceLocalAdmins", model: "AgentDeviceLocalAdmin" },
  { key: "agentDeviceAutostarts", model: "AgentDeviceAutostart" },
  { key: "agentDevicePatches", model: "AgentDevicePatch" },
  { key: "agentDeviceSoftware", model: "AgentDeviceSoftware" },
  { key: "agentDeviceFlags", model: "AgentDeviceFlag" },
  { key: "agentDeviceChanges", model: "AgentDeviceChange" },
  { key: "agentHeartbeatBuckets", model: "AgentHeartbeatBucket" },
  // หน้าสแกน IP — เก็บเพราะมีชื่อ "รู้จักแล้ว" ที่คนตั้งเอง (สถานะสแกนรายวงอยู่ใน BACKUP_EXCLUDED)
  { key: "ipScanHosts", model: "IpScanHost" },
  // IPAM — วงที่ตั้งเองของสาขา (แม่ = Site) → IP ที่กรอกเอง
  { key: "ipamNetworks", model: "IpamNetwork" },
  { key: "ipamReservations", model: "IpamReservation" },
  // จอประชาสัมพันธ์ — ลำดับ: สาขา/ทรัพย์สิน (อยู่ข้างบนแล้ว) → ตั้งค่าสาขา/จอ/ชุดเปลี่ยนเนื้อหา/สื่อ → ตารางลูก
  { key: "signageSiteConfigs", model: "SignageSiteConfig" },
  { key: "signageScreens", model: "SignageScreen" },
  { key: "signagePresets", model: "SignagePreset" },
  { key: "signageMedia", model: "SignageMedia" },
  { key: "signageMediaTargets", model: "SignageMediaTarget" },
  { key: "signageBroadcasts", model: "SignageBroadcast" },
  { key: "signageOverrides", model: "SignageOverride" },
  { key: "signageHistory", model: "SignageHistory" },
  { key: "signagePlayStats", model: "SignagePlayStat" },
  // บันทึกผลซ้อมกู้คืน (หลักฐาน ISO)
  { key: "backupRestoreDrills", model: "BackupRestoreDrill" },
  // รับพนักงานใหม่ — หลัง employees/assets/accessRequests (อยู่ข้างบนแล้ว) แผนก่อนรายการจอง
  { key: "onboardingPlans", model: "OnboardingPlan" },
  { key: "onboardingReservations", model: "OnboardingReservation" },
  // เฝ้าระวังบริการ — หลัง vendors/contracts (อยู่ข้างบนแล้ว) โดเมนก่อนบริการ บริการก่อนเหตุล่ม (ผลตรวจดิบอยู่ใน BACKUP_EXCLUDED)
  { key: "monitorDomains", model: "MonitorDomain" },
  { key: "monitorServices", model: "MonitorService" },
  { key: "monitorIncidents", model: "MonitorIncident" },
] as const;

export type BackupTableKey = (typeof BACKUP_TABLES)[number]["key"];

/**
 * model ที่ตั้งใจไม่ backup — ต้องระบุเหตุผลทุกตัว (เทสต์บังคับ)
 * restore ไม่แตะตารางเหล่านี้ (ไม่ลบ ไม่เติม) แต่ถ้าตารางแม่ถูกล้าง แถวลูกจะหายตาม onDelete: Cascade
 * — เทสต์บังคับให้ทุก FK ที่บังคับ (required) จากตารางเหล่านี้ไปหาตารางที่ backup ต้องเป็น Cascade
 */
export const BACKUP_EXCLUDED: Record<string, string> = {
  NasDisk: "รายงานรอบถัดไปจาก NAS สร้างใหม่ทั้งชุด",
  NasPool: "รายงานรอบถัดไปจาก NAS สร้างใหม่ทั้งชุด",
  AgentSharedSecret: "ความลับที่ใช้ยืนยันตัว Agent หมุนเองทุก 7 วัน — ไม่ควรมีสำเนาในไฟล์ backup",
  ErrorLog: "บันทึก error ชั่วคราวไว้ไล่ปัญหา — ไม่ใช่ข้อมูลธุรกิจ กู้คืนไม่จำเป็น",
  IpScanVlanState: "สถานะการสแกนล่าสุดของแต่ละวง — การสแกนรอบถัดไป (ทุกชั่วโมง) เขียนใหม่เอง",
  SignagePairing: "รหัสผูกจอชั่วคราว อายุ 10 นาที",
  SignagePlayBatch: "กันทีวีส่งชุดยอดการเล่นซ้ำ — อายุ 40 วัน งานรายวันลบทิ้ง",
  MonitorCheck: "ผลตรวจบริการดิบรายรอบ 5 นาที — อายุ 35 วัน งานรายวันลบทิ้ง เครื่องตรวจสร้างใหม่ทุกรอบ (เหตุล่มเก็บใน monitor_incidents)",
};

/** คอลัมน์ที่ตัดทิ้งก่อนเขียนลงไฟล์ backup/snapshot (และไม่ถูกเติมกลับตอน restore) */
export const BACKUP_STRIP_FIELDS: Partial<Record<BackupTableKey, readonly string[]>> = {
  nasDevices: ["lastPayload"],
};

export interface DeferredForeignKey {
  key: BackupTableKey;
  model: string;
  relation: string;
  /** คอลัมน์ FK จริง (scalar) ที่ต้องใส่ null ตอน insert แล้ว update กลับหลัง insert ครบทุกตาราง */
  columns: string[];
}

/**
 * FK ที่ชี้ไปตารางที่ restore ทีหลังหรือชี้ตัวเอง (Department.head → Employee, Asset.parentAsset,
 * AssetMovement.corrects ฯลฯ) — insert ตามลำดับเฉย ๆ ไม่ได้ restore จึงใส่ null ก่อนแล้ว patch ทีหลัง
 * คำนวณจาก DMMF ทุกครั้ง ไม่ต้องจดมือ · เทสต์บังคับให้ FK พวกนี้เว้นว่างได้ และตารางมีคีย์ `id`
 */
export function deferredForeignKeys(
  models: readonly Prisma.DMMF.Model[] = Prisma.dmmf.datamodel.models,
): DeferredForeignKey[] {
  const byName = new Map(models.map((m) => [m.name, m]));
  const position = new Map<string, number>(BACKUP_TABLES.map((t, i) => [t.model, i]));
  const out: DeferredForeignKey[] = [];
  for (const [i, t] of BACKUP_TABLES.entries()) {
    const m = byName.get(t.model);
    if (!m) continue;
    for (const f of m.fields) {
      if (f.kind !== "object" || !f.relationFromFields?.length) continue;
      const parentPos = position.get(f.type);
      if (parentPos !== undefined && parentPos >= i) {
        out.push({ key: t.key, model: t.model, relation: f.name, columns: [...f.relationFromFields] });
      }
    }
  }
  return out;
}

/** ชื่อ property ของ Prisma client ของ model (Site → site, AssetLoan → assetLoan) */
export function prismaDelegateName(model: string): string {
  return model.charAt(0).toLowerCase() + model.slice(1);
}

/** ตัดคอลัมน์ใน BACKUP_STRIP_FIELDS ออกจากแถว (คืนแถวเดิมถ้าตารางนั้นไม่มีคอลัมน์ต้องตัด) */
export function stripBackupFields<T extends Record<string, unknown>>(key: string, rows: T[]): T[] {
  const strip = BACKUP_STRIP_FIELDS[key as BackupTableKey];
  if (!strip || strip.length === 0) return rows;
  return rows.map((r) => {
    const copy = { ...r };
    for (const f of strip) delete copy[f];
    return copy;
  });
}
