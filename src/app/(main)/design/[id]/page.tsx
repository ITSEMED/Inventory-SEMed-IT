import { notFound } from "next/navigation";
import { PageShell } from "@/components/layout/page-shell";
import { BackLink } from "@/components/ui/back-link";
import { getDesignRequest } from "@/lib/actions/design-requests";
import { requireCap, getOperator } from "@/lib/actions/_session";
import { getSignedUrls } from "@/lib/media";
import { prisma } from "@/lib/prisma";
import { DesignDetailClient } from "./design-detail-client";

export const dynamic = "force-dynamic";

export default async function DesignRequestDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireCap("design:update");
  const { id: idParam } = await params;
  const id = Number(idParam);
  if (!Number.isInteger(id)) notFound();

  const [req, operator, staffRows] = await Promise.all([
    getDesignRequest(id),
    getOperator(),
    prisma.appUser.findMany({ where: { isActive: true }, orderBy: { fullName: "asc" }, select: { email: true, fullName: true } }),
  ]);
  if (!req || req.deletedAt) notFound();
  const staff = staffRows.map((s) => ({ email: s.email, fullName: s.fullName ?? s.email }));

  const signed = await getSignedUrls(req.attachments ?? []);

  return (
    <PageShell title={req.title} subtitle={`${req.requestNo} · ${req.workType}`}>
      <BackLink href="/design" label="กลับรายการงานกราฟิก" className="w-fit" />
      <DesignDetailClient
        request={{
          id: req.id,
          requestNo: req.requestNo,
          trackToken: req.trackToken,
          requesterName: req.requesterName,
          requesterPhone: req.requesterPhone,
          department: req.department?.name ?? null,
          workType: req.workType,
          title: req.title,
          description: req.description,
          sizeSpec: req.sizeSpec,
          quantity: req.quantity,
          channel: req.channel,
          requestedDueDate: req.requestedDueDate,
          committedDueDate: req.committedDueDate,
          status: req.status,
          assignedToEmail: req.assignedToEmail,
          acceptedAt: req.acceptedAt,
          deliveredAt: req.deliveredAt,
          closedAt: req.closedAt,
          attachments: (req.attachments ?? []).map((p) => ({ path: p, url: signed[p] ?? null })),
          deliverables: req.deliverables ?? [],
          createdAt: req.createdAt,
          pauses: req.pauses.map((p) => ({ id: p.id, startedAt: p.startedAt, endedAt: p.endedAt, reason: p.reason, note: p.note, byEmail: p.byEmail })),
        }}
        currentEmail={operator.email}
        staff={staff}
      />
    </PageShell>
  );
}
