import { test } from "node:test";
import assert from "node:assert/strict";
import { protectedUserBlock, PROTECTED_USER_ERROR, PROTECTED_USER_SELF_ERROR } from "./protected-user.pure";

const sa = { email: "Admin@Semed.co.th", isProtected: true };
const normal = { email: "someone@semed.co.th", isProtected: false };

test("บัญชีทั่วไป: ไม่บล็อกใครเลย", () => {
  assert.equal(protectedUserBlock(normal, "other@semed.co.th"), null);
  assert.equal(protectedUserBlock(normal, "other@semed.co.th", { ownerToo: true }), null);
  assert.equal(protectedUserBlock(null, "x@y"), null);
});

test("Super admin: คนอื่นแตะไม่ได้ทุกกรณี รวมผู้กระทำที่ไม่มีอีเมล (cron)", () => {
  assert.equal(protectedUserBlock(sa, "jirapong.yolsang@semed.co.th"), PROTECTED_USER_ERROR);
  assert.equal(protectedUserBlock(sa, null), PROTECTED_USER_ERROR);
  assert.equal(protectedUserBlock(sa, "system:cron", { ownerToo: true }), PROTECTED_USER_ERROR);
});

test("Super admin: เจ้าของแก้ข้อมูลตัวเองได้ (ไม่สนตัวพิมพ์เล็กใหญ่) แต่ลบ/ปิด/ถอดบทบาทตัวเองไม่ได้", () => {
  assert.equal(protectedUserBlock(sa, " admin@semed.co.th "), null);
  assert.equal(protectedUserBlock(sa, "admin@semed.co.th", { ownerToo: true }), PROTECTED_USER_SELF_ERROR);
});
