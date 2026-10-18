import "server-only";
import type { GraphUserLike } from "@/lib/m365-plan";

/**
 * Microsoft Graph REST client ขั้นต่ำ (ไม่ใช้ SDK) — แบบเดียวกับ src/lib/gemini.ts
 *
 * ใช้ client-credentials flow (ไม่มีคนล็อกอิน) เพราะต้องให้ cron/ระบบเรียกเองได้ตอนตี 2
 * ต้องมี App Registration ใน Azure AD ที่ได้ Application permission `User.ReadWrite.All`
 * + `Organization.Read.All` และผ่าน "Grant admin consent" มาแล้ว
 *
 * ทุกฟังก์ชันต้องทำงานแบบ no-op เงียบ ๆ เมื่อยังไม่ได้ตั้ง env — ระบบทั้งหมดต้องไม่พังสำหรับ
 * คนที่ยังไม่เปิดใช้ฟีเจอร์นี้
 */

const GRAPH = "https://graph.microsoft.com/v1.0";

export function isGraphConfigured(): boolean {
  return Boolean(
    process.env.AZURE_TENANT_ID?.trim() &&
    process.env.AZURE_CLIENT_ID?.trim() &&
    process.env.AZURE_CLIENT_SECRET?.trim()
  );
}

/** cache token ระดับโมดูล — ขอใหม่เมื่อเหลืออายุ <60 วินาที (กันขอ token ทุกครั้งที่มีคนเปิดหน้า) */
let tokenCache: { token: string; expiresAt: number } | null = null;

async function getGraphToken(): Promise<string> {
  if (!isGraphConfigured()) throw new Error("ยังไม่ได้ตั้งค่า AZURE_TENANT_ID / AZURE_CLIENT_ID / AZURE_CLIENT_SECRET");
  if (tokenCache && tokenCache.expiresAt - Date.now() > 60_000) return tokenCache.token;

  const body = new URLSearchParams({
    client_id: process.env.AZURE_CLIENT_ID!.trim(),
    client_secret: process.env.AZURE_CLIENT_SECRET!.trim(),
    scope: "https://graph.microsoft.com/.default",
    grant_type: "client_credentials",
  });
  const r = await fetch(`https://login.microsoftonline.com/${process.env.AZURE_TENANT_ID!.trim()}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error_description ?? `ขอ token ไม่สำเร็จ (HTTP ${r.status})`);
  tokenCache = { token: j.access_token, expiresAt: Date.now() + (j.expires_in ?? 3600) * 1000 };
  return tokenCache.token;
}

async function graphFetch(path: string, init?: RequestInit): Promise<Response> {
  const token = await getGraphToken();
  return fetch(path.startsWith("http") ? path : `${GRAPH}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...init?.headers },
  });
}

/** ดึงผู้ใช้ทั้ง tenant — วน paging ตาม @odata.nextLink จนหมด */
export async function listGraphUsers(): Promise<GraphUserLike[]> {
  const out: GraphUserLike[] = [];
  let url = "/users?$select=id,mail,userPrincipalName,displayName,accountEnabled,assignedLicenses&$top=999";
  while (url) {
    const r = await graphFetch(url);
    const j = await r.json();
    if (!r.ok) throw new Error(j.error?.message ?? `ดึงรายชื่อผู้ใช้ไม่สำเร็จ (HTTP ${r.status})`);
    for (const u of j.value ?? []) {
      out.push({
        id: u.id,
        mail: u.mail ?? null,
        userPrincipalName: u.userPrincipalName,
        displayName: u.displayName ?? null,
        accountEnabled: Boolean(u.accountEnabled),
        assignedLicenses: (u.assignedLicenses ?? []).map((l: { skuId: string }) => ({ skuId: l.skuId })),
      });
    }
    url = j["@odata.nextLink"] ?? "";
  }
  return out;
}

/** license ที่ tenant ซื้อไว้จริง — ใช้ทำ dropdown ในหน้าตั้งค่า mapping (ไม่ต้องพิมพ์ GUID เอง) */
export async function listGraphSkus(): Promise<{ skuId: string; skuPartNumber: string; enabled: number; consumed: number }[]> {
  const r = await graphFetch("/subscribedSkus");
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message ?? `ดึงรายการ license ไม่สำเร็จ (HTTP ${r.status})`);
  return (j.value ?? []).map((s: { skuId: string; skuPartNumber: string; prepaidUnits?: { enabled?: number }; consumedUnits?: number }) => ({
    skuId: s.skuId,
    skuPartNumber: s.skuPartNumber,
    enabled: s.prepaidUnits?.enabled ?? 0,
    consumed: s.consumedUnits ?? 0,
  }));
}

export async function findGraphUserByUpn(upn: string): Promise<GraphUserLike | null> {
  const r = await graphFetch(`/users/${encodeURIComponent(upn)}?$select=id,mail,userPrincipalName,displayName,accountEnabled,assignedLicenses`);
  if (r.status === 404) return null;
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message ?? `ค้นหาผู้ใช้ไม่สำเร็จ (HTTP ${r.status})`);
  return {
    id: j.id, mail: j.mail ?? null, userPrincipalName: j.userPrincipalName,
    displayName: j.displayName ?? null,
    accountEnabled: Boolean(j.accountEnabled),
    assignedLicenses: (j.assignedLicenses ?? []).map((l: { skuId: string }) => ({ skuId: l.skuId })),
  };
}

/**
 * สร้างผู้ใช้ใหม่ — คืน `usernameTaken: true` แยกจาก error อื่น เพื่อให้ caller รู้ว่าควรลองชื่อถัดไป
 * ไม่ใช่ล้มเลิก (Graph คืน 400 พร้อมข้อความที่มีคำว่า userPrincipalName เมื่อชื่อซ้ำ ไม่ใช่ 409)
 */
export async function createGraphUser(input: {
  displayName: string;
  userPrincipalName: string;
  password: string;
}): Promise<{ ok: true; id: string; userPrincipalName: string } | { ok: false; error: string; usernameTaken: boolean }> {
  const mailNickname = input.userPrincipalName.split("@")[0];
  const r = await graphFetch("/users", {
    method: "POST",
    body: JSON.stringify({
      accountEnabled: true,
      displayName: input.displayName,
      mailNickname,
      userPrincipalName: input.userPrincipalName,
      passwordProfile: { password: input.password, forceChangePasswordNextSignIn: true },
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (r.ok) return { ok: true, id: j.id, userPrincipalName: j.userPrincipalName };
  const message: string = j.error?.message ?? `สร้างบัญชีไม่สำเร็จ (HTTP ${r.status})`;
  // ต้องเช็คทั้ง "already exists/already in use" คู่กับชื่อ property (userPrincipalName/proxyAddress)
  // พร้อมกัน ห้ามใช้แค่ตัวใดตัวหนึ่งแบบ || เฉยๆ — Graph คืน 400 ที่มีคำว่า userPrincipalName ได้จาก
  // สาเหตุอื่นด้วย (เช่น "Invalid value specified for property 'userPrincipalName'" ตอน domain ผิด/
  // มีอักขระต้องห้าม) ถ้าตีความผิดว่าชื่อซ้ำ caller (ที่เรียกฟังก์ชันนี้) จะเข้าใจผิดว่าต้องลองชื่อถัดไป
  // (somchai1@, somchai2@, ...) เปลืองโควตา retry ทั้ง 5 ครั้งไปกับการสร้างที่ไม่มีทางสำเร็จเลย
  // แล้ว error ตัวจริงก็ไม่มีวันโผล่ให้เห็น
  const usernameTaken =
    r.status === 409 ||
    (/already exists|already in use/i.test(message) && /userPrincipalName|proxyAddress/i.test(message));
  return { ok: false, error: message, usernameTaken };
}

export async function assignGraphLicense(userId: string, skuId: string): Promise<{ ok: boolean; error?: string }> {
  const r = await graphFetch(`/users/${userId}/assignLicense`, {
    method: "POST",
    body: JSON.stringify({ addLicenses: [{ skuId, disabledPlans: [] }], removeLicenses: [] }),
  });
  if (r.ok) return { ok: true };
  const j = await r.json().catch(() => ({}));
  return { ok: false, error: j.error?.message ?? `ผูก license ไม่สำเร็จ (HTTP ${r.status})` };
}

/** ถอดไลเซนส์ (ตอนพนักงานลาออก — lib/employees/offboard.ts) · endpoint เดียวกับ assignGraphLicense แค่ส่ง removeLicenses */
export async function removeGraphLicenses(userId: string, skuIds: string[]): Promise<{ ok: boolean; error?: string }> {
  const r = await graphFetch(`/users/${userId}/assignLicense`, {
    method: "POST",
    body: JSON.stringify({ addLicenses: [], removeLicenses: skuIds }),
  });
  if (r.ok) return { ok: true };
  const j = await r.json().catch(() => ({}));
  return { ok: false, error: j.error?.message ?? `ถอด license ไม่สำเร็จ (HTTP ${r.status})` };
}

/** ตั้งรหัสผ่านใหม่ + บังคับเปลี่ยนตอนล็อกอินครั้งแรก — caller เป็นคนสุ่มรหัสมาเองแล้วเอาไปโชว์ */
export async function resetGraphUserPassword(userId: string, password: string): Promise<{ ok: boolean; error?: string }> {
  const r = await graphFetch(`/users/${userId}`, {
    method: "PATCH",
    body: JSON.stringify({ passwordProfile: { password, forceChangePasswordNextSignIn: true } }),
  });
  if (r.ok) return { ok: true };
  const j = await r.json().catch(() => ({}));
  return { ok: false, error: j.error?.message ?? `ตั้งรหัสผ่านใหม่ไม่สำเร็จ (HTTP ${r.status})` };
}
