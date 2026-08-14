---
target: Performance Board (กระดานผลงานทีม IT)
total_score: 21
max_score: 40
p0_count: 2
p1_count: 3
p2_count: 1
timestamp: 2026-08-14T04-06-49Z
slug: src-app-main-performance-page-tsx
---
Method: dual-agent (A: ac56beec7396c7cef · B: a7169adcb734de0fc)

## Design Health Score

| # | Heuristic | Score | Key Issue |
|---|-----------|-------|-----------|
| 1 | Visibility of System Status | 3 | count-up animation/breakdown ชัด แต่เดิม slider ไม่มี saved-indicator และค้างค่าไม่สำเร็จไว้บนจอ (แก้แล้ว) |
| 2 | Match System / Real World | 2 | UI เกม/นักสู้สนุกแต่ไม่ match บริบทประเมินผลงานจริงจัง; ป้าย "ลาไม่แจ้งล่วงหน้า" ไม่อธิบายว่ารวมลาป่วยกะทันหันด้วย |
| 3 | User Control and Freedom | 2 | เดิมไม่มี rollback เมื่อบันทึกทักษะไม่สำเร็จ (แก้แล้ว); ลบทักษะ/ลบวันลาเป็น hard delete ถาวรไม่มีถังขยะ (ยังไม่แก้ — ต่างจาก pattern soft-delete ที่ระบบอื่นใช้) |
| 4 | Consistency and Standards | 2 | ใช้ `ActionResult` pattern เดียวกับ action อื่น แต่ไม่มี audit-log pattern ที่โมดูลอื่นมี (แก้แล้ว) |
| 5 | Error Prevention | 1 | ไม่มีการกันแก้คะแนน/ลบวันลาของตัวเอง (แก้แล้ว — บั๊กร้ายแรงที่สุดของโมดูล); ไม่มี duplicate-check ชื่อทักษะ (แก้แล้ว); ไม่มี cap จำนวนวันลา (แก้แล้ว) |
| 6 | Recognition Rather Than Recall | 3 | breakdown คะแนนแสดงชัด, radar chart มีตัวเลขกำกับซ้ำ |
| 7 | Flexibility and Efficiency | 2 | deep-link ผ่าน query param ดี แต่เดิม slider ยิง request ทุก step ระหว่างลาก (แก้แล้ว — คอมมิตแค่ตอนปล่อย) |
| 8 | Aesthetic and Minimalist Design | 3 | ธีมเกม/การ์ดนักสู้สวยงาม สอดคล้องกัน |
| 9 | Error Recovery | 1 | error จาก server action เดิมโชว์ raw Prisma message (แก้บางส่วน — duplicate case) |
| 10 | Help and Documentation | 2 | ไม่มีคำอธิบายสูตรคะแนน/เกณฑ์เกรดในหน้า UI เลย (ยังไม่แก้ — เป็นงาน copy/UX ใหญ่กว่าขอบเขต bug-fix) |

**Total: 21/40 (Acceptable — 53%)**

## Design Specificity Verdict

**LLM assessment (A):** ชี้ประเด็นที่ลึกกว่าปกติ — โมดูลนี้ implement UI ประณีตมาก (motion, a11y ของ slider, responsive, deep-link) แต่โมเดลสิทธิ์ถูกออกแบบมาสำหรับโลกที่คนแก้ไขได้คือ admin ที่ไว้ใจได้เท่านั้น ทั้งที่ระบบ RBAC จริงมอบ `performance:write` ให้ role staff ได้เสมอ — พอมอบให้ใครในทีม จุดอ่อนทั้งหมด (self-scoring, ไม่มี audit) เปิดออกทันที ในองค์กรขนาดเล็กที่คนแก้สิทธิ์มักเป็นเพื่อนร่วมทีมกันเอง นี่คือความเสี่ยง real ไม่ใช่ theoretical

**Deterministic scan (B):** ยืนยันด้วยหลักฐานจริง — auth-gate ครบ 9/9 mutation (100%, ไม่ใช่บั๊ก missing-guard แบบที่โมดูลอื่นเจอ), ไม่มี TOCTOU (ใช้ atomic upsert อยู่แล้ว), แต่ตรวจโค้ดยืนยันตรงกับ A ว่า `setSkillLevel`/`addLeaveEntry` ไม่มีการเทียบ `input.employeeId` กับตัวผู้เรียกเลย — เป็น self-action guard ที่ขาดหายจริง ไม่ใช่ความเห็น

ทั้งสอง assessment ชี้ไปจุดเดียวกันโดยไม่เห็นผลกัน (self-scoring) — สัญญาณหนักแน่นว่าเป็นบั๊กจริง

## Overall Impression

โมดูลนี้ต่างจากโมดูลอื่นในเซสชันนี้ตรงที่ auth-gate ระดับ capability ทำถูกครบ 100% แต่ขาด "การแยกแยะว่าใครแก้ของใคร" (segregation of duties) ซึ่งเป็นเรื่องสำคัญเป็นพิเศษสำหรับกระดานที่เปรียบเทียบคนแบบเปิดเผยต่อหน้าทีม — ผลกระทบของบั๊กนี้ไม่ใช่แค่ข้อมูลผิด แต่กระทบความไว้วางใจในทีมโดยตรงถ้ามีใครใช้ช่องโหว่นี้จริง

## What's Working

1. Optimistic UI + deep-link ผ่าน URL query (year/employee/filter) — แชร์ลิงก์/ปุ่มย้อนกลับใช้งานได้จริง
2. `prefers-reduced-motion` ถูก honor จริงทั้ง count-up animation และ CSS global override
3. Signed-URL direct upload pattern สำหรับคลิปโปรไฟล์ (เลี่ยง Vercel body limit 4.5MB) พร้อมคอมเมนต์อธิบายเหตุผลชัดเจน
4. Soft-delete ของ `PerformanceSkill` (`deletedAt`) มีการกันขั้นต่ำ `MIN_SKILLS` ไม่ให้ลบจนเหลือศูนย์
5. Range slider มี `aria-label`+`aria-valuetext` ครบ, radar chart มีตัวเลขข้อความกำกับซ้ำใต้กราฟไม่พึ่ง SVG อย่างเดียว
6. `computeScore` เป็น pure function แยกทดสอบได้ง่าย — โครงสร้างดี

## Priority Issues

**[P0] ไม่มีการกันแก้คะแนน/ลบวันลาของตัวเอง (self-scoring)** ✅ **แก้แล้ว**
- What: `setSkillLevel`, `addLeaveEntry`, `deleteLeaveEntry` เช็คแค่ `requireCap("performance:write")` (role-level) ไม่เทียบ `employeeId` ที่ถูกแก้กับตัวผู้เรียกเลย ถ้า admin มอบสิทธิ์นี้ให้ staff คนไหน (ระบบรองรับผ่าน RolePermission เต็มรูปแบบ) คนนั้นเลือกโปรไฟล์ตัวเองแล้วปรับทักษะเป็น 5/5 หรือลบวันลาไม่แจ้งล่วงหน้าของตัวเองทิ้งได้ทันที ไม่มีใครในทีมรู้
- Why it matters: กระดานนี้ทุกคนในทีมเห็นกัน (`listBoardData` ใช้ `requireStaff` เฉยๆ) การโกงต่อหน้าคนทั้งทีมโดยไม่มีร่องรอยกระทบความไว้วางใจในทีมโดยตรง ในองค์กรขนาดเล็กที่คนแก้สิทธิ์มักเป็นเพื่อนร่วมทีมกันเอง (ไม่ใช่ HR ภายนอก) ความเสี่ยงนี้จริงมาก
- Fix ที่ทำ: เพิ่ม `assertNotEditingSelf()` เทียบ `employeeId` ที่ผูกกับ `AppUser.email` ของผู้เรียกกับ `employeeId` เป้าหมาย — ถ้าตรงกันและไม่ใช่ admin ปฏิเสธพร้อมข้อความอธิบาย ใช้ใน `setSkillLevel`/`addLeaveEntry`/`deleteLeaveEntry` ทั้งหมด (admin ยกเว้นเพราะจัดการสิทธิ์ทั้งระบบอยู่แล้ว)

**[P0] ไม่มี audit trail ของการเปลี่ยนคะแนน/วันลา** ✅ **แก้แล้ว**
- What: ไม่มีทั้ง `updatedBy` field และ audit log แยก — การ upsert/delete ทับ/ลบค่าเดิมถาวรไม่มีร่องรอยว่าใครทำเมื่อไหร่ ขัดกับ Business Rule ข้อ 3 ของ CLAUDE.md ("ต้องเก็บ Movement History ทุก transaction")
- Why it matters: ถ้าพนักงานถามว่า "ทำไมทักษะฉันลดลง" หรือ "ทำไมประวัติลาป่วยของฉันหายไป" ระบบตอบไม่ได้เลย — ผลกระทบต่อคนสูงกว่าทรัพย์สินทั่วไปมาก
- Fix ที่ทำ: เพิ่ม `logAudit` ครบทุก mutation (addSkill/renameSkill/deleteSkill/setSkillLevel/addLeaveEntry/deleteLeaveEntry) ตาม pattern เดียวกับโมดูลอื่นที่เพิ่งแก้ไปในเซสชันนี้ (Budget/KB)

**[P1] ไม่มี duplicate-check ชื่อทักษะ** ✅ **แก้แล้ว**
- What: `label` ไม่มี `@unique` ใน schema — "Excel" กับ "excel" สร้างซ้ำได้ทั้งคู่ กลายเป็นทักษะซ้ำโชว์บนบอร์ด 2 แถว และถ้า slugify ชนกันจะโดน P2002 ที่ไม่ถูก map เป็นข้อความไทย
- Fix ที่ทำ: เพิ่มเช็คชื่อซ้ำแบบ exact-match case-insensitive ใน `addSkill`/`renameSkill` ก่อนเขียน DB พร้อม fallback friendly message เผื่อชนกันตอน race

**[P1] Optimistic update ไม่ rollback เมื่อบันทึกทักษะไม่สำเร็จ** ✅ **แก้แล้ว**
- What: `setEmployees` อัปเดต state ทันทีก่อนเรียก server action ถ้า action fail จะ toast error แต่ไม่ revert local state — ผู้ใช้เห็นคะแนนที่ไม่ได้บันทึกจริงค้างอยู่บนจอจนกว่าจะ refresh
- Fix ที่ทำ: เก็บค่าก่อนหน้าไว้ revert กลับเมื่อ server action คืน `{ok:false}`

**[P1] Range slider ยิง server action ทุก step ระหว่างลาก** ✅ **แก้แล้ว**
- What: ลาก 0→5 = ยิง `setSkillLevel` 5 ครั้งติดกัน แต่ละครั้งมี `revalidatePath` เต็มรูปแบบ เปลือง DB write และเสี่ยง response กลับมาไม่เรียงลำดับทำ UI กระพริบ
- Fix ที่ทำ: แยก local draft state ในสไลเดอร์ อัปเดตค่าที่เห็นทันทีทุก step (responsive) แต่คอมมิตไป server แค่ตอนปล่อยเมาส์/นิ้ว/คีย์ (`onMouseUp`/`onTouchEnd`/`onKeyUp`)

**[P2] ไม่มี cap บนจำนวนวันลาต่อ entry** ✅ **แก้แล้ว**
- What: เช็คแค่ `days > 0` ไม่มี upper bound (ต่างจาก `saveLeaveQuotaConfig` ในไฟล์เดียวกันที่ cap ≤365) — พิมพ์ผิด (30 แทน 3) ไม่ถูกจับตั้งแต่ต้นทาง
- Fix ที่ทำ: เพิ่มเช็ค `days > 365` คืน error ก่อนบันทึก และ trim `note` ให้ไม่เกิน 200 ตัวอักษรตาม schema `VarChar(200)` กันโดน DB error ดิบ

## ยังไม่แก้ (นอกขอบเขตรอบนี้)

- **สูตรคะแนนเหมาลาป่วยกะทันหันเป็น "ขาดวินัย"** เหมือน no-call-no-show — เป็นคำถามเชิงนโยบาย HR ที่ต้องตัดสินใจร่วมกับทีม ไม่ใช่บั๊กที่แก้ฝ่ายเดียวได้ (ดู Questions to Consider)
- ลบทักษะ/ลบวันลาเป็น hard delete ถาวร ไม่มีถังขยะกู้คืน — ต่างจาก pattern soft-delete ที่ระบบอื่นใช้ แต่เป็นงานออกแบบใหญ่กว่าขอบเขต bug-fix รอบนี้
- ไม่มีคำอธิบายสูตรคะแนน/เกณฑ์เกรดในหน้า UI — งาน UX copy ที่ควรทำแยก
- อัปโหลดคลิปโปรไฟล์ไม่ validate ขนาด/ประเภทไฟล์จริงฝั่ง server (comment บอก 20MB แต่ไม่เห็นจุดบังคับ) — ควรตรวจแยก

## Persona Red Flags

**Alex (power user):** เดิมเจอ slider spam requests ก่อนใคร (แก้แล้ว)
**Riley (stress-tester/เกมระบบ):** ตรงเป้า P0 self-scoring เต็มๆ — ถ้าได้สิทธิ์จะพบว่าลากสไลเดอร์ทักษะตัวเองหรือลบวันลาไม่แจ้งล่วงหน้าของตัวเองได้โดยไม่มี guard (แก้แล้ว)
**Jordan (มือใหม่):** ไม่มีคำอธิบายสูตรคะแนนในหน้า UI จะงงว่าทำไมคะแนนตกทั้งที่ไม่ได้ทำอะไรผิด — ยังไม่แก้
**Casey (มือถือ):** ปุ่มลบ 24-26px เล็กกว่ามาตรฐาน touch target — ยังไม่แก้ (นอกขอบเขต); slider แม่นยำยากบนจอสัมผัสเล็กตอนนี้ดีขึ้นเพราะคอมมิตแค่ตอนปล่อยแล้ว ลากพลาดไม่ยิง request ซ้ำ
**Sam (accessibility):** aria-label/aria-valuetext ของ slider, `role="log" aria-live="polite"` ของ leave log, prefers-reduced-motion ครบอยู่แล้ว — จุดอ่อนเดียวคือ SkillRadar chart อาจอ่านซ้ำซ้อนกับ text list (ยังไม่แก้ — minor)

## Minor Observations

- Comment ในโค้ดอธิบายเหตุผลการตัดสินใจดีมาก (signed-upload-URL, transform แทน width สำหรับ animation) — จุดแข็งด้าน maintainability ที่ควรรักษาไว้
- `gradeOf` ใช้ `GRADE_THRESHOLDS.find(...)!` — ปลอดภัยเพราะ threshold สุดท้าย `min: 0` ครอบคลุมทุกกรณี แต่ไม่มี type-level guard ถ้าใครแก้ constants พลาด
- `hueOf(id)` derive สีจาก `(id * 47) % 360` — employee id ใกล้เคียงกันอาจได้สีใกล้กันมาก แยกการ์ดด้วยสียาก (minor, ไม่กระทบการทำงาน)

## Questions to Consider

- เจตนาจริงของ `performance:write` คือเฉพาะ admin/HR แก้เท่านั้น หรือหัวหน้าทีมแก้ลูกทีมได้ด้วย? ถ้าเป็นอย่างหลัง การแก้ self-scoring guard รอบนี้จำเป็นมาก แต่ควรพิจารณาเพิ่มว่าต้องมี approver คนที่สองก่อน commit คะแนนสำคัญหรือไม่
- ทำไม "ลาป่วย" ถึงถูกนับรวมกับวินัยการมาทำงานแบบเดียวกับ "ลากิจ/ลาส่วนตัว" ในสูตรคะแนน — ควรแยก weight หรือ exclude sick leave จาก attendance penalty หรือไม่ โดยเฉพาะบริบทโรงพยาบาลที่ควรสนับสนุนให้พนักงานลาป่วยจริงแทนที่จะฝืนมาทำงาน?
- กระดานนี้ตั้งใจให้ทุกคนในทีมเห็นคะแนนของกันและกันแบบเปิดเผยหรือไม่ — เคยพูดคุยกับทีม/HR แล้วหรือยังว่ายอมรับ transparency ระดับนี้ หรือควรจำกัดให้เห็นเฉพาะคะแนนตัวเองกับหัวหน้า?
- ป้ายเกรด "DEVELOPING" (ต่ำสุด) ที่โชว์แบบ stamp เด่นชัดบนกระดานที่เพื่อนร่วมทีมเข้าถึงได้ — เคยผ่านการทบทวนร่วมกับฝ่ายบุคคลว่าการ label คนแบบนี้แบบ public ไม่ทำร้าย morale ในระยะยาวหรือยัง?
