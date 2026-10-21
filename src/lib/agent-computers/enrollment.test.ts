import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

// แถว AgentDevice ใหม่จากเครื่องต้องเข้าคิวรออนุมัติเสมอ — คอลัมน์ enrollment_status มีค่าเริ่มต้น 'approved' (ให้แถวเดิมผ่าน)
// ลืมใส่ pending ที่จุดสร้างแถวไหน = เครื่องปลอมเข้าภาพรวม/BOM ได้ทันทีโดยไม่มีอะไรฟ้อง (enrollment.ts)
test("ทุกจุดที่ route ของ Agent สร้างแถว AgentDevice ใส่ enrollmentStatus pending", () => {
  const dir = "src/app/api/agent";
  const files = (readdirSync(dir, { recursive: true }) as string[])
    .map((p) => p.replace(/\\/g, "/"))
    .filter((p) => p.endsWith("route.ts"))
    .map((p) => `${dir}/${p}`);
  let creates = 0;
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    const n = (src.match(/agentDevice\.(upsert|create)\(/g) ?? []).length;
    const pending = (src.match(/enrollmentStatus: AGENT_ENROLLMENT\.pending/g) ?? []).length;
    creates += n;
    assert.equal(pending, n, `${f}: สร้างแถว ${n} จุด แต่ใส่ enrollmentStatus pending ${pending} จุด`);
  }
  assert.ok(creates >= 3, `เจอจุดสร้างแถวแค่ ${creates} จุด — การไล่ไฟล์น่าจะพัง`);
});
