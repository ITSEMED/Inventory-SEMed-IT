import type { PmDeviceType } from "@prisma/client";

/** ตัวเลือกที่หน้าแผน PM ส่งให้หน้าต่างสร้างแผน (PM เดี่ยว / รอบ PM) — แยกไฟล์ไว้ให้ทั้งหน้าและหน้าต่างใช้ชนิดเดียวกัน */
export type PmDeviceTypeValue = PmDeviceType;
export type PmCategoryOption = { key: PmDeviceTypeValue; categoryCode: string | null; label: string };
export type EmployeeOption = { id: number; fullName: string };
export type DepartmentOption = { id: number; name: string };

export type PmAssetOption = {
  id: number;
  assetId: string;
  deviceName: string;
  location: string | null;
  /** แสดงผล/ค้นหาเท่านั้น — location ด้านบนคือค่าที่บันทึกลงงาน PM (location ?? แผนก) ห้ามเปลี่ยนความหมาย */
  department?: string | null;
  categoryCode: string;
  categoryName: string;
  deviceType: PmDeviceTypeValue;
};
