import type { IdeaStatus, IdeaSystemTag } from "@prisma/client";
import { IDEA_STATUS_META, IDEA_SYSTEM_TAG_LABEL, IDEA_TERMINAL_STATUSES } from "@/lib/idea/status";

/**
 * ตรรกะล้วนของหน้ากระดานไอเดีย /ideas (กรอง · เรียง · ป้าย "ควรพิจารณาก่อน") — แยกจากหน้าจอเพื่อให้เทสต์ได้
 * ค่าทุกตัวเป็น JSON ล้วน (วันที่เป็นข้อความ ISO) เพราะแถวมาจาก unstable_cache แล้วส่งต่อลง client
 */

/** เกณฑ์ "คนเจอเยอะ ควรพิจารณาก่อน" — ยังไม่มีตัวเลขอ้างอิงจากผู้ใช้ เลือกค่ากลางไว้ ปรับได้ที่นี่ที่เดียว */
export const SUPPORTER_HIGHLIGHT_THRESHOLD = 5;

export type IdeaSupporterView = { id: number; name: string; department: string | null; createdAt: string };

export type IdeaView = {
  id: number;
  ideaNo: string;
  trackToken: string | null;
  title: string;
  systemTag: IdeaSystemTag;
  reporterName: string;
  department: string | null;
  status: IdeaStatus;
  published: boolean;
  description: string;
  frequency: string | null;
  workaround: string | null;
  rejectionReason: string | null;
  /** วันที่ปิดเรื่อง (ไม่ผ่าน หรือ ยกเป็นโครงการ) */
  decidedAt: string | null;
  createdAt: string;
  /** อายุของใบเป็นวันตามปฏิทินไทย คิดฝั่ง server */
  ageDays: number;
  projectId: number | null;
  projectName: string | null;
  supporters: IdeaSupporterView[];
};

export const IDEA_SORTS = {
  pri: "ควรหยิบก่อน",
  new: "เสนอล่าสุดก่อน",
  old: "เสนอนานสุดก่อน",
  n: "คนเจอเยอะสุดก่อน",
  title: "ชื่อไอเดีย ก–ฮ",
  by: "ผู้เสนอ ก–ฮ",
  no: "เลขที่",
} as const;
export type IdeaSortKey = keyof typeof IDEA_SORTS;

export type IdeaFilter = { q: string; status: IdeaStatus | "all"; tag: IdeaSystemTag | ""; pub: "y" | "n" | "" };

/** ยังรอตัดสินใจ และมีคนเจอปัญหาเดียวกันถึงเกณฑ์ — ใบที่ปิดเรื่องแล้วไม่เน้น */
export function isHotIdea(i: Pick<IdeaView, "status" | "supporters">): boolean {
  return i.supporters.length >= SUPPORTER_HIGHLIGHT_THRESHOLD && !IDEA_TERMINAL_STATUSES.includes(i.status);
}

/** ใบที่ยังไม่เผยแพร่และยังไม่มีคนกด: 0 เพราะไม่มีใครเห็น ไม่ใช่ไม่มีใครเจอ — หน้าจอแสดง "ยังไม่เปิดให้กด" แทนเลข 0 */
export function isVoteClosed(i: Pick<IdeaView, "status" | "published" | "supporters">): boolean {
  return !i.published && i.supporters.length === 0 && i.status !== "rejected";
}

export function ideaMatchesQuery(i: IdeaView, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  return [i.ideaNo, i.title, IDEA_SYSTEM_TAG_LABEL[i.systemTag], i.reporterName, i.department ?? "", IDEA_STATUS_META[i.status].label, i.published ? "เผยแพร่แล้ว" : "ซ่อนอยู่"]
    .join(" ").toLowerCase().includes(needle);
}

/** ลำดับกลุ่มของ "ควรหยิบก่อน": รอตัดสิน (ใหม่ + กำลังพิจารณา) → พักไว้ → ปิดเรื่องแล้ว */
const PRIORITY_RANK: Record<IdeaStatus, number> = { new: 0, reviewing: 0, parked: 1, promoted: 2, rejected: 2 };

const byCreated = (a: IdeaView, b: IdeaView) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id - b.id);

const COMPARATORS: Record<IdeaSortKey, (a: IdeaView, b: IdeaView) => number> = {
  pri: (a, b) => PRIORITY_RANK[a.status] - PRIORITY_RANK[b.status] || b.supporters.length - a.supporters.length || byCreated(a, b),
  new: (a, b) => byCreated(b, a),
  old: byCreated,
  n: (a, b) => b.supporters.length - a.supporters.length || byCreated(a, b),
  title: (a, b) => a.title.localeCompare(b.title, "th") || byCreated(a, b),
  by: (a, b) => a.reporterName.localeCompare(b.reporterName, "th") || byCreated(a, b),
  no: (a, b) => (a.ideaNo < b.ideaNo ? -1 : a.ideaNo > b.ideaNo ? 1 : 0),
};

export function filterIdeas(ideas: IdeaView[], f: IdeaFilter): IdeaView[] {
  return ideas.filter((i) =>
    ideaMatchesQuery(i, f.q) &&
    (f.status === "all" || i.status === f.status) &&
    (!f.tag || i.systemTag === f.tag) &&
    (!f.pub || (f.pub === "y" ? i.published : !i.published))
  );
}

export function sortIdeas(ideas: IdeaView[], key: IdeaSortKey): IdeaView[] {
  return [...ideas].sort(COMPARATORS[key]);
}

/** จำนวนคนที่เจอปัญหาเดียวกันแยกตามแผนก เรียงมากไปน้อย */
export function supportersByDepartment(supporters: IdeaSupporterView[]): { department: string; count: number }[] {
  const m = new Map<string, number>();
  for (const s of supporters) {
    const k = s.department ?? "ไม่ระบุแผนก";
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m].map(([department, count]) => ({ department, count })).sort((a, b) => b.count - a.count || a.department.localeCompare(b.department, "th"));
}

export function ageLabel(days: number): string {
  return days <= 0 ? "วันนี้" : days === 1 ? "เมื่อวาน" : `${days} วันที่แล้ว`;
}
