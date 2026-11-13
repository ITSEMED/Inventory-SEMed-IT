/**
 * แท็ก `unstable_cache`/`updateTag` ของหน้าที่ query หนัก (คนละชุดจาก LOOKUP_TAGS ใน lookups.ts ซึ่ง
 * เป็นแท็กของ "ตารางอ้างอิง" ย่อยๆ — พวกนี้เป็นแท็กของ "ข้อมูลรวมทั้งหน้า" เช่น /stock, /assets)
 *
 * อยู่ไฟล์กลางเพื่อกันพิมพ์ผิด — ผู้เขียน action ที่ทำให้ข้อมูลของหน้าไหนล้าสมัย import ค่าคงที่จากที่นี่
 * แล้วเรียก updateTag(TAG) แทนพิมพ์ string เอง (revalidatePath ไม่ invalidate unstable_cache/Data Cache
 * ให้เอง ต้อง updateTag คู่กันเสมอทุกครั้งที่เพิ่มหน้าใหม่เข้าไปในระบบนี้)
 */
export const PAGE_CACHE_TAGS = {
  stock: "page:stock",
  assets: "page:assets",
  repairsDashboard: "page:repairs-dashboard",
  // /repairs/requests, /his, /crm อ่านตาราง RepairRequest ร่วมกัน (คนละ streamId) — ทั้ง 3 ใช้แท็ก
  // เดียวกันเพราะ action ที่แก้คำร้องไม่รู้ล่วงหน้าว่าใบนั้นเป็นของ stream ไหนโดยไม่ query เพิ่ม
  // (ดู revalidateRequestPaths() ใน actions/repair-requests.ts) — invalidate รวดเดียวทั้ง 3 ถูกกว่า
  serviceRequests: "page:service-requests",
  design: "page:design",
  serviceDeskOverview: "page:service-desk-overview",
  kb: "page:kb",
  accessRequests: "page:access-requests",
  vendors: "page:vendors",
  phoneDirectory: "page:phone-directory",
  agentComputers: "page:agent-computers",
  procurement: "page:procurement",
  // คลังไอเดียปรับปรุงพัฒนาระบบ (T-J/#39) — หน้าสาธารณะ /improvement-ideas เองยังไม่ครอบ
  // unstable_cache (force-dynamic ธรรมดาเหมือนฟอร์มสาธารณะอื่นทุกใบ) แต่ยังคง updateTag ที่จุดสร้าง
  // ไอเดีย/กดสนับสนุนไว้ เผื่อกระดาน Nexus (T-K/#40) ครอบ unstable_cache ทีหลัง
  improvementIdeas: "page:improvement-ideas",
  // ทะเบียนสัญญา /contracts + /contracts/[contractNo] (ยกเครื่องโมดูล vendor/contract 2569-09-23)
  contracts: "page:contracts",
  // รายงานสุขภาพข้อมูล (/health + การ์ดบน /dashboard) — แคช 10 นาที ล้างเมื่อแก้ asset
  // (getCachedDataQuality ผูกแท็ก assets + dashboard-alerts ไว้ด้วย จุดเขียน asset/stock/loan/masterdata เดิมจึงล้างให้เอง)
  dataQuality: "page:data-quality",
  // จอประชาสัมพันธ์ (Digital Signage) — manifest ต่อจอ (signage-server.ts) ล้างเมื่อแก้จอ/สื่อ/ตารางเปิด-ปิด/override
  signage: "signage",
  // เกณฑ์และนโยบาย (/settings/policies) — ค่าตั้งก้อนเดียวที่ทุกหน้าอ่าน (getPolicy) · บันทึกแล้วล้างแท็กนี้พร้อมแท็กของข้อมูลที่คำนวณจากเกณฑ์
  policy: "policy",
} as const;
