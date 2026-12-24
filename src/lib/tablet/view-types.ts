import type { CheckoutRollup, TabletStatus } from "./status.pure";

/** ข้อมูลที่ส่งลง client — ห้ามมี fcmToken หรือความลับใด ๆ (ส่งเป็น hasToken แทน) */
export type TabletCardRow = {
  id: number;
  /** เลขเครื่องที่โชว์ (รหัสทรัพย์สิน) */
  number: string;
  /** "NO" ในข้อมูลเฉพาะของแท็บเล็ต (เลขบนป้ายมุมเครื่อง) — ชื่อที่แสดงและใช้จับคู่เลขจากรูปถ่าย · ไม่มี = แสดงรหัสทรัพย์สิน */
  no: string | null;
  brand: string | null;
  serialNumber: string | null;
  status: TabletStatus;
  /** ผู้ถือ/รายการเบิกปัจจุบัน (เมื่อ PENDING) */
  borrower: string | null;
  dueDate: string | null;
  overdue: boolean;
  /** ปัญหาที่ค้าง (เมื่อ WAIT) */
  problem: string | null;
  device: {
    hasToken: boolean;
    lastCheckinAt: string | null;
    lastLocation: string | null;
    batteryLevel: number | null;
    agentVersion: string | null;
    lastCommandResult: string | null;
    cameraDisabled: boolean | null;
    wifiDisabled: boolean | null;
    bluetoothDisabled: boolean | null;
  } | null;
};

export type TabletCheckoutRow = {
  /** requestGroupToken ของชุดที่เบิก — null = ใบยืมเดี่ยวที่สร้างจากหน้า /loans (คืนที่หน้านั้น) */
  groupToken: string | null;
  key: string;
  company: string;
  chargers: number;
  notes: string | null;
  startDate: string;
  endDate: string;
  createdAt: string;
  createdBy: string | null;
  returnedAt: string | null;
  returnedBy: string | null;
  returnNote: string | null;
  rollup: CheckoutRollup;
  overdue: boolean;
  tablets: { loanId: number; loanNo: string; assetCode: string; label: string; status: string; hasProblem: boolean }[];
};
