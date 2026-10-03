/**
 * code หมวดอุปกรณ์ → หน้ารายการของหมวดนั้น — ไฟล์ธรรมดา (ไม่ใช่ "use client") ใช้ได้ทั้ง server และ client
 * (ห้ามย้ายค่าคงที่แบบนี้ไปไว้ในไฟล์ "use client" แล้วเรียกจาก server component — พังตอนรันจริงแต่ tsc ผ่าน)
 */
export const CATEGORY_ROUTE: Record<string, string> = {
  "01": "/assets/computers", "02": "/assets/monitors", "03": "/assets/peripherals",
  "04": "/assets/accessories", "05": "/assets/ups", "06": "/assets/phones",
  "07": "/assets/tablets", "08": "/assets/tv", "09": "/assets/mobiles",
  "10": "/assets/access-control", "11": "/assets/ap", "12": "/assets/cctv",
  "13": "/assets/network", "14": "/assets/printers", "15": "/software",
};
