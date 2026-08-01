/**
 * ป้าย "เวลาที่ผ่านมา" นับจากวันที่เริ่ม (startDate) ของใบยืม — ใช้บอกว่า "ค้างมานานแค่ไหนแล้ว"
 * วันที่ในอนาคต (ยังไม่ถึงวันเริ่มยืม) ไม่มีอะไรให้รายงาน — คืน null แทนที่จะโชว์ "วันนี้" ผิดๆ
 */
export function timeAgo(iso: string): string | null {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (days < 0) return null;
  if (days === 0) return "วันนี้";
  if (days === 1) return "เมื่อวาน";
  return `${days} วันที่แล้ว`;
}
