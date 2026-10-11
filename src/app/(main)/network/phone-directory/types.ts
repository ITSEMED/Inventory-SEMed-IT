/** ชนิดข้อมูลที่ page.tsx ส่งให้หน้าจอทะเบียนเบอร์โทร (nx-phone-directory.tsx) และหน้าต่างของหน้า */

export type DepartmentOption = { id: number; code: string; name: string };
export type SiteOption = { id: number; name: string };

export type SimKind = "มือถือ" | "แท็บเล็ต" | "เราเตอร์";

export type SimRow = {
  id: number;
  phoneNumber: string;
  imei: string | null;
  carrier: string | null;
  simType: string | null;
  packageName: string | null;
  monthlyPrice: number | null;
  billingCycle: string | null;
  expiryDate: string | null; // yyyy-mm-dd
  /** วันคงเหลือถึงวันหมดอายุ นับตามเวลาไทยฝั่ง server (ติดลบ = เลยมาแล้ว) */
  daysLeft: number | null;
  companyOwned: boolean;
  status: string;
  notes: string | null;
  holderEmployee: { id: number; fullName: string } | null;
  /** ผู้ใช้ของเครื่องที่ซิมผูกอยู่ — แสดงแทนเมื่อซิมไม่ได้ระบุผู้ถือครอง (ผู้ใช้ตัดสิน 2569-10-12) */
  assetHolder: string | null;
  /** ชนิดของเครื่องที่ซิมผูกอยู่ (จากหมวดของอุปกรณ์) · null = ไม่ผูกอุปกรณ์ */
  kind: SimKind | null;
  asset: { id: number; assetId: string; deviceName: string | null; categoryName: string } | null;
};

export type PhoneEntry = {
  source: "asset" | "standalone";
  /** id ที่ใช้แก้/ลบ — เฉพาะเบอร์ลอย (แถวที่ผูก asset แก้ที่หน้าอุปกรณ์) */
  id?: number;
  assetId: number | null;
  assetCode: string | null;
  deviceName: string | null;
  category: string;
  department: string | null;
  site: string | null;
  /** ผู้ใช้และสถานที่ของเครื่องโทรศัพท์ (เฉพาะแถวที่ผูก asset) */
  user: string | null;
  location: string | null;
  number: string;
  kind: "โทรตั้งโต๊ะ" | "มือถือ" | "ซิมเราเตอร์" | "อื่นๆ";
  note?: string | null;
  departmentId?: number | null;
  siteId?: number | null;
};
