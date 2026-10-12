export const dynamic = "force-dynamic";

import { LogOut } from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { SignOutForm } from "@/components/layout/signout-form";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { ChangePasswordCard } from "@/components/profile/change-password-card";
import { SignatureCard } from "@/components/profile/signature-card";
import { NotificationPreferencesCard } from "@/components/profile/notification-preferences-card";
import { prisma } from "@/lib/prisma";
import { getOperator } from "@/lib/actions/_session";
import { getSignedUrl } from "@/lib/media";
import { initials, roleLabel } from "@/lib/user-display";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "@/components/profile/nx-profile.css";

/** โปรไฟล์ของฉัน (ธีม nx) — แบบที่อนุมัติ: docs/mockups/profile-nx-minimal.html (แบบ A "บัตรประจำตัว") */
export default async function ProfilePage() {
  const { email, name, roleNames, roleDescription, isActive, jobTitle, photoPath } = await getOperator();
  const display = name?.trim() || email?.split("@")[0] || "ผู้ใช้งาน";

  // photoUrl กับ meta ไม่ขึ้นต่อกันเลย (คนละแหล่งข้อมูล) — ยิงคู่ขนาน
  // signatureUrl ขึ้นกับ meta.signaturePath จริง ต้องรอ meta ก่อนเท่านั้น
  const [photoUrl, meta] = await Promise.all([
    getSignedUrl(photoPath),
    // ข้อมูลเพิ่ม (สถานะ/วันที่เข้าร่วม/ลายเซ็น) — getOperator ไม่มีค่าพวกนี้ (query แยกทุกหน้าไม่คุ้ม)
    email
      ? prisma.appUser.findUnique({ where: { email }, select: { isActive: true, createdAt: true, signaturePath: true, showSignatureImage: true } })
      : Promise.resolve(null),
  ]);
  const signatureUrl = await getSignedUrl(meta?.signaturePath ?? null);
  const disabled = meta?.isActive === false;

  return (
    <PageShell title="โปรไฟล์" subtitle="ข้อมูลบัญชีผู้ใช้งานของคุณ">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <div className="nxr nxrp nxme">
            <div className="nxr-wrap">
              <div className="nxrp-title"><div><h1>โปรไฟล์ของฉัน</h1></div></div>
              <div className="nxme-cols">
                <section className="nx-card nx-still nxme-id" aria-label="บัตรประจำตัว">
                  <div className="nxme-ph">
                    {photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={photoUrl} alt={display} />
                    ) : (
                      <span aria-hidden="true">{initials(name, email)}</span>
                    )}
                  </div>
                  <div className="nxme-who">
                    <h2>{display}</h2>
                    {jobTitle?.trim() && <p>{jobTitle}</p>}
                    {email && <p className="mail">{email}</p>}
                  </div>
                  <dl className="nxme-dl">
                    <div>
                      <dt>สิทธิ์</dt>
                      <dd>
                        {isActive ? roleLabel(roleNames) : "-"}
                        {isActive && roleDescription && <small>{roleDescription}</small>}
                      </dd>
                    </div>
                    <div>
                      <dt>สถานะ</dt>
                      <dd><span className={cn("nxme-st", disabled && "off")}><i aria-hidden="true" />{disabled ? "ปิดใช้งาน" : "ใช้งาน"}</span></dd>
                    </div>
                    <div>
                      <dt>เข้าร่วมเมื่อ</dt>
                      <dd>{meta?.createdAt ? formatDate(meta.createdAt) : "-"}</dd>
                    </div>
                  </dl>
                  <div className="nxme-idf">
                    <p className="nxme-note">ชื่อ ตำแหน่ง รูป และสิทธิ์ ผู้ดูแลระบบเป็นคนตั้งที่หน้าตั้งค่า</p>
                    <SignOutForm>
                      <button type="submit" className="nxr-btn crit"><LogOut aria-hidden="true" />ออกจากระบบ</button>
                    </SignOutForm>
                  </div>
                </section>

                <div className="nxme-main">
                  <NotificationPreferencesCard />
                  <SignatureCard
                    signatureUrl={signatureUrl}
                    showSignatureImage={meta?.showSignatureImage ?? false}
                    name={display}
                    jobTitle={jobTitle?.trim() || null}
                    sampleTime={formatDateTime(new Date())}
                  />
                  <ChangePasswordCard />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </PageShell>
  );
}
