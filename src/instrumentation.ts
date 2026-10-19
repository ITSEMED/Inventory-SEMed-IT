/**
 * ตั้งเขตเวลาของ server เป็นเวลาไทยตั้งแต่เริ่มทำงาน (Next เรียก register() ครั้งเดียวก่อนรับคำขอแรก)
 *
 * Vercel รัน UTC และไม่ให้ตั้งตัวแปร TZ จากหน้าตั้งค่า (เป็นชื่อสงวน) แต่ Node อ่านค่าใหม่ทันทีเมื่อกำหนด process.env.TZ ตอนรัน
 * ผลคือโค้ดที่ถามเวลาของเครื่อง (getHours/getDate/setHours, new Date(ปี, เดือน, วัน), toLocale…() ที่ไม่ได้ระบุเขตเวลา)
 * ได้คำตอบเป็นเวลาไทย ตรงกับเครื่องที่ใช้พัฒนาและเบราว์เซอร์ของผู้ใช้ — เดิมช่วง 00:00–06:59 น. server ยังเป็นวันก่อนหน้า
 *
 * นี่เป็นตาข่ายชั้นที่สอง ไม่ใช่ข้ออ้างให้เลิกระบุเขตเวลา:
 *   - จัดรูปวันที่/เวลายังต้องใส่ timeZone: TH_TIME_ZONE (โค้ดชุดเดียวกันรันบนเบราว์เซอร์ด้วย)
 *   - "วันนี้" ที่จะเขียนลงหรือเทียบกับคอลัมน์ @db.Date ต้องใช้ thTodayDate() ของ lib/utils เสมอ
 *     (ค่าที่ส่งให้ฐานข้อมูลถูกตัดเป็นวันที่ตาม UTC ไม่ว่าเครื่องจะอยู่เขตเวลาไหน)
 */
export function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") process.env.TZ = "Asia/Bangkok";
}

/**
 * error ฝั่ง server ทุกตัว (render, route handler, server action) → ตาราง error_logs + Discord (src/lib/error-log.ts)
 * import แบบ dynamic เฉพาะ nodejs — ไฟล์นี้ถูกโหลดใน edge runtime ด้วย ซึ่งใช้ Prisma ไม่ได้ · ต้อง await ตามเอกสารของ Next
 */
export async function onRequestError(
  err: unknown,
  request: { path: string; method: string },
  context: { routePath: string; routeType: string },
) {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { recordError } = await import("@/lib/error-log");
  const e = err instanceof Error ? err : null;
  const digest = typeof err === "object" && err !== null && "digest" in err ? String((err as { digest: unknown }).digest) : null;
  await recordError({
    source: "server",
    message: e?.message ?? String(err),
    stack: e?.stack ?? null,
    digest,
    path: `${request.method} ${request.path}`,
    route: `${context.routeType} ${context.routePath}`,
  });
}
