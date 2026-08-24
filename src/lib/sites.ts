/**
 * Site.code ของ "อาคาร" ในแคมปัสโรงพยาบาล — ใช้เฉพาะผังชั้น 3 มิติ/IPAM/แร็ค (FloorPlan.siteId, Rack.siteId)
 * ไม่ใช่สาขาจริง (ย้าย Asset.siteId ทั้งหมดออกไปที่ site "HOSPITAL" รวมกันแล้วเมื่อ 2569-08-24 —
 * ดูรายละเอียดที่ CLAUDE.md หัวข้อ Sites) ห้ามเสนอเป็นตัวเลือก "สาขา" ตอนเพิ่ม/แก้อุปกรณ์อีก
 */
export const BUILDING_ONLY_SITE_CODES = ["111", "115", "123", "PERFECT"];
