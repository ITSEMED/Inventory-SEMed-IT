import { tabletNameKey, type TabletStatus } from "./status.pure";

/** ผลอ่านรูปถ่ายการเบิก (ผ่านการตรวจรูปร่างแล้ว — ค่าจาก AI ไม่น่าเชื่อถือ ต้องผ่าน sanitizeReading เสมอ) */
export type PhotoReading = {
  company: string | null;
  /** วันที่บนกระดาษตามที่เขียน เช่น "12/12/69" */
  dateText: string | null;
  /** วันที่แปลงเป็น yyyy-mm-dd (ค.ศ.) — null ถ้าอ่าน/แปลงไม่ได้ */
  date: string | null;
  papers: { text: string; declaredCount: number | null }[];
  tabletNumbers: string[];
  /** ป้ายที่เห็นแต่อ่านเลขไม่ออก/ถูกบัง */
  unreadable: number;
  notes: string | null;
};

const MAX_NAMES = 100;

/**
 * วันที่แบบไทย dd/mm/yy หรือ dd/mm/yyyy → yyyy-mm-dd (ค.ศ.)
 * ปี 2 หลัก = พ.ศ. (69 → 2569) · ปีเกิน 2400 = พ.ศ. · นอกนั้นถือเป็น ค.ศ. · วันที่ไม่มีจริง (31/02) = null
 */
export function parseThaiDate(raw: string | null | undefined): string | null {
  const m = raw?.trim().match(/^(\d{1,2})\s*[/.\-]\s*(\d{1,2})\s*[/.\-]\s*(\d{2}|\d{4})$/);
  if (!m) return null;
  const d = Number(m[1]), mo = Number(m[2]);
  let y = Number(m[3]);
  if (y < 100) y += 2500;
  if (y > 2400) y -= 543;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

const str = (v: unknown, max: number): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

export function sanitizeReading(raw: unknown): PhotoReading {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const dateText = str(r.dateText, 40);
  const papers = Array.isArray(r.papers)
    ? r.papers.slice(0, 20).flatMap((p) => {
        const o = (p && typeof p === "object" ? p : {}) as Record<string, unknown>;
        const text = str(o.text, 120);
        if (!text) return [];
        const c = typeof o.declaredCount === "number" && Number.isInteger(o.declaredCount) && o.declaredCount >= 0 && o.declaredCount <= 500 ? o.declaredCount : null;
        return [{ text, declaredCount: c }];
      })
    : [];
  const tabletNumbers = Array.isArray(r.tabletNumbers)
    ? r.tabletNumbers.slice(0, MAX_NAMES).flatMap((n) => { const s = typeof n === "number" ? String(n) : str(n, 30); return s ? [s] : []; })
    : [];
  const un = typeof r.unreadable === "number" && Number.isInteger(r.unreadable) && r.unreadable >= 0 ? Math.min(r.unreadable, 100) : 0;
  return { company: str(r.company, 150), dateText, date: parseThaiDate(dateText), papers, tabletNumbers, unreadable: un, notes: str(r.notes, 300) };
}

export type MatchCard = { id: number; number: string; name: string | null; noLabel?: string | null; status: TabletStatus };
export type TabletMatch = {
  /** เครื่องที่ว่างและตรงชื่อ — ติ๊กให้ในฟอร์มได้ */
  matched: MatchCard[];
  /** เครื่องมีในระบบแต่เบิกไม่ได้ (ใช้งานอยู่ / รอตรวจสอบ) */
  unavailable: MatchCard[];
  /** เลขที่อ่านได้แต่ไม่มี Tablet Name นี้ในระบบ */
  notFound: string[];
  /** เลขที่อ่านซ้ำ (นับครั้งเดียว) */
  duplicates: string[];
};

export function matchTabletNames(names: string[], cards: MatchCard[]): TabletMatch {
  const byKey = new Map<string, MatchCard>();
  // เลขบนป้ายมุมเครื่องคือ "NO" — จับคู่ด้วย NO เป็นหลัก (ทับชื่ออื่นที่บังเอิญซ้ำ) แล้วค่อยใช้ Tablet Name เป็นตัวสำรอง
  for (const c of cards) if (c.name?.trim()) byKey.set(tabletNameKey(c.name), c);
  for (const c of cards) if (c.noLabel?.trim()) byKey.set(tabletNameKey(c.noLabel), c);
  const seen = new Set<string>();
  const out: TabletMatch = { matched: [], unavailable: [], notFound: [], duplicates: [] };
  for (const n of names) {
    const key = tabletNameKey(n);
    if (!key) continue;
    if (seen.has(key)) { if (!out.duplicates.includes(n)) out.duplicates.push(n); continue; }
    seen.add(key);
    const card = byKey.get(key);
    if (!card) out.notFound.push(n);
    else if (card.status === "AVAILABLE") out.matched.push(card);
    else out.unavailable.push(card);
  }
  return out;
}

/** จำนวนรวมที่กระดาษเขียนไว้ (null = กระดาษไม่ได้ระบุจำนวนเลย) */
export function declaredTotal(papers: PhotoReading["papers"]): number | null {
  const counts = papers.map((p) => p.declaredCount).filter((c): c is number => c != null);
  return counts.length ? counts.reduce((a, b) => a + b, 0) : null;
}
