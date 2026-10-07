/** ชนิดข้อมูลของทะเบียนซอฟต์แวร์ ISO ที่หน้า list / หน้ารายละเอียด / ฟอร์ม / ใบพิมพ์ ใช้ร่วมกัน (วันที่เป็น ISO string เพราะส่งข้าม server → client) */
export type RegisterRow = {
  id: number;
  registrationNo: string;
  type: "internal" | "external";
  category: "APP" | "UTL" | "SYS";
  name: string;
  description: string | null;
  licenseType: string | null;
  installedDate: string | null;
  installedDateApprox: boolean;
  expiryDate: string | null;
  isPerpetual: boolean;
  priceNote: string | null;
  onPc: boolean;
  onCloud: boolean;
  onServer: boolean;
  status: "active" | "cancelled";
  cancelledAt: string | null;
  cancelledReason: string | null;
  notes: string | null;
  renewalRequested: boolean;
  logoUrl: string | null;
  attachmentCount: number;
  softwareLicenseId: number | null;
  softwareLicenseName: string | null;
  departmentIds: number[];
  departmentNames: string[];
};

export type RegisterLicenseOption = {
  id: number;
  softwareName: string | null;
  totalSeats: number | null;
  expiryDate: string | null;
  installedCount: number;
};
