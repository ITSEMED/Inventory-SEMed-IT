import { prisma } from "@/lib/prisma";
import { normalizeTrackToken, TRACK_TOKEN_LENGTH } from "@/lib/track-token";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { TrackNav, TrackNotFound, TrackHeader, TrackMeter, TrackTimeline, TrackFolds, TrackFold, TrackSolo, TrackNote } from "@/components/public/track-frame";
import { toTrackSteps } from "@/components/public/track-steps";
import { formatDate } from "@/lib/utils";
import { IDEA_SYSTEM_TAG_LABEL } from "@/lib/idea/status";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "ติดตามไอเดียปรับปรุงพัฒนาระบบ — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "สถานะไอเดียปรับปรุงพัฒนาระบบ (ไม่ต้องเข้าสู่ระบบ)",
};

/**
 * เส้นทาง "บวก" ที่แสดงเป็นสเต็ปเรียงลำดับ — new → reviewing → promoted เท่านั้น
 * "parked"/"rejected" ไม่ใช่ก้าวถัดไปของเส้นทางนี้ (ปักไว้ที่ T-B: parked ไม่ใช่ความล้มเหลว ไม่ใช่
 * ขั้นระหว่างทาง) จึงแสดงแยกเป็นข้อความอธิบายต่างหาก ไม่ยัดใส่ StepTracker เดียวกัน — ตามแพทเทิร์น
 * เดียวกับที่ track-design แยก "cancelled" ออกจากเส้นความคืบหน้าปกติ
 *
 * ⚠️ ห้ามเขียนข้อความที่สื่อว่ามีกำหนดตอบ/มีกรอบเวลา (T-K) — คลังไอเดียไม่มี SLA โดยนิยาม
 */
const STEP_ORDER = ["new", "reviewing", "promoted"] as const;

export default async function TrackIdeaStatusPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const normalized = normalizeTrackToken(token);

  // หน้าสาธารณะ — select เฉพาะที่จอนี้ใช้จริง ห้าม include ทั้ง entity (กัน ipAddress รั่ว)
  // rejectionReason เห็นได้ที่นี่เท่านั้น (T-B: "เห็นได้ที่หน้าติดตามของผู้เสนอเท่านั้น")
  const idea = normalized.length === TRACK_TOKEN_LENGTH
    ? await prisma.improvementIdea.findUnique({
        where: { trackToken: normalized },
        select: {
          ideaNo: true, status: true, title: true, description: true, systemTag: true,
          createdAt: true, reporterName: true, rejectionReason: true,
          frequency: true, workaround: true,
          department: { select: { name: true } },
          _count: { select: { supporters: true } },
        },
      })
    : null;

  const onPositivePath = idea ? idea.status === "new" || idea.status === "reviewing" || idea.status === "promoted" : false;
  const currentIndex = onPositivePath ? STEP_ORDER.indexOf(idea!.status as (typeof STEP_ORDER)[number]) : -1;
  const stepItems = STEP_ORDER.map((s, i) => ({
    key: s,
    label: s === "new" ? "เสนอไอเดีย" : s === "reviewing" ? "กำลังพิจารณา" : "ยกเป็นโครงการแล้ว",
    state: currentIndex < 0 ? "todo" : i < currentIndex ? "done" : i === currentIndex ? "active" : "todo",
  }));

  const steps = toTrackSteps(stepItems.map((s) => ({ ...s, date: s.key === "new" && idea ? formatDate(idea.createdAt) : null })));
  // ยกเป็นโครงการแล้ว = ถึงขั้นสุดท้าย ไม่มีขั้นที่กำลังรอ
  if (idea?.status === "promoted") steps.forEach((s) => { s.state = "done"; });

  // ⚠️ ห้ามเขียนประโยคที่สื่อว่ามีกำหนดตอบหรือกรอบเวลา (T-K) — คลังไอเดียไม่มี SLA โดยนิยาม
  const heading = !idea ? ""
    : idea.status === "promoted" ? "ไอเดียนี้ถูกยกเป็นโครงการแล้ว"
    : idea.status === "reviewing" ? "ฝ่าย IT กำลังพิจารณาไอเดียนี้"
    : idea.status === "parked" ? "ไอเดียนี้ถูกเก็บไว้พิจารณาต่อ"
    : idea.status === "rejected" ? "ไอเดียนี้ยังไม่ได้รับการดำเนินการในตอนนี้"
    : "รับไอเดียไว้แล้ว";

  return (
    <PublicShell width={idea ? "2xl" : "md"} service="idea">
      <TrackNav />
      {idea ? (
        <TrackSolo>
          <TrackHeader
            service="idea"
            kind="ไอเดียปรับปรุงพัฒนาระบบ"
            heading={heading}
            sub={`เจอปัญหาเดียวกัน ${idea._count.supporters} คน`}
            requestNo={idea.ideaNo}
            trackToken={normalized}
            finished={idea.status === "promoted"}
          />
          {onPositivePath && <TrackMeter steps={steps} finished={idea.status === "promoted"} />}

          {idea.status === "parked" && (
            <TrackNote>ยังไม่ถูกปฏิเสธ รอโอกาส/งบประมาณที่เหมาะสม ไม่มีกำหนดเวลาที่แน่นอน</TrackNote>
          )}
          {idea.status === "rejected" && idea.rejectionReason && (
            <TrackNote tone="crit"><b>เหตุผล</b> {idea.rejectionReason}</TrackNote>
          )}
          {idea.status === "promoted" && (
            <TrackNote tone="ok">ขอบคุณที่ช่วยพัฒนาองค์กรของเรา</TrackNote>
          )}

          <section className="nxtk-sec">
            <h2>ไอเดียที่เสนอ</h2>
            <p className="nxtk-desc">{idea.title}</p>
            <p className="nxtk-help nxtk-pre">{idea.description}</p>
          </section>

          <TrackFolds>
            {onPositivePath && (
              <TrackFold id="track-steps" title="ขั้นของไอเดียทั้งหมด" openOnWide>
                <TrackTimeline steps={steps} finished={idea.status === "promoted"} />
              </TrackFold>
            )}
            <TrackFold id="track-detail" title="รายละเอียดที่เสนอ">
              <dl className="nxtk-kv">
                <div><dt>ผู้เสนอ</dt><dd>{idea.reporterName}</dd></div>
                <div><dt>แผนก</dt><dd>{idea.department?.name ?? "ไม่ระบุแผนก"}</dd></div>
                <div><dt>ระบบ</dt><dd>{IDEA_SYSTEM_TAG_LABEL[idea.systemTag]}</dd></div>
                <div><dt>เสนอเมื่อ</dt><dd>{formatDate(idea.createdAt)}</dd></div>
                {idea.frequency && <div><dt>เจอบ่อยแค่ไหน</dt><dd>{idea.frequency}</dd></div>}
                {idea.workaround && <div><dt>ตอนนี้ทำอย่างไรแทน</dt><dd>{idea.workaround}</dd></div>}
              </dl>
            </TrackFold>
          </TrackFolds>
        </TrackSolo>
      ) : (
        <TrackNotFound token={token} newHref="/improvement-ideas" newLabel="เสนอไอเดียใหม่" />
      )}
      <PublicFooter />
    </PublicShell>
  );
}
