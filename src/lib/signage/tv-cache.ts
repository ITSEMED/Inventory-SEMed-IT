// แคชไฟล์สื่อของหน้าเล่น /tv — key = `path` ในที่เก็บเสมอ ไม่ใช่ URL เซ็น (URL เปลี่ยนทุกครั้งที่ดึง manifest)
// Cache API ใช้ได้เฉพาะ secure context (บน http:// ของทีวี/WebView บางตัวไม่มี `caches`) → ไม่มี/ใช้ไม่ได้ ถอยไป IndexedDB
// ไฟล์นี้รันฝั่งเบราว์เซอร์เท่านั้น (เรียกจาก effect ของ tv-player) · ทุกฟังก์ชันกลืน error แล้วคืนค่าว่าง = แคชพังไม่ทำให้จอดำ

export interface MediaStore {
  get(path: string): Promise<Blob | null>;
  put(path: string, blob: Blob): Promise<void>;
  keys(): Promise<string[]>;
  del(path: string): Promise<void>;
}

const CACHE_NAME = "semed-tv-media";
const CACHE_PREFIX = "/__tv_media__/";

function cacheApiStore(cache: Cache): MediaStore {
  const req = (p: string) => new Request(location.origin + CACHE_PREFIX + encodeURIComponent(p));
  return {
    get: async (p) => { try { const r = await cache.match(req(p)); return r ? await r.blob() : null; } catch { return null; } },
    put: async (p, b) => { try { await cache.put(req(p), new Response(b)); } catch { /* โควตาเต็ม ฯลฯ */ } },
    keys: async () => {
      try {
        return (await cache.keys()).map((r) => decodeURIComponent(new URL(r.url).pathname.slice(CACHE_PREFIX.length)));
      } catch { return []; }
    },
    del: async (p) => { try { await cache.delete(req(p)); } catch { /* ignore */ } },
  };
}

function idbStore(db: IDBDatabase | null): MediaStore {
  const wrap = <T,>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> =>
    new Promise((resolve) => {
      if (!db) return resolve(null);
      try {
        const r = f(db.transaction("m", mode).objectStore("m"));
        r.onsuccess = () => resolve(r.result ?? null);
        r.onerror = () => resolve(null);
      } catch { resolve(null); }
    });
  return {
    get: async (p) => (await wrap("readonly", (s) => s.get(p))) as Blob | null,
    put: async (p, b) => { await wrap("readwrite", (s) => s.put(b, p)); },
    keys: async () => ((await wrap("readonly", (s) => s.getAllKeys())) as IDBValidKey[] | null ?? []).map(String),
    del: async (p) => { await wrap("readwrite", (s) => s.delete(p)); },
  };
}

function openIdb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const r = indexedDB.open("semed-tv", 1);
      r.onupgradeneeded = () => { r.result.createObjectStore("m"); };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}

export async function openMediaStore(): Promise<MediaStore> {
  if (typeof caches !== "undefined") {
    try { return cacheApiStore(await caches.open(CACHE_NAME)); } catch { /* ถอยไป IndexedDB */ }
  }
  return idbStore(await openIdb());
}

/** ดาวน์โหลดเป็น blob ด้วย XHR (ชุดทดลองบนทีวีจริงใช้ XHR) — ล้มเหลวคืน null */
export function downloadBlob(url: string): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      const x = new XMLHttpRequest();
      x.open("GET", url);
      x.responseType = "blob";
      x.onload = () => resolve(x.status === 200 ? (x.response as Blob) : null);
      x.onerror = () => resolve(null);
      x.send();
    } catch { resolve(null); }
  });
}
