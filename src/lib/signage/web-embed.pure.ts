// ตรรกะล้วนสำหรับ "เว็บนี้ฝังในจอได้ไหม" (E2 ข้อ 2) — แยกจาก action เพื่อเทสต์ได้
// 1) embedVerdict: อ่าน X-Frame-Options / CSP frame-ancestors แล้วบอกว่าเว็บบล็อกการฝังไหม
// 2) isBlockedAddress: กัน SSRF — ที่อยู่ภายใน/loopback/link-local ห้าม fetch

/** ผลการตรวจการฝังเว็บใน iframe */
export type EmbedVerdict = { blocked: boolean; reason: string | null };

/**
 * ตัดสินจาก header ว่าเว็บยอมให้ฝังใน iframe ของจอเราไหม
 * - X-Frame-Options: DENY / SAMEORIGIN / ALLOW-FROM = บล็อก (จอเราคนละ origin)
 * - CSP frame-ancestors: 'none' = บล็อก · ถ้ามีรายการเจาะจงและไม่มี '*' = ถือว่าบล็อก (จอเราไม่น่าอยู่ในรายการ)
 *   ('*' = ฝังได้ · ไม่มี directive นี้ = ไม่บล็อกด้วยเหตุนี้)
 */
export function embedVerdict(headers: { xfo: string | null; csp: string | null }): EmbedVerdict {
  const xfo = (headers.xfo ?? "").trim().toLowerCase();
  if (xfo) {
    // X-Frame-Options รับได้ค่าเดียว แต่บางเว็บใส่ซ้ำ/คั่น comma — เจอ deny/sameorigin/allow-from ที่ไหนก็บล็อก
    if (xfo.includes("deny")) return { blocked: true, reason: "X-Frame-Options: DENY" };
    if (xfo.includes("sameorigin")) return { blocked: true, reason: "X-Frame-Options: SAMEORIGIN" };
    if (xfo.includes("allow-from")) return { blocked: true, reason: "X-Frame-Options: ALLOW-FROM (จำกัดเฉพาะบางเว็บ)" };
  }
  const fa = frameAncestors(headers.csp);
  if (fa !== null) {
    if (fa.length === 0) return { blocked: true, reason: "CSP frame-ancestors ว่าง" };
    const toks = fa.map((t) => t.toLowerCase());
    if (toks.includes("'none'")) return { blocked: true, reason: "CSP frame-ancestors 'none'" };
    if (toks.includes("*")) return { blocked: false, reason: null };
    return { blocked: true, reason: `CSP frame-ancestors จำกัดเฉพาะ: ${fa.join(" ")}` };
  }
  return { blocked: false, reason: null };
}

/** คืนรายการ token ของ frame-ancestors (null = ไม่มี directive นี้) · รองรับหลาย policy คั่นด้วย comma */
function frameAncestors(csp: string | null): string[] | null {
  if (!csp) return null;
  let found: string[] | null = null;
  for (const policy of csp.split(",")) {
    for (const directive of policy.split(";")) {
      const parts = directive.trim().split(/\s+/).filter(Boolean);
      if (parts.length && parts[0].toLowerCase() === "frame-ancestors") {
        found = [...(found ?? []), ...parts.slice(1)];
      }
    }
  }
  return found;
}

/**
 * กัน SSRF: true = ที่อยู่ภายใน/สงวน ห้าม fetch (loopback, private, link-local, ULA, multicast, ฯลฯ)
 * รับทั้ง IPv4 และ IPv6 (รวม IPv4-mapped ::ffff:a.b.c.d)
 */
export function isBlockedAddress(ip: string): boolean {
  const addr = ip.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (addr.includes(":")) return isBlockedIpv6(addr);
  return isBlockedIpv4(addr);
}

function isBlockedIpv4(ip: string): boolean {
  const m = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return true; // แปลงไม่ได้ = กันไว้ก่อน
  const o = m.slice(1).map(Number);
  if (o.some((n) => n > 255)) return true;
  const [a, b] = o;
  if (a === 0) return true;                        // 0.0.0.0/8
  if (a === 10) return true;                       // 10/8 private
  if (a === 127) return true;                      // loopback
  if (a === 169 && b === 254) return true;         // link-local (รวม metadata 169.254.169.254)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16/12 private
  if (a === 192 && b === 168) return true;         // 192.168/16 private
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64/10 CGNAT
  if (a === 192 && b === 0 && o[2] === 0) return true; // 192.0.0/24
  if (a === 192 && b === 0 && o[2] === 2) return true; // 192.0.2/24 TEST-NET-1
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18/15 benchmark
  if (a === 198 && b === 51 && o[2] === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && o[2] === 113) return true; // TEST-NET-3
  if (a >= 224) return true;                       // 224/4 multicast + 240/4 reserved + 255.255.255.255
  return false;
}

function isBlockedIpv6(ip: string): boolean {
  // IPv4-mapped/compat: ::ffff:a.b.c.d หรือ ::a.b.c.d → ตรวจเป็น IPv4
  const v4 = ip.match(/(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/);
  if (v4 && (ip.startsWith("::ffff:") || ip === `::${v4[1]}`)) return isBlockedIpv4(v4[1]);
  if (ip === "::1" || ip === "::") return true;    // loopback / unspecified
  const head = ip.replace(/^::/, "").split(":")[0] ?? "";
  const first = parseInt(head || "0", 16);
  if ((first & 0xfe00) === 0xfc00) return true;    // fc00::/7 ULA
  if ((first & 0xffc0) === 0xfe80) return true;    // fe80::/10 link-local
  if ((first & 0xff00) === 0xff00) return true;    // ff00::/8 multicast
  return false;
}
