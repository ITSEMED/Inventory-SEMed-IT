import type { AssetStatus } from "@prisma/client";
import type { CSSProperties } from "react";
import { Wrench } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { formatDate, daysUntil, employeeDisplayName, currentFiscalYearBE } from "@/lib/utils";
import { ASSET_STATUS_LABEL } from "@/lib/asset-status";
import { PM_PUBLIC_TOKEN_RE, ageText, cleanValue, publicDeviceTitle, toServiceEntries } from "@/lib/pm/pm-public-view.pure";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { Fact, FactList } from "./_components/asset-facts";
import { InspectionCard } from "./_components/inspection-card";
import { ServiceHistory } from "./_components/service-history";
import "@/styles/nx-theme.css";
import "./pm-public-nx.css";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "ข้อมูลเครื่องและประวัติการตรวจเช็ค — SEMed IT",
  description: "ข้อมูลของอุปกรณ์เครื่องนี้ ประวัติการตรวจเช็คประจำปี และงานซ่อม",
};

const OS_LICENSE_LABEL: Record<string, string> = {
  OEM: "Windows OEM", FPP: "Windows FPP", HOME: "Windows Home", HOME_OEM: "Windows Home (OEM)",
  PRO: "Windows Pro", VOLUME: "Volume License", LINUX: "Linux", NONE: "ไม่มีลิขสิทธิ์",
};

// สีของจุดสถานะ — มีข้อความกำกับเสมอ (ASSET_STATUS_LABEL)
const STATUS_TONE: Record<AssetStatus, string> = {
  active: "var(--nx-ok)", spare: "var(--nx-warn)", repair: "var(--nx-warn)", retired: "var(--nx-crit)", lost: "var(--nx-crit)", transferred: "var(--nx-info)",
};

function warranty(end: Date | null): { value: string; note: string } | null {
  if (!end) return null;
  const left = daysUntil(end);
  if (left == null) return null;
  return left < 0
    ? { value: "หมดแล้ว", note: `สิ้นสุด ${formatDate(end)}` }
    : { value: `เหลือ ${left} วัน`, note: `ถึง ${formatDate(end)}` };
}

/**
 * หน้าที่ขึ้นเมื่อสแกนสติ๊กเกอร์ QR บนตัวเครื่อง — ธีม nx (ตัวย่อ nxq-, แบบ docs/mockups/pm-public-nx-minimal.html)
 * เรียงตามคำถามของคนที่ยืนอยู่หน้าเครื่อง: เครื่องไหน อยู่ที่ไหน ของใคร → ปีงบนี้ตรวจแล้วหรือยัง → เคยซ่อมอะไร → ข้อมูลเครื่อง
 * ปุ่มสีทึบมีปุ่มเดียวคือ "แจ้งปัญหาของเครื่องนี้" (จอแคบเกาะขอบล่าง) ส่งรหัสสติ๊กเกอร์ไปให้ฟอร์มแจ้งซ่อมผูกเครื่องให้
 */
export default async function PmPublicPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  // สาธารณะ ไม่ล็อกอิน — เข้าถึงได้เฉพาะคนที่สแกนสติ๊กเกอร์บนตัวเครื่อง (token สุ่ม 8 ตัว ไม่มีหน้า index)
  // จึงเปิดข้อมูลระดับ "คนที่ยืนอยู่หน้าเครื่องควรรู้" ได้ แต่ยังห้ามหลุดสิ่งที่รั่วแล้วเสียหายจริง:
  // ห้าม select product key/รหัสผ่านทุกตัว, ราคา/ค่าซ่อม/vendor, IP-port, อีเมลผู้ทำรายการ, notes ภายในของใบซ่อม
  // ใช้ select ระบุทีละฟิลด์เสมอ (ห้าม include) — ฟิลด์ใหม่ในอนาคตจะได้ไม่หลุดออกมาเอง
  const asset = PM_PUBLIC_TOKEN_RE.test(token)
    ? await prisma.asset.findUnique({
        where: { pmPublicToken: token },
        select: {
          assetId: true, deviceName: true, status: true, itemType: true,
          brand: true, series: true, serialNo: true, screenSize: true,
          location: true, dateAdded: true, warrantyEnd: true, imageUrl: true,
          category: { select: { nameTh: true } },
          department: { select: { name: true } },
          site: { select: { name: true } },
          floorRoom: { select: { label: true, floorPlan: { select: { name: true } } } },
          assignedEmployee: { select: { fullName: true, nickname: true } },
          computerSpecs: {
            select: {
              deviceType: true, cpu: true, ram: true, vga: true,
              monitorInfo: true, osLicenseType: true, osGenuine: true, edrInstalled: true,
            },
          },
          inspections: {
            orderBy: { fiscalYear: "desc" },
            select: {
              fiscalYear: true, inspectionDate: true, result: true, notes: true,
              inspector: { select: { fullName: true } },
            },
          },
          pmSchedules: {
            where: { status: { not: "done" } },
            orderBy: { dueDate: "asc" },
            take: 1,
            select: { dueDate: true, status: true },
          },
          // ใบที่ยกเลิกไม่ขึ้นหน้านี้ — กรองตั้งแต่ query ให้ take: 10 ได้ครบ 10 ใบที่ใช้จริง (toServiceEntries กรองซ้ำอีกชั้น)
          repairTickets: {
            where: { deletedAt: null, status: { not: "cancelled" } },
            orderBy: { createdAt: "desc" },
            take: 10,
            select: { ticketNo: true, type: true, status: true, symptom: true, sentDate: true, returnedDate: true, createdAt: true },
          },
          maintenanceVisits: {
            where: { deletedAt: null, status: { not: "cancelled" } },
            orderBy: { visitDate: "desc" },
            take: 10,
            select: { visitNo: true, kind: true, status: true, visitDate: true, completedDate: true, workSummary: true },
          },
        },
      })
    : null;

  const brand = (
    <div className="nxq-brand nx-still">
      <b>SEMed IT</b>
      <span>ข้อมูลจากสติ๊กเกอร์บนตัวเครื่อง</span>
    </div>
  );

  if (!asset) {
    return (
      <div className={nxFontVars}>
        <div className="nasx nxq-root">
          <div className="nxq">
            <div className="nxq-wrap nx-enter">
              {brand}
              <div className="nxq-nf">
                <h1>ไม่พบเครื่องของสติ๊กเกอร์นี้</h1>
                <p>สาเหตุที่เป็นไปได้</p>
                <ul>
                  <li>สติ๊กเกอร์ชำรุด กล้องอ่านรหัสได้ไม่ครบ</li>
                  <li>เครื่องถูกนำออกจากทะเบียนแล้ว</li>
                </ul>
                <p>ถ้าเครื่องมีปัญหา แจ้งฝ่าย IT ได้จากปุ่มแจ้งปัญหา โดยบอกรหัสที่พิมพ์อยู่บนสติ๊กเกอร์</p>
                <div className="nxq-act">
                  <a className="nxq-cta" href="/report-issue"><Wrench aria-hidden="true" />แจ้งปัญหา</a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const spec = asset.computerSpecs;
  const roomText = [asset.floorRoom?.floorPlan.name, asset.floorRoom?.label].filter(Boolean).join(" · ") || null;
  const place = [cleanValue(asset.location), roomText].filter(Boolean).join(" · ") || null;
  const user = asset.assignedEmployee ? employeeDisplayName(asset.assignedEmployee.fullName, asset.assignedEmployee.nickname) : null;
  const wr = warranty(asset.warrantyEnd);
  const age = ageText(asset.dateAdded, new Date());
  const entries = toServiceEntries(asset.repairTickets, asset.maintenanceVisits);
  const reportHref = `/report-issue?asset=${token}`;
  const cta = <a className="nxq-cta" href={reportHref}><Wrench aria-hidden="true" />แจ้งปัญหาของเครื่องนี้</a>;

  return (
    <div className={nxFontVars}>
      <NxFx />
      <div className="nasx nxq-root">
        <div className="nxq">
          <div className="nxq-wrap nx-enter">
            {brand}

            <header className="nxq-id">
              <div className="nxq-head">
                {asset.imageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="nxq-img" src={asset.imageUrl} alt="" width={64} height={64} />
                )}
                <p className="nxq-eyebrow">{asset.category.nameTh}</p>
                <h1>{publicDeviceTitle(asset)}</h1>
                <div className="nxq-tags">
                  <span className="nxq-plate">
                    <span>รหัสเครื่อง</span>
                    <b translate="no">{asset.assetId}</b>
                  </span>
                  <span className="nx-pill" style={{ "--nx-tone": STATUS_TONE[asset.status] } as CSSProperties}>
                    {ASSET_STATUS_LABEL[asset.status]}
                  </span>
                </div>
              </div>
              <dl className="nxq-where">
                <div><dt>ที่ตั้ง</dt><dd className={place ? undefined : "none"}>{place ?? "ไม่ได้ระบุ"}</dd></div>
                <div><dt>แผนก</dt><dd className={asset.department ? undefined : "none"}>{asset.department?.name ?? "ไม่ได้ระบุ"}</dd></div>
                <div><dt>ผู้ใช้งาน</dt><dd className={user ? undefined : "none"}>{user ?? "ไม่มีผู้ใช้ประจำ"}</dd></div>
              </dl>
              <div className="nxq-act">
                {cta}
                <p>เครื่องเสีย ใช้งานไม่ได้ หรือข้อมูลบนหน้านี้ไม่ตรงกับเครื่องจริง</p>
              </div>
            </header>

            <div className="nxq-cols">
              <div className="nxq-col">
                <InspectionCard inspections={asset.inspections} currentFy={currentFiscalYearBE()} nextPm={asset.pmSchedules[0]} />
                <ServiceHistory entries={entries} />
              </div>
              <div className="nxq-col">
                <section className="nx-card nxq-card">
                  <h2>ข้อมูลเครื่อง</h2>
                  <FactList>
                    <Fact label="ยี่ห้อ" value={asset.brand} />
                    <Fact label="รุ่น" value={asset.series} />
                    <Fact label="Serial No." value={asset.serialNo} mono />
                    <Fact label="ประเภท" value={asset.itemType} />
                    <Fact label="ขนาดจอ" value={asset.screenSize} />
                    <Fact label="สาขา" value={asset.site?.name} />
                    <Fact label="วันที่รับเข้า" value={asset.dateAdded ? formatDate(asset.dateAdded) : null} note={age ? `ใช้งานมา ${age}` : null} />
                    <Fact label="ประกัน" value={wr?.value} note={wr?.note} />
                  </FactList>
                  {spec && (
                    <>
                      <h3 className="nxq-h3">สเปคเครื่อง</h3>
                      <FactList>
                        <Fact label="ชนิดเครื่อง" value={spec.deviceType} />
                        <Fact label="CPU" value={spec.cpu} />
                        <Fact label="RAM" value={spec.ram} />
                        <Fact label="การ์ดจอ" value={spec.vga} />
                        <Fact label="จอที่ใช้" value={spec.monitorInfo} />
                        <Fact
                          label="ระบบปฏิบัติการ"
                          value={spec.osLicenseType ? OS_LICENSE_LABEL[spec.osLicenseType] : null}
                          note={spec.osLicenseType && spec.osGenuine ? "ลิขสิทธิ์แท้" : null}
                        />
                        <Fact label="โปรแกรมป้องกันไวรัส (EDR)" value={spec.edrInstalled ? "ติดตั้งแล้ว" : "ยังไม่ติดตั้ง"} />
                      </FactList>
                    </>
                  )}
                </section>
              </div>
            </div>

            <p className="nxq-foot">เปิดหน้านี้ได้จากสติ๊กเกอร์บนตัวเครื่องเท่านั้น</p>
          </div>
        </div>
        <div className="nxq-dock">{cta}</div>
      </div>
    </div>
  );
}
