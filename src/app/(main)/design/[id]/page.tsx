import { notFound } from "next/navigation";
import { PageShell } from "@/components/layout/page-shell";
import { getDesignRequest } from "@/lib/actions/design-requests";
import { requireCap, hasCap } from "@/lib/actions/_session";
import { getSignedUrls } from "@/lib/media";
import { prisma } from "@/lib/prisma";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { getNameMap } from "@/lib/user-names.server";
import { toDesignRow } from "@/lib/design/view";
import { DesignDetailView } from "@/components/design/design-detail-view";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { RealtimeRefresh } from "@/components/realtime/realtime-refresh";

export const dynamic = "force-dynamic";

export default async function DesignRequestDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const operator = await requireCap("design:view");
  const { id: idParam } = await params;
  const id = Number(idParam);
  if (!Number.isInteger(id)) notFound();

  const [req, staffRows, bh, canEdit, canDelete] = await Promise.all([
    getDesignRequest(id),
    prisma.appUser.findMany({ where: { isActive: true }, orderBy: { fullName: "asc" }, select: { email: true, fullName: true } }),
    loadBusinessHours(),
    hasCap("design:update"),
    hasCap("design:delete"),
  ]);
  if (!req || req.deletedAt) notFound();
  const staff = staffRows.map((s) => ({ email: s.email, fullName: s.fullName ?? s.email }));
  const [signed, names] = await Promise.all([
    getSignedUrls(req.attachments ?? []),
    getNameMap([req.assignedToEmail, ...req.pauses.map((p) => p.byEmail)]),
  ]);
  const now = new Date();
  const row = toDesignRow(req, { now, cfg: bh.config, nameOf: (e) => names[e] });

  return (
    <PageShell title={req.title} subtitle={`${req.requestNo} · ${req.workType}`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <RealtimeRefresh topics={["design-requests"]} />
          <DesignDetailView
            job={{
              ...row,
              trackToken: req.trackToken,
              rating: req.rating,
              ratingComment: req.ratingComment,
              ratedAt: req.ratedAt ? req.ratedAt.toISOString() : null,
              description: req.description,
              sizeSpec: req.sizeSpec,
              quantity: req.quantity,
              channel: req.channel,
              attachments: (req.attachments ?? []).map((p) => ({ path: p, url: signed[p] ?? null })),
              deliverables: req.deliverables ?? [],
              pauses: req.pauses.map((p) => ({
                id: p.id, startedAt: p.startedAt.toISOString(), endedAt: p.endedAt ? p.endedAt.toISOString() : null,
                reason: p.reason, note: p.note, byName: names[p.byEmail] ?? p.byEmail,
              })),
            }}
            staff={staff}
            currentEmail={operator.email}
            serverNow={now.toISOString()}
            canEdit={canEdit}
            canDelete={canDelete}
          />
        </div>
      </div>
    </PageShell>
  );
}
