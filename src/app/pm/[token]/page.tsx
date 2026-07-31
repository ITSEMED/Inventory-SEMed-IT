import { prisma } from "@/lib/prisma";
import { formatDate } from "@/lib/utils";
import { ShieldCheck, SearchX, Wrench } from "lucide-react";
import { NebulaAmbient } from "@/components/layout/nebula-ambient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "ประวัติการตรวจเช็ค (PM) — SEMed IT",
  description: "ประวัติการตรวจเช็คประจำปีของอุปกรณ์เครื่องนี้",
};

export default async function PmPublicPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  // สาธารณะ ไม่ล็อกอิน — select เฉพาะฟิลด์ที่หน้าจอใช้จริง (เหมือน /kb/[token])
  // ห้าม select serialNo/สเปค/ip/ราคา/ผู้ใช้งาน/ที่ตั้งละเอียด/notes การตรวจ/อีเมลผู้ทำรายการ
  const asset = token.length === 8
    ? await prisma.asset.findUnique({
        where: { pmPublicToken: token },
        select: {
          assetId: true, deviceName: true, status: true,
          category: { select: { nameTh: true } },
          inspections: {
            orderBy: { fiscalYear: "desc" },
            select: {
              fiscalYear: true, inspectionDate: true, result: true,
              inspector: { select: { fullName: true } },
            },
          },
        },
      })
    : null;

  return (
    <div className="relative flex min-h-screen justify-center overflow-hidden bg-background px-4 py-10">
      <NebulaAmbient />
      <div className="relative z-10 w-full max-w-2xl">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
            <div className="absolute inset-0 rounded-2xl bg-primary/15 blur-md" />
            <ShieldCheck className="relative z-10 h-7 w-7 text-primary" />
          </div>
          <p className="text-xs tracking-wide text-muted-foreground">ประวัติการตรวจเช็ค (PM) · SEMed IT</p>
        </div>

        <div className="surface hairline-top relative overflow-hidden rounded-2xl p-6 sm:p-8">
          <div className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-primary/10 blur-3xl" />
          {asset ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-primary">{asset.category.nameTh}</p>
                  <h1 className="font-manrope text-xl font-bold tracking-tight text-foreground">{asset.deviceName ?? asset.assetId}</h1>
                  <p className="mt-0.5 font-mono text-xs text-muted-foreground">{asset.assetId}</p>
                </div>
                {asset.status === "retired" && (
                  <span className="shrink-0 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-2xs font-medium text-amber-500">
                    ปลดระวางแล้ว
                  </span>
                )}
              </div>

              <div className="mt-6 space-y-3">
                <h2 className="text-sm font-semibold text-foreground">ประวัติการตรวจเช็คประจำปี</h2>
                {asset.inspections.length === 0 ? (
                  <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border py-8 text-center">
                    <Wrench className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
                    <p className="text-sm text-muted-foreground">ยังไม่มีประวัติการตรวจเช็ค</p>
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {asset.inspections.map((i) => (
                      <li key={i.fiscalYear} className="rounded-xl border border-border p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-foreground">ปีงบ {i.fiscalYear}</span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-2xs font-medium ${
                              i.result === "ผ่าน"
                                ? "bg-emerald-500/10 text-emerald-500"
                                : i.result === "ไม่ผ่าน"
                                  ? "bg-red-500/10 text-red-500"
                                  : "bg-foreground/10 text-muted-foreground"
                            }`}
                          >
                            {i.result ?? "ไม่ระบุผล"}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {i.inspectionDate ? formatDate(i.inspectionDate) : "ไม่ระบุวันที่"}
                          {i.inspector?.fullName ? ` · โดย ${i.inspector.fullName}` : ""}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="mt-6">
                <a
                  href="/report-issue"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-primary/30 bg-primary/10 px-4 py-2.5 text-sm font-medium text-primary transition-colors hover:bg-primary/15"
                >
                  <Wrench className="h-4 w-4" aria-hidden="true" /> แจ้งซ่อม
                </a>
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center gap-4 py-10 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-destructive/25 bg-destructive/10">
                <SearchX className="h-8 w-8 text-destructive" />
              </div>
              <div>
                <h2 className="font-manrope text-lg font-semibold text-foreground">ไม่พบอุปกรณ์นี้</h2>
                <p className="mt-1 text-sm text-muted-foreground">ลิงก์อาจไม่ถูกต้อง หรืออุปกรณ์นี้ถูกลบออกจากระบบ</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
