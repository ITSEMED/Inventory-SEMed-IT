import Link from "next/link";
import { PageShell } from "@/components/layout/page-shell";
import { SectionCard } from "@/components/ui/section-card";
import { prisma } from "@/lib/prisma";
import { requireAuth, hasCap } from "@/lib/actions/_session";
import { IncidentsView } from "./incidents-view";

export const dynamic = "force-dynamic";

export default async function IncidentsPage() {
  await requireAuth();

  const [rows, vendors, canWrite] = await Promise.all([
    prisma.systemIncident.findMany({
      where: { deletedAt: null },
      include: {
        vendor: { select: { name: true } },
        repairRequest: { select: { id: true, requestNo: true } },
      },
      orderBy: { detectedAt: "desc" },
      // เพดานกันหน้าโตไม่มีที่สิ้นสุด — เหตุขัดข้องระดับองค์กรเกิดปีละไม่กี่สิบครั้ง 500 จึงครอบหลายปี
      take: 500,
    }),
    prisma.vendor.findMany({ where: { status: "active" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    hasCap("kpi:write"),
  ]);

  return (
    <PageShell
      title="เหตุขัดข้องของระบบ"
      subtitle="ทะเบียน downtime ของระบบส่วนกลาง · ต้นทางของ KPI การรับมือเหตุขัดข้อง"
    >
      <SectionCard title="บันทึกอะไรบ้าง">
        <p className="text-sm text-muted-foreground">
          บันทึกเมื่อ<strong className="text-foreground">ระบบส่วนกลางใช้งานไม่ได้</strong> — เน็ตล่ม
          เซิร์ฟเวอร์ล่ม ระบบ HIS เข้าไม่ได้ อินเทอร์เน็ตขาด ·{" "}
          <strong className="text-foreground">ไม่ต้องบันทึกเครื่องผู้ใช้รายคนเสีย</strong>{" "}
          เพราะนับอยู่ใน KPI การแก้ปัญหาตาม SLA อยู่แล้ว (ห้ามนับซ้ำสองข้อ)
          <br />
          <span className="text-xs">
            เก็บ 3 เวลาแยกกันเพื่อแยก &ldquo;ช่วงที่ IT คุมได้&rdquo; ออกจาก &ldquo;ช่วงที่รอผู้ให้บริการ&rdquo; —
            KPI นับเฉพาะช่วงแรก ส่วนช่วงหลังเก็บไว้เป็นหลักฐานเวลาต้องอธิบายว่าทำไมระบบล่มนาน
            <br />
            ตอนเน็ตดับจะเปิดหน้านี้ไม่ได้ (ระบบอยู่บนอินเทอร์เน็ต) — <strong>กรอกย้อนหลังได้เสมอ</strong>{" "}
            ทุกช่องเวลาแก้เองได้
          </span>
        </p>
        <p className="mt-2 text-xs text-muted-foreground">
          ดูผลรวมที่{" "}
          <Link href="/kpi" className="text-primary underline-offset-4 hover:underline">
            หน้าตัวชี้วัด KPI
          </Link>
        </p>
      </SectionCard>

      <IncidentsView
        canWrite={canWrite}
        vendors={vendors}
        rows={rows.map((r) => ({
          id: r.id,
          category: r.category,
          title: r.title,
          detectedAt: r.detectedAt.toISOString(),
          actionStartedAt: r.actionStartedAt?.toISOString() ?? null,
          restoredAt: r.restoredAt?.toISOString() ?? null,
          vendorId: r.vendorId,
          vendorName: r.vendor?.name ?? null,
          requestNo: r.repairRequest?.requestNo ?? null,
          requestId: r.repairRequest?.id ?? null,
          cause: r.cause,
          note: r.note,
        }))}
      />
    </PageShell>
  );
}
