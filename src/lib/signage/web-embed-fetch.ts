// ดึง header ของเว็บฝั่ง server เพื่อตรวจว่าฝังในจอ (iframe) ได้ไหม — server-only (ใช้ node:dns)
// กัน SSRF: resolve DNS ของทุก hop แล้วห้ามที่อยู่ภายใน · ตาม redirect เองสูงสุด 4 ชั้น (ตรวจ host ทุกชั้น)
// หมายเหตุ: ยังมีช่องโหว่ DNS-rebinding เล็กน้อย (resolve แล้ว fetch by hostname อีกที) — ยอมรับได้
// เพราะเป็น action ที่ต้องมีสิทธิ์ signage และผลเป็นแค่คำเตือน (URL นี้สุดท้ายไปโหลดในเบราว์เซอร์ของทีวีอยู่ดี)
import { lookup } from "node:dns/promises";
import { isHttpsUrl } from "@/lib/signage/signage-validate";
import { embedVerdict, isBlockedAddress } from "@/lib/signage/web-embed.pure";

export type EmbedCheck = { status: "ok" | "blocked" | "unknown"; reason: string | null };

const TIMEOUT_MS = 6000;
const MAX_HOPS = 4;
const UA = "Mozilla/5.0 (compatible; SEMedSignageBot/1.0; +https://inventory-se-med-it.vercel.app)";

/** true = ที่อยู่ของ host นี้ปลอดภัยพอจะ fetch (ทุก address ที่ resolve ได้ไม่ใช่ที่อยู่ภายใน) */
async function hostIsPublic(host: string): Promise<boolean> {
  try {
    const addrs = await lookup(host, { all: true });
    if (!addrs.length) return false;
    return addrs.every((a) => !isBlockedAddress(a.address));
  } catch {
    return false;
  }
}

export async function fetchEmbedHeaders(rawUrl: string): Promise<EmbedCheck> {
  let current = rawUrl.trim();
  try {
    for (let hop = 0; hop < MAX_HOPS; hop++) {
      if (!isHttpsUrl(current)) return { status: "unknown", reason: null };
      const u = new URL(current);
      if (!(await hostIsPublic(u.hostname))) return { status: "unknown", reason: "ที่อยู่ภายใน — ข้ามการตรวจ" };

      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
      let res: Response;
      try {
        res = await fetch(current, {
          method: "GET",
          redirect: "manual",
          signal: ctl.signal,
          headers: { "user-agent": UA, accept: "text/html,*/*" },
        });
      } finally {
        clearTimeout(timer);
      }
      // ไม่อ่าน body — ยกเลิกทิ้งหลังได้ header แล้ว
      ctl.abort();

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (!loc) return { status: "unknown", reason: null };
        current = new URL(loc, current).toString();
        continue;
      }
      const v = embedVerdict({
        xfo: res.headers.get("x-frame-options"),
        csp: res.headers.get("content-security-policy"),
      });
      return { status: v.blocked ? "blocked" : "ok", reason: v.reason };
    }
    return { status: "unknown", reason: "redirect หลายชั้นเกินไป" };
  } catch {
    return { status: "unknown", reason: null };
  }
}
