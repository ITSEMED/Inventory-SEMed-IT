import { notFound } from "next/navigation";
import { PageShell } from "@/components/layout/page-shell";
import { BackLink } from "@/components/ui/back-link";
import { getIdea } from "@/lib/actions/improvement-ideas";
import { requireCap } from "@/lib/actions/_session";
import { IdeaDetailClient } from "./idea-detail-client";

export const dynamic = "force-dynamic";

export default async function IdeaDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireCap("idea:update");
  const { id: idParam } = await params;
  const id = Number(idParam);
  if (!Number.isInteger(id)) notFound();

  const idea = await getIdea(id);
  if (!idea || idea.deletedAt) notFound();

  return (
    <PageShell title={idea.title} subtitle={`${idea.ideaNo} · เสนอโดย ${idea.reporterName}`}>
      <BackLink href="/ideas" label="กลับรายการไอเดีย" className="w-fit" />
      <IdeaDetailClient
        idea={{
          id: idea.id,
          ideaNo: idea.ideaNo,
          trackToken: idea.trackToken,
          reporterName: idea.reporterName,
          department: idea.department?.name ?? null,
          systemTag: idea.systemTag,
          title: idea.title,
          description: idea.description,
          frequency: idea.frequency,
          workaround: idea.workaround,
          status: idea.status,
          rejectionReason: idea.rejectionReason,
          published: idea.published,
          rejectedAt: idea.rejectedAt,
          promotedAt: idea.promotedAt,
          createdAt: idea.createdAt,
          projectId: idea.project?.id ?? null,
          projectName: idea.project?.name ?? null,
          supporters: idea.supporters.map((s) => ({ id: s.id, employeeName: s.employee.fullName, department: s.employee.department?.name ?? null, createdAt: s.createdAt })),
        }}
      />
    </PageShell>
  );
}
