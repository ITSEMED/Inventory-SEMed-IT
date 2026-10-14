// PreToolUse hook (Bash|PowerShell): ปฏิเสธคำสั่ง git ที่อันตรายใน working tree ที่หลาย session ใช้ร่วมกัน
// กติกาเดียวกับ CLAUDE.md ("การทำงานในรีโปนี้" + "ธีม nx, การทดสอบ และการ push") — เขียนไว้แล้วยังพลาดซ้ำ จึงบังคับด้วย hook
// exit 2 + ข้อความใน stderr = Claude Code ไม่รันคำสั่งและส่งข้อความกลับให้โมเดล
import { readFileSync } from "node:fs";

let raw = "";
try { raw = String(JSON.parse(readFileSync(0, "utf8"))?.tool_input?.command ?? ""); } catch { process.exit(0); }
// ตัดข้อความในเครื่องหมายคำพูดออกก่อนตรวจ — ข้อความ commit / grep / echo ที่เอ่ยถึงคำสั่งเหล่านี้ไม่ใช่การรันจริง (เคยบล็อกผิดตอน commit ตัว hook เอง)
// แลกกับการไม่จับคำสั่งที่ซ่อนใน bash -c '...' ซึ่งไม่มีใครใช้ในรีโปนี้
const cmd = raw.replace(/'[^']*'|"(?:\\.|[^"\\])*"/g, "''");

const rules = [
  {
    // stash ย้ายงานที่ยังไม่ commit ออกจาก tree แล้วใส่กลับ — งานของ session อื่นในไฟล์เดียวกันหายหรือชนได้ (list/show อ่านอย่างเดียว อนุญาต)
    hit: /\bgit\s+stash\b(?!\s+(list|show)\b)/.test(cmd),
    why: "ห้าม git stash ใน working tree ที่ใช้ร่วมกับ session อื่น — ต้องการไฟล์เวอร์ชันเก่าให้ใช้ `git show HEAD:<ไฟล์> > <ไฟล์ชั่วคราว>` หรือ `git worktree add <โฟลเดอร์ชั่วคราว> HEAD`",
  },
  {
    // ดูคอมมิตที่จะขึ้นกับ push ต้องเป็นคนละขั้น ไม่งั้นการดูไม่ได้กั้นอะไร
    hit: /\.\.\s*HEAD\b|\bHEAD\.\./.test(cmd) && /\bgit\s+push\b/.test(cmd),
    why: "ดู `git log origin/main..HEAD` เป็นขั้นแยกก่อน แล้วค่อย push ในคำสั่งถัดไป — ห้ามรวมไว้คำสั่งเดียว",
  },
  {
    // HEAD อาจรวมคอมมิตของ session อื่นที่ commit ทีหลัง
    hit: /\bgit\s+push\b[^\n;&|]*\bHEAD:/.test(cmd),
    why: "push เฉพาะคอมมิตของตัวเองด้วย sha: `git push origin <sha>:main` — ห้ามใช้ HEAD:main",
  },
];

const bad = rules.filter((r) => r.hit);
if (bad.length) {
  process.stderr.write(`[git-guard] ${bad.map((r) => r.why).join(" · ")}\n`);
  process.exit(2);
}
