import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { ReportForm } from "./report-form";
import { getAppSettings } from "@/lib/app-settings-read";
import { TICKET_FORM_TEXT_DEFAULTS } from "@/lib/ticket-form-texts";
import { getTicketConfig } from "@/lib/ticket-config";
import { getRequestStreams } from "@/lib/stream-config";
import { getDepartments } from "@/lib/lookups";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { ServiceHero } from "@/components/public/service-hero";
import { AfterSubmit } from "@/components/public/after-submit";
import { ServicePanel } from "@/components/public/service-panel";
import { PUBLIC_SERVICES, type ServiceKey } from "@/lib/public-services";
import { resolveScannedDevice } from "@/lib/pm/scanned-device";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { loadLeaveNotices } from "@/lib/service-leave-server";
import { LeaveNoticeBanner } from "@/components/service/leave-notice";

export const dynamic = "force-dynamic";

const DEFAULTS = { form_title: TICKET_FORM_TEXT_DEFAULTS.form_title, form_subtitle: TICKET_FORM_TEXT_DEFAULTS.form_subtitle, form_footer: TICKET_FORM_TEXT_DEFAULTS.form_footer };

// ชื่อแท็บตาม stream ที่เปิด — เดิมเป็นค่าคงที่ "แจ้งปัญหา IT" ทุก stream (HIS/CRM/facility ก็ขึ้นว่า IT)
export async function generateMetadata({ searchParams }: { searchParams: Promise<{ stream?: string }> }): Promise<Metadata> {
  const { stream } = await searchParams;
  const key = SERVICE_KEY_BY_STREAM[stream ?? ""];
  const title = key && key !== "repair" ? PUBLIC_SERVICES[key].hubTitle : "แจ้งปัญหา IT";
  return {
    title: `${title} — Nexus`,
    description: "ระบบแจ้งปัญหาสำหรับพนักงาน (ไม่ต้องเข้าสู่ระบบ)",
  };
}

// stream.code → การ์ด/สี/ไอคอนที่ตรงกันบน /service (ดู public-services.ts) — stream ใหม่ในอนาคตที่ยัง
// ไม่มีการ์ดของตัวเองจะ fallback เป็น "repair" (สี IT ทั่วไป) แทนที่จะพังทั้งหน้า
const SERVICE_KEY_BY_STREAM: Record<string, ServiceKey> = { it_support: "repair", his: "his", crm: "crm", facility: "facility" };

/** แปลงนาที → ข้อความอ่านง่าย ("30 นาที" / "2 ชม.") — ใช้โชว์ SLA ตอบรับจริงของ stream นั้น
 *  ไม่ใช่ค่ากลางของ IT เสมอ (บั๊กเดิม: ตั้ง SLA เฉพาะของ HIS ไว้ที่ /settings/service-desk แล้ว
 *  แต่หน้าสาธารณะยังโชว์เลขของ IT อยู่ดี เพราะเคยส่ง cfg.slaResponseHours ตรงๆ ไม่ใช่ stream.sla) */
function fmtMinutes(min: number): string {
  return min < 60 ? `${min} นาที` : `${Math.round(min / 60)} ชม.`;
}

export default async function ReportIssuePage({ searchParams }: { searchParams: Promise<{ stream?: string; asset?: string }> }) {
  const sp = await searchParams;
  const [departments, sites, texts, cfg, employeeRows, scannedDevice] = await Promise.all([
    getDepartments(),
    // หน้าสาธารณะ — ส่งเฉพาะที่ dropdown ใช้ (เดิมทั้งแถว: ที่อยู่ ผู้ติดต่อ เบอร์โทร พิกัด ไปอยู่ใน props ให้คนนอกเห็น)
    prisma.site.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }),
    getAppSettings(["form_title", "form_subtitle", "form_footer"]),
    getTicketConfig(),
    // ส่งเฉพาะ ชื่อ+แผนก (ไม่เผยข้อมูลอื่น) ให้ Combobox ค้นหา/เลือกชื่อผู้แจ้งแล้วดึงแผนกอัตโนมัติ
    // เหมือน procurement-request/loan-request (ผู้ใช้ขอ 2569-09-02) — allowCreate ยังเปิดอยู่ (ต่างจาก
    // procurement-request ที่ปิด) เพราะหน้านี้เปิดให้ใครก็แจ้งได้ ไม่ใช่แค่พนักงานในทะเบียน
    prisma.employee.findMany({
      where: { deletedAt: null, isActive: true },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, department: { select: { name: true } } },
    }),
    // มาจากปุ่ม "แจ้งปัญหาของเครื่องนี้" ของหน้าสแกนสติ๊กเกอร์ (/pm/[token]) — รหัสไม่ถูกหรือไม่พบเครื่อง = ฟอร์มเปล่าตามปกติ
    resolveScannedDevice(sp.asset),
  ]);

  // เลือก stream ปลายทาง — จาก ?stream=<code> ถ้ามีและเปิดใช้งานอยู่จริง ไม่งั้น fallback เป็น IT
  // support เสมอ (ค่าเริ่มต้นของทั้งระบบ ก่อนเฟส 2 จะมีแค่ it_support ที่ active=true อยู่แล้ว)
  const streams = await getRequestStreams(cfg);
  const activeStreams = streams.filter((s) => s.active);
  const stream =
    activeStreams.find((s) => s.code === sp.stream) ??
    activeStreams.find((s) => s.code === "it_support") ??
    activeStreams[0];
  if (!stream) {
    // ไม่ควรเกิดจริง (it_support เป็น isSystem ลบไม่ได้) — กันพังเงียบถ้าฐานข้อมูลถูกแก้มือผิดปกติ
    throw new Error("ไม่พบประเภทคำร้องที่เปิดใช้งานอยู่");
  }

  // ฟิลด์ของฟอร์ม: streamCode=null (ใช้ร่วมทุก stream) หรือของ stream นี้โดยตรง
  const fields = await prisma.ticketField.findMany({
    where: { active: true, OR: [{ streamCode: null }, { streamCode: stream.code }] },
    orderBy: { sortOrder: "asc" },
  });

  const t = { ...DEFAULTS, ...Object.fromEntries(Object.entries(texts).filter(([, v]) => v)) };
  const employees = employeeRows.map((e) => ({ id: e.id, fullName: e.fullName, department: e.department?.name ?? null }));

  // it_support ใช้ข้อความที่แอดมินตั้งเองได้ที่ /settings/service-desk เหมือนเดิม (t.form_*) —
  // HIS/CRM คำนวณข้อความของตัวเอง ไม่ยืมคำ "ฝ่าย IT" มาใช้ (เดิมทุก stream ได้หน้าตาเดียวกับ IT ทุก
  // พิกเซล รวมท้ายหน้าที่เขียนว่า "ข้อมูลจะถูกส่งตรงถึงฝ่าย IT" ซึ่งเป็นเท็จสำหรับ HIS/CRM)
  const serviceKey: ServiceKey = SERVICE_KEY_BY_STREAM[stream.code] ?? "repair";
  const isItSupport = stream.code === "it_support";
  const heroTitle = isItSupport ? t.form_title : stream.name;
  const heroSubtitle = isItSupport ? t.form_subtitle : "แจ้งปัญหาการใช้งานระบบ ให้ผู้ดูแลระบบเข้าดำเนินการแก้ไข";
  const footerNote = isItSupport ? t.form_footer : "ระบบนี้ไม่ต้องเข้าสู่ระบบ ข้อมูลจะถูกส่งตรงถึงผู้ดูแลระบบที่รับผิดชอบระบบนี้";
  const responderLabel = isItSupport ? "ฝ่าย IT" : "ผู้ดูแลระบบ";
  // ใช้ตรงที่ต่อกับคำไทยทันที — "ฝ่าย IT" ลงท้ายด้วยอักษรละตินต้องเว้นวรรค (เคยขึ้น "ฝ่าย ITได้รับเรื่อง")
  const responderLead = isItSupport ? "ฝ่าย IT " : "ผู้ดูแลระบบ";
  // ⚠️ ห้ามเขียนว่า "เลือกระดับนี้แล้วจะได้รับการตอบรับภายใน X" อีก — ตั้งแต่ 2569-09-21 ระดับความสำคัญ
  // ไม่ได้มาจากช่องนี้ช่องเดียวแล้ว แต่มาจากผลกระทบ (ผู้แจ้ง) × โอกาสลาม (IT) จึงสัญญาเวลาตรงนี้ไม่ได้
  // (docs/adr/0018) · บอกแค่กรอบเวลาตอบรับที่เร็วที่สุดซึ่งเป็นความจริงเสมอไม่ว่าผลจะออกมาระดับไหน
  const slaNote = `บอกตามจริงว่างานของคุณติดขัดแค่ไหน — ทีมจะประเมินความเร่งด่วนเชิงเทคนิคเพิ่มอีกชั้นหลังรับเรื่อง · ${responderLabel} ตอบรับเร็วที่สุดภายใน ${fmtMinutes(stream.sla.respondMinutes.high)}`;
  const SERVICE = PUBLIC_SERVICES[serviceKey];
  // ผู้ให้บริการของช่องนี้ลาวันนี้ (ติ๊กประกาศไว้) — บอกผู้แจ้งล่วงหน้าว่าจะเริ่มดำเนินการเมื่อไร ส่งได้ตามปกติ
  const leaveNotices = await loadLeaveNotices((await loadBusinessHours()).config, [stream.code]);

  const fieldDTO = fields.map((f) => ({
    key: f.key, label: f.label, type: f.type, placeholder: f.placeholder,
    options: f.options, source: f.source, mapsTo: f.mapsTo, required: f.required,
  }));

  return (
    <PublicShell width="form" accentVar={SERVICE.skin.varRef}>
      <ServiceHero service={serviceKey} variant="form" title={heroTitle} subtitle={heroSubtitle} />

      <LeaveNoticeBanner notices={leaveNotices} label={(n) => (n.streamCode === "it_support" ? "เจ้าหน้าที่ IT" : `ผู้ดูแล${n.streamName}`)} />

      <ServicePanel service={serviceKey} bare aside={<AfterSubmit steps={[
        <>ได้ <b>รหัสติดตาม 8 ตัว</b> ทันที ใช้ดูสถานะได้โดยไม่ต้องเข้าสู่ระบบ</>,
        <>{responderLead}ตอบรับเร็วที่สุด <b>ภายใน {fmtMinutes(stream.sla.respondMinutes.high)}</b> ในเวลาทำการ</>,
        <>เปิดดูความคืบหน้าและข้อความจาก{responderLead}ได้ที่หน้าติดตาม</>,
      ]} />}>
        <ReportForm
          departments={departments} sites={sites} fields={fieldDTO} maxFiles={cfg.maxFiles}
          priorityLabels={cfg.priorityLabels} slaNote={slaNote} responderLabel={responderLead} employees={employees}
          streamCode={stream.code}
          // ผูกเครื่องได้เฉพาะคำร้อง IT (HIS/CRM เป็นงานระบบ ไม่เกี่ยวกับตัวเครื่อง)
          scannedDevice={isItSupport && scannedDevice ? { token: scannedDevice.token, label: scannedDevice.label } : null}
          streamOptions={activeStreams.length > 1 ? activeStreams.map((s) => ({ code: s.code, name: s.name })) : undefined}
        />
      </ServicePanel>

      <PublicFooter note={footerNote}>
        <a href="/service" className={`mt-1 inline-flex min-h-[44px] items-center underline-offset-2 hover:underline sm:min-h-0 ${SERVICE.skin.text}`}>ติดตามสถานะด้วยรหัสติดตาม →</a>
      </PublicFooter>
    </PublicShell>
  );
}
