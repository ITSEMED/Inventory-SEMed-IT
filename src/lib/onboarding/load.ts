import "server-only";
import { prisma } from "@/lib/prisma";
import { todayISOInThailand } from "@/lib/utils";
import { onboardingProgress, ONBOARDING_CATEGORY_CODES, type OnboardingProgress } from "./progress.pure";

const M365_SYSTEM_CODE = "m365";

/** แผนรับพนักงานใหม่ที่ยังไม่ยกเลิก พร้อมความคืบหน้าสด — ค่าเป็น string/number ล้วน (ส่งลง client ได้) */
export type OnboardingBoardRow = {
  planId: number;
  employeeId: number;
  name: string;
  sub: string;
  startDate: string;
  accessRequestId: number | null;
  reserved: { assetId: number; code: string; label: string }[];
  progress: OnboardingProgress;
};

const assetLabel = (a: { assetId: string; deviceName: string | null; brand: string | null; series: string | null; category: { nameTh: string } | null }) =>
  a.deviceName?.trim() || [a.brand, a.series].filter(Boolean).join(" ") || a.category?.nameTh || a.assetId;

export async function loadOnboardingRows(opts: { includeComplete?: boolean } = {}): Promise<OnboardingBoardRow[]> {
  const today = todayISOInThailand();
  const plans = await prisma.onboardingPlan.findMany({
    where: { cancelledAt: null, employee: { isActive: true } },
    orderBy: { startDate: "asc" },
    select: {
      id: true, employeeId: true, startDate: true, handedOverAt: true, accessRequestId: true,
      employee: { select: { fullName: true, nickname: true, jobTitle: true, email: true, m365Plan: true, department: { select: { name: true } } } },
      reservations: { select: { asset: { select: { id: true, assetId: true, deviceName: true, brand: true, series: true, category: { select: { nameTh: true } } } } } },
      accessRequest: {
        select: {
          requestNo: true, status: true, deletedAt: true,
          systems: { select: { option: { select: { code: true } } } },
          steps: { where: { decision: "pending" }, orderBy: { stepNo: "asc" }, take: 1, select: { stepNo: true } },
          tasks: { select: { label: true, doneAt: true } },
        },
      },
    },
  });
  const rows = plans.map((p) => {
    const ar = p.accessRequest && !p.accessRequest.deletedAt ? p.accessRequest : null;
    const reserved = p.reservations.map((r) => ({ assetId: r.asset.id, code: r.asset.assetId, label: assetLabel(r.asset) }));
    const progress = onboardingProgress({
      startDate: p.startDate.toISOString().slice(0, 10), today,
      reservedCount: reserved.length, reservedLabels: reserved.map((r) => r.label),
      handedOverAt: p.handedOverAt?.toISOString() ?? null,
      employeeEmail: p.employee.email, m365Plan: p.employee.m365Plan,
      accessRequest: ar ? {
        requestNo: ar.requestNo, status: ar.status,
        wantsM365: ar.systems.some((s) => s.option.code === M365_SYSTEM_CODE),
        currentStepLabel: ar.steps[0] ? `ขั้นที่ ${ar.steps[0].stepNo}` : null,
        tasksTotal: ar.tasks.length, tasksDone: ar.tasks.filter((t) => t.doneAt).length,
        taskLabels: ar.tasks.filter((t) => !t.doneAt).map((t) => t.label),
      } : null,
    });
    return {
      planId: p.id, employeeId: p.employeeId,
      name: p.employee.nickname ? `${p.employee.fullName} (${p.employee.nickname})` : p.employee.fullName,
      sub: [p.employee.jobTitle, p.employee.department?.name].filter(Boolean).join(" · "),
      startDate: p.startDate.toISOString().slice(0, 10), accessRequestId: ar ? p.accessRequestId : null,
      reserved, progress,
    };
  });
  return opts.includeComplete ? rows : rows.filter((r) => !r.progress.complete);
}

export type OnboardingOptions = {
  departments: { id: number; name: string }[];
  categories: { code: string; nameTh: string; spare: { id: number; assetId: string; label: string }[]; spareTotal: number }[];
  /** ใบ FM-IT-01 ที่ยังไม่ผูกพนักงาน (ยังไม่ยกเลิก/ไม่อนุมัติ) — ให้เลือกผูกตอนรับพนักงานใหม่ */
  grants: { id: number; requestNo: string; name: string; jobTitle: string | null; departmentId: number | null; departmentName: string | null; systems: string[] }[];
};

/** ตัวเลือกของหน้าต่างรับพนักงานใหม่: แผนก · เครื่องสำรองที่ยังไม่ถูกจอง (หมวดละไม่เกิน 60 เครื่อง) · ใบขอสิทธิ์ที่ยังไม่ผูก */
export async function loadOnboardingOptions(): Promise<OnboardingOptions> {
  const [departments, cats, grants] = await Promise.all([
    prisma.department.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.assetCategory.findMany({ where: { code: { in: [...ONBOARDING_CATEGORY_CODES] } }, orderBy: { code: "asc" }, select: { id: true, code: true, nameTh: true } }),
    prisma.accessRequest.findMany({
      where: { kind: "grant", deletedAt: null, employeeId: null, status: { in: ["draft", "pending", "approved", "provisioning"] } },
      orderBy: { id: "desc" }, take: 30,
      select: { id: true, requestNo: true, titlePrefix: true, firstName: true, lastName: true, jobTitle: true, departmentId: true, departmentName: true, systems: { select: { labelSnapshot: true } } },
    }),
  ]);
  const categories = await Promise.all(cats.map(async (c) => {
    const where = { categoryId: c.id, status: "spare" as const, assignedTo: null, onboardingReservation: null };
    const [spare, spareTotal] = await Promise.all([
      prisma.asset.findMany({ where, orderBy: { assetId: "asc" }, take: 60, select: { id: true, assetId: true, deviceName: true, brand: true, series: true, category: { select: { nameTh: true } } } }),
      prisma.asset.count({ where }),
    ]);
    return { code: c.code, nameTh: c.nameTh, spareTotal, spare: spare.map((a) => ({ id: a.id, assetId: a.assetId, label: assetLabel(a) })) };
  }));
  return {
    departments, categories,
    grants: grants.map((g) => ({
      id: g.id, requestNo: g.requestNo, name: `${g.firstName} ${g.lastName}`.trim(), jobTitle: g.jobTitle,
      departmentId: g.departmentId, departmentName: g.departmentName, systems: g.systems.map((s) => s.labelSnapshot),
    })),
  };
}
