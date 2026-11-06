/**
 * ความคืบหน้าการรับพนักงานใหม่ — คำนวณสดจากข้อมูลจริงทุกครั้ง ไม่มีใครติ๊กเอง
 * แบบที่ผู้ใช้เลือก: docs/mockups/it-gaps-5-7.html ส่วนที่ 5 (2569-11-06) · ตาราง OnboardingPlan
 * ใช้ทั้งแถบ "พนักงานใหม่" ในหน้าพนักงาน และหมวดแจ้งเตือน onboardingNotReady — ห้ามคิดขั้นซ้ำที่อื่น
 */

/** เตือนในศูนย์แจ้งเตือนเมื่อเหลือกี่วันจะเริ่มงานแต่ยังเตรียมไม่ครบ */
export const ONBOARDING_WARN_DAYS = 3;

/** หมวดอุปกรณ์ที่เลือกจองได้ในหน้าต่าง (รหัส AssetCategory) — คอม จอ คีย์บอร์ด/เมาส์ UPS */
export const ONBOARDING_CATEGORY_CODES = ["01", "02", "03", "05"] as const;

const APPROVED = new Set(["approved", "provisioning", "completed"]);
const STATUS_TEXT: Record<string, string> = {
  draft: "ยังเป็นฉบับร่าง", pending: "รออนุมัติ", rejected: "ไม่อนุมัติ", cancelled: "ถูกยกเลิก",
  approved: "อนุมัติแล้ว", provisioning: "กำลังเตรียมบัญชี", completed: "เสร็จแล้ว",
};

export type OnboardingInput = {
  startDate: string;
  today: string;
  reservedCount: number;
  reservedLabels: string[];
  handedOverAt: string | null;
  employeeEmail: string | null;
  /** "none" = ยืนยันแล้วว่าไม่ใช้ M365 */
  m365Plan: string | null;
  accessRequest: { requestNo: string; status: string; wantsM365: boolean; currentStepLabel: string | null; tasksTotal: number; tasksDone: number; taskLabels: string[] } | null;
};

export type OnboardingStepKey = "profile" | "reserve" | "access" | "email" | "tasks" | "handover";
export type OnboardingStep = { key: OnboardingStepKey; title: string; sub: string; done: boolean };

export type OnboardingProgress = {
  steps: OnboardingStep[];
  done: number;
  total: number;
  complete: boolean;
  /** วันเริ่มงานลบวันนี้ (ติดลบ = เริ่มงานไปแล้ว) */
  daysToStart: number;
  /** ยังไม่ครบและเหลือ ≤ ONBOARDING_WARN_DAYS วัน (รวมเริ่มงานไปแล้ว) */
  warn: boolean;
};

const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);

export function onboardingProgress(i: OnboardingInput): OnboardingProgress {
  const ar = i.accessRequest;
  const handed = i.handedOverAt != null;
  const noDevices = i.reservedCount === 0 && !handed;
  const emailNeeded = i.m365Plan !== "none" && (ar ? ar.wantsM365 : true);

  const steps: OnboardingStep[] = [
    { key: "profile", title: "สร้างทะเบียนพนักงาน", sub: "", done: true },
    {
      key: "reserve",
      title: handed ? "จองอุปกรณ์แล้ว" : noDevices ? "ไม่ได้จองอุปกรณ์" : `จองอุปกรณ์ ${i.reservedCount} ชิ้น`,
      sub: handed ? "" : noDevices ? "ไม่มีอุปกรณ์ต้องจ่าย" : i.reservedLabels.slice(0, 3).join(" · "),
      done: true,
    },
    {
      key: "access", title: "ใบขอสิทธิ์อนุมัติครบ",
      sub: !ar ? "ยังไม่มีใบขอสิทธิ์ (FM-IT-01)" : APPROVED.has(ar.status) ? ar.requestNo : `${ar.requestNo} · ${ar.status === "pending" && ar.currentStepLabel ? `รออนุมัติ${ar.currentStepLabel}` : STATUS_TEXT[ar.status] ?? ar.status}`,
      done: !!ar && APPROVED.has(ar.status),
    },
    {
      key: "email", title: emailNeeded ? "มีอีเมล Microsoft 365" : "ไม่ต้องใช้อีเมล Microsoft 365",
      sub: !emailNeeded ? "" : i.employeeEmail ? i.employeeEmail : "ติ๊กเองเมื่อทะเบียนมีอีเมล",
      done: !emailNeeded || !!i.employeeEmail?.trim(),
    },
    {
      key: "tasks", title: "งานเตรียมบัญชีครบ",
      sub: !ar ? "รอใบขอสิทธิ์" : ar.tasksTotal === 0 ? (ar.status === "completed" ? "" : "ขึ้นหลังใบอนุมัติ") : `${ar.tasksDone}/${ar.tasksTotal} · ${ar.taskLabels.slice(0, 3).join(" · ")}`,
      done: !!ar && (ar.status === "completed" || (ar.tasksTotal > 0 && ar.tasksDone >= ar.tasksTotal)),
    },
    {
      key: "handover", title: "ส่งมอบอุปกรณ์",
      sub: handed ? "ส่งมอบแล้ว" : noDevices ? "ไม่มีอุปกรณ์ต้องส่งมอบ" : "กดในวันเริ่มงาน = จ่ายจริง + ลงประวัติเครื่อง",
      done: handed || noDevices,
    },
  ];
  const done = steps.filter((s) => s.done).length;
  const complete = done === steps.length;
  const daysToStart = dayDiff(i.startDate, i.today);
  return { steps, done, total: steps.length, complete, daysToStart, warn: !complete && daysToStart <= ONBOARDING_WARN_DAYS };
}

/** ข้อความ "อีก N วัน" ของวันเริ่มงาน */
export function startDateText(daysToStart: number): string {
  if (daysToStart > 0) return `อีก ${daysToStart} วัน`;
  if (daysToStart === 0) return "เริ่มงานวันนี้";
  return `เริ่มงานมาแล้ว ${-daysToStart} วัน`;
}
