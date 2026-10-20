/** กัน open redirect: แปลงเป็น URL เต็มก่อนแล้วเทียบ origin — เดิมเช็คแค่ตัวอักษรขึ้นต้น ซึ่ง "/%09/evil.com"
 *  ผ่านได้ (URL ตัด tab ทิ้งแล้วกลายเป็น "//evil.com") · ไม่ผ่าน = กลับ fallbackPath บน origin เดิม */
export function safeRedirectTarget(nextParam: string | null, requestUrl: string, fallbackPath = "/dashboard"): URL {
  const fallback = new URL(fallbackPath, requestUrl);
  if (!nextParam || !nextParam.startsWith("/")) return fallback;
  try {
    const target = new URL(nextParam, requestUrl);
    return target.origin === fallback.origin ? target : fallback;
  } catch {
    return fallback;
  }
}
