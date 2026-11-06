/**
 * ช่องเลือก/วันที่/เวลาของ ui/ ที่ผู้เรียกส่งคลาสของหน้าธีม nx มา (nxdm-in, nxrp-sel, nxset-sel ฯลฯ) = "โหมดเปลือกเปล่า"
 * — ตัวควบคุมไม่ใส่พื้น/ขอบ/ความสูง/มุมโค้งของตัวเองเลย ให้คลาสของหน้านั้นกำหนดทั้งหมดเหมือนตอนเป็น <select>/<input> ดิบ
 * (CSS ของหน้า nx ถูกเขียนไว้ให้ select เนทีฟ — scripts/css-select-shim.mjs เติมตัวจับปุ่ม combobox คู่กันทุกกฎ)
 */
export const isNxClass = (c?: string): boolean => !!c && /(^|\s)nx[a-z0-9]*-[a-z0-9]/.test(c);
