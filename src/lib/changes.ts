/**
 * การเปลี่ยนแปลงระบบ (change management) — สูตรกลางที่เดียวของทั้งโมดูล (client-safe ไม่มี IO)
 * แบบที่ผู้ใช้เลือก: docs/mockups/changes-nx-a.html
 *
 * - ความเสี่ยงคำนวณจาก ผลกระทบถ้าพลาด × โอกาสพลาด — ไม่มีใครเลือกเอง (แนวเดียวกับ priority ของคำร้อง ADR 0018)
 * - สายอนุมัติคำนวณจาก ประเภท × ความเสี่ยง:
 *     มาตรฐาน → ไม่มีขั้น (อนุมัติไว้ล่วงหน้า) · ฉุกเฉิน → หัวหน้า IT แบบย้อนหลัง
 *     ปกติ: ต่ำ → หัวหน้า IT · กลาง → + เจ้าของระบบ · สูง → + เจ้าของระบบ + ผู้อำนวยการ
 * - ผู้ลงมืออนุมัติใบของตัวเองไม่ได้ (ตรวจฝั่ง server ใน actions/changes.ts)
 */

export const CHANGE_TYPES = ["standard", "normal", "emergency"] as const;
export type ChangeType = (typeof CHANGE_TYPES)[number];
export const CHANGE_TYPE_TH: Record<ChangeType, string> = { standard: "มาตรฐาน", normal: "ปกติ", emergency: "ฉุกเฉิน" };
export const CHANGE_TYPE_HINT: Record<ChangeType, string> = {
  standard: "ทำซ้ำได้ มีขั้นตอนตายตัว อนุมัติไว้ล่วงหน้าแล้ว ไม่ต้องรออนุมัติรายครั้ง",
  normal: "งานทั่วไป ต้องผ่านสายอนุมัติก่อนลงมือ",
  emergency: "ระบบใช้งานไม่ได้อยู่ ลงมือได้ทันที แล้วขออนุมัติย้อนหลังภายใน 1 วันทำการ",
};

export type Level = 1 | 2 | 3;
export const IMPACT_TH: Record<Level, string> = { 1: "ผู้ใช้ไม่รู้สึก", 2: "บางแผนกหรือบางหน้าจอใช้ไม่ได้", 3: "ทั้งองค์กรใช้ระบบไม่ได้" };
export const LIKELIHOOD_TH: Record<Level, string> = {
  1: "ทำแบบนี้มาแล้ว ทดสอบแล้ว",
  2: "ทำครั้งแรก ทดสอบในเครื่องทดสอบแล้ว",
  3: "แก้ฐานข้อมูลหรือโครงสร้าง ย้อนกลับยาก",
};
export const RISK_TH: Record<Level, string> = { 1: "ต่ำ", 2: "กลาง", 3: "สูง" };
export const RISK_TONE: Record<Level, string> = { 1: "var(--nx-ok)", 2: "var(--nx-warn)", 3: "var(--nx-crit)" };

export const isLevel = (n: unknown): n is Level => n === 1 || n === 2 || n === 3;

/** ผลคูณ ≥6 = สูง · 3–4 = กลาง · 1–2 = ต่ำ */
export function changeRisk(impact: Level, likelihood: Level): Level {
  const s = impact * likelihood;
  return s >= 6 ? 3 : s >= 3 ? 2 : 1;
}

export type ApprovalRole = "it_head" | "owner" | "director";
export const APPROVAL_ROLE_TH: Record<ApprovalRole, string> = { it_head: "หัวหน้า IT", owner: "เจ้าของระบบ", director: "ผู้อำนวยการ" };
export type ChainStep = { role: ApprovalRole; retroactive: boolean };

/**
 * สายอนุมัติของใบหนึ่งใบ — `hasOwner` = ระบบนั้นตั้งเจ้าของระบบไว้หรือไม่ (ไม่ได้ตั้ง = ข้ามขั้นเจ้าของระบบ
 * ไม่ส่งไปหาใครแทนเงียบ ๆ) · เปลี่ยนกติกาที่นี่ที่เดียว ฟอร์ม หน้ารายละเอียด และ server ใช้ตัวเดียวกัน
 */
export function approvalChain(type: ChangeType, risk: Level, hasOwner: boolean): ChainStep[] {
  if (type === "standard") return [];
  if (type === "emergency") return [{ role: "it_head", retroactive: true }];
  const steps: ChainStep[] = [{ role: "it_head", retroactive: false }];
  if (risk >= 2 && hasOwner) steps.push({ role: "owner", retroactive: false });
  if (risk >= 3) steps.push({ role: "director", retroactive: false });
  return steps;
}

export const CHANGE_STATUSES = ["draft", "pending", "approved", "in_progress", "done", "rejected", "cancelled"] as const;
export type ChangeStatus = (typeof CHANGE_STATUSES)[number];
export const CHANGE_RESULTS = ["success", "partial", "rolled_back"] as const;
export type ChangeResult = (typeof CHANGE_RESULTS)[number];
export const CHANGE_RESULT_TH: Record<ChangeResult, string> = { success: "สำเร็จ", partial: "สำเร็จ มีงานตามแก้", rolled_back: "ย้อนกลับแล้ว" };
export const CHANGE_RESULT_HINT: Record<ChangeResult, string> = {
  success: "ทดสอบหลังลงผ่าน",
  partial: "ใช้งานได้ แต่ยังมีจุดที่ต้องแก้ต่อ",
  rolled_back: "ทดสอบไม่ผ่าน คืนสภาพเดิมแล้ว",
};

export type Decision = "pending" | "approved" | "rejected";
export type StepLike = { stepNo: number; decision: Decision; retroactive: boolean };

/** ขั้นที่ถึงคิวตัดสินอยู่ตอนนี้ (ขั้นแรกที่ยัง pending โดยขั้นก่อนหน้าอนุมัติครบ) — null = ไม่มีขั้นที่รออยู่ */
export function activeStep<T extends StepLike>(steps: readonly T[]): T | null {
  const sorted = [...steps].sort((a, b) => a.stepNo - b.stepNo);
  for (const s of sorted) {
    if (s.decision === "rejected") return null;
    if (s.decision === "pending") return s;
  }
  return null;
}

/** ใบที่สถานะนี้ยังแก้เนื้อหาได้ (ใบที่รออนุมัติแก้แล้วสายอนุมัติเริ่มใหม่) */
export const canEditChange = (s: ChangeStatus) => s === "draft" || s === "pending";
export const canCancelChange = (s: ChangeStatus) => s === "draft" || s === "pending" || s === "approved";

export type StatusView = { label: string; tone: string; sub: string | null; key: string };

/**
 * ป้ายสถานะที่แสดง — รวมสถานะใบกับสถานะอนุมัติย้อนหลังของงานฉุกเฉิน ให้ทุกหน้าใช้คำเดียวกัน
 * `activeLabel` = ชื่อขั้นที่รออยู่ (เช่น "หัวหน้า IT") สำหรับบรรทัดรอง
 */
export function changeStatusView(c: {
  status: ChangeStatus; changeType: ChangeType; result: ChangeResult | null;
  steps: readonly (StepLike & { label: string })[];
}): StatusView {
  const act = activeStep(c.steps);
  const retro = c.changeType === "emergency" ? c.steps.find((s) => s.retroactive) ?? null : null;
  const retroPending = retro?.decision === "pending";
  const retroRejected = retro?.decision === "rejected";
  switch (c.status) {
    case "draft": return { key: "draft", label: "ร่าง ยังไม่ส่ง", tone: "var(--nx-muted)", sub: null };
    case "pending": {
      const n = c.steps.length;
      const i = act ? [...c.steps].sort((a, b) => a.stepNo - b.stepNo).indexOf(act) + 1 : n;
      return { key: "pending", label: `รออนุมัติ ขั้น ${i}/${n}`, tone: "var(--nx-warn)", sub: act ? `รอ ${act.label}` : null };
    }
    case "approved":
      return { key: "approved", label: c.changeType === "standard" ? "รอลงมือ (อนุมัติล่วงหน้า)" : "อนุมัติแล้ว รอลงมือ", tone: "var(--nx-info)", sub: null };
    case "in_progress":
      return { key: "in_progress", label: c.changeType === "emergency" ? "กำลังลงมือ (ฉุกเฉิน)" : "กำลังลงมือ", tone: "var(--nx-info)", sub: retroPending ? "รออนุมัติย้อนหลัง" : null };
    case "rejected": return { key: "rejected", label: "ไม่อนุมัติ", tone: "var(--nx-crit)", sub: null };
    case "cancelled": return { key: "cancelled", label: "ยกเลิก", tone: "var(--nx-muted)", sub: null };
    case "done": {
      if (retroPending) return { key: "retro", label: "ลงมือแล้ว รออนุมัติย้อนหลัง", tone: "var(--nx-warn)", sub: "ภายใน 1 วันทำการ" };
      const r = c.result ?? "success";
      const tone = r === "rolled_back" ? "var(--nx-crit)" : r === "partial" ? "var(--nx-warn)" : "var(--nx-ok)";
      return { key: r, label: CHANGE_RESULT_TH[r], tone, sub: retroRejected ? "ไม่อนุมัติย้อนหลัง" : null };
    }
  }
}

/** เลขที่ใบถัดไปของปี (พ.ศ.) — CHG-2569-0001 · ลำดับนับต่อจากเลขสูงสุดที่มี ไม่ใช่จำนวนใบ (ใบที่ลบไปไม่ทำให้เลขซ้ำ) */
export function nextChangeNo(existing: readonly string[], yearBE: number): string {
  const prefix = `CHG-${yearBE}-`;
  const max = existing.reduce((m, no) => {
    if (!no.startsWith(prefix)) return m;
    const n = Number(no.slice(prefix.length));
    return Number.isInteger(n) && n > m ? n : m;
  }, 0);
  return `${prefix}${String(max + 1).padStart(4, "0")}`;
}

/** สถานะที่นับว่า "กำหนดลงมือไว้" — ใช้หางานชนกันและวาดตารางช่วงลงมือ (ร่างไม่นับชน แต่ยังวาดแบบเส้นประ) */
export const SCHEDULED_STATUSES: readonly ChangeStatus[] = ["pending", "approved", "in_progress"];

/**
 * งานที่ชนกัน: ระบบเดียวกัน วันเดียวกัน (ตามปฏิทินไทย) มีมากกว่า 1 งานที่กำหนดลงมือไว้
 * ถ้าพังจะบอกไม่ได้ว่างานไหนเป็นต้นเหตุ — คืน map จาก id → id ของงานอื่นที่ชนด้วย
 */
export function changeClashes(rows: readonly { id: number; systemId: number; status: ChangeStatus; dayKey: string }[]): Map<number, number[]> {
  const groups = new Map<string, number[]>();
  for (const r of rows) {
    if (!SCHEDULED_STATUSES.includes(r.status)) continue;
    const k = `${r.systemId}|${r.dayKey}`;
    groups.set(k, [...(groups.get(k) ?? []), r.id]);
  }
  const out = new Map<number, number[]>();
  for (const ids of groups.values()) {
    if (ids.length < 2) continue;
    for (const id of ids) out.set(id, ids.filter((x) => x !== id));
  }
  return out;
}

/** นาที → ข้อความสั้น ("ไม่หยุด" ใช้กับช่องระบบหยุดเท่านั้น จึงให้ผู้เรียกส่ง zeroLabel เอง) */
export function fmtChangeMinutes(v: number | null | undefined, zeroLabel = "0 นาที"): string {
  if (v == null) return "—";
  if (v <= 0) return zeroLabel;
  if (v < 60) return `${Math.round(v)} นาที`;
  const h = v / 60;
  return `${Number.isInteger(h) ? h : h.toFixed(1)} ชม.`;
}

/** ค่าในช่องคำร้องต้นเรื่องเป็นได้ทั้งเลขที่เปล่า ๆ หรือป้าย "<เลขที่> · <ช่อง> · <อาการ>" จากรายการ — คืนเฉพาะเลขที่ */
export function requestNoFromLabel(v: string | null | undefined): string {
  return (v ?? "").split(" · ")[0].trim();
}

/**
 * คนเดียวกันอนุมัติได้ขั้นเดียว — เจ้าของระบบที่เป็นหัวหน้า IT หรือผู้อำนวยการเอง ไม่ต้องอนุมัติซ้ำ (ผู้ใช้ยืนยัน 2569-10-19)
 * เก็บขั้นแรกที่เจอของแต่ละคน · ขั้นที่ยังไม่ได้ตั้งคน (null) ไม่ถือว่าซ้ำกัน
 */
export function dropRepeatApprovers<T extends { approverEmployeeId: number | null }>(steps: readonly T[]): T[] {
  const seen = new Set<number>();
  return steps.filter((s) => {
    if (s.approverEmployeeId == null) return true;
    if (seen.has(s.approverEmployeeId)) return false;
    seen.add(s.approverEmployeeId);
    return true;
  });
}

/**
 * ใครตัดสินขั้นนี้ในระบบได้ — แหล่งเดียวของทั้งปุ่มในหน้าจอ (waitsFor) และ decideChangeStep ฝั่ง server
 * - ผู้ลงมือตัดสินใบของตัวเองไม่ได้เสมอ
 * - ขั้นที่ตั้งคนไว้: คนนั้น · ขั้นที่ยังไม่ตั้งคน: ผู้ดูแลระบบ
 * - ขั้นที่ผู้อนุมัติเป็นผู้ลงมือเอง (เช่น เจ้าของระบบลงมือในระบบของตัวเอง): ผู้ดูแลระบบอนุมัติแทน (ผู้ใช้เลือก 2569-10-19)
 */
export function canDecideChange(
  step: { approverEmployeeId: number | null; approverIsImplementer: boolean },
  viewer: { employeeId: number | null; isAdmin: boolean; isImplementer: boolean },
): boolean {
  if (viewer.isImplementer) return false;
  if (step.approverEmployeeId == null || step.approverIsImplementer) return viewer.isAdmin;
  return step.approverEmployeeId === viewer.employeeId;
}
