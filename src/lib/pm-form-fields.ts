/**
 * ทะเบียนช่องข้อมูลที่วางทับได้บนแม่แบบใบบันทึกผล PM — คงที่ในโค้ด (ไม่ใช่ master data) มิเรอร์
 * KPI_FORM_FIELDS (kpi-form-fields.ts) ทุกประการ ต่างกันแค่กลุ่ม "row" ของ PM คือรายการ checklist
 * ที่ยาวไม่เท่ากันต่อ PmSchedule (ไม่ใช่ 12 เดือนตายตัว) — วางแค่แถวแรก (item ที่ 1) แล้วตั้ง
 * rowCount ให้พอกับ checklist ที่ยาวที่สุดที่เคยใช้จริง (ระบบจะวาดแค่เท่าที่ schedule นั้นมีจริง)
 *
 * แบ่ง 3 กลุ่มตามลักษณะการวาง:
 *  - HEADER: ค่าเดียวต่อใบ (rowCount=1 เสมอ)
 *  - ROW: ซ้ำตามจำนวน checklist item (rowCount ตั้งค่าตอนวางตำแหน่งแถวแรก)
 *  - SIGNATURE: ค่าเดียวต่อใบ เกี่ยวกับการพิมพ์/ลงชื่อ
 *
 * ใบเดียวใช้ได้ทุกประเภทงาน PM เหมือน FM-MR-16-1 ใช้ได้ทุก KPI
 */
export type PmFieldKeyDef = { key: string; label: string; group: "header" | "row" | "signature" };

export const PM_FORM_FIELDS: PmFieldKeyDef[] = [
  // ── หัวใบ ──
  { key: "pm_no", label: "เลขที่ PM", group: "header" },
  { key: "batch_no", label: "เลขที่รอบ PM (ถ้ามี)", group: "header" },
  { key: "device_type_label", label: "ประเภทงาน PM", group: "header" },
  { key: "device_name", label: "ชื่ออุปกรณ์/พื้นที่", group: "header" },
  { key: "location", label: "สถานที่", group: "header" },
  { key: "department_name", label: "แผนก", group: "header" },
  { key: "assigned_to_name", label: "ผู้รับผิดชอบ", group: "header" },
  { key: "fiscal_year", label: "ปีงบประมาณ (พ.ศ.)", group: "header" },
  { key: "due_date", label: "วันที่กำหนด", group: "header" },
  { key: "completed_date", label: "วันที่ปิดงาน", group: "header" },
  { key: "result", label: "ผลตรวจ (ผ่าน/ไม่ผ่าน)", group: "header" },
  { key: "notes", label: "หมายเหตุ", group: "header" },
  { key: "closed_by_email", label: "ผู้ปิดงาน (อีเมล)", group: "header" },

  // ── รายการ checklist (ซ้ำตามจำนวนจริง — วางแค่แถวแรกแล้วตั้งจำนวนแถวสูงสุดที่ระยะห่างแถว) ──
  { key: "checklist_row", label: "รายการ checklist (แบบ [X]/[ ] ต่อรายการ)", group: "row" },

  // ── บล็อกพิมพ์/ลงชื่อ ──
  { key: "printed_by_name", label: "ผู้พิมพ์ใบนี้", group: "signature" },
  { key: "printed_at", label: "วันที่พิมพ์", group: "signature" },
];
