---
target: Agent Computers (telemetry API)
p0_count: 1
p1_count: 2
p2_count: 2
p3_count: 1
timestamp: 2026-08-14T07-39-41Z
slug: src-app-api-agent-full-scan-route-ts
---
Method: dual-agent (A: a74d92f04829cf757 · B: a338afd31d23a4570)

**ขอบเขต:** API route ที่รับข้อมูลจาก agent เครื่องพนักงาน (`/api/agent/full-scan`, `/api/agent/heartbeat`) แบบไม่มี user session — เน้น security review มากกว่า UX heuristics ทั่วไปเพราะเป็น machine-to-machine endpoint

## Design Specificity Verdict

**LLM assessment (A):** โค้ดฝั่ง data-handling เขียนรอบคอบมาก (clamp รวมศูนย์, transaction ครอบทุก write, comment อธิบาย edge case จริงที่เจอมาแล้ว) แต่จุดอ่อนสถาปัตยกรรมที่สำคัญที่สุดคือ **secret ตัวเดียว (global) ถูกฝัง plaintext ในสคริปต์ที่ติดตั้งไปทุกเครื่องในองค์กร** — ต่างจาก `CRON_SECRET` ที่อยู่ฝั่ง Vercel ฝ่ายเดียวไม่เคยกระจายออกไป blast radius ของ agent secret เท่ากับทั้งองค์กร ไม่ใช่แค่เครื่องเดียว ถ้าเครื่องหนึ่งรั่ว ต้อง redeploy/rotate ทุกเครื่องเพื่อ revoke — revoke เฉพาะเครื่องที่มีปัญหาไม่ได้เลย

**Deterministic scan (B):** ยืนยันด้วยหลักฐานจริง — `NEXT_PUBLIC_GEMINI`-เทียบเท่าไม่พบ (secret ไม่รั่วไปฝั่ง client โดยตรง), fail-closed ถูกต้อง (`!secret` ปฏิเสธเสมอ), clamp ครอบ 100% ของ string field ที่เขียน DB, Prisma parametrized queries กัน SQL injection ครบ, ไม่มี `dangerouslySetInnerHTML` ในหน้า agent-computers เลย (กัน stored XSS) — แต่ยืนยันตรงกับ A ว่าไม่มี `timingSafeEqual` (ใช้ `!==` ตรงๆ) และไม่มี rate limiting เลยทั้งสอง endpoint

## Overall Impression

โมดูลนี้มี data-hygiene สูงกว่าค่าเฉลี่ย (clamp/Prisma/comment คุณภาพสูง) แต่ trust-boundary design ยังไม่ครบ — ปัญหาใหญ่ที่สุด (single shared secret ไม่ผูกกับเครื่อง) เป็นการตัดสินใจสถาปัตยกรรมที่ใหญ่กว่าขอบเขต bug-fix ทั่วไป ต้องออกแบบ per-device credential ใหม่ทั้งระบบ (server สร้าง token ให้แต่ละเครื่องตอน install ครั้งแรก) — ทำได้จริงแต่ risk ต่อการ deploy ผิดพลาดสูงถ้าทำแบบรีบเร่งไม่ได้วางแผน จึงไม่แตะรอบนี้ นอกนั้นแก้จุดที่ effort ต่ำ/ความเสี่ยงต่ำได้ทันที

## What's Working

1. Fail-closed auth: `if (!secret || ...)` ปฏิเสธเสมอถ้า env var หาย ไม่ fallback เป็นเปิดเผย
2. Clamp รวมศูนย์ (`AGENT_FIELD_LIMITS`) sync กับ `@db.VarChar` ของ Prisma schema ทุกคอลัมน์ — ป้องกัน transaction พังเพราะ field เดียวยาวเกิน (ปัญหาที่เคยเกิดจริงตามคอมเมนต์)
3. Prisma parametrized queries ป้องกัน SQL injection ครบทุกจุด
4. React auto-escape — ไม่มี `dangerouslySetInnerHTML` ในหน้า agent-computers เลย กัน stored XSS
5. Download route ของสคริปต์ติดตั้งต้อง `requireAuth()` และ generate สดทุกครั้งแทนที่จะเป็น static file
6. serialNo/baseboardSerial merge-not-overwrite — ไม่ทับค่าที่ผู้ใช้กรอกเองถ้า agent อ่านได้ null รอบใหม่
7. Schema comment ยอมรับตรงๆ ว่า "no link to Asset in v1" — ทีมรู้ตัวว่ายังไม่ผูกกับ Asset จริง ไม่ปล่อยให้เข้าใจผิด

## Priority Issues

**[P0] Single global shared secret แจกไปทุกเครื่อง plaintext ไม่มีการผูกกับเครื่อง — ยังไม่แก้ (ต้องออกแบบใหม่)**
- What: `AGENT_REPORT_SECRET` ตัวเดียวฝังใน `.ps1` ที่ copy ไปทุกเครื่อง ไม่มี per-device credential/certificate ใครก็ตามที่อ่านไฟล์ใน `C:\ProgramData` ได้ (authenticated users ทุกคนใน Windows โดย default) เห็น secret ตรงๆ แล้วปลอม `deviceUid` เป็นเครื่องไหนก็ได้ในองค์กรได้
- Why it matters: ทำลาย ground truth ของระบบตรวจสอบ compliance (`edrMissing`, `stalePatchCount`, `blacklistedSoftwareCount`) ได้จากจุดเดียว และ revoke เฉพาะเครื่องที่มีปัญหาไม่ได้เลย ต้อง redeploy ทั้งองค์กร
- ทำไมยังไม่แก้: เป็นการออกแบบสถาปัตยกรรมใหม่ (per-device token generation/storage) ที่กระทบ install script + backend + migration ของเครื่องที่ติดตั้งไปแล้ว — เสี่ยงทำ agent เครื่องเดิมหยุดรายงานถ้าทำเร็วเกินไปโดยไม่มี rollout plan แนะนำแยกเป็นงาน `/impeccable harden` ที่วางแผน rollout ก่อน

**[P1] ไม่มี rate limiting ต่อ deviceUid/IP บน `/api/agent/*`** ✅ **แก้แล้ว**
- What: ไม่มี throttle ใดๆ นอกจาก secret check — secret รั่วหรือ agent bug loop ยิงรัวได้ไม่จำกัด
- Why it matters: เสี่ยง DB load spike และค่าใช้จ่าย Vercel function invocation ที่ไม่จำเป็น ไม่มี defense-in-depth ชั้นที่สองหลัง secret
- Fix ที่ทำ: เพิ่ม in-memory rate limit 30 request/5 นาทีต่อ IP (best-effort — ไม่ครอบคลุมหลาย instance พร้อมกัน แต่กันเคสยิงรัวทั่วไปได้) ใน `src/lib/agent-computers/auth.ts` ใช้ร่วมกันทั้งสอง route

**[P1] Timing-unsafe secret comparison (`!==` ตรงๆ)** ✅ **แก้แล้ว**
- What: เทียบ string ตรงๆ ไม่ใช่ constant-time compare — เปิดช่องทาง timing attack ทางทฤษฎี
- Why it matters: effort แก้ต่ำมากเทียบกับ endpoint ที่ secret ตัวเดียวมี blast radius สูงกว่า secret อื่นในระบบ (แจกจ่ายไปทุกเครื่อง)
- Fix ที่ทำ: เปลี่ยนเป็น `crypto.timingSafeEqual()` ใน `verifyAgentSecret()` helper ใช้ร่วมกันทั้งสอง route

**[P2] Telemetry เป็น self-attested ทั้งหมด ไม่มีการยืนยันจากฝั่ง server — ยังไม่แก้ (ข้อจำกัดโดยธรรมชาติ)**
- Agent รันด้วยสิทธิ์ SYSTEM บนเครื่องเดียวกับที่มันตรวจสอบ — คนที่มีสิทธิ์ admin บนเครื่องนั้นแก้ไขสคริปต์ให้รายงานเท็จได้ ไม่มี local integrity check (code signing)
- ทำไมยังไม่แก้: ไม่ใช่บั๊กที่แก้ได้ในไฟล์เดียว เป็นข้อจำกัดโดยธรรมชาติของ agent แบบ self-report — ควรบันทึกเป็น known limitation ในเอกสารแทน (เช่น "EDR missing count เป็น best-effort signal ไม่ใช่ ground truth")

**[P2] ไม่มี audit log ของความพยายาม auth ที่ล้มเหลว — ยังไม่แก้**
- เมื่อ auth ล้มเหลว (401) ไม่มีการบันทึกอะไรเลย — ถ้ามีคน brute-force/สแกน endpoint จะไม่รู้เลย เป็น P3 severity ต่ำ (แค่ log ฝั่ง server ไม่กระทบ user) แต่ไม่ได้ implement รอบนี้เพราะต้องคิดเรื่อง log storage/retention ก่อน

**[P3] `ipAddress`/`macAddress` ไม่ validate format, ตัวเลข (battery%) ไม่ clamp ขอบเขตค่า — ยังไม่แก้**
- ไม่ใช่ security hole โดยตรง (Prisma parametrize อยู่แล้ว) แค่ data-quality — เป็น minor ไม่ทำรอบนี้

## Persona Red Flags

**Riley (security-minded stress-tester):** จะทดสอบ 3 อย่างตามลำดับ — (1) อ่านไฟล์ `.ps1` ด้วย login ธรรมดาไม่ใช่ admin คาดว่าสำเร็จ (ยังไม่แก้ — P0), (2) ปลอม `deviceUid` เขียนทับข้อมูลเครื่องอื่น คาดว่าสำเร็จ (ยังไม่แก้ — P0), (3) ยิง 1,000 request รัว คาดว่าจะโดนบล็อกแล้ว (แก้แล้ว — rate limit ใหม่)

## Questions to Consider

- ต้องการให้ telemetry นี้เป็น "ground truth" สำหรับ compliance reporting จริงหรือไม่? ถ้าใช่ต้องมี mechanism ยืนยันแยกจาก self-report
- จำนวนเครื่องในองค์กรตอนนี้กี่เครื่อง? ถ้าน้อย การย้ายไปใช้ per-device credential (server สร้าง token ตอน install ครั้งแรก ผูกกับ deviceUid ที่ server generate เอง) ทำได้โดย effort ไม่มาก — แก้ P0 ได้ทันทีถ้าตัดสินใจทำ
- มีแผน rotate `AGENT_REPORT_SECRET` เป็นระยะไหม? ปัจจุบันตั้งครั้งเดียวไม่มีกลไก rotate — ควรมี runbook ไว้ก่อนเกิดเหตุจริง (secret รั่ว)
