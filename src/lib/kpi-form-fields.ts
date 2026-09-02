/**
 * ทะเบียนช่องข้อมูลที่วางทับได้บนแม่แบบ FM-MR-16-1 — คงที่ในโค้ด (ไม่ใช่ master data)
 * เพราะแต่ละช่องผูกกับ resolveKpi*FieldValue() ด้านล่าง เพิ่มช่องใหม่ต้องเพิ่มทั้งสองที่คู่กัน
 *
 * แบ่ง 3 กลุ่มตามลักษณะการวาง:
 *  - HEADER/SIGNATURE: ค่าเดียวต่อใบ (rowCount=1 เสมอ)
 *  - ROW: ซ้ำ 12 ครั้งตามเดือน (rowCount=12 ตั้งค่าตอนวางตำแหน่งแถวแรก ระบบคำนวณแถวถัดไปเอง)
 *  - TOTAL: แถว "รวม/เฉลี่ย" ท้ายตาราง (rowCount=1)
 *
 * "col_input_values"/"total_input_values" คือคอลัมน์กว้าง "ค่าข้อมูลที่ใช้คำนวณ" ที่ไม่มีเส้นแบ่งย่อย
 * พิมพ์ไว้บนกระดาษ — kpi-form-render.ts แบ่งเส้น+ป้ายชื่อคอลัมน์ให้เองตามจำนวน KpiMetricInput ของ
 * KPI ข้อนั้น (2-3 ช่องต่างกันไปทีละข้อ) ไม่ใช่ช่องข้อความธรรมดาแบบอื่น
 *
 * "col_input_values_header" คือป้ายชื่อคอลัมน์ย่อยของ "ค่าข้อมูลที่ใช้คำนวณ" (เช่น "สำรองข้อมูลทั้งหมด"/
 * "สำรองข้อมูลที่สำเร็จ") — วางครั้งเดียวเหนือแถวมกราคม (rowCount=1 เสมอ ห้ามตั้งซ้ำ) ระบบจะวาดเส้นแบ่ง
 * คอลัมน์ต่อเนื่องยาวลงไปถึงขอบล่างแถวธันวาคมเองจากตรงนี้ (คำนวณจากตำแหน่ง col_input_values ที่วางไว้)
 * — แถวเดือน/แถวรวมด้านล่างจึงโชว์แค่ตัวเลข ไม่ต้องพิมพ์ป้ายชื่อซ้ำทุกแถว (ตกลงกับผู้ใช้ 2569-09-02
 * ผ่าน /grilling — ดูรายละเอียดการตัดสินใจใน kpi-form-render.ts)
 */
export type KpiFieldKeyDef = { key: string; label: string; group: "header" | "row" | "total" | "signature" };

export const KPI_FORM_FIELDS: KpiFieldKeyDef[] = [
  // ── หัวใบ ──
  { key: "header_year", label: "KPI ประจำปี", group: "header" },
  { key: "header_objective", label: "วัตถุประสงค์", group: "header" },
  { key: "header_indicator", label: "ดัชนีชี้วัด (KPI)", group: "header" },
  { key: "header_target_text", label: "ค่าเป้าหมาย KPI", group: "header" },
  { key: "header_formula", label: "วิธีคำนวณ", group: "header" },
  { key: "header_verifier_name", label: "ผู้ตรวจสอบ/รับรอง", group: "header" },
  { key: "cadence_monthly_mark", label: "checkbox: ทุกเดือน", group: "header" },
  { key: "cadence_quarterly_mark", label: "checkbox: ทุกไตรมาส", group: "header" },
  { key: "cadence_yearly_mark", label: "checkbox: ทุกสิ้นปี", group: "header" },
  { key: "cadence_other_mark", label: "checkbox: อื่นๆ", group: "header" },
  { key: "cadence_other_text", label: "อื่นๆ — ข้อความ", group: "header" },

  // ── หัวคอลัมน์ย่อยของ "ค่าข้อมูลที่ใช้คำนวณ" (วางครั้งเดียวเหนือแถวมกราคม — ห้ามตั้ง rowCount>1
  //    เพราะป้ายชื่อคอลัมน์ควรพิมพ์แค่ครั้งเดียวบนสุด ไม่ซ้ำทุกแถวเดือน) ──
  { key: "col_input_values_header", label: "หัวคอลัมน์ ค่าข้อมูลที่ใช้คำนวณ (ครั้งเดียว บนสุด)", group: "row" },

  // ── แถวข้อมูลรายเดือน (ซ้ำ 12 ครั้ง — วางแค่แถวมกราคม แล้วตั้ง rowCount=12 + rowHeight) ──
  { key: "col_input_values", label: "ค่าข้อมูลที่ใช้คำนวณ (แบ่งอัตโนมัติ)", group: "row" },
  { key: "col_kpi_value", label: "ค่า KPI", group: "row" },
  { key: "col_verifier_name", label: "ชื่อผู้ตรวจสอบ/รับรอง (รายเดือน)", group: "row" },
  { key: "col_reason_not_met", label: "สาเหตุ KPI ไม่ถึงเป้าหมาย", group: "row" },
  { key: "col_root_cause", label: "สาเหตุราก", group: "row" },
  { key: "col_corrective_action", label: "การปรับปรุงแก้ไข", group: "row" },
  { key: "col_owner", label: "ผู้รับผิดชอบ", group: "row" },
  { key: "col_fix_status", label: "สถานะการแก้ไข", group: "row" },
  { key: "col_remark", label: "หมายเหตุ", group: "row" },

  // ── แถวรวม/เฉลี่ย ──
  { key: "total_input_values", label: "รวม/เฉลี่ย — ค่าข้อมูล (แบ่งอัตโนมัติ)", group: "total" },
  { key: "total_kpi_value", label: "รวม/เฉลี่ย — ค่า KPI", group: "total" },

  // ── บล็อกลงชื่อ ──
  { key: "approver_name", label: "ผู้อนุมัติ — ชื่อ", group: "signature" },
  { key: "approver_title", label: "ผู้อนุมัติ — ตำแหน่ง", group: "signature" },
  { key: "reporter_position", label: "ผู้รายงาน — ตำแหน่ง (คงที่)", group: "signature" },
];

/** fieldKey ที่ต้องแบ่งคอลัมน์ย่อยแบบไดนามิกตามจำนวน KpiMetricInput — ไม่ใช่ช่องข้อความปกติ */
export const DYNAMIC_SPLIT_FIELD_KEYS = new Set(["col_input_values", "total_input_values"]);
