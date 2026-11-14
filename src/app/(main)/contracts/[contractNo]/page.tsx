import { notFound } from "next/navigation";
import Link from "@/components/ui/link";
import { Mail, Phone, Printer } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { DataPage, Tag } from "@/components/settings/nx-data-parts";
import "@/components/contracts/nx-contracts.css";
import { getSignedUrls } from "@/lib/media";
import { formatDate, formatCurrency, daysUntil, todayISOInThailand } from "@/lib/utils";
import { entitledWithAddons, toAddonRow } from "@/lib/software/addons.pure";
import { ASSET_STATUS_LABEL } from "@/lib/asset-status";
import { getPolicy } from "@/lib/policy/policy-server";
import { CONTRACT_KIND_LABEL } from "@/lib/contract-kind";
import { AuditTrailList } from "@/components/audit/audit-trail-list";
import { licensePlanLabel } from "@/lib/export/contract-summary-spec";
import { billingLabel } from "@/components/contracts/contract-labels";
import { ContractTermBar } from "@/components/contracts/contract-term-bar";
import { ContractAttachmentsPanel } from "@/components/contracts/contract-attachments-panel";
import { ContractDialog, type ContractDetail } from "@/components/contracts/contract-dialog";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

/** แยกออกจาก component เพื่อเลี่ยง lint กัน Date.now()/impure call ตรง ๆ ใน render (react-hooks/purity)
 *  ตามแบบเดียวกับ vendors/[vendorId]/page.tsx */
function currentTimeMs(): number {
  return Date.now();
}

const SPLIT = { display: "grid", gap: 8, paddingTop: 16, borderTop: "1px solid var(--nx-line)" } as const;

export default async function ContractDetailPage({ params }: { params: Promise<{ contractNo: string }> }) {
  const CONTRACT_EXPIRY_WINDOW_DAYS = (await getPolicy()).alertWindows.contract;
  const denied = await viewGate("contract:view");
  if (denied) return denied;
  const { contractNo } = await params;

  const [contract, allAssets, vendorOptions, sites] = await Promise.all([
    prisma.contract.findUnique({
      where: { contractNo },
      include: {
        vendor: { select: { id: true, name: true } },
        site: { select: { name: true } },
        assets: { include: { asset: { select: { id: true, assetId: true, deviceName: true, brand: true, status: true, warrantyEnd: true } } } },
        attachments: { orderBy: { createdAt: "desc" } },
        // ลิขสิทธิ์ที่ผูกกับสัญญานี้ (ผูกจากหน้า /software) — เดิมหน้านี้ไม่แสดงเลย สัญญา M365/Endpoint
        // จึงดูเหมือนไม่ครอบคลุมอะไร (ดู CONTEXT.md "ขอบเขตของสัญญา")
        licenses: {
          where: { deletedAt: null },
          select: { id: true, softwareName: true, licenseType: true, seatSource: true, totalSeats: true, expiryDate: true, addons: true },
          orderBy: { id: "asc" },
        },
      },
    }),
    prisma.asset.findMany({ select: { id: true, assetId: true, deviceName: true, brand: true }, orderBy: { assetId: "asc" } }),
    prisma.vendor.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.site.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  if (!contract || contract.deletedAt) notFound();

  const auditLog = await prisma.auditLog.findMany({
    where: { entity: "contract", entityId: contract.id },
    orderBy: { createdAt: "desc" },
    take: 20,
  });

  const signed = await getSignedUrls(contract.attachments.map((a) => a.filePath));
  const nowMs = currentTimeMs();

  const daysLeft = daysUntil(contract.endDate, new Date(nowMs)) ?? 0;
  const expired = daysLeft < 0;
  const urgent = !expired && daysLeft <= CONTRACT_EXPIRY_WINDOW_DAYS;
  const vendorLabel = contract.vendor?.name ?? contract.vendorName;
  const value = contract.value != null ? Number(contract.value) : null;
  const startISO = contract.startDate.toISOString();
  const endISO = contract.endDate.toISOString();
  const hasContact = !!(contract.contactName || contract.contactPhone || contract.contactEmail);

  const contractForDialog: ContractDetail = {
    id: contract.id, contractNo: contract.contractNo, title: contract.title, kind: contract.kind,
    vendorId: contract.vendorId, vendorName: contract.vendorName, siteId: contract.siteId,
    slaTerms: contract.slaTerms, contactName: contract.contactName, contactPhone: contract.contactPhone,
    contactEmail: contract.contactEmail, contactNote: contract.contactNote,
    value, billingCycle: contract.billingCycle,
    startDate: startISO, endDate: endISO, autoRenew: contract.autoRenew,
    notes: contract.notes,
    assetIds: contract.assets.map((a) => a.asset.id),
    attachments: contract.attachments.map((a) => ({ id: a.id, fileName: a.fileName, contentType: a.contentType, url: signed[a.filePath] ?? null })),
  };

  return (
    <PageShell title={contract.title} subtitle={`${contract.contractNo} · ${vendorLabel ?? "ไม่ระบุผู้ขาย"}`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <DataPage
            className="nxcn"
            title={contract.title}
            sub={`${contract.contractNo} · ${CONTRACT_KIND_LABEL[contract.kind]} · ${vendorLabel ?? "ไม่ระบุผู้ขาย"}`}
            back={{ href: "/contracts", label: "ทะเบียนสัญญา" }}
            actions={
              <>
                <Link className="nxr-btn" href={`/contracts/${contract.contractNo}/print`} aria-label={`พิมพ์ใบสรุปสัญญา ${contract.contractNo}`}>
                  <Printer aria-hidden="true" />พิมพ์ใบสรุป
                </Link>
                <ContractDialog
                  assets={allAssets.map((a) => ({ id: a.id, assetId: a.assetId, label: a.deviceName ?? a.brand ?? "" }))}
                  vendors={vendorOptions} sites={sites} contract={contractForDialog}
                  triggerLabel="แก้ไข" triggerClassName="nxr-btn pri"
                />
              </>
            }
          >
            {/* อายุสัญญา: วันคงเหลือเป็นหัวเรื่อง สถานะบอกด้วยข้อความ ไม่ใช่สีอย่างเดียว */}
            <section className="nx-card nx-still nxcn-pad nxcn-hero">
              <h2 className={expired ? "nxcn-crit" : urgent ? "nxcn-warn" : undefined}>
                {expired ? `หมดอายุแล้ว ${Math.abs(daysLeft).toLocaleString("th-TH")} วัน` : `เหลือ ${daysLeft.toLocaleString("th-TH")} วัน`}
                <small>ถึง {formatDate(endISO)}</small>
              </h2>
              <div className="nxcn-tags">
                <Tag tone={expired ? "bad" : urgent ? "warn" : "ok"}>{expired ? "หมดอายุแล้ว" : urgent ? `ใกล้หมดอายุ (ภายใน ${CONTRACT_EXPIRY_WINDOW_DAYS} วัน)` : "ใช้งานปกติ"}</Tag>
                <Tag tone={contract.autoRenew ? "info" : undefined}>{contract.autoRenew ? "ต่ออายุอัตโนมัติ" : "ต้องต่อเอง"}</Tag>
                {contract.vendorId == null && <Tag tone="warn">ยังไม่ผูกผู้ขาย</Tag>}
              </div>
              <ContractTermBar startDate={startISO} endDate={endISO} autoRenew={contract.autoRenew} nowMs={nowMs} />
            </section>

            <div className="nxdm-two">
              <div className="nxcn-col">
                <section className="nxdm-sec">
                  <h2>ข้อมูลสัญญา</h2>
                  <div className="nx-card nx-still nxcn-pad">
                    <dl className="nxcn-facts">
                      <div><dt>ผู้ให้บริการ</dt><dd>{contract.vendor ? <Link href={`/vendors/${contract.vendor.id}`}>{contract.vendor.name}</Link> : (vendorLabel ?? "ไม่ระบุผู้ขาย")}</dd></div>
                      <div><dt>ประเภทสัญญา</dt><dd>{CONTRACT_KIND_LABEL[contract.kind]}</dd></div>
                      <div><dt>สาขา</dt><dd>{contract.site?.name ?? "ทุกสาขา"}</dd></div>
                      <div><dt>ช่วงสัญญา</dt><dd>{formatDate(startISO)} – {formatDate(endISO)}</dd></div>
                      <div><dt>มูลค่า</dt><dd>{formatCurrency(value)}</dd></div>
                      <div><dt>รอบบิล</dt><dd>{billingLabel(contract.billingCycle) ?? "ไม่ระบุ"}</dd></div>
                    </dl>
                  </div>
                </section>

                <section className="nxdm-sec">
                  <h2>ผู้ติดต่อ เงื่อนไข และหมายเหตุ</h2>
                  <div className="nx-card nx-still nxcn-pad">
                    <div style={{ display: "grid", gap: 8 }}>
                      <p className="nxcn-sub">ผู้ติดต่อของสัญญา</p>
                      {hasContact ? (
                        <>
                          {contract.contactName && <p className="nxcn-text">{contract.contactName}</p>}
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                            {contract.contactPhone && <a className="nxr-btn" href={`tel:${contract.contactPhone}`}><Phone aria-hidden="true" />{contract.contactPhone}</a>}
                            {contract.contactEmail && (
                              <a className="nxr-btn" href={`mailto:${contract.contactEmail}`} style={{ maxWidth: "100%", overflow: "hidden" }}>
                                <Mail aria-hidden="true" /><span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{contract.contactEmail}</span>
                              </a>
                            )}
                          </div>
                          {contract.contactNote && <p className="nxdm-note">{contract.contactNote}</p>}
                        </>
                      ) : (
                        <p className="nxdm-note">
                          ไม่ได้ระบุ — ใช้ผู้ติดต่อของร้าน
                          {contract.vendor && <> (<Link href={`/vendors/${contract.vendor.id}`} style={{ color: "inherit" }}>ดูหน้าผู้ให้บริการ</Link>)</>}
                        </p>
                      )}
                    </div>
                    <div style={SPLIT}>
                      <p className="nxcn-sub">เงื่อนไข SLA</p>
                      {contract.slaTerms ? <p className="nxcn-text">{contract.slaTerms}</p> : <p className="nxdm-note">ไม่ได้ระบุเงื่อนไข SLA</p>}
                    </div>
                    <div style={SPLIT}>
                      <p className="nxcn-sub">หมายเหตุ</p>
                      {contract.notes ? <p className="nxcn-text">{contract.notes}</p> : <p className="nxdm-note">ไม่มีหมายเหตุ</p>}
                    </div>
                  </div>
                </section>
              </div>

              <div className="nxcn-col">
                {/* ขอบเขตของสัญญา (CONTEXT.md) — เครื่อง / ลิขสิทธิ์ / บริการล้วน แสดงเฉพาะแบบที่ผูกจริง
                    ตรงกับใบสรุปสัญญาที่พิมพ์ (contract-summary-spec.ts) */}
                <section className="nxdm-sec">
                  <h2>ขอบเขตของสัญญา<span>{contract.licenses.length} ลิขสิทธิ์ · {contract.assets.length} เครื่อง</span></h2>
                  <div className="nx-card nx-still nxcn-pad">
                    {contract.licenses.length > 0 && (
                      <div>
                        <p className="nxcn-sub" style={{ paddingBottom: 8 }}>ลิขสิทธิ์ซอฟต์แวร์</p>
                        {contract.licenses.map((l) => (
                          <Link key={l.id} href={`/software/${l.id}`} className="nxcn-item">
                            <span>
                              <b>{l.softwareName ?? "ไม่ระบุชื่อซอฟต์แวร์"}</b>
                              <small>{licensePlanLabel(l.seatSource, l.licenseType) ?? "-"}</small>
                            </span>
                            <span>
                              {(() => {
                                // สิทธิ์รวมแพ็กเสริมเพิ่มที่นั่ง — สูตรเดียวกับหน้า /software (lib/software/addons.pure.ts)
                                const seats = entitledWithAddons(l.totalSeats, l.expiryDate ? l.expiryDate.toISOString().slice(0, 10) : null, l.addons.map(toAddonRow), todayISOInThailand());
                                return seats != null ? `${seats.toLocaleString("th-TH")} สิทธิ์` : "-";
                              })()}
                              <small>หมดอายุ {formatDate(l.expiryDate)}</small>
                            </span>
                          </Link>
                        ))}
                      </div>
                    )}
                    {contract.assets.length > 0 && (
                      <div>
                        <p className="nxcn-sub" style={{ paddingBottom: 8 }}>เครื่องที่คุ้มครอง</p>
                        {contract.assets.map(({ asset }) => (
                          <Link key={asset.id} href={`/assets/item/${asset.assetId}`} className="nxcn-item">
                            <span>
                              <b>{asset.deviceName ?? asset.brand ?? "-"}</b>
                              <small className="nxcn-mono">{asset.assetId}</small>
                            </span>
                            <span>
                              {ASSET_STATUS_LABEL[asset.status]}
                              <small>ประกันถึง {formatDate(asset.warrantyEnd)}</small>
                            </span>
                          </Link>
                        ))}
                      </div>
                    )}
                    {contract.assets.length === 0 && contract.licenses.length === 0 && (
                      <p className="nxdm-note">
                        สัญญาบริการ — ไม่ได้ผูกกับเครื่องหรือลิขสิทธิ์ในระบบ รายละเอียดบริการดูที่เงื่อนไข SLA และหมายเหตุ · ผูกเครื่องได้จากปุ่ม “แก้ไข” ผูกลิขสิทธิ์ได้จากหน้าซอฟต์แวร์
                      </p>
                    )}
                  </div>
                </section>

                <ContractAttachmentsPanel contractId={contract.id} attachments={contractForDialog.attachments} />
              </div>
            </div>

            <section className="nxdm-sec">
              <h2>ประวัติการแก้ไข<span>{auditLog.length >= 20 ? "20 รายการล่าสุด" : `${auditLog.length} รายการ`}</span></h2>
              <div className="nx-card nx-still nxcn-pad">
                <AuditTrailList rows={auditLog} emptyText="ยังไม่มีการแก้ไขสัญญาฉบับนี้" />
              </div>
            </section>
          </DataPage>
        </div>
      </div>
    </PageShell>
  );
}
