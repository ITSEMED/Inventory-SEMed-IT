-- ยอดที่ขอ (requested) แยกจากยอดปัจจุบัน/อนุมัติ (m01..m12) ของ BudgetLine
-- ดู docs/adr/0015-budget-line-requested-vs-approved.md และ wayfinder ticket #45
-- nullable ล้วน ไม่มี default — null = ยังไม่เคยผ่านการ submit เลย ไม่กระทบข้อมูลเดิมทุกแถว
ALTER TABLE "budget_lines"
  ADD COLUMN "requested_m01" DECIMAL(12,2),
  ADD COLUMN "requested_m02" DECIMAL(12,2),
  ADD COLUMN "requested_m03" DECIMAL(12,2),
  ADD COLUMN "requested_m04" DECIMAL(12,2),
  ADD COLUMN "requested_m05" DECIMAL(12,2),
  ADD COLUMN "requested_m06" DECIMAL(12,2),
  ADD COLUMN "requested_m07" DECIMAL(12,2),
  ADD COLUMN "requested_m08" DECIMAL(12,2),
  ADD COLUMN "requested_m09" DECIMAL(12,2),
  ADD COLUMN "requested_m10" DECIMAL(12,2),
  ADD COLUMN "requested_m11" DECIMAL(12,2),
  ADD COLUMN "requested_m12" DECIMAL(12,2);
