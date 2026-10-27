/**
 * Type/ค่าเริ่มต้นของฟอร์มอุปกรณ์ — แยกออกมาจาก components/assets/asset-form.tsx (ซึ่งเป็น
 * "use client" และ import server action หลายตัวที่ลาก "server-only" เข้ามาทางอ้อม) เพื่อให้ไฟล์ที่
 * ต้องการแค่ type/ค่าคงที่ (เช่น asset-prefill.ts และเทสต์ของมัน) ไม่ต้องลากทั้งต้นไม้ของฟอร์มมาด้วย
 */

/** superset ของทุกช่องในฟอร์มอุปกรณ์ — ค่าทั้งหมดเก็บเป็น string (ตัวเลขแปลงตอน submit) ยกเว้น edrInstalled */
export type AssetFormState = {
  // base
  assetId: string; itemType: string; deviceName: string; brand: string; series: string; serialNo: string;
  manufacturerBarcode: string;
  location: string; departmentId: string; siteId: string; dateAdded: string; warrantyEnd: string; purchasePrice: string; purchaseYear: string;
  /** ห้องบนผังอาคาร (FloorRoom.id) — คนละมิติกับ location/siteId เพราะอาคาร 111/115/123/PERFECT
   *  ไม่ใช่ "สาขา" อีกต่อไป (ดู listBuildingFloorRoomTree) ว่าง = ไม่ระบุห้อง */
  floorRoomId: string;
  vendorName: string; status: string; remark: string; screenSize: string; acquisitionSource: string;
  color: string; labelAttached: boolean;
  /** อยู่ในแผนบำรุงรักษาเชิงป้องกัน (PM) ประจำปีไหม — โชว์เฉพาะฟอร์มแก้ไข (server ตั้งค่าเริ่มต้นให้
   *  อัตโนมัติตามหมวดตอนสร้างใหม่ ดู defaultPmRequired ใน pm-types.ts) แก้ทีหลังได้เสมอเพราะเป็นธง
   *  ต่อเครื่อง ไม่ใช่กฎตายตัวตามหมวด */
  pmRequired: boolean;
  /** เลข Advice/เคลมประกันของร้าน (แยกจาก S/N) — บางร้านออกเลขอ้างอิงประกันของตัวเอง */
  warrantyAdvice: string;
  // network / credentials (top-level ที่ dialog ใช้)
  ipAddress: string; loginUser: string; loginPass: string; hikconnectPass: string;
  macAddress: string; firmwareVersion: string; port: string; deviceNumber: string;
  // ป้ายอุปกรณ์ควบคุมการเข้าออก (10) — เช่น "ประตูหน้าตึก A"
  label: string;
  // desk phone (06)
  deskPhone: string;
  // mobile (07/09)
  phoneNumber: string; imei: string; simPackage: string; simPackagePrice: string; simBillingCycle: string;
  numberLabel: string;
  // เครื่องพิมพ์ (14) — printerType = รุ่น/ชนิดเครื่อง, tonerCartridges = รุ่นตลับหมึกที่ใช้อยู่
  // (คนละอันกับประวัติเปลี่ยนหมึก)
  printerType: string; tonerCartridges: string;
  // ทีวี (08) — AssetTvDetail.locationDesc คือ "สถานที่" จริงของทีวี ไม่ใช่ Asset.location
  // (ดู business rule ใน CLAUDE.md + src/lib/untraceable-asset.ts ที่ตัดสิน "ตามหาตัวได้" จากช่องนี้)
  locationDesc: string;
  // computer spec — cpu/ram/vga/storage/motherboard/psu/caseChassis/cooler/otherSpec sync จาก BOM
  // อัตโนมัติทันทีที่มี AssetComponent active ของประเภทนั้น (ดู docs/adr/0007-bom-owns-spec-once-tracked.md)
  // — field()/readOnlyField ใน asset-form.tsx เช็ค existingComponentTypes ตัดสินว่าช่องไหนแก้เองได้
  cpu: string; ram: string; vga: string; storage: string; motherboard: string; psu: string;
  caseChassis: string; cooler: string; otherSpec: string;
  deviceType: string; monitorInfo: string; osLicenseType: string;
  anyDeskId: string; ubuntuId: string; edrInstalled: boolean;
  // ผลตรวจสอบประจำปีงบ 2567/2568 (นำเข้าจาก Excel ตอนแรก) + หมายเหตุอื่น ๆ — ของเก่าจากยุคก่อนมี
  // AssetInspection แบบยืดหยุ่น เก็บไว้เป็นข้อมูลอ้างอิงย้อนหลัง แก้ไขต่อได้
  inspection2567: string; inspection2568: string; etcNote: string;
  // computer secrets (write-only)
  osProductKey: string; msProductKey: string; anyDeskPass: string; ubuntuPass: string; omId: string; omPass: string;
  // mobile/tablet (07/09) เพิ่มเติม — นำเข้าจาก Excel ตอนแรกแต่แก้ผ่านเว็บไม่ได้มาก่อน
  registerOrg: string; softwareVersion: string; mdmEnrolled: boolean;
  // วันหมดอายุซิม (yyyy-mm-dd — ต้นทางแจ้งเตือนกฎข้อ 6) + เครื่องของบริษัท/ส่วนตัว (2569-10-26)
  simExpiry: string; companyOwned: boolean;
  // UPS (05) แบตลูกแรก — เฉพาะตอนเพิ่มเครื่อง ระบบสร้างรายการเปลี่ยนแบตครั้งแรกให้ (ประวัติแบตจัดการที่หน้าเครื่อง)
  upsBatterySerial: string; upsBatteryDate: string; upsBatteryNext: string;
  // ISP (router)
  publicIp: string; dhcpRange: string; ispProvider: string; ispPackage: string; ispMonthlyPrice: string;
  ispContractMonths: string; ispContractEnd: string; ispSpeedDown: string; ispSpeedUp: string;
  // เบอร์ซิม (network/access-point/access-control ที่มีซิมในตัว)
  simNumber: string; simRenewalDate: string;
  // custom fields (per category, config ใน Settings)
  customData: Record<string, string>;
};

/** ค่าเริ่มต้นว่าง — ใช้เป็นฐานทั้ง add (ทั้งก้อน) และ edit (map ทับด้วย init) */
export const BLANK_ASSET_FORM: AssetFormState = {
  assetId: "", itemType: "", deviceName: "", brand: "", series: "", serialNo: "",
  manufacturerBarcode: "",
  location: "", departmentId: "", siteId: "", dateAdded: "", warrantyEnd: "", purchasePrice: "", purchaseYear: "",
  floorRoomId: "",
  vendorName: "", status: "spare", remark: "", screenSize: "", acquisitionSource: "purchase",
  warrantyAdvice: "",
  color: "", labelAttached: false, pmRequired: false,
  ipAddress: "", loginUser: "", loginPass: "", hikconnectPass: "",
  macAddress: "", firmwareVersion: "", port: "", deviceNumber: "",
  label: "",
  deskPhone: "",
  phoneNumber: "", imei: "", simPackage: "", simPackagePrice: "", simBillingCycle: "",
  numberLabel: "",
  printerType: "", tonerCartridges: "",
  locationDesc: "",
  cpu: "", ram: "", vga: "", storage: "", motherboard: "", psu: "", caseChassis: "", cooler: "", otherSpec: "",
  deviceType: "", monitorInfo: "", osLicenseType: "",
  anyDeskId: "", ubuntuId: "", edrInstalled: false,
  inspection2567: "", inspection2568: "", etcNote: "",
  osProductKey: "", msProductKey: "", anyDeskPass: "", ubuntuPass: "", omId: "", omPass: "",
  registerOrg: "", softwareVersion: "", mdmEnrolled: false,
  simExpiry: "", companyOwned: true,
  upsBatterySerial: "", upsBatteryDate: "", upsBatteryNext: "",
  publicIp: "", dhcpRange: "", ispProvider: "", ispPackage: "", ispMonthlyPrice: "",
  ispContractMonths: "", ispContractEnd: "", ispSpeedDown: "", ispSpeedUp: "",
  simNumber: "", simRenewalDate: "",
  customData: {},
};
