# ทะเบียน PR ถึงฝ่ายจัดซื้อ + ใช้จ่ายทั่วไปรายเดือน

อ่านคู่กับ `docs/adr/0027-purchase-requisition-register.md` และ "PR ถึงฝ่ายจัดซื้อ" ใน `CONTEXT.md`

- หน้า: `/budget/purchase-reqs` (`nxpr-`, แบบ A "แฟ้มติดตาม PR") · `/budget/general-spend` (`nxgb-`, แบบ B "ใบแจ้งยอดรายเดือน") · CSS ร่วม `components/budget/nx-budget-spend.css`
- สูตร: `lib/budget/purchase-req.pure.ts` · `lib/budget/general-spend.pure.ts` · action: `lib/actions/purchase-reqs.ts`
- mockup: `docs/mockups/budget-purchase-req-nx-minimal.src.html` · `budget-general-spend-nx-minimal-b.src.html`
- ต่างจาก mockup: ลงผลในหน้าต่าง ไม่ใช่ในแถว (DatePicker/Field เสียหน้าตาใต้ `.nasx`) · ไม่มีช่องหน่วยงาน (เก็บเฉพาะ IT) · เพิ่มช่องค้นหา ล้างการปฏิเสธ แก้ใบ ลบใบ

## ข้อตกลงกับผู้ใช้

- ของที่สั่งผ่าน PR ต้องไม่ลงซ้ำใน `/budget/expenses` ไม่มีโค้ดกันให้ ถ้าลงซ้ำยอดรายเดือนนับสองรอบ
- ไม่ผูกกับคลัง · ยอด PR ยังไม่เข้า `/budget`, `/budget/compare`, KPI
- ยังไม่ได้ใส่ช่อง "วันที่ต้องการ" และ stock card ของฟอร์ม

## สถานะการทดสอบ

ทดสอบกดจริงบน production แล้ว 2569-11-02 ด้วยใบติดป้าย (id 1):
ลงใบ 2 รายการ · ลงผลเกินจำนวน error ขึ้นใต้ช่อง · ได้ 3/5 ราคา 420 = ฿1,260 · ปฏิเสธที่เหลือพร้อมเหตุผล · ได้ครบแบบไม่ใส่ราคาขึ้นเตือนทั้ง 2 หน้า ·
ยอดเข้าเดือน พ.ย. ใน `/budget/general-spend` · ใบจริง INV-1 ใน ก.ค. ตรง ฿105,000 · วัดความกว้าง 1100/700/340 ไม่ล้น ปุ่ม ≥44px · ลบใบ · Audit Log ครบ 5 แถว

ยังไม่ได้ทดสอบ: แก้ใบ · ปฏิเสธทุกรายการที่ค้าง · ล้างการปฏิเสธ · กู้คืนจากถังขยะ · บัญชีที่ไม่มีสิทธิ์ `budget:update` · โหมดสว่างบนหน้าจริง

ค้างลบ: ใบทดสอบ id 1 อยู่ในถังขยะ (soft delete) กับ Audit Log id 3972–3976 ให้ผู้ใช้กดลบถาวรเอง
