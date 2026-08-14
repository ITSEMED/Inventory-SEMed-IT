---
target: Login/Auth flow
p1_count: 2
p2_count: 2
p3_count: 2
timestamp: 2026-08-14T13-52-51Z
slug: src-lib-actions-login-guard-ts
---
Method: dual-agent (A: a19cdd692766e3f88 · B: a34ed470756523444)

## Design Health Score

เฉลี่ยรวม ~2.9/4 — เชิง security engineering ทำได้ดีกว่าคะแนน UX เฉลี่ยมาก

## Design Specificity Verdict

**LLM assessment (A):** จุดที่น่าประทับใจที่สุดคือ `login-guard.ts` มีคอมเมนต์อธิบายประวัติช่องโหว่ที่เคยแก้ไปแล้ว (เดิม client เรียก `recordLoginFailure` ตรงๆ ทำให้ใครก็ล็อกคนอื่นออกได้) — สัญญาณของทีมที่เข้าใจ threat model จริง แต่ยังมีจุดอ่อน 2 จุดที่ต้องแก้ก่อนเรียกว่า production-ready สำหรับ hospital IT: rate-limit แบบ IP-inclusive ที่ระเบิดใส่ทั้งอาคารถ้าอยู่หลัง NAT เดียวกัน และ `x-forwarded-for` ที่เชื่อโดยไม่ validate ต้นทาง

**Deterministic scan (B):** ยืนยันด้วยหลักฐานจริง — DB-backed rate-limit (ข้ามหลาย serverless instance ได้), anti-enumeration ครบทั้ง login และ reset-password, idle timeout sync 3 จุดจาก constant เดียว แต่ยืนยันตรงกับ A ว่า `clientIp()` ใน `login-guard.ts` ใช้ `x-forwarded-for` ตัวซ้ายสุด (ปลอมได้) ต่างจากอีก 4 ไฟล์ในระบบที่แก้ไปแล้วให้ใช้ขวาสุดพร้อม comment อธิบายเหตุผลตรงๆ

ทั้งสอง assessment ชี้ไปจุดเดียวกันโดยไม่เห็นผลกัน — สัญญาณหนักแน่นว่าเป็นบั๊กจริง เป็นความไม่สม่ำเสมอภายในทีมเดียวกัน ไม่ใช่ความเห็นส่วนตัว

## Overall Impression

ระบบ auth นี้เป็นหนึ่งในโมดูลที่ engineering craft ดีที่สุดในเซสชันนี้เชิง security (anti-enumeration, open-redirect protection, XSS-safe transcript, idle timeout defense-in-depth) แต่พลาดจุดเดียวกับที่ทีมเองรู้และแก้ไปแล้วในไฟล์อื่น (x-forwarded-for spoofing) — และมีบั๊กเชิงบริบท (shared-IP lockout) ที่เฉพาะเจาะจงกับการเป็นระบบโรงพยาบาลหลายสาขาที่ generic security review ทั่วไปจะไม่มองเห็น

## What's Working

1. Server-side password verification เท่านั้น — client โกหกผลไม่ได้ (คอมเมนต์อธิบายบั๊กเดิมและการแก้ไว้ชัดเจน)
2. Anti-enumeration ครบวงจร — login error เดียวกันทุกกรณี, reset-password คืน "ok" เสมอ
3. Idle timeout สองชั้น — client เตือนล่วงหน้า 60 วิ + server backstop ใน `proxy.ts` บังคับจริง ค่าคงที่จากไฟล์เดียว
4. Open-redirect protection ใน `/auth/callback` — จำกัด `next` param ให้ขึ้นต้น `/` เท่านั้น
5. XSS-safe terminal transcript — ทุกจุดที่ push ข้อความจาก user input ผ่าน `esc()` ก่อนเข้า `dangerouslySetInnerHTML`
6. Idle-logout modal กัน false-reset ระหว่างเตือน — ตัดสินใจ UX ที่รอบคอบ

## Priority Issues

**[P1] Rate-limit แบบ IP-inclusive เสี่ยง DoS ทั้งอาคารในโรงพยาบาล** ✅ **แก้แล้ว**
- What: เดิมนับ IP กับ email รวมกันในเงื่อนไข OR เดียว เพดานเดียวกัน (8 ครั้ง/15 นาที)
- Why it matters: โรงพยาบาลมี 8 สาขา พนักงานจำนวนมากในอาคารเดียวมักอยู่หลัง NAT/proxy เดียวกัน พนักงานคนเดียวพิมพ์รหัสผิด 8 ครั้ง (เช่น caps lock ค้าง) จะล็อกทุกคนที่อยู่หลัง IP เดียวกันไม่ให้ล็อกอินได้ 15 นาที — self-inflicted DoS ที่ไม่ต้องมีผู้โจมตีเลย และยังเปิดช่องให้ผู้ประสงค์ร้ายที่รู้แค่ NAT public IP ของโรงพยาบาลล็อกทั้งอาคารได้จงใจด้วย 8 request
- Fix ที่ทำ: แยกเพดาน IP (40 ครั้ง — กัน credential-stuffing กระจายหลาย email จาก IP เดียว) กับ email (8 ครั้งเดิม — ยังคุ้มกันบัญชีเดี่ยวเข้มเหมือนเดิม) ออกจากกัน

**[P1] `clientIp()` ใน login-guard.ts เชื่อ x-forwarded-for ตัวซ้ายสุด (ปลอมได้)** ✅ **แก้แล้ว**
- What: ต่างจาก `report-issue`/`procurement-request`/`loan-request` ที่ใช้ตัวขวาสุดพร้อม comment อธิบายเหตุผล ("ไม่ใช่ซ้ายสุดซึ่งผู้เรียกปลอมเองได้") — จุดที่ sensitive ที่สุดในระบบกลับไม่ได้ตาม pattern นี้
- Why it matters: ผู้โจมตีส่ง header ปลอมเปลี่ยนค่าทุก request เพื่อ bypass IP-based rate-limit ได้ทั้งหมด เหลือแค่ email-based lock
- Fix ที่ทำ: เปลี่ยนเป็น `x-real-ip` ก่อน แล้ว fallback ไปตัวขวาสุดของ `x-forwarded-for` ให้ตรงกับ pattern มาตรฐานของระบบ

**[P2] Terminal login เผยความยาวรหัสผ่านผ่านจำนวน bullet ในทรานสคริปต์** ✅ **แก้แล้ว**
- What: `"•".repeat(Math.min(pw.length, 24))` ถูก push เข้า log ที่มี `aria-live="polite"` — ความยาวรหัสผ่านหลุดทั้งในสายตาและเสียงที่ screen reader อ่าน
- Fix ที่ทำ: เปลี่ยนเป็นความยาวคงที่ 8 จุดเสมอ ไม่ผูกกับ `pw.length` จริง

**[P2] Checkbox "จำฉันไว้" เป็น false affordance — ไม่ผูกกับ logic ใดๆ** ✅ **แก้แล้ว**
- What: `defaultChecked` เฉยๆ ไม่มี state, ไม่ส่งค่าไป `signIn()`/session persistence — ผู้ใช้เข้าใจผิดว่าคุม privacy ได้แต่คุมไม่ได้จริง โดยเฉพาะอันตรายบนเครื่องที่ใช้ร่วมกัน (เคาน์เตอร์พยาบาล)
- Fix ที่ทำ: เอาออก แทนที่จะปล่อยหลอกผู้ใช้ไว้ (implement จริงเป็นงานแยกที่ต้องตัดสินใจ product ก่อน — ดู Questions)

## ยังไม่แก้ (นอกขอบเขตรอบนี้)

- **[P2]** Password policy อ่อน — client เช็คแค่ `length >= 8` ไม่มี complexity check, ไม่ทราบว่า Supabase project บังคับอะไรเพิ่มหรือไม่ (นอก source ที่ตรวจได้)
- **[P3]** Terminal login `role="dialog" aria-modal="true"` ไม่มี focus trap จริง — ผิด WCAG 2.4.3 เชิง technical แต่ผลกระทบจริงเบา
- **[P3]** Edge case "reset" เป็น reserved keyword ชนกับ username จริงได้ (ถ้ามีพนักงาน username ขึ้นต้นด้วย "reset")
- **[Minor]** ข้อความ "เซสชันหมดเวลา (15 นาที)" hardcode แยกจาก `IDLE_TIMEOUT_MS` — ถ้าแก้ค่า timeout ในอนาคตต้องแก้ข้อความคู่กัน

## Persona Red Flags

**Riley (security-minded):** เดิมจะรีพอร์ต shared-IP lockout เป็นบั๊กความปลอดภัย/availability ตัวแรก (แก้แล้ว), ตั้งคำถามความน่าเชื่อถือของ checkbox "จำฉันไว้" ที่ไม่ทำอะไรจริง (แก้แล้ว — เอาออก), ถามหา x-forwarded-for validation (แก้แล้ว)

## Questions to Consider

- Supabase Auth project ตั้ง minimum password length/complexity ไว้เท่าไหร่จริง — ตรงกับ client-side check 8 ตัวอักษรหรือไม่?
- ระบบ deploy อยู่หลัง Vercel โดยตรงหรือมี reverse proxy/CDN ชั้นเพิ่ม — ถ้ามี `x-forwarded-for`/`x-real-ip` อาจต้องตรวจสอบเพิ่มว่าค่าที่ platform ส่งมาเชื่อถือได้จริงในสภาพแวดล้อม deploy จริง
- มีแผนเพิ่ม MFA สำหรับ role ที่มีสิทธิ์สูง (admin/IT) หรือไม่ — ระบบเก็บ credential ของอุปกรณ์เครือข่ายทั้งองค์กร
- เพดาน lockout ใหม่ (IP=40, email=8 ต่อ 15 นาที) เหมาะสมกับสภาพ NAT จริงของแต่ละสาขาหรือไม่ — ควรติดตามผลหลัง deploy
- "จำฉันไว้" ควร implement จริง (persistSession/refresh token TTL ต่างกัน) ในอนาคตหรือไม่?
