import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BELL_GROUP_SCOPE, BELL_SCOPE_KEYS, BELL_SCOPE_META, MENU_DOT_SCOPE, POPUP_CATEGORY_SCOPE,
  bellScopeLabel, resolveBellScope, toStoredBellScope,
} from "./notify-scope";
import { POPUP_CATEGORY_KEYS } from "./notify-popup";

test("resolveBellScope: ผู้ดูแลระบบเห็นทุกกลุ่มเสมอ แม้เคยถูกตั้งให้แคบ", () => {
  assert.equal(resolveBellScope({ isSystemAdmin: true, scoped: true, keys: ["his"] }).size, BELL_SCOPE_KEYS.length);
});

test("resolveBellScope: คนที่ยังไม่เคยถูกตั้ง เห็นทุกกลุ่ม", () => {
  assert.equal(resolveBellScope({ isSystemAdmin: false, scoped: false, keys: [] }).size, BELL_SCOPE_KEYS.length);
});

test("resolveBellScope: คนที่ถูกตั้งแล้ว เห็นเฉพาะกลุ่มที่เลือก และทิ้งค่าที่ไม่รู้จัก", () => {
  assert.deepEqual([...resolveBellScope({ isSystemAdmin: false, scoped: true, keys: ["his", "ไม่มีจริง"] })], ["his"]);
  assert.equal(resolveBellScope({ isSystemAdmin: false, scoped: true, keys: [] }).size, 0);
});

test("toStoredBellScope: เลือกครบ = ไม่จำกัด · เลือกบางกลุ่มเก็บตามลำดับมาตรฐาน · ไม่เลือกเลย = จำกัดเป็นว่าง", () => {
  assert.deepEqual(toStoredBellScope([...BELL_SCOPE_KEYS]), { bellScope: [], bellScoped: false });
  assert.deepEqual(toStoredBellScope(["crm", "it", "x"]), { bellScope: ["it", "crm"], bellScoped: true });
  assert.deepEqual(toStoredBellScope([]), { bellScope: [], bellScoped: true });
});

test("ตารางจับคู่: ทุกกลุ่มมีคำอธิบาย และทุกค่าชี้ไปกลุ่มที่มีจริง", () => {
  assert.deepEqual(BELL_SCOPE_META.map((m) => m.key), [...BELL_SCOPE_KEYS]);
  for (const v of [...Object.values(BELL_GROUP_SCOPE), ...Object.values(MENU_DOT_SCOPE), ...Object.values(POPUP_CATEGORY_SCOPE)]) {
    assert.ok((BELL_SCOPE_KEYS as readonly string[]).includes(v), v);
  }
  assert.deepEqual(Object.keys(POPUP_CATEGORY_SCOPE).sort(), [...POPUP_CATEGORY_KEYS].sort());
});

test("bellScopeLabel: สรุปเป็นข้อความ", () => {
  assert.equal(bellScopeLabel([...BELL_SCOPE_KEYS]), "ทุกหมวด");
  assert.equal(bellScopeLabel([]), "ไม่มีหมวดใด");
  assert.equal(bellScopeLabel(["his"]), "คำร้องระบบ HIS");
});
