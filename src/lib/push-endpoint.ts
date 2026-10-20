/** push service ของเบราว์เซอร์หลัก (Chrome/Edge/Firefox/Safari) — endpoint ของ Web Push ต้องเป็น https ของโฮสต์เหล่านี้ */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/, /^web\.push\.apple\.com$/];

export function isKnownPushEndpoint(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && PUSH_HOSTS.some((re) => re.test(u.hostname));
  } catch {
    return false;
  }
}
