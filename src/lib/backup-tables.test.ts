import test from "node:test";
import assert from "node:assert/strict";
import { Prisma } from "@prisma/client";
import {
  BACKUP_EXCLUDED,
  BACKUP_TABLES,
  BACKUP_STRIP_FIELDS,
  deferredForeignKeys,
  stripBackupFields,
} from "./backup-tables";

const models = Prisma.dmmf.datamodel.models;
const byName = new Map(models.map((m) => [m.name, m]));
const position = new Map<string, number>(BACKUP_TABLES.map((t, i) => [t.model, i]));

function relationFields(modelName: string) {
  const m = byName.get(modelName)!;
  return m.fields.filter((f) => f.kind === "object" && (f.relationFromFields?.length ?? 0) > 0);
}

test("ทุก model ในสคีมาอยู่ใน BACKUP_TABLES หรือ BACKUP_EXCLUDED (ห้ามตกหล่นเงียบ)", () => {
  const listed = new Set([...BACKUP_TABLES.map((t) => t.model), ...Object.keys(BACKUP_EXCLUDED)]);
  const missing = models.map((m) => m.name).filter((n) => !listed.has(n));
  assert.deepEqual(
    missing,
    [],
    `model ใหม่ต้องเพิ่มใน src/lib/backup-tables.ts (หรือ BACKUP_EXCLUDED พร้อมเหตุผล): ${missing.join(", ")}`,
  );
});

test("ชื่อใน BACKUP_TABLES/BACKUP_EXCLUDED เป็น model ที่มีจริง ไม่ซ้ำ และไม่อยู่สองที่", () => {
  for (const t of BACKUP_TABLES) assert.ok(byName.has(t.model), `ไม่มี model ${t.model}`);
  for (const n of Object.keys(BACKUP_EXCLUDED)) assert.ok(byName.has(n), `ไม่มี model ${n}`);
  assert.equal(new Set(BACKUP_TABLES.map((t) => t.model)).size, BACKUP_TABLES.length, "model ซ้ำ");
  assert.equal(new Set(BACKUP_TABLES.map((t) => t.key)).size, BACKUP_TABLES.length, "key ซ้ำ");
  for (const n of Object.keys(BACKUP_EXCLUDED)) {
    assert.ok(!position.has(n), `${n} อยู่ทั้งใน BACKUP_TABLES และ BACKUP_EXCLUDED`);
    assert.ok(BACKUP_EXCLUDED[n].trim().length > 0, `${n} ต้องมีเหตุผล`);
  }
});

test("ลำดับ restore: ตารางแม่ถูก backup และมาก่อนลูก — ยกเว้น FK ที่ restore เลื่อนไป patch ทีหลังได้", () => {
  const deferred = new Set(deferredForeignKeys().map((d) => `${d.model}.${d.relation}`));
  const violations: string[] = [];
  for (const t of BACKUP_TABLES) {
    for (const f of relationFields(t.model)) {
      const id = `${t.model}.${f.name}`;
      if (!position.has(f.type)) {
        violations.push(`${id} → ${f.type} ไม่ถูก backup (insert ลูกแล้ว FK ไม่มีแม่)`);
      } else if (deferred.has(id)) {
        // ใส่ null ก่อนแล้ว update กลับ — ต้องเว้นว่างได้ และ update ได้ด้วย where { id }
        if (f.isRequired) violations.push(`${id} → ${f.type} มาทีหลังแต่เป็น FK บังคับ — ย้ายลำดับ ${f.type} ขึ้นก่อน`);
        if (!byName.get(t.model)!.fields.some((x) => x.isId && x.name === "id")) {
          violations.push(`${id}: ${t.model} ไม่มีคีย์ id — patch FK ทีหลังไม่ได้ ย้ายลำดับแทน`);
        }
      }
    }
  }
  assert.deepEqual(violations, []);
});

test("FK ที่เลื่อนไป patch ทีหลังมีเฉพาะชุดที่รู้จัก (เพิ่มใหม่ = ตรวจว่าจงใจ)", () => {
  assert.deepEqual(
    deferredForeignKeys().map((d) => `${d.model}.${d.relation}`).sort(),
    [
      "Asset.parentAsset",
      "AssetComponent.replacedBy",
      "AssetMovement.corrects",
      "BudgetProjectActivity.dependsOn",
      "Department.head",
      "RcaCase.parentCase",
      "SoftwareLicense.parent",
    ],
  );
});

test("ตารางที่ไม่ backup: FK ที่บังคับไปหาตารางที่ backup ต้องเป็น Cascade (restore ล้างแม่ได้)", () => {
  const violations: string[] = [];
  for (const n of Object.keys(BACKUP_EXCLUDED)) {
    for (const f of relationFields(n)) {
      if (!position.has(f.type) || !f.isRequired) continue;
      if (f.relationOnDelete !== "Cascade") violations.push(`${n}.${f.name} → ${f.type} (onDelete ${f.relationOnDelete ?? "default"})`);
    }
  }
  assert.deepEqual(violations, []);
});

test("BACKUP_STRIP_FIELDS อ้างคอลัมน์ที่มีจริงและเป็นช่องที่เว้นว่างได้", () => {
  for (const [key, fields] of Object.entries(BACKUP_STRIP_FIELDS)) {
    const t = BACKUP_TABLES.find((x) => x.key === key);
    assert.ok(t, `ไม่มี key ${key}`);
    const m = byName.get(t!.model)!;
    for (const f of fields ?? []) {
      const field = m.fields.find((x) => x.name === f);
      assert.ok(field, `${t!.model} ไม่มีคอลัมน์ ${f}`);
      assert.equal(field!.isRequired, false, `${t!.model}.${f} ต้องเว้นว่างได้ ไม่งั้น restore เติมกลับไม่ได้`);
    }
  }
});

test("stripBackupFields ตัดเฉพาะคอลัมน์ที่กำหนด และไม่แก้แถวต้นฉบับ", () => {
  const rows = [{ id: 1, name: "nas", lastPayload: { big: true } }];
  const out = stripBackupFields("nasDevices", rows);
  assert.deepEqual(out, [{ id: 1, name: "nas" }]);
  assert.ok("lastPayload" in rows[0]);
  assert.equal(stripBackupFields("assets", rows), rows);
});
