"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BatteryMedium, ExternalLink, Loader2, MapPin, ShieldAlert, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { useConfirm } from "@/components/ui/use-confirm";
import Link from "@/components/ui/link";
import { formatDateTime } from "@/lib/utils";
import { NX_DLG } from "@/styles/nx-fonts";
import { subscribeRefresh } from "@/lib/realtime/hub";
import { getTabletLiveInfo, renameTablet, sendTabletCommand, setTabletStatus, type TabletLiveInfo } from "@/lib/actions/tablets";
import { TABLET_COMMANDS, type TabletCommandKey } from "@/lib/tablet/commands";
import { TABLET_STATUS_LABEL, tabletDisplayName } from "@/lib/tablet/status.pure";
import type { TabletCardRow } from "@/lib/tablet/view-types";

/** รอผลสูงสุดเท่าสเปกเดิม — แต่ไม่ poll: รอสัญญาณเรียลไทม์จาก check-in ของเครื่อง แล้วเช็กอีกครั้งตอนหมดเวลา */
const WAIT_RESULT_MS = 25_000;

type CommandEntry = [TabletCommandKey, (typeof TABLET_COMMANDS)[TabletCommandKey]];
const entriesOf = (group: string) => (Object.entries(TABLET_COMMANDS) as CommandEntry[]).filter(([, d]) => d.group === group);

function mapsHref(location: string | null): string | null {
  const m = location?.match(/^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/);
  return m ? `https://www.google.com/maps?q=${m[1]},${m[2]}` : null;
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-3 border-b border-border/60 py-2 text-sm last:border-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

export function TabletDetailDialog({ tablet, open, onOpenChange, canWrite, isAdmin, fcmReady }: {
  tablet: TabletCardRow | null; open: boolean; onOpenChange: (open: boolean) => void; canWrite: boolean; isAdmin: boolean; fcmReady: boolean;
}) {
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [busy, setBusy] = useState<string | null>(null);
  const [live, setLive] = useState<TabletLiveInfo | null>(null);
  const [waiting, setWaiting] = useState<{ command: string; sentAt: string } | null>(null);
  const [waitMsg, setWaitMsg] = useState<string | null>(null);
  const [apkUrl, setApkUrl] = useState("");
  const [pkg, setPkg] = useState("");
  const [problem, setProblem] = useState("");
  const [solution, setSolution] = useState("");
  const [problemErr, setProblemErr] = useState<string | undefined>();
  const [nameDraft, setNameDraft] = useState(tablet?.name ?? "");
  const [nameErr, setNameErr] = useState<string | undefined>();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const assetId = tablet?.id ?? null;

  // รอผลคำสั่งแบบไม่ poll: ฟังสัญญาณ "tablets" (ยิงตอนเครื่อง check-in หลังมีคำสั่งค้าง) แล้วอ่านค่าล่าสุดครั้งเดียว
  useEffect(() => {
    if (!waiting || assetId == null) return;
    let done = false;
    const finish = (info: TabletLiveInfo | null, fromTimeout: boolean) => {
      if (done) return;
      const fresh = !!info?.lastCheckinAt && info.lastCheckinAt > waiting.sentAt;
      if (fresh) {
        done = true; setLive(info); setWaiting(null); setWaitMsg(null);
        toast.success("ได้รับผลจากเครื่องแล้ว");
      } else if (fromTimeout) {
        done = true; setWaiting(null); setWaitMsg("ไม่ได้รับการตอบกลับ อาจจะออฟไลน์อยู่");
      }
    };
    const check = (fromTimeout: boolean) => { void getTabletLiveInfo(assetId).then((i) => finish(i, fromTimeout)).catch(() => finish(null, fromTimeout)); };
    const unsub = subscribeRefresh("tablets", { onSignal: () => check(false) });
    timerRef.current = setTimeout(() => check(true), WAIT_RESULT_MS);
    return () => { done = true; unsub(); if (timerRef.current) clearTimeout(timerRef.current); };
  }, [waiting, assetId]);

  if (!tablet) return null;
  const d = tablet.device;
  const view = {
    lastCheckinAt: live?.lastCheckinAt ?? d?.lastCheckinAt ?? null,
    batteryLevel: live ? live.batteryLevel : d?.batteryLevel ?? null,
    lastLocation: live ? live.lastLocation : d?.lastLocation ?? null,
    lastCommandResult: live ? live.lastCommandResult : d?.lastCommandResult ?? null,
  };
  const maps = mapsHref(view.lastLocation);
  const canSend = canWrite && fcmReady && !!d?.hasToken;
  const reason = !canWrite ? "ไม่มีสิทธิ์สั่งงาน" : !fcmReady ? "ยังไม่ได้ตั้งค่า FCM บนเซิร์ฟเวอร์" : !d ? "เครื่องนี้ยังไม่ได้ลงทะเบียนกับแอปควบคุม" : !d.hasToken ? "เครื่องยังไม่เคยส่ง token — เปิดแอปบนเครื่อง" : null;

  async function send(command: TabletCommandKey, extra?: { url?: string; packageName?: string }) {
    const def = TABLET_COMMANDS[command] as { label: string; confirm: string; adminOnly?: boolean };
    const target = extra?.packageName ?? extra?.url;
    const ok = await confirm({
      title: `${def.label}${target ? ` — ${target}` : ""}?`,
      description: `${def.confirm} (เครื่อง ${tabletDisplayName(tablet!.name, tablet!.number)})`,
      confirmLabel: def.label, tone: def.adminOnly ? "destructive" : "default",
    });
    if (!ok) return;
    setBusy(command); setWaitMsg(null);
    const r = await sendTabletCommand({ assetId: tablet!.id, command, ...extra });
    setBusy(null);
    if (!r.success) { toast.error(r.error ?? "ส่งคำสั่งไม่สำเร็จ"); return; }
    if (r.awaitsResult && r.sentAt) { setWaiting({ command, sentAt: r.sentAt }); toast.success("ส่งคำสั่งแล้ว รอผลจากเครื่อง…"); }
    else toast.success("ส่งคำสั่งสำเร็จ");
    router.refresh();
  }

  async function saveName() {
    const next = nameDraft.trim();
    if (!next) { setNameErr("กรุณากรอก Tablet Name"); return; }
    setNameErr(undefined); setBusy("name");
    const r = await renameTablet({ assetId: tablet!.id, name: next });
    setBusy(null);
    if (!r.success) { setNameErr(r.error ?? "เปลี่ยนชื่อไม่สำเร็จ"); return; }
    toast.success("บันทึก Tablet Name แล้ว"); router.refresh();
  }

  async function changeStatus(status: "AVAILABLE" | "WAIT") {
    if (status === "WAIT" && !problem.trim()) { setProblemErr("กรุณากรอกปัญหาของเครื่อง"); return; }
    setProblemErr(undefined);
    const ok = await confirm({
      title: status === "WAIT" ? "ตั้งเป็น รอตรวจสอบ?" : "ตั้งเป็น ว่าง?",
      description: status === "WAIT" ? "เครื่องจะถูกกันออกจากรายการที่เบิกได้ และบันทึกปัญหาไว้ในประวัติเครื่อง" : "เครื่องจะกลับมาเบิกได้ และปัญหาที่ค้างของเครื่องนี้จะถูกปิด",
    });
    if (!ok) return;
    setBusy("status");
    const r = await setTabletStatus({ assetId: tablet!.id, status, problem, solution });
    setBusy(null);
    if (!r.success) { toast.error(r.error ?? "เปลี่ยนสถานะไม่สำเร็จ"); return; }
    toast.success("เปลี่ยนสถานะแล้ว"); setProblem(""); setSolution(""); router.refresh(); onOpenChange(false);
  }

  const renderCmd = (k: TabletCommandKey, def: (typeof TABLET_COMMANDS)[TabletCommandKey]) => {
    const admin = (def as { adminOnly?: boolean }).adminOnly;
    const locked = !!admin && !isAdmin;
    return (
      <Button
        key={k} type="button" size="sm" variant={admin ? "destructive" : "outline"} className="justify-start gap-1.5"
        disabled={!canSend || locked || busy !== null || waiting !== null}
        title={locked ? "เฉพาะผู้ดูแลระบบ" : reason ?? undefined}
        onClick={() => void send(k)}
      >
        {busy === k && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
        {admin && <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />}
        <span className="min-w-0 truncate">{def.label}</span>
      </Button>
    );
  };

  const policy = [
    { label: "กล้อง", off: d?.cameraDisabled },
    { label: "Wi-Fi", off: d?.wifiDisabled },
    { label: "Bluetooth", off: d?.bluetoothDisabled },
  ];

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className={`${NX_DLG} max-h-[88dvh] max-w-2xl overflow-y-auto`}>
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              <Smartphone className="h-4 w-4" aria-hidden="true" /> Tablet {tabletDisplayName(tablet.name, tablet.number)}
              <Badge variant={tablet.status === "AVAILABLE" ? "active" : tablet.status === "PENDING" ? "repair" : "destructive"}>{TABLET_STATUS_LABEL[tablet.status]}</Badge>
            </DialogTitle>
            <DialogDescription className="break-words">{[tablet.name?.trim() ? tablet.number : null, tablet.brand].filter(Boolean).join(" · ") || tablet.number}</DialogDescription>
          </DialogHeader>

          {reason && canWrite && <p className="rounded-lg border border-border bg-muted/50 px-3 py-2 text-xs text-muted-foreground">ส่งคำสั่งไม่ได้: {reason}</p>}

          <Tabs defaultValue="info">
            <TabsList className="flex w-full flex-wrap justify-start">
              <TabsTrigger value="info">รายละเอียดอุปกรณ์</TabsTrigger>
              <TabsTrigger value="cmd">คำสั่งควบคุม</TabsTrigger>
              <TabsTrigger value="app">จัดการแอปพลิเคชัน</TabsTrigger>
              <TabsTrigger value="status">จัดการสถานะ</TabsTrigger>
            </TabsList>

            <TabsContent value="info">
              {canWrite && (
                <div className="mb-3 flex flex-wrap items-end gap-2">
                  <div className="min-w-0 flex-1 basis-40">
                    <Field label="Tablet Name" hint="เช่น 01 – 30 · ต้องไม่ซ้ำกับเครื่องอื่น" error={nameErr}>
                      <Input value={nameDraft} maxLength={30} autoComplete="off"
                        onChange={(e) => { setNameDraft(e.target.value); setNameErr(undefined); }}
                        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void saveName(); } }} />
                    </Field>
                  </div>
                  <Button type="button" size="sm" variant="outline" loading={busy === "name"} disabled={busy !== null || nameDraft.trim() === (tablet.name ?? "").trim()} onClick={() => void saveName()}>บันทึกชื่อ</Button>
                </div>
              )}
              <dl>
                <Row label="Serial Number">{tablet.serialNumber ?? "-"}</Row>
                <Row label="Agent Version">{d?.agentVersion ?? "-"}</Row>
                <Row label="แบตเตอรี่"><span className="inline-flex items-center gap-1.5"><BatteryMedium className="h-4 w-4 text-muted-foreground" aria-hidden="true" />{view.batteryLevel != null ? `${view.batteryLevel}%` : "-"}</span></Row>
                <Row label="ตำแหน่งล่าสุด">
                  {view.lastLocation ? (
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      <MapPin className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                      {maps ? <a href={maps} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline">{view.lastLocation}<ExternalLink className="h-3 w-3" aria-hidden="true" /><span className="sr-only">เปิดใน Google Maps</span></a> : view.lastLocation}
                    </span>
                  ) : "-"}
                </Row>
                <Row label="ผลคำสั่งล่าสุด">{view.lastCommandResult ?? "-"}</Row>
                <Row label="เช็คอินล่าสุด">{view.lastCheckinAt ? formatDateTime(view.lastCheckinAt) : "ยังไม่เคยเช็คอิน"}</Row>
              </dl>
              {waiting && <p role="status" className="mt-3 flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />รอผลจากเครื่อง ({TABLET_COMMANDS[waiting.command as TabletCommandKey]?.label})…</p>}
              {waitMsg && <p role="status" className="mt-3 text-sm text-destructive">{waitMsg}</p>}
            </TabsContent>

            <TabsContent value="cmd" className="space-y-4">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {policy.map((p) => (
                  <div key={p.label} className="rounded-xl border border-border px-3 py-2 text-sm">
                    <div className="text-xs text-muted-foreground">{p.label}</div>
                    <div className="font-medium">{p.off == null ? "ยังไม่ทราบ" : p.off ? "ปิดอยู่" : "เปิดอยู่"}</div>
                  </div>
                ))}
              </div>
              {waiting && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />รอผลจากเครื่อง… (สูงสุด 25 วินาที)</p>}
              {waitMsg && <p role="status" className="text-sm text-destructive">{waitMsg}</p>}
              <section aria-label="คำสั่งพื้นฐาน" className="space-y-2">
                <h3 className="text-xs font-semibold text-muted-foreground">พื้นฐาน</h3>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{entriesOf("basic").map(([k, def]) => renderCmd(k, def))}</div>
              </section>
              <section aria-label="ฮาร์ดแวร์และนโยบาย" className="space-y-2">
                <h3 className="text-xs font-semibold text-muted-foreground">ฮาร์ดแวร์ / นโยบาย</h3>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{entriesOf("policy").map(([k, def]) => renderCmd(k, def))}</div>
              </section>
            </TabsContent>

            <TabsContent value="app" className="space-y-5">
              <section className="space-y-2">
                <h3 className="text-sm font-semibold">ติดตั้งแอปจากลิงก์ .apk</h3>
                <Field label="ลิงก์ไฟล์ .apk" hint="https เท่านั้น · เฉพาะผู้ดูแลระบบ">
                  <Input value={apkUrl} onChange={(e) => setApkUrl(e.target.value)} placeholder="https://…/app.apk" inputMode="url" disabled={!isAdmin} />
                </Field>
                <Button type="button" size="sm" variant="destructive" disabled={!canSend || !isAdmin || !apkUrl.trim() || busy !== null} onClick={() => void send("install_app", { url: apkUrl })}>ติดตั้งแอป</Button>
              </section>
              <section className="space-y-2">
                <h3 className="text-sm font-semibold">ซ่อน / ป้องกันการถอนการติดตั้ง</h3>
                <Field label="Package name" hint="ตัวอย่าง com.example.app">
                  <Input value={pkg} onChange={(e) => setPkg(e.target.value)} placeholder="com.example.app" autoCapitalize="none" autoCorrect="off" />
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  {(["hide_app", "unhide_app", "block_uninstall", "allow_uninstall"] as const).map((k) => (
                    <Button key={k} type="button" size="sm" variant="outline" disabled={!canSend || !pkg.trim() || busy !== null} onClick={() => void send(k, { packageName: pkg })}>{TABLET_COMMANDS[k].label}</Button>
                  ))}
                </div>
              </section>
            </TabsContent>

            <TabsContent value="status" className="space-y-4">
              {tablet.status === "PENDING" ? (
                <p className="rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm">เครื่องนี้ถูกเบิกอยู่ ({tablet.borrower}) — เปลี่ยนสถานะเองไม่ได้ ให้คืนเครื่องที่แท็บ “คืน Tablet” ก่อน</p>
              ) : (
                <>
                  {tablet.problem && <p className="rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm"><span className="text-muted-foreground">ปัญหาที่ค้าง: </span>{tablet.problem}</p>}
                  <Field label="ปัญหาของเครื่อง" hint="ต้องกรอกเมื่อตั้งเป็น รอตรวจสอบ" error={problemErr}><Textarea rows={2} value={problem} onChange={(e) => { setProblem(e.target.value); setProblemErr(undefined); }} disabled={!canWrite} /></Field>
                  <Field label="วิธีแก้ไข" hint="ไม่บังคับ"><Textarea rows={2} value={solution} onChange={(e) => setSolution(e.target.value)} disabled={!canWrite} /></Field>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" disabled={!canWrite || busy !== null || tablet.status === "AVAILABLE"} onClick={() => void changeStatus("AVAILABLE")}>ตั้งเป็น ว่าง</Button>
                    <Button type="button" variant="primary" disabled={!canWrite || busy !== null} onClick={() => void changeStatus("WAIT")}>ตั้งเป็น รอตรวจสอบ</Button>
                  </div>
                </>
              )}
              {isAdmin && (
                <p className="border-t border-border pt-3 text-xs text-muted-foreground">
                  ลบ/ปลดระวางเครื่อง: ทำที่ <Link href={`/assets/item/${tablet.number}`} className="text-primary underline-offset-2 hover:underline">หน้าทะเบียนอุปกรณ์ของเครื่องนี้</Link> (ไปถังขยะตามขั้นตอนเดิมของระบบ)
                </p>
              )}
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
