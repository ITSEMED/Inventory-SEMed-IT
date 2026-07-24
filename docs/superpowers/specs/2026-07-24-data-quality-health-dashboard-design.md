# Data Quality + Health Dashboard — Design

วันที่: 2026-07-24
สถานะ: อนุมัติ design แล้ว รอ review spec ก่อนทำ implementation plan
Sub-project ที่ 1 จาก 3 ของ "ชั้น Insights & Compliance" (ที่เหลือ: Lifecycle/ค่าเสื่อม, ISO/Audit — คนละ spec)

---

## 1. ปัญหา / เป้าหมาย

ระบบ Inventory SEMed IT โตจนมี data ครบทุกมิติ แต่ยังไม่มีเครื่องมือบอกว่า
**"ข้อมูลที่กรอกเข้ามาถูกต้อง/ครบถ้วน/สมเหตุสมผลแค่ไหน"**

`src/lib/alerts.ts` ที่มีอยู่ครอบคลุม **ปัญหาเชิงเวลา** ไปแล้ว (warranty/battery/SIM/ISP/PM/stock ใกล้หมด, `noOwner`, `notInspected`)
Data Quality Dashboard จะเติมอีกมิติที่ยังไม่มี:

> **alerts.ts = ปัญหาเชิงเวลา (จะหมดเมื่อไหร่)**
> **Data Quality = ปัญหาเชิงความถูกต้องของข้อมูล (record นี้กรอกครบ / สมเหตุสมผล / ไม่ขัดกันเองไหม)**

**ผู้ใช้ 2 กลุ่ม:**
- หัวหน้า/ผู้บริหาร → ดู Health Score + ภาพรวมความรุนแรง
- แอดมิน/ไอที → drill-down รายการที่ผิด แล้วคลิกไปแก้ทีละตัว

---

## 2. ขอบเขต (Scope)

**In scope:**
- หน้าใหม่ `/health` (route ใหม่ใน `(main)`)
- Rule engine แยกชั้นใน `src/lib/data-quality/` — กฎแบบ pluggable
- ~12 กฎชุดเริ่มต้น (ดูหัวข้อ 4)
- Health Score + สรุปความรุนแรง 3 ระดับ
- Drill-down table + ลิงก์ไปหน้าแก้ราย asset
- Export CSV ต่อกฎ (reuse `src/lib/export/csv.ts`)
- Badge "สุขภาพข้อมูล NN%" บน `/dashboard` เดิม ลิงก์เข้า `/health`

**Out of scope (เฟสถัดไป / spec อื่น):**
- ค่าเสื่อม / Lifecycle / refresh forecast (sub-project 2)
- ISO / Audit compliance pack (sub-project 3)
- Auto-fix / bulk edit จากหน้านี้ (drill-down ไปแก้ทีละตัวก่อน)
- แจ้งเตือน Data Quality ผ่าน Discord/cron (พิจารณาภายหลัง)

---

## 3. สถาปัตยกรรม (Rule Engine)

แยก **"กฎ" ออกจาก "การแสดงผล"** ให้กฎเป็น pure function ที่ test ได้

```
src/lib/data-quality/
  types.ts        // Rule, Issue, Severity, RuleResult
  rules/
    orphan-owner.ts
    impossible-dates.ts
    duplicate-serial.ts
    missing-serial.ts
    ...             // แต่ละกฎ 1 ไฟล์
  registry.ts     // รวมทุกกฎเป็น array เดียว
  run.ts          // รัน registry (Promise.all) → รวมผล + คำนวณ Health Score + จับ error รายกฎ
```

**สัญญา (interface):**
```ts
type Severity = "critical" | "warning" | "info";

type Issue = {
  assetId?: string;   // ถ้าเป็น record ระดับ asset
  label: string;      // ชื่อที่แสดง เช่น "11001005 · Dell OptiPlex"
  detail: string;     // อธิบายว่าอะไรผิด เช่น "serial ซ้ำกับ 11001099"
  href: string;       // ลิงก์ไปหน้าแก้ เช่น /assets/item/11001005
};

type Rule = {
  id: string;                 // "orphan-owner"
  title: string;              // ชื่อกฎภาษาไทย
  description: string;        // เช็คอะไร ทำไมสำคัญ (1 บรรทัด)
  severity: Severity;
  scope: string;              // "asset" | "computer" | "ups" | ... (ใช้แสดง/กรอง)
  run(): Promise<Issue[]>;    // คืนเฉพาะ record ที่ "ผิด"
};

type RuleResult =
  | { rule: Rule; issues: Issue[]; ok: true }
  | { rule: Rule; error: string; ok: false };   // กฎพัง ไม่ล้มทั้งหน้า
```

**หลักการ 3 ข้อ:**
1. **ไม่ทับ alerts.ts** — กฎที่นี่เป็นเชิงความถูกต้อง ไม่ใช่ deadline; `active-no-owner` ที่ alerts มีแล้ว → ที่นี่ reuse/ลิงก์ ไม่ทำ logic ซ้ำ
2. **แต่ละกฎ query เองแบบแคบ + select เฉพาะ field ที่ใช้** แล้ว `run.ts` ยิงขนานด้วย `Promise.all` (เหมือน pattern ใน alerts.ts) — หน้าเป็น `force-dynamic` server component
3. **Issue.href ชี้ไปหน้าแก้จริง** เพื่อให้ drill-down กดแก้ได้ทันที

**Scope ของกฎ "ข้อมูลไม่สมบูรณ์":** นับเฉพาะ `active` + `spare` เข้า Health Score;
`retired`/`lost` แสดงแยกใน tab ต่างหาก (ไม่กระทบคะแนน — เป็น noise สำหรับของที่เลิกใช้แล้ว)

> ข้อยกเว้น: กฎ `orphan-owner` (critical) ตั้งใจรวม retired/lost ที่ยังค้างเจ้าของเข้าคะแนน เพราะเป็นความผิดพลาด integrity โดยตรง ไม่ใช่แค่ "ข้อมูลไม่ครบ" ของกฎ completeness ที่เว้น retired/lost.

---

## 4. แคตตาล็อกกฎ (ชุดเริ่มต้น ~12 กฎ)

ทั้งหมดเป็นเชิงความถูกต้องของข้อมูล ไม่ใช่เชิงเวลา

### 🔴 Critical — ข้อมูลขัดกฎ / เป็นไปไม่ได้
| id | เช็คว่า |
|----|---------|
| `orphan-owner` | status = `spare`/`retired`/`lost` แต่ยังมี `assignedTo` (ควรถูกคืนแล้ว) |
| `impossible-dates` | `warrantyEnd` < `dateAdded` หรือ `assignedDate` < `dateAdded` |
| `active-no-owner` | active แต่ไม่มี owner — ลิงก์ไป alerts เดิม ไม่ทำ logic ซ้ำ |
| `duplicate-serial` | `serialNo` ซ้ำข้าม asset (ไม่นับ null/ว่าง) |

### 🟡 Warning — ข้อมูลไม่สมบูรณ์ (นับเฉพาะ active+spare)
| id | เช็คว่า |
|----|---------|
| `missing-serial` | ไม่มี `serialNo` ในหมวดที่ควรมี (computer/monitor/printer/…) |
| `missing-price-source` | ไม่มี `purchasePrice` หรือ `acquisitionSource` (กระทบ Lifecycle/Budget เฟสหน้า) |
| `missing-dateadded` | ไม่มี `dateAdded` (กระทบทุกอย่างที่คิดตามอายุ) |
| `missing-assignment-active` | active แต่ไม่มี `departmentId` / `location` |
| `invalid-asset-id` | `assetId` ผิดฟอร์แมต SSCCNNNN |

### 🔵 Info — ควรเก็บให้ครบแต่ไม่ด่วน
| id | เช็คว่า |
|----|---------|
| `no-image` | ไม่มีรูป (`imageUrl`) |
| `unlinked-ups` | คอมพิวเตอร์ไม่ผูก UPS (ไม่มี parent/link) |
| `no-warranty-info` | ไม่มีทั้ง `warrantyEnd` และ `warrantyAdvice` |

> รายชื่อกฎเป็นชุดเริ่มต้น เพิ่มได้เรื่อย ๆ โดยเพิ่มไฟล์ใน `rules/` + ลงทะเบียนใน `registry.ts`

---

## 5. UI Layout (`/health`)

หน้าเดียว 3 ชั้นความลึก:

- **ชั้น 1 — สรุป (หัวหน้า):** Health Score วงกลม % + นับ 3 ระดับ (🔴🟡🔵) การ์ดคลิกได้เลื่อนไปกลุ่มนั้น + แถบความครบถ้วนต่อหมวด
- **Tab:** `active+spare` (ค่าเริ่มต้น) | `retired/lost`
- **ชั้น 2 — กลุ่มปัญหา:** accordion เรียงตามความรุนแรง ปิดไว้ก่อน หัวข้อโชว์ชื่อกฎ + จำนวน + คำอธิบาย 1 บรรทัด
- **ชั้น 3 — drill-down:** ตาราง `asset_id · ชื่อ · รายละเอียด · [เปิด →]` + ปุ่ม Export CSV ต่อกลุ่ม

**ตาม web-interface-guidelines:**
- accordion ใช้คีย์บอร์ดได้ (APG), focus ring ชัด
- `tabular-nums` สำหรับตัวเลขทั้งหมด
- empty state สวย ("ข้อมูลสะอาด 🎉") เมื่อไม่มี issue
- badge ไม่พึ่งสีอย่างเดียว — มีไอคอน + ข้อความกำกับเสมอ
- `<title>` ตรงบริบท, heading hierarchy ถูกต้อง

---

## 6. Health Score

```
Score = 100 × (1 − weighted_issues / max_possible)
```
- ถ่วงน้ำหนัก: critical ×5, warning ×2, info ×1
- `max_possible` = จำนวน asset (active+spare) × จำนวนกฎที่ใช้กับ asset นั้น (ตาม scope กฎ)
- แสดงเป็น % + สี: เขียว ≥90 / เหลือง 70–89 / แดง <70 — **มีตัวเลข + ป้ายข้อความกำกับ ไม่พึ่งสี**
- **Badge บน `/dashboard`:** การ์ดเล็ก "สุขภาพข้อมูล NN%" ลิงก์เข้า `/health`

> หมายเหตุ: สูตรนี้เป็น heuristic ให้ "รู้สึกได้ว่าดีขึ้น/แย่ลง" ไม่ใช่ตัวเลขทางบัญชี — ปรับ weight ได้ภายหลัง

---

## 7. Performance / Error / Permissions / Testing

- **Performance:** ทุกกฎยิงขนาน `Promise.all`, หน้า `force-dynamic`, query แคบ + `select` เฉพาะ field; ตารางยาวใช้ `take` + "ดูทั้งหมด" ถ้าจำเป็น
- **Error isolation:** rule engine ห่อ try/catch รายกฎ — กฎใดพังแสดง "กฎนี้เช็คไม่สำเร็จ" ไม่ล้มทั้งหน้า
- **Permissions:** เช็คสิทธิ์ผ่าน RBAC เดิม — หน้านี้ระดับ IT/admin
- **Testing:** กฎที่เป็น logic ล้วน (`impossible-dates`, `invalid-asset-id`, `duplicate-serial`) แยก pure function + unit test ตาม pattern `asset-id.test.ts` / `repair-requests.pure.ts`

---

## 8. ไฟล์ที่คาดว่าจะแตะ

**สร้างใหม่:**
- `src/lib/data-quality/types.ts`
- `src/lib/data-quality/rules/*.ts` (~12 ไฟล์)
- `src/lib/data-quality/registry.ts`
- `src/lib/data-quality/run.ts`
- `src/lib/data-quality/*.test.ts` (กฎ logic ล้วน)
- `src/app/(main)/health/page.tsx`
- `src/components/health/*` (score card, severity summary, rule accordion, issue table)

**แก้ของเดิม:**
- `src/app/(main)/dashboard/page.tsx` — เพิ่ม badge Health Score
- เมนู/nav — เพิ่มลิงก์ `/health`
- RBAC/permissions — ลงทะเบียนสิทธิ์หน้าใหม่ (ตามระบบเดิม)

---

## 9. เกณฑ์ว่าเสร็จ (Success criteria)

1. `/health` แสดง Health Score + นับ 3 ระดับ + accordion กฎได้ครบชุดเริ่มต้น
2. drill-down แต่ละกฎคลิกไปหน้าแก้ asset ได้จริง
3. Export CSV ต่อกฎได้
4. Tab retired/lost แยกจากคะแนน
5. กฎ logic ล้วนมี unit test ผ่าน
6. กฎพัง 1 ตัวไม่ทำให้ทั้งหน้าล้ม
7. Badge บน dashboard ลิงก์เข้าหน้าได้
8. ไม่ทำ logic ซ้ำกับ alerts.ts
