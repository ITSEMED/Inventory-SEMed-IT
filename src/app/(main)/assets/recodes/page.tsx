import Link from "@/components/ui/link";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { TH_TIME_ZONE, cn } from "@/lib/utils";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;
const DATE = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: TH_TIME_ZONE });

/**
 * ประวัติเปลี่ยนรหัสทรัพย์สิน — สรุปว่าเครื่องไหนย้ายรหัสจากแผนกไหนไปแผนกไหน (ผู้ใช้ขอ 2569-10-20)
 * ข้อมูลจาก AssetRecode (src/lib/actions/asset-recode.ts) · ชิ้นสรุป "แผนกเดิม → แผนกใหม่" กดกรองได้ (?pair=)
 * แผนกเดิม = แผนกเจ้าของชุดเลขของรหัสเดิม (ดูคอมเมนต์ที่ model AssetRecode)
 * "ย้ายแผนก คงรหัส" คือแถวที่รหัสเดิม = รหัสใหม่ (หมวดที่รหัสไม่ผูกแผนก ในการเปลี่ยนแบบหลายเครื่อง)
 */
export default async function AssetRecodesPage({ searchParams }: { searchParams: Promise<{ pair?: string; p?: string }> }) {
  const denied = await viewGate("asset:view");
  if (denied) return denied;
  const sp = await searchParams;
  const [rows, depts] = await Promise.all([
    prisma.assetRecode.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true, oldAssetId: true, newAssetId: true, oldDeviceName: true, newDeviceName: true, reason: true, byEmail: true,
        createdAt: true, batchId: true, fromDepartmentId: true, toDepartmentId: true,
        asset: { select: { assetId: true, deviceName: true, category: { select: { nameTh: true } } } },
      },
    }),
    prisma.department.findMany({ select: { id: true, name: true } }),
  ]);
  const deptName = new Map(depts.map((d) => [d.id, d.name]));
  const nameOf = (id: number | null) => (id != null ? deptName.get(id) ?? "แผนกที่ถูกลบ" : "ไม่ระบุแผนก");
  const pairKey = (r: { fromDepartmentId: number | null; toDepartmentId: number | null }) => `${r.fromDepartmentId ?? 0}-${r.toDepartmentId ?? 0}`;

  // สรุปตามคู่แผนก — เรียงจากมากไปน้อย
  const pairs = new Map<string, { from: string; to: string; recoded: number; moved: number }>();
  for (const r of rows) {
    const k = pairKey(r);
    const p = pairs.get(k) ?? { from: nameOf(r.fromDepartmentId), to: nameOf(r.toDepartmentId), recoded: 0, moved: 0 };
    if (r.oldAssetId === r.newAssetId) p.moved++; else p.recoded++;
    pairs.set(k, p);
  }
  const pairList = [...pairs.entries()].sort((a, b) => (b[1].recoded + b[1].moved) - (a[1].recoded + a[1].moved));
  const activePair = sp.pair && pairs.has(sp.pair) ? sp.pair : null;
  const filtered = activePair ? rows.filter((r) => pairKey(r) === activePair) : rows;
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Number(sp.p) || 1));
  const shown = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const href = (o: { pair?: string | null; p?: number }) => {
    const q = new URLSearchParams();
    const pair = o.pair === undefined ? activePair : o.pair;
    if (pair) q.set("pair", pair);
    if (o.p && o.p > 1) q.set("p", String(o.p));
    const s = q.toString();
    return `/assets/recodes${s ? `?${s}` : ""}`;
  };
  const chip = "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <PageShell title="ประวัติเปลี่ยนรหัสทรัพย์สิน" subtitle="เครื่องไหนย้ายรหัสจากแผนกไหนไปแผนกไหน · เปลี่ยนรหัสได้ที่หน้าของเครื่อง หรือเลือกหลายเครื่องในทะเบียน (ผู้ดูแลระบบ)">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <div className="grid gap-5">
            {rows.length === 0 ? (
              <section className="nx-card grid gap-2 p-6 text-sm text-muted-foreground">
                <p className="text-base text-foreground">ยังไม่มีการเปลี่ยนรหัส</p>
                <p>เปิดหน้าของเครื่องแล้วกด “เปลี่ยนรหัส” หรือเลือกหลายเครื่องในหน้าทะเบียนแล้วกด “เปลี่ยนรหัส” ที่แถบด้านบนตาราง รายการจะขึ้นที่นี่</p>
              </section>
            ) : (
              <>
                <nav aria-label="กรองตามแผนก" className="flex flex-wrap gap-2">
                  <Link href={href({ pair: null })} aria-current={!activePair ? "page" : undefined}
                    className={cn(chip, !activePair ? "border-foreground/40 bg-foreground/10 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>
                    ทั้งหมด <b className="font-semibold tabular-nums text-foreground">{rows.length}</b>
                  </Link>
                  {pairList.map(([k, p]) => (
                    <Link key={k} href={href({ pair: k, p: 1 })} aria-current={activePair === k ? "page" : undefined}
                      className={cn(chip, activePair === k ? "border-foreground/40 bg-foreground/10 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>
                      <span>{p.from} → {p.to}</span>
                      <b className="font-semibold tabular-nums text-foreground">{p.recoded + p.moved}</b>
                      {p.moved > 0 && <span className="text-xs">(คงรหัส {p.moved})</span>}
                    </Link>
                  ))}
                </nav>

                <section className="nx-card overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[820px] border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-border text-left text-xs text-muted-foreground">
                          <th className="px-4 py-3 font-medium">วันที่</th>
                          <th className="px-4 py-3 font-medium">เครื่อง</th>
                          <th className="px-4 py-3 font-medium">รหัสเดิม → รหัสใหม่</th>
                          <th className="px-4 py-3 font-medium">แผนก</th>
                          <th className="px-4 py-3 font-medium">เหตุผล</th>
                          <th className="px-4 py-3 font-medium">ผู้ทำ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {shown.map((r) => {
                          const same = r.oldAssetId === r.newAssetId;
                          const renamed = r.oldDeviceName !== r.newDeviceName;
                          return (
                            <tr key={r.id} className="border-b border-border/70 align-top last:border-0">
                              <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted-foreground">{DATE.format(r.createdAt)}</td>
                              <td className="px-4 py-3">
                                <span className="font-mono text-foreground">{r.newDeviceName ?? r.asset.deviceName ?? "—"}</span>
                                {renamed && <span className="block text-xs text-muted-foreground">เดิม {r.oldDeviceName ?? "—"}</span>}
                                <span className="block text-xs text-muted-foreground">{r.asset.category.nameTh}</span>
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 font-mono tabular-nums">
                                {same ? (
                                  <><Link href={`/assets/item/${r.asset.assetId}`} className="text-foreground underline-offset-2 hover:underline">{r.newAssetId}</Link><span className="ml-2 font-sans text-xs text-muted-foreground">คงรหัส</span></>
                                ) : (
                                  <><span className="text-muted-foreground line-through">{r.oldAssetId}</span>{" → "}<Link href={`/assets/item/${r.asset.assetId}`} className="font-medium text-foreground underline-offset-2 hover:underline">{r.newAssetId}</Link></>
                                )}
                              </td>
                              <td className="px-4 py-3 text-muted-foreground">{nameOf(r.fromDepartmentId)} → <span className="text-foreground">{nameOf(r.toDepartmentId)}</span></td>
                              <td className="max-w-[280px] px-4 py-3 text-muted-foreground [overflow-wrap:anywhere]">{r.reason}{r.batchId && <span className="block text-xs">เปลี่ยนพร้อมกันหลายเครื่อง</span>}</td>
                              <td className="px-4 py-3 text-xs text-muted-foreground [overflow-wrap:anywhere]">{r.byEmail ?? "—"}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>

                {pages > 1 && (
                  <nav aria-label="หน้า" className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
                    <span className="tabular-nums">หน้า {page} จาก {pages} · {filtered.length} รายการ</span>
                    <span className="flex gap-2">
                      {page > 1 && <Link href={href({ p: page - 1 })} className={cn(chip, "border-border hover:text-foreground")}>ก่อนหน้า</Link>}
                      {page < pages && <Link href={href({ p: page + 1 })} className={cn(chip, "border-border hover:text-foreground")}>ถัดไป</Link>}
                    </span>
                  </nav>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </PageShell>
  );
}
