# Server Actions Reference — SEMed Nexus

> เอกสารนี้เป็นส่วนต่อจาก [`docs/API.md`](./API.md) — ครอบคลุม **Next.js Server Actions**
> (`"use server"` ใน `src/lib/actions/*.ts`) ซึ่งเป็นช่องทางหลักที่ frontend ใช้เรียก business
> logic ในระบบนี้ (มากกว่า REST endpoint หลายเท่า) ไม่มี URL/HTTP method จริงให้เอกสารแบบ REST —
> ระบุ **ชื่อไฟล์ → ชื่อฟังก์ชัน → guard/permission → หน้าที่ → side effect** แทน
>
> สแกนจาก 93 ไฟล์ใต้ `src/lib/actions/` (ไม่รวม `.test.ts`) — 4 ไฟล์ในนั้นเป็น `.pure.ts`
> (`design-requests.pure.ts`, `improvement-ideas.pure.ts`, `repair-requests.pure.ts`,
> `stock-count.pure.ts`) ซึ่ง**ไม่ใช่ server action** เป็นแค่ตรรกะล้วนที่แยกออกมาเทสต์ง่าย ไม่รวมใน
> เอกสารนี้ · `_session.ts` และ `audit.ts` ก็ไม่ใช่ server action เช่นกัน (ไม่มี `"use server"`) แต่
> เป็น helper module ที่ทุกไฟล์อื่นเรียกใช้ — รวมไว้ในหมวด "โครงสร้าง Auth กลาง" ด้านล่างเพราะสำคัญมาก
>
> อัปเดตล่าสุด: 2569-09-14 — ถ้าเพิ่มไฟล์/ฟังก์ชันใหม่ใต้ `src/lib/actions/` ให้เพิ่มตามรูปแบบเดียวกัน

---

## โครงสร้าง Auth กลาง (`src/lib/actions/_session.ts`)

ทุก server action ในระบบต้องเรียกฟังก์ชันเหล่านี้ตัวใดตัวหนึ่งเป็นด่านแรกเสมอ — **ไม่มีมิดเดิลแวร์
กลางคอยเช็คให้อัตโนมัติ** ถ้าฟังก์ชันไหนลืมเรียก จะกลายเป็น RPC endpoint ที่เบราว์เซอร์เรียกตรงได้โดยไม่
ต้องล็อกอิน (เคยเป็นบั๊กจริงมาแล้วหลายจุด เช่น `repair-parts-cost.ts`, `syncComponentSpec` — ดู
`CLAUDE.md` handoff "เคลียร์ baseline 5 fail")

| ฟังก์ชัน | เงื่อนไขผ่าน | ใช้เมื่อ |
|---|---|---|
| `getOperator()` | ไม่ throw เลย — คืนค่าว่างถ้าไม่มี session | ต้องการรู้ตัวตนแบบ optional (เช่น audit `byEmail`) |
| `requireAuth()` | มี `AppUser` ที่ provisioned/active (viewer/staff/admin) | endpoint ที่ผู้ใช้ล็อกอินทั่วไปเรียกได้ (ส่วนใหญ่เป็น read-only lookup) |
| `requireStaff()` | role เป็น staff หรือ admin | เขียนข้อมูลระดับพื้นฐานที่ staff ทำได้ |
| `requireCap(cap)` | มี capability ที่ระบุ (admin ผ่านเสมอ) | **ใช้มากที่สุด** — เขียนข้อมูลเฉพาะโมดูล เช่น `"asset:write"`, `"repair:write"`, `"budget:approve"` |
| `requireAdmin()` | role เป็น admin เท่านั้น | งาน sensitive สูงสุด (backup, permissions, notify config) |
| `hasCap(cap)` | เหมือน `requireCap` แต่ไม่ throw คืน `boolean` | ซ่อน/โชว์ปุ่ม UI แบบไม่ต้อง try/catch |
| `grantedCapsFor(role)` | อ่าน `RolePermission` (cache tag `role-permissions`) หรือ default ถ้าตารางว่าง | ใช้ภายใน `requireCap`/`hasCap` |

**Capability** (`Capability` type ใน `src/lib/permissions.ts`) เป็น string คงที่ต่อโมดูล เช่น
`asset:write`, `asset:delete`, `repair:write`, `repair:approve`, `budget:write`, `budget:approve`,
`kpi:write`, `kpi:admin`, `design:write`, `idea:write`, `access:write`, `access:template`,
`access:provision`, `access:password:reveal`, `secret:reveal`, `software:write`, `masterdata:write`,
`masterdata:manage`, `users:manage`, `sessions:manage`, `backup:manage`, `alert:ack`,
`performance:write`, `contract:write`, `network:write`, `agent:write`, `import:run` ฯลฯ

**`logAudit()`** (`audit.ts`) — ฟังก์ชัน best-effort ไม่มี guard ของตัวเอง (ถูกเรียกจากภายใน action
อื่นที่ guard ไว้แล้วเสมอ ไม่ใช่ entry point ที่ user เรียกตรง) เขียนแถว `AuditLog` แบบไม่ throw error
กลับแม้ล้มเหลว

---

## หมวดที่ 1 — Assets & Lifecycle

### `assets.ts` — CRUD หลักของอุปกรณ์ + เคลื่อนย้าย
`issueAsset` `returnAsset` `markAssetLost` `receiveAsset` `sendToRepair` `returnFromRepair`
`retireAsset` `updateDisposal` `createAsset` `createAssetsBulk` `deleteAsset` `assetIdTaken`
`nextAssetId` `updateAsset` `bulkChangeStatus` `bulkInspect` `changeStatus` `updateComputerSpec`
`updateMobileDetail` `updatePhoneDetail` `updatePrinterDetail` `updateNetworkDetail`
`findDuplicatePhoneNumbers` `getAssetFieldOptions` `getAddAssetFormData` `getEditAssetFormData`
`correctMovement` `deleteMovementHard`

Guard หลัก: `requireCap("asset:write")` (เขียนทั่วไป), `requireCap("asset:delete")` (ลบถาวร) —
ทุกการเปลี่ยนสถานะ (`issueAsset`/`returnAsset`/`retireAsset` ฯลฯ) สร้างแถว `AssetMovement` เสมอเพื่อ
เก็บประวัติ (ตาม Business Rule ข้อ 3 ใน `CLAUDE.md`) · `correctMovement`/`deleteMovementHard` ใช้
กลไก void-แล้วสร้างใหม่ ไม่แก้ทับของเดิม (audit trail ไม่ขาด) · `deleteAsset` เก็บ
`DeletedAssetSnapshot` ก่อนลบเสมอ (กู้คืนได้จากถังขยะ)

⚠️ `getAddAssetFormData`/`getEditAssetFormData` ไม่มี guard ตรงในตัวเอง — พึ่งพา guard ภายในของ
ฟังก์ชันย่อยที่เรียกซ้อน (`nextAssetId`/`getAssetFieldOptions` มี `requireAuth()`)

### `asset-components.ts` — BOM (ชิ้นส่วนประกอบ)
`listActiveComponentSpecFields` `listActiveComponents` `addComponent` `updateComponent`
`markComponentRemoved` `reactivateComponent` `deleteComponent`
Guard: `requireCap("asset:write")` (เขียน), `requireStaff()` (อ่าน) — ทุกจุดเขียนเรียก
`syncComponentSpec` sync ค่ากลับไปช่อง "สเปคเครื่อง" ของ `Asset`

### `asset-problem-notes.ts` — บันทึกสาเหตุที่แท้จริง
`createProblemNote` `markProblemNoteResolved` — Guard: `requireCap("asset:write")` — append-only

### `asset-room.ts` — ผูกอุปกรณ์เข้าห้อง (ผังอาคาร)
`listRoomOptions` `bulkAssignRoomByDepartment` `setAssetRoom` `listBuildingFloorRoomTree`
Guard: `requireCap("asset:write")` ส่วนใหญ่, `bulkAssignRoomByDepartment` ใช้
`requireCap("masterdata:manage")` (สูงกว่า เพราะกระทบทั้งแผนก)

### `lifecycle.ts` — อายุใช้งานอุปกรณ์
`saveLifecycleConfig` — Guard: `requireAdmin()`

### `ups-battery.ts` — ประวัติเปลี่ยนแบตเตอรี่ UPS
`addBatteryReplacement` `deleteBatteryReplacement` `updateBatteryReplacement` `updateBattery`
`deleteBattery` `addBatteryToReplacement` — Guard: `requireCap("asset:write")` ทั้งหมด, ทุกจุดเขียน
recompute `AssetUpsDetail` summary ใหม่เสมอ

### `printer-toner.ts` — ประวัติเปลี่ยนหมึกพิมพ์
`addTonerReplacement` `deleteTonerReplacement` — Guard: `requireCap("asset:write")`

### `defects.ts` — รายการชำรุด/สูญหาย
`deleteDefectEntry` `updateDefectEntry` — Guard: `requireCap("asset:write")` — ใช้กลไก void ไม่ลบจริง
เหมือน `correctMovement`

### `license-keys.ts` — คลังคีย์ลิขสิทธิ์ (Windows/software)
`addLicenseKeys` `assignLicenseKey` `unassignLicenseKey` `deleteLicenseKey` `revealLicenseKey`
Guard: `requireCap("software:write")` ยกเว้น `revealLicenseKey` ใช้ `requireCap("secret:reveal")`
(สูงกว่า — ถอดรหัสดูคีย์เต็ม) `assignLicenseKey` ใช้ atomic `updateMany` กัน race condition

---

## หมวดที่ 2 — Facilities (สถานที่/เครือข่าย/ผังอาคาร)

### `floorplan.ts` — ผังชั้น 3 มิติ
`addPlacement` `movePlacement` `renameRoom` `removePlacement` `createFloor` `updateFloor`
`deleteFloor` `createRoom` `seedFloorRoomsFromConfig` `updateRoom` `deleteRoom` `setFloorOutline`
`updateBuildingShape` `createBuilding` — Guard: `requireCap("network:write")` ทั้งหมด

### `racks.ts` — แร็คเครือข่าย/IPAM
`createRack` `updateRack` `deleteRack` `addRackDevice` `removeRackDevice` `moveRackDevice`
`upsertNetworkPort` `swapNetworkPortSlots` — Guard: `requireCap("network:write")` ทั้งหมด — ตำแหน่ง U
ในตู้เช็คการซ้อนทับผ่าน Serializable transaction

### `sites.ts` — สาขา/อาคาร (`Site` table)
`renameSite` `createSite` `setSiteKind` `deleteSite` `updateSiteCoords` `updateSiteDetails`
`uploadSitePhoto` `removeSitePhoto` — Guard: `requireCap("network:write")` ทั้งหมด

### `site-rooms.ts` — จัดการห้องผ่านหน้า Settings
`listSiteFloorsWithRooms` (guard: `requireAuth()`), `createRoomForSite` (guard:
`requireCap("network:write")`)

### `branch-locations.ts` — สถานที่ย่อยในสาขา (`Asset.location` free-text ↔ ตาราง)
`listBranchLocations` `addBranchLocation` `renameBranchLocation` `deleteBranchLocation`
`mergeBranchLocations` `listLegacyLocations` — Guard: อ่าน `requireStaff()`, เขียน
`requireCap("masterdata:write")`

### `phone-directory.ts` — เบอร์โทรลอย (ไม่ผูก asset)
`createPhoneDirectoryEntry` `updatePhoneDirectoryEntry` `deletePhoneDirectoryEntry` — Guard:
`requireCap("network:write")` — ลบจริง ไม่ soft-delete

### `sim.ts` — ทะเบียนซิมการ์ด
`listUnlinkedSimAssets` `createSim` `updateSim` `deleteSim` — Guard: `requireCap("network:write")`
ทุกฟังก์ชัน (⚠️ `listUnlinkedSimAssets` เป็น read-only แต่ใช้ cap เดียวกับ write เข้มกว่าที่จำเป็น
เทียบกับ pattern อื่น) `deleteSim` เป็น soft-delete

---

## หมวดที่ 3 — Repairs & Service Desk

### `repairs.ts` — ใบงานซ่อม/เคลม (ทั้งเครื่อง)
`openRepair` `updateRepair` `closeRepair` `cancelRepair` `approveRepair` `revokeRepairApproval`
`addRepairComment` `deleteRepairComment` `deleteRepairTicket` `deleteAssetRepairHistory`
Guard: `requireCap("repair:write")` ส่วนใหญ่, `approveRepair`/`revokeRepairApproval` ใช้
`requireCap("repair:approve")` (แยกจาก write — วงเงินอนุมัติ) ทุกจุดเปิด/ปิดใบ sync กลับไปยัง
`RepairRequest` ต้นทางถ้ามี (`syncRequestFromTicket`)

### `repair-requests.ts` — คำร้องแจ้งซ่อมจากฟอร์มสาธารณะ (IT/HIS/CRM)
`getRequestDetail` `updateRequestStatus` `markRequestReviewing` `closeRequest` `reopenRequest`
`convertRequestToTicket` `convertRequestAndIssueParts` `assignRequest` `setRequestCommittedDueDate`
`setRequestResolution` `setRequestPriority` `transferRequestStream` `deleteRequest`
`bulkUpdateRequestStatus` `bulkAssignRequests` — Guard: `requireCap("repair:write")` เกือบทั้งหมด
(⚠️ `getRequestDetail` ใช้แค่ `requireAuth()` เพราะเป็น read-only) `transferRequestStream` ใช้โอน
คำร้องข้าม IT↔HIS↔CRM พร้อม reset สถานะ/ผู้รับผิดชอบ (ดู ADR-0010)

### `component-repair.ts` — ส่งซ่อมเฉพาะชิ้นส่วน (ไม่ใช่ทั้งเครื่อง)
`listLinkableOpenTickets` `addComponentAndLinkTicket` `linkTicketToComponent`
`sendComponentToRepair` `returnComponentFromRepair` — Guard: `requireCap("repair:write")` (บาง
ฟังก์ชันต้องผ่าน **สองชั้น**: `addComponentAndLinkTicket` ต้องมีทั้ง `repair:write` และ `asset:write`)
`returnComponentFromRepair` บังคับกรอก `wipeMethod` ถ้าชิ้นส่วนเป็น storage/other (ดู ADR wipe evidence)

### `maintenance-visits.ts` — งานบำรุงรักษาเชิงป้องกัน (ช่างนอก)
`createMaintenanceVisit` `addVisitRound` `updateVisitRound` `deleteVisitRound` `signVisitRound`
`clearVisitRoundSignature` `setVisitCompletedDate` `updateVisitHeader` `updateVisitDetails`
`completeMaintenanceVisit` `cancelMaintenanceVisit` `deleteMaintenanceVisit` — Guard:
`requireCap("repair:write")` ทั้งหมด (คนละระบบจาก `PmSchedule`/PM — ดู CLAUDE.md เรื่อง MaintenanceVisit vs PmSchedule)

### `request-streams.ts` — ประเภทคำร้อง (IT Support/HIS/CRM) ตั้งค่าได้
`listRequestStreams` `createRequestStream` `updateRequestStream` `deleteRequestStream` — Guard:
`requireCap("masterdata:write")` — stream ระบบ (`isSystem`) ลบไม่ได้

### `ticket-fields.ts` — ฟิลด์ฟอร์มแจ้งปัญหาสาธารณะ (ตั้งค่าได้ต่อ stream)
`listTicketFields` `upsertTicketField` `deleteTicketField` `setTicketFieldActive`
`reorderTicketFields` — Guard: อ่าน `requireStaff()`, เขียน `requireCap("repair:write")` — ฟิลด์
ระบบแก้ไข/ลบได้จำกัด

### `incidents.ts` — ทะเบียนเหตุขัดข้องระบบ (ต้นทาง KPI M3)
`saveIncident` `deleteIncident` `escalateRequestToIncident` — Guard: `requireCap("kpi:write")`
ยกเว้นลบใช้ `requireCap("kpi:admin")` (สูงกว่า)

---

## หมวดที่ 4 — Design, Improvement Ideas & Knowledge Base

### `design-requests.ts` — คำร้องงานกราฟิก (พร้อมกลไกหยุดนาฬิกา)
`listDesignRequests` `getDesignRequest` `acceptDesignRequest` `assignDesignRequest`
`updateDesignRequestStatus` `cancelDesignRequest` `startDesignPause` `resumeDesignRequest`
`deliverDesignRequest` `editDesignPause` `updateCommittedDueDate` `updateDesignRequestDetails`
`deleteDesignRequest` — Guard: `requireCap("design:write")` ทั้งหมด — ตรรกะเปลี่ยนสถานะ/ตรวจ
ทับซ้อนของ pause อยู่แยกใน `design-requests.pure.ts` (ทดสอบได้ล้วน ไม่ต้องแตะ DB)

### `design-work-types.ts`
`saveDesignWorkTypes` — Guard: `requireCap("masterdata:write")`

### `improvement-ideas.ts` — คลังไอเดียปรับปรุงระบบ
`getIdea` `setIdeaStatus` `toggleIdeaPublished` `promoteIdeaToProject` `deleteIdea` — Guard:
`requireCap("idea:write")` ทั้งหมด — `promoteIdeaToProject` สร้าง `BudgetProject` draft ในทรานแซกชัน
เดียวกับการเปลี่ยนสถานะ (ดู ADR-0016)

### `kb.ts` — คลังความรู้ (Knowledge Base)
`createKbArticle` `updateKbArticle` `recordKbArticleView` `voteKbArticleFeedback`
`setKbArticleStatus` `deleteKbArticle` — Guard: `requireCap("kb:write")` ยกเว้น
**`recordKbArticleView`** และ **`voteKbArticleFeedback`** ⚠️ **ไม่มี guard เลย (ตั้งใจ)** — หน้า
สแกน QR สาธารณะไม่ล็อกอิน กันโหวตซ้ำแค่ฝั่ง client (localStorage) เท่านั้น

### `kb-ai.ts` / `kb-category.ts`
`generateKbDraftFromDoc` (guard: `requireCap("kb:write")`, เรียก Gemini ไม่เขียน DB) ·
`createKbCategory` `renameKbCategory` `deleteKbCategory` (guard: `requireAdmin()`)

### `welcome.ts` / `service-hub.ts`
`getWelcomeCard` (guard: `requireAuth()`) · `saveServiceHubOverrides` (guard:
`requireCap("masterdata:write")` — ข้อความ override การ์ดหน้า `/service`)

---

## หมวดที่ 5 — Stock, Procurement, Vendor & Software

### `stock.ts` — คลังอะไหล่/ของสิ้นเปลือง
`createStockItem` `updateStockItem` `deactivateStockItem` `deleteStockItemPermanently`
`deleteStockTransaction` `uploadStockItemImage` `removeStockItemImage` `receiveStock`
`returnStock` `issueStock` `issueStockToCustomer` `issueStockToInternal` `adjustStock` — Guard:
`requireCap("stock:write")` ทั้งหมด — แกนกลางคือ `moveStock` (private) ใช้ atomic
increment/decrement กัน race · `issueStockToInternal` แปลงของคลังเป็น `Asset` จริงได้ (auto-gen
asset_id)

### `stock-count.ts` / `stocktake.ts` — นับสต็อก/ตรวจนับครุภัณฑ์
`openCountSession` `listCountSessions` `getCountSessionDetail` `recordCount` `confirmCountLine`
`closeCountSession` (guard: `requireCap("stock:write")`) · `openSession` `recordScan`
`confirmLocationUpdate` `closeSession` (guard: `requireCap("asset:write")`) `getSessionProgress`
`getDiscrepancies` `listSessions` (guard: `requireAuth()`) — ใช้ Serializable transaction กันเปิด
รอบซ้อน/ยืนยันซ้ำ

### `procurement-requests.ts` — คำร้องขอเบิก/จัดซื้อ
`createProcurementRequest` `setProcStatus` `rejectRequest` `reopenProcRequest` `markOrdered`
`receiveItemToStock` `issueRequestItem` `cancelRequest` `deleteRequest` `markProcurementRequestRead`
`addRequestItem` `updateRequestItem` `cancelRequestItem` `markItemAwaitingStock` — Guard:
`requireCap("procurement:write")` เกือบทั้งหมด ยกเว้น `markProcurementRequestRead` ใช้แค่
`requireAuth()` — `issueRequestItem` รองรับ 4 โหมดจ่าย (direct_asset/internal/customer/consumable)
เรียก action ของโมดูล assets/stock ต่อ

### `contracts.ts` / `vendor.ts` — สัญญา & ผู้จำหน่าย
`createContract` `updateContract` `deleteContract` (guard: `requireCap("contract:write")`) ·
`listVendors` `createVendor` `renameVendor` `uploadVendorLogo` `removeVendorLogo` `setVendorStatus`
`vendorUsage` `deleteVendor` `mergeVendors` `addVendorContact` `updateVendorContact`
`deleteVendorContact` `setPrimaryContact` — Guard: อ่าน `requireStaff()`, เขียนทั่วไป
`requireCap("masterdata:write")`, ลบ/รวม `requireCap("masterdata:manage")` (สูงกว่า)

### `software.ts` / `software-register.ts` — ลิขสิทธิ์ซอฟต์แวร์ & ทะเบียน ISO
`createSoftware` `updateSoftware` `setSoftwareCancelled` `deleteSoftware` `uploadSoftwareLogo`
`revealSoftwareLicenseKey` `removeSoftwareLogo` `addLicenseManualSeat`
`deleteLicenseManualSeat` — Guard: `requireCap("software:write")` ยกเว้น `revealSoftwareLicenseKey`
ใช้ `requireCap("secret:reveal")` (ถอดรหัสดูคีย์จริง, มี audit log ทุกครั้ง) ·
`createSoftwareRegisterEntry` `updateSoftwareRegisterEntry` `cancelSoftwareRegisterEntry`
`reactivateSoftwareRegisterEntry` `uploadSoftwareRegisterLogo` `removeSoftwareRegisterLogo` — Guard:
`requireCap("software:write")` — ออกเลขทะเบียน `INT/EXT-หมวด-พ.ศ.-NNNN`

### `inspections.ts`
`markInspection` `removeInspection` — Guard: `requireCap("asset:write")` — บันทึกตรวจเช็คประจำปี

---

## หมวดที่ 6 — Budget, KPI & PM

### `budget.ts` / `budget-projects.ts` — แผนงบประมาณ & โครงการ (Gantt)
`listBudgetCategories` `getOrCreatePlan` `upsertBudgetLine` `deleteBudgetLine`
`setBudgetPlanStatus` `requestPlanChange` `decidePlanChange` `listPlanChangeRequests`
`createExpense` `updateExpense` `deleteExpense` `upsertBudgetProject` `deleteBudgetProject` ·
`upsertProjectActivity` `deleteProjectActivity` `moveProjectActivity` `toggleActivityWeek`
`setProjectDocStatus` `closeProject` `upsertProjectIssue` `deleteProjectIssue`
`requestProjectChange` `decideProjectChange` `importProjectActivities` `setExpenseProject` —
Guard: เขียนทั่วไป `requireCap("budget:write")`, อนุมัติ/ปลดล็อกเอกสาร `requireCap("budget:approve")`
(ระบบเอกสารมีสถานะ ร่าง→จัดทำ→ตรวจสอบ→อนุมัติ — แก้หลังอนุมัติต้องมีสิทธิ์ approve เพิ่ม) ·
`toggleActivityWeek` ใช้ `requireAuth()` แต่เช็คสิทธิ์ละเอียดเองผ่าน `canMarkActual()`
(P.I.C./budget:write/budget:approve)

### `kpi.ts` / `kpi-ai.ts` / `kpi-export.ts` / `kpi-form-templates.ts` / `kpi-records.ts` / `kpi-summary.ts`
`saveKpiEntry` `saveKpiNote` `lockKpiPeriod` (guard: `requireCap("kpi:write")`) ·
`unlockKpiPeriod` `updateKpiMetric` `saveKpiProjectDepartments` (guard:
`requireCap("kpi:admin")` — สูงกว่า write) · `generateKpiNoteDraft` (guard:
`requireCap("kpi:write")`, เรียก Gemini ไม่เขียน DB) · `getKpiExportData` `getKpiPeriodRecords`
`getKpiSummarySpec` (guard: `requireAuth()`, read-only) · `uploadKpiFormTemplate`
`deleteKpiFormTemplate` `saveKpiFieldPlacements` `getKpiFormTemplateData` (guard:
`requireCap("kpi:admin")`)

### `pm.ts` / `pm-auto-check.ts` / `pm-form-templates.ts` / `pm-labels.ts` — บำรุงรักษาเชิงป้องกัน (IT ตรวจเอง)
`createPmSchedule` `updatePmChecklistItem` `savePmProgress` `completePmSchedule` `createPmBatch`
`deletePmSchedule` `deletePmBatch` `uploadPmFormTemplate` `deletePmFormTemplate`
`savePmFieldPlacements` `getPmFormTemplateData` `getOrCreatePmPublicToken`
`getOrCreatePmPublicTokens` — Guard: `requireCap("pm:write")` ทั้งหมด · `getPmAutoCheckConfig`
`savePmAutoCheckConfig` ใช้ `requireAdmin()` (เกณฑ์ auto-check ระดับระบบ)

---

## หมวดที่ 7 — Access Requests, M365 & Loans

### `access-requests.ts` — คำขอสิทธิ์ใช้งานระบบ (FM-IT-01/09/10)
`createAccessRequest` `linkAccessRequestEmployee` `updateAccessRequestName`
`updateAccessRequestSystems` `decideAccessStep` `cancelAccessRequest` `softDeleteAccessRequest`
`acknowledgeAccessRequest` `getEmployeeCurrentSystems` `createRevokeFromGrant`
`toggleProvisionTask` `issueOutcomeNotice` `revealAccessNationalId` `revealEmployeeNationalId`
`loadAccessRequestDetail` `getAccessRequestPulse` — Guard: `requireCap("access:write")` ทั่วไป,
`requireCap("access:provision")` (เช็คลิสต์งาน IT), `requireCap("access:password:reveal")` (ดูเลข
บัตรประชาชน) · ⚠️ **`acknowledgeAccessRequest`** ไม่มี guard สิทธิ์ระบบ — ใช้ `trackToken` แทน
(public, ตั้งใจ) · `loadAccessRequestDetail`/`getAccessRequestPulse` ใช้แค่ `requireAuth()`

### `access-approval-links.ts` / `access-approval-public.ts` — ลิงก์อนุมัติเฉพาะกิจ (ไม่มีบัญชี)
`issueApprovalLink` `revokeApprovalLink` `listApprovalLinks` (guard:
`requireCap("access:write")`) · ⚠️ **`loadApprovalByToken`** และ **`decideByToken`** ไม่มี auth
เลย — เป็น public action สำหรับหน้า `/approve-access/[token]` ที่ไม่ต้องล็อกอิน ใช้ **token ที่แฮชเก็บ
ใน DB + ตรวจ `tokenState()`** (expired/used/revoked/not_your_turn) แทน เป็นการออกแบบตั้งใจ ไม่ใช่
ช่องโหว่ที่ตกหล่น — ผลลัพธ์ที่คืนกลับกรองไม่ให้มี PII หลุด

### `access-approval-templates.ts` — ตั้งค่าสายอนุมัติ/ระบบที่ขอได้
`saveApprovalTemplate` `upsertSystemOption` `deleteSystemOption` `upsertSystemOptionVariant`
`deleteSystemOptionVariant` `upsertProvisionTaskTemplate` `deleteProvisionTaskTemplate` — Guard:
`requireCap("access:template")` · `setDepartmentHead` ใช้ `requireCap("masterdata:write")`

### `access-form-templates.ts` — แม่แบบ PDF (พิมพ์ทับต้นฉบับ)
`uploadAccessFormTemplate` `deleteAccessFormTemplate` `saveFieldPlacements`
`getAccessFormTemplateData` — Guard: `requireCap("access:template")`

### `line-link.ts` — ผูกบัญชี LINE
`generateLineLinkCode` `unlinkLine` — Guard: `requireCap("access:template")`

### `m365.ts` — Microsoft 365 Graph integration
`runM365SyncNow` `saveM365SkuMapping` (guard: `requireAdmin()`) · `assignM365License`
`issueM365Password` (guard: `requireCap("access:provision")`, เรียก Graph API จริง — รหัสผ่าน
ไม่เก็บลง DB เด็ดขาด)

### `loans.ts` — ยืม-คืนอุปกรณ์
`createLoanDirect` `approveLoan` `cancelLoan` `markLoanPickedUp` `markLoanReturned`
`setAssetsLoanable` `setAssetLoanAccessories` `extendLoan` `updateLoanBorrower` — Guard:
`requireCap("asset:write")` ทั้งหมด — เช็ค conflict การจองผ่าน Serializable transaction

---

## หมวดที่ 8 — Admin, Settings & Master Data

### `masterdata.ts` — พนักงาน & แผนก (ทะเบียนกลาง)
`listEmployees` `renameEmployee` `mergeEmployees` `createEmployee`
`createEmployeeFromM365Unmatched` `updateEmployee` `getEmployeeHistory` `setEmployeeActive`
`deleteEmployee` `importEmployees` `listDepartments` `renameDepartment` `createDepartment`
`deleteDepartment` `mergeDepartments` — Guard: อ่าน `requireStaff()`, เขียนทั่วไป
`requireCap("masterdata:write")`, รวม/ลบ `requireCap("masterdata:manage")` (สูงกว่า — กระทบ FK
หลายตาราง)

### `users.ts` — บัญชีผู้ใช้ระบบ (AppUser + Supabase Auth)
`listUsers` `backfillUserEmployees` `grantUserFromEmployee` `createUser` `updateUser`
`deleteUser` `setUserRole` `setUserActive` `resetUserPassword` — Guard:
`requireCap("users:manage")` ทั้งหมด (⚠️ `resetUserPassword` ไม่มี `logAudit` ต่างจากฟังก์ชันอื่นใน
ไฟล์เดียวกัน — เป็นช่องโหว่ accountability เล็กน้อย) · `changeOwnPassword` — Guard: `getOperator()`
(session ตัวเอง)

### `permissions.ts` — mapping role→capability
`getRolePermissions` `setRolePermissions` — Guard: `requireCap("users:manage")` — ห้ามแก้สิทธิ์ของ
role admin

### `position.ts` — ตำแหน่งงาน
`listPositions` `createPosition` `renamePosition` `deletePosition` `mergePosition` — Guard:
`requireStaff()`(อ่าน)/`requireCap("masterdata:write")`(เขียน)/`requireCap("masterdata:manage")`(รวม)

### `holidays.ts` — วันหยุดองค์กร & เวลาทำการ (มีผลต่อ SLA/KPI)
`addHoliday` `removeHoliday` `copyHolidaysFromYear` `saveBusinessHours` — Guard:
`requireCap("kpi:admin")` ทั้งหมด (ตั้งใจใช้ cap นี้เพราะกระทบการคำนวณ SLA/KPI โดยตรง)

### `custom-fields.ts` / `field-defs.ts` — ฟิลด์ที่ตั้งค่าได้ต่อหมวดอุปกรณ์
`listCustomFields` (guard: `requireCap("asset:write")`), `upsertCustomField` `deleteCustomField`
`reorderCustomFields` (guard: `requireCap("masterdata:manage")`) · `listFieldDefs`
`resolveBaseFieldConfig` (guard: `requireCap("asset:write")`), `upsertFieldDef` `reorderFieldDefs`
(guard: `requireCap("masterdata:manage")`) · ⚠️ `validateBaseRequired` ไม่มี guard ตรง — พึ่ง
`resolveBaseFieldConfig` ที่เรียกซ้อนอยู่

### `app-settings.ts` — คีย์-ค่าตั้งค่าระบบทั่วไป
⚠️ **`getAppSettings`** ไม่มี guard เลย (ตั้งใจ — เรียกเฉพาะจากหน้าสาธารณะ/cron/internal ที่มี auth
ชั้นอื่นแล้ว **ห้าม import จาก client component เด็ดขาด**) · `setAppSettings`
`saveTicketConfig` — Guard: `requireCap("repair:write")`

### `bulk-import.ts` — นำเข้าทะเบียนพนักงาน/อุปกรณ์จาก Excel
`previewBulkImport` `applyBulkImport` — Guard: `requireCap("import:run")` — `applyBulkImport` ใช้
transaction ขนาดใหญ่ (timeout 60s ตาม lesson จาก handoff "bulk import 2 บั๊ก")

### `external-api-keys.ts` — จัดการ API key ให้ระบบภายนอกดึงข้อมูล (ดู API.md § 6 "External Data API")
`listExternalApiKeys` `createExternalApiKey` `revokeExternalApiKey` — Guard: `requireAdmin()` ทั้งหมด
(มอบสิทธิ์ดึงข้อมูลออกนอกระบบ = งาน sensitive สูงสุดเทียบเท่า backup/notify config) — key เก็บเฉพาะแฮช
sha256 (`ExternalApiKey.keyHash`), `createExternalApiKey` คืน key จริงให้ครั้งเดียวตอนสร้าง (ไม่มีทาง
ดูซ้ำ ต้องออกใหม่แทนถ้าทำหาย) `revokeExternalApiKey` ไม่ลบแถวทิ้ง (เก็บเป็นประวัติ)

---

## หมวดที่ 9 — Agent Computers, Notify, Alerts & Media

### `agent-computers.ts` — จัดการเครื่อง Agent (ฝั่งแอดมิน ไม่ใช่ตัว agent เอง — ดู API.md สำหรับ `/api/agent/*`)
`updateAgentDeviceSerial` `linkAgentDeviceToAsset` `bulkLinkAgentDevices`
`unlinkAgentDeviceFromAsset` `deleteAgentDevice` `resetAgentDeviceSecret` `requestFullScan`
`requestFullScanAll` `rotateAgentSecretNow` `addBlacklistEntry` `toggleBlacklistEntry`
`removeBlacklistEntry` `addEdrProductName` `toggleEdrProductName` `removeEdrProductName` — Guard:
`requireCap("agent:write")` ทั้งหมด — `requestFullScan` แค่ตั้ง flag รอ agent มาเช็คเอง (ไม่ push
คำสั่งไปเครื่องจริงเพราะ hosting บน Vercel เข้าเครื่อง LAN ไม่ได้)

### `notify.ts` / `notify-popup.ts` / `push-subscriptions.ts` — ช่องทางแจ้งเตือน
`sendTestDigest` `getNotifyStatus` `saveNotifyConfig` `getDiscordChannelStatus`
`saveDiscordChannelWebhook` `sendTestDiscordChannel` `sendTestTelegram`
`getRecentNotifyLog` — Guard: `requireAdmin()` ทั้งหมด (ค่ากลาง secret ของทั้งองค์กร) ·
`getMyPopupSettings` `savePopupCategories` `resetPopupCategoriesToDefault`
`clearNotifications` (guard: `requireAuth()` — ตั้งค่าส่วนตัว sync ข้ามอุปกรณ์ผ่าน `NotifyState`) ·
`subscribePush` `unsubscribePush` `isEndpointSubscribed` (guard: `requireAuth()` — Web Push)

### `alerts.ts` / `alert-acks.ts` — สรุป/รับทราบการแจ้งเตือน
`getAlertPulse` `getAlertSummary` (guard: `requireAuth()`, ครอบ try/catch คืนค่า default เงียบถ้า
error) · `ackAlert` `unackAlert` (guard: `requireCap("alert:ack")`)

### `media.ts` — อัปโหลด/ลบไฟล์แนบทุกโมดูล (ไฟล์ใหญ่ที่สุดในกลุ่มนี้ ~25 ฟังก์ชัน)
ครอบคลุมรูปอุปกรณ์/ผู้ใช้/พนักงาน, คลิปวิดีโอ performance, ไฟล์แนบ movement/repair/maintenance/loan/
contract/kb/asset/software-register/budget-project, ลายเซ็นตัวเอง — Guard: ตรง capability ของแต่ละ
โมดูลที่ไฟล์นั้นสังกัด (`asset:write`, `repair:write`, `contract:write`, `kb:write`,
`software:write`, `budget:write`, `performance:write`) · `saveMySignature`/`deleteMySignature`/
`setShowSignatureImage` ใช้ `requireAuth()` เท่านั้น (แก้ของตัวเองเสมอ)

### `export-bulk.ts` / `backup.ts`
`getBulkExportData` (guard: `requireStaff()`, read-only) · `runManualBackup` `fetchBackupList`
`downloadBackup` `removeBackup` `getNextRestoreDrillDue` `setNextRestoreDrillDue`
`runIntegrityCheckNow` `getLastRestoreDrillSummary` — Guard: `requireCap("backup:manage")` ทั้งหมด

---

## หมวดที่ 10 — Session, Audit, Trash & Lookups

### `trash.ts` — ถังขยะกลาง (14 ประเภทข้อมูล)
`listTrash` (guard: `requireStaff()`) · `restoreItem` (guard: `requireStaff()`, กู้คืน asset ต้องมี
`asset:write` เพิ่ม) · `purgeItem` (guard: `requireAdmin()` — ลบถาวรจริง พร้อมลบไฟล์แนบใน storage)

### `secrets.ts` — ถอดรหัสข้อมูลลับ (นอกเหนือจาก license key)
`revealSecret` `revealNetworkLogin` `revealHikconnectPass` — Guard: `requireCap("secret:reveal")`
ทั้งหมด, ทุกครั้งที่เปิดดูบันทึก `logAudit` (action "view")

### `sessions.ts`
`revokeUserSession` — Guard: `requireCap("sessions:manage")` — บังคับ sign-out ผู้ใช้ทุกอุปกรณ์ผ่าน
Supabase Admin API

### `login-guard.ts` — ป้องกัน brute-force ตอน login
`signIn` — ⚠️ ไม่มี guard สิทธิ์ (เป็น public entry point สำหรับ login เอง) มี **rate-limit
DB-backed** ในตัว (`isLocked()` เช็คก่อนเรียก Supabase, `recordLoginFailure()` เป็น internal ไม่
export)

### `lookups.ts` — ค้นหา/dropdown ทุกโมดูล (ไฟล์ใหญ่สุด ~20 ฟังก์ชัน read-only)
`searchEmployees` `searchItStaff` `searchItTechnicians` `searchItDeptEmployees`
`searchAssetsAny` `getEmployeeAssets` `searchAssetsWithRepairs` `searchAssetsByCategory`
`getRepairAssetExtras` `listCategories` `listVendors` `listTechnicianNames`
`listHandedOverByNames` `listLoanAccessoryNames` `listTonerCartridgeModels`
`listRackLocations` `listPortRoomLabels` `listSoftwarePublishers` `listVendorServiceTypes`
`resolveScanToAssetHit` `resolveScan` `searchAll` (topbar global search — 15 entity) `searchStockItems`
— **ทุกฟังก์ชัน Guard เดียวกันหมด: `requireAuth()`** เพราะเป็น read-only ล้วน

### `links.ts` — ผูกอุปกรณ์ลูก-แม่ (peripheral linking)
`linkAssetToParent` `unlinkDevice` (guard: `requireCap("asset:write")`, กันผูกวนลูปด้วย
`wouldCreateCycle`) · `searchLinkableDevices` (guard: `requireAuth()`)

### `track-lookup.ts` — ตรวจรหัสติดตามสาธารณะ
`resolveTrackToken` — ⚠️ ไม่มี guard เลย (public, ไม่ล็อกอิน) และ**ไม่มี rate-limit** — เช็คทีละ
ตาราง (repair/procurement/loan/access/design/idea) ตามลำดับ

### `performance.ts` — บอร์ดประเมินผลพนักงาน (ทักษะ/วันลา)
`listBoardData` (guard: `requireStaff()`) · `addSkill` `renameSkill` `deleteSkill` `setSkillLevel`
`addLeaveEntry` `deleteLeaveEntry` (guard: `requireCap("performance:write")` + กัน
`assertNotEditingSelf` ยกเว้น admin) · `saveLeaveQuotaConfig` (guard: `requireAdmin()`)

---

## สรุปจุดที่ควรระวัง (Security Notes)

รวบรวมจากทุกกลุ่มที่สำรวจ — ส่วนใหญ่เป็น**การออกแบบตั้งใจ**ให้เป็น public entry point ไม่ใช่บั๊ก
แต่ควรรู้ไว้เผื่อแก้ไฟล์เหล่านี้ต่อในอนาคต:

| ไฟล์ | ฟังก์ชัน | สถานะ |
|---|---|---|
| `app-settings.ts` | `getAppSettings` | ไม่มี guard — ตั้งใจ ห้าม import จาก client component |
| `kb.ts` | `recordKbArticleView`, `voteKbArticleFeedback` | ไม่มี guard — หน้า QR สาธารณะ กันซ้ำแค่ client-side |
| `access-requests.ts` | `acknowledgeAccessRequest` | ไม่มี guard สิทธิ์ — ใช้ `trackToken` แทน |
| `access-approval-public.ts` | `loadApprovalByToken`, `decideByToken` | ไม่มี auth — ใช้ token hash + `tokenState()` แทน (ตั้งใจ) |
| `login-guard.ts` | `signIn` | ไม่มี guard — public login, มี rate-limit DB-backed |
| `track-lookup.ts` | `resolveTrackToken` | ไม่มี guard **และไม่มี rate-limit** — จุดที่ควรพิจารณาเพิ่ม throttle |
| `field-defs.ts` | `validateBaseRequired` | ไม่มี guard ตรง — พึ่ง guard ของฟังก์ชันที่เรียกซ้อน (เปราะบางถ้าแก้ไฟล์นั้นแล้วลืม) |
| `assets.ts` | `getAddAssetFormData`, `getEditAssetFormData` | ไม่มี guard ตรง — พึ่ง guard ของฟังก์ชันย่อย |
| `users.ts` | `resetUserPassword` | มี guard ครบ แต่**ไม่มี `logAudit`** ต่างจากฟังก์ชันอื่นในไฟล์เดียวกัน |
| `sim.ts` | `listUnlinkedSimAssets` | read-only แต่ใช้ `requireCap("network:write")` (เข้มกว่าที่จำเป็น ไม่ใช่ช่องโหว่) |

**หลักการที่ยึดทั้งระบบ**: ฟังก์ชัน export ทุกตัวใน `"use server"` ไฟล์ต้องมี guard เป็นด่านแรกเสมอ
ยกเว้นกรณีตั้งใจให้เป็น public entry point (ฟอร์มสาธารณะ, token-based auth, login) — ถ้าพบฟังก์ชันที่
ไม่เข้าเงื่อนไขทั้งสองอย่างนี้ ให้ถือว่าเป็นช่องโหว่และแก้ทันที
