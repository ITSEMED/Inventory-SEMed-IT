import { normalizeMac } from "./mac";
import { SCAN_PORTS, SCAN_VLANS, parseIpv4, vlanOfIp, ipToInt, type ScanVlan } from "./vlans";

/**
 * ตรวจและจัดรูปผลสแกนที่ Agent ส่งมา (POST /api/agent/ip-scan) — ไม่เชื่ออะไรจากเครื่องเลย:
 * VLAN ต้องเป็นวงที่ดูแล · IP ต้องอยู่ในวงที่อ้าง · MAC ต้องเป็น MAC จริง (ตัวตนของเครื่อง) ·
 * พอร์ตเฉพาะชุดที่ตกลงไว้ · ข้อความตัดให้พอดีคอลัมน์ · วงที่ ok=false ทิ้งรายการเครื่องทั้งหมด
 */

export const IP_SCAN_LIMITS = {
  maxBodyBytes: 512 * 1024,
  hostsPerVlan: 1024,
  hostname: 150,
  error: 255,
} as const;

const SOURCES = ["ping", "arp", "self", "fg_arp", "fg_dhcp"] as const;
export type ScanSource = (typeof SOURCES)[number];

export type ScanObservation = {
  mac: string; // "AA:BB:CC:DD:EE:FF"
  ip: string;
  hostname: string | null;
  alive: boolean;
  ports: number[];
  sources: ScanSource[];
};

export type ScanVlanResult =
  | { vlan: number; ok: true; hosts: ScanObservation[] }
  | { vlan: number; ok: false; error: string };

export type ParsedScan = { trigger: "schedule" | "manual"; durationMs: number | null; vlans: ScanVlanResult[] };

const str = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null;
  // ตัดอักขระควบคุมทิ้ง (ชื่อเครื่องจาก DHCP มาจากเครื่องของใครก็ได้ในวงแขก)
  const s = v.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return s ? s.slice(0, max) : null;
};

/** รวมรายการที่ MAC เดียวกันหลายแถวในวงเดียว (ping + ARP + DHCP เจอเครื่องเดียวกัน) ให้เหลือแถวเดียว */
export function mergeObservations(rows: ScanObservation[]): ScanObservation[] {
  const byMac = new Map<string, ScanObservation>();
  for (const r of rows) {
    const cur = byMac.get(r.mac);
    if (!cur) { byMac.set(r.mac, { ...r, ports: [...r.ports], sources: [...r.sources] }); continue; }
    // MAC เดียวหลาย IP (เครื่องมี 2 IP หรือข้อมูล ARP ค้าง) — ใช้ IP ที่ตอบ ping ก่อน ไม่งั้นเลขน้อยกว่า
    const takeNew = (r.alive && !cur.alive) || (r.alive === cur.alive && ipToInt(r.ip) < ipToInt(cur.ip));
    if (takeNew) cur.ip = r.ip;
    cur.alive ||= r.alive;
    cur.hostname ??= r.hostname;
    cur.ports = [...new Set([...cur.ports, ...r.ports])].sort((a, b) => a - b);
    cur.sources = [...new Set([...cur.sources, ...r.sources])];
  }
  return [...byMac.values()];
}

export function parseScanPayload(body: unknown, nets: readonly ScanVlan[] = SCAN_VLANS): { ok: true; value: ParsedScan } | { ok: false; error: string } {
  if (!body || typeof body !== "object") return { ok: false, error: "invalid body" };
  const b = body as Record<string, unknown>;
  if (!Array.isArray(b.vlans)) return { ok: false, error: "vlans required" };

  const seen = new Set<number>();
  const vlans: ScanVlanResult[] = [];
  // เพดานคงที่ (ไม่ใช่จำนวนวงของเครื่อง) — เครื่องสาขามีวงเดียว ถ้าตัดเท่า nets.length รายการแปลกปลอมตัวแรกจะดันวงจริงหลุด
  for (const raw of b.vlans.slice(0, 16)) {
    if (!raw || typeof raw !== "object") continue;
    const v = raw as Record<string, unknown>;
    const def = nets.find((x) => x.id === v.vlan);
    if (!def || seen.has(def.id)) continue;
    seen.add(def.id);
    if (v.ok !== true) {
      vlans.push({ vlan: def.id, ok: false, error: str(v.error, IP_SCAN_LIMITS.error) ?? "unknown error" });
      continue;
    }
    const hosts: ScanObservation[] = [];
    for (const h of Array.isArray(v.hosts) ? v.hosts.slice(0, IP_SCAN_LIMITS.hostsPerVlan) : []) {
      if (!h || typeof h !== "object") continue;
      const o = h as Record<string, unknown>;
      const ip = parseIpv4(o.ip);
      const mac = normalizeMac(o.mac);
      if (!ip || !mac || vlanOfIp(ip, nets) !== def.id) continue;
      const ports = def.source === "local" && Array.isArray(o.ports)
        ? [...new Set(o.ports.filter((p): p is number => (SCAN_PORTS as readonly number[]).includes(p as number)))].sort((a, c) => a - c)
        : [];
      const sources = Array.isArray(o.sources) ? o.sources.filter((s): s is ScanSource => (SOURCES as readonly unknown[]).includes(s)) : [];
      hosts.push({ mac, ip, hostname: str(o.hostname, IP_SCAN_LIMITS.hostname), alive: o.alive === true, ports, sources });
    }
    vlans.push({ vlan: def.id, ok: true, hosts: mergeObservations(hosts) });
  }
  if (vlans.length === 0) return { ok: false, error: "no known vlan in payload" };

  const durationMs = typeof b.durationMs === "number" && Number.isFinite(b.durationMs) ? Math.max(0, Math.min(3_600_000, Math.round(b.durationMs))) : null;
  return { ok: true, value: { trigger: b.trigger === "manual" ? "manual" : "schedule", durationMs, vlans } };
}
