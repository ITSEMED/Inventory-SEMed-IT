import { test } from "node:test";
import assert from "node:assert/strict";
import { publicLoanRangeError, MAX_PUBLIC_LOAN_DAYS, MAX_PUBLIC_LOAN_LEAD_DAYS } from "./loan-request-limits";

const d = (s: string) => new Date(`${s}T00:00:00`);
const today = d("2026-10-20");

test("publicLoanRangeError: ช่วงปกติผ่าน", () => {
  assert.equal(publicLoanRangeError(d("2026-10-20"), d("2026-10-22"), today), null);
  assert.equal(publicLoanRangeError(today, new Date(today.getTime() + MAX_PUBLIC_LOAN_DAYS * 86_400_000), today), null);
  assert.equal(publicLoanRangeError(new Date(today.getTime() + MAX_PUBLIC_LOAN_LEAD_DAYS * 86_400_000), new Date(today.getTime() + MAX_PUBLIC_LOAN_LEAD_DAYS * 86_400_000), today), null);
});

test("publicLoanRangeError: ยืมยาวเกินเพดาน หรือจองล่วงหน้าไกลเกิน — ไม่ผ่าน", () => {
  assert.ok(publicLoanRangeError(d("2026-10-20"), d("2600-01-01"), today));
  assert.ok(publicLoanRangeError(today, new Date(today.getTime() + (MAX_PUBLIC_LOAN_DAYS + 1) * 86_400_000), today));
  assert.ok(publicLoanRangeError(d("2027-06-01"), d("2027-06-02"), today));
});
